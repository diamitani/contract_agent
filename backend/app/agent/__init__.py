"""Artispreneur Music Contract Agent — deterministic library + latent AI fusion.

This module is the main backend agent powering the entire contract system.
It has two intertwined layers:

- DETERMINISTIC: Template library (30 YAML records), intake classification,
  safety boundaries, artist-protective defaults, output formatting.
- LATENT: LLM calls injected with structured context from the deterministic layer.

Usage:
    from app.agent import classify_request, generate_contract, review_contract, chat

    # Classify what the user wants
    result = classify_request("I need a producer agreement for my new album")

    # Generate a contract
    contract = generate_contract("production-agreement", {"producer_name": "..."})

    # Review an existing contract
    review = review_contract("IN WITNESS WHEREOF...")

    # Chat conversationally
    reply = chat("What's a royalty point?", history=[])
"""

from .intake import classify_request, get_intake_questions, extract_deal_terms
from .draft import generate_contract
from .review import review_contract, explain_clause
from .library_index import (
    get_all_templates,
    get_template,
    load_template_text,
    load_questionnaire,
    count_templates,
    generate_index_markdown,
)
from .output import (
    build_deal_summary,
    build_assumptions,
    build_plain_english_guide,
    build_negotiation_notes,
    render_docx,
    build_all_deliverables,
)
from .safety import (
    get_attorney_review_notice,
    check_high_risk,
    is_denied_request,
)
from .chat import agent_chat

__all__ = [
    # Intake & classification
    "classify_request",
    "get_intake_questions",
    "extract_deal_terms",
    # Drafting
    "generate_contract",
    # Review & explanation
    "review_contract",
    "explain_clause",
    # Chat
    "agent_chat",
    # Library
    "get_all_templates",
    "get_template",
    "load_template_text",
    "load_questionnaire",
    "count_templates",
    "generate_index_markdown",
    # Output
    "build_deal_summary",
    "build_assumptions",
    "build_plain_english_guide",
    "build_negotiation_notes",
    "build_all_deliverables",
    "render_docx",
    # Safety
    "get_attorney_review_notice",
    "check_high_risk",
    "is_denied_request",
]