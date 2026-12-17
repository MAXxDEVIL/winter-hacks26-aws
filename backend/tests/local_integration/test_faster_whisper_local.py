import os
from pathlib import Path
from time import perf_counter

import pytest

from backend.transcription import handler

VIDEO = os.environ.get("HINDI_MP4")
pytestmark = pytest.mark.skipif(not VIDEO, reason="Set HINDI_MP4=/path/to/real-hindi-sample.mp4")


def test_local_hindi_mp4_transcription(monkeypatch):
    video = Path(VIDEO)
    assert video.is_file(), video
    monkeypatch.setenv("MAX_VIDEO_SECONDS", "900")
    monkeypatch.setenv("LANGUAGE_CODE", "hi")

    started = perf_counter()
    result = handler.transcribe(str(video), "local-hindi")
    elapsed = perf_counter() - started

    transcript = result["results"]["transcripts"][0]["transcript"]
    print(f"elapsed={elapsed:.2f}s words={len(result['results']['items'])} transcript={transcript[:200]}")
    assert transcript.strip()
    assert result["results"]["items"]
    assert result["results"]["language_code"]
