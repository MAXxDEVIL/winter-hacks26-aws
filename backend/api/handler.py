import base64
import hmac
import json
import logging
import os
from uuid import UUID, uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError


def response(code, **body):
    return {
        "statusCode": code,
        "headers": {"Content-Type": "application/json"},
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
        raise ValueError("Expected a JSON object")
    return data


def get_job(event, recipe_requested):
    raw_id = (event.get("pathParameters") or {}).get("job_id")
    if not isinstance(raw_id, str):
        return response(400, error="Invalid job ID")
    try:
        job_id = str(UUID(raw_id))
    except ValueError:
        return response(400, error="Invalid job ID")
    if job_id != raw_id.lower():
        return response(400, error="Invalid job ID")

    bucket = os.environ["VIDEO_BUCKET"]
    try:
        s3 = s3_client()
        job = read_json(s3, bucket, f"status/{job_id}.json")
        if job is None:
            return response(404, error="Job not found")
        status = job["status"]
        if job["job_id"] != job_id or status not in ("pending", "processing", "completed", "failed"):
            raise ValueError("Invalid job status")
        stage = job["stage"]
        if stage not in ("upload", "transcription", "video_analysis", "recipe_generation"):
            raise ValueError("Invalid job stage")
        if not recipe_requested or status == "failed":
            result = {"job_id": job_id, "status": status, "stage": stage}
            if status == "failed":
                result["error"] = "Job processing failed"
            return response(409 if recipe_requested else 200, **result)
        if status != "completed":
            return response(409, error="Recipe not ready")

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
            Params={"Bucket": bucket, "Key": f"uploads/{job_id}.mp4"},
            ExpiresIn=300,
        )
        return response(
            200, job_id=job_id, title=recipe["title"], ingredients=recipe["ingredients"],
            steps=recipe["steps"], playback_url=url,
        )
    except (BotoCoreError, ClientError, ValueError, KeyError, RecursionError):
        logging.exception("Could not retrieve job %s", job_id)
        return response(500, error="Could not retrieve job")


def handler(event, context):
    route = event.get("routeKey")
    if route == "GET /health":
        return response(200, status="ok")
    if route in ("GET /status/{job_id}", "GET /recipe/{job_id}"):
        return get_job(event, recipe_requested=route == "GET /recipe/{job_id}")
    if route != "POST /upload":
        return response(404, error="Route not found")

    token = os.environ.get("UPLOAD_AUTH_TOKEN")
    headers = event.get("headers") or {}
    auth = headers.get("authorization", headers.get("Authorization", ""))
    if not token or not isinstance(auth, str) or not hmac.compare_digest(
        auth.encode(), f"Bearer {token}".encode()
    ):
        return response(401, error="Unauthorized")

    try:
        body = event.get("body")
        if event.get("isBase64Encoded"):
            body = base64.b64decode(body, validate=True).decode()
        data = json.loads(body)
    except (TypeError, ValueError, RecursionError):
        return response(400, error="Expected a JSON object")
    if not isinstance(data, dict):
        return response(400, error="Expected a JSON object")

    filename = data.get("filename")
    if (
        not isinstance(filename, str)
        or not filename.isprintable()
        or "/" in filename
        or "\\" in filename
        or not filename.lower().endswith(".mp4")
        or not filename[:-4].strip()
    ):
        return response(400, error="Expected an MP4 filename without a path")
    if data.get("content_type") != "video/mp4":
        return response(400, error="Expected content_type video/mp4")

    job_id = str(uuid4())
    bucket = os.environ["VIDEO_BUCKET"]
    try:
        s3 = s3_client()
        url = s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": bucket, "Key": f"uploads/{job_id}.mp4", "ContentType": "video/mp4"},
            ExpiresIn=900,
        )
        s3.put_object(
            Bucket=bucket,
            Key=f"status/{job_id}.json",
            Metadata={"authorized-upload": "true"},
            ContentType="application/json",
            Body=json.dumps({"job_id": job_id, "status": "pending", "stage": "upload"}).encode(),
        )
    except (BotoCoreError, ClientError):
        logging.exception("Could not initialize upload for job %s", job_id)
        return response(500, error="Could not initialize upload")
    return response(200, job_id=job_id, upload_url=url, content_type="video/mp4")
