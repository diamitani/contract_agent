"""Deterministic contract library index — loads YAML records and provides routing/template matching."""

from __future__ import annotations

import os
import glob
from typing import Any

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
YAML_DIR = os.path.join(HERE, "contracts")
TEMPLATES_DIR = os.path.join(HERE, "templates")
QUESTIONNAIRES_DIR = os.path.join(HERE, "questionnaires")

RECORDS: list[dict[str, Any]] = []
TEMPLATES_BY_SLUG: dict[str, dict[str, Any]] = {}
_loaded = False


CATEGORY_LABELS = {
    "management_and_booking": "Management & Booking",
    "recording_and_production": "Recording & Production",
    "songwriting_and_publishing": "Songwriting & Publishing",
    "licensing": "Licensing",
    "live_performance_and_venue": "Live Performance & Venue",
    "brand_and_content": "Brand & Content",
    "release_forms": "Release Forms",
    "business_formation": "Business Formation",
    "protective_and_general": "Protective & General",
}

ADJACENT_TEMPLATES = {
    "independent label services agreement": None,
    "music publishing administration agreement": None,
    "co-publishing agreement": None,
    "featured artist agreement": None,
    "vocalist/session musician agreement": "independent-contractor-agreement + talent-producer-agreement",
    "music video production agreement": "production-agreement + videographer-photographer-release",
    "tour support agreement": None,
    "public relations agreement": "independent-contractor-agreement",
    "marketing services agreement": "independent-contractor-agreement",
    "social-media management agreement": "independent-contractor-agreement",
    "catalog sale or acquisition term sheet": None,
    "catalog administration agreement": None,
    "artist name, likeness, and publicity release (long-form)": "talent-likeness-release-form",
    "cease-and-desist or demand-letter draft": None,
}


def _load_library() -> None:
    global RECORDS, TEMPLATES_BY_SLUG, _loaded
    if _loaded:
        return

    yaml_files = sorted(glob.glob(os.path.join(YAML_DIR, "*.yaml")))
    for path in yaml_files:
        with open(path, encoding="utf-8") as f:
            record = yaml.safe_load(f)
        RECORDS.append(record)
        TEMPLATES_BY_SLUG[record["id"]] = record

    RECORDS.sort(key=lambda r: r["title"])
    _loaded = True


def get_all_templates() -> list[dict[str, Any]]:
    """Return all template records with metadata for frontend listing."""
    _load_library()
    result = []
    for r in RECORDS:
        result.append({
            "id": r["id"],
            "slug": r["id"],
            "title": r["title"],
            "category": CATEGORY_LABELS.get(r["category"], r["category"]),
            "category_key": r["category"],
            "status": r["status"],
            "rights_affected": r.get("rights_affected", []),
            "parties": r.get("parties", []),
            "risk_flags": r.get("risk_flags", []),
            "intake_questions": r.get("intake_questions", []),
            "template_file": r.get("template_file", ""),
            "questionnaire_file": r.get("questionnaire_file", ""),
        })
    return result


def get_template(slug: str) -> dict[str, Any] | None:
    """Get a single template record by slug."""
    _load_library()
    record = TEMPLATES_BY_SLUG.get(slug)
    if not record:
        return None
    return {
        "id": record["id"],
        "slug": record["id"],
        "title": record["title"],
        "category": CATEGORY_LABELS.get(record["category"], record["category"]),
        "category_key": record["category"],
        "status": record["status"],
        "rights_affected": record.get("rights_affected", []),
        "parties": record.get("parties", []),
        "money_fields": record.get("money_fields", []),
        "rights_grant_notes": record.get("rights_grant_notes", ""),
        "control_fields": record.get("control_fields", []),
        "risk_flags": record.get("risk_flags", []),
        "intake_questions": record.get("intake_questions", []),
        "template_file": record.get("template_file", ""),
        "questionnaire_file": record.get("questionnaire_file", ""),
    }


def load_template_text(slug: str) -> str | None:
    """Load the raw .md template file for a given contract slug."""
    _load_library()
    record = TEMPLATES_BY_SLUG.get(slug)
    if not record:
        return None
    tmpl_file = record.get("template_file", "")
    if not tmpl_file:
        return None
    path = os.path.join(TEMPLATES_DIR, tmpl_file)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        return f.read()


def load_questionnaire(slug: str) -> str | None:
    """Load the raw questionnaire .md file for a given contract slug."""
    _load_library()
    record = TEMPLATES_BY_SLUG.get(slug)
    if not record:
        return None
    qf = record.get("questionnaire_file", "")
    if not qf:
        return None
    path = os.path.join(QUESTIONNAIRES_DIR, qf)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        return f.read()


def get_adjacent_template(query: str) -> str | None:
    """For missing template types, return the closest adjacent template slug."""
    query_lower = query.lower().strip()
    for name, adjacent in ADJACENT_TEMPLATES.items():
        if name in query_lower or query_lower in name:
            if adjacent and "+" in adjacent:
                # Return the first template in an adaptation pair
                return adjacent.split("+")[0].strip()
            return adjacent
    return None


def generate_index_markdown() -> str:
    """Generate the human-readable index markdown from YAML records."""
    _load_library()
    from collections import defaultdict
    by_cat = defaultdict(list)
    for r in RECORDS:
        by_cat[r["category"]].append(r)

    cat_order = list(CATEGORY_LABELS.keys())
    for cat in by_cat:
        by_cat[cat].sort(key=lambda r: r["title"])

    status_labels = {
        "sourced": "Sourced from Artispreneur upload set",
        "original": "Original Artispreneur-framework document",
        "adapted": "Adapted from a nearby library template",
    }

    lines = [
        "# Artispreneur Contracts Library — Index",
        "",
        "**Generated file.** This table is generated from YAML records in `contracts/*.yaml`.",
        "",
        f"## In the library ({len(RECORDS)} templates)",
        "",
    ]

    n = 1
    for cat in cat_order:
        rows = by_cat.get(cat, [])
        if not rows:
            continue
        lines.append(f"### {CATEGORY_LABELS[cat]}")
        lines.append("")
        lines.append("| # | Contract Type | Status | Rights Affected | Template | Questionnaire |")
        lines.append("|---|---|---|---|---|---|")
        for r in rows:
            rights = ", ".join(r.get("rights_affected", []))
            status = status_labels.get(r.get("status", "sourced"), r.get("status", ""))
            lines.append(
                f"| {n} | {r['title']} | {status} | {rights} | "
                f"`templates/{r.get('template_file', '')}` | "
                f"`questionnaires/{r.get('questionnaire_file', '')}` |"
            )
            n += 1
        lines.append("")

    lines.append("## Not in the library — use Missing Template Mode")
    lines.append("")
    for name, adapt in ADJACENT_TEMPLATES.items():
        if adapt:
            lines.append(f"- {name} (adapt from `{adapt}`)")
        else:
            lines.append(f"- {name}")
    lines.append("")

    return "\n".join(lines) + "\n"


def count_templates() -> int:
    _load_library()
    return len(RECORDS)