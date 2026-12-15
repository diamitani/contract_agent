"""LLM abstraction layer — supports multiple providers with structured context injection.

This is the "latent" side of the agent. Every LLM call receives deterministic context
(template, defaults, safety rules, soul) as part of the system prompt.
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any

from . import soul as agent_soul
from . import safety as agent_safety

# Provider configuration
LLM_PROVIDER = os.getenv("AGENT_LLM_PROVIDER", "bedrock").lower()

# Bedrock
AWS_REGION = os.getenv("AWS_REGION", "us-east-1")
BEDROCK_MODEL = os.getenv("BEDROCK_MODEL", "deepseek.deepseek-v3")

# Direct API keys
DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY", "")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "") or os.getenv("GOOGLE_GENERATIVE_AI_API_KEY", "")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "qwen2.5-coder:14b")
OPENROUTER_BASE_URL = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")


def compose_system_prompt(
    template_text: str = "",
    template_metadata: dict[str, Any] | None = None,
    questionnaire_text: str = "",
    mode: str = "draft",
    user_is_artist: bool = True,
    skills: list[Any] | None = None,
    extra_context: str = "",
) -> str:
    """Build the one system prompt every model call uses.

    Layers, in order: the soul (SOUL.md), the skills this mode runs (their
    SKILL.md checklists), the template and intake guide, who the user is, any
    deterministic findings, then the attorney-review notice. There are no other
    personas: drafting, review, explanation and chat all start from the soul.
    """
    from . import skills as skill_registry

    metadata = template_metadata or {}
    active = skills if skills is not None else skill_registry.skills_for(mode, metadata.get("slug"))
    parts: list[str] = [agent_soul.AGENT_SOUL]

    parts.append(
        f"## This run\nMode: {mode}. Run these skills in order, as checklists: "
        + " -> ".join(s.name for s in active)
        + "."
    )
    for skill in active:
        parts.append(f"## Skill: {skill.name}\n{skill.body}")

    if metadata or template_text:
        risk = "; ".join(
            f"{r.get('severity', '').upper()}: {r.get('text', '')}" if isinstance(r, dict) else str(r)
            for r in metadata.get("risk_flags", [])
        )
        parts.append(
            "## Library template\n"
            f"- Title: {metadata.get('title', 'Unknown')}\n"
            f"- Category: {metadata.get('category', 'General')}\n"
            f"- Parties: {', '.join(metadata.get('parties', []))}\n"
            f"- Rights affected: {', '.join(metadata.get('rights_affected', []))}\n"
            f"- Known risk flags: {risk or 'none listed'}\n\n"
            f"### Source template\n{template_text}"
        )
    if questionnaire_text:
        parts.append(f"## Intake guide for this template\n{questionnaire_text}")

    if mode == "draft":
        parts.append(
            "## Completeness checklist\n"
            + "\n".join(f"- {item}" for item in agent_soul.COMPLETENESS_CHECKLIST)
        )

    parts.append(
        "## Who you are working for\n"
        + (
            "The user is the artist. Apply the artist-protective defaults."
            if user_is_artist
            else "The user is not the artist. Draft and review fairly for both sides and say that the artist-protective defaults are not applied."
        )
    )
    if extra_context:
        parts.append(f"## Deterministic findings (trust these)\n{extra_context}")

    parts.append(f"## Attorney-review notice (use verbatim)\n{agent_safety.ATTORNEY_REVIEW_NOTICE}")
    return "\n\n".join(parts)


def call_llm(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 8000,
    temperature: float = 0.3,
) -> str:
    """Call the configured LLM provider with fallback chain.

    Order: Bedrock → DeepSeek → OpenRouter → Gemini
    """
    if not system_prompt:
        system_prompt = agent_soul.AGENT_SOUL

    provider = os.getenv("AGENT_LLM_PROVIDER", LLM_PROVIDER).lower()
    if provider == "none":
        # Offline mode (tests, local runs without keys): callers use their deterministic fallback.
        raise RuntimeError("AGENT_LLM_PROVIDER=none: model calls are switched off")

    # Try provider based on configuration
    if provider == "bedrock":
        result = _call_bedrock(system_prompt, user_prompt, max_tokens, temperature)
        if result:
            return result

    if provider == "deepseek" or (provider == "bedrock" and DEEPSEEK_API_KEY):
        result = _call_deepseek(system_prompt, user_prompt, max_tokens, temperature)
        if result:
            return result

    if OPENROUTER_API_KEY:
        result = _call_openrouter(system_prompt, user_prompt, max_tokens, temperature)
        if result:
            return result

    if GEMINI_API_KEY:
        result = _call_gemini(system_prompt, user_prompt, max_tokens, temperature)
        if result:
            return result

    raise RuntimeError("No LLM provider available. Set AGENT_LLM_PROVIDER, DEEPSEEK_API_KEY, OPENROUTER_API_KEY, or GEMINI_API_KEY.")


def call_llm_chat(
    system_prompt: str,
    messages: list[dict[str, str]],
    max_tokens: int = 2000,
    temperature: float = 0.7,
) -> str:
    """Chat-style LLM call with conversation history."""
    # Build a combined prompt from messages
    conversation = "\n\n".join(
        f"{'User' if m['role'] == 'user' else 'Assistant'}: {m['content']}"
        for m in messages
    )
    user_prompt = f"{conversation}\n\nAssistant:"

    return call_llm(system_prompt, user_prompt, max_tokens, temperature)


def _call_bedrock(system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str | None:
    """Call AWS Bedrock DeepSeek V3."""
    try:
        import boto3
        client = boto3.client("bedrock-runtime", region_name=AWS_REGION)
        response = client.invoke_model(
            modelId=BEDROCK_MODEL,
            contentType="application/json",
            accept="application/json",
            body=json.dumps({
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": temperature,
                "max_tokens": max_tokens,
            }),
        )
        body = json.loads(response["body"].read())
        content = body.get("choices", [{}])[0].get("message", {}).get("content", "")
        if content.strip():
            return content
    except Exception as e:
        print(f"[llm] Bedrock error: {e}", file=sys.stderr)
    return None


def _call_deepseek(system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str | None:
    """Call DeepSeek direct API."""
    if not DEEPSEEK_API_KEY:
        return None
    try:
        import urllib.request
        import urllib.error

        data = json.dumps({
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }).encode("utf-8")

        req = urllib.request.Request(
            "https://api.deepseek.com/v1/chat/completions",
            data=data,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {DEEPSEEK_API_KEY}",
            },
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = json.loads(resp.read().decode())
            content = body.get("choices", [{}])[0].get("message", {}).get("content", "")
            if content.strip():
                return content
    except Exception as e:
        print(f"[llm] DeepSeek error: {e}", file=sys.stderr)
    return None


def _call_openrouter(system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str | None:
    """Call OpenRouter API."""
    if not OPENROUTER_API_KEY:
        return None
    try:
        import urllib.request

        data = json.dumps({
            "model": OPENROUTER_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }).encode("utf-8")

        req = urllib.request.Request(
            f"{OPENROUTER_BASE_URL}/chat/completions",
            data=data,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                "HTTP-Referer": "https://artispreneur.com",
                "X-Title": "Artispreneur Contract Agent",
            },
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = json.loads(resp.read().decode())
            content = body.get("choices", [{}])[0].get("message", {}).get("content", "")
            if content.strip():
                return content
    except Exception as e:
        print(f"[llm] OpenRouter error: {e}", file=sys.stderr)
    return None


def _call_gemini(system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str | None:
    """Call Gemini API via REST."""
    if not GEMINI_API_KEY:
        return None
    try:
        import urllib.request

        # Try the newer API first
        models = ["gemini-2.0-flash-exp", "gemini-1.5-flash", "gemini-1.5-pro"]
        for model_name in models:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={GEMINI_API_KEY}"
                data = json.dumps({
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {
                        "maxOutputTokens": max_tokens,
                        "temperature": temperature,
                    },
                }).encode("utf-8")

                req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=120) as resp:
                    body = json.loads(resp.read().decode())
                    candidates = body.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        content = "".join(p.get("text", "") for p in parts)
                        if content.strip():
                            return content
            except Exception:
                continue
    except Exception as e:
        print(f"[llm] Gemini error: {e}", file=sys.stderr)
    return None