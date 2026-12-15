"""The Contract Agent path: the single route every request walks.

    1. LISTEN    read the request; refuse fraud, forgery, impersonation
    2. PLAN      pick the mode (draft / review / explain), the template, the skills
    3. CHECK     is there enough to start? note the one question that unblocks most
    4. WORK      one model call with the soul + skills + template (deterministic fallback)
    5. GATE      the legal safety gate, in code: [TO CONFIRM], splits, attorney notice
    6. DELIVER   the document and its deal summary, open items and notes
    7. REMEMBER  a run receipt: every step, the skills used, the model, the timing

Every endpoint (/agent/run, /draft, /review, /explain, /chat) calls run(). The
old entry points in draft.py, review.py and chat.py are thin wrappers over it,
so there is one agent with one way of thinking. The words it thinks with live
in SOUL.md and skills/*/SKILL.md.
"""

from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from . import intake, library_index, safety
from . import output as agent_output
from . import skills as skill_registry
from . import soul as agent_soul
from . import splits
from .llm import call_llm, call_llm_chat, compose_system_prompt

TO_CONFIRM = "[TO CONFIRM]"


@dataclass
class AgentRequest:
    """Everything a caller can hand the agent. Only `message` or a text field is required."""

    message: str = ""
    mode: str | None = None  # "draft" | "review" | "explain"; None lets the agent pick
    deliver: str = "document"  # "document" = a finished output, "chat" = a conversational reply
    template_slug: str | None = None
    fields: dict[str, Any] = field(default_factory=dict)
    contract_text: str | None = None
    clause_text: str | None = None
    history: list[dict[str, str]] = field(default_factory=list)
    context: dict[str, Any] = field(default_factory=dict)
    user_is_artist: bool = True


class _Receipt:
    """Step 7, built as the run goes: what happened, in order."""

    def __init__(self) -> None:
        self.run_id = uuid.uuid4().hex[:12]
        self._started = time.time()
        self.steps: list[dict[str, Any]] = []

    def log(self, step: str, **detail: Any) -> None:
        self.steps.append({"step": step, **detail})

    def close(self, **summary: Any) -> dict[str, Any]:
        self.log("remember", **summary)
        return {
            "run_id": self.run_id,
            "agent": agent_soul.AGENT_NAME,
            "duration_ms": int((time.time() - self._started) * 1000),
            "steps": self.steps,
        }


def pick_mode(req: AgentRequest, classification: dict[str, Any]) -> str:
    """Step 2: the agent picks the mode; the artist is never asked which one."""
    if req.mode in skill_registry.MODES:
        return req.mode  # type: ignore[return-value]
    ctx = req.context or {}
    if ctx.get("review_active") or ctx.get("negotiate_active"):
        return "review"
    if ctx.get("explain_active"):
        return "explain"
    if req.contract_text and len(req.contract_text.strip()) >= 20:
        return "review"
    if req.clause_text and req.clause_text.strip():
        return "explain"
    return {"review": "review", "negotiate": "review", "explain": "explain"}.get(
        classification.get("request_type", "draft"), "draft"
    )


