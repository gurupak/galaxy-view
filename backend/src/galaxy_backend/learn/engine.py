"""Progress rules: lesson steps, quiz grading, XP, streaks, badges and the guest merge.

Each public function runs inside the caller's transaction and publishes its live events on it
(events.publish), so a learner sees XP and badges only for changes that were committed.

Neon is a network hop away, so the learner's state is read once (LearnerState.load, 3 queries) and
awards are decided in Python, then written together.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, text
from sqlmodel import Session, col, select

from ..db import NovaUsage, now
from .catalog import BadgeDef, Curriculum, curriculum
from .events import publish
from .models import Discovery, LearnProfile, LessonProgress, QuizAttempt, UserBadge, XpEvent

PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]


def is_guest(owner: str) -> bool:
    return owner.startswith("guest:")


def today_in(tz: str) -> date:
    try:
        return datetime.now(ZoneInfo(tz)).date()
    except (ZoneInfoNotFoundError, ValueError):
        return datetime.now(UTC).date()


def valid_tz(tz: str | None) -> str | None:
    if not tz:
        return None
    try:
        ZoneInfo(tz)
        return tz
    except (ZoneInfoNotFoundError, ValueError):
        return None


@dataclass
class LearnerState:
    profile: LearnProfile
    completed: set[str] = field(default_factory=set)
    badges: set[str] = field(default_factory=set)
    xp_keys: set[tuple[str, str]] = field(default_factory=set)
    created: bool = False

    @classmethod
    def load(cls, db: Session, user_id: str) -> LearnerState:
        profile = db.get(LearnProfile, user_id)
        created = profile is None
        if profile is None:
            profile = LearnProfile(user_id=user_id)
            db.add(profile)
        s = cls(profile=profile, created=created)
        if not created:
            s.completed = set(
                db.exec(select(LessonProgress.lesson).where(LessonProgress.owner == user_id, LessonProgress.status == "completed")).all()
            )
            s.badges = set(db.exec(select(UserBadge.badge).where(UserBadge.user_id == user_id)).all())
            s.xp_keys = {(a, b) for a, b in db.exec(select(XpEvent.source, XpEvent.source_id).where(XpEvent.user_id == user_id)).all()}
        return s


# ---------- XP, badges, streaks ----------


def award_xp(db: Session, st: LearnerState, source: str, source_id: str, amount: int) -> int:
    """Adds XP once per (source, source_id). Returns the amount actually awarded."""
    if amount <= 0 or (source, source_id) in st.xp_keys:
        return 0
    st.xp_keys.add((source, source_id))
    db.add(XpEvent(user_id=st.profile.user_id, source=source, source_id=source_id, amount=amount))
    st.profile.xp_total += amount
    db.add(st.profile)
    publish(db, st.profile.user_id, "xp.gained", {"amount": amount, "source": source, "source_id": source_id, "xp_total": st.profile.xp_total})
    return amount


def award_badge(db: Session, st: LearnerState, badge: BadgeDef) -> bool:
    if badge.slug in st.badges:
        return False
    st.badges.add(badge.slug)
    db.add(UserBadge(user_id=st.profile.user_id, badge=badge.slug))
    publish(db, st.profile.user_id, "badge.earned", {"slug": badge.slug, "name": badge.name, "icon": badge.icon, "kind": badge.kind, "description": badge.description})
    award_xp(db, st, "badge", badge.slug, badge.xp)
    return True


def touch_streak(db: Session, st: LearnerState, tz: str | None = None) -> None:
    """Counts today as an active learning day in the learner's time zone."""
    p = st.profile
    if tz and valid_tz(tz):
        p.timezone = tz
    today = today_in(p.timezone)
    if p.last_active_day == today:
        return
    p.streak_current = p.streak_current + 1 if p.last_active_day == today - timedelta(days=1) else 1
    p.streak_longest = max(p.streak_longest, p.streak_current)
    p.last_active_day = today
    db.add(p)
    publish(db, p.user_id, "streak.updated", {"current": p.streak_current, "longest": p.streak_longest})
    award_xp(db, st, "streak", today.isoformat(), curriculum().xp.streak_day)
    evaluate_badges(db, st, {"streak"})


def evaluate_badges(db: Session, st: LearnerState, triggers: set[str]) -> None:
    """Awards any unearned special badge whose rule type is in `triggers` and is now met."""
    counts: dict[str, int] = {}
    uid = st.profile.user_id

    def count(kind: str) -> int:
        if kind in counts:
            return counts[kind]
        if kind == "lessons":
            n = len(st.completed)
        elif kind == "perfect":
            n = db.exec(select(func.count()).select_from(QuizAttempt).where(QuizAttempt.owner == uid, QuizAttempt.correct == QuizAttempt.total)).one()
        elif kind == "streak":
            n = st.profile.streak_current
        elif kind in ("planets", "moons"):
            want = "planet" if kind == "planets" else "moon"
            n = db.exec(select(func.count()).select_from(Discovery).where(Discovery.user_id == uid, Discovery.kind == want)).one()
        elif kind == "nova":
            n = db.exec(select(func.coalesce(func.sum(NovaUsage.questions), 0)).where(NovaUsage.user_id == uid)).one()
        else:
            n = 0
        counts[kind] = int(n)
        return counts[kind]

    for b in curriculum().special_badges:
        rule_type = b.rule.get("type")
        if b.kind != "special" or b.slug in st.badges or rule_type not in triggers:
            continue
        need = int(b.rule.get("days") or b.rule.get("count") or 1)
        if count(rule_type) >= need:
            award_badge(db, st, b)


