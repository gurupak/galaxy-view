"""Galaxy View backend: Nova (the AI teacher), courses, progress and badges.

Run:  uv run uvicorn galaxy_backend.main:app --reload --port 8000
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import init_db
from .learn import models as _learn_models  # noqa: F401 - registers the learn_* tables
from .learn.api import router as learn_router
from .learn.catalog import curriculum
from .learn.events import start_listener, stop_listener
from .nova.api import router as nova_router

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    curriculum()  # fail fast on a content error
    init_db()  # creates the nova_* and learn_* tables if missing; never touches Better Auth's tables
    start_listener()
    yield
    stop_listener()


app = FastAPI(title="Galaxy View API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(nova_router)
app.include_router(learn_router)


@app.get("/health")
def health() -> dict:
    s = get_settings()
    return {"ok": True, "model_configured": bool(s.llm_api_key), "provider": s.llm_provider}