def run(req: AgentRequest) -> dict[str, Any]:
    receipt = _Receipt()
    message = (req.message or "").strip()

    # 1. LISTEN ---------------------------------------------------------------
    denied = safety.is_denied_request(message) if message else None
    if denied:
        receipt.log("listen", blocked=denied)
        return _blocked(req, denied, receipt)

    readable = message or (req.contract_text or req.clause_text or "")[:4000]
    classification = intake.classify_request(readable)
    terms = intake.extract_deal_terms(message) if message else {}
    receipt.log(
        "listen",
        request_type=classification["request_type"],
        matched_template=classification.get("matched_template"),
        confidence=classification.get("confidence"),
    )

    # 2. PLAN -----------------------------------------------------------------
    mode = pick_mode(req, classification)
    slug = req.template_slug or (classification.get("matched_template") if mode != "explain" else None)
    template = library_index.get_template(slug) if slug else None
    active = skill_registry.skills_for(mode, slug if template else None)
    receipt.log("plan", mode=mode, template=slug, template_found=bool(template), skills=[s.name for s in active])

    # 3. CHECK ----------------------------------------------------------------
    question = _one_question(mode, req, template, terms)
    split_check = None
    if slug in splits.SPLIT_TEMPLATES:
        split_check = splits.check_splits(req.fields, terms.get("percentages_found"))
    receipt.log("check", question=question, split_check=split_check)

    can_work = req.deliver == "chat" or not (
        (mode == "review" and len((req.contract_text or "").strip()) < 20)
        or (mode == "explain" and not (req.clause_text or message).strip())
    )

    # 4. WORK -----------------------------------------------------------------
    template_text = (library_index.load_template_text(slug) or "") if template else ""
    questionnaire = (library_index.load_questionnaire(slug) or "") if template else ""
    findings: list[str] = []
    if split_check:
        findings.append(f"Split check: {split_check['message']} Math: {'; '.join(split_check['math'])}")
    review_flags: list[dict[str, Any]] = []
    if mode == "review" and req.contract_text:
        from .review import scan_risk_patterns

        review_flags = scan_risk_patterns(req.contract_text)
        findings.append(
            "Deterministic risk scan: "
            + ("; ".join(f"{f['severity']} '{f['pattern']}'" for f in review_flags) or "no known patterns found")
        )
    if template is None and slug:
        findings.append(f"No library template named '{slug}': say so and build from the artist-protective framework.")

    system_prompt = compose_system_prompt(
        template_text=template_text,
        template_metadata=template,
        questionnaire_text=questionnaire,
        mode=mode,
        user_is_artist=req.user_is_artist,
        skills=active,
        extra_context="\n".join(findings),
    )

    if not can_work:
        text, model_used = question or "Paste the text you want me to look at.", "none"
    elif req.deliver == "chat":
        text, model_used = _work_chat(req, system_prompt, classification, terms)
    elif mode == "review":
        text, model_used = _work_review(req, system_prompt)
    elif mode == "explain":
        text, model_used = _work_explain(req, system_prompt, message)
    else:
        text, model_used = _work_draft(req, system_prompt, template, slug)
    receipt.log("work", model_used=model_used, worked=can_work)

    # 5. GATE -----------------------------------------------------------------
    gate = _gate(text, mode, req, template, split_check, can_work)
    receipt.log(
        "gate",
        open_items=len(gate["open_items"]),
        attorney_review_recommended=gate["attorney_review_recommended"],
    )

    # 6. DELIVER --------------------------------------------------------------
    result: dict[str, Any] = {
        "mode": mode,
        "deliver": req.deliver,
        "request_type": classification["request_type"],
        "template_slug": slug,
        "template_name": template["title"] if template else (slug.replace("-", " ").title() if slug else None),
        "confidence": classification.get("confidence", "missing"),
        "adjacent_note": classification.get("adjacent_note"),
        "output": gate["text"],
        "model_used": model_used,
        "skills": [s.name for s in active],
        "open_items": gate["open_items"],
        "question": question,
        "next_action": gate["next_action"],
        "attorney_review_recommended": gate["attorney_review_recommended"],
        "attorney_flags": gate["attorney_flags"],
        "split_check": split_check,
        "extracted_fields": terms,
    }
    if mode == "review" and req.deliver == "document" and can_work:
        result["review"] = _review_summary(review_flags, text, gate)
        if not text:  # no model: the pattern-scan summary is the output
            result["output"] = f"{result['review']['summary']}\n\n---\n\n{safety.get_attorney_review_notice()}"
    if mode == "draft" and req.deliver == "document" and can_work:
        result["deliverables"] = agent_output.build_all_deliverables(
            contract_content=gate["text"],
            template_name=result["template_name"] or "Agreement",
            fields=req.fields,
            template_slug=slug or "",
        )
        result["deliverables"]["open_items"] = gate["open_items"]
    receipt.log("deliver", output_chars=len(gate["text"]), deliverables=sorted(result.get("deliverables", {})))

    # 7. REMEMBER -------------------------------------------------------------
    result["receipt"] = receipt.close(mode=mode, template=slug, model_used=model_used)
    return result


