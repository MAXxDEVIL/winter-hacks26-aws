import base64
import hmac
import ipaddress
import json
import os
import secrets
import time
from datetime import datetime, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

if __package__:
    from . import jobs
else:
    import jobs


IST = ZoneInfo("Asia/Kolkata")
FORMATS = {"video/mp4": ".mp4", "video/webm": ".webm"}


def valid_uuid(value):
    if not isinstance(value, str):
        return False
    try:
        parsed = UUID(value)
    except ValueError:
        return False
    return parsed.version == 4 and str(parsed) == value.lower()


def parse(event):
    try:
        raw = event["body"]
        if not isinstance(raw, str) or len(raw) > 8192:
            raise ValueError
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw, validate=True).decode()
        data = json.loads(raw)
        ip = event["requestContext"]["http"]["sourceIp"]
        if not isinstance(ip, str) or "%" in ip:
            raise ValueError
        address = ipaddress.ip_address(ip)
        if address.version == 6 and address.ipv4_mapped:
            address = address.ipv4_mapped
        if not isinstance(data, dict) or set(data) != {
            "filename", "content_type", "size_bytes", "duration_seconds",
            "browser_id", "source", "idempotency_key",
        }:
            raise ValueError
        for field in ("browser_id", "idempotency_key"):
            if not valid_uuid(data[field]):
                raise ValueError
            data[field] = data[field].lower()
        name = data["filename"]
        ext = FORMATS[data["content_type"]]
        if (not isinstance(name, str) or len(name) > 255 or not name.isprintable()
                or "/" in name or "\\" in name or not name.lower().endswith(ext)
                or not name[:-len(ext)].strip() or data["source"] not in ("upload", "recording")
                or data["browser_id"] == data["idempotency_key"]):
            raise ValueError
    except (KeyError, TypeError, ValueError, RecursionError):
        raise ValueError("Invalid upload request or source IP") from None
    size, duration = data["size_bytes"], data["duration_seconds"]
    if type(size) is not int or not 0 < size <= jobs.max_bytes():
        raise ValueError(f"Expected 1–{jobs.max_bytes()} bytes")
    limit = jobs.guest_seconds(data["source"])
    if type(duration) not in (int, float) or not 0 < duration <= limit:
        raise ValueError(f"Duration must be positive and at most {limit} seconds")
    return data, str(address)


def keyed(value):
    secret = os.environ["GUEST_KEY"]
    if len(secret) < 32:
        raise RuntimeError("Invalid guest configuration")
    return hmac.digest(secret.encode(), value.encode(), "sha256").hex()


def token(job, request_id):
    return keyed(f"token:{job['job_id']}:{job['nonce']}:{request_id}")


def authorize(data, address, s3):
    db = jobs.table()
    timestamp = jobs.now()
    local = datetime.fromtimestamp(timestamp, IST)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    prefix = f"day#{local.date()}#"
    browser = data["browser_id"]
    ip = keyed("ip:" + address)
    counters = [
        ("ip", prefix + "ip#" + ip, int(os.environ["IP_DAILY_LIMIT"])),
        ("browser", prefix + "browser#" + browser, int(os.environ["BROWSER_DAILY_LIMIT"])),
        ("global", prefix + "global", int(os.environ["GLOBAL_DAILY_LIMIT"])),
    ]
    request_id = data["idempotency_key"]
    request_pk = "request#" + keyed("request:" + request_id)
    fingerprint = keyed(ip + json.dumps(data, sort_keys=True))
    job_id = str(uuid4())
    deadline = timestamp + int(os.environ["UPLOAD_SECONDS"])
    ttl = timestamp + int(os.environ["JOB_DAYS"]) * 86400
    job = {
        "pk": "job#" + job_id, "job_id": job_id, "lock_pk": "lock#" + browser,
        "key": f"uploads/{job_id}{FORMATS[data['content_type']]}",
        "size_bytes": data["size_bytes"], "content_type": data["content_type"],
        "duration": str(data["duration_seconds"]), "source": data["source"],
        "status": "pending", "stage": "upload", "deadline": deadline, "ttl": ttl,
        "nonce": secrets.token_hex(32),
    }
    job["token_hash"] = jobs.digest(token(job, request_id))
    actions = [
        {"Update": {
            "Key": {"pk": pk}, "UpdateExpression": "SET #ttl = :ttl ADD used_slots :one",
            "ConditionExpression": "attribute_not_exists(pk) OR used_slots < :limit",
            "ExpressionAttributeNames": {"#ttl": "ttl"},
            "ExpressionAttributeValues": {":ttl": int(midnight.timestamp()) + 86400,
                                          ":one": 1, ":limit": limit},
        }} for _, pk, limit in counters
    ]
    for item in (
        {"pk": job["lock_pk"], "job_id": job_id, "ttl": deadline},
        {"pk": request_pk, "job_pk": job["pk"], "fingerprint": fingerprint, "ttl": ttl},
    ):
        actions.append({"Put": {
            "Item": item, "ConditionExpression": "attribute_not_exists(pk) OR #ttl <= :now",
            "ExpressionAttributeNames": {"#ttl": "ttl"}, "ExpressionAttributeValues": {":now": timestamp},
        }})
    actions.append({"Put": {"Item": job, "ConditionExpression": "attribute_not_exists(pk)"}})
    for attempt in range(4):
        try:
            jobs.transact(db, actions)
            break
        except db.meta.client.exceptions.TransactionCanceledException as exc:
            replay = jobs.read(db, request_pk)
            if replay and replay["ttl"] > timestamp:
                if not hmac.compare_digest(replay["fingerprint"], fingerprint):
                    return 409, {"error": "Idempotency key conflict"}
                job = jobs.read(db, replay["job_pk"])
                if not job or jobs.state(job, jobs.now()) != "pending":
                    return 409, {"error": "Upload reservation closed"}
                break
            reasons = exc.response.get("CancellationReasons", [])
            for (kind, _, _), reason in zip(counters, reasons):
                if reason["Code"] == "ConditionalCheckFailed":
                    return 429, {"error": "Daily quota exhausted", "restriction": kind,
                                 "retry_at": int(midnight.timestamp())}
            if len(reasons) > 3 and reasons[3]["Code"] == "ConditionalCheckFailed":
                lock = jobs.read(db, job["lock_pk"])
                if lock and lock["ttl"] > timestamp:
                    return 429, {"error": "Active job", "restriction": "active_job",
                                 "retry_at": int(lock["ttl"])}
            if attempt == 3:
                raise
            time.sleep(0.05 * 2**attempt)

    remaining = min(limit - int(jobs.read(db, pk)["used_slots"]) for _, pk, limit in counters)
    bucket = os.environ["VIDEO_BUCKET"]
    jobs.mirror(s3, bucket, job)
    expires = int(job["deadline"]) - jobs.now()
    if expires <= 0:
        return 409, {"error": "Upload reservation expired"}
    url = s3.generate_presigned_url(
        "put_object", Params={"Bucket": bucket, "Key": job["key"], "ContentType": job["content_type"],
                              "ContentLength": int(job["size_bytes"]), "IfNoneMatch": "*"},
        ExpiresIn=expires,
    )
    return 200, {"job_id": job["job_id"], "job_token": token(job, request_id),
                 "upload_url": url, "content_type": job["content_type"], "expires_in": expires,
                 "remaining_daily_uploads": max(0, remaining)}
