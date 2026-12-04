"""Nova HTTP API. The chat endpoint streams Server-Sent Events:

  meta     {conversation_id}
  delta    {text}                 answer text as it is written
  command  {command}              a scene command for the 3D view (fly_to, set_time, reset_view)
  retract  {}                     the reviewer rejected the text so far: clear it (a corrected answer follows)
  replace  {text}                 the whole answer, replacing anything streamed (redirects, cache hits, fallbacks)
  done     {questions_left}
  error    {message}
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import uuid
from dataclasses import dataclass
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Literal

from agents import InputGuardrailTripwireTriggered, OutputGuardrailTripwireTriggered, Runner
from agents.stream_events import RawResponsesStreamEvent, RunItemStreamEvent
from fastapi import APIRouter, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from openai import APIError
from openai.types.responses import ResponseTextDeltaEvent
from pydantic import BaseModel, Field
from sqlmodel import col, select

from ..auth import UserId
from ..config import get_settings
from ..db import NovaAnswerCache, NovaConversation, NovaFlag, NovaMessage, NovaUsage, now, session
from ..llm import ModelNotConfigured
from .agent import MAX_TURNS, build_nova
from .guardrails import REDIRECTS, NovaContext, looks_like_injection, redact_personal

log = logging.getLogger("nova.api")
router = APIRouter(prefix="/nova", tags=["nova"])

Level = Literal["stargazer", "explorer", "navigator", "astrophysicist"]

FALLBACK = (
    "I'm not confident I can answer that one accurately, and I'd rather not guess. "
    "Try asking it another way, or ask me about a specific planet, moon or star and I'll show you what we know."
)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    conversation_id: uuid.UUID | None = None
    level: Level = "stargazer"
    deep: bool = False  # "explain the physics": slower reasoning model


# ---------- limits ----------

_recent: dict[str, deque[float]] = defaultdict(deque)


def _check_rate(user_id: str) -> None:
    """Per-user sliding window. In memory: fine for one process; move to Redis when scaling out."""
    window = _recent[user_id]
    t = time.monotonic()
    while window and t - window[0] > 60:
        window.popleft()
    if len(window) >= get_settings().nova_per_minute:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Whoa, that's fast! Give Nova a few seconds, then ask again.")
    window.append(t)


def _today() -> date:
    return datetime.now(UTC).date()


def _usage(user_id: str) -> NovaUsage:
    with session() as db:
        return db.get(NovaUsage, (user_id, _today())) or NovaUsage(user_id=user_id, day=_today())


def _questions_left(u: NovaUsage) -> int:
    return max(0, get_settings().nova_daily_questions - u.questions)


def _flag(user_id: str, kind: str, text: str) -> None:
    with session() as db:
        db.add(NovaFlag(user_id=user_id, kind=kind, excerpt=text[:300]))
        db.commit()


# ---------- conversations ----------


def _open_conversation(user_id: str, conversation_id: uuid.UUID | None, level: str, first_message: str) -> tuple[uuid.UUID, list[NovaMessage]]:
    """Checks today's quota, then loads or creates the conversation, in one database session."""
    s = get_settings()
    turns = s.nova_history_turns
    with session() as db:
        u = db.get(NovaUsage, (user_id, _today()))
        if u and (u.questions >= s.nova_daily_questions or u.tokens >= s.nova_daily_token_budget):
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "You've used today's questions. Nova will be back tomorrow!")
        if conversation_id:
            conv = db.get(NovaConversation, conversation_id)
            if conv is None or conv.user_id != user_id:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
            history = db.exec(
                select(NovaMessage)
                .where(NovaMessage.conversation_id == conv.id, col(NovaMessage.blocked).is_(False))
                .order_by(col(NovaMessage.created_at).desc())
                .limit(turns * 2)
            ).all()
            return conv.id, list(reversed(history))
        conv = NovaConversation(user_id=user_id, level=level, title=first_message[:80])
        db.add(conv)
        db.commit()
        return conv.id, []


