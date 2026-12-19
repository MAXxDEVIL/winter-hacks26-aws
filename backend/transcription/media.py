"""Validate local media before loading Whisper. Decode one frame at a time."""

from pathlib import Path

import av


def inspect_video(path, limit, check_budget, pcm=None):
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
            declared = (media.duration or 0) / av.time_base
            seconds = 0
            resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
            samples = frames = 0
            for frame in media.decode(video, audio):
                if frame.is_corrupt or frame.time is None:
                    raise ValueError("Invalid frame")
                if isinstance(frame, av.AudioFrame):
                    samples += frame.samples / frame.sample_rate
                    seconds = max(seconds, samples, frame.time + frame.samples / frame.sample_rate)
                    if pcm is not None:
                        for block in resampler.resample(frame):
                            write_audio(pcm, block, limit)
                else:
                    frames += 1
                    if frames % 60 == 1:
                        check_budget()
                    seconds = max(seconds, frame.time)
                # AAC padding and Opus pre-skip can extend decoded time by a codec frame.
                if seconds > limit + 0.05 or frames > 120 * limit:
                    raise ValueError("Video exceeds maximum duration")
            if not frames or not samples or seconds <= 0:
                raise ValueError("Video has no playable media")
            if declared > seconds + 1:
                raise ValueError("Truncated media")
            if declared > limit + 0.05:
                raise ValueError("Video exceeds maximum duration")
            if pcm is not None:
                for block in resampler.resample(None):
                    write_audio(pcm, block, limit)
            return min(max(seconds, declared), limit)


def write_audio(pcm, block, limit):
    # Preserve stream offsets and gaps on the video timeline using a sparse temporary file.
    start = round(block.time * 16000)
    if start + block.samples > (limit + 0.05) * 16000:
        raise ValueError("Video exceeds maximum duration")
    offset = max(0, pcm.tell() // 2 - start)
    end = min(block.samples, limit * 16000 - start)
    if offset < end:
        pcm.seek(2 * (start + offset))
        pcm.write(bytes(block.planes[0])[2 * offset:2 * end])


def flac(pcm, chunk):
    from io import BytesIO

    pcm.seek(round(chunk["start"] * 16000) * 2)
    remaining = round(chunk["duration"] * 16000)
    buffer = BytesIO()
    with av.open(buffer, "w", format="flac") as out:
        stream = out.add_stream("flac", rate=16000)
        stream.layout = "mono"
        while remaining:
            count = min(remaining, 16000)
            frame = av.AudioFrame(format="s16", layout="mono", samples=count)
            frame.sample_rate = 16000
            frame.planes[0].update(pcm.read(count * 2))
            out.mux(stream.encode(frame))
            remaining -= count
        out.mux(stream.encode())
    return buffer.getvalue()
