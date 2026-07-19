from __future__ import annotations

import re
from difflib import SequenceMatcher
from urllib.parse import quote

import httpx

from app.schemas import ExtractedRestaurant, PlaceCandidate, PlaceResolution
from app.settings import Settings

FIELD_MASK = ",".join(
    [
        "places.id",
        "places.displayName",
        "places.formattedAddress",
        "places.location",
        "places.primaryType",
        "places.types",
        "places.businessStatus",
        "places.googleMapsUri",
    ]
)


def normalize(value: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").casefold()).strip()


def _tokens(value: str | None) -> set[str]:
    ignored = {"the", "at", "in", "and", "of", "restaurant", "cafe", "bar"}
    return {token for token in normalize(value).split() if len(token) > 1 and token not in ignored}


def score_candidate(
    extraction: ExtractedRestaurant, candidate: PlaceCandidate
) -> tuple[float, float]:
    wanted_name = normalize(extraction.name)
    actual_name = normalize(candidate.name)
    similarity = SequenceMatcher(None, wanted_name, actual_name).ratio() if wanted_name else 0
    wanted_name_tokens = _tokens(extraction.name)
    actual_name_tokens = _tokens(candidate.name)
    if wanted_name_tokens:
        token_coverage = len(wanted_name_tokens & actual_name_tokens) / len(wanted_name_tokens)
        if token_coverage == 1:
            similarity = max(similarity, 0.96 if len(wanted_name_tokens) >= 2 else 0.82)
        elif token_coverage >= 0.8:
            similarity = max(similarity, 0.86)
    score = 0.0
    if similarity >= 0.94:
        score += 100
    elif similarity >= 0.82:
        score += 75
    elif similarity >= 0.68:
        score += 45
    address = _tokens(candidate.formatted_address)
    city = _tokens(extraction.city)
    area = _tokens(extraction.area)
    hint = _tokens(extraction.address_hint)
    if city and city <= address:
        score += 25
    if area:
        overlap = len(area & address) / len(area)
        score += 35 if overlap == 1 else 20 * overlap
    if hint:
        score += 25 * (len(hint & address) / len(hint))
    evidence_sources = {reference.split(":", 1)[0] for reference in extraction.evidence_refs}
    score += min(12, max(0, len(evidence_sources) - 1) * 6)
    if candidate.primary_type in {
        "restaurant",
        "cafe",
        "coffee_shop",
        "bakery",
        "bar",
        "sandwich_shop",
    }:
        score += 8
    if candidate.business_status and candidate.business_status != "OPERATIONAL":
        score -= 20
    return round(score, 2), similarity


def resolve_candidates(
    extraction: ExtractedRestaurant, candidates: list[PlaceCandidate]
) -> PlaceResolution:
    if not extraction.name:
        return PlaceResolution(
            status="not_found",
            confidence=0,
            reason="No restaurant name was found in the reel.",
        )
    scored: list[PlaceCandidate] = []
    similarities: dict[str, float] = {}
    for candidate in candidates:
        score, similarity = score_candidate(extraction, candidate)
        scored.append(candidate.model_copy(update={"score": score}))
        similarities[candidate.place_id] = similarity
    scored.sort(key=lambda item: item.score, reverse=True)
    if not scored:
        return PlaceResolution(
            status="not_found",
            confidence=0.1,
            reason="Google Places returned no matching business.",
        )

    top = scored[0]
    second_score = scored[1].score if len(scored) > 1 else 0
    margin = top.score - second_score
    same_name = [item for item in scored if similarities[item.place_id] >= 0.94]
    has_branch_clue = bool(extraction.area or extraction.address_hint)
    branch_ambiguous = len(same_name) > 1 and not has_branch_clue
    enough_location = bool(extraction.city or extraction.area or extraction.address_hint)
    exact = (
        similarities[top.place_id] >= 0.82
        and enough_location
        and top.score >= 120
        and (len(scored) == 1 or margin >= 18)
        and not branch_ambiguous
        and bool(top.google_maps_uri)
    )
    if exact:
        confidence = min(0.99, 0.62 + top.score / 500 + min(margin, 40) / 250)
        return PlaceResolution(
            status="exact",
            confidence=round(confidence, 2),
            exact_place=top,
            candidates=scored,
            reason="One Google Place ID clearly matched the name and location evidence.",
        )
    reason = (
        "Multiple branches share this name and the reel does not identify the branch."
        if branch_ambiguous
        else "The evidence is not strong enough to select one exact Google Place ID safely."
    )
    return PlaceResolution(
        status="ambiguous",
        confidence=min(0.75, max(0.2, top.score / 200)),
        candidates=scored,
        reason=reason,
    )


def _candidate_from_google(item: dict) -> PlaceCandidate:
    location = item.get("location") or {}
    return PlaceCandidate(
        place_id=item["id"],
        name=(item.get("displayName") or {}).get("text", ""),
        formatted_address=item.get("formattedAddress", ""),
        latitude=location.get("latitude", 0),
        longitude=location.get("longitude", 0),
        google_maps_uri=item.get("googleMapsUri", ""),
        primary_type=item.get("primaryType"),
        business_status=item.get("businessStatus"),
    )


def search_places(
    query: str,
    settings: Settings,
    *,
    latitude: float | None = None,
    longitude: float | None = None,
) -> list[PlaceCandidate]:
    body: dict[str, object] = {
        "textQuery": query,
        "regionCode": settings.google_region_code,
        "languageCode": "en",
        "pageSize": 20,
    }
    if latitude is not None and longitude is not None:
        body["locationBias"] = {
            "circle": {
                "center": {"latitude": latitude, "longitude": longitude},
                "radius": 50000.0,
            }
        }
    with httpx.Client(timeout=30) as client:
        response = client.post(
            "https://places.googleapis.com/v1/places:searchText",
            headers={
                "X-Goog-Api-Key": settings.google_places_api_key,
                "X-Goog-FieldMask": FIELD_MASK,
                "Content-Type": "application/json",
            },
            json=body,
        )
        response.raise_for_status()
    return [_candidate_from_google(item) for item in response.json().get("places", [])]


def get_place(place_id: str, settings: Settings) -> PlaceCandidate:
    with httpx.Client(timeout=30) as client:
        response = client.get(
            f"https://places.googleapis.com/v1/places/{quote(place_id, safe='')}",
            headers={
                "X-Goog-Api-Key": settings.google_places_api_key,
                "X-Goog-FieldMask": FIELD_MASK.replace("places.", ""),
                "Content-Type": "application/json",
            },
        )
        response.raise_for_status()
    return _candidate_from_google(response.json())


def search_and_resolve(extraction: ExtractedRestaurant, settings: Settings) -> PlaceResolution:
    if not extraction.name:
        return resolve_candidates(extraction, [])
    query = " ".join(
        part
        for part in [
            extraction.name,
            extraction.area,
            extraction.city,
            extraction.address_hint,
        ]
        if part
    )
    return resolve_candidates(extraction, search_places(query, settings))
