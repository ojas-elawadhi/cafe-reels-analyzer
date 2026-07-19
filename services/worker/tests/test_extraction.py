import json
from types import SimpleNamespace

import pytest

from app.pipeline import extraction as extraction_pipeline
from app.pipeline.extraction import (
    ExtractionEnvelope,
    _consolidate_extractions,
    _merge_restaurants,
    _normalize_evidence_references,
    _numbered_item_count,
)
from app.schemas import EvidenceItem, ExtractedRestaurant
from app.settings import Settings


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


def test_merge_restaurants_handles_minor_name_and_area_spelling_variants():
    caption = ExtractedRestaurant(
        name="Wendy's",
        city="Delhi",
        area="Kamala Nagar",
        evidence_refs=["caption:0"],
    )
    audio = ExtractedRestaurant(
        name="Wendys",
        city="New Delhi",
        area="Kamla Nagar",
        evidence_refs=["audio:0"],
    )

    merged = _merge_restaurants([caption, audio])

    assert len(merged) == 1
    assert merged[0].name == "Wendy's"
    assert merged[0].area == "Kamala Nagar"
    assert merged[0].evidence_refs == ["caption:0", "audio:0"]


def test_merge_restaurants_keeps_conflicting_branches_separate():
    first = ExtractedRestaurant(
        name="Wendy's",
        city="Delhi",
        area="Sector 50",
        address_hint="Shop 5, Central Plaza",
    )
    second = ExtractedRestaurant(
        name="Wendys",
        city="Delhi",
        area="Sector 51",
        address_hint="Shop 6, North Plaza",
    )

    merged = _merge_restaurants([first, second])

    assert len(merged) == 2


def test_final_consolidation_receives_all_sources_and_spelling_variants():
    evidence = [
        EvidenceItem(
            id="caption:0",
            kind="caption",
            text="Wendy's, Kamala Nagar, Delhi",
        ),
        EvidenceItem(
            id="audio:0",
            kind="audio",
            text="We are at Wendys in Kamla Nagar.",
            timestamp_seconds=2,
        ),
        EvidenceItem(
            id="ocr:5.0",
            kind="ocr",
            text="WENDY'S KAMALA NAGAR",
            timestamp_seconds=5,
        ),
    ]
    candidates = [
        (
            "caption",
            ExtractedRestaurant(
                name="Wendy's",
                city="Delhi",
                area="Kamala Nagar",
                evidence_refs=["caption:0"],
            ),
        ),
        (
            "audio",
            ExtractedRestaurant(
                name="Wendys",
                area="Kamla Nagar",
                evidence_refs=["audio:0"],
            ),
        ),
        (
            "ocr",
            ExtractedRestaurant(
                name="WENDY'S",
                area="Kamala Nagar",
                evidence_refs=["ocr:5.0"],
            ),
        ),
    ]

    class FakeCompletions:
        def __init__(self):
            self.requests = []

        def create(self, **request):
            self.requests.append(request)
            content = json.dumps(
                {
                    "restaurants": [
                        {
                            "name": "Wendy's",
                            "city": "Delhi",
                            "area": "Kamala Nagar",
                            "evidence_refs": ["caption:0", "audio:0", "ocr:5.0"],
                        }
                    ]
                }
            )
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
            )

    completions = FakeCompletions()
    client = SimpleNamespace(chat=SimpleNamespace(completions=completions))

    restaurants = _consolidate_extractions(
        candidates,
        evidence,
        client,
        Settings(groq_api_key="test"),
    )

    assert len(restaurants) == 1
    assert restaurants[0].name == "Wendy's"
    assert restaurants[0].area == "Kamala Nagar"
    assert restaurants[0].evidence_refs == ["caption:0", "audio:0", "ocr:5.0"]
    request = completions.requests[0]
    assert "return that restaurant\nbranch exactly once" in request["messages"][0]["content"]
    payload = json.loads(request["messages"][1]["content"])
    assert {item["source"] for item in payload["candidate_extractions"]} == {
        "caption",
        "audio",
        "ocr",
    }
    assert {item["id"] for item in payload["supporting_evidence"]} == {
        "caption:0",
        "audio:0",
        "ocr:5.0",
    }


def test_extract_restaurants_runs_final_consolidation_before_sanitizing(monkeypatch):
    evidence = [
        EvidenceItem(id="caption:0", kind="caption", text="Wendy's Kamala Nagar"),
        EvidenceItem(id="audio:0", kind="audio", text="Wendys Kamla Nagar"),
        EvidenceItem(id="ocr:5.0", kind="ocr", text="WENDY'S KAMALA NAGAR"),
    ]
    by_source = {
        "caption": ExtractedRestaurant(name="Wendy's", evidence_refs=["caption:0"]),
        "audio": ExtractedRestaurant(name="Wendys", evidence_refs=["audio:0"]),
        "ocr": ExtractedRestaurant(name="WENDY'S", evidence_refs=["ocr:5.0"]),
    }
    captured = {}

    monkeypatch.setattr(extraction_pipeline, "Groq", lambda api_key: object())
    monkeypatch.setattr(
        extraction_pipeline,
        "_extract_batch",
        lambda batch, client, settings, key_label: [by_source[batch[0].kind]],
    )

    def consolidate(candidates, all_evidence, client, settings, key_label):
        captured["candidates"] = candidates
        captured["evidence"] = all_evidence
        return [
            ExtractedRestaurant(
                name="Wendy's",
                city="Delhi",
                area="Kamala Nagar",
                evidence_refs=["caption:0", "audio:0", "ocr:5.0"],
            )
        ]

    monkeypatch.setattr(extraction_pipeline, "_consolidate_extractions", consolidate)

    restaurants = extraction_pipeline.extract_restaurants(evidence, Settings(groq_api_key="test"))

    assert [source for source, _ in captured["candidates"]] == [
        "caption",
        "audio",
        "ocr",
    ]
    assert captured["evidence"] == evidence
    assert len(restaurants) == 1
    assert restaurants[0].area == "Kamala Nagar"


