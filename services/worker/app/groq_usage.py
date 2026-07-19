from __future__ import annotations

import logging
from datetime import UTC, datetime
from threading import Lock
from typing import Any

logger = logging.getLogger(__name__)

_lock = Lock()
_usage: dict[str, dict[str, Any]] = {}


def _field(value: Any, name: str, default: int | float = 0) -> int | float:
    if isinstance(value, dict):
        result = value.get(name, default)
    else:
        result = getattr(value, name, default)
    return result if isinstance(result, (int, float)) else default


def _entry(label: str) -> dict[str, Any]:
    return _usage.setdefault(
        label,
        {
            "label": label,
            "successful_requests": 0,
            "failed_requests": 0,
            "input_tokens": 0,
            "output_tokens": 0,
            "total_tokens": 0,
            "audio_seconds": 0.0,
            "last_used_at": None,
        },
    )


def record_chat_usage(label: str, operation: str, response: Any) -> None:
    usage = getattr(response, "usage", None)
    input_tokens = int(_field(usage, "prompt_tokens"))
    output_tokens = int(_field(usage, "completion_tokens"))
    total_tokens = int(_field(usage, "total_tokens", input_tokens + output_tokens))
    with _lock:
        entry = _entry(label)
        entry["successful_requests"] += 1
        entry["input_tokens"] += input_tokens
        entry["output_tokens"] += output_tokens
        entry["total_tokens"] += total_tokens
        entry["last_used_at"] = datetime.now(UTC).isoformat()
    logger.info(
        "Groq usage key=%s operation=%s input_tokens=%s output_tokens=%s total_tokens=%s",
        label,
        operation,
        input_tokens,
        output_tokens,
        total_tokens,
    )


def record_audio_usage(label: str, operation: str, response: Any) -> None:
    duration = float(_field(response, "duration"))
    with _lock:
        entry = _entry(label)
        entry["successful_requests"] += 1
        entry["audio_seconds"] += duration
        entry["last_used_at"] = datetime.now(UTC).isoformat()
    logger.info(
        "Groq usage key=%s operation=%s audio_seconds=%.3f",
        label,
        operation,
        duration,
    )


def record_groq_failure(
    label: str, operation: str, status_code: int | None
) -> None:
    with _lock:
        entry = _entry(label)
        entry["failed_requests"] += 1
        entry["last_used_at"] = datetime.now(UTC).isoformat()
    logger.warning(
        "Groq request failed key=%s operation=%s status=%s",
        label,
        operation,
        status_code,
    )


def groq_usage_snapshot(labels: list[str]) -> list[dict[str, Any]]:
    with _lock:
        return [dict(_entry(label)) for label in labels]
