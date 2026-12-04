"""SQLModel tables on the Neon Postgres the Next.js app uses. Nova's tables are prefixed nova_ so they
never collide with Better Auth's (user, session, account, verification, jwks, guest_claim)."""

import uuid
from datetime import UTC, date, datetime
from functools import lru_cache

from sqlalchemy import Engine
from sqlmodel import Field, Session, SQLModel, create_engine

from .config import get_settings


def now() -> datetime:
    return datetime.now(UTC)


class NovaConversation(SQLModel, table=True):
    __tablename__ = "nova_conversation"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(index=True)
    title: str = ""
    level: str = "beginner"
    created_at: datetime = Field(default_factory=now)
    updated_at: datetime = Field(default_factory=now)


class NovaMessage(SQLModel, table=True):
    __tablename__ = "nova_message"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    conversation_id: uuid.UUID = Field(foreign_key="nova_conversation.id", index=True, ondelete="CASCADE")
    role: str  # user | assistant
    content: str
    # Assistant answers the guardrails replaced; kept for review, never replayed to the model.
    blocked: bool = False
    created_at: datetime = Field(default_factory=now)


class NovaUsage(SQLModel, table=True):
    __tablename__ = "nova_usage"
    user_id: str = Field(primary_key=True)
    day: date = Field(primary_key=True)
    questions: int = 0
    tokens: int = 0


class NovaFlag(SQLModel, table=True):
    """Guardrail trips, for review. Holds a short excerpt only."""

    __tablename__ = "nova_flag"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(index=True)
    kind: str
    excerpt: str
    created_at: datetime = Field(default_factory=now)


class NovaAnswerCache(SQLModel, table=True):
    """Answers to common opening questions, per level. Repeat questions cost nothing."""

    __tablename__ = "nova_answer_cache"
    key: str = Field(primary_key=True)  # level + normalised question
    answer: str
    commands: str = "[]"  # JSON list of scene commands
    hits: int = 0
    created_at: datetime = Field(default_factory=now)


@lru_cache
def engine() -> Engine:
    url = get_settings().sqlalchemy_url
    if url.startswith("sqlite"):
        return create_engine(url)
    # No pre-ping: it costs a round trip per checkout. Recycle before Neon's pooler drops idle connections.
    return create_engine(url, pool_pre_ping=False, pool_recycle=240, pool_size=5, max_overflow=5)


def init_db() -> None:
    SQLModel.metadata.create_all(engine())


def session() -> Session:
    return Session(engine())
