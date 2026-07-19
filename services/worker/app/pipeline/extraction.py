from __future__ import annotations

import json
import re
from typing import Any

from groq import Groq
from pydantic import BaseModel, Field

from app.schemas import EvidenceItem, ExtractedRestaurant
from app.settings import Settings


class ExtractionEnvelope(BaseModel):
    restaurants: list[ExtractedRestaurant] = Field(default_factory=list, max_length=5)


SYSTEM_PROMPT = """You extract restaurants from evidence captured from one Instagram food reel.
Use only facts stated in the supplied caption, transcript, or OCR. Never invent a restaurant,
branch, area, dish, price, or address. A creator handle is not automatically a restaurant name.
Keep evidence_refs so every important claim is traceable. If multiple branches are possible,
retain only known city/area clues and do not guess. Every evidence_refs value must be an array
of the supplied evidence ID strings, for example ["caption:0", "audio:2", "ocr:10.0"]. Never
put objects or evidence text inside evidence_refs. Return JSON matching the provided schema."""


def _normalized_text(value: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", value.casefold()))


def _resolve_evidence_reference(
    reference: Any, evidence: list[EvidenceItem]
) -> str | None:
    valid_ids = {item.id for item in evidence}
    if isinstance(reference, str):
        return reference if reference in valid_ids else None
    if not isinstance(reference, dict):
        return None

    for key in ("id", "evidence_id", "ref"):
        candidate_id = reference.get(key)
        if isinstance(candidate_id, str) and candidate_id in valid_ids:
            return candidate_id

    source = reference.get("source") or reference.get("kind")
    if isinstance(source, str) and source in valid_ids:
        return source
    candidates = [item for item in evidence if item.kind == source]
    if not candidates:
        return None

    cited_text = reference.get("text")
    if isinstance(cited_text, str) and cited_text.strip():
        normalized_citation = _normalized_text(cited_text)
        if normalized_citation:
            direct_matches = [
                item
                for item in candidates
                if normalized_citation in _normalized_text(item.text)
                or _normalized_text(item.text) in normalized_citation
            ]
            if direct_matches:
                return direct_matches[0].id

            citation_tokens = set(normalized_citation.split())
            scored = [
                (len(citation_tokens & set(_normalized_text(item.text).split())), item)
                for item in candidates
            ]
            score, best_match = max(scored, key=lambda result: result[0])
            if score >= min(3, len(citation_tokens)):
                return best_match.id

    if len(candidates) == 1:
        return candidates[0].id
    return None


def _normalize_reference_list(
    references: Any, evidence: list[EvidenceItem]
) -> list[str]:
    if not isinstance(references, list):
        return []
    normalized: list[str] = []
    for reference in references:
        reference_id = _resolve_evidence_reference(reference, evidence)
        if reference_id and reference_id not in normalized:
            normalized.append(reference_id)
    return normalized


def _normalize_evidence_references(
    payload: Any, evidence: list[EvidenceItem]
) -> Any:
    if not isinstance(payload, dict):
        return payload
    restaurants = payload.get("restaurants")
    if not isinstance(restaurants, list):
        return payload
    for restaurant in restaurants:
        if not isinstance(restaurant, dict):
            continue
        restaurant["evidence_refs"] = _normalize_reference_list(
            restaurant.get("evidence_refs"), evidence
        )
        dishes = restaurant.get("dishes")
        if not isinstance(dishes, list):
            continue
        for dish in dishes:
            if isinstance(dish, dict):
                dish["evidence_refs"] = _normalize_reference_list(
                    dish.get("evidence_refs"), evidence
                )
    return payload


def extract_restaurants(
    evidence: list[EvidenceItem], settings: Settings
) -> list[ExtractedRestaurant]:
    if not evidence:
        return []
    payload = "\n\n".join(f"[{item.id} | {item.kind}]\n{item.text}" for item in evidence)
    schema = ExtractionEnvelope.model_json_schema()
    system_prompt = f"{SYSTEM_PROMPT}\n\nOUTPUT JSON SCHEMA:\n{json.dumps(schema)}"
    client = Groq(api_key=settings.groq_api_key)
    request = {
        "model": settings.groq_extraction_model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": payload[:50000]},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {
                "name": "reel_restaurants",
                "strict": True,
                "schema": schema,
            },
        },
    }
    try:
        response = client.chat.completions.create(**request)
    except Exception:
        request["response_format"] = {"type": "json_object"}
        response = client.chat.completions.create(**request)
    content = response.choices[0].message.content or '{"restaurants": []}'
    decoded = _normalize_evidence_references(json.loads(content), evidence)
    extracted = ExtractionEnvelope.model_validate(decoded).restaurants
    valid_references = {item.id for item in evidence}
    sanitized: list[ExtractedRestaurant] = []
    for restaurant in extracted:
        dishes = [
            dish.model_copy(
                update={
                    "evidence_refs": [
                        reference
                        for reference in dish.evidence_refs
                        if reference in valid_references
                    ]
                }
            )
            for dish in restaurant.dishes
        ]
        sanitized.append(
            restaurant.model_copy(
                update={
                    "dishes": dishes,
                    "evidence_refs": [
                        reference
                        for reference in restaurant.evidence_refs
                        if reference in valid_references
                    ],
                }
            )
        )
    return sanitized