def _check_module_and_level(db: Session, st: LearnerState, cur: Curriculum, lesson_slug: str) -> None:
    found = cur.find(lesson_slug)
    if not found:
        return
    level, module, _ = found
    if all(l.slug in st.completed for l in module.lessons):
        award_xp(db, st, "module", module.slug, cur.xp.module)
        award_badge(db, st, module.badge)
    if all(m.badge.slug in st.badges for m in level.modules):
        title = next((b for b in cur.special_badges if b.kind == "level" and b.rule.get("level") == level.slug), None)
        if title and award_badge(db, st, title):
            award_xp(db, st, "level", level.slug, cur.xp.level)
            publish(db, st.profile.user_id, "level.up", {"level": level.slug, "title": title.name})


# ---------- lessons ----------


def _progress(db: Session, owner: str, slug: str) -> LessonProgress:
    return db.get(LessonProgress, (owner, slug)) or LessonProgress(owner=owner, lesson=slug)


def record_step(db: Session, owner: str, slug: str, step: int, steps: int, tz: str | None = None) -> LessonProgress:
    p = _progress(db, owner, slug)
    steps = max(1, min(steps, 50))
    step = max(0, min(step, steps))
    changed = step > p.step or p.steps != steps
    p.step = max(p.step, step)
    p.steps = steps
    p.updated_at = now()
    db.add(p)
    if not is_guest(owner):
        profile = db.get(LearnProfile, owner)
        tz = valid_tz(tz)
        if profile is None or profile.last_active_day != today_in(tz or profile.timezone):
            st = LearnerState.load(db, owner)
            if st.created:
                merge_guest(db, st)
            touch_streak(db, st, tz)
        if changed:
            publish(db, owner, "progress.updated", progress_payload(p))
    return p


def progress_payload(p: LessonProgress) -> dict[str, Any]:
    pct = 100 if p.status == "completed" else round(100 * p.step / max(p.steps, 1))
    return {"lesson": p.lesson, "status": p.status, "step": p.step, "percent": pct, "best_score": p.best_score}


def grade_quiz(slug: str, answers: dict[str, Any]) -> tuple[int, int, list[dict[str, Any]]]:
    content = curriculum().contents[slug]
    results = []
    for q in content.quiz:
        ok = q.grade(answers.get(q.id))
        results.append({"id": q.id, "correct": ok, "answer": q.correct_answer(), "explanation": q.explanation})
    correct = sum(r["correct"] for r in results)
    return correct, len(results), results


def submit_quiz(db: Session, owner: str, slug: str, answers: dict[str, Any], tz: str | None = None) -> dict[str, Any]:
    cur = curriculum()
    correct, total, results = grade_quiz(slug, answers)
    score = correct / total
    passed = score >= cur.pass_score
    first_try_perfect = False
    if correct == total:
        prior = db.exec(select(func.count()).select_from(QuizAttempt).where(QuizAttempt.owner == owner, QuizAttempt.lesson == slug)).one()
        first_try_perfect = prior == 0
    attempt = QuizAttempt(owner=owner, lesson=slug, correct=correct, total=total, passed=passed, answers=answers)
    db.add(attempt)
    p = _progress(db, owner, slug)
    p.best_score = max(p.best_score, score)
    p.updated_at = now()
    db.add(p)
    xp = 0
    if not is_guest(owner):
        st = LearnerState.load(db, owner)
        if st.created:
            merge_guest(db, st)
        before = st.profile.xp_total
        touch_streak(db, st, tz)
        if passed:
            complete_lesson(db, st, p, perfect=correct == total)
        evaluate_badges(db, st, {"perfect"} if correct == total else set())
        xp = st.profile.xp_total - before
        publish(db, owner, "quiz.graded", {"lesson": slug, "correct": correct, "total": total, "passed": passed})
    elif passed:
        p.status, p.step = "completed", p.steps
        p.completed_at = p.completed_at or now()
    return {
        "correct": correct,
        "total": total,
        "score": score,
        "passed": passed,
        "pass_score": cur.pass_score,
        "perfect_first_try": first_try_perfect,
        "xp_gained": xp,
        "results": results,
        "progress": progress_payload(p),
    }


def complete_lesson(db: Session, st: LearnerState, p: LessonProgress, perfect: bool) -> None:
    cur = curriculum()
    newly = p.status != "completed"
    p.status = "completed"
    p.step = p.steps
    p.completed_at = p.completed_at or now()
    p.updated_at = now()
    db.add(p)
    st.completed.add(p.lesson)
    if newly:
        publish(db, st.profile.user_id, "progress.updated", progress_payload(p))
    award_xp(db, st, "lesson", p.lesson, cur.xp.lesson)
    award_xp(db, st, "quiz", p.lesson, cur.xp.quiz_pass)
    if perfect:
        award_xp(db, st, "perfect", p.lesson, cur.xp.perfect)
    evaluate_badges(db, st, {"lessons"})
    _check_module_and_level(db, st, cur, p.lesson)


