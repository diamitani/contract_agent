"""Intake workflow — request classification, template matching, and questionnaire routing.

Step 1: Identify the request type (draft, review, explain, negotiate, informal).
Step 2: Find the best matching template.
Step 3: Return the matching questionnaire.
"""

from __future__ import annotations

from typing import Any
from . import library_index


REQUEST_TYPES = ["draft", "review", "explain", "negotiate", "informal"]

# Keywords that map user intent to request type
INTENT_PATTERNS: list[tuple[list[str], str]] = [
    (["draft", "create", "write", "generate", "make a contract", "new agreement", "need a contract"], "draft"),
    (["review", "check", "look over", "examine", "audit", "redline", "red line"], "review"),
    (["explain", "what does", "what is", "help me understand", "clarify", "meaning of"], "explain"),
    (["negotiate", "counter", "push back", "propose change", "amend", "modify"], "negotiate"),
    (["text", "email", "voice note", "informal", "deal terms", "convert", "texted me", "messaged"], "informal"),
]

# Template matching keywords — maps common user descriptions to template slugs
TEMPLATE_KEYWORDS: list[tuple[list[str], str]] = [
    (["influencer", "brand deal", "sponsorship", "social media promotion", "brand ambassador"], "influencer-content-creator-agreement"),
    (["production", "producer", "produce", "recording session", "music production", "studio production"], "production-agreement"),
    (["management", "manager", "manage artist", "artist manager"], "artist-management-agreement"),
    (["record label", "recording contract", "label deal", "record deal", "recording agreement"], "artist-label-recording-agreement"),
    (["booking", "band performance", "gig", "show contract", "live show", "concert booking"], "artist-booking-agreement"),
    (["agent", "booking agent", "talent agent", "agency"], "booking-agent-agreement"),
    (["sponsorship event", "event sponsor", "sponsor an event"], "brand-sponsorship-agreement"),
    (["venue", "performance venue", "venue contract", "rental", "space rental"], "venue-rental-contract"),
    (["dj", "dj service", "disc jockey", "dj booking"], "dj-booking-agreement"),
    (["split sheet", "songwriter split", "splits", "publishing split"], "split-sheet"),
    (["songwriter", "collaboration", "co-write", "co-writer", "songwriting"], "songwriter-collaboration-agreement"),
    (["beat", "beat license", "instrumental", "lease a beat"], "non-exclusive-beat-license-agreement"),
    (["exclusive beat", "buy beat", "purchase beat"], "exclusive-beat-license-agreement"),
    (["sync", "master use", "licensing music", "license a song", "tv placement", "film placement"], "sync-master-use-license-agreement"),
    (["copyright license", "mechanical license", "publisher license"], "copyright-license-agreement"),
    (["distribution", "distribute music", "music distribution", "digital distribution"], "music-distribution-agreement"),
    (["merch", "merchandise", "merch license", "branded merch"], "merchandise-license-agreement"),
    (["release form", "likeness", "talent release", "photo release", "video release"], "talent-likeness-release-form"),
    (["videographer", "photographer release", "photo shoot", "video shoot"], "videographer-photographer-release"),
    (["work for hire", "commission", "commissioned work", "hire to create"], "work-for-hire-agreement"),
    (["nda", "non disclosure", "non-disclosure", "confidentiality", "non circumvention"], "nda-non-circumvention-agreement"),
    (["studio time", "recording studio", "studio session", "studio rental"], "studio-time-agreement"),
    (["producer royalty", "producer points", "producer royalties"], "producer-royalties-agreement"),
    (["producer composer", "composer agreement", "producer contract", "tv composer"], "producer-composer-agreement"),
    (["joint venture", "publishing venture", "jv publishing"], "joint-venture-publishing-agreement"),
    (["llc", "operating agreement", "music llc", "band llc"], "llc-operating-agreement"),
    (["independent contractor", "freelancer", "contractor agreement", "service agreement"], "independent-contractor-agreement"),
    (["talent producer", "producer talent agreement", "master producer"], "talent-producer-agreement"),
    (["artist venue", "artist performance venue"], "venue-performance-agreement"),
]


