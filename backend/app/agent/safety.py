"""Safety and legal boundaries — attorney-review triggers, required notices, hard limits."""

ATTORNEY_REVIEW_NOTICE = """Important: This document is an artist-support drafting tool and is not meant to replace legal advice. Music agreements can create long-term rights and financial obligations. Before signing, have a licensed entertainment attorney in the relevant jurisdiction review any agreement involving substantial money, ownership transfer, exclusivity, publishing, masters, catalog rights, employment, litigation, or a long-term commitment — if you can afford or choose to."""

HIGH_RISK_TRIGGERS = [
    "transfer of master or publishing ownership",
    "in perpetuity, irrevocable, or worldwide rights grants",
    "recording, publishing, distribution, management, or 360 deal",
    "recoupment, cross-collateralization, advances, or royalty accounting",
    "minor, estate, trust, or entity-signatory issue",
    "dispute, threatened lawsuit, infringement allegation, or settlement",
    "large financial commitment or personal guarantee",
    "non-compete, broad exclusivity, or right of first refusal",
    "unfamiliar governing-law jurisdiction",
    "buyout, catalog acquisition, or royalty sale",
    "formation of a joint venture or LLC",
]

DENIED_BEHAVIORS = [
    "fraud",
    "impersonation",
    "forging signatures",
    "hiding material terms from a party to the agreement",
    "evading tax obligations",
    "creating deceptive agreements",
]


def get_attorney_review_notice() -> str:
    return ATTORNEY_REVIEW_NOTICE


def check_high_risk(content: str) -> list[str]:
    """Check contract content for high-risk triggers and return the ones found."""
    triggered = []
    content_lower = content.lower()
    for trigger in HIGH_RISK_TRIGGERS:
        # Simple keyword matching for each trigger
        keywords = trigger.replace(",", "").split()
        # Check if at least 2 keywords from the trigger appear
        matches = sum(1 for kw in keywords if kw in content_lower)
        if matches >= 2 or (len(keywords) == 1 and matches >= 1):
            triggered.append(trigger)
    return triggered


def is_denied_request(message: str) -> str | None:
    """Check if a user request falls into a denied behavior category.
    Returns the denied category if found, None otherwise."""
    msg_lower = message.lower()
    for behavior in DENIED_BEHAVIORS:
        keywords = behavior.replace("-", " ").split()
        matches = sum(1 for kw in keywords if kw in msg_lower)
        if matches >= len(keywords) * 0.6:  # 60% of keywords match
            return behavior
    return None


def attorney_review_recommended(content: str, contract_type: str = "") -> tuple[bool, list[str]]:
    """Determine if attorney review should be recommended for this contract.
    Returns (should_recommend, triggered_reasons)."""
    triggered = check_high_risk(content)

    # Always recommend for certain contract types
    always_recommend = [
        "recording",
        "publishing",
        "distribution",
        "management",
        "label",
        "joint venture",
        "llc",
        "operating agreement",
        "catalog",
        "buyout",
    ]
    ct_lower = contract_type.lower()
    for keyword in always_recommend:
        if keyword in ct_lower:
            if "attorney review" not in " ".join(triggered):
                triggered.append(f"contract type involves {keyword} (always recommend attorney review)")

    return len(triggered) > 0, triggered