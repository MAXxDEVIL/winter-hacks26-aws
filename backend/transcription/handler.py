import json
import logging
import os
import shutil
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote_plus

import boto3
from botocore.exceptions import BotoCoreError, ClientError

if __package__:
    from backend.api import jobs, workflow

    from .media import flac, inspect_video
else:
    import jobs
    import workflow
    from media import flac, inspect_video

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)
UPLOAD = workflow.UPLOAD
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
    max_seconds = jobs.guest_seconds(job["source"]) if job else env("MAX_VIDEO_SECONDS", 150, int)
    media_seconds = inspect_video(path, max_seconds, lambda: check_budget(context))
    if media_seconds > max_seconds:
        raise ValueError("Video exceeds maximum duration")
    if job and abs(media_seconds - float(job["duration"])) > 2:
        raise ValueError("Duration mismatch")

    return recognize(path, job_id, context, media_seconds)


def recognize(path, job_id, context, media_seconds, allow_silence=False):
    check_budget(context)
    model = load_model()
    check_budget(context)
    start = time.perf_counter()
    segments, info = model.transcribe(
        path,
        language=os.environ.get("LANGUAGE_CODE", "hi") or None,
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
    if not items and not allow_silence:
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


@workflow.measured
def prepare(event, context):
    db = jobs.table()
    job = workflow.active(db, event)
    workflow.renew(db, job)
    s3 = boto3.client("s3")
    jobs.mirror(s3, workflow.bucket(), job)
    source = s3.get_object(Bucket=workflow.bucket(), Key=job["key"], IfMatch=job["object_etag"])
    length, overlap = int(os.environ["CHUNK_SECONDS"]), int(os.environ["OVERLAP_SECONDS"])
    with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryFile() as pcm:
        path = Path(directory) / Path(job["key"]).name
        with source["Body"] as body, path.open("wb") as target:
            if (source["ContentType"] != job["content_type"] or source["ETag"] != job["object_etag"]
                    or not 0 < source["ContentLength"] == job["size_bytes"] <= jobs.max_bytes()):
                raise ValueError("Invalid source")
            shutil.copyfileobj(body, target, 1024 * 1024)
        if path.stat().st_size != job["size_bytes"]:
            raise ValueError("Invalid video size")
        limit = jobs.guest_seconds(job["source"])
        seconds = inspect_video(str(path), limit, lambda: check_budget(context), pcm)
        if seconds > limit or abs(seconds - float(job["duration"])) > 2:
            raise ValueError("Duration mismatch")
        samples = pcm.tell() // 2
        chunks = workflow.manifest(job["job_id"], samples, length, overlap)
        tags = []
        for chunk in chunks:
            check_budget(context)
            tags.append(workflow.put_once(s3, chunk["key"], flac(pcm, chunk), "audio/flac"))
    change = workflow.update(
        job, "SET samples=:samples, chunk_seconds=:length, overlap_seconds=:overlap, "
        "total_chunks=:count, completed_chunks=if_not_exists(completed_chunks,:zero), chunk_etags=:tags",
        samples=samples, length=length, overlap=overlap, count=len(chunks), zero=0, tags=tags,
    )
    change["ConditionExpression"] += " AND (attribute_not_exists(chunk_etags) OR chunk_etags=:tags)"
    db.update_item(**change)
    return {"chunks": chunks, "concurrency": int(os.environ["MAP_CONCURRENCY"])}


@workflow.measured
def chunk_handler(event, context):
    db = jobs.table()
    job = workflow.active(db, event)
    chunk = event["chunk"]
    index = chunk["index"]
    chunks = workflow.expected(job)
    if type(index) is not int or not 0 <= index < len(chunks) or chunks[index] != chunk:
        raise ValueError("Invalid chunk")
    if index in job.get("done", set()):
        return index
    s3 = boto3.client("s3")
    tag = job["chunk_etags"][index]
    source = s3.get_object(Bucket=workflow.bucket(), Key=chunk["key"], IfMatch=tag)
    with tempfile.NamedTemporaryFile(suffix=".flac") as path, source["Body"] as body:
        shutil.copyfileobj(body, path)
        path.flush()
        result = recognize(path.name, job["job_id"], context, chunk["duration"], allow_silence=True)
    identity = {"arn": event["arn"], "chunk": chunk, "etag": tag}
    output = {**identity, "results": result["results"]}
    workflow.put_once(s3, workflow.result_key(chunk), json.dumps(output, sort_keys=True).encode(), identity=identity)
    change = workflow.update(job, "ADD done :done, completed_chunks :one", done={index}, one=1, index=index)
    change["ConditionExpression"] += " AND NOT contains(done,:index)"
    try:
        db.update_item(**change)
    except db.meta.client.exceptions.ConditionalCheckFailedException:
        if index not in workflow.active(db, event).get("done", set()):
            raise
    return index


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
