import json
import logging
import os
import re
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote_plus

import boto3
from botocore.exceptions import BotoCoreError, ClientError

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)
UPLOAD = re.compile(r"uploads/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.mp4")
MODEL = None
MODEL_NAME = None
RETRYABLE = {"SlowDown", "ThrottlingException", "RequestTimeout", "ServiceUnavailable", "InternalError"}


def env(name, default=None, cast=str):
    value = os.environ.get(name, default)
    return cast(value) if value not in (None, "") else default


def load_model():
    global MODEL, MODEL_NAME
    name = env("MODEL_SIZE", "small")
    path = env("MODEL_DIR", "/opt/model")
    if MODEL is None or MODEL_NAME != (name, path):
        from faster_whisper import WhisperModel

        start = time.perf_counter()
        MODEL = WhisperModel(path, device="cpu", compute_type=env("COMPUTE_TYPE", "int8"),
                             cpu_threads=env("CPU_THREADS", 2, int))
        MODEL_NAME = (name, path)
        log.info("model_ready", extra={"model": name, "load_seconds": round(time.perf_counter() - start, 3)})
    return MODEL


def duration_seconds(path):
    import av

    with av.open(path) as container:
        if container.duration is not None:
            return container.duration / 1_000_000
        end = 0.0
        for frame in container.decode(video=0):
            if frame.time is not None:
                end = max(end, frame.time + float(frame.duration * frame.time_base if frame.duration and frame.time_base else 0))
        return end


def check_budget(context):
    if context is None or not hasattr(context, "get_remaining_time_in_millis"):
        return
    if context.get_remaining_time_in_millis() < env("MIN_REMAINING_MS", 60000, int):
        raise TimeoutError("Insufficient Lambda time remaining")


def transcribe(path, job_id, context=None):
    max_seconds = env("MAX_VIDEO_SECONDS", 300, int)
    media_seconds = duration_seconds(path)
    if media_seconds <= 0:
        raise ValueError("Video has no playable media")
    if media_seconds > max_seconds:
        raise ValueError("Video exceeds maximum duration")

    check_budget(context)
    model = load_model()
    check_budget(context)
    start = time.perf_counter()
    segments, info = model.transcribe(
        path,
        language=env("LANGUAGE_CODE", "hi"),
        task="transcribe",
        beam_size=env("BEAM_SIZE", 5, int),
        word_timestamps=True,
        vad_filter=True,
    )
    items = []
    text = []
    for segment in segments:
        check_budget(context)
        text.append(segment.text.strip())
        for word in segment.words or []:
            items.append({
                "start_time": f"{word.start:.3f}",
                "end_time": f"{word.end:.3f}",
                "alternatives": [{"confidence": f"{max(0.0, min(1.0, word.probability)):.3f}", "content": word.word.strip()}],
                "type": "pronunciation",
            })
    if not items:
        raise ValueError("No speech detected")
    # Punctuation items carry no confidence or timestamps; never invent them.
    items.append({"alternatives": [{"content": "."}], "type": "punctuation"})
    transcript = " ".join(part for part in text if part).strip()
    result = {
        "jobName": f"andaaz-{job_id}",
        "accountId": env("ACCOUNT_ID", ""),
        "status": "COMPLETED",
        "results": {
            "language_code": getattr(info, "language", None) or env("LANGUAGE_CODE", "hi"),
            "transcripts": [{"transcript": transcript}],
            "items": items,
        },
    }
    log.info("transcribed", extra={"job_id": job_id, "media_seconds": round(media_seconds, 3),
                                   "inference_seconds": round(time.perf_counter() - start, 3),
                                   "segments": len(text), "words": len(items) - 1})
    return result


def put_status(s3, bucket, key, body, etag):
    s3.put_object(Bucket=bucket, Key=key, Body=json.dumps(body).encode(),
                  ContentType="application/json", IfMatch=etag)


def fail(s3, bucket, status_key, job, etag, message):
    job.update(status="failed", stage="transcription", error=message)
    try:
        put_status(s3, bucket, status_key, job, etag)
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "PreconditionFailed":
            return
        raise


