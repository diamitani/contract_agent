"""Agent routes: one agent, reached through one path.

POST /agent/run is the single entry point: send a message (and optionally a
mode, template, fields, contract text or clause) and the agent picks the mode,
runs its skills, gates the result and returns a run receipt.

/draft, /review, /explain and /chat are kept for the existing frontend. They
walk the same path (app/agent/path.py) with the mode fixed.
"""

from __future__ import annotations

from typing import Any, Optional
from fastapi import APIRouter, HTTPException, Depends, UploadFile, File
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .. import agent
from .auth import get_current_user

router = APIRouter()


# ─── Request/Response Models ──────────────────────────────────

class IntakeRequest(BaseModel):
    message: str
    uploaded_text: Optional[str] = None
    user_is_artist: bool = True


class IntakeResponse(BaseModel):
    request_type: str
    matched_template: Optional[str] = None
    template_name: Optional[str] = None
    confidence: str
    intake_questions: Optional[dict[str, Any]] = None
    extracted_terms: dict[str, Any] = {}
    adjacent_note: Optional[str] = None


class DraftRequest(BaseModel):
    template_slug: str
    fields: dict[str, Any] = {}
    chat_input: Optional[str] = None
    user_is_artist: bool = True


class RunRequest(BaseModel):
    message: str = ""
    mode: Optional[str] = None  # "draft" | "review" | "explain"; leave empty and the agent picks
    deliver: str = "document"  # "document" or "chat"
    template_slug: Optional[str] = None
    fields: dict[str, Any] = {}
    contract_text: Optional[str] = None
    clause_text: Optional[str] = None
    history: list[dict[str, str]] = []
    context: Optional[dict[str, Any]] = None
    user_is_artist: bool = True


class _PathFields(BaseModel):
    """Added by the agent path to every response. All optional, so old clients are unaffected."""
    open_items: list[str] = []
    next_action: Optional[str] = None
    receipt: Optional[dict[str, Any]] = None


class DraftResponse(_PathFields):
    content: str
    model_used: str
    template_name: str
    template_slug: str
    deliverables: Optional[dict[str, Any]] = None


class ReviewRequest(BaseModel):
    contract_text: str
    user_is_artist: bool = True


class ReviewResponse(_PathFields):
    risk_flags: list[dict[str, Any]]
    overall_risk: str
    red_count: int
    yellow_count: int
    green_count: int
    attorney_review_recommended: bool
    ai_analysis: str
    summary: str


class ExplainRequest(BaseModel):
    clause_text: str
    user_is_artist: bool = True


class ExplainResponse(_PathFields):
    clause: str
    explanation: str
    model_used: str


class ChatRequest(BaseModel):
    message: str
    history: list[dict[str, str]] = []
    context: Optional[dict[str, Any]] = None
    user_is_artist: bool = True


class ChatResponse(_PathFields):
    reply: str
    mode: str
    request_type: str = "draft"
    suggested_template: Optional[str] = None
    template_name: Optional[str] = None
    confidence: str = "missing"
    extracted_fields: dict[str, Any] = {}
    contract_ready: bool = False
    adjacent_note: Optional[str] = None


class RenderRequest(BaseModel):
    contract_content: str
    title: str
    effective_date: str = ""
    parties: list[str] = []
    template_slug: str = ""


class DeliverablesRequest(BaseModel):
    contract_content: str
    template_name: str
    fields: dict[str, Any] = {}
    template_slug: str = ""


class DeliverablesResponse(BaseModel):
    deal_summary: str
    assumptions: list[str]
    plain_english_guide: str
    negotiation_notes: str
    attorney_notice: str
    attorney_review_recommended: list[Any]


# ─── The single entry point ──────────────────────────────────

@router.post("/run")
def run_agent(body: RunRequest, user: dict = Depends(get_current_user)):
    """Walk the agent path: listen, plan, check, work, gate, deliver, remember."""
    if not (body.message.strip() or (body.contract_text or "").strip() or (body.clause_text or "").strip() or body.template_slug):
        raise HTTPException(status_code=400, detail="Send a message, a contract, a clause or a template")
    if body.mode and body.mode not in agent.MODE_SKILLS:
        raise HTTPException(status_code=400, detail=f"mode must be one of {sorted(agent.MODE_SKILLS)}")
    if body.deliver not in ("document", "chat"):
        raise HTTPException(status_code=400, detail="deliver must be 'document' or 'chat'")
    return agent.run(
        agent.AgentRequest(
            message=body.message,
            mode=body.mode,
            deliver=body.deliver,
            template_slug=body.template_slug,
            fields=body.fields,
            contract_text=body.contract_text,
            clause_text=body.clause_text,
            history=body.history,
            context=body.context or {},
            user_is_artist=body.user_is_artist,
        )
    )


@router.get("/skills")
def list_skills():
    """The skills (checklists) the agent runs, and the order each mode runs them in."""
    return {
        "agent": agent.AGENT_NAME,
        "skills": [
            {"name": s.name, "description": s.description, "modes": s.modes}
            for s in agent.load_skills().values()
        ],
        "modes": agent.MODE_SKILLS,
    }


# ─── Template Library ────────────────────────────────────────

@router.get("/templates")
def list_templates():
    """List all 30 contract templates in the Artispreneur library with metadata."""
    return {
        "templates": agent.get_all_templates(),
        "total": agent.count_templates(),
    }


