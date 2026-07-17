from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware

from app.analyzer import worker_loop
from app.pipeline.instagram import normalize_reel_url
from app.schemas import JobCreate, JobRecord, SavedPlace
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
    if await store.active_job_for_user(user_id):
        raise HTTPException(status_code=409, detail="One Reel is already being analyzed.")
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


@app.get("/v1/places", response_model=list[SavedPlace])
async def list_places(
    user_id: str = Depends(current_user), store: Store = Depends(get_store)
) -> list[SavedPlace]:
    return await store.list_places(user_id)
