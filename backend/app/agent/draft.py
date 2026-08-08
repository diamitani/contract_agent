"""Drafting engine — generates complete contracts using deterministic templates + latent AI fusion."""

from __future__ import annotations

import json
from typing import Any

from . import library_index
from . import safety as agent_safety
from . import output as agent_output
from .llm import compose_system_prompt, call_llm

# Fallback contracts generated without AI — used when all LLM providers are down
FALLBACK_CLAUSES = {
    "influencer-content-creator-agreement": [
        "1. SPONSORSHIP: Sponsor agrees to provide Sponsored Goods to Influencer for display through agreed channels.",
        "2. TERM: This Agreement begins on the Effective Date and continues until the Termination Date, unless earlier terminated.",
        "3. EXCLUSIVITY: No exclusivity — both Parties are free to work with others.",
        "4. PAYMENT: Sponsor agrees to pay Influencer the agreed amount per the schedule.",
        "5. INTELLECTUAL PROPERTY: Each Party retains ownership of its own IP. Limited, revocable licenses granted for the sponsorship.",
        "6. FTC RULES: Influencer agrees to comply with FTC disclosure requirements including material connection disclosure.",
        "7. INDEMNIFICATION: Sponsor shall defend and indemnify Influencer against claims arising from Sponsor's IP or breach.",
        "8. GOVERNING LAW: Governed by the laws of the state specified.",
        "9. ENTIRE AGREEMENT: This Agreement is the entire understanding between the Parties.",
    ],
    "production-agreement": [
        "1. PRODUCTION SERVICES: Producer will provide the Production Services described below to Client.",
        "2. FEES: Client agrees to pay Producer a fixed fee of the amount specified.",
        "3. INTELLECTUAL PROPERTY: Work shall be considered work-made-for-hire. Client owns all rights upon payment in full.",
        "4. WARRANTIES: Producer warrants professional, workmanlike performance and original work.",
        "5. LIMITATION OF LIABILITY: Liability limited to fees paid.",
        "6. TERMINATION: Either party may terminate for material breach with 14 days' written notice.",
        "7. GOVERNING LAW: Governed by the laws of the state specified.",
        "8. ENTIRE AGREEMENT: This Agreement is the entire understanding between the Parties.",
    ],
}


def generate_contract(
    template_slug: str,
    fields: dict[str, Any],
    chat_input: str | None = None,
    user_is_artist: bool = True,
) -> dict[str, Any]:
    """Generate a complete contract using the deterministic template + latent AI.

    Args:
        template_slug: The YAML record ID (e.g., "production-agreement")
        fields: User-provided field values (name, date, amount, etc.)
        chat_input: Optional free-text instructions from the user
        user_is_artist: Whether the user is the artist (affects protective defaults)

    Returns:
        dict with content, model_used, template_name, deliverables
    """
    # --- DETERMINISTIC LAYER ---
    template_meta = library_index.get_template(template_slug)
    if not template_meta:
        return {
            "content": _generic_fallback(template_slug, fields),
            "model_used": "fallback",
            "template_name": template_slug.replace("-", " ").title(),
            "note": f"Template '{template_slug}' not found in library — using generic fallback",
        }

    template_text = library_index.load_template_text(template_slug) or ""
    questionnaire_text = library_index.load_questionnaire(template_slug) or ""

    # Build user prompt with all field data
    user_prompt_parts = [
        f"Draft a complete {template_meta['title']} using the template below as your base.",
        "",
        "## User-Provided Fields",
        json.dumps(fields, indent=2),
    ]

    if chat_input:
        user_prompt_parts.extend([
            "",
            "## Additional User Instructions",
            chat_input,
        ])

    user_prompt_parts.extend([
        "",
        "## Requirements",
        "- Produce the COMPLETE contract — every section fully written out.",
        "- Do NOT abbreviate, summarize, or skip sections.",
        "- Replace ALL placeholders with the values provided.",
        "- If a value wasn't provided, use a reasonable default (not [BLANK]).",
        "- Include the attorney-review notice at the end.",
        "- Format with clear section numbering and professional contract layout.",
    ])

    user_prompt = "\n".join(user_prompt_parts)

    # --- LATENT LAYER (AI with structured context) ---
    system_prompt = compose_system_prompt(
        template_text=template_text,
        template_metadata=template_meta,
        questionnaire_text=questionnaire_text,
        mode="draft",
        user_is_artist=user_is_artist,
    )

    model_used = "unknown"
    content = ""

    try:
        content = call_llm(system_prompt, user_prompt, max_tokens=8000, temperature=0.3)
        model_used = "ai"
    except Exception as e:
        # Fallback: generate from template structure without AI
        content = _fallback_contract(template_slug, fields, template_meta, chat_input)
        model_used = "fallback-template"
        print(f"[draft] LLM unavailable, using template fallback: {e}")

    # --- POST-PROCESSING ---
    # Strip any remaining [PLACEHOLDER] patterns
    import re
    content = re.sub(r'\[(BLANK|TO BE COMPLETED|INSERT|PLACEHOLDER)[^\]]*\]', '________', content)

    # Append attorney notice if not already present
    if "attorney" not in content.lower()[-500:] and "legal advice" not in content.lower()[-500:]:
        content += f"\n\n---\n\n{agent_safety.get_attorney_review_notice()}"

    # Generate deliverables
    deliverables = agent_output.build_all_deliverables(
        contract_content=content,
        template_name=template_meta["title"],
        fields=fields,
        template_slug=template_slug,
    )

    return {
        "content": content,
        "model_used": model_used,
        "template_name": template_meta["title"],
        "template_slug": template_slug,
        "deliverables": deliverables,
    }


