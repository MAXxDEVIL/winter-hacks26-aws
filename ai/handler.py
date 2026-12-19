"""Recipe-generation Lambda handler for Developer 3.

Triggered by TranscriptionSucceededRule: a Step Functions
"Execution Status Change" event with detail.status == SUCCEEDED.

Event shape:
  {"detail": {"name": job_id, "executionArn": <stored ARN>, "status": "SUCCEEDED"}}

Inputs: uploads/{job_id}.mp4|webm and transcripts/{job_id}.json.
Outputs: analysis/{job_id}.json, recipes/{job_id}.json, status/{job_id}.json.
DynamoDB: conditional job completion (job#<job_id>) + lock delete (lock#*).
Duplicate processing is avoided with idempotent S3 writes (IfNoneMatch="*")
and a recipes-existence guard.
"""

import json
import logging
import os
import time
from typing import Any, Dict

import boto3
from botocore.exceptions import ClientError

from .agent import generate_recipe
from .schemas import Recipe
from .tools import put_s3_json, s3_object_exists, get_video, get_transcript
from .video_analysis import analyze_video

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def _table():
    return boto3.resource("dynamodb").Table(os.environ["JOB_TABLE"])


def _now() -> int:
    return int(time.time())


def _write_status(bucket: str, job_id: str, status: str, stage: str, error: str = None) -> None:
    payload: Dict[str, Any] = {"job_id": job_id, "status": status, "stage": stage}
    if error:
        payload["error"] = error
    put_s3_json(bucket, f"status/{job_id}.json", payload, if_none_match=True)


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    detail = event.get("detail", {}) if isinstance(event, dict) else {}
    job_id = detail.get("name")
    arn = detail.get("executionArn")

    if detail.get("status") != "SUCCEEDED" or not job_id or not arn:
        return {"job_id": job_id, "status": "ignored", "reason": "not a success event"}

    bucket = os.environ["VIDEO_BUCKET"]
    region = os.environ.get("AWS_REGION", "ap-south-1")
    now = _now()

    db = _table()
    job = db.get_item(Key={"pk": "job#" + job_id}, ConsistentRead=True).get("Item")
    if not job:
        return {"job_id": job_id, "status": "ignored", "reason": "job not found"}
    if (
        job["job_id"] != job_id
        or job.get("execution_arn") != arn
        or job["status"] != "processing"
        or job["stage"] != "video_analysis"
        or job["deadline"] <= now
        or job["ttl"] <= now
    ):
        return {"job_id": job_id, "status": "ignored", "reason": "stale or not ready"}

    # Duplicate-processing guard: recipe already written.
    if s3_object_exists(bucket, f"recipes/{job_id}.json"):
        return {"job_id": job_id, "status": "completed", "duplicate": True}

    try:
        recipe: Recipe = generate_recipe(job_id, bucket, region)
        try:
            put_s3_json(
                bucket, f"recipes/{job_id}.json", recipe.model_dump(),
                if_none_match=True,
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] in ("PreconditionFailed", "412"):
                return {"job_id": job_id, "status": "completed", "duplicate": True}
            raise

        # Persist raw video analysis (best-effort; never blocks recipe output).
        analysis_payload: Dict[str, Any] = {
            "job_id": job_id,
            "video_actions": [],
            "gestures": [],
            "utensils": [],
            "ingredients_observed": [],
            "cooking_cues": [],
            "timestamped_observations": [],
        }
        try:
            video_bytes, _ext = get_video(bucket, job_id)
            analysis_result = analyze_video(video_bytes)
            analysis_payload.update(analysis_result)
        except Exception as exc:  # pragma: no cover - analysis is best-effort
            logger.warning("Could not persist analysis for %s: %s", job_id, exc)
        put_s3_json(bucket, f"analysis/{job_id}.json", analysis_payload)

        _write_status(bucket, job_id, "completed", "recipe_generation")

        # Conditional DynamoDB: complete the job and delete the browser lock.
        change = {
            "Key": {"pk": "job#" + job_id},
            "ConditionExpression": (
                "execution_arn=:arn AND #status=:processing AND #stage=:stage "
                "AND deadline>:now AND #ttl>:now"
            ),
            "ExpressionAttributeNames": {"#status": "status", "#stage": "stage", "#ttl": "ttl"},
            "ExpressionAttributeValues": {
                ":arn": arn, ":processing": "processing", ":stage": "video_analysis",
                ":now": now, ":completed": "completed", ":recipe": "recipe_generation",
            },
            "UpdateExpression": "SET #status=:completed, #stage=:recipe, completed_at=:now",
        }
        lock_pk = job.get("lock_pk") or ("lock#" + job_id)
        lock = {
            "Key": {"pk": lock_pk},
            "ConditionExpression": "job_id=:job AND #ttl>:now",
            "ExpressionAttributeNames": {"#ttl": "ttl"},
            "ExpressionAttributeValues": {":job": job_id, ":now": now},
        }
        for params in (change, lock):
            params["TableName"] = db.name
        try:
            db.meta.client.transact_write_items(
                TransactItems=[{"Update": change}, {"Delete": lock}]
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            # Another writer won the race; recipe already persisted is idempotent.

        logger.info("recipe_written", extra={"job_id": job_id, "stage": "recipe_generation"})
        return {"job_id": job_id, "status": "completed", "stage": "recipe_generation"}

    except Exception as exc:  # pragma: no cover - depends on live AWS
        logger.exception("Recipe generation failed for job %s", job_id)
        _write_status(bucket, job_id, "failed", "recipe_generation", error=str(exc))
        return {"job_id": job_id, "status": "failed", "stage": "recipe_generation", "error": str(exc)}
