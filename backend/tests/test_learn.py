"""Courses, quizzes, XP, badges, streaks, guest merge and live events (SQLite, no network)."""

import asyncio
import uuid

import pytest
from sqlalchemy import text

from galaxy_backend import db
from galaxy_backend.auth import current_user_id
from galaxy_backend.learn import engine
from galaxy_backend.learn.api import Learner, current_learner
from galaxy_backend.learn.catalog import curriculum, load
from galaxy_backend.learn.events import hub
from galaxy_backend.main import app

PREVIEW = "earth-in-space"


def as_user(uid="user-1"):
    app.dependency_overrides[current_learner] = lambda: Learner(uid)
    app.dependency_overrides[current_user_id] = lambda: uid


def as_guest(anon):
    app.dependency_overrides[current_learner] = lambda: Learner(f"guest:{anon}")


def perfect_answers(slug):
    return {q.id: q.correct_answer() for q in curriculum().contents[slug].quiz}


def wrong_answers(slug):
    out = {}
    for q in curriculum().contents[slug].quiz:
        out[q.id] = {"choice": (q.answer + 1) % len(q.options) if q.kind == "choice" else None,
                     "truefalse": not q.answer if q.kind == "truefalse" else None,
                     "order": list(reversed(q.options)), "estimate": -1e9}[q.kind]
    return out


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch):
    from galaxy_backend.learn import api

    monkeypatch.setattr(api, "_rate", lambda *a, **k: None)


@pytest.fixture
def learn(client):
    as_user()
    yield client


# ---------- content ----------


def test_catalogue_shape():
    cur = load()
    assert len(cur.lessons()) == 66
    assert len([m for lv in cur.levels for m in lv.modules]) == 16
    level1 = [l.slug for m in cur.levels[0].modules for l in m.lessons]
    assert all(cur.available(s) for s in level1), "Level 1 is fully written"
    assert cur.available(cur.preview_lesson)


def test_scene_commands_use_known_targets():
    from galaxy_backend.nova.agent import SCENE_OBJECTS, SPEEDS

    ok_targets = set(SCENE_OBJECTS) | {"charon"}
    for slug, c in curriculum().contents.items():
        cmds = [*c.hook.scene, *c.explore.scene, *(x for card in c.cards for x in card.scene)]
        for cmd in cmds:
            if cmd["type"] == "fly_to":
                assert cmd["target"] in ok_targets, (slug, cmd)
            elif cmd["type"] == "set_time":
                assert cmd["speed"] in SPEEDS + ["now", "pause"], (slug, cmd)
            else:
                assert cmd["type"] == "reset_view", (slug, cmd)
        if c.explore.goal:
            assert c.explore.goal["target"] in ok_targets, slug


def test_lesson_never_sends_answers(learn):
    r = learn.get(f"/learn/lessons/{PREVIEW}")
    assert r.status_code == 200
    body = r.json()
    for q in body["quiz"]:
        assert "answer" not in q and "explanation" not in q
    order_q = next(q for q in body["quiz"] if q["kind"] == "order")
    truth = next(q for q in curriculum().contents[PREVIEW].quiz if q.id == order_q["id"]).options
    assert sorted(order_q["options"]) == sorted(truth) and order_q["options"] != truth


def test_coming_soon_lesson_is_404(learn):
    assert learn.get("/learn/lessons/tides").status_code == 404
    assert learn.get("/learn/lessons/nope").status_code == 404


# ---------- quiz, XP, badges ----------


def test_pass_quiz_awards_xp_and_first_light(learn):
    r = learn.post(f"/learn/lessons/{PREVIEW}/quiz", json={"answers": perfect_answers(PREVIEW), "tz": "Asia/Karachi"})
    out = r.json()
    assert out["passed"] and out["correct"] == out["total"] and out["perfect_first_try"]
    xp = curriculum().xp
    # lesson + quiz + perfect + streak day + First Light + Perfect Orbit
    assert out["xp_gained"] == xp.lesson + xp.quiz_pass + xp.perfect + xp.streak_day + 25 + 25
    me = learn.get("/learn/me").json()
    earned = {b["slug"] for b in me["badges"] if b["earned_at"]}
    assert {"first-light", "perfect-orbit"} <= earned
    assert me["profile"]["streak_current"] == 1 and me["profile"]["timezone"] == "Asia/Karachi"
    assert me["lessons_completed"] == 1
    assert me["next_lesson"]["slug"] == "day-and-night"

    # Passing again pays nothing.
    again = learn.post(f"/learn/lessons/{PREVIEW}/quiz", json={"answers": perfect_answers(PREVIEW)}).json()
    assert again["xp_gained"] == 0 and not again["perfect_first_try"]


def test_failing_quiz_returns_explanations_and_no_completion(learn):
    out = learn.post(f"/learn/lessons/{PREVIEW}/quiz", json={"answers": wrong_answers(PREVIEW)}).json()
    assert not out["passed"] and out["correct"] == 0
    assert all(r["explanation"] for r in out["results"])
    assert out["progress"]["status"] != "completed"


def test_module_badge_and_level_title(learn):
    cur = curriculum()
    level = cur.levels[0]
    for m in level.modules:
        for l in m.lessons:
            assert learn.post(f"/learn/lessons/{l.slug}/quiz", json={"answers": perfect_answers(l.slug)}).json()["passed"]
    me = learn.get("/learn/me").json()
    earned = {b["slug"] for b in me["badges"] if b["earned_at"]}
    assert {m.badge.slug for m in level.modules} <= earned
    assert "title-stargazer" in earned
    assert me["profile"]["rank"] == "Stargazer"
    assert me["levels"][0]["completed"] == 16
    assert me["profile"]["level"] == "stargazer"  # no Level 2 lesson written yet
    assert me["next_lesson"] is None