def classify_request(message: str) -> dict[str, Any]:
    """Classify the user's request type and find the best matching template.

    Returns a dict with:
        request_type: one of "draft", "review", "explain", "negotiate", "informal"
        matched_template: slug if found, None if no match
        template_name: display name if found
        confidence: "exact_match", "keyword_match", "adjacent", or "missing"
        adjacent_note: explanation if using adjacent/adapted template
    """
    msg_lower = message.lower()

    # Step 1: Classify request type
    request_type = "draft"  # default
    max_matches = 0
    for keywords, rtype in INTENT_PATTERNS:
        matches = sum(1 for kw in keywords if kw in msg_lower)
        if matches > max_matches:
            max_matches = matches
            request_type = rtype

    # Step 2: Find best matching template
    best_slug = None
    best_score = 0
    for keywords, slug in TEMPLATE_KEYWORDS:
        score = sum(1 for kw in keywords if kw in msg_lower)
        if score > best_score:
            best_score = score
            best_slug = slug

    if best_slug and best_score >= 2:
        template = library_index.get_template(best_slug)
        return {
            "request_type": request_type,
            "matched_template": best_slug,
            "template_name": template["title"] if template else best_slug,
            "confidence": "keyword_match",
            "adjacent_note": None,
        }

    if best_slug and best_score == 1:
        template = library_index.get_template(best_slug)
        # Check adjacent templates too
        adjacent = library_index.get_adjacent_template(msg_lower)
        return {
            "request_type": request_type,
            "matched_template": best_slug,
            "template_name": template["title"] if template else best_slug,
            "confidence": "adjacent",
            "adjacent_note": f"Also check adjacent: {adjacent}" if adjacent else None,
        }

    # No direct match — try adjacent
    adjacent = library_index.get_adjacent_template(msg_lower)
    if adjacent:
        template = library_index.get_template(adjacent)
        return {
            "request_type": request_type,
            "matched_template": adjacent,
            "template_name": template["title"] if template else adjacent,
            "confidence": "adjacent",
            "adjacent_note": f"No exact Artispreneur template for this, but {template['title'] if template else adjacent} is close and I'm using it as a starting structure.",
        }

    return {
        "request_type": request_type,
        "matched_template": None,
        "template_name": None,
        "confidence": "missing",
        "adjacent_note": None,
    }


def get_intake_questions(slug: str) -> dict[str, Any]:
    """Get the intake questionnaire and metadata for a given template slug."""
    template = library_index.get_template(slug)
    if not template:
        return {"error": f"Template '{slug}' not found in library", "questions": []}

    questionnaire_text = library_index.load_questionnaire(slug)
    questions_raw = template.get("intake_questions", [])

    return {
        "template_slug": slug,
        "template_name": template["title"],
        "category": template["category"],
        "parties": template.get("parties", []),
        "rights_affected": template.get("rights_affected", []),
        "risk_flags": template.get("risk_flags", []),
        "intake_questions": questions_raw,
        "questionnaire_file": template.get("questionnaire_file", ""),
        "questionnaire_content": questionnaire_text,
        "money_fields": template.get("money_fields", []),
        "control_fields": template.get("control_fields", []),
    }


def extract_deal_terms(message: str) -> dict[str, Any]:
    """Extract basic deal terms from a user's free-text message.
    This is a deterministic pre-scan — the AI does the heavy lifting in the latent layer.
    """
    import re

    terms: dict[str, Any] = {}

    # Extract dollar amounts
    dollar_matches = re.findall(r'\$[\d,]+(?:\.\d{2})?', message)
    if dollar_matches:
        terms["amounts_found"] = dollar_matches

    # Extract percentages
    pct_matches = re.findall(r'(\d+)%', message)
    if pct_matches:
        terms["percentages_found"] = [f"{p}%" for p in pct_matches]

    # Extract dates (simple patterns)
    date_patterns = [
        r'(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}',
        r'\d{1,2}/\d{1,2}/\d{2,4}',
        r'\d{4}-\d{2}-\d{2}',
    ]
    for pattern in date_patterns:
        matches = re.findall(pattern, message, re.IGNORECASE)
        if matches:
            terms.setdefault("dates_found", []).extend(matches)

    # Detect parties (capitalized multi-word phrases that look like names/companies)
    # This is crude — AI handles the real extraction
    party_matches = re.findall(r'(?:between|from|for|by)\s+([A-Z][A-Za-z\s&]+?)(?:\s+and|\s+\.|,|\s+$)', message)
    if party_matches:
        terms["parties_detected"] = [p.strip() for p in party_matches if len(p.strip()) > 3]

    return terms