def process(s3, bucket, key, job_id, event_object, context=None):
    status_key = f"status/{job_id}.json"
    started = time.perf_counter()
    try:
        obj = s3.get_object(Bucket=bucket, Key=status_key)
    except ClientError as exc:
        if exc.response["Error"]["Code"] in {"NoSuchKey", "404"}:
            return
        raise
    with obj["Body"] as stream:
        if obj.get("Metadata", {}).get("authorized-upload") != "true":
            return
        job = json.load(stream)
    if (job.get("job_id"), job.get("status"), job.get("stage")) != (job_id, "pending", "upload"):
        return

    head = s3.head_object(Bucket=bucket, Key=key)
    if event_object.get("eTag") and event_object["eTag"].strip('"') != head["ETag"].strip('"'):
        return
    if head.get("ContentType") != "video/mp4":
        fail(s3, bucket, status_key, dict(job), obj["ETag"], "Expected an MP4 video")
        return
    size = int(head.get("ContentLength", 0))
    if not 0 < size <= env("MAX_VIDEO_BYTES", 104857600, int):
        fail(s3, bucket, status_key, dict(job), obj["ETag"], "Invalid video size")
        return

    processing = {**job, "status": "processing", "stage": "transcription"}
    try:
        put_status(s3, bucket, status_key, processing, obj["ETag"])
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "PreconditionFailed":
            return
        raise

    path = Path(tempfile.gettempdir()) / f"{job_id}.mp4"
    try:
        with path.open("wb") as handle:
            s3.download_fileobj(bucket, key, handle)
        transcript = transcribe(str(path), job_id, context)
        s3.put_object(Bucket=bucket, Key=f"transcripts/{job_id}.json",
                      Body=json.dumps(transcript, ensure_ascii=False).encode(),
                      ContentType="application/json")
        current = s3.get_object(Bucket=bucket, Key=status_key)
        with current["Body"] as stream:
            latest = json.load(stream)
        if (latest.get("job_id"), latest.get("status"), latest.get("stage")) != (job_id, "processing", "transcription"):
            return
        done = {**latest, "status": "processing", "stage": "video_analysis"}
        done.pop("error", None)
        put_status(s3, bucket, status_key, done, current["ETag"])
        log.info("job_done", extra={"job_id": job_id, "total_seconds": round(time.perf_counter() - started, 3)})
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        if code in RETRYABLE or code.endswith("ServiceException"):
            raise
        log.warning("permanent_aws_failure", extra={"job_id": job_id, "aws_code": code})
        try:
            current = s3.get_object(Bucket=bucket, Key=status_key)
            with current["Body"] as stream:
                latest = json.load(stream)
            if latest.get("status") == "processing" and latest.get("stage") == "transcription":
                fail(s3, bucket, status_key, latest, current["ETag"], "Could not transcribe video")
        except ClientError:
            log.warning("status_update_failed", extra={"job_id": job_id})
    except (ValueError, RuntimeError, OSError) as exc:
        log.warning("transcription_failed", extra={"job_id": job_id, "error": type(exc).__name__})
        try:
            current = s3.get_object(Bucket=bucket, Key=status_key)
            with current["Body"] as stream:
                latest = json.load(stream)
            if latest.get("status") == "processing" and latest.get("stage") == "transcription":
                message = str(exc) if str(exc) in {
                    "Expected an MP4 video", "Invalid video size", "Video exceeds maximum duration",
                    "Video has no playable media", "No speech detected",
                } else "Could not transcribe video"
                fail(s3, bucket, status_key, latest, current["ETag"], message)
        except ClientError:
            log.warning("status_update_failed", extra={"job_id": job_id})
    finally:
        path.unlink(missing_ok=True)


def handler(event, context):
    bucket = env("VIDEO_BUCKET")
    s3 = boto3.client("s3")
    retry = False
    for record in event.get("Records", []):
        source = record.get("s3", {})
        if not record.get("eventName", "").startswith("ObjectCreated:"):
            continue
        if source.get("bucket", {}).get("name") != bucket:
            continue
        event_object = source.get("object", {})
        match = UPLOAD.fullmatch(unquote_plus(event_object.get("key", "")))
        if not match:
            log.warning("invalid_upload_key")
            continue
        key, job_id = match.group(), match.group(1)
        try:
            process(s3, bucket, key, job_id, event_object, context)
        except (ClientError, BotoCoreError) as exc:
            code = exc.response["Error"]["Code"] if isinstance(exc, ClientError) else type(exc).__name__
            log.error("aws_retryable", extra={"job_id": job_id, "aws_code": code})
            retry = True
    if retry:
        raise RuntimeError("Retry transcription event")
