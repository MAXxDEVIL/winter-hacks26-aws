"""Disabled-by-default mock recipe writer for end-to-end integration tests only."""

import json
import logging
import os

import boto3
from botocore.exceptions import ClientError

from backend.api import guest, jobs
from backend.api import workflow as wf

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)


def mock_recipe(job_id, text, start, end):
    return {
        "job_id": job_id,
        "title": "Mock recipe",
        "ingredients": [],
        "steps": [{
            "step": 1,
            "instruction": text or "Transcription completed. AI analysis is not enabled.",
            "visual_cue": "Mock output; no video analysis was performed.",
            "start_seconds": start,
            "end_seconds": end,
            "needs_confirmation": True,
        }],
    }


def handler(event, context):
    if os.environ.get("ENABLE_MOCK_RECIPE") != "true":
        return
    detail = event.get("detail", {}) if isinstance(event, dict) else {}
    job_id = detail.get("name")
    arn = detail.get("executionArn")
    if detail.get("status") != "SUCCEEDED" or not guest.valid_uuid(job_id) or not arn:
        return

    db = jobs.table()
    job = jobs.read(db, "job#" + job_id)
    timestamp = jobs.now()
    if (
        not job
        or job["job_id"] != job_id
        or job.get("execution_arn") != arn
        or job["status"] != "processing"
        or job["stage"] != "video_analysis"
        or job["deadline"] <= timestamp
        or job["ttl"] <= timestamp
    ):
        return

    bucket = os.environ["VIDEO_BUCKET"]
    s3 = boto3.client("s3")
    with s3.get_object(Bucket=bucket, Key=f"transcripts/{job_id}.json")["Body"] as stream:
        transcript = json.load(stream)
    if transcript.get("job_id") != job_id:
        return
    words = [
        item for item in transcript.get("results", {}).get("items", [])
        if item.get("type") == "pronunciation"
    ]
    text = " ".join(
        word.get("alternatives", [{}])[0].get("content", "")
        for word in words[:20]
    )
    start = float(words[0]["start_time"]) if words else 0.0
    end = float(words[-1]["end_time"]) if words else 0.0
    recipe = mock_recipe(job_id, text, start, end)

    try:
        s3.put_object(
            Bucket=bucket, Key=f"recipes/{job_id}.json", IfNoneMatch="*",
            ContentType="application/json", Body=json.dumps(recipe).encode(),
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("PreconditionFailed", "412"):
            raise

    change = {
        "Key": {"pk": job["pk"]},
        "ConditionExpression": (
            "execution_arn=:arn AND #status=:processing AND #stage=:stage "
            "AND deadline>:now AND #ttl>:now"
        ),
        "ExpressionAttributeNames": {
            "#status": "status", "#stage": "stage", "#ttl": "ttl",
        },
        "ExpressionAttributeValues": {
            ":arn": arn, ":processing": "processing", ":stage": "video_analysis",
            ":now": timestamp, ":completed": "completed", ":recipe": "recipe_generation",
        },
        "UpdateExpression": "SET #status=:completed, #stage=:recipe, completed_at=:now",
    }
    try:
        jobs.transact(db, [{"Update": change}, wf.lock(job)])
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        return
    jobs.mirror(s3, bucket, dict(job, status="completed", stage="recipe_generation"))
    log.info("mock_recipe_written", extra={"job_id": job_id, "stage": "recipe_generation"})