def test_extract_restaurants_drops_entries_without_an_identified_name(monkeypatch):
    evidence = [EvidenceItem(id="ocr:5.0", kind="ocr", text="Connaught Place")]
    candidates = [
        ExtractedRestaurant(area="Connaught Place", evidence_refs=["ocr:5.0"]),
        ExtractedRestaurant(
            name="Restaurant not identified",
            area="Connaught Place",
            evidence_refs=["ocr:5.0"],
        ),
        ExtractedRestaurant(
            name="Indian Coffee House",
            area="Connaught Place",
            evidence_refs=["ocr:5.0"],
        ),
    ]

    monkeypatch.setattr(extraction_pipeline, "Groq", lambda api_key: object())
    monkeypatch.setattr(
        extraction_pipeline,
        "_extract_batch",
        lambda batch, client, settings, key_label: candidates,
    )
    monkeypatch.setattr(
        extraction_pipeline,
        "_consolidate_extractions",
        lambda items, all_evidence, client, settings, key_label: [
            restaurant for _, restaurant in items
        ],
    )

    restaurants = extraction_pipeline.extract_restaurants(
        evidence, Settings(groq_api_key="test")
    )

    assert [restaurant.name for restaurant in restaurants] == ["Indian Coffee House"]


def test_single_source_candidate_skips_unnecessary_final_ai_call():
    candidate = ExtractedRestaurant(
        name="Ramyun Pop",
        city="Delhi",
        area="Anand Vihar",
        address_hint="169, Vikas Marg Extension, Karkardooma",
        evidence_refs=["caption:0"],
    )
    client = SimpleNamespace(
        chat=SimpleNamespace(
            completions=SimpleNamespace(
                create=lambda **request: pytest.fail("Final AI call should be skipped")
            )
        )
    )

    restaurants = _consolidate_extractions(
        [("caption", candidate)],
        [EvidenceItem(id="caption:0", kind="caption", text="Ramyun Pop, Anand Vihar")],
        client,
        Settings(groq_api_key="test"),
    )

    assert restaurants == [candidate]


def test_final_consolidation_failure_uses_deterministic_source_merge(monkeypatch):
    evidence = [
        EvidenceItem(
            id="caption:0",
            kind="caption",
            text="Ramyun Pop, 169 Vikas Marg Extension, Anand Vihar",
        ),
        EvidenceItem(
            id="audio:0",
            kind="audio",
            text="Ramyun Pop in Anand Vihar",
        ),
    ]
    by_source = {
        "caption": ExtractedRestaurant(
            name="Ramyun Pop",
            city="Delhi",
            area="Anand Vihar",
            address_hint="169 Vikas Marg Extension",
            evidence_refs=["caption:0"],
        ),
        "audio": ExtractedRestaurant(
            name="Ramyun Pop",
            area="Anand Vihar",
            evidence_refs=["audio:0"],
        ),
    }

    monkeypatch.setattr(extraction_pipeline, "Groq", lambda api_key: object())
    monkeypatch.setattr(
        extraction_pipeline,
        "_extract_batch",
        lambda batch, client, settings, key_label: [by_source[batch[0].kind]],
    )

    def fail_consolidation(*args, **kwargs):
        raise RuntimeError("provider rate limited")

    monkeypatch.setattr(
        extraction_pipeline, "_consolidate_extractions", fail_consolidation
    )

    restaurants = extraction_pipeline.extract_restaurants(
        evidence, Settings(groq_api_key="test")
    )

    assert len(restaurants) == 1
    assert restaurants[0].name == "Ramyun Pop"
    assert restaurants[0].address_hint == "169 Vikas Marg Extension"
    assert restaurants[0].evidence_refs == ["caption:0", "audio:0"]


def test_successful_caption_is_kept_when_another_source_extraction_fails(monkeypatch):
    evidence = [
        EvidenceItem(id="caption:0", kind="caption", text="Ramyun Pop, Anand Vihar"),
        EvidenceItem(id="audio:0", kind="audio", text="unclear speech"),
    ]
    candidate = ExtractedRestaurant(
        name="Ramyun Pop",
        area="Anand Vihar",
        evidence_refs=["caption:0"],
    )

    monkeypatch.setattr(extraction_pipeline, "Groq", lambda api_key: object())

    def extract_batch(batch, client, settings, key_label):
        if batch[0].kind == "audio":
            raise RuntimeError("audio extraction unavailable")
        return [candidate]

    monkeypatch.setattr(extraction_pipeline, "_extract_batch", extract_batch)

    restaurants = extraction_pipeline.extract_restaurants(
        evidence, Settings(groq_api_key="test")
    )

    assert restaurants == [candidate]


def test_rate_limit_is_reported_when_no_source_can_be_extracted(monkeypatch):
    class ProviderRateLimit(Exception):
        status_code = 429

    monkeypatch.setattr(extraction_pipeline, "Groq", lambda api_key: object())
    monkeypatch.setattr(
        extraction_pipeline,
        "_extract_batch",
        lambda batch, client, settings, key_label: (
            _ for _ in ()
        ).throw(ProviderRateLimit()),
    )

    with pytest.raises(RuntimeError, match="reached its rate limit"):
        extraction_pipeline.extract_restaurants(
            [EvidenceItem(id="caption:0", kind="caption", text="Ramyun Pop")],
            Settings(groq_api_key="test"),
        )
