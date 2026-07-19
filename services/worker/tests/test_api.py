import time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import (
    AnalysisResult,
    ExtractedRestaurant,
    PlaceCandidate,
    PlaceResolution,
    ReelSource,
    RestaurantResult,
)
from app.settings import Settings
from app.store import Store


@pytest.fixture(autouse=True)
def use_demo_settings(monkeypatch) -> Settings:
    """Keep API tests independent from credentials in the developer's .env file."""
    settings = Settings(
        supabase_url="",
        supabase_service_role_key="",
        groq_api_key="",
        google_places_api_key="",
        google_vision_api_key="",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: settings)
    monkeypatch.setattr("app.main.settings", settings)
    return settings


@pytest.mark.asyncio
async def test_exact_analysis_result_is_staged_until_confirmation():
    store = Store(Settings(supabase_url="", supabase_service_role_key=""))
    job = await store.create_job("test-user", "https://www.instagram.com/reel/STAGED/")
    place = PlaceCandidate(
        place_id="staged-google-place",
        name="Wendy's Kamala Nagar",
        formatted_address="Kamala Nagar, Delhi",
        latitude=28.6809,
        longitude=77.2046,
        google_maps_uri="https://maps.example.test/staged-google-place",
        primary_type="restaurant",
        business_status="OPERATIONAL",
    )
    result = AnalysisResult(
        source=ReelSource(url=job.reel_url),
        restaurants=[
            RestaurantResult(
                extraction=ExtractedRestaurant(
                    name="Wendy's", city="Delhi", area="Kamala Nagar"
                ),
                place_resolution=PlaceResolution(
                    status="exact",
                    confidence=0.95,
                    exact_place=place,
                    candidates=[place],
                    reason="One exact Google Place matched.",
                ),
            )
        ],
        evidence=[],
        exact_place_count=1,
        unresolved_count=0,
    )

    await store.save_result(job, result)

    assert await store.list_places("test-user") == []

    await store.save_result(job, result, persist_place_ids={place.place_id})

    saved = await store.list_places("test-user")
    assert [item.google_place_id for item in saved] == [place.place_id]


def test_demo_jobs_are_queued_without_persisting_fake_places():
    with TestClient(app) as client:
        created = client.post(
            "/v1/jobs",
            json={"reel_url": "https://www.instagram.com/reel/ABC123/?igsh=tracking"},
        )
        assert created.status_code == 202
        job = created.json()
        duplicate = client.post(
            "/v1/jobs",
            json={"reel_url": "https://www.instagram.com/reel/SECOND/"},
        )
        assert duplicate.status_code == 202
        queued = duplicate.json()
        assert queued["status"] == "queued"
        jobs = [job, queued]
        deadline = time.monotonic() + 5
        while any(
            item["status"] not in {"needs_review", "completed", "failed"}
            for item in jobs
        ):
            assert time.monotonic() < deadline
            time.sleep(0.1)
            jobs = [client.get(f"/v1/jobs/{item['id']}").json() for item in jobs]

        assert [item["status"] for item in jobs] == ["needs_review", "needs_review"]
        assert all(item["result"]["exact_place_count"] == 0 for item in jobs)
        assert client.get("/v1/places").json() == []


def test_provider_usage_does_not_expose_api_keys(use_demo_settings):
    use_demo_settings.groq_api_keys = "secret-first-key,secret-second-key"
    with TestClient(app) as client:
        response = client.get("/v1/provider-usage")

    assert response.status_code == 200
    payload = response.json()
    assert payload["scope"] == "current_worker_process"
    assert payload["groq_quota_scope"] == "organization"
    assert payload["configured_keys"] == 2
    assert [item["label"] for item in payload["keys"]] == ["groq-1", "groq-2"]
    assert "secret-first-key" not in str(payload)
    assert "secret-second-key" not in str(payload)


def test_ambiguous_place_can_be_searched_confirmed_and_saved(monkeypatch):
    place = PlaceCandidate(
        place_id="confirmed-google-place",
        name="Subko Mary Lodge",
        formatted_address="Mary Lodge, Bandra West, Mumbai",
        latitude=19.0608,
        longitude=72.8347,
        google_maps_uri="https://maps.example.test/confirmed-google-place",
        primary_type="cafe",
        business_status="OPERATIONAL",
    )
    monkeypatch.setattr("app.main.search_places", lambda *args, **kwargs: [place])
    monkeypatch.setattr("app.main.get_place", lambda *args, **kwargs: place)

    with TestClient(app) as client:
        created = client.post(
            "/v1/jobs",
            json={"reel_url": "https://www.instagram.com/reel/CONFIRM123/"},
        ).json()
        deadline = time.monotonic() + 5
        job = created
        while job["status"] not in {"needs_review", "completed", "failed"}:
            assert time.monotonic() < deadline
            time.sleep(0.1)
            job = client.get(f"/v1/jobs/{job['id']}").json()

        searched = client.post(
            f"/v1/jobs/{job['id']}/restaurants/0/place-search",
            json={"query": "Subko Mary Lodge Bandra"},
        )
        assert searched.status_code == 200
        assert searched.json()[0]["place_id"] == place.place_id

        confirmed = client.post(
            f"/v1/jobs/{job['id']}/confirm",
            json={
                "selections": [
                    {"restaurant_index": 0, "place_id": place.place_id}
                ]
            },
        )
        assert confirmed.status_code == 200
        assert confirmed.json()["status"] == "completed"
        assert confirmed.json()["result"]["exact_place_count"] == 1
        assert confirmed.json()["result"]["corrections"][0]["selected_place_id"] == place.place_id
        saved = client.get("/v1/places").json()
        assert [item["google_place_id"] for item in saved] == [place.place_id]
