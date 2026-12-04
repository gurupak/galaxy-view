"""Courses, progress, badges and the live progress stream.

Members call with a Better Auth JWT. Guests call through the Next.js proxy with `X-Guest-Id` (their
gv_anon cookie) and may only open and complete the preview lesson; that progress is merged into the
account at sign-up.

  GET   /learn/catalog                     levels > modules > lessons, with the caller's status
  GET   /learn/lessons/{slug}              a lesson: hook, cards, explore task, quiz (no answers)
  POST  /learn/lessons/{slug}/progress     {step, steps, tz}: furthest step reached
  POST  /learn/lessons/{slug}/quiz         {answers, tz}: graded here, awards XP and badges
  GET   /learn/me                          dashboard: profile, XP, streak, levels, next lesson, badges
  PATCH /learn/me                          {title, home_body, timezone, settings}
  GET   /learn/me/stream                   SSE: progress.updated, xp.gained, badge.earned, level.up,
                                           streak.updated, quiz.graded, discovery
  GET   /learn/badges                      every badge, with earned dates
  POST  /learn/discoveries                 {body}: a member visited an object in the explorer
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Annotated, Any

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlmodel import select

from ..auth import UserId, bearer, verify_token
from ..db import session
from . import engine
from .catalog import curriculum
from .events import hub
from .models import Discovery, LearnProfile, UserBadge

router = APIRouter(prefix="/learn", tags=["learn"])


# ---------- who is asking ----------


@dataclass(frozen=True)
class Learner:
    owner: str  # user id, or guest:<uuid>

    @property
    def guest(self) -> bool:
        return engine.is_guest(self.owner)


def current_learner(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    x_guest_id: Annotated[str | None, Header()] = None,
) -> Learner:
    if creds is not None:
        try:
            return Learner(verify_token(creds.credentials))
        except jwt.PyJWTError:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session expired. Sign in again.")
    if x_guest_id:
        try:
            return Learner(f"guest:{uuid.UUID(x_guest_id)}")
        except ValueError:
            pass
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to save your progress.")


LearnerDep = Annotated[Learner, Depends(current_learner)]

_recent: dict[str, deque[float]] = defaultdict(deque)


def _rate(owner: str, per_minute: int = 40) -> None:
    """Progress posts are cheap but shouldn't be scriptable at speed. In memory, per process."""
    import time

    window, t = _recent[owner], time.monotonic()
    while window and t - window[0] > 60:
        window.popleft()
    if len(window) >= per_minute:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Slow down a little and try again.")
    window.append(t)


def _lesson_or_404(slug: str, learner: Learner):
    cur = curriculum()
    found = cur.find(slug)
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such lesson.")
    if not cur.available(slug):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This lesson is coming soon.")
    if learner.guest and slug != cur.preview_lesson:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sign up free to open every lesson.")
    return found


# ---------- catalogue and lessons ----------


@router.get("/catalog")
async def catalog(learner: LearnerDep) -> dict:
    cur = curriculum()

    def q():
        with session() as db:
            earned = {} if learner.guest else {
                b.badge: b.earned_at.isoformat() for b in db.exec(select(UserBadge).where(UserBadge.user_id == learner.owner)).all()
            }
            return engine.owner_progress(db, learner.owner), earned

    progress, earned = await run_in_threadpool(q)
    levels = []
    for lv in cur.levels:
        modules = []
        for m in lv.modules:
            lessons = []
            for l in m.lessons:
                p = progress.get(l.slug)
                lessons.append({
                    "slug": l.slug, "title": l.title, "summary": l.summary, "minutes": l.minutes,
                    "available": cur.available(l.slug),
                    "locked": learner.guest and l.slug != cur.preview_lesson,
                    "progress": engine.progress_payload(p) if p else None,
                })
            badge = m.badge.model_dump(exclude={"rule"}) | {"earned_at": earned.get(m.badge.slug)}
            modules.append({"slug": m.slug, "title": m.title, "scenes": m.scenes, "badge": badge, "lessons": lessons})
        levels.append({"slug": lv.slug, "title": lv.title, "tagline": lv.tagline, "audience": lv.audience, "scale": lv.scale, "modules": modules})
    total = len(cur.lessons())
    return {"levels": levels, "preview_lesson": cur.preview_lesson, "guest": learner.guest, "lessons_total": total, "lessons_written": len(cur.contents)}


