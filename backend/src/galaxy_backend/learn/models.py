"""Learner state, in the shared Neon Postgres. Tables are prefixed learn_ (Nova's are nova_, Better Auth
owns user/session/account/verification/jwks/guest_claim). Lessons and badges are referenced by slug:
the catalogue itself lives in content/ (see catalog.py).

`owner` columns hold a Better Auth user id, or "guest:<gv_anon uuid>" for a guest's preview lesson.
Guest rows are moved onto the account at sign-up (engine.merge_guest)."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Column, UniqueConstraint
from sqlmodel import Field, SQLModel

from ..db import now


class LearnProfile(SQLModel, table=True):
    __tablename__ = "learn_profile"
    user_id: str = Field(primary_key=True)
    title: str = ""  # a chosen badge slug whose name is shown as the learner's title ("" = automatic)
    home_body: str = "earth"
    xp_total: int = 0
    streak_current: int = 0
    streak_longest: int = 0
    last_active_day: date | None = None
    timezone: str = "UTC"
    settings: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, default=dict))
    created_at: datetime = Field(default_factory=now)


class LessonProgress(SQLModel, table=True):
    __tablename__ = "learn_lesson_progress"
    owner: str = Field(primary_key=True)
    lesson: str = Field(primary_key=True)
    status: str = "started"  # started | completed
    step: int = 0  # furthest step reached
    steps: int = 1  # steps in the lesson when last reported
    best_score: float = 0
    completed_at: datetime | None = None
    updated_at: datetime = Field(default_factory=now)


class QuizAttempt(SQLModel, table=True):
    __tablename__ = "learn_quiz_attempt"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner: str = Field(index=True)
    lesson: str
    correct: int
    total: int
    passed: bool
    answers: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False, default=dict))
    created_at: datetime = Field(default_factory=now)


class XpEvent(SQLModel, table=True):
    """Append-only ledger. The unique key makes every award idempotent: a lesson pays out once."""

    __tablename__ = "learn_xp_event"
    __table_args__ = (UniqueConstraint("user_id", "source", "source_id", name="uq_learn_xp_once"),)
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(index=True)
    source: str  # lesson | quiz | perfect | module | level | badge | streak | discovery
    source_id: str
    amount: int
    created_at: datetime = Field(default_factory=now)


class UserBadge(SQLModel, table=True):
    __tablename__ = "learn_user_badge"
    user_id: str = Field(primary_key=True)
    badge: str = Field(primary_key=True)
    earned_at: datetime = Field(default_factory=now)


class Discovery(SQLModel, table=True):
    """Objects a member has visited in the explorer (for Grand Tour and Moon Collector)."""

    __tablename__ = "learn_discovery"
    user_id: str = Field(primary_key=True)
    body: str = Field(primary_key=True)
    kind: str = "planet"  # planet | moon | sun | dwarf
    first_seen_at: datetime = Field(default_factory=now)
