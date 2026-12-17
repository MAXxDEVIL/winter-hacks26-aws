import json
from io import BytesIO
from pathlib import Path
from unittest.mock import Mock
from uuid import uuid4

import pytest
from botocore.exceptions import ClientError, EndpointConnectionError

from backend.transcription import handler


JOB = str(uuid4())
KEY = f"uploads/{JOB}.mp4"


def event(key=KEY, etag="video"):
    return {"Records": [{"eventName": "ObjectCreated:Put",
                         "s3": {"bucket": {"name": "videos"}, "object": {"key": key, "eTag": etag}}}]}


def status(state="pending", stage="upload"):
    body = {"job_id": JOB, "status": state, "stage": stage}
    return {"Body": BytesIO(json.dumps(body).encode()), "ETag": '"s1"',
            "Metadata": {"authorized-upload": "true"}}


def failure(code):
    return ClientError({"Error": {"Code": code, "Message": "private detail"}}, "Op")


class FakeWord:
    def __init__(self, word, start, end, probability):
        self.word, self.start, self.end, self.probability = word, start, end, probability


class FakeSegment:
    def __init__(self, text, words):
        self.text, self.words = text, words


class FakeInfo:
    language = "hi"


@pytest.fixture
def aws(monkeypatch, tmp_path):
    monkeypatch.setenv("VIDEO_BUCKET", "videos")
    monkeypatch.setenv("MAX_VIDEO_BYTES", "100")
    monkeypatch.setenv("MAX_VIDEO_SECONDS", "300")
    monkeypatch.setenv("LANGUAGE_CODE", "hi")
    monkeypatch.setenv("MODEL_DIR", "/opt/model")
    monkeypatch.setenv("ACCOUNT_ID", "123456789012")
    monkeypatch.setattr(tempfile := __import__("tempfile"), "gettempdir", lambda: str(tmp_path))
    s3 = Mock()
    monkeypatch.setattr("boto3.client", lambda name: s3)
    s3.get_object.return_value = status()
    s3.head_object.return_value = {"ETag": '"video"', "ContentLength": 100, "ContentType": "video/mp4"}
    monkeypatch.setattr(handler, "MODEL", None)
    monkeypatch.setattr(handler, "MODEL_NAME", None)
    return s3


def put_body(s3, key):
    for call in s3.put_object.call_args_list:
        if call.kwargs.get("Key") == key:
            return json.loads(call.kwargs["Body"])
    raise AssertionError(key)


def test_transcribes_and_writes_compatible_transcript(aws, monkeypatch):
    s3 = aws
    s3.download_fileobj.side_effect = lambda b, k, f: f.write(b"mp4")
    monkeypatch.setattr(handler, "duration_seconds", lambda p: 12.5)
    model = Mock()
    model.transcribe.return_value = ([FakeSegment(" नमस्ते दुनिया", [FakeWord(" नमस्ते", 0.0, 0.5, 0.99),
                                                                      FakeWord(" दुनिया", 0.5, 1.1, 0.98)])], FakeInfo())
    monkeypatch.setattr(handler, "load_model", lambda: model)
    # after processing, latest status is still processing/transcription
    s3.get_object.side_effect = [status(), {"Body": BytesIO(json.dumps({"job_id": JOB, "status": "processing", "stage": "transcription"}).encode()), "ETag": '"s2"'}]

    handler.handler(event(), None)

    model.transcribe.assert_called_once()
    kwargs = model.transcribe.call_args.kwargs
    assert kwargs["language"] == "hi" and kwargs["task"] == "transcribe"
    assert kwargs["word_timestamps"] is True and kwargs["vad_filter"] is True
    transcript = put_body(s3, f"transcripts/{JOB}.json")
    assert transcript["jobName"] == f"andaaz-{JOB}"
    assert transcript["accountId"] == "123456789012"
    assert transcript["status"] == "COMPLETED"
    assert transcript["results"]["language_code"] == "hi"
    assert transcript["results"]["transcripts"][0]["transcript"] == "नमस्ते दुनिया"
    items = transcript["results"]["items"]
    assert items[0]["type"] == "pronunciation"
    assert items[0]["start_time"] == "0.000" and items[0]["end_time"] == "0.500"
    assert items[-1] == {"alternatives": [{"content": "."}], "type": "punctuation"}
    assert "start_time" not in items[-1]
    assert json.loads(s3.put_object.call_args_list[-1].kwargs["Body"])["stage"] == "video_analysis"
    assert not Path(__import__('tempfile').gettempdir(), f"{JOB}.mp4").exists()


