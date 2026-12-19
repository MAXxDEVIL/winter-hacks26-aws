"""Standard workflow identity, lease and immutable S3 artifacts."""

import json
import logging
import os
import re
import time
from functools import wraps
from urllib.parse import unquote_plus

import boto3
from botocore.exceptions import ClientError

if __package__:
    from . import jobs
else:
    import jobs

UPLOAD = re.compile(
    r"uploads/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(mp4|webm)"
)


log = logging.getLogger(__name__)
log.setLevel(logging.INFO)


def measured(function):
    @wraps(function)
    def invoke(event, context):
        start = time.monotonic()
        detail = event.get("detail", {})
        chunk = event.get("chunk", {})
        fields = {
            "job_id": event.get("job_id", detail.get("name")),
            "stage": function.__name__,
            "execution": event.get("arn", detail.get("executionArn")),
            "chunk_index": chunk.get("index"),
            "chunk_seconds": chunk.get("duration"),
        }
        try:
            result = function(event, context)
        except Exception as exc:
            fields["error_type"] = type(exc).__name__
            if function.__name__ == "prepare" and isinstance(exc, ValueError):
                fields["invalid_media"] = True
            raise
        else:
            fields["outcome"] = event.get("error", detail.get("status", "ok"))
            return result
        finally:
            fields["elapsed_ms"] = round((time.monotonic() - start) * 1000)
            log.info("stage_finished", extra=fields)
    return invoke


class StaleExecution(Exception):
    pass


def bucket():
    return os.environ["VIDEO_BUCKET"]


def dispatch(event, context):
    db = jobs.table()
    s3 = boto3.client("s3")
    machine = os.environ["STATE_MACHINE_ARN"]
    if not isinstance(event, dict) or not isinstance(event.get("Records"), list):
        return
    for record in event["Records"]:
        try:
            source = record["s3"]
            obj = source["object"]
            match = UPLOAD.fullmatch(unquote_plus(obj["key"]))
            if (
                not match
                or record["eventSource"] != "aws:s3"
                or record["eventName"] != "ObjectCreated:Put"
                or source["bucket"]["name"] != bucket()
                or type(obj["size"]) is not int
                or not isinstance(obj["eTag"], str)
            ):
                continue
        except (TypeError, KeyError, AttributeError):
            continue
        key, job_id = match.group(), match[1]
        job = jobs.read(db, "job#" + job_id)
        if (
            not job
            or job["job_id"] != job_id
            or job["key"] != key
            or not job.get("token_hash")
            or job["ttl"] <= jobs.now()
            or job["deadline"] <= jobs.now()
        ):
            continue
        arn = machine.replace(":stateMachine:", ":execution:") + ":" + job_id
        pending = job["status"] == "pending" and job["stage"] == "upload"
        if not pending and (
            job.get("execution_arn") != arn
            or job["stage"] != "transcription"
            or job["status"] != "processing"
            or "workflow_deadline" in job
        ):
            continue
        head = s3.head_object(Bucket=bucket(), Key=key)
        etag = head["ETag"]
        if (
            obj["eTag"].strip('"') != etag.strip('"')
            or obj["size"] != head["ContentLength"]
            or job.get("object_etag", etag) != etag
        ):
            continue
        if (
            not 0 < obj["size"] <= jobs.max_bytes()
            or obj["size"] != job["size_bytes"]
            or head["ContentType"] != job["content_type"]
        ):
            if pending:
                reject_upload(db, job, s3)
            continue
        # Store the exact Standard ARN before StartExecution; retries replay identical name and input.
        if pending and not jobs.transition(db, job, "processing", etag, arn):
            continue
        if not pending and not (
            (owner := jobs.read(db, job["lock_pk"]))
            and owner["job_id"] == job_id
            and owner["ttl"] > jobs.now()
        ):
            continue
        log.info("dispatch", extra={"job_id": job_id, "execution": arn, "replay": not pending})
        states = boto3.client("stepfunctions")
        try:
            states.start_execution(
                stateMachineArn=machine,
                name=job_id,
                input=json.dumps({"job_id": job_id}),
            )
        except states.exceptions.ExecutionAlreadyExists:
            pass


def active(db, event):
    job = jobs.read(db, "job#" + event["job_id"])
    now = jobs.now()
    if (
        not job
        or job["job_id"] != event["job_id"]
        or not event["arn"]
        or job.get("execution_arn") != event["arn"]
        or job["stage"] != "transcription"
        or jobs.state(job, now) != "processing"
        or job["ttl"] <= now
    ):
        raise StaleExecution()
    return job


