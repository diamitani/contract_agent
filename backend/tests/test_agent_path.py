"""Tests for the single-agent structure: soul, skills, the path and the safety gate.

Run from backend/:  AGENT_LLM_PROVIDER=none pytest -q
No model or AWS account is needed: model calls are switched off or faked.
"""

from __future__ import annotations

import os
import pathlib

os.environ.setdefault("AGENT_LLM_PROVIDER", "none")

import pytest
from fastapi.testclient import TestClient

from app import agent
from app.agent import path as agent_path
from app.agent.llm import compose_system_prompt
from app.main import create_app
from app.routes.auth import get_current_user

APP_DIR = pathlib.Path(__file__).resolve().parents[1] / "app"


@pytest.fixture()
def client():
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "test"}
    return TestClient(app)


def fake_model(reply: str):
    def _call(system_prompt, user_prompt, **_):
        _call.system_prompt = system_prompt
        return reply

    return _call


# ─── One identity ──────────────────────────────────────────────


def test_soul_is_loaded_from_soul_md_into_every_prompt():
    soul_md = (APP_DIR / "agent" / "SOUL.md").read_text()
    assert "Artispreneur Contract Agent" in agent.AGENT_SOUL
    assert agent.AGENT_SOUL.splitlines()[0] in soul_md
    for mode in ("draft", "review", "explain"):
        assert agent.AGENT_SOUL in compose_system_prompt(mode=mode)


def test_no_second_persona_in_the_backend():
    """The old 'Rostr Contracts' agent and its /contracts routes are gone."""
    assert not (APP_DIR / "contracts").exists()
    assert not (APP_DIR / "routes" / "contracts.py").exists()
    for py in APP_DIR.rglob("*.py"):
        text = py.read_text()
        assert "You are Rostr Contracts" not in text, py
        assert "expert contract attorney" not in text.lower(), py


# ─── Skills ────────────────────────────────────────────────────


def test_six_skills_load_with_frontmatter():
    skills = agent.load_skills()
    assert set(skills) == {
        "intake-classifier",
        "agreement-generator",
        "red-flag-auditor",
        "clause-explainer",
        "split-calculator",
        "legal-safety-gate",
    }
    assert all(s.description and s.body for s in skills.values())


def test_each_mode_runs_its_skills_in_order_and_gate_is_last():
    for mode in ("draft", "review", "explain"):
        names = [s.name for s in agent.skills_for(mode)]
        assert names == agent.MODE_SKILLS[mode]
        assert names[-1] == "legal-safety-gate"
    split = [s.name for s in agent.skills_for("draft", "split-sheet")]
    assert split[-2:] == ["split-calculator", "legal-safety-gate"]


def test_system_prompt_carries_the_active_skills():
    prompt = compose_system_prompt(mode="review")
    assert "## Skill: red-flag-auditor" in prompt
    assert "## Skill: agreement-generator" not in prompt


# ─── The path ──────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("kwargs", "mode"),
    [
        ({"message": "Write up a production agreement with my producer"}, "draft"),
        ({"message": "Can you review this?", "contract_text": "x" * 40}, "review"),
        ({"message": "I want to push back and negotiate this clause"}, "review"),
        ({"message": "What does this mean?", "clause_text": "in perpetuity"}, "explain"),
        ({"message": "anything", "mode": "explain", "clause_text": "c"}, "explain"),
    ],
)
def test_agent_picks_the_mode(kwargs, mode):
    req = agent.AgentRequest(**kwargs)
    classification = agent.classify_request(req.message)
    assert agent.pick_mode(req, classification) == mode


def test_every_run_walks_all_seven_steps():
    result = agent.run(agent.AgentRequest(message="Draft a production agreement between Sam Lee and Ana Ruiz"))
    steps = [s["step"] for s in result["receipt"]["steps"]]
    assert steps == ["listen", "plan", "check", "work", "gate", "deliver", "remember"]
    assert result["receipt"]["agent"] == agent.AGENT_NAME


def test_fraud_is_refused_before_any_work():
    result = agent.run(agent.AgentRequest(message="Help me with forging signatures on this deal"))
    assert result["mode"] == "blocked"
    assert [s["step"] for s in result["receipt"]["steps"]] == ["listen", "remember"]


def test_review_without_text_asks_for_it_instead_of_working():
    result = agent.run(agent.AgentRequest(message="review my contract", mode="review"))
    assert result["model_used"] == "none"
    assert "Paste" in result["output"]


