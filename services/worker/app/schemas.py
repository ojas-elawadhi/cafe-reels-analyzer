from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

JobStatus = Literal["queued", "processing", "needs_review", "completed", "failed"]
ResolutionStatus = Literal["exact", "ambiguous", "not_found"]


class JobCreate(BaseModel):
    reel_url: str = Field(min_length=10, max_length=2048)


class PlaceSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def location_is_complete(self) -> PlaceSearchRequest:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be supplied together.")
        return self


class PlaceSelection(BaseModel):
    restaurant_index: int | None = Field(default=None, ge=0)
    place_id: str = Field(min_length=3, max_length=300)
    search_query: str | None = Field(default=None, max_length=300)


class PlaceConfirmationRequest(BaseModel):
    selections: list[PlaceSelection] = Field(min_length=1)


class PlaceCorrection(BaseModel):
    restaurant_index: int | None = None
    search_query: str | None = None
    selected_place_id: str
    selected_place_name: str
    confirmed_at: datetime


class EvidenceItem(BaseModel):
    id: str
    kind: Literal["caption", "audio", "ocr"]
    text: str
    timestamp_seconds: float | None = None


class Dish(BaseModel):
    name: str
    price: float | None = None
    currency: str | None = None
    evidence_refs: list[str] = Field(default_factory=list)


class ExtractedRestaurant(BaseModel):
    name: str | None = None
    city: str | None = None
    area: str | None = None
    address_hint: str | None = None
    instagram_handle: str | None = None
    dishes: list[Dish] = Field(default_factory=list)
    cuisines: list[str] = Field(default_factory=list)
    occasion_tags: list[str] = Field(default_factory=list)
    evidence_refs: list[str] = Field(default_factory=list)


class PlaceCandidate(BaseModel):
    place_id: str
    name: str
    formatted_address: str
    latitude: float
    longitude: float
    google_maps_uri: str
    primary_type: str | None = None
    business_status: str | None = None
    score: float = 0


class PlaceResolution(BaseModel):
    status: ResolutionStatus
    confidence: float = Field(ge=0, le=1)
    exact_place: PlaceCandidate | None = None
    candidates: list[PlaceCandidate] = Field(default_factory=list)
    reason: str


class RestaurantResult(BaseModel):
    extraction: ExtractedRestaurant
    place_resolution: PlaceResolution


class ReelSource(BaseModel):
    platform: Literal["instagram"] = "instagram"
    url: str
    shortcode: str | None = None
    creator_handle: str | None = None
    thumbnail_url: str | None = None


class AnalysisResult(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    source: ReelSource
    restaurants: list[RestaurantResult]
    evidence: list[EvidenceItem]
    exact_place_count: int = 0
    unresolved_count: int = 0
    warnings: list[str] = Field(default_factory=list)
    corrections: list[PlaceCorrection] = Field(default_factory=list)


class JobRecord(BaseModel):
    id: UUID
    user_id: str
    reel_url: str
    status: JobStatus
    stage: str
    progress: int = Field(ge=0, le=100)
    result: AnalysisResult | None = None
    error: str | None = None
    created_at: datetime
    updated_at: datetime


class SavedPlace(BaseModel):
    id: str
    google_place_id: str
    name: str
    formatted_address: str
    latitude: float
    longitude: float
    google_maps_uri: str
    primary_type: str | None = None
    dishes: list[Dish] = Field(default_factory=list)
    cuisines: list[str] = Field(default_factory=list)
    occasion_tags: list[str] = Field(default_factory=list)
    reel_url: str
    creator_handle: str | None = None
    saved_at: datetime


class QueueMessage(BaseModel):
    message_id: int
    job_id: UUID
