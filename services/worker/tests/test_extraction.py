from app.pipeline.extraction import (
    ExtractionEnvelope,
    _normalize_evidence_references,
)
from app.schemas import EvidenceItem


def test_object_evidence_references_are_normalized_to_ids():
    evidence = [
        EvidenceItem(
            id="caption:0",
            kind="caption",
            text="Visit Test Cafe in HZ, Bali Nagar for momos.",
        ),
        EvidenceItem(
            id="audio:0",
            kind="audio",
            text="Their chilli momos are the bestseller.",
            timestamp_seconds=2,
        ),
        EvidenceItem(
            id="audio:1",
            kind="audio",
            text="The cafe is opposite the metro station.",
            timestamp_seconds=5,
        ),
    ]
    response = {
        "restaurants": [
            {
                "name": "Test Cafe",
                "dishes": [
                    {
                        "name": "Chilli momos",
                        "evidence_refs": [
                            {"source": "audio", "text": "chilli momos bestseller"}
                        ],
                    }
                ],
                "evidence_refs": [
                    {"source": "caption", "text": "Test Cafe in HZ, Bali Nagar"},
                    {"source": "caption", "text": "momos"},
                    {"source": "unknown", "text": "invented evidence"},
                ],
            }
        ]
    }

    normalized = _normalize_evidence_references(response, evidence)
    envelope = ExtractionEnvelope.model_validate(normalized)

    assert envelope.restaurants[0].evidence_refs == ["caption:0"]
    assert envelope.restaurants[0].dishes[0].evidence_refs == ["audio:0"]


def test_string_evidence_references_remain_unchanged():
    evidence = [EvidenceItem(id="ocr:5.0", kind="ocr", text="Test Cafe")]
    response = {
        "restaurants": [
            {
                "name": "Test Cafe",
                "evidence_refs": ["ocr:5.0", "ocr:999.0"],
            }
        ]
    }

    normalized = _normalize_evidence_references(response, evidence)

    assert normalized["restaurants"][0]["evidence_refs"] == ["ocr:5.0"]
