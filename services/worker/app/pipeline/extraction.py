from __future__ import annotations

import json
import logging
import re
from difflib import SequenceMatcher
from typing import Any

from groq import APIError, Groq
from pydantic import BaseModel, Field

from app.groq_usage import record_chat_usage, record_groq_failure
from app.schemas import Dish, EvidenceItem, ExtractedRestaurant
from app.settings import GroqCredential, Settings

logger = logging.getLogger(__name__)


class ExtractionEnvelope(BaseModel):
    restaurants: list[ExtractedRestaurant] = Field(default_factory=list)


SYSTEM_PROMPT = """You extract restaurants from evidence captured from one Instagram food reel.
Use only facts stated in the supplied caption, transcript, or OCR. Never invent a restaurant,
branch, area, dish, price, or address. A creator handle is not automatically a restaurant name.
Extract every restaurant or branch mentioned; never return only the first item or summarize a
numbered list. If one list item explicitly names multiple areas or branches, return one restaurant
entry per named area or branch. Keep evidence_refs so every important claim is traceable. If a
restaurant name is not identified, do not return an entry for location clues alone. Never use
"Restaurant not identified", "Unknown", or similar placeholder text as a name. Every evidence_refs
value must be an array of the supplied evidence ID strings, for example ["caption:0", "audio:2",
"ocr:10.0"]. Never put objects or evidence text inside evidence_refs. Return JSON matching the
provided schema."""

CONSOLIDATION_PROMPT = """You consolidate restaurant candidates independently extracted from the
caption, audio transcript, and OCR of one Instagram food reel. Return the definitive restaurant
array for the reel. The same real restaurant branch may appear more than once with punctuation,
spacing, transcription, or OCR spelling differences, such as "Wendy's" versus "Wendys" or
"Kamala Nagar" versus "Kamla Nagar". Merge those compatible variants and return that restaurant
branch exactly once. Combine complementary city, area, address, dish, cuisine, occasion, handle,
and evidence-reference details from all sources. Prefer spellings supported by clearer or multiple
sources, but never invent missing facts. Do not merge candidates when they explicitly identify
different areas, addresses, or branches, even when the chain name is the same. Preserve every real
restaurant or branch mentioned in a numbered list. Omit any candidate whose restaurant name is
still missing; an area or address by itself is not a restaurant. Every evidence_refs value must
contain only supplied evidence ID strings and should be the union of the evidence supporting the
consolidated claim. Candidate source labels are context, not evidence IDs. Return JSON matching
the provided schema."""

MAX_EVIDENCE_BATCH_CHARS = 36000
MAX_CONSOLIDATION_EVIDENCE_CHARS_PER_SOURCE = 12000
MAX_CONSOLIDATION_EVIDENCE_ITEM_CHARS = 2000
UNIDENTIFIED_RESTAURANT_NAMES = {
    "not identified",
    "restaurant not identified",
    "restaurant unknown",
    "unknown",
    "unknown restaurant",
}


def _normalized_text(value: str | None) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", (value or "").casefold()))


def _has_identified_restaurant_name(value: str | None) -> bool:
    normalized = _normalized_text(value)
    return bool(normalized and normalized not in UNIDENTIFIED_RESTAURANT_NAMES)


def _provider_status_code(error: BaseException | None) -> int | None:
    current = error
    while current is not None:
        status_code = getattr(current, "status_code", None)
        if isinstance(status_code, int):
            return status_code
        current = current.__cause__
    return None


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


def _decode_json(content: str) -> Any:
    cleaned = content.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start < 0 or end <= start:
            raise
        return json.loads(cleaned[start : end + 1])


def _numbered_item_count(evidence: list[EvidenceItem]) -> int:
    numbers: set[int] = set()
    for item in evidence:
        numbers.update(
            int(match)
            for match in re.findall(r"(?m)^\s*(\d{1,3})[.)]\s+\S", item.text)
        )
    return len(numbers) if len(numbers) >= 3 else 0


