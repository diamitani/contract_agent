"""Review and explain workers: risk patterns, prompts and no-model fallbacks.

The runs themselves happen on the agent path (path.py); review_contract() and
explain_clause() are kept as wrappers so existing routes keep working.
"""

from __future__ import annotations

from typing import Any

from . import safety as agent_safety

# Fallback risk patterns for deterministic review when AI is unavailable
RISK_PATTERNS = [
    ("in perpetuity", "RED", "Perpetual grant — you never get the rights back. Ask for a defined term with reversion."),
    ("forever", "RED", "Perpetual grant — request a specific term instead."),
    ("irrevocable", "RED", "Irrevocable grant — once signed, you cannot undo this. Extremely risky."),
    ("work made for hire", "YELLOW", "Work-for-hire means you lose all ownership. Ensure compensation reflects this."),
    ("work-for-hire", "YELLOW", "Work-for-hire transfers all IP rights. Make sure the fee is worth giving up ownership."),
    ("assigns all right, title, and interest", "RED", "Full IP assignment — you are giving away all ownership. Negotiate a license instead if possible."),
    ("cross-collateraliz", "YELLOW", "Cross-collateralization — losses on one project can offset earnings on another. Push to remove."),
    ("net profit", "YELLOW", "'Net profits' is easily manipulated with accounting. Ask for 'net receipts' or a defined royalty base."),
    ("non-compete", "YELLOW", "Non-compete clause — limits your ability to work. Ensure it's narrow in scope, territory, and duration."),
    ("exclusive", "YELLOW", "Exclusivity provision — you're locked in. Ensure it's limited to a specific project and timeframe."),
    ("indemnif", "YELLOW", "Indemnification clause — you're promising to cover the other party's losses. Know what you're guaranteeing."),
    ("arbitration", "GREEN", "Arbitration clause — standard for music contracts. Check the location and who pays costs."),
    ("governing law", "GREEN", "Governing law — standard. Make sure it's your home state, not theirs."),
    ("severability", "GREEN", "Severability — standard. If one clause is invalid, the rest of the contract survives."),
    ("entire agreement", "GREEN", "Entire agreement clause — standard. Prevents claims about oral promises outside the contract."),
    ("force majeure", "GREEN", "Force majeure — standard. Excuses performance for events beyond control (natural disasters, etc.)."),
    ("no oral", "GREEN", "Standard clause preventing oral modifications."),
]


def review_contract(
    contract_text: str,
    user_is_artist: bool = True,
) -> dict[str, Any]:
    """Review a contract the artist was sent. A thin wrapper over the agent path (path.py).

    Returns the same keys as before (risk_flags, overall_risk, counts,
    attorney_review_recommended, ai_analysis, summary) plus open_items,
    next_action and receipt.
    """
    from . import path as agent_path

    result = agent_path.run(
        agent_path.AgentRequest(mode="review", contract_text=contract_text, user_is_artist=user_is_artist)
    )
    review = result.get("review") or {
        "risk_flags": [], "overall_risk": "GREEN", "red_count": 0, "yellow_count": 0, "green_count": 0,
        "attorney_review_recommended": False, "ai_analysis": "", "summary": result["output"],
    }
    return {**review, "next_action": result["next_action"], "receipt": result["receipt"]}


def review_user_prompt(contract_text: str, user_is_artist: bool = True) -> str:
    """The task message for one review run. The method lives in skills/red-flag-auditor."""
    who = "artist" if user_is_artist else "user"
    return f"""Review this contract for the {who}, following your skills in order.

--- CONTRACT TEXT ---
{contract_text[:12000]}
--- END CONTRACT TEXT ---"""


def scan_risk_patterns(text: str) -> list[dict[str, Any]]:
    """Deterministic pattern-based risk scan."""
    flags = []
    text_lower = text.lower()
    seen = set()

    for pattern, severity, explanation in RISK_PATTERNS:
        if pattern in text_lower and pattern not in seen:
            seen.add(pattern)
            flags.append({
                "severity": severity,
                "pattern": pattern,
                "explanation": explanation,
                "source": "deterministic",
            })

    return flags


def build_summary(flags: list[dict[str, Any]], overall: str, attorney_needed: bool) -> str:
    """Build a plain-English summary of the review."""
    red = [f for f in flags if f["severity"] == "RED"]
    yellow = [f for f in flags if f["severity"] == "YELLOW"]

    lines = [f"## Contract Review Summary — Overall Risk: {overall}", ""]

    if red:
        lines.append("### 🔴 High-Risk Issues")
        for f in red:
            lines.append(f"- **{f['pattern']}**: {f['explanation']}")
        lines.append("")

    if yellow:
        lines.append("### 🟡 Items Needing Attention")
        for f in yellow:
            lines.append(f"- **{f['pattern']}**: {f['explanation']}")
        lines.append("")

    if attorney_needed:
        lines.append("### ⚠️ Attorney Review Recommended")
        lines.append("This contract contains provisions that could create long-term rights and")
        lines.append("financial obligations. Have a licensed entertainment attorney review it")
        lines.append("before signing.")
        lines.append("")

    if not red and not yellow:
        lines.append("### ✅ No Major Issues Found")
        lines.append("This contract appears standard and fair. Still review carefully, and")
        lines.append("consider having an attorney look it over if it involves significant money.")
        lines.append("")

    return "\n".join(lines)


def explain_clause(
    clause_text: str,
    user_is_artist: bool = True,
) -> dict[str, Any]:
    """Explain a clause in plain English. A thin wrapper over the agent path (path.py)."""
    from . import path as agent_path

    result = agent_path.run(
        agent_path.AgentRequest(mode="explain", clause_text=clause_text, user_is_artist=user_is_artist)
    )
    return {
        "clause": clause_text,
        "explanation": result["output"],
        "model_used": result["model_used"],
        "next_action": result["next_action"],
        "receipt": result["receipt"],
    }


def explain_user_prompt(clause_text: str, user_is_artist: bool = True) -> str:
    """The task message for one explain run. The format lives in skills/clause-explainer."""
    who = "artist" if user_is_artist else "user"
    return f"""Explain this clause for the {who}, following the clause-explainer format.

--- CLAUSE TEXT ---
{clause_text}
--- END CLAUSE TEXT ---"""


def fallback_explain(clause_text: str) -> str:
    """Basic pattern-based clause explanation when AI is unavailable."""
    flags = scan_risk_patterns(clause_text)
    is_risky = any(f["severity"] in ("RED", "YELLOW") for f in flags)

    lines = [
        "1. **What it says**",
        f"   This clause says: \"{clause_text[:200]}...\"",
        "",
        "2. **What it means for you**",
    ]

    if flags:
        for f in flags:
            lines.append(f"   - {f['explanation']}")
    else:
        lines.append("   This appears to be a standard contract clause.")

    lines.extend([
        "",
        "3. **Should you worry?**",
        f"   {'🟡 YELLOW — pay attention to this' if is_risky else '🟢 GREEN — this seems standard'}",
        "",
        "4. **What you can ask for**",
        "   If you're unsure, ask the other party to explain why this clause is needed",
        "   and whether there's a simpler or fairer version available.",
        "",
        agent_safety.ATTORNEY_REVIEW_NOTICE,
    ])

    return "\n".join(lines)

# Old private names, kept so nothing that imported them breaks.
_scan_risk_patterns = scan_risk_patterns
_build_summary = build_summary
_fallback_explain = fallback_explain
