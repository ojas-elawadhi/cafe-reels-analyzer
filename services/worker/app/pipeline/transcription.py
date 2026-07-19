from __future__ import annotations

from pathlib import Path

from groq import Groq

from app.groq_usage import record_audio_usage, record_groq_failure
from app.schemas import EvidenceItem
from app.settings import GroqCredential, Settings


def transcribe(
    audio_path: Path | None,
    settings: Settings,
    credential: GroqCredential | None = None,
) -> list[EvidenceItem]:
    if audio_path is None:
        return []
    active_credential = credential or settings.next_groq_credential()
    client = Groq(api_key=active_credential.api_key)
    try:
        with audio_path.open("rb") as audio:
            result = client.audio.transcriptions.create(
                file=(audio_path.name, audio.read()),
                model=settings.groq_transcription_model,
                response_format="verbose_json",
                temperature=0,
            )
    except Exception as exc:
        status_code = getattr(exc, "status_code", None)
        record_groq_failure(
            active_credential.label,
            "audio-transcription",
            status_code if isinstance(status_code, int) else None,
        )
        raise
    record_audio_usage(active_credential.label, "audio-transcription", result)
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
