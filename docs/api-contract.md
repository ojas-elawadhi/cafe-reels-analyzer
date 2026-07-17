# API contract

## Endpoints

All `/v1` endpoints accept the user's Supabase access token as `Authorization: Bearer <token>`.

- `POST /v1/jobs` with `{ "reel_url": "https://www.instagram.com/reel/.../" }`
- `GET /v1/jobs/{job_id}`
- `GET /v1/places`
- `GET /health`

Job states are `queued`, `processing`, `needs_review`, `completed`, and `failed`. The app polls while a job is active.

## Analysis result

The result stored in `analysis_jobs.result` follows this shape:

```json
{
  "schema_version": "1.0",
  "source": {
    "platform": "instagram",
    "url": "https://www.instagram.com/reel/SHORTCODE/",
    "shortcode": "SHORTCODE",
    "creator_handle": "@creator",
    "thumbnail_url": "https://..."
  },
  "restaurants": [
    {
      "extraction": {
        "name": "Restaurant name from reel evidence",
        "city": "Mumbai",
        "area": "Bandra West",
        "address_hint": "Landmark stated in the reel",
        "instagram_handle": "@restaurant",
        "dishes": [
          {
            "name": "Dish name",
            "price": null,
            "currency": null,
            "evidence_refs": ["audio:2"]
          }
        ],
        "cuisines": ["Cafe"],
        "occasion_tags": ["date night"],
        "evidence_refs": ["caption:0", "ocr:10.0"]
      },
      "place_resolution": {
        "status": "exact",
        "confidence": 0.94,
        "exact_place": {
          "place_id": "GOOGLE_PLACE_ID",
          "name": "Google canonical place name",
          "formatted_address": "Google canonical address",
          "latitude": 19.0,
          "longitude": 72.0,
          "google_maps_uri": "GOOGLE_SUPPLIED_EXACT_MAPS_URI",
          "primary_type": "restaurant",
          "business_status": "OPERATIONAL",
          "score": 164
        },
        "candidates": [],
        "reason": "One Google Place ID clearly matched the name and location evidence."
      }
    }
  ],
  "evidence": [
    { "id": "caption:0", "kind": "caption", "text": "...", "timestamp_seconds": null },
    { "id": "audio:2", "kind": "audio", "text": "...", "timestamp_seconds": 8.2 },
    { "id": "ocr:10.0", "kind": "ocr", "text": "...", "timestamp_seconds": 10.0 }
  ],
  "exact_place_count": 1,
  "unresolved_count": 0,
  "warnings": []
}
```

Only `place_resolution.exact_place` is written to `user_places`. AI output cannot set its Place ID, coordinates, or Maps URI.
