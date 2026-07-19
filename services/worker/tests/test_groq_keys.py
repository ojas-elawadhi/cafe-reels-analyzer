from types import SimpleNamespace

from app.groq_usage import (
    groq_usage_snapshot,
    record_audio_usage,
    record_chat_usage,
    record_groq_failure,
)
from app.settings import Settings


def test_multiple_groq_keys_replace_legacy_key_and_rotate_per_job():
    settings = Settings(
        _env_file=None,
        groq_api_key="legacy-key",
        groq_api_keys=" first-key, second-key, first-key ",
    )

    assert [item.api_key for item in settings.groq_credentials] == [
        "first-key",
        "second-key",
    ]
    assert [settings.next_groq_credential().label for _ in range(3)] == [
        "groq-1",
        "groq-2",
        "groq-1",
    ]


def test_single_groq_key_remains_backward_compatible():
    settings = Settings(_env_file=None, groq_api_key="legacy-key")

    assert len(settings.groq_credentials) == 1
    assert settings.next_groq_credential().api_key == "legacy-key"


def test_usage_is_counted_by_safe_key_label():
    label = "test-groq-usage-key"
    response = SimpleNamespace(
        usage=SimpleNamespace(
            prompt_tokens=120,
            completion_tokens=30,
            total_tokens=150,
        )
    )

    record_chat_usage(label, "caption-extraction", response)
    record_audio_usage(label, "audio-transcription", SimpleNamespace(duration=12.5))
    record_groq_failure(label, "cross-source-consolidation", 429)

    usage = groq_usage_snapshot([label])[0]
    assert usage == {
        "label": label,
        "successful_requests": 2,
        "failed_requests": 1,
        "input_tokens": 120,
        "output_tokens": 30,
        "total_tokens": 150,
        "audio_seconds": 12.5,
        "last_used_at": usage["last_used_at"],
    }
    assert usage["last_used_at"] is not None