def _fallback_contract(
    template_slug: str,
    fields: dict[str, Any],
    template_meta: dict[str, Any],
    chat_input: str | None = None,
) -> str:
    """Generate a contract from the template structure when AI is unavailable."""
    from datetime import datetime

    title = template_meta.get("title", template_slug.replace("-", " ").title())
    today = datetime.now().strftime("%B %d, %Y")

    lines = [
        f"{'='*70}",
        f"  {title.upper()}",
        f"  Generated by Artispreneur Contract Agent",
        f"  Date: {today}",
        f"{'='*70}",
        "",
        "THIS AGREEMENT is made and entered into as of the date set forth above,",
        "by and between the parties identified below.",
        "",
    ]

    # Render fields
    skip_keys = {"template_slug", "contract_type", "contract_name", "timestamp", "model"}
    for key, value in fields.items():
        if key in skip_keys:
            continue
        label = key.replace("_", " ").title()
        val = value if value else "________"
        lines.append(f"  {label}: {val}")

    # Use template-specific fallback clauses if available, otherwise generic
    clauses = FALLBACK_CLAUSES.get(template_slug)
    if clauses:
        lines.append("")
        lines.append("--- TERMS AND CONDITIONS ---")
        lines.append("")
        for clause in clauses:
            lines.append(clause)
            lines.append("")
    else:
        lines.extend([
            "",
            "--- TERMS AND CONDITIONS ---",
            "",
            "1. The parties agree to the terms set forth above.",
            "2. This agreement shall be governed by the laws of the state specified.",
            "3. Any disputes shall be resolved through binding arbitration.",
            "4. This agreement represents the entire understanding between the parties.",
            "5. No amendment shall be effective unless in writing signed by both parties.",
            "6. If any provision is held invalid, the remainder shall continue in effect.",
            "",
        ])

    if chat_input:
        lines.append(f"Additional context provided: {chat_input}")
        lines.append("")

    lines.extend([
        "",
        "--- DISCLAIMER ---",
        agent_safety.get_attorney_review_notice(),
        "",
        "--- END OF CONTRACT ---",
    ])

    return "\n".join(lines)


def _generic_fallback(template_slug: str, fields: dict[str, Any]) -> str:
    """Absolute last-resort generic contract when template isn't even in the library."""
    from datetime import datetime

    title = template_slug.replace("-", " ").title()
    today = datetime.now().strftime("%B %d, %Y")

    lines = [
        f"{'='*70}",
        f"  {title.upper()}",
        f"  Date: {today}",
        f"{'='*70}",
        "",
        "THIS AGREEMENT is made on the date above by and between:",
        "",
    ]

    for key, value in fields.items():
        if value:
            label = key.replace("_", " ").title()
            lines.append(f"  {label}: {value}")

    lines.extend([
        "",
        "The parties agree as follows:",
        "",
        "1. The terms set forth above are incorporated by reference.",
        "2. This agreement is governed by applicable law.",
        "3. Any disputes shall be resolved through mutual agreement or mediation.",
        "",
        f"Note: Template '{template_slug}' was not found in the Artispreneur Contracts Library.",
        "This is a generic fallback. For a proper contract, select a matching template.",
        "",
        agent_safety.get_attorney_review_notice(),
    ])

    return "\n".join(lines)