# ---------- explorer discoveries ----------


def body_kind(body: str) -> str | None:
    from ..nova.agent import MOONS

    if body == "sun":
        return "sun"
    if body in PLANETS:
        return "planet"
    if body in MOONS or body == "charon":
        return "moon"
    if body == "pluto":
        return "dwarf"
    return None


def record_discovery(db: Session, user_id: str, body: str) -> bool:
    kind = body_kind(body)
    if kind is None:
        raise ValueError("unknown body")
    if db.get(Discovery, (user_id, body)):
        return False
    st = LearnerState.load(db, user_id)
    if st.created:
        merge_guest(db, st)
    db.add(Discovery(user_id=user_id, body=body, kind=kind))
    db.flush()
    award_xp(db, st, "discovery", body, curriculum().xp.discovery)
    publish(db, user_id, "discovery", {"body": body, "kind": kind})
    evaluate_badges(db, st, {"planets"} if kind == "planet" else {"moons"} if kind == "moon" else set())
    return True


def on_nova_question(db: Session, user_id: str) -> None:
    """Called after each answered Nova question: checks the Curious Mind badge."""
    if not any(b.rule.get("type") == "nova" for b in curriculum().special_badges):
        return
    st = LearnerState.load(db, user_id)
    evaluate_badges(db, st, {"nova"})


# ---------- guests ----------


def merge_guest(db: Session, st: LearnerState) -> int:
    """Moves a guest's preview progress onto a new account (Better Auth wrote guest_claim at sign-up).
    Completed lessons are replayed through complete_lesson, so the learner gets their XP and First Light."""
    uid = st.profile.user_id
    try:
        with db.begin_nested():  # a savepoint, so a missing table can't abort the caller's transaction
            anon_ids = db.exec(text('SELECT "anonId" FROM guest_claim WHERE "userId" = :u').bindparams(u=uid)).scalars().all()  # type: ignore[call-overload]
    except Exception:  # noqa: BLE001 - no guest_claim table (fresh test DB)
        return 0
    merged = 0
    for anon in anon_ids:
        guest = f"guest:{anon}"
        rows = db.exec(select(LessonProgress).where(LessonProgress.owner == guest)).all()
        for g in rows:
            mine = db.get(LessonProgress, (uid, g.lesson))
            if mine is None:
                mine = LessonProgress(owner=uid, lesson=g.lesson, step=g.step, steps=g.steps, best_score=g.best_score, updated_at=now())
            else:
                mine.step, mine.best_score = max(mine.step, g.step), max(mine.best_score, g.best_score)
            db.add(mine)
            if g.status == "completed":
                complete_lesson(db, st, mine, perfect=g.best_score >= 1)
            db.delete(g)
            merged += 1
        for a in db.exec(select(QuizAttempt).where(QuizAttempt.owner == guest)).all():
            a.owner = uid
            db.add(a)
    if merged:
        db.flush()
        evaluate_badges(db, st, {"perfect"})
        touch_streak(db, st)  # the guest learned today too
    return merged


# ---------- read models ----------


def owner_progress(db: Session, owner: str) -> dict[str, LessonProgress]:
    rows = db.exec(select(LessonProgress).where(LessonProgress.owner == owner)).all()
    return {r.lesson: r for r in rows}


def rank_title(cur: Curriculum, st: LearnerState) -> str:
    if st.profile.title and st.profile.title in st.badges:
        b = cur.badge(st.profile.title)
        if b:
            return b.name
    for lv in reversed(cur.levels):
        t = next((b for b in cur.special_badges if b.kind == "level" and b.rule.get("level") == lv.slug), None)
        if t and t.slug in st.badges:
            return t.name
    return "Cadet"


def current_level(cur: Curriculum, completed: set[str]) -> str:
    """The level of the first written lesson the learner hasn't finished."""
    for lv, _, l in cur.lessons():
        if cur.available(l.slug) and l.slug not in completed:
            return lv.slug
    return cur.levels[0].slug


def next_lesson(cur: Curriculum, completed: set[str]) -> dict[str, Any] | None:
    for lv, m, l in cur.lessons():
        if cur.available(l.slug) and l.slug not in completed:
            return {"slug": l.slug, "title": l.title, "summary": l.summary, "minutes": l.minutes, "module": m.title, "level": lv.title}
    return None


def recent_activity(db: Session, user_id: str, limit: int = 8) -> list[dict[str, Any]]:
    rows = db.exec(select(XpEvent).where(XpEvent.user_id == user_id).order_by(col(XpEvent.created_at).desc()).limit(limit)).all()
    return [{"source": r.source, "source_id": r.source_id, "amount": r.amount, "at": r.created_at.isoformat()} for r in rows]
