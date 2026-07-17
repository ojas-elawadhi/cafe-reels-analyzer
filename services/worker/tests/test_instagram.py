import pytest

from app.pipeline.instagram import normalize_reel_url


def test_normalizes_reel_and_removes_tracking_parameters():
    assert (
        normalize_reel_url("https://www.instagram.com/reel/ABC_123/?igsh=tracking")
        == "https://www.instagram.com/reel/ABC_123/"
    )


@pytest.mark.parametrize(
    "value",
    [
        "https://example.com/reel/ABC/",
        "https://instagram.com/p/ABC/",
        "javascript:alert(1)",
    ],
)
def test_rejects_non_reel_urls(value: str):
    with pytest.raises(ValueError):
        normalize_reel_url(value)