# ─── Step 3 ────────────────────────────────────────────────────────────────


def _one_question(mode: str, req: AgentRequest, template: dict | None, terms: dict) -> str | None:
    """The single question that unblocks the most. None when the agent can just go."""
    if mode == "review" and len((req.contract_text or "").strip()) < 20 and req.deliver != "chat":
        return "Paste or attach the contract you were sent, and I'll flag what to push back on."
    if mode == "explain" and not (req.clause_text or req.message or "").strip():
        return "Paste the clause you want explained."
    if mode == "draft":
        if not template and not req.template_slug:
            return "What kind of agreement is this: for example a producer deal, a split sheet, a booking or a beat license?"
        named = [k for k, v in req.fields.items() if v and ("name" in k.lower() or "party" in k.lower())]
        if len(terms.get("parties_detected", [])) < 2 and len(named) < 2:
            return "Who are the parties, by legal name, and which side are you on?"
    return None


# ─── Step 4 workers ────────────────────────────────────────────────────────


def _work_draft(req: AgentRequest, system_prompt: str, template: dict | None, slug: str | None) -> tuple[str, str]:
    from . import draft as draft_worker

    if not template:
        return draft_worker.generic_fallback(slug or "agreement", req.fields), "fallback-generic"
    user_prompt = draft_worker.draft_user_prompt(template, req.fields, req.message or None)
    try:
        return call_llm(system_prompt, user_prompt, max_tokens=8000, temperature=0.3), "ai"
    except Exception as e:  # every provider down or switched off
        print(f"[path] draft model unavailable, using template fallback: {e}")
        return draft_worker.fallback_contract(slug or "", req.fields, template, req.message or None), "fallback-template"


def _work_review(req: AgentRequest, system_prompt: str) -> tuple[str, str]:
    from . import review as review_worker

    user_prompt = review_worker.review_user_prompt(req.contract_text or "", req.user_is_artist)
    try:
        return call_llm(system_prompt, user_prompt, max_tokens=4000, temperature=0.3), "ai"
    except Exception as e:
        print(f"[path] review model unavailable, pattern scan only: {e}")
        return "", "fallback-patterns"


def _work_explain(req: AgentRequest, system_prompt: str, message: str) -> tuple[str, str]:
    from . import review as review_worker

    clause = (req.clause_text or message).strip()
    try:
        return call_llm(system_prompt, review_worker.explain_user_prompt(clause, req.user_is_artist), max_tokens=2000, temperature=0.5), "ai"
    except Exception as e:
        print(f"[path] explain model unavailable, using pattern fallback: {e}")
        return review_worker.fallback_explain(clause), "fallback"


def _work_chat(req: AgentRequest, system_prompt: str, classification: dict, terms: dict) -> tuple[str, str]:
    from . import chat as chat_worker

    note = ""
    if req.context:
        note += (
            f"\n\n[Context: working on template '{req.context.get('template_slug', 'none')}'; "
            f"fields so far: {json.dumps(req.context.get('fields', {}))}]"
        )
    if classification.get("matched_template"):
        note += f"\n[Template matched: {classification['matched_template']} ({classification.get('confidence')})]"
    if terms:
        note += f"\n[Deterministically extracted: {json.dumps(terms)}]"
    messages = [*req.history, {"role": "user", "content": f"{req.message}{note}"}]
    try:
        return call_llm_chat(system_prompt, messages, max_tokens=2000, temperature=0.7), "ai"
    except Exception:
        return chat_worker.fallback_chat(req.message, classification, terms), "fallback"


# ─── Step 5: the legal safety gate, in code ─────────────────────────────────

_FILLER = re.compile(r"\[(?:BLANK|TO BE COMPLETED|INSERT|PLACEHOLDER)[^\]]*\]|_{4,}", re.IGNORECASE)
_CAPS_PLACEHOLDER = re.compile(r"\[(?!TO CONFIRM)([A-Z][A-Z0-9 ,./&'()#-]{1,60})\]")
_OPEN = re.compile(r"\[TO CONFIRM(?::\s*([^\]]+))?\]")


