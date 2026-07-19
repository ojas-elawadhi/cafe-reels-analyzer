from app.pipeline.extraction import (
    ExtractionEnvelope,
    _merge_restaurants,
    _normalize_evidence_references,
    _numbered_item_count,
)
from app.schemas import EvidenceItem, ExtractedRestaurant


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


def test_extraction_envelope_does_not_limit_numbered_lists():
    response = {
        "restaurants": [
            {"name": f"Breakfast Place {index}", "area": f"Area {index}"}
            for index in range(1, 31)
        ]
    }

    envelope = ExtractionEnvelope.model_validate(response)

    assert len(envelope.restaurants) == 30


def test_numbered_caption_completeness_count_detects_long_lists():
    caption = "\n".join(
        f"{index}. Breakfast Place {index} - Area {index}"
        for index in range(1, 21)
    )

    count = _numbered_item_count(
        [EvidenceItem(id="caption:0", kind="caption", text=caption)]
    )

    assert count == 20


def test_merging_sources_accepts_missing_optional_fields():
    caption = ExtractedRestaurant(
        name="Brown's Bakery",
        city="Gurugram",
        area="Sector 50",
        address_hint="Shop B-05, Nirvana Courtyard",
        evidence_refs=["caption:0"],
    )
    visual = ExtractedRestaurant(
        name="Brown's Bakery",
        evidence_refs=["ocr:5.0"],
    )

    merged = _merge_restaurants([caption, visual])

    assert len(merged) == 1
    assert merged[0].address_hint == "Shop B-05, Nirvana Courtyard"
    assert merged[0].evidence_refs == ["caption:0", "ocr:5.0"]
