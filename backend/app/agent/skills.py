"""Skills registry: the checklists the agent runs, loaded from skills/<name>/SKILL.md.

A skill is not a separate agent. It is a written checklist the one agent follows
for part of a job. To add or change one, edit its SKILL.md; no code change needed
unless you add a new mode.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
SKILLS_DIR = os.path.join(HERE, "skills")

# The order each mode runs its skills in. Mirrors SOUL.md section 9.
MODE_SKILLS: dict[str, list[str]] = {
    "draft": ["intake-classifier", "agreement-generator", "clause-explainer", "legal-safety-gate"],
    "review": ["intake-classifier", "red-flag-auditor", "clause-explainer", "legal-safety-gate"],
    "explain": ["clause-explainer", "legal-safety-gate"],
}

MODES = tuple(MODE_SKILLS)


@dataclass
class Skill:
    name: str
    description: str
    modes: list[str]
    body: str
    applies_to: list[str] = field(default_factory=list)


_REGISTRY: dict[str, Skill] = {}


def _parse(path: str) -> Skill:
    with open(path, encoding="utf-8") as f:
        text = f.read()
    meta: dict = {}
    body = text
    if text.startswith("---"):
        _, front, body = text.split("---", 2)
        meta = yaml.safe_load(front) or {}
    name = meta.get("name") or os.path.basename(os.path.dirname(path))
    return Skill(
        name=name,
        description=meta.get("description", ""),
        modes=list(meta.get("modes", [])),
        applies_to=list(meta.get("applies_to", [])),
        body=body.strip(),
    )


def load_skills() -> dict[str, Skill]:
    """Load every skills/<name>/SKILL.md once and return them by name."""
    if not _REGISTRY:
        for entry in sorted(os.listdir(SKILLS_DIR)):
            path = os.path.join(SKILLS_DIR, entry, "SKILL.md")
            if os.path.isfile(path):
                skill = _parse(path)
                _REGISTRY[skill.name] = skill
    return _REGISTRY


def get_skill(name: str) -> Skill | None:
    return load_skills().get(name)


def skills_for(mode: str, template_slug: str | None = None) -> list[Skill]:
    """The skills a mode runs, in order. Split templates add split-calculator before the gate."""
    registry = load_skills()
    names = list(MODE_SKILLS.get(mode, MODE_SKILLS["draft"]))
    splitter = registry.get("split-calculator")
    if splitter and template_slug and template_slug in splitter.applies_to and mode != "explain":
        names.insert(names.index("legal-safety-gate"), "split-calculator")
    return [registry[n] for n in names if n in registry]
