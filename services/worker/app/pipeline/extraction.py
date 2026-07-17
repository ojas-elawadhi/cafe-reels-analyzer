from __future__ import annotations

import json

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
retain only known city/area clues and do not guess. Return JSON matching the provided schema."""


def extract_restaurants(
    evidence: list[EvidenceItem], settings: Settings
) -> list[ExtractedRestaurant]:
    if not evidence:
        return []
    payload = "\n\n".join(f"[{item.id} | {item.kind}]\n{item.text}" for item in evidence)
    schema = ExtractionEnvelope.model_json_schema()
    client = Groq(api_key=settings.groq_api_key)
    request = {
        "model": settings.groq_extraction_model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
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
    extracted = ExtractionEnvelope.model_validate(json.loads(content)).restaurants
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
