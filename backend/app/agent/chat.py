"""Chat worker: the conversational reply, as one more delivery of the same agent.

agent_chat() is a thin wrapper over the agent path (path.py) with deliver="chat",
so chat thinks exactly like drafting and review: same soul, same skills, same gate.
"""

from __future__ import annotations

from typing import Any

from . import safety as agent_safety


def agent_chat(
    message: str,
    history: list[dict[str, str]] | None = None,
    context: dict[str, Any] | None = None,
    user_is_artist: bool = True,
) -> dict[str, Any]:
    """Main conversational entry point. Returns the same keys as before plus next_action and receipt."""
    from . import path as agent_path

    result = agent_path.run(
        agent_path.AgentRequest(
            message=message,
            deliver="chat",
            history=history or [],
            context=context or {},
            user_is_artist=user_is_artist,
        )
    )
    terms = result["extracted_fields"]
    contract_ready = (
        result["template_slug"] is not None
        and result["confidence"] in ("keyword_match", "exact_match")
        and result["mode"] == "draft"
        and len(terms.get("parties_detected", [])) >= 2
    )
    return {
        "reply": result["output"],
        "mode": result["mode"],
        "request_type": result["request_type"],
        "suggested_template": result["template_slug"],
        "template_name": result["template_name"],
        "confidence": result["confidence"],
        "extracted_fields": terms,
        "contract_ready": contract_ready,
        "adjacent_note": result["adjacent_note"],
        "next_action": result["next_action"],
        "receipt": result["receipt"],
    }


def fallback_chat(
    message: str,
    classification: dict[str, Any],
    deal_terms: dict[str, Any],
) -> str:
    """Fallback chat response when AI is unavailable."""
    parts = []

    if classification["request_type"] == "draft":
        parts.append("I'd be happy to help you draft that contract.")

        if classification.get("matched_template"):
            parts.append(f"I'll use the **{classification['template_name']}** template as a starting point.")
        else:
            parts.append("Could you tell me more about the type of agreement you need? For example:")
            parts.append("- A **production agreement** with a producer?")
            parts.append("- An **artist management agreement**?")
            parts.append("- A **beat license** for a track?")
            parts.append("- A **booking agreement** for a show?")

    elif classification["request_type"] == "review":
        parts.append("I can review a contract for you. Please paste the text of the contract you'd like me to analyze, and I'll flag any risky provisions.")

    elif classification["request_type"] == "explain":
        parts.append("I can explain any contract clause in plain English. What specific clause or section would you like me to break down?")

    elif classification["request_type"] == "negotiate":
        parts.append("I can help you prepare negotiation points. What specific term in the contract are you concerned about?")

    else:
        parts.append("I'm your music contract assistant. I can help you:")
        parts.append("- **Draft** a new contract")
        parts.append("- **Review** an existing one for risks")
        parts.append("- **Explain** any clause in plain English")
        parts.append("- **Negotiate** better terms")
        parts.append("")
        parts.append("What would you like to work on?")

    # Add extracted terms info
    if deal_terms.get("parties_detected"):
        parts.append(f"\nI noticed these parties: {', '.join(deal_terms['parties_detected'])}")
    if deal_terms.get("amounts_found"):
        parts.append(f"I see these amounts: {', '.join(deal_terms['amounts_found'])}")

    parts.append(f"\n\n_{agent_safety.ATTORNEY_REVIEW_NOTICE[:150]}..._")

    return "\n".join(parts)

# Old private name, kept so nothing that imported it breaks.
_fallback_chat = fallback_chat