def update(job, expression, **values):
    return {
        "Key": {"pk": job["pk"]},
        "ConditionExpression": (
            "execution_arn=:arn AND #status=:processing AND #stage=:stage "
            "AND deadline>:now AND #ttl>:now AND object_etag=:etag"
        ),
        "ExpressionAttributeNames": {
            "#status": "status",
            "#stage": "stage",
            "#ttl": "ttl",
        },
        "ExpressionAttributeValues": {
            ":arn": job["execution_arn"],
            ":stage": "transcription",
            ":processing": "processing",
            ":now": jobs.now(),
            ":etag": job["object_etag"],
            **{":" + k: v for k, v in values.items()},
        },
        "UpdateExpression": expression,
    }


def lock(job, deadline=None):
    params = {
        "Key": {"pk": job["lock_pk"]},
        "ConditionExpression": "job_id=:job AND #ttl>:now",
        "ExpressionAttributeNames": {"#ttl": "ttl"},
        "ExpressionAttributeValues": {":job": job["job_id"], ":now": jobs.now()},
    }
    if deadline is None:
        return {"Delete": params}
    params["UpdateExpression"] = "SET #ttl=:deadline"
    params["ExpressionAttributeValues"][":deadline"] = deadline
    return {"Update": params}


def reject_upload(db, job, s3):
    change = {
        "Key": {"pk": job["pk"]},
        "ConditionExpression": "#status=:pending AND deadline>:now AND attribute_not_exists(execution_arn)",
        "ExpressionAttributeNames": {"#status": "status"},
        "UpdateExpression": "SET #status=:failed, failure_code=:code",
        "ExpressionAttributeValues": {
            ":pending": "pending", ":now": jobs.now(), ":failed": "failed", ":code": "InvalidUpload",
        },
    }
    jobs.transact(db, [{"Update": change}, lock(job)])
    jobs.mirror(s3, bucket(), dict(job, status="failed"), "Job processing failed")


def renew(db, job):
    if "workflow_deadline" in job:
        return
    deadline = min(jobs.now() + 3900, int(job["ttl"]))
    change = update(
        job, "SET deadline=:until, workflow_deadline=:until", until=deadline
    )
    change["ConditionExpression"] += " AND attribute_not_exists(workflow_deadline)"
    jobs.transact(db, [{"Update": change}, lock(job, deadline)])


def finish(event, error=None):
    db = jobs.table()
    try:
        job = active(db, event)
    except StaleExecution:
        job = jobs.read(db, "job#" + event["job_id"])
        if not job or job.get("execution_arn") != event["arn"]:
            raise
        if job["status"] == "failed":
            if not error:
                raise
        elif job["stage"] != "video_analysis" or jobs.state(job, jobs.now()) != "processing":
            raise
        elif error:
            # Finalize can commit before its invocation times out or loses the response.
            change = update(job, "SET #status=:failed, failure_code=:code",
                            stage="video_analysis", failed="failed", code=error)
            jobs.transact(db, [{"Update": change}, lock(job)])
            job["status"] = "failed"
    else:
        if error:
            change = update(
                job,
                "SET #status=:failed, failure_code=:code",
                failed="failed",
                code=error,
            )
            jobs.transact(db, [{"Update": change}, lock(job)])
            job["status"] = "failed"
        else:
            # Leave time for delayed success events without locking guests for seven days.
            deadline = min(jobs.now() + 900, job["ttl"])
            change = update(
                job, "SET #stage=:next, deadline=:until", next="video_analysis", until=deadline
            )
            change["ConditionExpression"] += (
                " AND completed_chunks=total_chunks AND attribute_exists(final_etag)"
            )
            jobs.transact(db, [{"Update": change}, lock(job, deadline)])
            job["stage"] = "video_analysis"
    jobs.mirror(
        boto3.client("s3"),
        bucket(),
        job,
        "Job processing failed" if job["status"] == "failed" else None,
    )


@measured
def finalize(event, context):
    if "detail" in event:
        detail = event["detail"]
        if detail["status"] not in ("TIMED_OUT", "ABORTED", "FAILED"):
            return
        event = {
            "job_id": detail["name"],
            "arn": detail["executionArn"],
            "error": detail["status"],
        }
        try:
            finish(event, event["error"])
        except StaleExecution:
            return
    else:
        finish(event, event.get("error"))


def put_once(s3, key, data, content_type="application/json", identity=None):
    try:
        return s3.put_object(
            Bucket=bucket(),
            Key=key,
            Body=data,
            ContentType=content_type,
            IfNoneMatch="*",
        )["ETag"]
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("PreconditionFailed", "412"):
            raise
        obj = s3.get_object(Bucket=bucket(), Key=key)
        with obj["Body"] as stream:
            stored = stream.read()
            if identity:
                # A retry after an S3 success can produce slightly different inference scores.
                winner = json.loads(stored)
                if any(winner[k] != v for k, v in identity.items()) or "results" not in winner:
                    raise ValueError("Conflicting transcript") from None
            elif stored != data:
                raise ValueError("Conflicting artifact") from None
        return obj["ETag"]


