"""Shared DynamoDB state and upload limits for the API and worker."""

import hashlib
import json
import os
import time

import boto3
from botocore.exceptions import ClientError


def now():
    return int(time.time())


def max_seconds(source):
    product = {
        "upload": min(600, int(os.environ["UPLOAD_VIDEO_SECONDS"])),
        "recording": min(1200, int(os.environ["RECORDING_SECONDS"])),
    }
    return min(product[source], int(os.environ["MAX_VIDEO_SECONDS"]))


def guest_seconds(source):
    # Browser source labels cannot prove a recording was captured live.
    ceiling = min(int(os.environ["UPLOAD_VIDEO_SECONDS"]), 600)
    if os.environ.get("ALLOW_RECORDING_TESTS") == "true":
        ceiling = 1200
    return min(max_seconds(source), ceiling)


def max_bytes():
    return min(300_000_000, int(os.environ["MAX_VIDEO_BYTES"]))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def table():
    return boto3.resource("dynamodb").Table(os.environ["JOB_TABLE"])


def read(db, pk):
    return db.get_item(Key={"pk": pk}, ConsistentRead=True).get("Item")


def state(job, timestamp):
    if job["status"] in ("pending", "processing") and job["deadline"] <= timestamp:
        return "expired"
    return job["status"]


def mirror(s3, bucket, job, error=None):
    body = {key: job[key] for key in ("job_id", "status", "stage")}
    if error:
        body["error"] = error
    options = {}
    if job["status"] == "pending":
        # A delayed API retry must never overwrite a worker's status.
        options = {"IfNoneMatch": "*", "Metadata": {"authorized-upload": "true"}}
    try:
        s3.put_object(
            Bucket=bucket, Key=f"status/{job['job_id']}.json",
            ContentType="application/json", Body=json.dumps(body).encode(), **options,
        )
    except ClientError as exc:
        if not options or exc.response["Error"]["Code"] not in ("PreconditionFailed", "412"):
            raise


def transact(db, actions):
    for action in actions:
        for params in action.values():
            params["TableName"] = db.name
    db.meta.client.transact_write_items(TransactItems=actions)


def transition(db, job, status, etag, execution_arn=None):
    """Claim pending work once. Only legacy jobs can finish through this path."""
    timestamp = now()
    claiming = status == "processing" and job["status"] == "pending"
    previous = "pending" if claiming else "processing"
    deadline = timestamp + int(os.environ["CLAIM_SECONDS"]) if claiming else timestamp
    stage = "transcription" if claiming else ("transcription" if status == "failed" else "video_analysis")
    condition = "#s = :previous AND deadline > :now AND #ttl > :now AND attribute_not_exists(execution_arn)"
    if not claiming:
        condition += " AND object_etag = :etag AND #stage = :current"
        if status == "processing":
            deadline = job["deadline"]
    update = {
        "Key": {"pk": job["pk"]},
        "ConditionExpression": condition,
        "UpdateExpression": "SET #s=:next, #stage=:stage, deadline=:deadline, object_etag=:etag",
        "ExpressionAttributeNames": {"#s": "status", "#stage": "stage", "#ttl": "ttl"},
        "ExpressionAttributeValues": {
            ":previous": previous, ":next": status, ":stage": stage,
            ":etag": etag, ":now": timestamp, ":deadline": deadline,
        },
    }
    if not claiming:
        update["ExpressionAttributeValues"][":current"] = "transcription"
    if execution_arn:
        update["UpdateExpression"] += ", execution_arn=:arn"
        update["ExpressionAttributeValues"][":arn"] = execution_arn
        update["ConditionExpression"] += " AND #stage=:upload AND #key=:key AND size_bytes=:size AND token_hash=:hash"
        update["ExpressionAttributeNames"]["#key"] = "key"
        update["ExpressionAttributeValues"].update({
            ":upload": "upload", ":key": job["key"], ":size": job["size_bytes"], ":hash": job["token_hash"],
        })
    lock = {
        "Key": {"pk": job["lock_pk"]},
        "ConditionExpression": "job_id = :job AND #ttl > :now",
        "ExpressionAttributeNames": {"#ttl": "ttl"},
        "ExpressionAttributeValues": {":job": job["job_id"], ":now": timestamp},
    }
    try:
        if claiming:
            lock["UpdateExpression"] = "SET #ttl = :deadline"
            lock["ExpressionAttributeValues"][":deadline"] = deadline
            transact(db, [{"Update": update}, {"Update": lock}])
        else:
            transact(db, [{"Update": update}])
            try:
                db.delete_item(**lock)
            except db.meta.client.exceptions.ConditionalCheckFailedException:
                pass
    except db.meta.client.exceptions.TransactionCanceledException as exc:
        if any(r["Code"] == "ConditionalCheckFailed" for r in exc.response.get("CancellationReasons", [])):
            return False
        raise
    job.update(status=status, stage=stage, deadline=deadline, object_etag=etag)
    return True
