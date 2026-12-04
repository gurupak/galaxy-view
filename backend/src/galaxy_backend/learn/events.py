"""Per-user live events (progress, XP, badges, streaks) for the SSE stream at /learn/me/stream.

Publishing happens inside the transaction that changed the data: `pg_notify` is only delivered when
that transaction commits, so a rolled-back award never reaches the screen. Every API process runs one
LISTEN connection and fans events out to its open streams, so this works with any number of processes.

LISTEN needs a direct connection (Neon's pooler runs PgBouncer in transaction mode, which drops
LISTEN), so the listener uses DATABASE_URL_UNPOOLED. Without one (SQLite in tests, or no unpooled URL),
events are handed to the local streams after commit instead.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from collections import defaultdict
from typing import Any

from sqlalchemy import event, text
from sqlmodel import Session

from ..config import get_settings

log = logging.getLogger("learn.events")
CHANNEL = "learn_events"


class Hub:
    def __init__(self) -> None:
        self._subs: dict[str, set[asyncio.Queue]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None
        self.listening = False  # True while the LISTEN connection is up

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, user_id: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subs[user_id].add(q)
        return q

    def unsubscribe(self, user_id: str, q: asyncio.Queue) -> None:
        self._subs[user_id].discard(q)
        if not self._subs[user_id]:
            self._subs.pop(user_id, None)

    def _deliver(self, user_id: str, name: str, data: dict) -> None:
        for q in list(self._subs.get(user_id, ())):
            try:
                q.put_nowait((name, data))
            except asyncio.QueueFull:  # a stalled tab: drop, it resyncs on reconnect
                pass

    def dispatch(self, user_id: str, name: str, data: dict) -> None:
        """Thread-safe: hands an event to this process's streams for that user."""
        if self._loop is None or self._loop.is_closed():
            return
        self._loop.call_soon_threadsafe(self._deliver, user_id, name, data)


hub = Hub()


def publish(db: Session, user_id: str, name: str, data: dict[str, Any]) -> None:
    """Queue an event on this transaction. Sent on commit, dropped on rollback."""
    if user_id.startswith("guest:"):
        return
    payload = json.dumps({"u": user_id, "e": name, "d": data}, separators=(",", ":"))
    if hub.listening and db.get_bind().dialect.name == "postgresql":
        db.exec(text("SELECT pg_notify(:c, :p)").bindparams(c=CHANNEL, p=payload))  # type: ignore[call-overload]
        return
    pending = db.info.setdefault("learn_pending", [])
    pending.append((user_id, name, data))
    if not db.info.get("learn_hooked"):
        db.info["learn_hooked"] = True

        @event.listens_for(db, "after_commit")
        def _flush(session) -> None:
            for u, n, d in session.info.pop("learn_pending", []):
                hub.dispatch(u, n, d)

        @event.listens_for(db, "after_rollback")
        def _drop(session) -> None:
            session.info.pop("learn_pending", None)


def _listen_forever(url: str, stop: threading.Event) -> None:
    import psycopg

    backoff = 1.0
    while not stop.is_set():
        try:
            with psycopg.connect(url, autocommit=True) as conn:
                conn.execute(f"LISTEN {CHANNEL}")
                hub.listening = True
                backoff = 1.0
                log.info("listening for live progress events")
                while not stop.is_set():
                    for n in conn.notifies(timeout=25, stop_after=50):
                        try:
                            msg = json.loads(n.payload)
                            hub.dispatch(msg["u"], msg["e"], msg["d"])
                        except (ValueError, KeyError):
                            log.warning("bad event payload")
                    conn.execute("SELECT 1")  # keepalive; also notices a dead connection
        except Exception as e:  # noqa: BLE001 - reconnect on anything
            if stop.is_set():
                break
            log.warning("event listener dropped (%s); reconnecting in %.0fs", type(e).__name__, backoff)
        finally:
            hub.listening = False
        stop.wait(backoff)
        backoff = min(backoff * 2, 30)


_stop = threading.Event()


def start_listener() -> None:
    s = get_settings()
    url = s.database_url_unpooled
    hub.bind(asyncio.get_running_loop())
    if not url.startswith(("postgres://", "postgresql://")):
        log.info("no direct Postgres URL: live events stay in this process")
        return
    _stop.clear()
    threading.Thread(target=_listen_forever, args=(url, _stop), name="learn-listener", daemon=True).start()
    # Give the LISTEN connection a moment so the first events after startup go through Postgres.
    deadline = time.monotonic() + 5
    while not hub.listening and time.monotonic() < deadline:
        time.sleep(0.05)


def stop_listener() -> None:
    _stop.set()
