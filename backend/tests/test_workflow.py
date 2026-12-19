import itertools
import json
import logging
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import av
import boto3
import pytest
from botocore.exceptions import ClientError

from backend.api import jobs
from backend.api import workflow as wf
from backend.tests.test_media import sample
from backend.transcription import handler
from backend.transcription.media import flac


@pytest.mark.parametrize(
    "seconds,count,last",
    [
        (1, 1, 1),
        (120, 1, 120),
        (121, 2, 6),
        (235, 2, 120),
        (600, 6, 25),
        (1200, 11, 50),
    ],
)
def test_manifest(seconds, count, last):
    chunks = wf.manifest("test", seconds * 16000, 120, 5)
    assert len(chunks) == count
    assert chunks[-1]["duration"] == last
    assert chunks[-1]["end"] == seconds
    for a, b in itertools.pairwise(chunks):
        assert a["end"] - b["start"] == 5
        assert a["duration"] == 120


def test_flac_overlap():
    pcm = BytesIO(bytes(range(256)) * 16000)
    chunks = wf.manifest("test", 121 * 16000, 120, 5)
    decoded = []
    for chunk in chunks:
        with av.open(BytesIO(flac(pcm, chunk))) as audio:
            stream = audio.streams.audio[0]
            assert stream.rate == 16000 and stream.layout.name == "mono"
            decoded.append(
                b"".join(
                    bytes(f.planes[0])[: 2 * f.samples] for f in audio.decode(stream)
                )
            )
    assert len(decoded[1]) == 6 * 32000
    assert decoded[0][-5 * 32000 :] == decoded[1][: 5 * 32000]


@pytest.fixture
def upload(db, monkeypatch, tmp_path):
    machine = "arn:aws:states:ap-south-1:123456789012:stateMachine:test"
    for key, value in {
        "STATE_MACHINE_ARN": machine,
        "CHUNK_SECONDS": 120,
        "OVERLAP_SECONDS": 5,
        "MAP_CONCURRENCY": 5,
        "ACCOUNT_ID": "123",
    }.items():
        monkeypatch.setenv(key, str(value))
    s3 = boto3.client("s3")
    s3.create_bucket(
        Bucket=wf.bucket(),
        CreateBucketConfiguration={"LocationConstraint": "ap-south-1"},
    )
    client = boto3.client
    states = Mock(exceptions=client("stepfunctions").exceptions)
    monkeypatch.setattr(
        boto3,
        "client",
        lambda name: states if name == "stepfunctions" else client(name),
    )

    def create(extension="mp4", corrupt=False):
        job_id = str(uuid4())
        key = f"uploads/{job_id}.{extension}"
        path = tmp_path / ("sample." + extension)
        data = b"garbage" if corrupt else Path(sample(path)).read_bytes()
        tag = s3.put_object(
            Bucket=wf.bucket(), Key=key, Body=data, ContentType="video/" + extension
        )["ETag"]
        job = {
            "pk": "job#" + job_id,
            "job_id": job_id,
            "key": key,
            "size_bytes": len(data),
            "content_type": "video/" + extension,
            "stage": "upload",
            "status": "pending",
            "source": "upload",
            "duration": "2",
            "token_hash": "secret",
            "lock_pk": "lock#browser",
            "deadline": jobs.now() + 900,
            "ttl": jobs.now() + 86400,
        }
        db.put_item(Item=job)
        db.put_item(
            Item={"pk": job["lock_pk"], "job_id": job_id, "ttl": job["deadline"]}
        )
        obj = {"key": key, "eTag": tag.strip('"'), "size": len(data)}
        event = {
            "Records": [
                {
                    "eventName": "ObjectCreated:Put",
                    "eventSource": "aws:s3",
                    "s3": {"object": obj, "bucket": {"name": wf.bucket()}},
                }
            ]
        }
        task = {
            "job_id": job_id,
            "arn": machine.replace("stateMachine", "execution") + ":" + job_id,
        }
        return SimpleNamespace(
            task=task,
            event=event,
            states=states,
            obj=obj,
            s3=s3,
            job=lambda: jobs.read(db, job["pk"]),
            lock=lambda: jobs.read(db, job["lock_pk"]),
        )

    return create


