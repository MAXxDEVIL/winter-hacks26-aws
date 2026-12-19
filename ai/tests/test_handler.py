"""Tests for the recipe-generation Lambda handler (moto-backed)."""

import json
from uuid import uuid4

import boto3
from botocore.exceptions import ClientError
import pytest

import ai.handler as handler


def _put_job(table, s3, job_id, arn, ext="mp4", lock_pk="lock#browser"):
    now = 1800000000
    table.put_item(Item={
        "pk": "job#" + job_id, "job_id": job_id, "execution_arn": arn,
        "status": "processing", "stage": "video_analysis",
        "deadline": now + 600, "ttl": now + 3600,
        "lock_pk": lock_pk, "key": f"uploads/{job_id}.{ext}",
    })
    table.put_item(Item={"pk": lock_pk, "job_id": job_id, "ttl": now + 3600})
    transcript = {
        "job_id": job_id,
        "results": {"items": [
            {"type": "pronunciation", "start_time": "1.0", "end_time": "2.0",
             "alternatives": [{"content": "namaste"}]},
        ]},
    }
    s3.put_object(Bucket="test-videos", Key=f"transcripts/{job_id}.json",
                  Body=json.dumps(transcript).encode())
    s3.put_object(Bucket="test-videos", Key=f"uploads/{job_id}.{ext}", Body=b"video-bytes")


def _read(s3, key):
    with s3.get_object(Bucket="test-videos", Key=key)["Body"] as stream:
        return json.load(stream)


def test_handler_ignores_non_success(env):
    table = env["table"]
    s3 = env["s3"]
    job_id = str(uuid4())
    arn = "arn:aws:states:ap-south-1:123456789012:execution:test:" + job_id
    _put_job(table, s3, job_id, arn)
    result = handler.handler(
        {"detail": dict(env["event"], name=job_id, executionArn=arn, status="FAILED")},
        None,
    )
    assert result["status"] == "ignored"


def test_handler_writes_recipe_and_completes_job(env, monkeypatch):
    table = env["table"]
    s3 = env["s3"]
    job_id = env["job_id"]
    arn = env["arn"]
    _put_job(table, s3, job_id, arn)

    from ai.schemas import Ingredient, Recipe, Step
    fake_recipe = Recipe(
        job_id=job_id,
        title="Test Recipe",
        ingredients=[Ingredient(name="ghee", quantity="1 tsp", measurement_status="stated")],
        steps=[Step(step=1, instruction="Add ghee", start_seconds=1.0, end_seconds=2.0)],
    )
    monkeypatch.setattr(handler, "generate_recipe", lambda jid, bucket, region: fake_recipe)

    result = handler.handler(env["event"], None)
    assert result["status"] == "completed"
    assert result["stage"] == "recipe_generation"

    job = table.get_item(Key={"pk": "job#" + job_id}, ConsistentRead=True)["Item"]
    assert job["status"] == "completed"
    assert job["stage"] == "recipe_generation"
    assert "completed_at" in job

    # Lock deleted.
    lock = table.get_item(Key={"pk": "lock#browser"}, ConsistentRead=True).get("Item")
    assert lock is None

    # S3 artifacts.
    recipe = _read(s3, f"recipes/{job_id}.json")
    assert recipe["job_id"] == job_id
    assert recipe["title"] == "Test Recipe"
    assert _read(s3, f"status/{job_id}.json")["status"] == "completed"
    assert _read(s3, f"analysis/{job_id}.json")["job_id"] == job_id


def test_handler_duplicate_is_safe(env, monkeypatch):
    table = env["table"]
    s3 = env["s3"]
    job_id = env["job_id"]
    arn = env["arn"]
    _put_job(table, s3, job_id, arn)
    # Pre-write the recipe to simulate a completed duplicate.
    s3.put_object(
        Bucket="test-videos", Key=f"recipes/{job_id}.json",
        Body=b'{"job_id":"' + job_id.encode() + b'","status":"done"}',
        IfNoneMatch="*",
    )

    result = handler.handler(env["event"], None)
    assert result["status"] == "completed"
    assert result.get("duplicate") is True

    # Job should remain untouched (already completed path).
    job = table.get_item(Key={"pk": "job#" + job_id}, ConsistentRead=True)["Item"]
    assert job["status"] == "processing"


def test_handler_stale_event_ignored(env):
    table = env["table"]
    s3 = env["s3"]
    job_id = env["job_id"]
    # Wrong execution ARN -> stale/ignored.
    _put_job(table, s3, job_id, "arn:aws:states:ap-south-1:123456789012:execution:test:other")
    result = handler.handler(env["event"], None)
    assert result["status"] == "ignored"
    # No recipe written.
    from ai.tools import s3_object_exists
    assert s3_object_exists("test-videos", f"recipes/{job_id}.json") is False
