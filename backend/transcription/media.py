"""Validate local media before loading Whisper. Decode one frame at a time."""

from pathlib import Path

import av


def inspect_video(path, limit, check_budget):
    with Path(path).open("rb") as file:
        header = file.read(256)
        file.seek(0)
        if path.lower().endswith(".mp4"):
            if header[4:8] != b"ftyp" or header[8:12] not in {
                b"isom", b"avc1", b"mp41", b"mp42", b"M4V ", b"dash",
                b"iso2", b"iso3", b"iso4", b"iso5", b"iso6",
            }:
                raise ValueError("Invalid MP4")
            fmt = "mov"
        else:
            if not header.startswith(b"\x1aE\xdf\xa3") or b"\x42\x82\x84webm" not in header:
                raise ValueError("Invalid WebM")
            fmt = "matroska"
        with av.open(file, format=fmt, options={"err_detect": "explode"}) as media:
            if len(media.streams.video) != 1 or len(media.streams.audio) != 1:
                raise ValueError("Expected one video and one audio stream")
            video, audio = media.streams.video[0], media.streams.audio[0]
            if fmt == "matroska" and (
                video.codec_context.name not in ("vp8", "vp9", "av1")
                or audio.codec_context.name not in ("opus", "vorbis")
            ):
                raise ValueError("Unsupported WebM codecs")
            if video.width * video.height > 4096 * 2160 or audio.channels > 8:
                raise ValueError("Unsupported stream dimensions")
            seconds = (media.duration or 0) / av.time_base
            samples = frames = 0
            for frame in media.decode(video, audio):
                if frame.is_corrupt or frame.time is None:
                    raise ValueError("Invalid frame")
                if isinstance(frame, av.AudioFrame):
                    samples += frame.samples / frame.sample_rate
                    seconds = max(seconds, samples, frame.time + frame.samples / frame.sample_rate)
                else:
                    frames += 1
                    if frames % 60 == 1:
                        check_budget()
                    seconds = max(seconds, frame.time)
                if seconds > limit or frames > 120 * limit:
                    raise ValueError("Video exceeds maximum duration")
            if not frames or not samples or seconds <= 0:
                raise ValueError("Video has no playable media")
            return seconds
