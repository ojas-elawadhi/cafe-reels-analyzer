from __future__ import annotations

import asyncio
import logging
import tempfile
from pathlib import Path

from app.mock_data import build_demo_result
from app.pipeline.extraction import extract_restaurants, merge_restaurant
from app.pipeline.instagram import download_reel
from app.pipeline.media import extract_audio, extract_frames
from app.pipeline.ocr import read_frames
from app.pipeline.places import search_and_resolve
from app.pipeline.transcription import transcribe
from app.schemas import (
    AnalysisResult,
    EvidenceItem,
    JobRecord,
    ReelSource,
    RestaurantResult,
)
from app.settings import Settings
from app.store import Store

logger = logging.getLogger(__name__)


class Analyzer:
    def __init__(self, settings: Settings, store: Store) -> None:
        self.settings = settings
        self.store = store

    async def _progress(self, job_id, progress: int, stage: str) -> None:
        await self.store.update_job(
            job_id,
            status="processing",
            progress=progress,
            stage=stage,
            error=None,
        )

    async def analyze(self, job: JobRecord) -> None:
        try:
            if not self.settings.live_providers_configured:
                if not self.settings.allow_mock_analysis:
                    raise RuntimeError(
                        "Groq, Google Vision, and Google Places credentials are required."
                    )
                await self._progress(job.id, 20, "Reading shared reel")
                await asyncio.sleep(0.25)
                await self._progress(job.id, 55, "Combining caption, audio, and text")
                await asyncio.sleep(0.25)
                await self._progress(job.id, 82, "Resolving exact Google Place ID")
                await asyncio.sleep(0.25)
                await self.store.save_result(job, build_demo_result(job.reel_url))
                return

            groq_credential = self.settings.next_groq_credential()
            logger.info(
                "Assigned Groq credential key=%s job_id=%s",
                groq_credential.label,
                job.id,
            )
            with tempfile.TemporaryDirectory(prefix="cafe-reel-") as temporary:
                workdir = Path(temporary)
                await self._progress(job.id, 8, "Downloading public reel")
                reel = await asyncio.to_thread(download_reel, job.reel_url, workdir, self.settings)

                evidence: list[EvidenceItem] = []
                if reel.caption:
                    evidence.append(
                        EvidenceItem(id="caption:0", kind="caption", text=reel.caption[:12000])
                    )

                await self._progress(job.id, 25, "Extracting audio and video frames")
                audio_path, frames = await asyncio.gather(
                    asyncio.to_thread(extract_audio, reel.video_path, workdir),
                    asyncio.to_thread(extract_frames, reel.video_path, workdir, self.settings),
                )

                await self._progress(job.id, 44, "Transcribing speech and reading frame text")
                audio_evidence, ocr_evidence = await asyncio.gather(
                    asyncio.to_thread(
                        transcribe, audio_path, self.settings, groq_credential
                    ),
                    asyncio.to_thread(read_frames, frames, self.settings),
                )
                evidence.extend(audio_evidence)
                evidence.extend(ocr_evidence)

                await self._progress(job.id, 68, "Extracting restaurant facts")
                extractions = await asyncio.to_thread(
                    extract_restaurants, evidence, self.settings, groq_credential
                )

                await self._progress(job.id, 84, "Resolving exact Google Place IDs")
                place_semaphore = asyncio.Semaphore(
                    self.settings.place_resolution_concurrency
                )

                async def resolve_place(item):
                    async with place_semaphore:
                        return await asyncio.to_thread(
                            search_and_resolve, item, self.settings
                        )

                resolutions = await asyncio.gather(
                    *(resolve_place(item) for item in extractions)
                )
                restaurants = [
                    RestaurantResult(extraction=extraction, place_resolution=resolution)
                    for extraction, resolution in zip(extractions, resolutions, strict=True)
                ]
                deduplicated: list[RestaurantResult] = []
                exact_indexes: dict[str, int] = {}
                for restaurant in restaurants:
                    place = restaurant.place_resolution.exact_place
                    if place is None or restaurant.place_resolution.status != "exact":
                        deduplicated.append(restaurant)
                        continue
                    existing_index = exact_indexes.get(place.place_id)
                    if existing_index is None:
                        exact_indexes[place.place_id] = len(deduplicated)
                        deduplicated.append(restaurant)
                        continue
                    existing = deduplicated[existing_index]
                    deduplicated[existing_index] = RestaurantResult(
                        extraction=merge_restaurant(
                            existing.extraction, restaurant.extraction
                        ),
                        place_resolution=existing.place_resolution,
                    )
                restaurants = deduplicated
                exact_count = sum(item.place_resolution.status == "exact" for item in restaurants)
                unresolved_count = sum(
                    item.place_resolution.status != "exact" for item in restaurants
                )
                warnings = []
                if not evidence:
                    warnings.append("No usable caption, speech, or frame text was found.")
                if not restaurants:
                    warnings.append("The evidence did not identify a restaurant.")
                    unresolved_count = 1
                result = AnalysisResult(
                    source=ReelSource(
                        url=job.reel_url,
                        shortcode=reel.shortcode,
                        creator_handle=reel.creator_handle,
                        thumbnail_url=reel.thumbnail_url,
                    ),
                    restaurants=restaurants,
                    evidence=evidence,
                    exact_place_count=exact_count,
                    unresolved_count=unresolved_count,
                    warnings=warnings,
                )
                await self.store.save_result(job, result)
        except Exception as exc:
            await self.store.update_job(
                job.id,
                status="failed",
                stage="Analysis failed",
                error=str(exc)[:1000],
            )


async def worker_loop(settings: Settings, store: Store, stop: asyncio.Event) -> None:
    analyzer = Analyzer(settings, store)
    while not stop.is_set():
        message = await store.dequeue()
        if message is None:
            try:
                await asyncio.wait_for(stop.wait(), timeout=settings.poll_interval_seconds)
            except TimeoutError:
                pass
            continue
        job = await store.get_job(message.job_id)
        if job and job.status in {"queued", "processing"}:
            await analyzer.analyze(job)
        await store.acknowledge(message.message_id)