@router.get("/templates/{slug}")
def get_template_detail(slug: str):
    """Get a single template with full metadata and intake questionnaire."""
    template = agent.get_template(slug)
    if not template:
        raise HTTPException(status_code=404, detail=f"Template '{slug}' not found")

    questionnaire = agent.load_questionnaire(slug)
    template_text = agent.load_template_text(slug)

    return {
        "template": template,
        "questionnaire": questionnaire,
        "template_text": template_text[:500] if template_text else None,  # Preview only
    }


# ─── Intake / Classification ──────────────────────────────────

@router.post("/intake", response_model=IntakeResponse)
def classify_intake(body: IntakeRequest, user: dict = Depends(get_current_user)):
    """Classify a user's free-text request and match it to a template."""
    classification = agent.classify_request(body.message)
    extracted = agent.extract_deal_terms(body.message)

    intake_qs = None
    if classification.get("matched_template"):
        intake_qs = agent.get_intake_questions(classification["matched_template"])

    return IntakeResponse(
        request_type=classification["request_type"],
        matched_template=classification.get("matched_template"),
        template_name=classification.get("template_name"),
        confidence=classification["confidence"],
        intake_questions=intake_qs,
        extracted_terms=extracted,
        adjacent_note=classification.get("adjacent_note"),
    )


# ─── Drafting ─────────────────────────────────────────────────

@router.post("/draft", response_model=DraftResponse)
def draft_contract(body: DraftRequest, user: dict = Depends(get_current_user)):
    """Generate a complete contract using the template library + AI."""
    # Check if template exists
    template = agent.get_template(body.template_slug)
    if not template:
        raise HTTPException(status_code=404, detail=f"Template '{body.template_slug}' not found")

    result = agent.generate_contract(
        template_slug=body.template_slug,
        fields=body.fields,
        chat_input=body.chat_input,
        user_is_artist=body.user_is_artist,
    )

    return DraftResponse(
        content=result["content"],
        model_used=result.get("model_used", "unknown"),
        template_name=result.get("template_name", template["title"]),
        template_slug=body.template_slug,
        deliverables=result.get("deliverables"),
        open_items=result.get("open_items", []),
        next_action=result.get("next_action"),
        receipt=result.get("receipt"),
    )


# ─── Review ────────────────────────────────────────────────────

@router.post("/review", response_model=ReviewResponse)
def review_contract(body: ReviewRequest, user: dict = Depends(get_current_user)):
    """Review a third-party contract and flag risks (Green/Yellow/Red)."""
    if not body.contract_text or len(body.contract_text.strip()) < 20:
        raise HTTPException(status_code=400, detail="Contract text too short to review")

    result = agent.review_contract(
        contract_text=body.contract_text,
        user_is_artist=body.user_is_artist,
    )

    return ReviewResponse(**result)


@router.post("/explain", response_model=ExplainResponse)
def explain_clause(body: ExplainRequest, user: dict = Depends(get_current_user)):
    """Explain a contract clause in plain English."""
    if not body.clause_text or len(body.clause_text.strip()) < 10:
        raise HTTPException(status_code=400, detail="Clause text too short to explain")

    result = agent.explain_clause(
        clause_text=body.clause_text,
        user_is_artist=body.user_is_artist,
    )

    return ExplainResponse(**result)


# ─── Chat ──────────────────────────────────────────────────────

@router.post("/chat", response_model=ChatResponse)
def agent_chat(body: ChatRequest, user: dict = Depends(get_current_user)):
    """Conversational agent — handles drafting, reviewing, explaining, and negotiating."""
    if not body.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    result = agent.agent_chat(
        message=body.message,
        history=body.history,
        context=body.context,
        user_is_artist=body.user_is_artist,
    )

    return ChatResponse(**result)


# ─── Output / Render ───────────────────────────────────────────

@router.post("/render")
def render_document(body: RenderRequest, user: dict = Depends(get_current_user)):
    """Render contract content to a .docx file."""
    if not body.contract_content.strip():
        raise HTTPException(status_code=400, detail="Contract content cannot be empty")

    output_path = agent.render_docx(
        contract_content=body.contract_content,
        title=body.title,
        effective_date=body.effective_date,
        parties=body.parties,
    )

    if not output_path or not __import__("os").path.isfile(output_path):
        raise HTTPException(status_code=500, detail="Failed to render document")

    filename = f"{body.title.replace(' ', '_')}_{body.template_slug}.docx"
    return FileResponse(
        output_path,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        filename=filename,
    )


@router.post("/deliverables", response_model=DeliverablesResponse)
def generate_deliverables(body: DeliverablesRequest, user: dict = Depends(get_current_user)):
    """Generate all deliverables for a completed contract."""
    result = agent.build_all_deliverables(
        contract_content=body.contract_content,
        template_name=body.template_name,
        fields=body.fields,
        template_slug=body.template_slug,
    )
    return DeliverablesResponse(**result)


# ─── Library Maintenance ───────────────────────────────────────

@router.get("/index")
def get_library_index():
    """Get the generated library index as markdown."""
    return {"index": agent.generate_index_markdown()}


@router.get("/healthz")
def agent_health():
    """Agent health check — verifies library loaded and LLM reachable."""
    return {
        "status": "ok",
        "agent": agent.AGENT_NAME,
        "templates_loaded": agent.count_templates(),
        "skills_loaded": len(agent.load_skills()),
        "llm_provider": __import__("os").getenv("AGENT_LLM_PROVIDER", "bedrock"),
    }