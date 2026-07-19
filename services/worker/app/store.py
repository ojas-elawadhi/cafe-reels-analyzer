from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import httpx

from app.schemas import AnalysisResult, JobRecord, QueueMessage, SavedPlace
from app.settings import Settings


class StoreError(RuntimeError):
    pass


class Store:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._jobs: dict[UUID, JobRecord] = {}
        self._places: dict[str, SavedPlace] = {}
        self._queue: asyncio.Queue[QueueMessage] = asyncio.Queue()
        self._message_id = 0

    @property
    def is_live(self) -> bool:
        return self.settings.supabase_configured

    def _headers(self, *, bearer: str | None = None, prefer: str | None = None) -> dict[str, str]:
        key = self.settings.supabase_service_role_key
        headers = {
            "apikey": key,
            "Authorization": f"Bearer {bearer or key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def authenticate(self, authorization: str | None) -> str:
        if not self.is_live:
            return "demo-user"
        if not authorization or not authorization.lower().startswith("bearer "):
            raise StoreError("Sign in is required.")
        token = authorization.split(" ", 1)[1].strip()
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(
                f"{self.settings.supabase_url}/auth/v1/user",
                headers=self._headers(bearer=token),
            )
        if response.status_code != 200:
            raise StoreError("The session is invalid or expired.")
        return response.json()["id"]

    async def create_job(self, user_id: str, reel_url: str) -> JobRecord:
        now = datetime.now(UTC)
        job = JobRecord(
            id=uuid4(),
            user_id=user_id,
            reel_url=reel_url,
            status="queued",
            stage="Waiting for analysis",
            progress=0,
            created_at=now,
            updated_at=now,
        )
        if not self.is_live:
            self._jobs[job.id] = job
            return job

        payload = job.model_dump(mode="json", exclude={"result", "error"})
        rows = await self._rest(
            "POST",
            "/rest/v1/analysis_jobs",
            json=payload,
            prefer="return=representation",
        )
        return JobRecord.model_validate(rows[0])

    async def enqueue(self, job_id: UUID) -> None:
        if not self.is_live:
            self._message_id += 1
            await self._queue.put(QueueMessage(message_id=self._message_id, job_id=job_id))
            return
        await self._rpc("enqueue_reel_analysis", {"requested_job_id": str(job_id)})

    async def dequeue(self) -> QueueMessage | None:
        if not self.is_live:
            try:
                return self._queue.get_nowait()
            except asyncio.QueueEmpty:
                return None
        rows = await self._rpc(
            "dequeue_reel_analysis",
            {"visibility_seconds": self.settings.queue_visibility_seconds},
        )
        if not rows:
            return None
        return QueueMessage.model_validate(rows[0])

    async def acknowledge(self, message_id: int) -> None:
        if not self.is_live:
            self._queue.task_done()
            return
        await self._rpc("ack_reel_analysis", {"requested_message_id": message_id})

    async def get_job(self, job_id: UUID, user_id: str | None = None) -> JobRecord | None:
        if not self.is_live:
            job = self._jobs.get(job_id)
            return job if job and (user_id is None or job.user_id == user_id) else None
        query = f"id=eq.{job_id}&select=*"
        if user_id:
            query += f"&user_id=eq.{user_id}"
        rows = await self._rest("GET", f"/rest/v1/analysis_jobs?{query}")
        return JobRecord.model_validate(rows[0]) if rows else None

    async def active_job_for_user(self, user_id: str) -> JobRecord | None:
        if not self.is_live:
            return next(
                (
                    job
                    for job in self._jobs.values()
                    if job.user_id == user_id and job.status in {"queued", "processing"}
                ),
                None,
            )
        rows = await self._rest(
            "GET",
            "/rest/v1/analysis_jobs"
            f"?user_id=eq.{user_id}&status=in.(queued,processing)"
            "&select=*&order=created_at.desc&limit=1",
        )
        return JobRecord.model_validate(rows[0]) if rows else None

    async def jobs_today_for_user(self, user_id: str) -> int:
        today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        today_filter = today.isoformat().replace("+00:00", "Z")
        if not self.is_live:
            return sum(
                job.user_id == user_id and job.created_at >= today for job in self._jobs.values()
            )
        rows = await self._rest(
            "GET",
            "/rest/v1/analysis_jobs"
            f"?user_id=eq.{user_id}&created_at=gte.{today_filter}"
            f"&select=id&limit={self.settings.max_daily_jobs_per_user}",
        )
        return len(rows)

    async def update_job(self, job_id: UUID, **changes: Any) -> JobRecord:
        changes["updated_at"] = datetime.now(UTC).isoformat()
        if not self.is_live:
            current = self._jobs[job_id]
            updated = JobRecord.model_validate(current.model_dump() | changes)
            self._jobs[job_id] = updated
            return updated
        rows = await self._rest(
            "PATCH",
            f"/rest/v1/analysis_jobs?id=eq.{job_id}",
            json=changes,
            prefer="return=representation",
        )
        return JobRecord.model_validate(rows[0])

    async def save_result(self, job: JobRecord, result: AnalysisResult) -> None:
        final_status = "completed" if result.unresolved_count == 0 else "needs_review"
        saved_places: list[SavedPlace] = []
        for restaurant in result.restaurants:
            place = restaurant.place_resolution.exact_place
            if restaurant.place_resolution.status != "exact" or place is None:
                continue
            saved_places.append(
                SavedPlace(
                    id=str(uuid4()),
                    google_place_id=place.place_id,
                    name=place.name,
                    formatted_address=place.formatted_address,
                    latitude=place.latitude,
                    longitude=place.longitude,
                    google_maps_uri=place.google_maps_uri,
                    primary_type=place.primary_type,
                    dishes=restaurant.extraction.dishes,
                    cuisines=restaurant.extraction.cuisines,
                    occasion_tags=restaurant.extraction.occasion_tags,
                    reel_url=result.source.url,
                    creator_handle=result.source.creator_handle,
                    saved_at=datetime.now(UTC),
                )
            )
        if not self.is_live:
            for saved in saved_places:
                self._places[f"{job.user_id}:{saved.google_place_id}"] = saved
        elif saved_places:
            payload = [
                saved.model_dump(mode="json") | {"user_id": job.user_id}
                for saved in saved_places
            ]
            await self._rest(
                "POST",
                "/rest/v1/user_places?on_conflict=user_id,google_place_id",
                json=payload,
                prefer="resolution=merge-duplicates,return=minimal",
            )

        await self.update_job(
            job.id,
            status=final_status,
            stage="Ready" if final_status == "completed" else "Needs review",
            progress=100,
            result=result.model_dump(mode="json"),
            error=None,
        )

    async def list_places(self, user_id: str) -> list[SavedPlace]:
        if not self.is_live:
            return [place for key, place in self._places.items() if key.startswith(f"{user_id}:")]
        rows = await self._rest(
            "GET",
            f"/rest/v1/user_places?user_id=eq.{user_id}&select=id,google_place_id,name,formatted_address,latitude,longitude,google_maps_uri,primary_type,dishes,cuisines,occasion_tags,reel_url,creator_handle,saved_at&order=saved_at.desc",
        )
        return [SavedPlace.model_validate(row) for row in rows]

    async def _rpc(self, name: str, payload: dict[str, Any]) -> Any:
        return await self._rest("POST", f"/rest/v1/rpc/{name}", json=payload)

    async def _rest(
        self,
        method: str,
        path: str,
        *,
        json: Any | None = None,
        prefer: str | None = None,
    ) -> Any:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.request(
                method,
                f"{self.settings.supabase_url.rstrip('/')}{path}",
                headers=self._headers(prefer=prefer),
                json=json,
            )
        if response.status_code >= 400:
            raise StoreError(
                f"Supabase request failed ({response.status_code}): {response.text[:500]}"
            )
        if not response.content:
            return None
        return response.json()
