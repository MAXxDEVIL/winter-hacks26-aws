import json
from uuid import uuid4

import boto3
import pytest
from botocore.exceptions import ClientError

from backend.api import jobs
from backend.recipe import handler

JOB = str(uuid4())
ARN = "arn:aws:states:ap-south-1:123456789012:execution:test:" + JOB
EVENT = {
    "detail": {
        "name": JOB,
        "executionArn": ARN,
        "status": "SUCCEEDED",
        "stateMachineArn": "arn:aws:states:ap-south-1:123456789012:stateMachine:test",
    }
}


@pytest.fixture
def setup(db, monkeypatch):
    monkeypatch.setenv("ENABLE_MOCK_RECIPE", "true")
    s3 = boto3.client("s3", region_name="ap-south-1")
    s3.create_bucket(
        Bucket="test-videos",
        CreateBucketConfiguration={"LocationConstraint": "ap-south-1"},
    )
    now = jobs.now()
    db.put_item(Item={
        "pk": "job#" + JOB, "job_id": JOB, "execution_arn": ARN,
        "status": "processing", "stage": "video_analysis",
        "deadline": now + 600, "ttl": now + 3600,
        "lock_pk": "lock#browser", "key": "uploads/" + JOB + ".mp4",
    })
    db.put_item(Item={"pk": "lock#browser", "job_id": JOB, "ttl": now + 3600})
    transcript = {
        "job_id": JOB,
        "results": {"items": [
            {"type": "pronunciation", "start_time": "1.0", "end_time": "2.0",
             "alternatives": [{"content": "namaste"}]},
        ]},
    }
    s3.put_object(Bucket="test-videos", Key=f"transcripts/{JOB}.json",
                  Body=json.dumps(transcript).encode())
    return db, s3


def read(s3, key):
    with s3.get_object(Bucket="test-videos", Key=key)["Body"] as stream:
        return json.load(stream)


def test_disabled(setup, monkeypatch):
    _, s3 = setup
    monkeypatch.setenv("ENABLE_MOCK_RECIPE", "false")
    handler.handler(EVENT, None)
    with pytest.raises(ClientError):
        read(s3, f"recipes/{JOB}.json")


def test_ignores_failed(setup):
    db, _ = setup
    handler.handler({"detail": dict(EVENT["detail"], status="FAILED")}, None)
    assert jobs.read(db, "job#" + JOB)["stage"] == "video_analysis"


def test_writes_mock_recipe(setup):
    db, s3 = setup
    handler.handler(EVENT, None)
    job = jobs.read(db, "job#" + JOB)
    assert (job["status"], job["stage"]) == ("completed", "recipe_generation")
    assert jobs.read(db, "lock#browser") is None
    recipe = read(s3, f"recipes/{JOB}.json")
    assert recipe["job_id"] == JOB
    assert recipe["steps"][0]["instruction"] == "namaste"
    assert read(s3, f"status/{JOB}.json")["status"] == "completed"
    handler.handler(EVENT, None)
