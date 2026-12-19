import pytest

from backend import live


def document(**changes):
    data = {
        "jobName": "andaaz-job",
        "status": "COMPLETED",
        "results": {
            "items": [
                {"type": "pronunciation", "start_time": "0.0", "end_time": "1.0",
                 "alternatives": [{"content": "namaste"}]},
                {"type": "punctuation", "start_time": "1.0", "end_time": "1.0"},
            ],
            "segments": [{"start_time": "0.0", "end_time": "1.0"}],
            "transcripts": [{"transcript": "namaste"}],
        },
    }
    data.update(changes)
    return data


def test_validate():
    assert live.validate(document(), "job", 2) == 1


def test_rejects_bad_timestamps():
    bad = document()
    bad["results"]["segments"][0]["end_time"] = "3.0"
    with pytest.raises(ValueError):
        live.validate(bad, "job", 2)


def test_rejects_inconsistent_transcript():
    bad = document()
    bad["results"]["transcripts"][0]["transcript"] = ""
    with pytest.raises(ValueError):
        live.validate(bad, "job", 2)