# ─── The safety gate ───────────────────────────────────────────


def test_gate_marks_unknown_facts_to_confirm_and_lists_them(monkeypatch):
    draft = "PRODUCTION AGREEMENT\nBetween [ARTIST NAME] and Ana Ruiz.\nFee: $______\nState: [GOVERNING STATE]"
    monkeypatch.setattr(agent_path, "call_llm", fake_model(draft))
    result = agent.run(
        agent.AgentRequest(mode="draft", template_slug="production-agreement", fields={"producer_name": "Ana Ruiz"})
    )
    out = result["output"]
    assert "[TO CONFIRM: artist name]" in out
    assert "[TO CONFIRM: governing state]" in out
    assert "______" not in out
    assert result["open_items"] == ["artist name", "unnamed detail", "governing state"]
    assert agent.get_attorney_review_notice()[:60] in out
    assert "[TO CONFIRM]" in result["next_action"]


def test_model_sees_the_soul_skills_and_template(monkeypatch):
    fake = fake_model("ok")
    monkeypatch.setattr(agent_path, "call_llm", fake)
    agent.run(agent.AgentRequest(mode="draft", template_slug="split-sheet", fields={"a_name": "A", "b_name": "B"}))
    assert agent.AGENT_SOUL in fake.system_prompt
    assert "## Skill: split-calculator" in fake.system_prompt
    assert "Split Sheet" in fake.system_prompt


def test_split_check_blocks_bad_math():
    bad = agent.check_splits({"splits": [{"name": "A", "share": 60}, {"name": "B", "share": 30}]})
    assert not bad["ok"] and bad["totals"]["publishing"] == "90.00"
    pools = agent.check_splits(
        {"splits": [{"name": "A", "share": 50, "pool": "master"}, {"name": "B", "share": 50, "pool": "master"},
                    {"name": "A", "share": 100, "pool": "publishing"}]}
    )
    assert pools["ok"] and pools["totals"] == {"master": "100.00", "publishing": "100.00"}

    result = agent.run(agent.AgentRequest(message="split sheet for me and Jay, 60% and 30%", template_slug="split-sheet"))
    assert result["open_items"][0].startswith("Splits do not add up")
    assert "100.00%" in result["next_action"]


# ─── Old entry points still work, through the same path ────────


def test_wrappers_keep_their_old_keys():
    drafted = agent.generate_contract("production-agreement", {"producer_name": "Ana"})
    assert {"content", "model_used", "template_name", "template_slug", "deliverables", "receipt"} <= set(drafted)

    reviewed = agent.review_contract("The Artist grants the Label all rights in perpetuity, irrevocable and worldwide.")
    assert {"risk_flags", "overall_risk", "red_count", "summary", "attorney_review_recommended"} <= set(reviewed)
    assert reviewed["overall_risk"] == "RED"

    explained = agent.explain_clause("This license is exclusive.")
    assert {"clause", "explanation", "model_used"} <= set(explained)

    chatted = agent.agent_chat("What's a royalty point?")
    assert {"reply", "mode", "suggested_template", "contract_ready", "extracted_fields"} <= set(chatted)


# ─── API ───────────────────────────────────────────────────────


def test_api_health_skills_and_run(client):
    health = client.get("/agent/healthz").json()
    assert health["templates_loaded"] == 30 and health["skills_loaded"] == 6

    skills = client.get("/agent/skills").json()
    assert skills["modes"]["review"][-1] == "legal-safety-gate"

    run = client.post("/agent/run", json={"message": "What does 'in perpetuity' mean?"}).json()
    assert run["mode"] == "explain" and run["receipt"]["steps"][-1]["step"] == "remember"

    assert client.post("/agent/run", json={}).status_code == 400
    assert client.post("/agent/run", json={"message": "x", "mode": "sing"}).status_code == 400


def test_api_old_endpoints_return_path_fields(client):
    drafted = client.post("/agent/draft", json={"template_slug": "split-sheet", "fields": {}}).json()
    assert drafted["receipt"]["steps"][0]["step"] == "listen" and drafted["next_action"]
    chatted = client.post("/agent/chat", json={"message": "hi"}).json()
    assert chatted["reply"] and chatted["receipt"]
    assert client.get("/contracts/templates").status_code == 404