@router.get("/lessons/{slug}")
async def lesson(slug: str, learner: LearnerDep) -> dict:
    cur = curriculum()
    level, module, outline = _lesson_or_404(slug, learner)
    c = cur.contents[slug]

    def q():
        with session() as db:
            return db.get(engine.LessonProgress, (learner.owner, slug))

    p = await run_in_threadpool(q)
    flat = [(lv, m, l) for lv, m, l in cur.lessons() if cur.available(l.slug)]
    i = next(k for k, t in enumerate(flat) if t[2].slug == slug)
    nxt = flat[i + 1][2] if i + 1 < len(flat) else None
    return {
        "slug": slug,
        "title": outline.title,
        "summary": outline.summary,
        "minutes": outline.minutes,
        "level": {"slug": level.slug, "title": level.title},
        "module": {"slug": module.slug, "title": module.title, "badge": module.badge.model_dump(exclude={"rule"}),
                   "lessons": [{"slug": l.slug, "title": l.title, "available": cur.available(l.slug)} for l in module.lessons]},
        "hook": c.hook.model_dump(),
        "cards": [x.model_dump() for x in c.cards],
        "explore": c.explore.model_dump(),
        "quiz": [qq.public(seed=learner.owner) for qq in c.quiz],
        "pass_score": cur.pass_score,
        "recap": c.recap,
        "sources": [s.model_dump() for s in c.sources],
        "ask_nova": c.ask_nova,
        "progress": engine.progress_payload(p) if p else None,
        "next": {"slug": nxt.slug, "title": nxt.title} if nxt else None,
        "guest": learner.guest,
    }


class StepIn(BaseModel):
    step: int = Field(ge=0, le=50)
    steps: int = Field(ge=1, le=50)
    tz: str | None = None


@router.post("/lessons/{slug}/progress")
async def progress(slug: str, body: StepIn, learner: LearnerDep) -> dict:
    _lesson_or_404(slug, learner)
    _rate(learner.owner)

    def q():
        with session() as db:
            p = engine.record_step(db, learner.owner, slug, body.step, body.steps, body.tz)
            db.commit()
            return engine.progress_payload(p)

    return await run_in_threadpool(q)


class QuizIn(BaseModel):
    answers: dict[str, Any]
    tz: str | None = None


@router.post("/lessons/{slug}/quiz")
async def quiz(slug: str, body: QuizIn, learner: LearnerDep) -> dict:
    _lesson_or_404(slug, learner)
    _rate(learner.owner, per_minute=10)
    if len(json.dumps(body.answers)) > 4000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Those answers are too long.")

    def q():
        with session() as db:
            out = engine.submit_quiz(db, learner.owner, slug, body.answers, body.tz)
            db.commit()
            return out

    return await run_in_threadpool(q)


# ---------- the learner ----------


def _dashboard(user_id: str) -> dict:
    cur = curriculum()
    with session() as db:
        st = engine.LearnerState.load(db, user_id)
        if st.created:
            engine.merge_guest(db, st)
            db.commit()
            st = engine.LearnerState.load(db, user_id)
        progress = engine.owner_progress(db, user_id)
        earned = {b.badge: b.earned_at for b in db.exec(select(UserBadge).where(UserBadge.user_id == user_id)).all()}
        discoveries = db.exec(select(Discovery.body).where(Discovery.user_id == user_id)).all()
        activity = engine.recent_activity(db, user_id)
        p = st.profile
        completed = st.completed
        levels = []
        for lv in cur.levels:
            slugs = [l.slug for m in lv.modules for l in m.lessons]
            levels.append({
                "slug": lv.slug, "title": lv.title, "tagline": lv.tagline,
                "lessons": len(slugs), "written": sum(cur.available(s) for s in slugs),
                "completed": sum(s in completed for s in slugs),
                "modules": [{
                    "slug": m.slug, "title": m.title, "badge": m.badge.slug,
                    "lessons": len(m.lessons), "completed": sum(l.slug in completed for l in m.lessons),
                } for m in lv.modules],
            })
        in_progress = [
            engine.progress_payload(r) | {"title": cur.find(r.lesson)[2].title}  # type: ignore[index]
            for r in sorted(progress.values(), key=lambda r: r.updated_at, reverse=True)
            if r.status != "completed" and cur.find(r.lesson)
        ][:3]
        return {
            "profile": {
                "title": p.title, "rank": engine.rank_title(cur, st), "home_body": p.home_body,
                "xp_total": p.xp_total, "streak_current": _live_streak(p), "streak_longest": p.streak_longest,
                "timezone": p.timezone, "settings": p.settings, "level": engine.current_level(cur, completed),
            },
            "levels": levels,
            "next_lesson": engine.next_lesson(cur, completed),
            "in_progress": in_progress,
            "lessons_completed": len(completed),
            "lessons_total": len(cur.lessons()),
            "badges": _badges(earned),
            "discoveries": sorted(discoveries),
            "activity": activity,
            "xp_values": cur.xp.model_dump(),
        }