def test_dispatch_recovery(upload):
    u = upload()
    u.obj["size"] += 1
    wf.dispatch(u.event, None)
    u.states.start_execution.assert_not_called()
    u.obj["size"] -= 1
    u.states.start_execution.side_effect = [
        TimeoutError(),
        {},
        u.states.exceptions.ExecutionAlreadyExists({}, "Start"),
    ]
    with pytest.raises(TimeoutError):
        wf.dispatch(u.event, None)
    assert u.job()["execution_arn"] == u.task["arn"]
    wf.dispatch(u.event, None)
    wf.dispatch(u.event, None)
    first, second, third = u.states.start_execution.call_args_list
    assert first == second == third
    assert first.kwargs["name"] == u.task["job_id"]
    assert json.loads(first.kwargs["input"]) == {"job_id": u.task["job_id"]}


@pytest.mark.parametrize("extension", ["mp4", "webm"])
def test_pipeline(upload, monkeypatch, extension):
    u = upload(extension)
    wf.dispatch(u.event, None)
    old = u.lock()["ttl"]
    media = handler.prepare(u.task, None)
    assert u.lock()["ttl"] == u.job()["workflow_deadline"] > old
    assert handler.prepare(u.task, None) == media
    assert media["concurrency"] == 5
    task = dict(u.task, chunk=media["chunks"][0])
    model = Mock()
    word = SimpleNamespace(word="hello", start=0, end=1, probability=0.9)
    model.transcribe.return_value = (
        [SimpleNamespace(text="hello", words=[word])],
        SimpleNamespace(language="en"),
    )
    monkeypatch.setattr(handler, "load_model", lambda: model)
    with pytest.raises(wf.StaleExecution):
        handler.chunk_handler(dict(task, arn="stale"), None)
    with pytest.raises(ValueError):
        handler.chunk_handler(dict(task, chunk=dict(task["chunk"], key="other")), None)
    with pytest.raises(ValueError):
        wf.merge(u.task, None)
    assert handler.chunk_handler(task, None) == handler.chunk_handler(task, None) == 0
    model.transcribe.assert_called_once()
    assert u.job()["completed_chunks"] == 1
    with pytest.raises(ClientError):
        wf.finalize(u.task, None)
    wf.merge(u.task, None)
    wf.merge(u.task, None)
    with pytest.raises(wf.StaleExecution):
        wf.finalize(dict(u.task, arn="stale"), None)
    wf.finalize(u.task, None)
    wf.finalize(u.task, None)
    wf.dispatch(u.event, None)
    u.states.start_execution.assert_called_once()
    assert u.job()["stage"] == "video_analysis" and u.job()["status"] == "processing"
    assert u.lock()["ttl"] == u.job()["deadline"] == jobs.now() + 900
    assert u.lock()["ttl"] < u.job()["ttl"]
    key = f"transcripts/{u.task['job_id']}.json"
    output = json.load(u.s3.get_object(Bucket=wf.bucket(), Key=key)["Body"])
    assert output["results"]["transcripts"] == [{"transcript": "hello"}]
    assert output["results"]["language_code"] == "en"
    with pytest.raises(ValueError, match="Conflicting"):
        wf.put_once(u.s3, key, b"stale")


def test_failure(upload, monkeypatch):
    u = upload(corrupt=True)
    wf.dispatch(u.event, None)
    model = Mock()
    monkeypatch.setattr(handler, "load_model", model)
    with pytest.raises(ValueError):
        handler.prepare(u.task, None)
    model.assert_not_called()
    wf.finalize(dict(u.task, error="ValueError"), None)
    wf.finalize(dict(u.task, error="FAILED"), None)
    assert u.job()["status"] == "failed" and u.job()["failure_code"] == "ValueError"
    assert u.lock() is None


@pytest.mark.parametrize("status", ["FAILED", "TIMED_OUT", "ABORTED"])
def test_stop_event(upload, status):
    u = upload()
    wf.dispatch(u.event, None)
    detail = {"name": u.task["job_id"], "executionArn": u.task["arn"], "status": status}
    wf.finalize({"detail": dict(detail, executionArn="other")}, None)
    assert u.lock()
    for _ in range(2):
        wf.finalize({"detail": detail}, None)
    assert u.job()["failure_code"] == status and u.lock() is None


@pytest.mark.parametrize("error", ["Sandbox.Timedout", "Lambda.TooManyRequestsException",
                                   "States.Timeout", "ValueError"])
def test_caught_failure(upload, error):
    u = upload()
    wf.dispatch(u.event, None)
    wf.finalize(dict(u.task, error=error), None)
    with pytest.raises(wf.StaleExecution):
        wf.finalize(u.task, None)
    assert u.job()["status"] == "failed" and u.lock() is None


