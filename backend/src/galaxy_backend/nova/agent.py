"""The Nova agent: one tutor agent with read-only tools and scene commands."""

from typing import Literal

from agents import Agent, RunContextWrapper, function_tool

from ..llm import get_model
from . import facts
from .guardrails import AnswerCollector, NovaContext, grounding_guardrail, topic_guardrail
from .prompts import LEVELS, NOVA_INSTRUCTIONS

MAX_SCENE_COMMANDS = 8
MAX_TURNS = 6  # model calls per answer, tool rounds included

PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]
# The explorer's followable moons (src/lib/moon-catalog.ts), by parent planet.
MOONS = {
    "moon": "earth", "phobos": "mars", "deimos": "mars",
    "io": "jupiter", "europa": "jupiter", "ganymede": "jupiter", "callisto": "jupiter",
    "mimas": "saturn", "enceladus": "saturn", "tethys": "saturn", "dione": "saturn", "rhea": "saturn",
    "titan": "saturn", "hyperion": "saturn", "iapetus": "saturn",
    "miranda": "uranus", "ariel": "uranus", "umbriel": "uranus", "titania": "uranus", "oberon": "uranus",
    "proteus": "neptune", "triton": "neptune", "nereid": "neptune",
}
SCENE_OBJECTS = ["sun", *PLANETS, *MOONS]
SPEEDS = ["real time", "1 min/s", "1 hour/s", "1 day/s", "1 week/s", "1 month/s", "1 year/s"]


def _queue(ctx: RunContextWrapper[NovaContext], command: dict) -> str | None:
    if len(ctx.context.commands) >= MAX_SCENE_COMMANDS:
        return "Scene command limit reached for this answer; continue with text only."
    ctx.context.commands.append(command)
    return None


@function_tool
def get_body_facts(ctx: RunContextWrapper[NovaContext], name: str) -> dict:
    """Exact reference numbers for the Sun, a planet, Pluto or Earth's Moon, or an astronomy constant
    (speed of light, astronomical unit, light-year, parsec, Milky Way diameter, Andromeda distance, age of the universe).

    Args:
        name: Body or constant, e.g. "jupiter", "moon", "sun", "light-year".
    """
    found = facts.lookup(name)
    if found is None:
        return {"error": f"No reference entry for {name!r}. Known: {', '.join(facts.known_names())}. "
                "If you are not sure of a number, say so instead of guessing."}
    ctx.context.retrieved.append(found)
    return found


@function_tool
def fly_to(ctx: RunContextWrapper[NovaContext], target: str) -> str:
    """Fly the 3D camera to an object in the solar system explorer and follow it.

    Args:
        target: One of the scene objects: sun, a planet (mercury..neptune) or a major moon (e.g. titan, europa, moon).
    """
    t = target.strip().lower().removeprefix("the ")
    if t not in SCENE_OBJECTS:
        return f"{target!r} is not in the scene. Available: {', '.join(SCENE_OBJECTS)}."
    command = {"type": "fly_to", "target": t}
    if t in MOONS:
        command["parent"] = MOONS[t]
    return _queue(ctx, command) or f"Camera is flying to {t}."


@function_tool
def set_time(ctx: RunContextWrapper[NovaContext], speed: Literal["real time", "1 min/s", "1 hour/s", "1 day/s", "1 week/s", "1 month/s", "1 year/s", "now", "pause"]) -> str:
    """Change the simulation clock so motion becomes visible, jump back to now, or pause.

    Args:
        speed: A time speed (e.g. "1 day/s" to watch moons orbit, "1 month/s" for planets), "now", or "pause".
    """
    return _queue(ctx, {"type": "set_time", "speed": speed}) or f"Time set to {speed}."


@function_tool
def reset_view(ctx: RunContextWrapper[NovaContext]) -> str:
    """Return the camera to the opening view of the whole solar system."""
    return _queue(ctx, {"type": "reset_view"}) or "View reset."


def build_nova(level: str, deep: bool = False, retry_note: str = "") -> Agent[NovaContext]:
    m = get_model("reasoning" if deep else "chat")
    instructions = NOVA_INSTRUCTIONS.format(level=LEVELS.get(level, LEVELS["stargazer"]))
    if deep:
        instructions += "\nThe learner asked for the full physics: you may go up to about 350 words and show the reasoning step by step."
    if retry_note:
        instructions += f"\nYour previous draft for this question was rejected by a reviewer: {retry_note}. Write a corrected answer."
    return Agent[NovaContext](
        name="Nova",
        instructions=instructions,
        model=m.model,
        model_settings=m.settings,
        tools=[get_body_facts, fly_to, set_time, reset_view],
        hooks=AnswerCollector(),
        # A regeneration answers the same, already-checked question: don't pay for the topic check twice.
        input_guardrails=[] if retry_note else [topic_guardrail],
        output_guardrails=[grounding_guardrail],
    )
