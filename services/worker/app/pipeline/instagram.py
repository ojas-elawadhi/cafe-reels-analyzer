from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse, urlunparse

from yt_dlp import YoutubeDL

from app.settings import Settings

INSTAGRAM_HOSTS = {"instagram.com", "www.instagram.com", "m.instagram.com"}
REEL_PATH = re.compile(r"^/(?:reel|reels)/([A-Za-z0-9_-]+)")


@dataclass(slots=True)
class ReelDownload:
    video_path: Path
    caption: str
    shortcode: str | None
    creator_handle: str | None
    thumbnail_url: str | None
    duration_seconds: float


def normalize_reel_url(value: str) -> str:
    parsed = urlparse(value.strip())
    if parsed.scheme not in {"http", "https"} or parsed.hostname not in INSTAGRAM_HOSTS:
        raise ValueError("Only public Instagram Reel URLs are supported.")
    match = REEL_PATH.match(parsed.path)
    if not match:
        raise ValueError("This does not look like an Instagram Reel URL.")
    clean_path = f"/reel/{match.group(1)}/"
    return urlunparse(("https", "www.instagram.com", clean_path, "", "", ""))


def download_reel(url: str, output_dir: Path, settings: Settings) -> ReelDownload:
    normalized = normalize_reel_url(url)
    output_template = str(output_dir / "reel.%(ext)s")
    options = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "format": "best[ext=mp4]/best",
        "outtmpl": output_template,
        "restrictfilenames": True,
        "socket_timeout": 30,
    }
    try:
        with YoutubeDL(options) as downloader:
            info = downloader.extract_info(normalized, download=True)
            video_path = Path(downloader.prepare_filename(info))
    except Exception as exc:
        raise RuntimeError(
            "Instagram did not provide this public reel. It may be private, age-gated, "
            "removed, or temporarily rate-limited."
        ) from exc

    if not video_path.exists():
        matches = list(output_dir.glob("reel.*"))
        if not matches:
            raise RuntimeError("The reel downloader returned no video file.")
        video_path = matches[0]

    duration = float(info.get("duration") or 0)
    if duration and duration > settings.max_reel_duration_seconds:
        raise RuntimeError(
            f"Reels longer than {settings.max_reel_duration_seconds} seconds are not supported."
        )
    if video_path.stat().st_size > settings.max_reel_bytes:
        raise RuntimeError("The reel is larger than the configured download limit.")

    creator = info.get("uploader_id") or info.get("channel_id") or info.get("uploader")
    if creator and not creator.startswith("@"):
        creator = f"@{creator}"
    return ReelDownload(
        video_path=video_path,
        caption=(info.get("description") or "").strip(),
        shortcode=info.get("display_id") or REEL_PATH.match(urlparse(normalized).path).group(1),
        creator_handle=creator,
        thumbnail_url=info.get("thumbnail"),
        duration_seconds=duration,
    )
