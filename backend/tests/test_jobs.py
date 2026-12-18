import json
from io import BytesIO
from unittest.mock import Mock, call
from uuid import uuid4

import pytest
from botocore.exceptions import ClientError

from backend.api import jobs
from backend.api.handler import handler

JOB = str(uuid4())
RECIPE_KEY = f"recipes/{JOB}.json"
TOKEN = "a" * 64


@pytest.fixture
def s3(monkeypatch, db):
    client = Mock()
    monkeypatch.setenv("VIDEO_BUCKET", "test-videos")
    monkeypatch.setattr("backend.api.handler.s3_client", lambda: client)
    return client


def get(route, expected, job_id=JOB, auth="Bearer " + TOKEN):
    event = {"routeKey": f"GET /{route}/{{job_id}}", "pathParameters": {"job_id": job_id},
             "headers": {"authorization": auth}}
    result = handler(event, None)
    assert "no-store" in result["headers"]["Cache-Control"]
    assert result["statusCode"] == expected
    body = json.loads(result["body"])
    if expected >= 400:
        assert body["error"]
        assert "playback_url" not in body
    return body


def obj(**data):
    return {"Body": BytesIO(json.dumps({"job_id": JOB, **data}).encode())}


def seed(**data):
    job = {"pk": "job#" + JOB, "job_id": JOB, "token_hash": jobs.digest(TOKEN),
           "ttl": jobs.now() + 1000, "deadline": jobs.now() + 500,
           "key": f"uploads/{JOB}.mp4", "status": "completed", "stage": "recipe_generation"}
    jobs.table().put_item(Item={**job, **data})


@pytest.mark.parametrize("route", ["status", "recipe"])
@pytest.mark.parametrize("auth,code", [("", 401), ("Bearer गलत", 401), ("Bearer " + "b" * 64, 404)])
def test_denied(s3, route, auth, code):
    seed()
    get(route, code, auth=auth)
    s3.get_object.assert_not_called()
    s3.generate_presigned_url.assert_not_called()


def test_expiry(s3):
    seed(status="processing", deadline=jobs.now())
    assert get("status", 200)["status"] == "expired"
    get("recipe", 409)
    seed(ttl=jobs.now())
    get("status", 404)


@pytest.mark.parametrize("route", ["status", "recipe"])
@pytest.mark.parametrize("bad_id", [None, "../other", JOB.replace("-", "")])
def test_invalid_id(s3, route, bad_id):
    get(route, 400, bad_id)
    assert not s3.mock_calls


@pytest.mark.parametrize("route", ["status", "recipe"])
def test_missing_job(s3, route):
    s3.get_object.side_effect = ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
    get(route, 404)


@pytest.mark.parametrize("exists, expected", [(False, 409), (True, 500)])
def test_access_denied_checks_exact_key(s3, exists, expected):
    seed()
    s3.get_object.side_effect = ClientError({"Error": {"Code": "AccessDenied"}}, "GetObject")
    s3.list_objects_v2.return_value = {"Contents": [{"Key": RECIPE_KEY}] if exists else []}
    get("recipe", expected)
    s3.list_objects_v2.assert_called_once_with(Bucket="test-videos", Prefix=RECIPE_KEY, MaxKeys=1)


@pytest.mark.parametrize("status, stage", [("pending", "upload"), ("processing", "video_analysis")])
def test_unfinished_job(s3, status, stage):
    seed(status=status, stage=stage)
    assert get("status", 200) == {"job_id": JOB, "status": status, "stage": stage}
    get("recipe", 409)
    s3.get_object.assert_not_called()
    s3.generate_presigned_url.assert_not_called()


@pytest.mark.parametrize("route, expected", [("status", 200), ("recipe", 409)])
def test_failed_job(s3, route, expected):
    seed(status="failed", stage="transcription", error="internal details")
    body = get(route, expected)
    assert body["status"] == "failed"
    assert body["error"] == "Job processing failed"
    s3.generate_presigned_url.assert_not_called()


def test_recipe(s3):
    recipe = {
        "title": "Halwa",
        "ingredients": [{"name": "Ghee", "quantity": None, "measurement_status": "unknown"}],
        "steps": [{"step": 1, "instruction": "Add ghee", "visual_cue": "Ghee melts",
                   "start_seconds": 1, "end_seconds": 4, "needs_confirmation": True}],
    }
    seed()
    s3.get_object.return_value = obj(**recipe, playback_url="expired")
    s3.generate_presigned_url.return_value = "signed"
    assert get("recipe", 200) == {"job_id": JOB, **recipe, "playback_url": "signed"}
    assert s3.get_object.call_args_list == [
        call(Bucket="test-videos", Key=f"recipes/{JOB}.json"),
    ]
    s3.generate_presigned_url.assert_called_once_with(
        "get_object", Params={"Bucket": "test-videos", "Key": f"uploads/{JOB}.mp4",
                              "ResponseCacheControl": "private, no-store"}, ExpiresIn=300,
    )
    s3.put_object.assert_not_called()


def test_missing_recipe(s3):
    seed()
    s3.get_object.side_effect = [
        ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject"),
    ]
    get("recipe", 409)
    s3.generate_presigned_url.assert_not_called()


def test_corrupt_status(s3):
    seed(status="unexpected")
    get("recipe", 500)
    s3.generate_presigned_url.assert_not_called()
