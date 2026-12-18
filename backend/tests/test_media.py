import av
import pytest

from backend.transcription.media import inspect_video


def sample(path, audio=True):
    webm = path.suffix == ".webm"
    with av.open(str(path), "w") as out:
        video = out.add_stream("libvpx" if webm else "mpeg4", rate=2)
        video.width = video.height = 32
        if audio:
            sound = out.add_stream("libopus" if webm else "aac", rate=48000)
            sound.layout = "mono"
        for i in range(4):
            frame = av.VideoFrame(32, 32, "yuv420p")
            frame.pts = i
            out.mux(video.encode(frame))
            if audio:
                block = av.AudioFrame(format="s16", layout="mono", samples=24000)
                block.sample_rate = 48000
                block.pts = i * 24000
                block.planes[0].update(bytes(block.planes[0].buffer_size))
                out.mux(sound.encode(block))
        out.mux(video.encode())
        if audio:
            out.mux(sound.encode())
    return str(path)


@pytest.mark.parametrize("extension", ["mp4", "webm"])
def test_real_container(tmp_path, extension):
    path = sample(tmp_path / f"test.{extension}")
    assert inspect_video(path, 150, lambda: None) == pytest.approx(2, abs=0.1)
    with pytest.raises(ValueError, match="maximum duration"):
        inspect_video(path, 1, lambda: None)


def test_missing_audio(tmp_path):
    with pytest.raises(ValueError, match="audio"):
        inspect_video(sample(tmp_path / "silent.mp4", audio=False), 150, lambda: None)


@pytest.mark.parametrize("payload", [b"not video", b"\x00\x00\x00\x18ftypisom" + bytes(256)])
def test_corrupt(tmp_path, payload):
    path = tmp_path / "bad.mp4"
    path.write_bytes(payload)
    with pytest.raises((ValueError, av.FFmpegError)):
        inspect_video(str(path), 150, lambda: None)