def test_progress_steps_only_move_forward(learn):
    assert learn.post(f"/learn/lessons/{PREVIEW}/progress", json={"step": 3, "steps": 8}).json()["percent"] == 38
    assert learn.post(f"/learn/lessons/{PREVIEW}/progress", json={"step": 1, "steps": 8}).json()["step"] == 3


def test_title_must_be_earned(learn):
    assert learn.patch("/learn/me", json={"title": "sun-chaser"}).status_code == 422
    learn.post(f"/learn/lessons/{PREVIEW}/quiz", json={"answers": perfect_answers(PREVIEW)})
    r = learn.patch("/learn/me", json={"title": "first-light", "home_body": "mars", "settings": {"units": "imperial"}})
    assert r.status_code == 200 and r.json()["rank"] == "First Light"
    assert learn.patch("/learn/me", json={"settings": {"evil": 1}}).status_code == 422


def test_discoveries_and_grand_tour(learn):
    for p in engine.PLANETS:
        assert learn.post("/learn/discoveries", json={"body": p}).json()["new"]
    assert not learn.post("/learn/discoveries", json={"body": "earth"}).json()["new"]
    assert learn.post("/learn/discoveries", json={"body": "death star"}).status_code == 422
    me = learn.get("/learn/me").json()
    assert "grand-tour" in {b["slug"] for b in me["badges"] if b["earned_at"]}
    assert me["profile"]["xp_total"] == 8 * curriculum().xp.discovery + 25


def test_streak_counts_consecutive_days(learn, monkeypatch):
    from datetime import date

    days = iter([date(2026, 12, 1), date(2026, 12, 2), date(2026, 12, 4)])
    current = {"d": next(days)}
    monkeypatch.setattr(engine, "today_in", lambda tz: current["d"])
    learn.post(f"/learn/lessons/{PREVIEW}/progress", json={"step": 1, "steps": 8})
    current["d"] = next(days)
    learn.post(f"/learn/lessons/{PREVIEW}/progress", json={"step": 2, "steps": 8})
    with db.session() as s:
        p = s.get(engine.LearnProfile, "user-1")
        assert (p.streak_current, p.streak_longest) == (2, 2)
    current["d"] = next(days)  # skipped a day
    learn.post(f"/learn/lessons/{PREVIEW}/progress", json={"step": 3, "steps": 8})
    with db.session() as s:
        p = s.get(engine.LearnProfile, "user-1")
        assert (p.streak_current, p.streak_longest) == (1, 2)


# ---------- guests ----------


def test_guest_gets_only_the_preview(client):
    anon = uuid.uuid4()
    as_guest(anon)
    assert client.get(f"/learn/lessons/{PREVIEW}").status_code == 200
    assert client.get("/learn/lessons/day-and-night").status_code == 403
    cat = client.get("/learn/catalog").json()
    assert cat["guest"] and cat["lessons_total"] == 66
    locked = {l["slug"]: l["locked"] for lv in cat["levels"] for m in lv["modules"] for l in m["lessons"]}
    assert not locked[PREVIEW] and locked["day-and-night"]


def test_guest_progress_merges_at_sign_up(client):
    anon = uuid.uuid4()
    as_guest(anon)
    out = client.post(f"/learn/lessons/{PREVIEW}/quiz", json={"answers": perfect_answers(PREVIEW)}).json()
    assert out["passed"] and out["xp_gained"] == 0  # guests earn no XP until they sign up

    # Better Auth writes the claim when the account is created.
    with db.session() as s:
        s.exec(text('CREATE TABLE IF NOT EXISTS guest_claim (id TEXT, "anonId" TEXT, "userId" TEXT, "claimedAt" TEXT)'))
        s.exec(text('INSERT INTO guest_claim VALUES (\'c1\', :a, \'new-user\', \'now\')').bindparams(a=str(anon)))
        s.commit()

    as_user("new-user")
    me = client.get("/learn/me").json()
    earned = {b["slug"] for b in me["badges"] if b["earned_at"]}
    assert me["lessons_completed"] == 1 and "first-light" in earned
    assert me["profile"]["xp_total"] > 0
    with db.session() as s:
        left = s.exec(text("SELECT count(*) FROM learn_lesson_progress WHERE owner LIKE 'guest:%'")).one()[0]
        assert left == 0


def test_unauthenticated_is_401(client):
    app.dependency_overrides.pop(current_learner, None)
    assert client.get("/learn/catalog").status_code == 401
    assert client.get("/learn/catalog", headers={"X-Guest-Id": "not-a-uuid"}).status_code == 401
    assert client.get("/learn/catalog", headers={"X-Guest-Id": str(uuid.uuid4())}).json()["guest"]


# ---------- live events ----------


async def test_events_arrive_after_commit_only(client):
    hub.bind(asyncio.get_running_loop())
    q = hub.subscribe("user-9")

    def complete(commit: bool):
        with db.session() as s:
            engine.submit_quiz(s, "user-9", PREVIEW, perfect_answers(PREVIEW))
            s.commit() if commit else s.rollback()

    await asyncio.to_thread(complete, False)
    await asyncio.sleep(0.05)
    assert q.empty(), "a rolled-back award must not reach the screen"

    await asyncio.to_thread(complete, True)
    names = []
    while True:
        try:
            names.append((await asyncio.wait_for(q.get(), 0.5))[0])
        except TimeoutError:
            break
    hub.unsubscribe("user-9", q)
    assert {"xp.gained", "badge.earned", "progress.updated", "streak.updated", "quiz.graded"} <= set(names)