def _evidence_batches(evidence: list[EvidenceItem]) -> list[list[EvidenceItem]]:
    batches: list[list[EvidenceItem]] = []
    for kind in ("caption", "audio", "ocr"):
        current: list[EvidenceItem] = []
        current_chars = 0
        for item in (entry for entry in evidence if entry.kind == kind):
            item_chars = len(item.text) + len(item.id) + 8
            if current and current_chars + item_chars > MAX_EVIDENCE_BATCH_CHARS:
                batches.append(current)
                current = []
                current_chars = 0
            current.append(item)
            current_chars += item_chars
        if current:
            batches.append(current)
    return batches


def _unique_strings(*groups: list[str]) -> list[str]:
    output: list[str] = []
    seen: set[str] = set()
    for value in (item for group in groups for item in group):
        key = _normalized_text(value)
        if key and key not in seen:
            seen.add(key)
            output.append(value)
    return output


def _prefer_specific(left: str | None, right: str | None) -> str | None:
    if not left:
        return right
    if not right:
        return left
    return right if len(_normalized_text(right)) > len(_normalized_text(left)) else left


def _same_name_variant(left: str | None, right: str | None) -> bool:
    normalized_left = _normalized_text(left)
    normalized_right = _normalized_text(right)
    if not normalized_left or not normalized_right:
        return False
    if normalized_left == normalized_right:
        return True
    return SequenceMatcher(None, normalized_left, normalized_right).ratio() >= 0.92


def _compatible_location_variant(
    left: str | None, right: str | None, *, allow_fuzzy: bool
) -> bool:
    normalized_left = _normalized_text(left)
    normalized_right = _normalized_text(right)
    if not normalized_left or not normalized_right:
        return True
    if normalized_left == normalized_right:
        return True
    left_tokens = set(normalized_left.split())
    right_tokens = set(normalized_right.split())
    if left_tokens <= right_tokens or right_tokens <= left_tokens:
        return True
    return allow_fuzzy and SequenceMatcher(None, normalized_left, normalized_right).ratio() >= 0.93


def _merge_dishes(left: list[Dish], right: list[Dish]) -> list[Dish]:
    merged = list(left)
    for incoming in right:
        existing_index = next(
            (
                index
                for index, dish in enumerate(merged)
                if _normalized_text(dish.name) == _normalized_text(incoming.name)
            ),
            None,
        )
        if existing_index is None:
            merged.append(incoming)
            continue
        existing = merged[existing_index]
        merged[existing_index] = existing.model_copy(
            update={
                "price": existing.price if existing.price is not None else incoming.price,
                "currency": existing.currency or incoming.currency,
                "evidence_refs": _unique_strings(
                    existing.evidence_refs, incoming.evidence_refs
                ),
            }
        )
    return merged


def _same_restaurant(left: ExtractedRestaurant, right: ExtractedRestaurant) -> bool:
    left_handle = _normalized_text(left.instagram_handle)
    right_handle = _normalized_text(right.instagram_handle)
    same_identity = bool(left_handle and left_handle == right_handle)
    if not same_identity:
        same_identity = _same_name_variant(left.name, right.name)
    if not same_identity:
        return False
    if not _compatible_location_variant(left.area, right.area, allow_fuzzy=True):
        return False
    if not _compatible_location_variant(left.city, right.city, allow_fuzzy=True):
        return False
    return _compatible_location_variant(
        left.address_hint, right.address_hint, allow_fuzzy=False
    )


def merge_restaurant(
    left: ExtractedRestaurant, right: ExtractedRestaurant
) -> ExtractedRestaurant:
    return left.model_copy(
        update={
            "name": _prefer_specific(left.name, right.name),
            "city": _prefer_specific(left.city, right.city),
            "area": _prefer_specific(left.area, right.area),
            "address_hint": _prefer_specific(left.address_hint, right.address_hint),
            "instagram_handle": left.instagram_handle or right.instagram_handle,
            "dishes": _merge_dishes(left.dishes, right.dishes),
            "cuisines": _unique_strings(left.cuisines, right.cuisines),
            "occasion_tags": _unique_strings(left.occasion_tags, right.occasion_tags),
            "evidence_refs": _unique_strings(left.evidence_refs, right.evidence_refs),
        }
    )