def _finish_turn(user_id: str, conversation_id: uuid.UUID, question: str, answer: str, blocked: bool, tokens: int) -> int:
    """Saves the exchange and counts it against today's quota, in one transaction. Returns questions left."""
    with session() as db:
        db.add(NovaMessage(conversation_id=conversation_id, role="user", content=question))
        db.add(NovaMessage(conversation_id=conversation_id, role="assistant", content=answer, blocked=blocked))
        conv = db.get(NovaConversation, conversation_id)
        if conv:
            conv.updated_at = now()
            db.add(conv)
        u = db.get(NovaUsage, (user_id, _today())) or NovaUsage(user_id=user_id, day=_today())
        u.questions += 1
        u.tokens += tokens
        db.add(u)
        db.commit()
        return _questions_left(u)


def _count_for_badges(user_id: str) -> None:
    """Curious Mind badge (ask Nova 50 questions). Runs after the answer, off the request path."""
    from ..learn import engine

    try:
        with session() as db:
            engine.on_nova_question(db, user_id)
            db.commit()
    except Exception:  # noqa: BLE001 - a badge check must never break Nova
        log.exception("badge check after a Nova question failed")


# ---------- answer cache ----------


def _cache_key(level: str, question: str) -> str:
    norm = re.sub(r"[^a-z0-9 ]", "", question.lower())
    return f"{level}:{' '.join(norm.split())}"[:300]


def _cache_get(key: str) -> NovaAnswerCache | None:
    with session() as db:
        hit = db.get(NovaAnswerCache, key)
        if hit:
            hit.hits += 1
            db.add(hit)
            db.commit()
            db.refresh(hit)
        return hit


def _cache_put(key: str, answer: str, commands: list[dict]) -> None:
    with session() as db:
        if db.get(NovaAnswerCache, key) is None:
            db.add(NovaAnswerCache(key=key, answer=answer, commands=json.dumps(commands)))
            db.commit()


# ---------- streaming ----------


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@dataclass
class _Turn:
    answer: str = ""
    blocked: bool = False
    tokens: int = 0


async def _stream_answer(user_id: str, req: ChatRequest, question: str, conversation_id: uuid.UUID, history: list[NovaMessage]) -> AsyncIterator[str]:
    yield _sse("meta", {"conversation_id": str(conversation_id)})
    turn = _Turn()
    try:
        async for chunk in _answer_events(turn, user_id, req, question, history):
            yield chunk
    finally:
        # No yield in here: this also runs when the browser disconnects mid-answer.
        left = None
        if turn.answer:
            left = await run_in_threadpool(_finish_turn, user_id, conversation_id, question, turn.answer, turn.blocked, turn.tokens)
            asyncio.get_running_loop().run_in_executor(None, _count_for_badges, user_id)
    if left is not None:
        yield _sse("done", {"questions_left": left})


