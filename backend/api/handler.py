import hmac
import json
import logging
import os
import re

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

if __package__:
    from . import guest, jobs
else:
    import guest
    import jobs


log = logging.getLogger(__name__)


def response(code, **body):
    return {
        "statusCode": code,
        "headers": {"Content-Type": "application/json", "Cache-Control": "private, no-store"},
        "body": json.dumps(body, separators=(",", ":")),
    }


def s3_client():
    # Use the regional endpoint to avoid redirects on browser preflight.
    config = Config(signature_version="s3v4", s3={"addressing_style": "virtual"})
    return boto3.client("s3", config=config)


def read_json(s3, bucket, key):
    try:
        obj = s3.get_object(Bucket=bucket, Key=key)
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        if code in ("NoSuchKey", "404"):
            return None
        # Without unrestricted ListBucket, S3 can return 403 for missing keys.
        if code in ("AccessDenied", "403"):
            result = s3.list_objects_v2(Bucket=bucket, Prefix=key, MaxKeys=1)
            if not any(item["Key"] == key for item in result.get("Contents", [])):
                return None
        raise
    with obj["Body"] as stream:
        data = json.load(stream)
    if not isinstance(data, dict):
        raise TypeError("Expected a JSON object")
    return data


def get_job(event, recipe_requested):
    params = event.get("pathParameters")
    if not isinstance(params, dict) or not guest.valid_uuid(params.get("job_id")):
        return response(400, error="Invalid job ID")
    job_id = params["job_id"].lower()
    headers = event.get("headers") or {}
    if not isinstance(headers, dict):
        return response(401, error="Job token required")
    auth = headers.get("authorization", headers.get("Authorization", ""))
    if not isinstance(auth, str) or not re.fullmatch(r"(?i:Bearer) [0-9a-f]{64}", auth):
        return response(401, error="Job token required")

    bucket = os.environ["VIDEO_BUCKET"]
    try:
        job = jobs.read(jobs.table(), "job#" + job_id)
        timestamp = jobs.now()
        if (not job or job["ttl"] <= timestamp or
                not hmac.compare_digest(job["token_hash"], jobs.digest(auth[7:]))):
            return response(404, error="Job not found")
        status = jobs.state(job, timestamp)
        if job["job_id"] != job_id or status not in ("pending", "processing", "completed", "failed", "expired"):
            raise ValueError("Invalid job status")
        stage = job["stage"]
        if stage not in ("upload", "transcription", "video_analysis", "recipe_generation"):
            raise ValueError("Invalid job stage")
        if not recipe_requested or status in ("failed", "expired"):
            result = {"job_id": job_id, "status": status, "stage": stage}
            if status == "failed":
                result["error"] = "Job processing failed"
            if status == "expired":
                result["error"] = "Job expired"
            return response(409 if recipe_requested else 200, **result)
        if status != "completed":
            return response(409, error="Recipe not ready")

        s3 = s3_client()
        recipe = read_json(s3, bucket, f"recipes/{job_id}.json")
        if recipe is None:
            return response(409, error="Recipe not ready")
        if (
            recipe["job_id"] != job_id
            or not isinstance(recipe["title"], str)
            or not isinstance(recipe["ingredients"], list)
            or not isinstance(recipe["steps"], list)
        ):
            raise ValueError("Invalid recipe")
        url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket, "Key": job["key"], "ResponseCacheControl": "private, no-store"},
            ExpiresIn=min(int(os.environ["PLAYBACK_SECONDS"]), int(job["ttl"]) - timestamp),
        )
        return response(
            200, job_id=job_id, title=recipe["title"], ingredients=recipe["ingredients"],
            steps=recipe["steps"], playback_url=url,
        )
    except (BotoCoreError, ClientError, ValueError, TypeError, KeyError, RecursionError):
        log.error("Could not retrieve job")
        return response(500, error="Could not retrieve job")


def handler(event, context):
    if not isinstance(event, dict):
        return response(400, error="Invalid request")
    route = event.get("routeKey")
    if route == "GET /health":
        return response(200, status="ok")
    if route in ("GET /status/{job_id}", "GET /recipe/{job_id}"):
        return get_job(event, recipe_requested=route == "GET /recipe/{job_id}")
    if route != "POST /upload":
        return response(404, error="Route not found")

    try:
        try:
            data, address = guest.parse(event)
        except ValueError as exc:
            return response(400, error=str(exc))
        code, body = guest.authorize(data, address, s3_client())
        if code == 429:
            log.warning("quota_rejected", extra={"restriction": body["restriction"]})
        return response(code, **body)
    except (BotoCoreError, ClientError, KeyError, ValueError, TypeError, RuntimeError):
        log.error("Could not initialize upload")
        return response(500, error="Could not initialize upload")