def _live_streak(p: LearnProfile) -> int:
    """A streak only survives if yesterday or today was active."""
    from datetime import timedelta

    if p.last_active_day is None:
        return 0
    today = engine.today_in(p.timezone)
    return p.streak_current if p.last_active_day >= today - timedelta(days=1) else 0


def _badges(earned: dict) -> list[dict]:
    out = []
    for b in curriculum().badges():
        out.append({
            "slug": b.slug, "name": b.name, "description": b.description, "icon": b.icon, "kind": b.kind,
            "coming_soon": b.rule.get("type") == "soon",
            "earned_at": earned[b.slug].isoformat() if b.slug in earned else None,
        })
    return out


@router.get("/me")
async def me(user_id: UserId) -> dict:
    return await run_in_threadpool(_dashboard, user_id)


class ProfilePatch(BaseModel):
    title: str | None = None
    home_body: str | None = None
    timezone: str | None = None
    settings: dict[str, Any] | None = None


SETTINGS = {"units": {"metric", "imperial"}, "reduced_motion": {True, False}, "nova_camera": {True, False}}


@router.patch("/me")
async def patch_me(body: ProfilePatch, user_id: UserId) -> dict:
    def q():
        with session() as db:
            st = engine.LearnerState.load(db, user_id)
            p = st.profile
            if body.title is not None:
                if body.title and body.title not in st.badges:
                    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Earn that badge first to use it as your title.")
                p.title = body.title
            if body.home_body is not None:
                if engine.body_kind(body.home_body) not in ("planet", "moon", "dwarf"):
                    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a planet, moon or Pluto.")
                p.home_body = body.home_body
            if body.timezone is not None:
                if not engine.valid_tz(body.timezone):
                    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown time zone.")
                p.timezone = body.timezone
            if body.settings is not None:
                merged = dict(p.settings)
                for k, v in body.settings.items():
                    if k not in SETTINGS or v not in SETTINGS[k]:
                        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown setting {k}.")
                    merged[k] = v
                p.settings = merged
            db.add(p)
            engine.publish(db, user_id, "profile.updated", {"title": p.title, "rank": engine.rank_title(curriculum(), st), "home_body": p.home_body, "settings": p.settings})
            db.commit()
            return {"title": p.title, "rank": engine.rank_title(curriculum(), st), "home_body": p.home_body, "timezone": p.timezone, "settings": p.settings}

    return await run_in_threadpool(q)


@router.get("/badges")
async def badges(learner: LearnerDep) -> list[dict]:
    if learner.guest:
        return _badges({})

    def q():
        with session() as db:
            return {b.badge: b.earned_at for b in db.exec(select(UserBadge).where(UserBadge.user_id == learner.owner)).all()}

    return _badges(await run_in_threadpool(q))


class DiscoveryIn(BaseModel):
    body: str = Field(max_length=40)


@router.post("/discoveries")
async def discoveries(body: DiscoveryIn, user_id: UserId) -> dict:
    _rate(user_id)
    name = body.body.strip().lower().removeprefix("the ")

    def q():
        with session() as db:
            try:
                new = engine.record_discovery(db, user_id, name)
            except ValueError:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Not an object in the explorer.")
            db.commit()
            return {"body": name, "new": new}

    return await run_in_threadpool(q)


# ---------- live stream ----------


def _sse(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.get("/me/stream")
async def stream(request: Request, user_id: UserId) -> StreamingResponse:
    q = hub.subscribe(user_id)

    async def gen():
        try:
            # Tells the page to (re)load its numbers: anything missed while disconnected is in /learn/me.
            yield "retry: 3000\n\n" + _sse("ready", {})
            while True:
                if await request.is_disconnected():
                    break
                try:
                    name, data = await asyncio.wait_for(q.get(), timeout=20)
                    yield _sse(name, data)
                except TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            hub.unsubscribe(user_id, q)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

