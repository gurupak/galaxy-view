"""Settings, read from backend/.env first, then the Next.js app's ../.env.local (shared DATABASE_URL)."""

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Later files win: backend/.env or backend/.env.local override the app's shared .env.local.
        env_file=(REPO_DIR / ".env.local", BACKEND_DIR / ".env", BACKEND_DIR / ".env.local"),
        extra="ignore",
    )

    database_url: str = ""
    # Direct (non-pooler) URL for the LISTEN connection behind live progress events. Optional.
    database_url_unpooled: str = ""
    better_auth_url: str = "http://localhost:3000"

    # Model layer. The agent code never names a provider: see llm.get_model().
    llm_provider: str = "deepseek"
    llm_base_url: str = "https://api.deepseek.com"
    llm_api_key: str = Field(default="", validation_alias=AliasChoices("LLM_API_KEY", "DEEPSEEK_API_KEY"))
    llm_model_chat: str = "deepseek-flash"
    llm_model_guard: str = "deepseek-flash"
    llm_model_reasoning: str = "deepseek-v4-pro"

    # Nova limits
    nova_daily_questions: int = 30
    nova_per_minute: int = 6
    nova_max_input_chars: int = 1000
    nova_max_answer_tokens: int = 900
    nova_daily_token_budget: int = 60_000
    nova_history_turns: int = 6

    cors_origins: str = "http://localhost:3000"

    @property
    def sqlalchemy_url(self) -> str:
        url = self.database_url
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
