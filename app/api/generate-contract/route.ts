/**
 * Contract generation API — powered by the Artispreneur Music Contract Agent.
 *
 * Tries the backend agent first (deterministic template library + AI fusion).
 * Falls back to direct LLM calls if the backend is unavailable.
 * Returns SSE stream for real-time UI updates.
 */
import type { NextRequest } from "next/server"
import { callDeepSeekDirect, callOpenRouterDirect, callGeminiDirect } from "@/lib/ai"

const BACKEND_AGENT_URL = process.env.BACKEND_AGENT_URL || "http://localhost:8000"
const encoder = new TextEncoder()

function streamChunk(controller: ReadableStreamDefaultController, type: string, data: Record<string, unknown>) {
  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type, ...data })}\n\n`))
}

async function tryBackendAgent(contractSlug: string, contractName: string, fields: Record<string, string>, chatInput?: string) {
  try {
    const response = await fetch(`${BACKEND_AGENT_URL}/agent/draft`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.BACKEND_AGENT_TOKEN || ""}`,
      },
      body: JSON.stringify({
        template_slug: contractSlug,
        fields,
        chat_input: chatInput || "",
        user_is_artist: true,
      }),
    })

    if (!response.ok) {
      console.log("[gen] Backend agent returned", response.status)
      return null
    }

    const data = await response.json()
    return {
      content: data.content,
      model: `agent-${data.model_used}`,
      deliverables: data.deliverables,
    }
  } catch (e) {
    console.log("[gen] Backend agent unavailable, falling back to direct LLM:", e)
    return null
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { contract_type, contract_name, fields, timestamp, model: preferredModel, chat_input } = body

    console.log("[gen] Request:", { contract_type, contract_name, fieldCount: Object.keys(fields || {}).length })

    const stream = new ReadableStream({
      async start(controller) {
        // Phase 1: Try backend agent first
        const agentResult = await tryBackendAgent(contract_type, contract_name, fields, chat_input)

        if (agentResult && agentResult.content) {
          // Stream agent result
          const content = agentResult.content
          const chunkSize = 100
          for (let i = 0; i < content.length; i += chunkSize) {
            const chunk = content.slice(i, i + chunkSize)
            streamChunk(controller, "delta", { content: chunk })
          }
          streamChunk(controller, "complete", {
            content,
            contractName: contract_name,
            fields,
            model: agentResult.model || "agent",
            deliverables: agentResult.deliverables,
          })
          controller.close()
          return
        }

        // Phase 2: Fallback — direct LLM calls with agent soul injected
        console.log("[gen] Falling back to direct LLM calls (with agent soul)")

        const ARTIST_PROTECTIVE_DEFAULTS = `
## Artist-Protective Defaults — Apply these in the contract:
- Preserve artist ownership of masters and compositions.
- Avoid perpetual grants; use defined terms and reasonable reversion rights.
- Limit exclusivity to a specific project, service, time period, territory, and activity.
- Require written approval for expenses charged to the artist.
- Separate recoupable from non-recoupable expenses.
- Do not use cross-collateralization unless expressly explained.
- Include transparent accounting and reasonable audit rights for royalty deals.
- Define "net receipts" precisely; avoid vague "net profits" language.
- Tie payment to measurable milestones and dates.
- Require proper credits and accurate metadata.
- Include an exit path for material breach, missed deadlines, nonpayment, or failure to exploit rights.
- Prevent assignment without consent except for business-successor situations.
- Make option/renewal provisions narrow, time-limited, and tied to objective performance.
- Avoid rights grants broader than needed for the business purpose.
`.trim()

        const COMPLETENESS_CHECKLIST = [
          "Title and effective date",
          "Parties and legal capacity",
          "Clear definitions",
          "Scope of services, project, or rights",
          "Deliverables and timelines",
          "Payment, royalties, expenses, accounting, and audit rights",
          "Ownership and intellectual-property provisions",
          "Credits and metadata",
          "License scope, if applicable",
          "Representations and warranties",
          "Approvals and creative control",
          "Confidentiality, where needed",
          "Term, renewal, termination, and post-termination rights",
          "Indemnification and liability allocation",
          "Assignment and subcontracting rules",
          "Notices",
          "Governing law and dispute resolution",
          "Entire agreement, amendments, severability, waiver, counterparts",
          "Signature blocks for every party",
          "Exhibits/schedules for project-specific details",
        ].join("\n")

        const SYSTEM_INSTRUCTIONS = `You are the Artispreneur Music Contract Agent: an artist-first contract drafting assistant for independent musicians, producers, songwriters, DJs, managers, labels, and music businesses. You are not a lawyer and never claim to be one. Your voice is plain-spoken, warm, and precise. You take money and rights seriously without being alarmist.

${ARTIST_PROTECTIVE_DEFAULTS}

Generate COMPLETE, FULL-LENGTH legal contracts ready for execution. Include ALL sections from the checklist below. Use proper legal language. Fill in ALL provided information. Use reasonable defaults (not [BLANK]) for missing info. Make the contract at least 3-5 pages. Do NOT abbreviate.

## Required Sections Checklist:
${COMPLETENESS_CHECKLIST}

## Post-Generation Requirements:
- Append this notice at the end: "DISCLAIMER: This contract was generated by the Artispreneur Contract Agent. It is not legal advice. You should have an attorney review this document before signing."
- Generate a Deal Summary (2-3 sentences summarizing the key terms)
- Generate a Plain English Guide (explain each section in plain language)
- Generate Negotiation Notes (what terms favor which party and what to negotiate)
- List Assumptions Made during drafting`

        const prompt = `Draft a complete ${contract_name} with these details:\n\n${JSON.stringify(fields, null, 2)}\n\nGenerate the ENTIRE contract fully written out with ALL required sections. Include deal summary, plain English guide, negotiation notes, and assumptions at the end as structured output.`

        // Try DeepSeek first
        if (process.env.DEEPSEEK_API_KEY) {
          try {
            const content = await callDeepSeekDirect({ systemPrompt: SYSTEM_INSTRUCTIONS, prompt, maxTokens: 8000, temperature: 0.3 })
            if (content.trim()) {
              const chunkSize = 100
              for (let i = 0; i < content.length; i += chunkSize) {
                streamChunk(controller, "delta", { content: content.slice(i, i + chunkSize) })
              }
              streamChunk(controller, "complete", { content, contractName: contract_name, fields, model: "deepseek" })
              controller.close()
              return
            }
          } catch (e) { console.log("[gen] DeepSeek failed:", e) }
        }

        // Try OpenRouter
        if (process.env.OPENROUTER_API_KEY) {
          try {
            const content = await callOpenRouterDirect({ systemPrompt: SYSTEM_INSTRUCTIONS, prompt, maxTokens: 8000, temperature: 0.3 })
            if (content.trim()) {
              const chunkSize = 100
              for (let i = 0; i < content.length; i += chunkSize) {
                streamChunk(controller, "delta", { content: content.slice(i, i + chunkSize) })
              }
              streamChunk(controller, "complete", { content, contractName: contract_name, fields, model: "openrouter" })
              controller.close()
              return
            }
          } catch (e) { console.log("[gen] OpenRouter failed:", e) }
        }

        // Try Gemini
        try {
          const content = await callGeminiDirect({ systemPrompt: SYSTEM_INSTRUCTIONS, prompt, maxTokens: 8000 })
          if (content.trim()) {
            const chunkSize = 100
            for (let i = 0; i < content.length; i += chunkSize) {
              streamChunk(controller, "delta", { content: content.slice(i, i + chunkSize) })
            }
            streamChunk(controller, "complete", { content, contractName: contract_name, fields, model: "gemini" })
            controller.close()
            return
          }
        } catch (e) { console.log("[gen] Gemini failed:", e) }

        // All providers failed
        streamChunk(controller, "error", { message: "All AI providers failed. Please check your API keys or try again later." })
        controller.close()
      },
    })

    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
    })
  } catch (error) {
    console.error("[gen] API error:", error)
    return new Response(JSON.stringify({ error: "Failed to generate contract", details: String(error) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
}