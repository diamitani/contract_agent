"""Output generation — deal summaries, assumptions, plain-English guides, negotiation notes."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from typing import Any

from . import safety

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS_DIR = os.path.join(HERE, "scripts")
RENDER_SCRIPT = os.path.join(SCRIPTS_DIR, "render_docx.py")


def build_deal_summary(fields: dict[str, Any], template_name: str, contract_content: str) -> str:
    """Generate a human-readable deal summary from the filled fields."""
    lines = [
        f"# Deal Summary — {template_name}",
        "",
        "## Key Terms",
        "",
    ]
    for key, value in fields.items():
        if value and str(value).strip():
            label = key.replace("_", " ").title()
            lines.append(f"- **{label}**: {value}")

    lines.extend([
        "",
        "## Rights & Ownership",
        "",
        "*(Review the full contract for complete rights provisions)*",
        "",
        "## Next Steps",
        "",
        "1. Review the complete contract carefully.",
        "2. Fill in any remaining [BLANK] fields.",
        "3. Have an entertainment attorney review before signing.",
        "4. Both parties sign and retain copies.",
    ])

    return "\n".join(lines)


def build_assumptions(fields: dict[str, Any]) -> list[str]:
    """List assumptions made during drafting based on which fields were empty or defaulted."""
    assumptions = []
    for key, value in fields.items():
        if not value or str(value).strip() == "":
            label = key.replace("_", "name", "").replace("_", " ").title()
            assumptions.append(f"{label} was not provided — filled with a placeholder or reasonable default.")

    if not assumptions:
        assumptions.append("All field values were provided by the user.")
    else:
        assumptions.append("The user deviated from artist-protective defaults in {count} areas.".format(
            count=len(assumptions)
        ))

    return assumptions


def build_plain_english_guide(contract_content: str, template_name: str) -> str:
    """Build a skeleton plain-English guide. The AI fills in the content via the latent layer."""
    return f"""# Plain-English Guide — {template_name}

This guide explains the key sections of your contract in everyday language.

*(The AI agent will populate this with section-by-section explanations at a 12-year-old reading level.)*

---

## What this contract is
{contract_content[:200]}...

## Key things to know
- This document will be explained section by section by the agent.
- Every major clause gets a simple translation.
- Watch for the attorney-review notice at the end.

---

**Remember:** This guide simplifies the legal language but is not legal advice.
"""


def build_negotiation_notes(risk_flags: list[dict[str, Any]], contract_type: str) -> str:
    """Build negotiation notes based on the template's risk flags."""
    lines = [
        "# Negotiation Notes",
        "",
        f"These notes highlight provisions in the {contract_type} that commonly need negotiation.",
        "",
    ]

    if risk_flags:
        lines.append("## Risk Flags to Address")
        lines.append("")
        for flag in risk_flags:
            severity = flag.get("severity", "info").upper()
            text = flag.get("text", "")
            icon = {"RED": "🔴", "YELLOW": "🟡", "GREEN": "🟢"}.get(severity, "⚪")
            lines.append(f"- {icon} **{severity}**: {text}")

    lines.extend([
        "",
        "## Artist-Protective Counterproposals",
        "",
        "When negotiating from the artist's side:",
        "",
        "- **Ownership**: Push for artist retention of masters. Offer license-back if needed.",
        "- **Term**: Seek defined terms with clear reversion, not 'in perpetuity.'",
        "- **Exclusivity**: Limit to specific project, territory, and timeframe.",
        "- **Expenses**: Require prior written approval for any expenses charged to you.",
        "- **Accounting**: Demand semi-annual royalty statements with audit rights.",
        "- **Exit**: Include termination for material breach, non-payment, or failure to exploit.",
        "",
        "## When to Get a Lawyer",
        "",
        "If the other side pushes back hard on ownership, exclusivity, or royalty terms — ",
        "or if this is your first deal of this type — have a music attorney review it.",
        "The cost of a review is almost always less than the cost of a bad deal.",
    ])

    return "\n".join(lines)


