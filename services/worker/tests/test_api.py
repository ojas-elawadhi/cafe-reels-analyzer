import time

from fastapi.testclient import TestClient

from app.main import app
from app.schemas import PlaceCandidate


def test_demo_job_runs_without_persisting_a_fake_place():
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
        assert duplicate.status_code == 409
        deadline = time.monotonic() + 5
        while job["status"] not in {"needs_review", "completed", "failed"}:
            assert time.monotonic() < deadline
            time.sleep(0.1)
            job = client.get(f"/v1/jobs/{job['id']}").json()

        assert job["status"] == "needs_review"
        assert job["result"]["exact_place_count"] == 0
        assert client.get("/v1/places").json() == []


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
