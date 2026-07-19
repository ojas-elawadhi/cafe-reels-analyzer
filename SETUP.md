# Setup and owner checklist

The code is complete enough to run in demo mode now. A real Reel cannot be analyzed until the following accounts and keys are connected.

## What is needed from you

1. **Supabase project**
   - Project URL
   - Publishable/anon key for the app
   - Service-role key for Railway; never put this in the app
   - Enable anonymous sign-ins under Authentication
   - Run `supabase/migrations/202607160001_initial.sql` in the SQL editor

2. **Groq**
   - One API key
   - The default models are `whisper-large-v3-turbo` for speech and `openai/gpt-oss-20b` for JSON extraction

3. **Google Cloud project with billing enabled**
   - Enable Places API (New), Cloud Vision API, Maps SDK for Android, and Maps SDK for iOS when building for iPhone
   - Create a backend API key restricted to Places API and Cloud Vision API
   - Create a separate Android key restricted to package `com.ojase.cafereelsanalyzer` and the signing SHA-1
   - Create a separate iOS key restricted to bundle identifier `com.ojase.cafereelsanalyzer`
   - The backend key can be entered for both `GOOGLE_PLACES_API_KEY` and `GOOGLE_VISION_API_KEY`

4. **Railway**
   - Use the existing Hobby account
   - Create a separate service with root directory `services/worker`
   - Add the worker environment variables listed below

5. **Expo/EAS account**
   - Required for the Android development APK and later Play Store builds
   - Share-target support is native, so Expo Go is not sufficient

6. **Testing material**
   - A few public Instagram food Reel URLs with known restaurant branches
   - At least one deliberately ambiguous chain Reel to verify candidate selection
   - One long numbered-list Reel to verify that every listed restaurant is returned

No Redis server, Docker setup, restaurant form, user-entered area, or AI-generated Maps link is required.

## 1. Mobile app

Copy `apps/mobile/.env.example` to `apps/mobile/.env`:

```text
EXPO_PUBLIC_API_URL=https://your-worker.up.railway.app
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY=AIza_xxx
EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY=AIza_xxx
```

Then install and run:

```powershell
cd "C:\Users\ojase\Development\Cafe Reels Analyzer\apps\mobile"
npm install
npm run typecheck
npx expo start
```

Without those values the app uses clearly labeled sample data. For a physical Android device on a local worker, use the computer's LAN IP instead of `localhost`.

Build the development APK after setting the Android Maps key:

```powershell
npx eas login
npx eas build --profile development --platform android
```

Install that APK, open a public Reel in Instagram, tap Share, and select Cafe Reels Analyzer.

For Google Maps on iPhone, set the iOS Maps key and rebuild the iOS app. Without that
key, the app intentionally falls back to Apple Maps so saved pins remain usable.

## 2. Worker service

Copy `services/worker/.env.example` to `services/worker/.env`. For local development:

```powershell
cd "C:\Users\ojase\Development\Cafe Reels Analyzer\services\worker"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8080
```

Live video processing requires FFmpeg on `PATH`. The test suite and mock API do not.

Before deploying, use these important values:

```text
APP_ENV=production
ALLOW_MOCK_ANALYSIS=false
SUPABASE_URL=...
SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
GROQ_API_KEY=...
# Optional: comma-separated keys from the same organization for per-key attribution.
# When set, this replaces GROQ_API_KEY; all keys still share the organization quota.
GROQ_API_KEYS=
GOOGLE_PLACES_API_KEY=...
GOOGLE_VISION_API_KEY=...
GOOGLE_REGION_CODE=IN
FRAME_INTERVAL_SECONDS=5
INTRO_OCR_SECONDS=10
MAX_OCR_FRAMES=36
PLACE_RESOLUTION_CONCURRENCY=5
ANALYSIS_CONCURRENCY=1
MAX_DAILY_JOBS_PER_USER=20
```

## 3. Supabase

Run [the initial migration](./supabase/migrations/202607160001_initial.sql). It creates:

- `analysis_jobs` with progress and structured JSON results
- `user_places` with exact Place IDs and coordinates
- RLS policies so authenticated users can only read their own records
- a durable `reel_analysis` PGMQ queue
- service-role-only queue wrapper functions

The mobile app calls the Railway API; the service-role key stays on Railway.

## 4. Railway without Docker

Create one new service under the existing plan and use `services/worker` as its root directory. `railway.toml` already contains the health check and start command.

Add this Railway variable so Railpack installs FFmpeg:

```text
RAILPACK_DEPLOY_APT_PACKAGES=ffmpeg
```

Use one replica and `ANALYSIS_CONCURRENCY=1` for the first beta. `PLACE_RESOLUTION_CONCURRENCY=5` processes long restaurant lists without dropping entries or opening every Google request at once. Redis is unnecessary because queued jobs are stored in Supabase Postgres.

## Known operational limit

Instagram does not provide a stable public server API for downloading arbitrary Reel media. The worker handles public Reels, but private, age-gated, deleted, or rate-limited Reels can fail. That failure is shown honestly and does not create a place.
