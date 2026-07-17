from __future__ import annotations

from pathlib import Path

from groq import Groq

from app.schemas import EvidenceItem
from app.settings import Settings


def transcribe(audio_path: Path | None, settings: Settings) -> list[EvidenceItem]:
    if audio_path is None:
        return []
    client = Groq(api_key=settings.groq_api_key)
    with audio_path.open("rb") as audio:
        result = client.audio.transcriptions.create(
            file=(audio_path.name, audio.read()),
            model=settings.groq_transcription_model,
            response_format="verbose_json",
            temperature=0,
        )
    segments = getattr(result, "segments", None) or []
    evidence: list[EvidenceItem] = []
    for index, segment in enumerate(segments):
        text = getattr(segment, "text", None) or (
            segment.get("text") if isinstance(segment, dict) else ""
        )
        start = getattr(segment, "start", None)
        if start is None and isinstance(segment, dict):
            start = segment.get("start")
        if text and text.strip():
            evidence.append(
                EvidenceItem(
                    id=f"audio:{index}",
                    kind="audio",
                    text=text.strip(),
                    timestamp_seconds=float(start or 0),
                )
            )
    full_text = getattr(result, "text", "")
    if not evidence and full_text and full_text.strip():
        evidence.append(
            EvidenceItem(id="audio:0", kind="audio", text=full_text.strip(), timestamp_seconds=0)
        )
    return evidence
