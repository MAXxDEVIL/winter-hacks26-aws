import json
import logging
import os
import re
import shutil
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote_plus

import boto3
from botocore.exceptions import BotoCoreError, ClientError

if __package__:
    from backend.api import jobs

    from .media import inspect_video
else:
    import jobs
    from media import inspect_video

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)
UPLOAD = re.compile(r"uploads/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(mp4|webm)")
MODEL = None
MODEL_NAME = None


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


def check_budget(context):
    if context is None or not hasattr(context, "get_remaining_time_in_millis"):
        return
    if context.get_remaining_time_in_millis() < env("MIN_REMAINING_MS", 60000, int):
        raise TimeoutError("Insufficient Lambda time remaining")


def transcribe(path, job_id, context=None, job=None):
    check_budget(context)
    max_seconds = jobs.max_seconds(job["source"]) if job else env("MAX_VIDEO_SECONDS", 150, int)
    media_seconds = inspect_video(path, max_seconds, lambda: check_budget(context))
    if media_seconds > max_seconds:
        raise ValueError("Video exceeds maximum duration")
    if job and abs(media_seconds - float(job["duration"])) > 2:
        raise ValueError("Duration mismatch")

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


def process(s3, bucket, key, job_id, event_object, context=None):
    started = time.perf_counter()
    db = jobs.table()
    job = jobs.read(db, "job#" + job_id)
    if (not job or job["key"] != key or job["job_id"] != job_id or job["stage"] != "upload"
            or jobs.state(job, jobs.now()) != "pending"):
        return

    head = s3.head_object(Bucket=bucket, Key=key)
    etag = head["ETag"]
    if event_object["eTag"].strip('"') != etag.strip('"'):
        return
    if not jobs.transition(db, job, "processing", etag):
        return

    path = Path(tempfile.gettempdir()) / Path(key).name
    message = None
    try:
        jobs.mirror(s3, bucket, job)
        if head.get("ContentType") != job["content_type"]:
            raise ValueError("Unexpected video type")
        size = head.get("ContentLength", 0)
        if not 0 < size <= jobs.max_bytes() or size != job["size_bytes"]:
            raise ValueError("Invalid video size")
        obj = s3.get_object(Bucket=bucket, Key=key, IfMatch=etag)
        with obj["Body"] as stream, path.open("wb") as handle:
            shutil.copyfileobj(stream, handle, length=1024 * 1024)
        if path.stat().st_size != size:
            raise ValueError("Invalid video size")
        transcript = transcribe(str(path), job_id, context, job)
        s3.put_object(Bucket=bucket, Key=f"transcripts/{job_id}.json",
                      Body=json.dumps(transcript, ensure_ascii=False).encode(),
                      ContentType="application/json", IfNoneMatch="*")
    except (BotoCoreError, ClientError):
        raise
    except Exception as exc:  # noqa: BLE001 - terminalize decoder/model failure without exposing detail
        log.warning("transcription_failed", extra={"job_id": job_id, "error": type(exc).__name__})
        message = str(exc) if str(exc) in {
            "Unexpected video type", "Invalid video size", "Video exceeds maximum duration",
            "Video has no playable media", "No speech detected", "Duration mismatch",
        } else "Could not transcribe video"
    finally:
        path.unlink(missing_ok=True)
    next_state = "failed" if message else "processing"
    if jobs.transition(db, job, next_state, etag):
        jobs.mirror(s3, bucket, job, message)
        log.info("job_done", extra={"job_id": job_id, "total_seconds": round(time.perf_counter() - started, 3)})


def handler(event, context):
    bucket = env("VIDEO_BUCKET")
    if not bucket or not isinstance(event, dict) or not isinstance(event.get("Records"), list):
        return
    s3 = boto3.client("s3")
    retry = False
    for record in event.get("Records", []):
        try:
            source = record["s3"]
            if record["eventName"] != "ObjectCreated:Put" or source["bucket"]["name"] != bucket:
                continue
            event_object = source["object"]
            if not isinstance(event_object["eTag"], str) or not isinstance(event_object["key"], str):
                continue
            match = UPLOAD.fullmatch(unquote_plus(event_object["key"]))
        except (KeyError, TypeError):
            continue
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
