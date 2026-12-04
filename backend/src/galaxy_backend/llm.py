"""Provider-agnostic model layer.

Agents ask for a model by role (chat, guard, quiz, reasoning), never by provider. Switching from
DeepSeek to OpenAI, a local server or anything else with an OpenAI Chat Completions API is a change
to LLM_PROVIDER / LLM_BASE_URL / LLM_MODEL_* in backend/.env, plus an eval run.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

from agents import Model, ModelSettings, OpenAIChatCompletionsModel, set_tracing_disabled
from openai import AsyncOpenAI

from .config import get_settings

Role = Literal["chat", "guard", "quiz", "reasoning"]

# Traces go to OpenAI by default. Keep chat text on our side: no third-party tracing.
set_tracing_disabled(True)


class ModelNotConfigured(RuntimeError):
    pass


@dataclass(frozen=True)
class RoleModel:
    model: Model
    settings: ModelSettings


@lru_cache
def _client() -> AsyncOpenAI:
    s = get_settings()
    if not s.llm_api_key:
        raise ModelNotConfigured("No model API key. Set DEEPSEEK_API_KEY (or LLM_API_KEY) in backend/.env.")
    return AsyncOpenAI(base_url=s.llm_base_url, api_key=s.llm_api_key, timeout=60, max_retries=2)


def _thinking(enabled: bool) -> dict:
    """DeepSeek turns thinking on by default; other providers ignore or reject the field."""
    if get_settings().llm_provider != "deepseek":
        return {}
    return {"thinking": {"type": "enabled" if enabled else "disabled"}}


def get_model(role: Role) -> RoleModel:
    s = get_settings()
    name = {
        "chat": s.llm_model_chat,
        "guard": s.llm_model_guard,
        "quiz": s.llm_model_chat,
        "reasoning": s.llm_model_reasoning,
    }[role]
    model = OpenAIChatCompletionsModel(model=name, openai_client=_client())

    if role == "guard":
        # Classifiers: short, deterministic, JSON only.
        settings = ModelSettings(
            temperature=0,
            max_tokens=200,
            extra_body={**_thinking(False), "response_format": {"type": "json_object"}},
        )
    elif role == "reasoning":
        settings = ModelSettings(max_tokens=s.nova_max_answer_tokens * 3, extra_body=_thinking(True))
    else:
        settings = ModelSettings(temperature=0.4, max_tokens=s.nova_max_answer_tokens, extra_body=_thinking(False))
    return RoleModel(model=model, settings=settings)
