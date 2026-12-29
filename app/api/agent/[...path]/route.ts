import { NextRequest, NextResponse } from "next/server"
import {
  countAgentTemplates,
  getAgentTemplate,
  getAllAgentTemplates,
  loadAgentQuestionnaire,
  loadAgentTemplateText,
} from "@/lib/agent/library"
import {
  buildAllDeliverables,
  classifyRequest,
  extractDealTerms,
  renderContractDocx,
} from "@/lib/agent/engine"
import { runAgent, type AgentResult } from "@/lib/agent/path"
import { loadSkills, WORK_MODES } from "@/lib/agent/skills"
import { AGENT_NAME } from "@/lib/agent/soul"
import { getActiveLLMProviderSummary } from "@/lib/agent/llm"

import { getBuyer } from "@/lib/billing/auth"
import { claimContract } from "@/lib/billing/entitlements"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Old endpoints keep their response shape; the new fields are only added. */
function withRun(result: AgentResult) {
  return {
    ...result.legacy,
    open_items: result.open_items,
    next_action: result.next_action,
    attorney_review_recommended: result.legacy.attorney_review_recommended ?? result.attorney_review_recommended,
    receipt: result.receipt,
  }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params
  const route = path.join("/")

  try {
    if (route === "healthz") {
      const llm = getActiveLLMProviderSummary()
      return NextResponse.json({
        status: "ok",
        agent: AGENT_NAME,
        skills_loaded: loadSkills().size,
        templates_loaded: countAgentTemplates(),
        llm_provider: llm.primary,
        vercel_gateway_configured: llm.vercelGatewayConfigured,
        gemini_configured: llm.geminiConfigured,
      })
    }

    if (route === "skills") {
      const skills = [...loadSkills().values()].map(({ name, description, modes, appliesTo }) => ({ name, description, modes, applies_to: appliesTo }))
      return NextResponse.json({ skills, total: skills.length })
    }

    if (route === "templates") {
      const templates = getAllAgentTemplates()
      return NextResponse.json({
        templates,
        total: templates.length,
      })
    }

    if (path[0] === "templates" && path[1]) {
      const slug = path[1]
      const template = getAgentTemplate(slug)
      if (!template) {
        return NextResponse.json({ error: `Template '${slug}' not found` }, { status: 404 })
      }
      const questionnaire = loadAgentQuestionnaire(template.slug)
      const templateText = loadAgentTemplateText(template.slug)
      return NextResponse.json({
        template,
        questionnaire,
        template_text: templateText,
      })
    }

    return NextResponse.json({ error: `Unknown agent GET route: /api/agent/${route}` }, { status: 404 })
  } catch (error) {
    console.error("[api/agent] GET error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Agent error" },
      { status: 500 },
    )
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params
  const route = path.join("/")

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, any>

    if (route === "intake") {
      const message = String(body.message || "").trim()
      if (!message) {
        return NextResponse.json({ error: "Message is required" }, { status: 400 })
      }
      const classification = classifyRequest(message)
      const extracted = extractDealTerms(message)
      const template = classification.matched_template
        ? getAgentTemplate(classification.matched_template)
        : null

      return NextResponse.json({
        request_type: classification.request_type,
        matched_template: classification.matched_template,
        template_name: classification.template_name,
        confidence: classification.confidence,
        intake_questions: template
          ? {
              template_slug: template.slug,
              template_name: template.title,
              category: template.category,
              parties: template.parties,
              rights_affected: template.rights_affected,
              risk_flags: template.risk_flags,
              intake_questions: template.intake_questions,
              money_fields: template.money_fields,
              control_fields: template.control_fields,
            }
          : null,
        extracted_terms: extracted,
        adjacent_note: classification.adjacent_note,
      })
    }

    if (route === "chat") {
      const message = String(body.message || "").trim()
      if (!message) {
        return NextResponse.json({ error: "Message cannot be empty" }, { status: 400 })
      }
      const history = Array.isArray(body.history)
        ? body.history
            .filter((h: any) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
            .map((h: any) => ({ role: h.role as "user" | "assistant", content: h.content.slice(0, 4000) }))
        : []

      const result = await runAgent({
        message: message.slice(0, 4000),
        deliver: "chat",
        history,
        templateSlug: body.context?.template_slug,
        userIsArtist: body.user_is_artist !== false,
      })
      return NextResponse.json(withRun(result))
    }

    if (route === "draft") {
      const templateSlug = String(body.template_slug || "").trim()
      if (!templateSlug) {
        return NextResponse.json({ error: "template_slug is required" }, { status: 400 })
      }
      if (!getAgentTemplate(templateSlug)) {
        return NextResponse.json({ error: `Template '${templateSlug}' not found` }, { status: 404 })
      }
      const fields = typeof body.fields === "object" && body.fields !== null ? body.fields : {}
      const result = await runAgent({
        mode: "draft",
        templateSlug,
        fields,
        chatInput: typeof body.chat_input === "string" ? body.chat_input.slice(0, 6000) : undefined,
        userIsArtist: body.user_is_artist !== false,
        useAiCustomClauses: Boolean(body.use_ai_custom_clauses),
        branding: typeof body.branding === "object" && body.branding !== null ? body.branding : undefined,
      })
      return NextResponse.json(withRun(result))
    }

    if (route === "review") {
      const contractText = String(body.contract_text || "").trim()
      if (contractText.length < 20) {
        return NextResponse.json({ error: "Please paste at least 20 characters of contract text to review." }, { status: 400 })
      }
      const result = await runAgent({
        mode: "review",
        contractText,
        userIsArtist: body.user_is_artist !== false,
        quickScanOnly: Boolean(body.quick_scan_only),
      })
      return NextResponse.json(withRun(result))
    }

    if (route === "explain") {
      const clauseText = String(body.clause_text || "").trim()
      if (clauseText.length < 10) {
        return NextResponse.json({ error: "Please enter a clause of at least 10 characters to explain." }, { status: 400 })
      }
      const result = await runAgent({
        mode: "explain",
        clauseText,
        userIsArtist: body.user_is_artist !== false,
      })
      return NextResponse.json(withRun(result))
    }

    // The one door: the agent decides the mode and walks the path.
    if (route === "run") {
      const message = String(body.message || "").trim().slice(0, 6000)
      const contractText = String(body.contract_text || "").trim()
      const clauseText = String(body.clause_text || "").trim()
      const templateSlug = String(body.template_slug || "").trim()
      if (!message && !contractText && !clauseText && !templateSlug) {
        return NextResponse.json({ error: "Send a message, contract_text, clause_text or template_slug." }, { status: 400 })
      }
      if (body.mode && !(WORK_MODES as readonly string[]).includes(body.mode)) {
        return NextResponse.json({ error: `mode must be one of: ${WORK_MODES.join(", ")}` }, { status: 400 })
      }
      if (body.deliver && !["document", "chat"].includes(body.deliver)) {
        return NextResponse.json({ error: "deliver must be 'document' or 'chat'" }, { status: 400 })
      }
      if (templateSlug && !getAgentTemplate(templateSlug)) {
        return NextResponse.json({ error: `Template '${templateSlug}' not found` }, { status: 404 })
      }
      const result = await runAgent({
        message,
        mode: body.mode,
        deliver: body.deliver,
        templateSlug: templateSlug || undefined,
        fields: typeof body.fields === "object" && body.fields !== null ? body.fields : undefined,
        contractText: contractText || undefined,
        clauseText: clauseText || undefined,
        history: Array.isArray(body.history) ? body.history : undefined,
        userIsArtist: body.user_is_artist !== false,
        chatInput: typeof body.chat_input === "string" ? body.chat_input : undefined,
        useAiCustomClauses: Boolean(body.use_ai_custom_clauses),
        quickScanOnly: Boolean(body.quick_scan_only),
        branding: typeof body.branding === "object" && body.branding !== null ? body.branding : undefined,
      })
      return NextResponse.json({ ...result, legacy: undefined })
    }

    if (route === "deliverables") {
      const contractContent = String(body.contract_content || "")
      const templateName = String(body.template_name || "Music Agreement")
      const fields = typeof body.fields === "object" && body.fields !== null ? body.fields : {}
      const templateSlug = String(body.template_slug || "")
      const result = buildAllDeliverables({
        contractContent,
        templateName,
        fields,
        templateSlug,
      })
      return NextResponse.json(result)
    }

    if (route === "render") {
      const buyer = await getBuyer(request)
      if (!buyer) return NextResponse.json({ error: "Sign in to download" }, { status: 401 })
      const contractKey = String(body.contract_key || "")
      if (!contractKey || !(await claimContract(buyer, contractKey))) {
        return NextResponse.json({ error: "Purchase required to download" }, { status: 402 })
      }
      const contractContent = String(body.contract_content || "").trim()
      if (!contractContent) {
        return NextResponse.json({ error: "contract_content is required" }, { status: 400 })
      }
      const title = String(body.title || "Music Contract").slice(0, 150)
      const effectiveDate = String(body.effective_date || "")
      const parties = Array.isArray(body.parties) ? body.parties.map(String) : []
      const buffer = await renderContractDocx({
        contractContent,
        title,
        effectiveDate,
        parties,
      })
      const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80)
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${safeName}.docx"`,
        },
      })
    }

    return NextResponse.json({ error: `Unknown agent POST route: /api/agent/${route}` }, { status: 404 })
  } catch (error) {
    console.error(`[api/agent/${route}] POST error:`, error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Agent request failed" },
      { status: 500 },
    )
  }
}