def manifest(job_id, samples, length, overlap):
    result = []
    start = 0
    if not 0 <= overlap < length or samples <= 0:
        raise ValueError("Invalid chunk bounds")
    while start < samples:
        end = min(samples, start + length * 16000)
        index = len(result)
        result.append(
            {
                "index": index,
                "key": f"chunks/{job_id}/{job_id}/{index}.flac",
                "start": start / 16000,
                "end": end / 16000,
                "duration": (end - start) / 16000,
            }
        )
        if end == samples:
            break
        start = end - overlap * 16000
    return result


def expected(job):
    chunks = manifest(
        job["job_id"],
        int(job["samples"]),
        int(job["chunk_seconds"]),
        int(job["overlap_seconds"]),
    )
    if len(chunks) != job["total_chunks"] or len(job["chunk_etags"]) != len(chunks):
        raise ValueError("Invalid manifest")
    return chunks


def result_key(chunk):
    return (
        chunk["key"].replace("chunks/", "chunk-transcripts/", 1).removesuffix(".flac")
        + ".json"
    )


def combine(job, parts):
    chunks = expected(job)
    if len(parts) != len(chunks):
        raise ValueError("Incomplete manifest")
    words = []
    language = None
    for i, part in enumerate(sorted(parts, key=lambda p: p["chunk"]["index"])):
        chunk = chunks[i]
        if (
            part["chunk"] != chunk
            or part["arn"] != job["execution_arn"]
            or part["etag"] != job["chunk_etags"][i]
        ):
            raise ValueError("Mismatched chunk")
        result = part["results"]
        if (not isinstance(result["language_code"], str) or not result["language_code"]
                or not isinstance(result["items"], list)):
            raise ValueError("Invalid transcript")
        # Each side owns half the overlap. Assign whole words by their midpoint.
        left = (chunks[i - 1]["end"] + chunk["start"]) / 2 if i else 0
        right = (
            (chunk["end"] + chunks[i + 1]["start"]) / 2
            if i + 1 < len(chunks)
            else float("inf")
        )
        previous = 0
        for item in result["items"]:
            if item["type"] == "punctuation":
                continue
            start, end = float(item["start_time"]), float(item["end_time"])
            text = item["alternatives"][0]["content"]
            confidence = float(item["alternatives"][0]["confidence"])
            if (
                item["type"] != "pronunciation"
                or not isinstance(text, str)
                or not text.strip()
                or not 0 <= confidence <= 1
                or not previous <= start <= end <= chunk["duration"] + 0.05
            ):
                raise ValueError("Invalid word")
            previous = start
            start = min(chunk["end"], start + chunk["start"])
            end = min(chunk["end"], end + chunk["start"])
            if not left <= (start + end) / 2 < right:
                continue
            if words and words[-1][0] != i:
                last = words[-1][1]
                last_end = float(last["end_time"])
                if start < last_end or (
                    start - last_end < 0.2
                    and text == last["alternatives"][0]["content"]
                ):
                    continue
            language = language or result["language_code"]
            words.append(
                (i, {**item, "start_time": f"{start:.3f}", "end_time": f"{end:.3f}"})
            )
    # Silence is valid media. Group retained words by source chunk on the video timeline.
    segments = []
    for index, word in words:
        if not segments or segments[-1]["chunk"] != index:
            segments.append({"chunk": index, "start_time": word["start_time"], "text": ""})
        segment = segments[-1]
        segment["end_time"] = word["end_time"]
        segment["text"] = (segment["text"] + " " + word["alternatives"][0]["content"]).strip()
    items = [word for _, word in words]
    text = " ".join(word["alternatives"][0]["content"] for word in items)
    if items:
        items.append({"alternatives": [{"content": "."}], "type": "punctuation"})
    return {
        "jobName": "andaaz-" + job["job_id"],
        "accountId": os.environ["ACCOUNT_ID"],
        "status": "COMPLETED",
        "results": {
            "language_code": language or parts[0]["results"]["language_code"],
            "segments": segments,
            "transcripts": [{"transcript": text}],
            "items": items,
        },
    }


@measured
def merge(event, context):
    db = jobs.table()
    job = active(db, event)
    chunks = expected(job)
    if job["completed_chunks"] != len(chunks) or job.get("done") != set(
        range(len(chunks))
    ):
        raise ValueError("Incomplete transcription")
    s3 = boto3.client("s3")
    parts = []
    for chunk in chunks:
        with s3.get_object(Bucket=bucket(), Key=result_key(chunk))["Body"] as stream:
            parts.append(json.load(stream))
    transcript = combine(job, parts)
    active(db, event)
    etag = put_once(
        s3,
        f"transcripts/{job['job_id']}.json",
        json.dumps(transcript, sort_keys=True).encode(),
    )
    db.update_item(**update(job, "SET final_etag=:tag", tag=etag))
    return {"total_chunks": len(chunks)}
