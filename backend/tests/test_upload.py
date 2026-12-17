import base64
import json
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import boto3
import pytest
from botocore.exceptions import ClientError

from backend.api.handler import handler


BODY = json.dumps({"filename": "recipe.MP4", "content_type": "video/mp4"})


@pytest.fixture
def upload(monkeypatch):
    token = uuid4().hex
    monkeypatch.setenv("UPLOAD_AUTH_TOKEN", token)
    return {"routeKey": "POST /upload", "headers": {"authorization": f"Bearer {token}"}}


@pytest.mark.parametrize("header", ["", "Bearer wrong", "Basic wrong", "Bearer गैर"])
def test_unauthorized(upload, header):
    upload["headers"]["authorization"] = header
    assert handler(upload, None)["statusCode"] == 401


def test_missing_token(upload, monkeypatch):
    monkeypatch.delenv("UPLOAD_AUTH_TOKEN")
    assert handler(upload, None)["statusCode"] == 401


@pytest.fixture
def put(monkeypatch):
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
        body = base64.b64encode(BODY.encode()).decode() if encoded else BODY
        result = handler({**upload, "body": body, "isBase64Encoded": encoded}, None)
        assert result["statusCode"] == 200
        data = json.loads(result["body"])
        assert set(data) == {"job_id", "upload_url", "content_type"}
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
        assert query["X-Amz-SignedHeaders"] == ["content-type;host"]
        status = put.call_args.kwargs
        assert status["Bucket"] == "test-videos"
        assert status["Key"] == f"status/{job}.json"
        assert status["ContentType"] == "application/json"
        assert status["Metadata"] == {"authorized-upload": "true"}
        assert json.loads(status["Body"]) == {"job_id": job, "status": "pending", "stage": "upload"}
    assert len(ids) == put.call_count == 2


@pytest.mark.parametrize("body", [
    None, "{", "[]", "{}", '{"filename":"a.mp4"}',
    *[json.dumps({"filename": name, "content_type": "video/mp4"})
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
