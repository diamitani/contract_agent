"""Contract review engine — analyzes contracts and flags risk with Green/Yellow/Red ratings."""

from __future__ import annotations

from typing import Any

from . import safety as agent_safety
from .llm import compose_system_prompt, call_llm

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
    """Review a third-party contract and flag risks.

    Args:
        contract_text: The full text of the contract to review
        user_is_artist: Whether the user is the artist (affects perspective)

    Returns:
        dict with risk_flags, overall_risk, recommendations, attorney_review_recommended
    """
    # --- DETERMINISTIC LAYER: Fast pattern-based risk scan ---
    deterministic_flags = _scan_risk_patterns(contract_text)

    # --- LATENT LAYER: AI-powered in-depth review ---
    system_prompt = compose_system_prompt(
        mode="review",
        user_is_artist=user_is_artist,
    )

    user_prompt = f"""Review the following contract on behalf of the {'artist' if user_is_artist else 'user'}.

Analyze every section for risk. For each issue found, provide:

1. **Section/Clause**: What part of the contract
2. **What it says**: The legal language, simplified
3. **Risk Level**: GREEN (standard/fair), YELLOW (needs attention), RED (high risk)
4. **Why it matters**: Practical impact on the {'artist' if user_is_artist else 'user'}
5. **What to ask for**: Specific replacement language or negotiation strategy

Focus on: ownership/rights, payment/royalties, exclusivity, term/termination,
indemnification, dispute resolution, and creative control.

After your analysis, summarize with an overall risk assessment (GREEN/YELLOW/RED)
and whether attorney review is recommended.

--- CONTRACT TEXT ---
{contract_text[:12000]}
--- END CONTRACT TEXT ---"""

    ai_flags: list[dict[str, Any]] = []
    ai_recommendation = ""
    try:
        ai_response = call_llm(system_prompt, user_prompt, max_tokens=4000, temperature=0.3)
        ai_recommendation = ai_response
    except Exception as e:
        print(f"[review] AI unavailable, using pattern-based review only: {e}")

    # Merge deterministic and AI findings
    all_flags = deterministic_flags.copy()

    # Determine overall risk
    red_count = sum(1 for f in all_flags if f["severity"] == "RED")
    yellow_count = sum(1 for f in all_flags if f["severity"] == "YELLOW")

    if red_count >= 2:
        overall_risk = "RED"
    elif red_count >= 1 or yellow_count >= 3:
        overall_risk = "YELLOW"
    elif yellow_count >= 1:
        overall_risk = "YELLOW"
    else:
        overall_risk = "GREEN"

    attorney_recommended = overall_risk in ("RED", "YELLOW") or red_count > 0

    return {
        "risk_flags": all_flags,
        "overall_risk": overall_risk,
        "red_count": red_count,
        "yellow_count": yellow_count,
        "green_count": sum(1 for f in all_flags if f["severity"] == "GREEN"),
        "attorney_review_recommended": attorney_recommended,
        "ai_analysis": ai_recommendation,
        "summary": _build_summary(all_flags, overall_risk, attorney_recommended),
    }


def _scan_risk_patterns(text: str) -> list[dict[str, Any]]:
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


def _build_summary(flags: list[dict[str, Any]], overall: str, attorney_needed: bool) -> str:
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
    """Explain a specific clause in plain English at a 12-year-old reading level.

    Args:
        clause_text: The clause text to explain
        user_is_artist: Perspective for the explanation

    Returns:
        dict with explanation fields
    """
    system_prompt = compose_system_prompt(
        mode="explain",
        user_is_artist=user_is_artist,
    )

    user_prompt = f"""Explain the following contract clause in plain English.
    
Explain it like you would to a smart 12-year-old. Use simple words and short sentences.
If the clause is risky for the {'artist' if user_is_artist else 'user'}, say so. If it's
standard and fair, say that too.

Format your response as:

1. **What it says** (the legal language, simplified)
2. **What it means for you** (practical impact)
3. **Should you worry?** (GREEN/YELLOW/RED with honest assessment)
4. **What you can ask for** (if changes would help)

--- CLAUSE TEXT ---
{clause_text}
--- END CLAUSE TEXT ---"""

    try:
        explanation = call_llm(system_prompt, user_prompt, max_tokens=2000, temperature=0.5)
        return {
            "clause": clause_text,
            "explanation": explanation,
            "model_used": "ai",
        }
    except Exception as e:
        # Fallback: pattern-based explanation
        return {
            "clause": clause_text,
            "explanation": _fallback_explain(clause_text),
            "model_used": "fallback",
            "note": f"AI unavailable: {e}",
        }


def _fallback_explain(clause_text: str) -> str:
    """Basic pattern-based clause explanation when AI is unavailable."""
    flags = _scan_risk_patterns(clause_text)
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