async def _answer_events(turn: _Turn, user_id: str, req: ChatRequest, question: str, history: list[NovaMessage]) -> AsyncIterator[str]:
    try:
        if looks_like_injection(question):
            turn.answer, turn.blocked = REDIRECTS["injection"], True
            await run_in_threadpool(_flag, user_id, "injection", question)
            yield _sse("replace", {"text": turn.answer})
            return

        key = _cache_key(req.level, question)
        if not history and not req.deep:
            hit = await run_in_threadpool(_cache_get, key)
            if hit:
                for c in json.loads(hit.commands):
                    yield _sse("command", {"command": c})
                turn.answer = hit.answer
                yield _sse("replace", {"text": turn.answer})
                return

        safe_question = redact_personal(question)
        items = [{"role": m.role, "content": m.content} for m in history]
        items.append({"role": "user", "content": safe_question})
        previous = next((m.content for m in reversed(history) if m.role == "assistant"), "")

        retry_note = ""
        for attempt in range(2):
            ctx = NovaContext(level=req.level, question=safe_question, previous_answer=previous)
            agent = build_nova(req.level, deep=req.deep, retry_note=retry_note)
            result = Runner.run_streamed(agent, items, context=ctx, max_turns=MAX_TURNS)
            text = ""
            new_round = False
            try:
                async for ev in result.stream_events():
                    if isinstance(ev, RawResponsesStreamEvent) and isinstance(ev.data, ResponseTextDeltaEvent):
                        delta = ev.data.delta
                        if new_round and text and not text.endswith("\n"):
                            delta = "\n\n" + delta.lstrip()  # text after a tool round starts a new paragraph
                        new_round = False
                        text += delta
                        yield _sse("delta", {"text": delta})
                    elif isinstance(ev, RunItemStreamEvent) and ev.name == "tool_output":
                        new_round = True
                        for c in ctx.commands[ctx.sent_commands:]:
                            yield _sse("command", {"command": c})
                        ctx.sent_commands = len(ctx.commands)
                turn.tokens += result.context_wrapper.usage.total_tokens
                # What the learner saw: text from every model turn, not just the last one.
                turn.answer = text or str(result.final_output or "")
                if not history and not req.deep and not retry_note:
                    await run_in_threadpool(_cache_put, key, turn.answer, ctx.commands)
                return
            except InputGuardrailTripwireTriggered as e:
                category = (e.guardrail_result.output.output_info or {}).get("category", "off_topic")
                turn.answer = REDIRECTS.get(category, REDIRECTS["off_topic"])
                turn.blocked = category != "off_topic"
                await run_in_threadpool(_flag, user_id, category, question)
                yield _sse("replace", {"text": turn.answer})
                return
            except OutputGuardrailTripwireTriggered as e:
                turn.tokens += result.context_wrapper.usage.total_tokens
                problem = (e.guardrail_result.output.output_info or {}).get("problem", "inaccurate")
                log.info("answer rejected (attempt %d): %s", attempt + 1, problem)
                await run_in_threadpool(_flag, user_id, "output_rejected", f"{problem} | {text[:240]}")
                yield _sse("retract", {})
                retry_note = problem
        turn.answer, turn.blocked = FALLBACK, True
        yield _sse("replace", {"text": turn.answer})
    except ModelNotConfigured as e:
        log.error("%s", e)
        yield _sse("error", {"message": "Nova isn't switched on yet: the server has no model key."})
    except APIError as e:
        log.error("model provider error: %s", e)
        yield _sse("error", {"message": "Nova couldn't reach its model just now. Please try again in a moment."})


@router.post("/chat")
async def chat(req: ChatRequest, user_id: UserId) -> StreamingResponse:
    s = get_settings()
    question = req.message.strip()
    if not question:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Ask Nova a question first.")
    if len(question) > s.nova_max_input_chars:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"That's a long one! Keep questions under {s.nova_max_input_chars} characters.")
    _check_rate(user_id)
    conversation_id, history = await run_in_threadpool(_open_conversation, user_id, req.conversation_id, req.level, question)
    return StreamingResponse(
        _stream_answer(user_id, req, question, conversation_id, history),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/usage")
async def usage(user_id: UserId) -> dict:
    u = await run_in_threadpool(_usage, user_id)
    return {"questions_left": _questions_left(u), "daily_questions": get_settings().nova_daily_questions}


@router.get("/conversations")
async def conversations(user_id: UserId) -> list[dict]:
    def q():
        with session() as db:
            rows = db.exec(
                select(NovaConversation).where(NovaConversation.user_id == user_id).order_by(col(NovaConversation.updated_at).desc()).limit(20)
            ).all()
            return [{"id": str(c.id), "title": c.title, "level": c.level, "updated_at": c.updated_at.isoformat()} for c in rows]

    return await run_in_threadpool(q)


@router.get("/conversations/{conversation_id}")
async def conversation(conversation_id: uuid.UUID, user_id: UserId) -> dict:
    def q():
        with session() as db:
            conv = db.get(NovaConversation, conversation_id)
            if conv is None or conv.user_id != user_id:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
            msgs = db.exec(select(NovaMessage).where(NovaMessage.conversation_id == conv.id).order_by(col(NovaMessage.created_at))).all()
            return {
                "id": str(conv.id),
                "title": conv.title,
                "level": conv.level,
                "messages": [{"role": m.role, "content": m.content} for m in msgs],
            }

    return await run_in_threadpool(q)
