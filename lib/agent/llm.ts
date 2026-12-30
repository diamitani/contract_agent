import { aiHeld, AI_HELD_MESSAGE } from "../ai-hold"
import { GoogleGenAI, ThinkingLevel } from "@google/genai"

export interface AgentLLMResult {
  text: string
  provider: "vercel-ai-gateway" | "gemini"
  model: string
}

export interface AgentChatMessage {
  role: "user" | "assistant"
  content: string
}

const VERCEL_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions"

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  })
}

async function callVercelAIGateway(options: {
  systemPrompt: string
  userPrompt: string
  history?: AgentChatMessage[]
}): Promise<AgentLLMResult | null> {
  const apiKey = process.env.AI_GATEWAY_API_KEY
  if (!apiKey) return null

  const primaryModel = process.env.AI_GATEWAY_MODEL || "openai/gpt-4o-mini"
  const candidateModels = Array.from(
    new Set([primaryModel, "google/gemini-3.5-flash-lite", "openai/gpt-4o-mini"]),
  )

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: options.systemPrompt },
    ...(options.history || []).slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: options.userPrompt },
  ]

  let lastError: string | null = null

  for (const model of candidateModels) {
    try {
      const response = await fetch(VERCEL_GATEWAY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
        }),
      })

      if (!response.ok) {
        lastError = `Vercel AI Gateway HTTP ${response.status}: ${await response.text()}`
        console.warn(`[agent-llm] ${model} failed:`, lastError)
        continue
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const text = json.choices?.[0]?.message?.content?.trim()
      if (text) {
        return {
          text,
          provider: "vercel-ai-gateway",
          model,
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      console.warn(`[agent-llm] Vercel AI Gateway error (${model}):`, lastError)
    }
  }

  console.warn("[agent-llm] All Vercel AI Gateway attempts failed; falling back to Gemini.", lastError)
  return null
}

async function callGeminiServer(options: {
  systemPrompt: string
  userPrompt: string
  history?: AgentChatMessage[]
  fastMode?: boolean
}): Promise<AgentLLMResult> {
  if (aiHeld()) throw new Error(AI_HELD_MESSAGE)
  const ai = getGeminiClient()
  if (!ai) {
    throw new Error(
      "No AI provider key configured on the server. Add AI_GATEWAY_API_KEY or GEMINI_API_KEY in Settings > Secrets.",
    )
  }

  const model = process.env.AGENT_GEMINI_MODEL || "gemini-3.5-flash-lite"
  const historyTranscript = (options.history || [])
    .slice(-10)
    .map((m) => `${m.role === "user" ? "User" : "Agent"}: ${m.content}`)
    .join("\n\n")

  const contents = historyTranscript
    ? `${historyTranscript}\n\nUser: ${options.userPrompt}`
    : options.userPrompt

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: options.systemPrompt,
      thinkingConfig: {
        thinkingLevel: options.fastMode ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
      },
    },
  })

  const text = (response.text ?? "").trim()
  if (!text) {
    throw new Error("Gemini returned an empty response.")
  }

  return {
    text,
    provider: "gemini",
    model,
  }
}

export async function callAgentLLM(options: {
  systemPrompt: string
  userPrompt: string
  history?: AgentChatMessage[]
  fastMode?: boolean
}): Promise<AgentLLMResult> {
  // 1. Try Vercel AI Gateway first whenever AI_GATEWAY_API_KEY is configured
  if (process.env.AI_GATEWAY_API_KEY) {
    const gwResult = await callVercelAIGateway(options)
    if (gwResult) return gwResult
  }

  // 2. Built-in server-side Gemini free-tier model (gemini-3.5-flash-lite)
  return callGeminiServer(options)
}

export function getActiveLLMProviderSummary(): {
  primary: string
  vercelGatewayConfigured: boolean
  geminiConfigured: boolean
} {
  const vercelGatewayConfigured = Boolean(process.env.AI_GATEWAY_API_KEY)
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY)
  const primary = vercelGatewayConfigured
    ? `Vercel AI Gateway (${process.env.AI_GATEWAY_MODEL || "openai/gpt-4o-mini"})`
    : geminiConfigured
      ? "Gemini (gemini-3.5-flash-lite)"
      : "Template Engine (No API Key)"

  return { primary, vercelGatewayConfigured, geminiConfigured }
}
