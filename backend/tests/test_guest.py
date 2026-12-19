import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Barrier, Lock
from unittest.mock import Mock
from uuid import uuid4

import pytest
from botocore.exceptions import EndpointConnectionError

from backend.api import guest, handler, jobs


@pytest.fixture
def data(db, monkeypatch):
    s3 = Mock()
    s3.generate_presigned_url.return_value = "signed"
    monkeypatch.setattr(handler, "s3_client", lambda: s3)
    return {"filename": "dish.webm", "content_type": "video/webm", "size_bytes": 300000000,
            "duration_seconds": 150, "source": "recording", "browser_id": str(uuid4()),
            "idempotency_key": str(uuid4())}


def post(data, ip="::ffff:192.0.2.1"):
    result = handler.handler({"routeKey": "POST /upload", "body": json.dumps(data),
                              "headers": {"x-forwarded-for": "10.0.0.1"},
                              "requestContext": {"http": {"sourceIp": ip}}}, None)
    return result["statusCode"], json.loads(result["body"])


def fresh(data, **changes):
    return {**data, "idempotency_key": str(uuid4()), **changes}


@pytest.mark.parametrize("field,bad", [
    ("size_bytes", 300000001), ("size_bytes", -1), ("size_bytes", True),
    ("duration_seconds", 151), ("duration_seconds", 0), ("duration_seconds", float("nan")),
    ("duration_seconds", "1"), ("browser_id", "bad"), ("browser_id", str(uuid4()).replace("-", "")),
    ("idempotency_key", "bad"), ("source", "camera"), ("filename", "wrong.mp4"),
    ("content_type", []), ("extra", "no"),
])
def test_invalid(data, field, bad, db):
    assert post({**data, field: bad})[0] == 400
    assert not db.scan()["Items"]


def test_ip(data):
    for ip in (None, "broken", "fe80::1%a"):
        assert post(data, ip)[0] == 400
    assert post(data, "2001:db8::1")[1]["job_token"] == post(data, "2001:0db8::1")[1]["job_token"]


@pytest.mark.parametrize("enabled,source,limit", [
    ("false", "recording", 600), ("false", "upload", 600),
    ("true", "upload", 600), ("true", "recording", 1200),
])
def test_recording_policy(data, monkeypatch, enabled, source, limit):
    monkeypatch.setenv("MAX_VIDEO_SECONDS", "1200")
    monkeypatch.setenv("ALLOW_RECORDING_TESTS", enabled)
    assert jobs.guest_seconds(source) == limit
    assert post(dict(data, source=source, duration_seconds=limit + 1))[0] == 400
    assert post(dict(data, source=source, duration_seconds=limit))[0] == 200


@pytest.mark.parametrize("kind", ["ip", "browser", "global"])
def test_quota_atomicity(data, db, monkeypatch, kind):
    monkeypatch.setenv(kind.upper() + "_DAILY_LIMIT", "1")
    assert post(data)[0] == 200
    before = db.scan()["Items"]
    monkeypatch.setattr(jobs, "now", lambda: 1800000900)
    request = fresh(data, browser_id=data["browser_id"] if kind == "browser" else str(uuid4()))
    code, body = post(request, "192.0.2.1" if kind == "ip" else "192.0.2.2")
    assert code == 429 and body["restriction"] == kind
    assert datetime.fromtimestamp(body["retry_at"], guest.IST).hour == 0
    assert db.scan()["Items"] == before


def test_midnight(data, db, monkeypatch):
    midnight = int(datetime(2026, 12, 19, tzinfo=guest.IST).timestamp())
    monkeypatch.setenv("GLOBAL_DAILY_LIMIT", "1")
    monkeypatch.setattr(jobs, "now", lambda: midnight - 1)
    assert post(data)[0] == 200
    other = fresh(data, browser_id=str(uuid4()))
    assert post(other)[1]["retry_at"] == midnight
    monkeypatch.setattr(jobs, "now", lambda: midnight)
    assert post(other)[0] == 200
    assert len([i for i in db.scan()["Items"] if i["pk"].endswith("#global")]) == 2


def test_replay_and_expiry(data, db, monkeypatch):
    code, body = post(data)
    assert code == 200 and body["remaining_daily_uploads"] == 2
    records = str(db.scan()["Items"])
    for sensitive in (body["job_token"], data["idempotency_key"], "192.0.2.1"):
        assert sensitive not in records
    monkeypatch.setattr(jobs, "now", lambda: 1800000100)
    assert post(data, "192.0.2.1") == (200, {**body, "expires_in": 800})
    assert post({**data, "size_bytes": 1})[0] == 409
    assert post(data, "192.0.2.2")[0] == 409
    assert post(fresh(data))[1]["restriction"] == "active_job"
    monkeypatch.setattr(jobs, "now", lambda: 1800000900)
    assert post(data)[0] == 409
    assert post(fresh(data))[1]["remaining_daily_uploads"] == 1
    old = jobs.read(db, "job#" + body["job_id"])
    assert not jobs.transition(db, old, "processing", "old")


def test_db_outage(data, monkeypatch):
    err = EndpointConnectionError(endpoint_url="private")
    monkeypatch.setattr(jobs, "table", Mock(side_effect=err))
    code, body = post(data)
    assert code == 500 and "private" not in str(body)
    result = handler.handler({"routeKey": "GET /status/{job_id}", "pathParameters": {"job_id": str(uuid4())},
                              "headers": {"authorization": "Bearer " + "a" * 64}}, None)
    assert result["statusCode"] == 500


def test_races_and_stale_claim(data, db, monkeypatch):
    # Moto isn't thread-safe. Serialize just the DB transactions, like DynamoDB.
    lock = Lock()
    barrier = Barrier(2)
    transact = jobs.transact

    def concurrent(table, actions):
        barrier.wait(timeout=5)
        with lock:
            transact(table, actions)

    monkeypatch.setattr(jobs, "transact", concurrent)
    with ThreadPoolExecutor(2) as pool:
        results = sorted(pool.map(post, [data, fresh(data)]))
        assert [code for code, _ in results] == [200, 429]
        job = jobs.read(db, "job#" + results[0][1]["job_id"])
        claims = pool.map(lambda tag: jobs.transition(db, job.copy(), "processing", tag), ["a", "b"])
        assert sorted(claims) == [False, True]
    monkeypatch.setattr(jobs, "transact", transact)
    claimed = jobs.read(db, job["pk"])
    monkeypatch.setattr(jobs, "now", lambda: 1800000901)
    assert post(fresh(data))[0] == 429
    monkeypatch.setattr(jobs, "now", lambda: 1800000960)
    assert jobs.state(claimed, jobs.now()) == "expired"
    new = post(fresh(data))[1]
    assert new["remaining_daily_uploads"] == 1
    assert not jobs.transition(db, claimed, "failed", claimed["object_etag"])
    assert jobs.read(db, claimed["lock_pk"])["job_id"] == new["job_id"]


def test_product_limits(data, monkeypatch):
    monkeypatch.setenv("MAX_VIDEO_SECONDS", "1500")
    assert jobs.max_seconds("upload") == 600
    assert jobs.max_seconds("recording") == 1200
    assert post({**data, "duration_seconds": 1201})[0] == 400
    assert post({**data, "source": "upload", "duration_seconds": 601})[0] == 400