def _gate(text: str, mode: str, req: AgentRequest, template: dict | None, split_check: dict | None, worked: bool) -> dict[str, Any]:
    open_items: list[str] = []
    document = req.deliver == "document" and worked

    if document and mode == "draft":
        # Unknown facts are marked, never guessed: template blanks become [TO CONFIRM].
        text = _FILLER.sub(TO_CONFIRM, text)
        text = _CAPS_PLACEHOLDER.sub(lambda m: f"[TO CONFIRM: {m.group(1).strip().lower()}]", text)
        seen: set[str] = set()
        for m in _OPEN.finditer(text):
            item = (m.group(1) or "unnamed detail").strip()
            if item not in seen:
                seen.add(item)
                open_items.append(item)

    if split_check and not split_check["ok"]:
        open_items.insert(0, split_check["message"])

    title = template["title"] if template else ""
    subject = f"{text}\n{req.contract_text or ''}"
    recommended, flags = safety.attorney_review_recommended(subject, title)

    notice = safety.get_attorney_review_notice()
    if document and mode in ("draft", "review") and text and notice[:60] not in text:
        text = f"{text.rstrip()}\n\n---\n\n{notice}"

    return {
        "text": text,
        "open_items": open_items,
        "attorney_review_recommended": recommended,
        "attorney_flags": flags,
        "next_action": _next_action(mode, req, open_items, split_check, worked),
    }


def _next_action(mode: str, req: AgentRequest, open_items: list[str], split_check: dict | None, worked: bool) -> str:
    if not worked:
        return "Paste the text, and I'll take it from there."
    if split_check and not split_check["ok"]:
        return "Fix the splits so each pool totals exactly 100.00%, then regenerate the draft."
    if mode == "draft":
        if open_items:
            return f"Fill in the {len(open_items)} item(s) marked [TO CONFIRM], then send the draft to the other party."
        return "Read the plain-English walkthrough, then send the draft to the other party for review."
    if mode == "review":
        return "Send the counter-language for the Red and Yellow flags and get answers before you sign."
    return "Tell me if you want a fairer rewrite of this clause to send back."


def _review_summary(flags: list[dict[str, Any]], analysis: str, gate: dict[str, Any]) -> dict[str, Any]:
    from . import review as review_worker

    red = sum(1 for f in flags if f["severity"] == "RED")
    yellow = sum(1 for f in flags if f["severity"] == "YELLOW")
    overall = "RED" if red >= 2 else "YELLOW" if (red or yellow) else "GREEN"
    attorney = overall != "GREEN" or gate["attorney_review_recommended"]
    return {
        "risk_flags": flags,
        "overall_risk": overall,
        "red_count": red,
        "yellow_count": yellow,
        "green_count": sum(1 for f in flags if f["severity"] == "GREEN"),
        "attorney_review_recommended": attorney,
        "ai_analysis": gate["text"] if analysis else "",
        "summary": review_worker.build_summary(flags, overall, attorney),
    }


def _blocked(req: AgentRequest, denied: str, receipt: _Receipt) -> dict[str, Any]:
    reply = (
        f"I can't help with that. The request appears to involve {denied}. "
        "If you have a legitimate contract need, I can draft, review or explain a music-business agreement."
    )
    return {
        "mode": "blocked",
        "deliver": req.deliver,
        "request_type": "blocked",
        "template_slug": None,
        "template_name": None,
        "confidence": "missing",
        "adjacent_note": None,
        "output": reply,
        "model_used": "none",
        "skills": [],
        "open_items": [],
        "question": None,
        "next_action": "Tell me about the agreement you actually need.",
        "attorney_review_recommended": False,
        "attorney_flags": [],
        "split_check": None,
        "extracted_fields": {},
        "receipt": receipt.close(mode="blocked", template=None, model_used="none"),
    }
