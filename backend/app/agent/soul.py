"""Agent soul: who the Contract Agent is and how it thinks.

The words live in SOUL.md next to this file. This module only loads them, so the
agent's identity has one source of truth that a non-programmer can edit.
"""

from __future__ import annotations

import os

HERE = os.path.dirname(os.path.abspath(__file__))
SOUL_PATH = os.path.join(HERE, "SOUL.md")

AGENT_NAME = "Artispreneur Contract Agent"


def load_soul() -> str:
    """Return SOUL.md without its first heading line (the title is for humans)."""
    with open(SOUL_PATH, encoding="utf-8") as f:
        text = f.read()
    lines = text.splitlines()
    if lines and lines[0].startswith("# "):
        lines = lines[1:]
    return "\n".join(lines).strip()


# Loaded once at import. The whole agent reads from here.
AGENT_SOUL = load_soul()

# Kept for callers that list what a finished agreement covers (output.py, tests).
COMPLETENESS_CHECKLIST = [
    "Title and effective date",
    "Parties and legal capacity",
    "Background/recitals where useful",
    "Clear definitions",
    "Scope of services, project, or rights",
    "Deliverables and timelines",
    "Payment, royalties, expenses, accounting, and audit rights",
    "Ownership and intellectual-property provisions",
    "Credits and metadata",
    "License scope, if applicable",
    "Representations and warranties",
    "Approvals and creative control",
    "Confidentiality, where needed",
    "Term, renewal, termination, and post-termination rights",
    "Indemnification and liability allocation",
    "Assignment and subcontracting rules",
    "Notices",
    "Governing law and dispute resolution",
    "Entire agreement, amendments, severability, waiver, counterparts, e-signature language",
    "Signature blocks for every party",
    "Exhibits/schedules for songs, splits, deliverables, payment schedules, project-specific details",
]
