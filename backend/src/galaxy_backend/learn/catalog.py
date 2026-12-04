"""The course catalogue: levels, modules, lessons, quizzes and badges, read from YAML in backend/content.

Content is code: it lives in the repo, is reviewed in pull requests, and is loaded once at startup.
The database only stores what learners do (progress, attempts, XP, badges), keyed by these slugs.

  content/curriculum/curriculum.yaml     levels > modules > lesson outlines, special badges, XP values
  content/curriculum/lessons/<slug>.yaml  a written lesson: hook, cards, explore task, quiz, recap, sources

An outline lesson without a lesson file is listed as "coming soon".
"""

from __future__ import annotations

import random
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field, model_validator

from ..config import BACKEND_DIR

CONTENT_DIR = BACKEND_DIR / "content" / "curriculum"

SceneCommand = dict[str, Any]  # same shapes as Nova's: fly_to / set_time / reset_view


class Source(BaseModel):
    title: str
    url: str


class Card(BaseModel):
    title: str
    body: str
    scene: list[SceneCommand] = []


class Hook(BaseModel):
    caption: str
    scene: list[SceneCommand] = []


class Explore(BaseModel):
    task: str
    hint: str = ""
    # Graded from the explorer's camera: {type: focus, target: <scene object>}.
    goal: dict[str, str] | None = None
    scene: list[SceneCommand] = []


class Question(BaseModel):
    id: str
    kind: Literal["choice", "truefalse", "order", "estimate"]
    prompt: str
    options: list[str] = []  # choice: answers; order: items listed in the CORRECT order (served shuffled)
    answer: int | bool | float | None = None  # choice: index; truefalse: bool; estimate: number
    tolerance: float = 0.25  # estimate: accepted relative error
    min: float = 0
    max: float = 100
    step: float = 1
    unit: str = ""
    explanation: str

    @model_validator(mode="after")
    def _check(self) -> Question:
        if self.kind == "choice" and not (isinstance(self.answer, int) and 0 <= self.answer < len(self.options)):
            raise ValueError(f"{self.id}: choice answer must index options")
        if self.kind == "truefalse" and not isinstance(self.answer, bool):
            raise ValueError(f"{self.id}: truefalse answer must be true/false")
        if self.kind == "order" and len(self.options) < 3:
            raise ValueError(f"{self.id}: order needs at least 3 items")
        if self.kind == "estimate" and not isinstance(self.answer, (int, float)):
            raise ValueError(f"{self.id}: estimate needs a numeric answer")
        return self

    def public(self, seed: str) -> dict:
        """What the browser gets: never the answer."""
        out: dict[str, Any] = {"id": self.id, "kind": self.kind, "prompt": self.prompt}
        if self.kind == "choice":
            out["options"] = self.options
        elif self.kind == "order":
            items = self.options[:]
            rng = random.Random(f"{seed}:{self.id}")
            while items == self.options:
                rng.shuffle(items)
            out["options"] = items
        elif self.kind == "estimate":
            out.update(min=self.min, max=self.max, step=self.step, unit=self.unit)
        return out

    def grade(self, given: Any) -> bool:
        try:
            if self.kind == "choice":
                return int(given) == self.answer
            if self.kind == "truefalse":
                return bool(given) is self.answer and isinstance(given, bool)
            if self.kind == "order":
                return [str(x) for x in given] == self.options
            if self.kind == "estimate":
                value, target = float(given), float(self.answer)  # type: ignore[arg-type]
                return abs(value - target) <= abs(target) * self.tolerance
        except (TypeError, ValueError):
            return False
        return False

    def correct_answer(self) -> Any:
        if self.kind == "choice":
            return self.answer
        if self.kind == "order":
            return self.options
        return self.answer


class LessonContent(BaseModel):
    slug: str
    hook: Hook
    cards: list[Card] = Field(min_length=2)
    explore: Explore
    quiz: list[Question] = Field(min_length=3)
    recap: list[str] = Field(min_length=3, max_length=3)
    sources: list[Source] = Field(min_length=1)
    ask_nova: list[str] = []


class LessonOutline(BaseModel):
    slug: str
    title: str
    summary: str
    minutes: int = 10


class BadgeDef(BaseModel):
    slug: str
    name: str
    description: str = ""
    icon: str = "award"
    kind: Literal["module", "level", "special"] = "special"
    # module: {type: module, module}; level: {type: level, level}; lessons: {count}; perfect: {count};
    # streak: {days}; planets: {count}; moons: {count}; nova: {count}; soon: not earnable yet.
    rule: dict[str, Any] = {}
    xp: int = 0


class Module(BaseModel):
    slug: str
    title: str
    scenes: str = ""
    badge: BadgeDef
    lessons: list[LessonOutline]


class Level(BaseModel):
    slug: str
    title: str
    tagline: str
    audience: str
    scale: str
    modules: list[Module]


class XP(BaseModel):
    lesson: int = 20
    quiz_pass: int = 30
    perfect: int = 20
    module: int = 100
    level: int = 300
    streak_day: int = 10
    discovery: int = 5


class Curriculum(BaseModel):
    preview_lesson: str
    pass_score: float = 0.7
    xp: XP = XP()
    levels: list[Level]
    special_badges: list[BadgeDef]

    # filled by load()
    contents: dict[str, LessonContent] = {}

    @model_validator(mode="after")
    def _index(self) -> Curriculum:
        slugs = [l.slug for lv in self.levels for m in lv.modules for l in m.lessons]
        if len(slugs) != len(set(slugs)):
            raise ValueError("duplicate lesson slugs")
        if self.preview_lesson not in slugs:
            raise ValueError("preview_lesson is not in the outline")
        return self

    # ----- lookups -----

    def lessons(self) -> list[tuple[Level, Module, LessonOutline]]:
        return [(lv, m, l) for lv in self.levels for m in lv.modules for l in m.lessons]

    def find(self, slug: str) -> tuple[Level, Module, LessonOutline] | None:
        return next((t for t in self.lessons() if t[2].slug == slug), None)

    def available(self, slug: str) -> bool:
        return slug in self.contents

    def badges(self) -> list[BadgeDef]:
        out = []
        for lv in self.levels:
            out += [m.badge for m in lv.modules]
        out += [b for b in self.special_badges if b.kind == "level"]
        out += [b for b in self.special_badges if b.kind == "special"]
        return out

    def badge(self, slug: str) -> BadgeDef | None:
        return next((b for b in self.badges() if b.slug == slug), None)


def load(directory: Path = CONTENT_DIR) -> Curriculum:
    raw = yaml.safe_load((directory / "curriculum.yaml").read_text())
    for lv in raw["levels"]:
        for m in lv["modules"]:
            m["badge"] = {**m["badge"], "kind": "module", "rule": {"type": "module", "module": m["slug"]}}
    cur = Curriculum.model_validate(raw)
    outline = {l.slug for _, _, l in cur.lessons()}
    for f in sorted((directory / "lessons").glob("*.yaml")):
        content = LessonContent.model_validate(yaml.safe_load(f.read_text()))
        if content.slug != f.stem or content.slug not in outline:
            raise ValueError(f"{f.name}: slug must match the file name and an outline lesson")
        ids = [q.id for q in content.quiz]
        if len(ids) != len(set(ids)):
            raise ValueError(f"{f.name}: duplicate question ids")
        cur.contents[content.slug] = content
    if cur.preview_lesson not in cur.contents:
        raise ValueError("the preview lesson must be written")
    return cur


@lru_cache
def curriculum() -> Curriculum:
    return load()
