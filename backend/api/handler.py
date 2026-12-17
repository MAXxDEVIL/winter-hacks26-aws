import base64
import json
import logging
import os
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError


def response(code, **body):
    return {
        "statusCode": code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, separators=(",", ":")),
    }


def handler(event, context):
    route = event.get("routeKey")
    if route == "GET /health":
        return response(200, status="ok")
    if route != "POST /upload":
        return response(404, error="Route not found")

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
        # Use the regional endpoint to avoid redirects on browser preflight.
        config = Config(signature_version="s3v4", s3={"addressing_style": "virtual"})
        s3 = boto3.client("s3", config=config)
        url = s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": bucket, "Key": f"uploads/{job_id}.mp4", "ContentType": "video/mp4"},
            ExpiresIn=900,
        )
        s3.put_object(
            Bucket=bucket,
            Key=f"status/{job_id}.json",
            ContentType="application/json",
            Body=json.dumps({"job_id": job_id, "status": "pending", "stage": "upload"}).encode(),
        )
    except (BotoCoreError, ClientError):
        logging.exception("Could not initialize upload for job %s", job_id)
        return response(500, error="Could not initialize upload")
    return response(200, job_id=job_id, upload_url=url, content_type="video/mp4")
