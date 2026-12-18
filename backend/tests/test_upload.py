import base64
import json
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import boto3
import pytest
from botocore.exceptions import ClientError

from backend.api.handler import handler

BODY = json.dumps({"filename": "recipe.MP4", "content_type": "video/mp4",
                   "browser_id": str(uuid4()), "idempotency_key": str(uuid4()),
                   "source": "upload", "size_bytes": 100, "duration_seconds": 10})


@pytest.fixture
def upload(db):
    return {"routeKey": "POST /upload", "requestContext": {"http": {"sourceIp": "192.0.2.1"}}}


@pytest.fixture
def put(monkeypatch, db):
    monkeypatch.setenv("VIDEO_BUCKET", "test-videos")
    session = boto3.Session("test", "secret", region_name="ap-south-1")
    put = Mock()

    def client(*args, **kwargs):
        s3 = session.client(*args, **kwargs)
        s3.put_object = put
        return s3

    monkeypatch.setattr(boto3, "client", client)
    return put


def test_upload(put, upload):
    ids = set()
    for encoded in (False, True):
        fresh = json.dumps({**json.loads(BODY), "browser_id": str(uuid4()), "idempotency_key": str(uuid4())})
        body = base64.b64encode(fresh.encode()).decode() if encoded else fresh
        result = handler({**upload, "body": body, "isBase64Encoded": encoded}, None)
        assert result["statusCode"] == 200
        data = json.loads(result["body"])
        assert set(data) == {"job_id", "upload_url", "content_type", "job_token", "expires_in", "remaining_daily_uploads"}
        assert len(bytes.fromhex(data["job_token"])) == 32
        assert data["remaining_daily_uploads"] == 2 - len(ids)
        assert data["content_type"] == "video/mp4"
        job = data["job_id"]
        assert UUID(job).version == 4
        ids.add(job)
        url = urlsplit(data["upload_url"])
        assert url.scheme == "https"
        assert url.hostname == "test-videos.s3.ap-south-1.amazonaws.com"
        assert url.path == f"/uploads/{job}.mp4"
        query = parse_qs(url.query)
        assert query["X-Amz-Expires"] == ["900"]
        assert query["X-Amz-SignedHeaders"] == ["content-length;content-type;host;if-none-match"]
        status = put.call_args.kwargs
        assert status["Bucket"] == "test-videos"
        assert status["Key"] == f"status/{job}.json"
        assert status["ContentType"] == "application/json"
        assert status["Metadata"] == {"authorized-upload": "true"}
        assert json.loads(status["Body"]) == {"job_id": job, "status": "pending", "stage": "upload"}
    assert len(ids) == put.call_count == 2


@pytest.mark.parametrize("body", [
    None, "{", "[]", "{}", '{"filename":"a.mp4"}',
    *[json.dumps({**json.loads(BODY), "filename": name})
      for name in (None, 1, "", ".mp4", "../a.mp4", "a.mov")],
    BODY.replace("video/mp4", "image/png"),
])
def test_invalid_upload(body, monkeypatch, upload):
    client = Mock()
    monkeypatch.setattr(boto3, "client", client)
    result = handler({**upload, "body": body}, None)
    assert result["statusCode"] == 400
    assert json.loads(result["body"])["error"]
    client.assert_not_called()


def test_status_failure_withholds_url(put, upload):
    put.side_effect = ClientError({"Error": {"Code": "AccessDenied"}}, "PutObject")
    result = handler({**upload, "body": BODY}, None)
    assert result["statusCode"] == 500
    assert json.loads(result["body"]) == {"error": "Could not initialize upload"}