def _merge_restaurants(
    extractions: list[ExtractedRestaurant],
) -> list[ExtractedRestaurant]:
    merged: list[ExtractedRestaurant] = []
    for incoming in extractions:
        existing_index = next(
            (
                index
                for index, existing in enumerate(merged)
                if _same_restaurant(existing, incoming)
            ),
            None,
        )
        if existing_index is None:
            merged.append(incoming)
        else:
            merged[existing_index] = merge_restaurant(merged[existing_index], incoming)
    return merged


def _request_restaurant_array(
    *,
    client: Groq,
    settings: Settings,
    system_prompt: str,
    payload: str,
    evidence: list[EvidenceItem],
    key_label: str,
    operation: str,
    minimum_items: int = 0,
    failure_message: str,
) -> list[ExtractedRestaurant]:
    schema = ExtractionEnvelope.model_json_schema()
    prompt_with_schema = f"{system_prompt}\n\nOUTPUT JSON SCHEMA:\n{json.dumps(schema)}"
    base_request: dict[str, Any] = {
        "model": settings.groq_extraction_model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": prompt_with_schema},
            {"role": "user", "content": payload},
        ],
    }
    response_formats: list[dict[str, Any] | None] = [
        {
            "type": "json_schema",
            "json_schema": {
                "name": "reel_restaurants",
                "strict": True,
                "schema": schema,
            },
        },
        {"type": "json_object"},
        None,
    ]
    last_error: Exception | None = None
    attempt_errors: list[str] = []
    for attempt, response_format in enumerate(response_formats, start=1):
        request = dict(base_request)
        if response_format is not None:
            request["response_format"] = response_format
        response_received = False
        try:
            response = client.chat.completions.create(**request)
            response_received = True
            record_chat_usage(key_label, operation, response)
            content = response.choices[0].message.content or '{"restaurants": []}'
            decoded = _normalize_evidence_references(_decode_json(content), evidence)
            restaurants = ExtractionEnvelope.model_validate(decoded).restaurants
            if minimum_items and len(restaurants) < minimum_items:
                raise ValueError(
                    f"Extractor returned {len(restaurants)} of at least {minimum_items} items."
                )
            return restaurants
        except Exception as exc:
            last_error = exc
            status_code = _provider_status_code(exc)
            if not response_received:
                record_groq_failure(key_label, operation, status_code)
            format_name = response_format and response_format.get("type") or "none"
            attempt_errors.append(
                f"attempt={attempt} format={format_name} "
                f"error={type(exc).__name__} status={status_code} message={str(exc)[:500]}"
            )
            provider_failure = isinstance(exc, APIError) and status_code is None
            if status_code not in {None, 400} or provider_failure:
                break
    logger.warning("%s %s", failure_message, " | ".join(attempt_errors))
    raise RuntimeError(failure_message) from last_error


def _extract_batch(
    evidence: list[EvidenceItem],
    client: Groq,
    settings: Settings,
    key_label: str = "groq-1",
) -> list[ExtractedRestaurant]:
    payload = "\n\n".join(f"[{item.id} | {item.kind}]\n{item.text}" for item in evidence)
    expected_items = _numbered_item_count(evidence)
    if expected_items:
        payload += (
            f"\n\nCompleteness check: this evidence contains at least {expected_items} "
            "numbered list items. Return a restaurant entry for every restaurant item."
        )
    return _request_restaurant_array(
        client=client,
        settings=settings,
        system_prompt=SYSTEM_PROMPT,
        payload=payload,
        evidence=evidence,
        key_label=key_label,
        operation=f"{evidence[0].kind}-extraction",
        minimum_items=expected_items,
        failure_message=(
            "The restaurant extractor could not produce valid structured data after retrying."
        ),
    )


