import time

from fastapi.testclient import TestClient

from app.main import app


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
