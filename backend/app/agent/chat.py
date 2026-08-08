"""Conversational agent — the main chat interface for the Artispreneur Contract Agent.

This handles free-form conversation and routes to the right mode (intake, draft, 
review, explain, negotiate) based on what the user is asking.
"""

from __future__ import annotations

import json
from typing import Any

from . import library_index
from . import intake
from . import safety as agent_safety
from .llm import compose_system_prompt, call_llm, call_llm_chat


def agent_chat(
    message: str,
    history: list[dict[str, str]] | None = None,
    context: dict[str, Any] | None = None,
    user_is_artist: bool = True,
) -> dict[str, Any]:
    """Main conversational entry point. Routes to the right mode based on message content.

    Args:
        message: The user's current message
        history: Previous conversation turns [{"role": "user"|"assistant", "content": "..."}]
        context: Additional context (current template, fields, etc.)
        user_is_artist: Whether the user is the artist

    Returns:
        dict with reply, mode, suggested_template, extracted_fields, contract_ready
    """
    history = history or []
    context = context or {}

    # Check for denied behaviors
    denied = agent_safety.is_denied_request(message)
    if denied:
        return {
            "reply": f"I can't help with that. The request appears to involve {denied}, which I'm not able to assist with. If you have a legitimate contract need, I'm happy to help with drafting, reviewing, or explaining music-business agreements.",
            "mode": "blocked",
            "suggested_template": None,
            "extracted_fields": {},
            "contract_ready": False,
        }

    # --- DETERMINISTIC: Classify the request ---
    classification = intake.classify_request(message)
    request_type = classification["request_type"]
    matched_template = classification.get("matched_template")
    confidence = classification.get("confidence", "missing")

    # Extract basic deal terms deterministically
    deal_terms = intake.extract_deal_terms(message)

    # Build context for the AI
    template_meta = library_index.get_template(matched_template) if matched_template else None
    template_text = ""
    questionnaire_text = ""

    if template_meta:
        template_text = library_index.load_template_text(matched_template) or ""
        questionnaire_text = library_index.load_questionnaire(matched_template) or ""

    # --- LATENT: Generate the conversational response ---
    mode = _map_request_to_mode(request_type, context)
    system_prompt = compose_system_prompt(
        template_text=template_text,
        template_metadata=template_meta,
        questionnaire_text=questionnaire_text,
        mode=mode,
        user_is_artist=user_is_artist,
    )

    # Build the messages array for chat
    messages = history.copy()
    messages.append({"role": "user", "content": message})

    # Add context as a system-level note
    context_note = ""
    if context:
        context_note = f"\n\n[Context: The user is currently working with template '{context.get('template_slug', 'none')}', and has filled in these fields: {json.dumps(context.get('fields', {}), indent=2)}]"

    if matched_template:
        context_note += f"\n[Template matched: {matched_template} ({classification.get('template_name', '')}) — confidence: {confidence}]"

    if deal_terms:
        context_note += f"\n[Deterministically extracted: {json.dumps(deal_terms)}]"

    user_prompt = f"{message}{context_note}"

    try:
        reply = call_llm(system_prompt, user_prompt, max_tokens=2000, temperature=0.7)
    except Exception as e:
        reply = _fallback_chat(message, classification, deal_terms)

    # Determine if we're ready to generate a contract
    contract_ready = (
        matched_template is not None
        and confidence in ("keyword_match", "exact_match")
        and request_type == "draft"
        and len(deal_terms.get("parties_detected", [])) >= 2
    )

    return {
        "reply": reply,
        "mode": mode,
        "request_type": request_type,
        "suggested_template": matched_template,
        "template_name": classification.get("template_name"),
        "confidence": confidence,
        "extracted_fields": deal_terms,
        "contract_ready": contract_ready,
        "adjacent_note": classification.get("adjacent_note"),
    }


def _map_request_to_mode(request_type: str, context: dict[str, Any]) -> str:
    """Map the classified request type to an LLM mode."""
    if context.get("review_active"):
        return "review"
    if context.get("explain_active"):
        return "explain"
    if context.get("negotiate_active"):
        return "negotiate"
    mapping = {
        "draft": "draft",
        "review": "review",
        "explain": "explain",
        "negotiate": "negotiate",
        "informal": "draft",
    }
    return mapping.get(request_type, "draft")


def _fallback_chat(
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