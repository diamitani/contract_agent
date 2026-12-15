"""Deterministic split check: each pool (publishing, master) must total exactly 100.00%.

The model never decides whether splits add up; this code does, and its answer is
handed to the model and to the safety gate.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

SPLIT_TEMPLATES = {
    "split-sheet",
    "songwriter-split-sheet",
    "songwriter-collaboration-agreement",
    "producer-royalties-agreement",
}


def _to_decimal(value: Any) -> Decimal | None:
    try:
        return Decimal(str(value).strip().rstrip("%"))
    except (InvalidOperation, ValueError):
        return None


def check_splits(fields: dict[str, Any], percentages_in_text: list[str] | None = None) -> dict[str, Any] | None:
    """Check split totals.

    Structured input wins: fields["splits"] = [{"name": "A", "share": 50, "pool": "publishing"}, ...].
    Otherwise, percentages found in the artist's message are treated as one pool.
    Returns None when there is nothing to check.
    """
    rows = fields.get("splits") if isinstance(fields.get("splits"), list) else None
    pools: dict[str, Decimal] = {}
    lines: list[str] = []
    source = "fields"

    if rows:
        for row in rows:
            if not isinstance(row, dict):
                continue
            share = _to_decimal(row.get("share", row.get("percent")))
            if share is None:
                continue
            pool = str(row.get("pool") or "publishing").lower()
            pools[pool] = pools.get(pool, Decimal("0")) + share
            lines.append(f"{row.get('name', 'Unnamed')}: {share}% ({pool})")
    elif percentages_in_text:
        source = "message"
        for pct in percentages_in_text:
            share = _to_decimal(pct)
            if share is not None:
                pools["publishing"] = pools.get("publishing", Decimal("0")) + share
                lines.append(f"{share}%")
    else:
        return None

    if not pools:
        return None

    totals = {pool: f"{total.quantize(Decimal('0.01'))}" for pool, total in pools.items()}
    bad = {pool: total for pool, total in pools.items() if total != Decimal("100")}
    if bad:
        gaps = ", ".join(f"{pool} totals {totals[pool]}%" for pool in bad)
        message = f"Splits do not add up: {gaps}. Each pool must total exactly 100.00%."
    else:
        message = "Every pool totals exactly 100.00%."

    return {
        "ok": not bad,
        "source": source,
        "totals": totals,
        "math": lines,
        "message": message,
    }
