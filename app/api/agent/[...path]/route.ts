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
  runAgentChat,
  runAgentDraft,
  runAgentExplain,
  runAgentReview,
} from "@/lib/agent/engine"
import { getActiveLLMProviderSummary } from "@/lib/agent/llm"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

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
        agent: "ArtispreneurContracts Music Contract Agent",
        templates_loaded: countAgentTemplates(),
        llm_provider: llm.primary,
        vercel_gateway_configured: llm.vercelGatewayConfigured,
        gemini_configured: llm.geminiConfigured,
      })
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

      const result = await runAgentChat({
        message: message.slice(0, 4000),
        history,
        context: body.context,
        userIsArtist: body.user_is_artist !== false,
      })
      return NextResponse.json(result)
    }

    if (route === "draft") {
      const templateSlug = String(body.template_slug || "").trim()
      if (!templateSlug) {
        return NextResponse.json({ error: "template_slug is required" }, { status: 400 })
      }
      const fields = typeof body.fields === "object" && body.fields !== null ? body.fields : {}
      const result = await runAgentDraft({
        templateSlug,
        fields,
        chatInput: typeof body.chat_input === "string" ? body.chat_input.slice(0, 6000) : undefined,
        userIsArtist: body.user_is_artist !== false,
        useAiCustomClauses: Boolean(body.use_ai_custom_clauses),
        branding: typeof body.branding === "object" && body.branding !== null ? body.branding : undefined,
      })
      return NextResponse.json(result)
    }

    if (route === "review") {
      const contractText = String(body.contract_text || "").trim()
      if (contractText.length < 20) {
        return NextResponse.json({ error: "Please paste at least 20 characters of contract text to review." }, { status: 400 })
      }
      const result = await runAgentReview({
        contractText,
        userIsArtist: body.user_is_artist !== false,
        quickScanOnly: Boolean(body.quick_scan_only),
      })
      return NextResponse.json(result)
    }

    if (route === "explain") {
      const clauseText = String(body.clause_text || "").trim()
      if (clauseText.length < 10) {
        return NextResponse.json({ error: "Please enter a clause of at least 10 characters to explain." }, { status: 400 })
      }
      const result = await runAgentExplain({
        clauseText,
        userIsArtist: body.user_is_artist !== false,
      })
      return NextResponse.json(result)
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