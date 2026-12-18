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


def transition(db, job, status, etag):
    """Claim pending work once, or finish the exact claim and delete its own lock."""
    timestamp = now()
    claiming = status == "processing"
    previous = "pending" if claiming else "processing"
    deadline = timestamp + int(os.environ["CLAIM_SECONDS"]) if claiming else timestamp
    stage = "transcription" if claiming else ("transcription" if status == "failed" else "video_analysis")
    condition = "#s = :previous AND deadline > :now AND #ttl > :now"
    if not claiming:
        condition += " AND object_etag = :etag"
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
