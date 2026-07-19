# API contract

## Endpoints

All `/v1` endpoints accept the user's Supabase access token as `Authorization: Bearer <token>`.

- `POST /v1/jobs` with `{ "reel_url": "https://www.instagram.com/reel/.../" }`
- `GET /v1/jobs/{job_id}`
- `POST /v1/jobs/{job_id}/restaurants/{restaurant_index}/place-search`
- `POST /v1/jobs/{job_id}/confirm`
- `GET /v1/places`
- `GET /v1/provider-usage`
- `GET /health`

Job states are `queued`, `processing`, `needs_review`, `completed`, and `failed`. The app polls while a job is active.
Users may submit additional Reels while another job is queued or processing. Every accepted job is
added to the durable `reel_analysis` queue and is processed according to worker concurrency.

`GET /v1/provider-usage` reports process-lifetime request, token, and audio-duration counters for
each configured Groq key label (`groq-1`, `groq-2`, and so on). Keys are assigned round-robin per
analysis job, and a job uses the same key for transcription and extraction. Labels never expose
the key value. These counters reset when the worker restarts and do not represent additional
quota: Groq keys in one organization share the same organization-level rate limits.

There is no application-level cap on the number of restaurants extracted from a Reel. Numbered
lists and explicitly named branches are returned as separate restaurant entries. Google Place
resolution uses bounded concurrency so long lists are processed completely without overwhelming
the worker.

## Ambiguous-place review

Search or rerank an extracted restaurant with:

```json
{
  "query": "Chili's Connaught Place Delhi",
  "latitude": 28.6315,
  "longitude": 77.2167
}
```

Coordinates are optional and are used only as a Google Places location bias. Use restaurant index
`-1` when the extractor found no restaurant and the user is performing a manual search.

Confirm one or more canonical Google Place IDs with:

```json
{
  "selections": [
    {
      "restaurant_index": 0,
      "place_id": "ChIJ...",
      "search_query": "Chili's Connaught Place Delhi"
    }
  ]
}
```

Set `restaurant_index` to `null` for a manually added place. The worker retrieves Place Details
from Google, updates the analysis result, records the search and selection in `result.corrections`
for future ranking improvements, and upserts the confirmed place into `user_places`.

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

Analysis results are staged for review, including automatic exact matches. Nothing is written to
`user_places` until the client submits the retained Place IDs to `/confirm`. This lets the user
remove an extracted location or replace an automatic match before saving. AI output cannot set a
Place ID, coordinates, or Maps URI; every submitted location is looked up again by Place ID on the
worker, and only those explicitly confirmed Place IDs are saved.