@pytest.mark.parametrize("key", ["uploads/not-a-uuid.mp4", f"uploads/{JOB}.mov", f"transcripts/{JOB}.mp4"])
def test_wrong_key_ignored(aws, key):
    handler.handler(event(key), None)
    aws.head_object.assert_not_called()


@pytest.mark.parametrize("field,value,msg", [("ContentType", "text/plain", "Expected an MP4 video"),
                                             ("ContentLength", 0, "Invalid video size"),
                                             ("ContentLength", 101, "Invalid video size")])
def test_invalid_media_fails(aws, field, value, msg):
    s3 = aws
    s3.head_object.return_value[field] = value
    handler.handler(event(), None)
    body = json.loads(s3.put_object.call_args.kwargs["Body"])
    assert body["status"] == "failed" and body["error"] == msg


def test_oversized_duration_fails(aws, monkeypatch):
    s3 = aws
    s3.download_fileobj.side_effect = lambda b, k, f: f.write(b"mp4")
    monkeypatch.setattr(handler, "duration_seconds", lambda p: 301)
    monkeypatch.setattr(handler, "load_model", lambda: Mock())
    s3.get_object.side_effect = [status(), {"Body": BytesIO(json.dumps({"job_id": JOB, "status": "processing", "stage": "transcription"}).encode()), "ETag": '"s2"'}]
    handler.handler(event(), None)
    body = json.loads(s3.put_object.call_args_list[-1].kwargs["Body"])
    assert body["status"] == "failed" and body["error"] == "Video exceeds maximum duration"


def test_duplicate_or_advanced_job_skipped(aws):
    s3 = aws
    s3.get_object.return_value = status("processing", "transcription")
    handler.handler(event(), None)
    s3.head_object.assert_not_called()
    s3.put_object.assert_not_called()


def test_legacy_unauthorized_upload_skipped(aws):
    s3 = aws
    s3.get_object.return_value["Metadata"] = {}
    handler.handler(event(), None)
    s3.head_object.assert_not_called()


def test_stale_event_skipped(aws):
    s3 = aws
    s3.head_object.return_value["ETag"] = '"newer"'
    handler.handler(event(), None)
    s3.put_object.assert_not_called()


def test_quoted_event_etag_matches(aws, monkeypatch):
    s3 = aws
    s3.download_fileobj.side_effect = lambda b, k, f: f.write(b"mp4")
    monkeypatch.setattr(handler, "transcribe", lambda p, j, c: {"results": {}})
    s3.get_object.side_effect = [status(), {"Body": BytesIO(json.dumps({"job_id": JOB, "status": "processing", "stage": "transcription"}).encode()), "ETag": '"s2"'}]

    handler.handler(event(etag='"video"'), None)

    assert s3.head_object.called
    assert put_body(s3, f"transcripts/{JOB}.json") == {"results": {}}


def test_low_remaining_time_fails(aws, monkeypatch):
    s3 = aws
    s3.download_fileobj.side_effect = lambda b, k, f: f.write(b"mp4")
    monkeypatch.setattr(handler, "duration_seconds", lambda p: 12.5)
    s3.get_object.side_effect = [status(), {"Body": BytesIO(json.dumps({"job_id": JOB, "status": "processing", "stage": "transcription"}).encode()), "ETag": '"s2"'}]
    context = Mock()
    context.get_remaining_time_in_millis.return_value = 1000

    handler.handler(event(), context)

    body = json.loads(s3.put_object.call_args_list[-1].kwargs["Body"])
    assert body["status"] == "failed" and body["error"] == "Could not transcribe video"


def test_retry_transient_aws(aws):
    s3 = aws
    s3.get_object.side_effect = EndpointConnectionError(endpoint_url="x")
    with pytest.raises(RuntimeError, match="Retry transcription event"):
        handler.handler(event(), None)
