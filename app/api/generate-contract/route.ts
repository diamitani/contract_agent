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

        // Phase 2: Fallback — direct LLM calls
        console.log("[gen] Falling back to direct LLM calls")

        const SYSTEM_INSTRUCTIONS = `You are a professional legal contract generator. Generate COMPLETE, FULL-LENGTH legal contracts that are ready for execution. Include ALL standard sections: Title, Recitals, Definitions, Scope of Work, Compensation, Term and Termination, Confidentiality, Intellectual Property, Representations and Warranties, Indemnification, Limitation of Liability, Dispute Resolution, Force Majeure, General Provisions, and Signature Blocks. Use proper legal language. Fill in ALL provided information. Use [BLANK] only for missing info. Make the contract at least 3-5 pages. Do NOT abbreviate.`

        const prompt = `Generate a COMPLETE, FULL-LENGTH legal ${contract_name} document. Contract Type: ${contract_type}. Fields: ${JSON.stringify(fields, null, 2)}. Generate the ENTIRE contract fully written out.`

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