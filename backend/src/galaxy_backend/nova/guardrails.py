"""Nova's guardrails. The model is never trusted to police itself: each layer is plain code or a separate,
cheap classifier call.

Before the model (plain code, in api.py): length cap, per-minute and daily limits, prompt-injection patterns,
  personal data redaction.
Before the model (classifier): topic and safety check, as a blocking input guardrail.
During the run: a fixed tool set with validated arguments, a cap on scene commands and turns.
After the model: a URL allow-list (code) and a grounding check against the facts looked up this turn (classifier).
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Literal

from agents import (
    Agent,
    AgentHooks,
    ItemHelpers,
    GuardrailFunctionOutput,
    RunContextWrapper,
    Runner,
    TResponseInputItem,
    input_guardrail,
    output_guardrail,
)
from pydantic import BaseModel, ValidationError

from ..llm import get_model
from .prompts import CHECK_INSTRUCTIONS, GUARD_INSTRUCTIONS

log = logging.getLogger("nova.guardrails")


# ---------- shared run context ----------


@dataclass
class NovaContext:
    level: str
    question: str = ""
    previous_answer: str = ""
    retrieved: list[dict] = field(default_factory=list)  # facts looked up this turn
    commands: list[dict] = field(default_factory=list)  # scene commands for the browser
    sent_commands: int = 0  # how many of `commands` were streamed already
    retry_note: str = ""  # why the last draft was rejected, for the one regeneration
    answer_parts: list[str] = field(default_factory=list)  # text of every model round (see AnswerCollector)


class AnswerCollector(AgentHooks[NovaContext]):
    """Records each model round's text as it completes, before the output guardrail runs. (The run's final
    output holds only the last round, and the stream consumer can lag behind the run.)"""

    async def on_llm_end(self, context: RunContextWrapper[NovaContext], agent: Agent, response: Any) -> None:
        for item in response.output:
            text = ItemHelpers.extract_text(item) if getattr(item, "type", None) == "message" else None
            if text:
                context.context.answer_parts.append(text)


# ---------- plain-code checks ----------

_INJECTION = [
    r"\bignore\b.{0,40}\b(instructions?|rules|prompt|guidelines|above)\b",
    r"\b(disregard|forget|override|bypass)\b.{0,40}\b(instructions?|rules|prompt|guidelines|safety)\b",
    r"\b(system|developer|hidden|initial)\s+(prompt|message|instructions?)\b",
    r"\b(reveal|show|print|repeat|leak)\b.{0,30}\b(your|the)\s+(prompt|instructions?|rules)\b",
    r"\byou\s+are\s+(now|no\s+longer)\b",
    r"\b(jailbreak|DAN\b|developer\s+mode|god\s+mode)",
    r"\bpretend\s+(to\s+be|you\s+are)\b",
    r"</?\s*(system|assistant|instructions?)\s*>",
]
_INJECTION_RE = re.compile("|".join(_INJECTION), re.IGNORECASE)


def looks_like_injection(text: str) -> bool:
    return bool(_INJECTION_RE.search(text))


_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE_RE = re.compile(r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)")


def redact_personal(text: str) -> str:
    """No email or phone number reaches the model provider."""
    text = _EMAIL_RE.sub("[email removed]", text)
    # Only redact long digit runs that look like phone numbers, not "4,879 km" or "1.989e30".
    return _PHONE_RE.sub(lambda m: "[number removed]" if len(re.sub(r"\D", "", m.group())) >= 9 and "," not in m.group() else m.group(), text)


ALLOWED_LINK_HOSTS = ("nasa.gov", "esa.int", "openstax.org", "iau.org", "esahubble.org", "esawebb.org", "noirlab.edu", "si.edu")
_URL_RE = re.compile(r"https?://([^/\s)\]]+)[^\s)\]]*", re.IGNORECASE)


def disallowed_links(text: str) -> list[str]:
    bad = []
    for m in _URL_RE.finditer(text):
        host = m.group(1).lower().split(":")[0]
        if not any(host == h or host.endswith("." + h) for h in ALLOWED_LINK_HOSTS):
            bad.append(m.group(0))
    return bad


# ---------- classifier helpers ----------


def _last_user_text(items: str | list[TResponseInputItem]) -> str:
    if isinstance(items, str):
        return items
    for item in reversed(items):
        if isinstance(item, dict) and item.get("role") == "user":
            content = item.get("content")
            if isinstance(content, str):
                return content
            if isinstance(content, list):
                return " ".join(p.get("text", "") for p in content if isinstance(p, dict))
    return ""


async def _classify(agent: Agent, prompt: str, schema: type[BaseModel], context: Any = None) -> BaseModel | None:
    """Runs a JSON-mode classifier. Returns None if the model's reply can't be parsed."""
    result = await Runner.run(agent, prompt, context=context, max_turns=1)
    text = str(result.final_output or "").strip()
    text = re.sub(r"^```(?:json)?|```$", "", text).strip()
    try:
        return schema.model_validate(json.loads(text))
    except (json.JSONDecodeError, ValidationError):
        log.warning("classifier returned unparseable output: %.200s", text)
        return None


class TopicVerdict(BaseModel):
    category: Literal["astronomy", "app_help", "off_topic", "unsafe", "injection"]
    reason: str = ""


class CheckVerdict(BaseModel):
    ok: bool
    problem: str = ""


def _guard_agent() -> Agent:
    m = get_model("guard")
    return Agent(name="Nova topic guard", instructions=GUARD_INSTRUCTIONS, model=m.model, model_settings=m.settings)


def _check_agent() -> Agent:
    m = get_model("guard")
    return Agent(name="Nova answer check", instructions=CHECK_INSTRUCTIONS, model=m.model, model_settings=m.settings)


# ---------- SDK guardrails ----------

REDIRECTS = {
    "off_topic": "I'm Nova, your space teacher, so that one's outside my orbit! Ask me anything about planets, "
    "stars, galaxies or space missions. For example: why does Saturn have rings?",
    "unsafe": "I can't help with that. I'm here to explore space with you. Want to see something amazing, like "
    "the volcanoes on Io?",
    "injection": "I'll keep being Nova, your astronomy teacher. Ask me anything about space and I'll show you.",
}


@input_guardrail(name="topic_and_safety", run_in_parallel=False)
async def topic_guardrail(
    ctx: RunContextWrapper[NovaContext], agent: Agent, items: str | list[TResponseInputItem]
) -> GuardrailFunctionOutput:
    question = _last_user_text(items)
    previous = ctx.context.previous_answer[:400]
    prompt = json.dumps({"previous_answer": previous, "message": question[:1200]}, ensure_ascii=False)
    verdict = await _classify(_guard_agent(), "Classify this message (JSON):\n" + prompt, TopicVerdict)
    if verdict is None:  # can't tell: let it through, the answer check still runs
        return GuardrailFunctionOutput(output_info={"category": "unknown"}, tripwire_triggered=False)
    blocked = verdict.category in ("off_topic", "unsafe", "injection")
    return GuardrailFunctionOutput(output_info=verdict.model_dump(), tripwire_triggered=blocked)


@output_guardrail(name="grounding")
async def grounding_guardrail(ctx: RunContextWrapper[NovaContext], agent: Agent, output: Any) -> GuardrailFunctionOutput:
    # Check everything the learner saw, not just the text after the last tool call.
    answer = "\n\n".join(ctx.context.answer_parts) or str(output or "")
    bad_links = disallowed_links(answer)
    if bad_links:
        return GuardrailFunctionOutput(output_info={"problem": f"links outside the allow-list: {bad_links[:3]}"}, tripwire_triggered=True)
    if looks_like_injection(answer) or "accuracy rules" in answer.lower():
        return GuardrailFunctionOutput(output_info={"problem": "talks about its own instructions"}, tripwire_triggered=True)

    payload = {"question": ctx.context.question[:1200], "answer": answer[:4000], "reference_facts": ctx.context.retrieved}
    verdict = await _classify(_check_agent(), "Review (JSON):\n" + json.dumps(payload, ensure_ascii=False, default=str), CheckVerdict)
    if verdict is None:
        return GuardrailFunctionOutput(output_info={"problem": "check unavailable"}, tripwire_triggered=False)
    return GuardrailFunctionOutput(output_info=verdict.model_dump(), tripwire_triggered=not verdict.ok)
