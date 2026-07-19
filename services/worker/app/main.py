from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware

from app.analyzer import worker_loop
from app.groq_usage import groq_usage_snapshot
from app.pipeline.instagram import normalize_reel_url
from app.pipeline.places import get_place, score_candidate, search_places
from app.schemas import (
    ExtractedRestaurant,
    JobCreate,
    JobRecord,
    PlaceCandidate,
    PlaceConfirmationRequest,
    PlaceCorrection,
    PlaceResolution,
    PlaceSearchRequest,
    RestaurantResult,
    SavedPlace,
)
from app.settings import Settings, get_settings
from app.store import Store, StoreError


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    store = Store(settings)
    stop = asyncio.Event()
    workers = [
        asyncio.create_task(worker_loop(settings, store, stop))
        for _ in range(settings.analysis_concurrency)
    ]
    app.state.settings = settings
    app.state.store = store
    yield
    stop.set()
    await asyncio.gather(*workers)


app = FastAPI(title="Cafe Reels Analyzer API", version="0.1.0", lifespan=lifespan)
settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origin_list,
    allow_credentials=settings.origin_list != ["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def get_store(request: Request) -> Store:
    return request.app.state.store


async def current_user(
    store: Store = Depends(get_store), authorization: str | None = Header(default=None)
) -> str:
    try:
        return await store.authenticate(authorization)
    except StoreError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


@app.get("/health")
async def health(request: Request) -> dict[str, object]:
    config: Settings = request.app.state.settings
    return {
        "status": "ok",
        "environment": config.app_env,
        "supabase": config.supabase_configured,
        "liveProviders": config.live_providers_configured,
    }


@app.get("/v1/provider-usage")
async def provider_usage(
    request: Request,
    _user_id: str = Depends(current_user),
) -> dict[str, object]:
    config: Settings = request.app.state.settings
    labels = [credential.label for credential in config.groq_credentials]
    return {
        "scope": "current_worker_process",
        "groq_quota_scope": "organization",
        "configured_keys": len(labels),
        "keys": groq_usage_snapshot(labels),
    }


@app.post("/v1/jobs", response_model=JobRecord, status_code=status.HTTP_202_ACCEPTED)
async def create_job(
    body: JobCreate,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
) -> JobRecord:
    try:
        reel_url = normalize_reel_url(body.reel_url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if await store.jobs_today_for_user(user_id) >= settings.max_daily_jobs_per_user:
        raise HTTPException(
            status_code=429,
            detail="The daily Reel analysis limit has been reached.",
        )
    job = await store.create_job(user_id, reel_url)
    await store.enqueue(job.id)
    return job


@app.get("/v1/jobs/{job_id}", response_model=JobRecord)
async def get_job(
    job_id: UUID,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
) -> JobRecord:
    job = await store.get_job(job_id, user_id)
    if not job:
        raise HTTPException(status_code=404, detail="Analysis job not found.")
    return job


@app.post(
    "/v1/jobs/{job_id}/restaurants/{restaurant_index}/place-search",
    response_model=list[PlaceCandidate],
)
async def search_job_places(
    job_id: UUID,
    restaurant_index: int,
    body: PlaceSearchRequest,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
) -> list[PlaceCandidate]:
    job = await store.get_job(job_id, user_id)
    if not job or not job.result:
        raise HTTPException(status_code=404, detail="Analysis result not found.")
    if restaurant_index < -1 or restaurant_index >= len(job.result.restaurants):
        raise HTTPException(status_code=404, detail="Restaurant result not found.")
    try:
        candidates = await asyncio.to_thread(
            search_places,
            body.query,
            store.settings,
            latitude=body.latitude,
            longitude=body.longitude,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail="Google Places could not search right now. Please try again.",
        ) from exc
    extraction = (
        job.result.restaurants[restaurant_index].extraction
        if restaurant_index >= 0
        else ExtractedRestaurant()
    )
    scored = [
        candidate.model_copy(update={"score": score_candidate(extraction, candidate)[0]})
        for candidate in candidates
    ]
    return sorted(scored, key=lambda candidate: candidate.score, reverse=True)


@app.post("/v1/jobs/{job_id}/confirm", response_model=JobRecord)
async def confirm_job_places(
    job_id: UUID,
    body: PlaceConfirmationRequest,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
) -> JobRecord:
    job = await store.get_job(job_id, user_id)
    if not job or not job.result:
        raise HTTPException(status_code=404, detail="Analysis result not found.")
    selected_indexes = [
        selection.restaurant_index
        for selection in body.selections
        if selection.restaurant_index is not None
    ]
    if len(selected_indexes) != len(set(selected_indexes)):
        raise HTTPException(
            status_code=422,
            detail="Choose at most one Google location for each detected restaurant.",
        )
    if any(index >= len(job.result.restaurants) for index in selected_indexes):
        raise HTTPException(status_code=422, detail="A selected restaurant no longer exists.")

    try:
        confirmed_places = await asyncio.gather(
            *(
                asyncio.to_thread(get_place, selection.place_id, store.settings)
                for selection in body.selections
            )
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail="Google Places could not verify that location. Please search again.",
        ) from exc

    restaurants = list(job.result.restaurants)
    corrections = list(job.result.corrections)
    for selection, place in zip(body.selections, confirmed_places, strict=True):
        corrections.append(
            PlaceCorrection(
                restaurant_index=selection.restaurant_index,
                search_query=selection.search_query,
                selected_place_id=place.place_id,
                selected_place_name=place.name,
                confirmed_at=datetime.now(UTC),
            )
        )
        if selection.restaurant_index is None:
            restaurants.append(
                RestaurantResult(
                    extraction=ExtractedRestaurant(name=place.name),
                    place_resolution=PlaceResolution(
                        status="exact",
                        confidence=1,
                        exact_place=place,
                        candidates=[place],
                        reason="This exact Google Place was added by the user.",
                    ),
                )
            )
            continue
        current = restaurants[selection.restaurant_index]
        candidates = [place] + [
            candidate
            for candidate in current.place_resolution.candidates
            if candidate.place_id != place.place_id
        ]
        restaurants[selection.restaurant_index] = RestaurantResult(
            extraction=current.extraction,
            place_resolution=PlaceResolution(
                status="exact",
                confidence=1,
                exact_place=place,
                candidates=candidates[:20],
                reason="This exact Google Place was confirmed by the user.",
            ),
        )

    exact_count = sum(item.place_resolution.status == "exact" for item in restaurants)
    updated_result = job.result.model_copy(
        update={
            "restaurants": restaurants,
            "exact_place_count": exact_count,
            "unresolved_count": len(restaurants) - exact_count,
            "corrections": corrections,
        }
    )
    await store.save_result(
        job,
        updated_result,
        persist_place_ids={place.place_id for place in confirmed_places},
    )
    updated_job = await store.get_job(job.id, user_id)
    if not updated_job:
        raise HTTPException(status_code=404, detail="Updated analysis result not found.")
    return updated_job


@app.get("/v1/places", response_model=list[SavedPlace])
async def list_places(
    user_id: str = Depends(current_user), store: Store = Depends(get_store)
) -> list[SavedPlace]:
    return await store.list_places(user_id)
