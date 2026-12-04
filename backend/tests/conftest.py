"""Test setup: SQLite instead of Neon, a fake OpenAI-compatible model server instead of DeepSeek, and a
fixed signed-in user instead of a Better Auth JWT. The real OpenAIChatCompletionsModel and Agents SDK run."""

import json
import os
import re

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["DEEPSEEK_API_KEY"] = "test-key"
os.environ["LLM_PROVIDER"] = "deepseek"

import httpx
import pytest
from fastapi.testclient import TestClient
from openai import AsyncOpenAI
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, create_engine

from galaxy_backend import db, llm
from galaxy_backend.auth import current_user_id
from galaxy_backend.config import get_settings


class FakeProvider:
    """Answers Chat Completions requests the way DeepSeek would, scripted per test."""

    def __init__(self):
        self.topic = "astronomy"
        self.check_ok = True
        self.check_failures = 0  # reject this many answers before accepting
        self.answer = "Jupiter is about 142,984 km across (NASA fact sheet). Let's fly there."
        self.tool_calls: list[tuple[str, dict]] = [("get_body_facts", {"name": "jupiter"}), ("fly_to", {"target": "jupiter"})]
        self.requests: list[dict] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        self.requests.append(body)
        system = body["messages"][0]["content"] if body["messages"][0]["role"] == "system" else ""
        if system.startswith("You classify"):
            return self._json({"category": self.topic, "reason": "test"})
        if system.startswith("You review"):
            ok = self.check_ok and self.check_failures <= 0
            self.check_failures -= 1
            return self._json({"ok": ok, "problem": "" if ok else "wrong diameter"})
        # Nova: first request makes the tool calls, the next one streams the answer.
        has_tool_results = any(m["role"] == "tool" for m in body["messages"])
        if self.tool_calls and not has_tool_results:
            return self._stream_tool_calls()
        return self._stream_text(self.answer)

    def _json(self, obj: dict) -> httpx.Response:
        return httpx.Response(200, json={
            "id": "x", "object": "chat.completion", "created": 0, "model": "deepseek-flash",
            "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": json.dumps(obj)}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        })

    def _sse(self, chunks: list[dict]) -> httpx.Response:
        lines = []
        for c in chunks:
            lines.append("data: " + json.dumps({"id": "x", "object": "chat.completion.chunk", "created": 0, "model": "deepseek-flash", **c}))
        lines.append("data: [DONE]")
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=("\n\n".join(lines) + "\n\n").encode())

    def _stream_text(self, text: str) -> httpx.Response:
        words = re.findall(r"\S+\s*", text)
        chunks = [{"choices": [{"index": 0, "delta": {"role": "assistant", "content": w}, "finish_reason": None}]} for w in words]
        chunks.append({"choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 50, "completion_tokens": 30, "total_tokens": 80}})
        return self._sse(chunks)

    def _stream_tool_calls(self) -> httpx.Response:
        calls = [
            {"index": i, "id": f"call_{i}", "type": "function", "function": {"name": n, "arguments": json.dumps(a)}}
            for i, (n, a) in enumerate(self.tool_calls)
        ]
        return self._sse([
            {"choices": [{"index": 0, "delta": {"role": "assistant", "tool_calls": calls}, "finish_reason": None}]},
            {"choices": [{"index": 0, "delta": {}, "finish_reason": "tool_calls"}], "usage": {"prompt_tokens": 40, "completion_tokens": 10, "total_tokens": 50}},
        ])


@pytest.fixture
def provider(monkeypatch):
    fake = FakeProvider()
    client = AsyncOpenAI(base_url="https://api.deepseek.com", api_key="test-key", http_client=httpx.AsyncClient(transport=httpx.MockTransport(fake)))
    monkeypatch.setattr(llm, "_client", lambda: client)
    return fake


@pytest.fixture
def client(provider, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    monkeypatch.setattr(db, "engine", lambda: engine)
    from galaxy_backend.main import app
    from galaxy_backend.nova import api

    api._recent.clear()
    app.dependency_overrides[current_user_id] = lambda: "user-1"
    get_settings.cache_clear()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def events(response) -> list[tuple[str, dict]]:
    out = []
    for block in response.text.strip().split("\n\n"):
        name = re.search(r"^event: (.+)$", block, re.M).group(1)
        data = json.loads(re.search(r"^data: (.+)$", block, re.M).group(1))
        out.append((name, data))
    return out