def render_docx(contract_content: str, title: str, effective_date: str = "",
                parties: list[str] | None = None) -> str:
    """Render contract content to a .docx file. Returns the output file path.

    Falls back to python-docx if the render script is unavailable.
    """
    parties = parties or []
    spec: dict[str, Any] = {
        "title": title,
        "effective_date": effective_date,
        "parties": parties,
        "sections": _parse_sections(contract_content),
        "signature_blocks": parties,
        "notice": safety.get_attorney_review_notice(),
    }

    # Try the render script first
    if os.path.isfile(RENDER_SCRIPT):
        try:
            with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
                json.dump(spec, f)
                input_path = f.name

            output_path = tempfile.mktemp(suffix=".docx")
            result = subprocess.run(
                ["python3", RENDER_SCRIPT, "--input", input_path, "--output", output_path],
                capture_output=True, text=True, timeout=30,
            )
            os.unlink(input_path)

            if result.returncode == 0 and os.path.isfile(output_path):
                return output_path
        except Exception:
            pass

    # Fallback: in-memory python-docx
    return _render_docx_fallback(spec)


def _parse_sections(content: str) -> list[dict[str, str]]:
    """Split contract content into heading/body sections."""
    sections = []
    current_heading = "Preamble"
    current_body: list[str] = []

    for line in content.split("\n"):
        stripped = line.strip()
        # Detect headings: ALL CAPS, numbered sections, or markdown headers
        if (stripped.isupper() and len(stripped) > 5 and len(stripped) < 80) or \
           (stripped.startswith("#") and len(stripped) < 80) or \
           (stripped and stripped[0].isdigit() and "." in stripped[:4]):
            if current_body:
                sections.append({"heading": current_heading, "body": "\n\n".join(current_body)})
            current_heading = stripped.lstrip("#").strip()
            current_body = []
        else:
            if stripped:
                current_body.append(stripped)

    if current_body:
        sections.append({"heading": current_heading, "body": "\n\n".join(current_body)})

    if not sections:
        sections = [{"heading": title, "body": content} for title in [""]] if not sections else sections
        sections = [{"heading": "Agreement", "body": content}]

    return sections


def _render_docx_fallback(spec: dict[str, Any]) -> str:
    """Fallback docx renderer using python-docx directly."""
    try:
        from docx import Document
        from docx.shared import Pt, Inches
        from docx.enum.text import WD_ALIGN_PARAGRAPH
    except ImportError:
        # Write a text file as absolute last resort
        output_path = tempfile.mktemp(suffix=".txt")
        with open(output_path, "w") as f:
            f.write(spec.get("title", "AGREEMENT"))
            f.write("\n\n")
            for sec in spec.get("sections", []):
                f.write(f"\n{sec.get('heading', '')}\n")
                f.write(sec.get("body", ""))
                f.write("\n")
        return output_path

    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)

    title = doc.add_heading(spec.get("title", "AGREEMENT"), level=1)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER

    if spec.get("effective_date"):
        p = doc.add_paragraph(f"Effective Date: {spec['effective_date']}")
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    for sec in spec.get("sections", []):
        heading = sec.get("heading", "")
        body = sec.get("body", "")
        if heading:
            h = doc.add_heading(heading, level=2)
            for run in h.runs:
                run.font.size = Pt(12)
        for para in body.split("\n\n"):
            para = para.strip()
            if para:
                doc.add_paragraph(para)

    # Signature blocks
    blocks = spec.get("signature_blocks", [])
    if blocks:
        doc.add_paragraph()
        doc.add_heading("Signatures", level=2)
        for role in blocks:
            doc.add_paragraph(f"{role}: ___________________________")
            doc.add_paragraph("Date: ___________________________")
            doc.add_paragraph()

    # Attorney notice
    notice = spec.get("notice", "")
    if notice:
        doc.add_paragraph()
        p = doc.add_paragraph()
        run = p.add_run(notice)
        run.italic = True
        run.font.size = Pt(9)

    output_path = tempfile.mktemp(suffix=".docx")
    doc.save(output_path)
    return output_path


def build_all_deliverables(
    contract_content: str,
    template_name: str,
    fields: dict[str, Any],
    template_slug: str = "",
) -> dict[str, Any]:
    """Generate all deliverable outputs for a completed contract."""
    from . import library_index

    template = library_index.get_template(template_slug) if template_slug else None
    risk_flags = template.get("risk_flags", []) if template else []

    return {
        "deal_summary": build_deal_summary(fields, template_name, contract_content),
        "assumptions": build_assumptions(fields),
        "plain_english_guide": build_plain_english_guide(contract_content, template_name),
        "negotiation_notes": build_negotiation_notes(risk_flags, template_name),
        "attorney_notice": safety.get_attorney_review_notice(),
        "attorney_review_recommended": safety.attorney_review_recommended(contract_content, template_name),
    }