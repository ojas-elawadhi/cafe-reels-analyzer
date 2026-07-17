from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from app.settings import Settings


@dataclass(slots=True)
class VideoFrame:
    path: Path
    timestamp_seconds: float


def _run_ffmpeg(arguments: list[str]) -> None:
    try:
        completed = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *arguments],
            capture_output=True,
            text=True,
            check=False,
        )
    except FileNotFoundError as exc:
        raise RuntimeError(
            "FFmpeg is required by the analysis worker but is not installed."
        ) from exc
    if completed.returncode != 0:
        raise RuntimeError(f"FFmpeg failed: {completed.stderr[-500:]}")


def extract_audio(video_path: Path, output_dir: Path) -> Path | None:
    audio_path = output_dir / "audio.flac"
    try:
        _run_ffmpeg(["-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000", str(audio_path)])
    except RuntimeError as exc:
        if (
            "does not contain any stream" in str(exc).lower()
            or "matches no streams" in str(exc).lower()
        ):
            return None
        raise
    return audio_path if audio_path.exists() and audio_path.stat().st_size else None


def _average_hash(path: Path) -> int:
    with Image.open(path) as image:
        pixels = list(image.convert("L").resize((8, 8), Image.Resampling.LANCZOS).getdata())
    average = sum(pixels) / len(pixels)
    return sum((1 << index) for index, pixel in enumerate(pixels) if pixel >= average)


def _hamming_distance(left: int, right: int) -> int:
    return (left ^ right).bit_count()


def extract_frames(video_path: Path, output_dir: Path, settings: Settings) -> list[VideoFrame]:
    frames_dir = output_dir / "frames"
    frames_dir.mkdir(exist_ok=True)
    pattern = frames_dir / "frame-%04d.jpg"
    _run_ffmpeg(
        [
            "-i",
            str(video_path),
            "-vf",
            f"fps=1/{settings.frame_interval_seconds},scale='min(1280,iw)':-2",
            "-frames:v",
            str(settings.max_ocr_frames * 2),
            "-q:v",
            "3",
            str(pattern),
        ]
    )
    unique: list[VideoFrame] = []
    hashes: list[int] = []
    for index, path in enumerate(sorted(frames_dir.glob("frame-*.jpg"))):
        value = _average_hash(path)
        if hashes and min(_hamming_distance(value, previous) for previous in hashes) <= 4:
            path.unlink(missing_ok=True)
            continue
        hashes.append(value)
        unique.append(
            VideoFrame(path=path, timestamp_seconds=index * settings.frame_interval_seconds)
        )
        if len(unique) >= settings.max_ocr_frames:
            break
    return unique
