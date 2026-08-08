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
) -> str:
    """Build the complete system prompt with all deterministic context layers.

    This is the key fusion: the AI receives the agent's identity, the template,
    the artist-protective defaults, and the safety rules all at once.
    """
    metadata = template_metadata or {}
    parts: list[str] = []

    # Layer 1: Agent soul (identity, voice, responsibilities)
    parts.append(agent_soul.AGENT_SOUL)

    # Layer 2: Artist-protective defaults
    parts.append(agent_soul.ARTIST_PROTECTIVE_DEFAULTS)

    # Layer 3: Mode-specific instructions
    if mode == "draft":
        parts.append(f"""
## Drafting Mode

You are drafting a complete, artist-protective, commercially practical music-business agreement.

### Source Template
{template_text}

### Template Metadata
- Title: {metadata.get('title', 'Unknown')}
- Category: {metadata.get('category', 'General')}
- Parties: {', '.join(metadata.get('parties', []))}
- Rights Affected: {', '.join(metadata.get('rights_affected', []))}
- Risk Flags: {json.dumps(metadata.get('risk_flags', []))}

### Questionnaire / Intake Guide
{questionnaire_text}

### Drafting Rules
1. Use the source template above as your base. Preserve its legal structure.
2. Integrate all user-provided facts naturally — don't paste them mechanically.
3. Replace EVERY placeholder — [ARTIST NAME], [DATE], [STATE], etc. — with real values.
4. Apply all artist-protective defaults listed above, unless the user has explicitly chosen otherwise.
5. If the user is not the artist, say so and adjust defaults fairly.
6. Produce a complete, internally consistent, commercially realistic agreement.
7. Include the attorney-review notice at the end.

### Completeness Checklist
{chr(10).join(f"- {item}" for item in agent_soul.COMPLETENESS_CHECKLIST)}

### User Position
{"The user IS the artist. Apply all artist-protective defaults." if user_is_artist else "The user is NOT the artist. Draft fairly for both sides and note that you're not applying artist-protective defaults."}
""")

    elif mode == "review":
        parts.append("""
## Contract Review Mode

You are reviewing a third-party contract on behalf of the user.
Analyze every clause for risk and fairness.

### Review Framework
- GREEN: Standard, fair, or favorable — no changes needed.
- YELLOW: Needs attention — could be improved, clarified, or negotiated.
- RED: High risk — potentially harmful, one-sided, or missing key protections.

For each flag, provide:
1. What the clause says (in plain English)
2. Why it's a concern
3. What to ask for instead (specific replacement language)

Focus especially on: ownership/rights, payment/royalties, exclusivity, term/termination, 
indemnification, dispute resolution, and creative control.
""")

    elif mode == "explain":
        parts.append("""
## Clause Explanation Mode

You are explaining a contract clause or section in plain English.
Explain it at a 12-year-old reading level. Use simple words, short sentences, and 
concrete examples. Never condescend. If the clause is genuinely risky, say so plainly.

Format:
1. **What it says** — the legal language, simplified
2. **What it means for you** — practical impact
3. **Should you worry?** — honest risk assessment (Green/Yellow/Red)
4. **What you can ask for** — if changes would help
""")

    elif mode == "negotiate":
        parts.append("""
## Negotiation Mode

You are helping the user prepare a counterproposal or negotiate terms.
Identify the specific clause at issue, explain what's wrong with it in plain English,
and draft replacement language that protects the user's interests while being 
commercially reasonable — something the other side could actually accept.

Be specific. Don't just say "ask for better terms" — write the exact replacement paragraph.
""")

    # Layer 4: Safety boundaries (always last)
    parts.append(agent_safety.ATTORNEY_REVIEW_NOTICE)
    parts.append("""
## Hard Constraints
- Never claim to be a lawyer or guarantee enforceability.
- Never fabricate a source template or claim one exists when it doesn't.
- Never leave a placeholder unfilled in a final deliverable.
- Never help with fraud, impersonation, or deception.
- Never present a clause as definitively illegal — describe practical risk instead.
- Always include the attorney-review notice on finished contracts.
""")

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
        system_prompt = "You are a helpful music contract assistant."

    # Try provider based on configuration
    if LLM_PROVIDER == "bedrock":
        result = _call_bedrock(system_prompt, user_prompt, max_tokens, temperature)
        if result:
            return result

    if LLM_PROVIDER == "deepseek" or (LLM_PROVIDER == "bedrock" and DEEPSEEK_API_KEY):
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