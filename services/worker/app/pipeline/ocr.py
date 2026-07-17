from __future__ import annotations

import base64

import httpx

from app.pipeline.media import VideoFrame
from app.schemas import EvidenceItem
from app.settings import Settings


def read_frames(frames: list[VideoFrame], settings: Settings) -> list[EvidenceItem]:
    evidence: list[EvidenceItem] = []
    with httpx.Client(timeout=60) as client:
        for offset in range(0, len(frames), 16):
            batch = frames[offset : offset + 16]
            requests = []
            for frame in batch:
                encoded = base64.b64encode(frame.path.read_bytes()).decode("ascii")
                requests.append(
                    {
                        "image": {"content": encoded},
                        "features": [{"type": "TEXT_DETECTION", "maxResults": 1}],
                    }
                )
            response = client.post(
                f"https://vision.googleapis.com/v1/images:annotate?key={settings.google_vision_api_key}",
                json={"requests": requests},
            )
            response.raise_for_status()
            for frame, result in zip(batch, response.json().get("responses", []), strict=True):
                annotations = result.get("textAnnotations") or []
                text = annotations[0].get("description", "").strip() if annotations else ""
                if text:
                    evidence.append(
                        EvidenceItem(
                            id=f"ocr:{frame.timestamp_seconds:.1f}",
                            kind="ocr",
                            text=text[:4000],
                            timestamp_seconds=frame.timestamp_seconds,
                        )
                    )
    return evidence