def _supporting_evidence_for_consolidation(
    candidates: list[tuple[str, ExtractedRestaurant]], evidence: list[EvidenceItem]
) -> list[dict[str, Any]]:
    referenced_ids = {
        reference
        for _, restaurant in candidates
        for reference in (
            restaurant.evidence_refs
            + [reference for dish in restaurant.dishes for reference in dish.evidence_refs]
        )
    }
    ordered = sorted(evidence, key=lambda item: item.id not in referenced_ids)
    remaining = {
        kind: MAX_CONSOLIDATION_EVIDENCE_CHARS_PER_SOURCE for kind in ("caption", "audio", "ocr")
    }
    output: list[dict[str, Any]] = []
    for item in ordered:
        available = remaining[item.kind]
        if available <= 0:
            continue
        text = item.text[: min(MAX_CONSOLIDATION_EVIDENCE_ITEM_CHARS, available)]
        if not text:
            continue
        output.append(
            {
                "id": item.id,
                "kind": item.kind,
                "text": text,
                "timestamp_seconds": item.timestamp_seconds,
            }
        )
        remaining[item.kind] -= len(text)
    return output


def _consolidate_extractions(
    candidates: list[tuple[str, ExtractedRestaurant]],
    evidence: list[EvidenceItem],
    client: Groq,
    settings: Settings,
    key_label: str = "groq-1",
) -> list[ExtractedRestaurant]:
    if not candidates:
        return []
    if len(candidates) == 1:
        return [candidates[0][1]]
    payload = json.dumps(
        {
            "candidate_extractions": [
                {
                    "source": source,
                    "restaurant": restaurant.model_dump(mode="json"),
                }
                for source, restaurant in candidates
            ],
            "supporting_evidence": _supporting_evidence_for_consolidation(candidates, evidence),
        },
        ensure_ascii=False,
    )
    return _request_restaurant_array(
        client=client,
        settings=settings,
        system_prompt=CONSOLIDATION_PROMPT,
        payload=payload,
        evidence=evidence,
        key_label=key_label,
        operation="cross-source-consolidation",
        minimum_items=1,
        failure_message=(
            "The final cross-source restaurant consolidation could not produce valid "
            "structured data after retrying."
        ),
    )


def extract_restaurants(
    evidence: list[EvidenceItem],
    settings: Settings,
    credential: GroqCredential | None = None,
) -> list[ExtractedRestaurant]:
    if not evidence:
        return []
    active_credential = credential or settings.next_groq_credential()
    client = Groq(api_key=active_credential.api_key)
    source_candidates: list[tuple[str, ExtractedRestaurant]] = []
    errors: list[Exception] = []
    for batch in _evidence_batches(evidence):
        try:
            source_candidates.extend(
                (batch[0].kind, restaurant)
                for restaurant in _extract_batch(
                    batch, client, settings, active_credential.label
                )
            )
        except Exception as exc:
            errors.append(exc)
    if errors:
        if not source_candidates:
            if any(_provider_status_code(error) == 429 for error in errors):
                raise RuntimeError(
                    "The AI extraction provider has reached its rate limit. Please try again later."
                ) from errors[0]
            raise RuntimeError(
                "No evidence source could be extracted successfully after retrying."
            ) from errors[0]
        logger.warning(
            "Continuing with %s source candidates after %s evidence batch failures: %s",
            len(source_candidates),
            len(errors),
            " | ".join(f"{type(error).__name__}: {str(error)[:300]}" for error in errors),
        )

    try:
        consolidated = _consolidate_extractions(
            source_candidates,
            evidence,
            client,
            settings,
            active_credential.label,
        )
    except Exception:
        logger.exception(
            "Final cross-source consolidation failed; using deterministic candidate merging."
        )
        consolidated = _merge_restaurants(
            [restaurant for _, restaurant in source_candidates]
        )
    valid_references = {item.id for item in evidence}
    sanitized: list[ExtractedRestaurant] = []
    for restaurant in _merge_restaurants(consolidated):
        if not _has_identified_restaurant_name(restaurant.name):
            continue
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
