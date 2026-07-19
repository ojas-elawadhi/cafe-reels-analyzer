from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    allow_mock_analysis: bool = True
    allowed_origins: str = "*"

    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_service_role_key: str = ""

    groq_api_key: str = ""
    groq_transcription_model: str = "whisper-large-v3-turbo"
    groq_extraction_model: str = "openai/gpt-oss-20b"

    google_places_api_key: str = ""
    google_vision_api_key: str = ""
    google_region_code: str = "IN"

    max_reel_duration_seconds: int = 180
    max_reel_bytes: int = 100 * 1024 * 1024
    frame_interval_seconds: float = 5.0
    intro_ocr_seconds: int = Field(default=10, ge=0, le=30)
    max_ocr_frames: int = 36
    place_resolution_concurrency: int = Field(default=5, ge=1, le=20)
    queue_visibility_seconds: int = 600
    poll_interval_seconds: float = 2.0
    analysis_concurrency: int = Field(default=1, ge=1, le=4)
    max_daily_jobs_per_user: int = Field(default=20, ge=1, le=500)

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def live_providers_configured(self) -> bool:
        return bool(self.groq_api_key and self.google_places_api_key and self.google_vision_api_key)

    @property
    def origin_list(self) -> list[str]:
        if self.allowed_origins.strip() == "*":
            return ["*"]
        return [item.strip() for item in self.allowed_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