def test_mismatched_content_type(upload, db):
    u = upload()
    db.put_item(Item=dict(u.job(), content_type="video/webm"))
    wf.dispatch(u.event, None)
    u.states.start_execution.assert_not_called()
    assert u.job()["status"] == "failed" and u.lock() is None


def test_lease(db, upload, monkeypatch):
    u = upload()
    wf.dispatch(u.event, None)
    wf.renew(db, u.job())
    deadline = u.lock()["ttl"]
    monkeypatch.setattr(jobs, "now", lambda: deadline - 1)
    wf.renew(db, u.job())
    assert u.lock()["ttl"] == deadline
    monkeypatch.setattr(jobs, "now", lambda: deadline)
    with pytest.raises(wf.StaleExecution):
        handler.prepare(u.task, None)
    assert jobs.state(u.job(), jobs.now()) == "expired"


def test_merge_order_overlap_and_validation(monkeypatch):
    monkeypatch.setenv("ACCOUNT_ID", "123")
    job = {
        "job_id": "test",
        "samples": 130 * 16000,
        "chunk_seconds": 120,
        "overlap_seconds": 5,
        "execution_arn": "test",
        "total_chunks": 2,
        "chunk_etags": ["a", "b"],
    }
    chunks = wf.expected(job)

    def part(index, words):
        items = [
            {
                "type": "pronunciation",
                "start_time": t,
                "end_time": t + 0.5,
                "alternatives": [{"confidence": "0.9", "content": w}],
            }
            for w, t in words
        ]
        return {
            "arn": "test",
            "etag": job["chunk_etags"][index],
            "chunk": chunks[index],
            "results": {"language_code": "hi", "items": items},
        }

    parts = [
        part(1, [("first", 1), ("second", 3)]),
        part(0, [("first", 116), ("conflict", 118)]),
    ]
    result = wf.combine(job, parts)["results"]
    assert result["transcripts"] == [{"transcript": "first second"}]
    assert result["items"][1]["start_time"] == "118.000"
    from backend.live import validate
    assert result["segments"][-1]["end_time"] == "118.500"
    assert validate(wf.combine(job, parts[::-1]), "test", 130) == 2
    with pytest.raises(ValueError):
        validate(wf.combine(job, parts), "test", 117)
    silent = wf.combine(job, [part(0, []), part(1, [])])
    assert validate(silent, "test", 130) == 0
    assert silent["results"]["segments"] == []
    bad_confidence = dict(parts[1])
    bad_confidence["results"] = dict(parts[1]["results"])
    bad_confidence["results"]["items"] = [
        {**item, "alternatives": [{"confidence": "2", "content": "bad"}]}
        for item in parts[1]["results"]["items"]
    ]
    for broken in (
        parts[:1], parts[:1] * 2, [parts[0], dict(parts[1], arn="old")],
        [parts[0], bad_confidence],
    ):
        with pytest.raises(ValueError):
            wf.combine(job, broken)


def test_asl():
    definition = json.loads(
        (
            Path(__file__).parents[2] / "infrastructure/transcription.asl.json"
        ).read_text()
    )
    states = definition["States"]
    assert definition["TimeoutSeconds"] < 3900
    assert states["Chunks"]["MaxConcurrencyPath"] == "$.media.concurrency"
    assert states["Chunks"]["ItemProcessor"]["ProcessorConfig"]["Mode"] == "INLINE"
    for name in ("Prepare", "Chunks", "Merge", "Finalize"):
        assert states[name]["Catch"][0]["Next"] == "RecordFailure"
        task = (
            states[name]
            if name != "Chunks"
            else states[name]["ItemProcessor"]["States"]["Transcribe"]
        )
        retry = task["Retry"][0]
        assert 0 < retry["MaxAttempts"] <= 3
        assert not {"States.ALL", "States.TaskFailed", "ValueError"}.intersection(
            retry["ErrorEquals"]
        )
    assert states["RecordFailure"]["Next"] == "Failed"


def test_stage_metrics(upload, caplog):
    u = upload()
    wf.dispatch(u.event, None)
    with caplog.at_level(logging.INFO):
        wf.finalize(dict(u.task, error="ValueError"), None)
    record = next(r for r in caplog.records if r.message == "stage_finished")
    assert record.job_id == u.task["job_id"]
    assert record.stage == "finalize"
    assert record.elapsed_ms >= 0
