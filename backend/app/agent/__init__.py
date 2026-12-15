"""Artispreneur Contract Agent: one agent, one path, one soul.

    SOUL.md            who the agent is and how it thinks (plain English)
    skills/*/SKILL.md  the checklists it runs for each mode
    path.py            the single route every request walks:
                       listen -> plan -> check -> work -> gate -> deliver -> remember

Everything else here is a helper the path calls: the 30-template library
(library_index), intake classification (intake), the model layer (llm), the
safety rules (safety), split math (splits) and document output (output).

Usage:
    from app.agent import run, AgentRequest

    result = run(AgentRequest(message="Draft a split sheet for me and Jay, 50/50"))
    result["output"], result["open_items"], result["next_action"], result["receipt"]

The older entry points still work and now go through the same path:

    # Classify what the user wants
    result = classify_request("I need a producer agreement for my new album")

    # Generate a contract
    contract = generate_contract("production-agreement", {"producer_name": "..."})

    # Review an existing contract
    review = review_contract("IN WITNESS WHEREOF...")

    # Chat conversationally
    reply = agent_chat("What's a royalty point?", history=[])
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
from .path import run, AgentRequest, pick_mode
from .skills import load_skills, skills_for, MODE_SKILLS
from .soul import AGENT_NAME, AGENT_SOUL
from .splits import check_splits

__all__ = [
    # The path (start here)
    "run",
    "AgentRequest",
    "pick_mode",
    # Identity & skills
    "AGENT_NAME",
    "AGENT_SOUL",
    "load_skills",
    "skills_for",
    "MODE_SKILLS",
    "check_splits",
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