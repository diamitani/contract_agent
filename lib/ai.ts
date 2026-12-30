import { aiHeld, AI_HELD_MESSAGE } from "./ai-hold"
import { generateText } from "ai"
import { createGoogleGenerativeAI } from "@ai-sdk/google"
import { createOpenAI } from "@ai-sdk/openai"

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || ""

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || ""
const OPENROUTER_BASE_URL = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "qwen2.5-coder:14b"

function getOpenRouterClient() {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY environment variable is required")
  }
  return createOpenAI({
    apiKey: OPENROUTER_API_KEY,
    baseURL: OPENROUTER_BASE_URL,
  })
}

function getGeminiClient() {
  if (aiHeld()) throw new Error(AI_HELD_MESSAGE)
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || GEMINI_API_KEY

  if (!key) {
    throw new Error("GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY environment variable is required")
  }

  return createGoogleGenerativeAI({ apiKey: key })
}

function getAzureOpenAIClient() {
  const apiKey = process.env.AZURE_OPENAI_API_KEY
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION || "2024-05-01-preview"

  if (!apiKey || !endpoint || !deployment) {
    throw new Error("Azure OpenAI credentials not configured")
  }

  return createOpenAI({
    apiKey,
    baseURL: `${endpoint}/openai/deployments/${deployment}?api-version=${apiVersion}`,
  })
}

function getDeepSeekClient() {
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY environment variable is required")
  }
  console.log("[AI] Creating DeepSeek client with baseURL:", "https://api.deepseek.com/v1")
  return createOpenAI({
    apiKey,
    baseURL: "https://api.deepseek.com/v1",
  })
}

async function callDeepSeekChat(options: {
  messages: Array<{ role: "user" | "assistant"; content: string }>
  systemPrompt?: string
  maxTokens?: number
  temperature?: number
}): Promise<string> {
  const { messages, systemPrompt, maxTokens = 2000, temperature = 0.7 } = options
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY environment variable is required")
  }

  const response = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: systemPrompt ? [
        { role: "system", content: systemPrompt },
        ...messages
      ] : messages,
      max_tokens: maxTokens,
      temperature,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`DeepSeek API error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  return data.choices[0]?.message?.content || ""
}

export async function callDeepSeekDirect(options: {
  prompt: string
  systemPrompt?: string
  maxTokens?: number
  temperature?: number
}): Promise<string> {
  const { prompt, systemPrompt, maxTokens = 8000, temperature = 0.3 } = options
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY environment variable is required")
  }

  const messages: Array<{ role: "user" | "assistant" | "system"; content: string }> = []
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt })
  }
  messages.push({ role: "user", content: prompt })

  const response = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages,
      max_tokens: maxTokens,
      temperature,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`DeepSeek API error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  return data.choices[0]?.message?.content || ""
}

export type AIModel = "gemini" | "openai" | "azure-openai" | "deepseek" | "openrouter"

interface GenerateOptions {
  systemPrompt: string
  userPrompt: string
  maxOutputTokens?: number
  temperature?: number
}

export async function generateWithFallback(options: GenerateOptions): Promise<{
  text: string
  model: AIModel
}> {
  const { systemPrompt, userPrompt, maxOutputTokens = 4000, temperature = 0.3 } = options

  // Try Azure OpenAI first if configured
  if (process.env.AZURE_OPENAI_API_KEY) {
    try {
      console.log("[AI] Trying Azure OpenAI")
      const azure = getAzureOpenAIClient()
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o"
      const result = await generateText({
        model: azure(deployment),
        system: systemPrompt,
        prompt: userPrompt,
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })

      const responseText = result.text || ""

      if (responseText.trim()) {
        console.log(`[AI] Success with Azure OpenAI, length: ${responseText.length}`)
        return { text: responseText, model: "azure-openai" }
      }
    } catch (error) {
      console.error("[AI] Azure OpenAI error:", error)
      // Continue to fallback
    }
  }

  // Try DeepSeek if configured
  if (process.env.DEEPSEEK_API_KEY) {
    try {
      console.log("[AI] Trying DeepSeek (direct)")
      const responseText = await callDeepSeekDirect({
        systemPrompt,
        prompt: userPrompt,
        maxTokens: maxOutputTokens,
        temperature,
      })
      if (responseText.trim()) {
        console.log(`[AI] Success with DeepSeek, length: ${responseText.length}`)
        return { text: responseText, model: "deepseek" }
      }
    } catch (error) {
      console.error("[AI] DeepSeek error:", error)
      // Continue to fallback
    }
  }

  // Try OpenRouter if configured
  if (OPENROUTER_API_KEY) {
    try {
      console.log("[AI] Trying OpenRouter")
      const openrouter = getOpenRouterClient()
      const result = await generateText({
        model: openrouter(OPENROUTER_MODEL),
        system: systemPrompt,
        prompt: userPrompt,
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })

      const responseText = result.text || ""
      if (responseText.trim()) {
        console.log(`[AI] Success with OpenRouter, length: ${responseText.length}`)
        return { text: responseText, model: "openrouter" }
      }
    } catch (error) {
      console.error("[AI] OpenRouter error:", error)
    }
  }

  // Fallback to Gemini
  const gemini = getGeminiClient()
  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.5-flash-lite"]

  let lastError: Error | null = null

  for (const modelName of models) {
    try {
      console.log(`[AI] Trying Gemini model: ${modelName}`)
      const result = await generateText({
        model: gemini(modelName),
        system: systemPrompt,
        prompt: userPrompt,
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })

      const responseText = result.text || ""

      if (responseText.trim()) {
        console.log(`[AI] Success with ${modelName}, length: ${responseText.length}`)
        return { text: responseText, model: "gemini" }
      } else {
        console.log(`[AI] ${modelName} returned empty response`)
        lastError = new Error("Empty response from model")
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      console.error(`[AI] ${modelName} error:`, errorMessage)
      lastError = error instanceof Error ? error : new Error(errorMessage)

      // Don't retry on auth errors
      if (errorMessage.includes("401") || errorMessage.includes("API key") || errorMessage.includes("Unauthorized")) {
        throw new Error("Gemini API authentication failed. Check your GEMINI_API_KEY.")
      }
    }
  }

  throw lastError || new Error("All AI models failed")
}

export async function generateChat(options: {
  systemPrompt: string
  messages: Array<{ role: "user" | "assistant"; content: string }>
  maxOutputTokens?: number
  temperature?: number
}): Promise<string> {
  const { systemPrompt, messages, maxOutputTokens = 2000, temperature = 0.7 } = options

  // Dev mock when no API keys configured
  if (process.env.NODE_ENV !== "production" && !process.env.AZURE_OPENAI_API_KEY && !process.env.GEMINI_API_KEY && !process.env.DEEPSEEK_API_KEY) {
    console.log("[AI] Using development mock response")
    const lastUserMessage = messages.filter(m => m.role === "user").pop()?.content || "Hello"
    return `I'm your contract assistant. You asked: "${lastUserMessage}". In a real environment, this would be handled by AI. To enable AI features, set AZURE_OPENAI_API_KEY, GEMINI_API_KEY, or DEEPSEEK_API_KEY in your .env.local file.`
  }

  const conversationPrompt = messages
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n\n")

  // Try Azure OpenAI first if configured
  if (process.env.AZURE_OPENAI_API_KEY) {
    try {
      console.log("[AI] Trying Azure OpenAI for chat")
      const azure = getAzureOpenAIClient()
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o"
      const result = await generateText({
        model: azure(deployment),
        system: systemPrompt,
        prompt: conversationPrompt + "\n\nAssistant:",
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })

      return result.text || "I apologize, but I couldn't generate a response. Please try again."
    } catch (error) {
      console.error("[AI] Azure OpenAI chat error:", error)
      // Continue to fallback
    }
  }

  // Try DeepSeek if configured
  if (process.env.DEEPSEEK_API_KEY) {
    try {
      console.log("[AI] Trying DeepSeek for chat (direct API)")
      const result = await callDeepSeekChat({
        messages,
        systemPrompt,
        maxTokens: maxOutputTokens,
        temperature,
      })
      return result || "I apologize, but I couldn't generate a response. Please try again."
    } catch (error) {
      console.error("[AI] DeepSeek chat error:", error)
      // Continue to fallback
    }
  }

  // Try OpenRouter if configured
  if (OPENROUTER_API_KEY) {
    try {
      console.log("[AI] Trying OpenRouter for chat")
      const openrouter = getOpenRouterClient()
      const result = await generateText({
        model: openrouter(OPENROUTER_MODEL),
        system: systemPrompt,
        prompt: conversationPrompt + "\n\nAssistant:",
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })
      return result.text || "I apologize, but I couldn't generate a response. Please try again."
    } catch (error) {
      console.error("[AI] OpenRouter chat error:", error)
    }
  }

  // Fallback to Gemini
  const gemini = getGeminiClient()

  try {
    const result = await generateText({
      model: gemini("gemini-3.5-flash-lite"),
      system: systemPrompt,
      prompt: conversationPrompt + "\n\nAssistant:",
      // @ts-ignore
      maxTokens: maxOutputTokens,
      temperature,
    })

    return result.text || "I apologize, but I couldn't generate a response. Please try again."
  } catch (error) {
    console.error("[AI] Gemini chat error:", error)
    // Try fallback model
    try {
      const result = await generateText({
        model: gemini("gemini-3.5-flash-lite"),
        system: systemPrompt,
        prompt: conversationPrompt + "\n\nAssistant:",
        // @ts-ignore
        maxTokens: maxOutputTokens,
        temperature,
      })

      return result.text || "I apologize, but I couldn't generate a response. Please try again."
    } catch (fallbackError) {
      throw new Error(error instanceof Error ? error.message : "Failed to generate chat response")
    }
  }
}

export async function callOpenRouterDirect(options: {
  prompt: string
  systemPrompt?: string
  maxTokens?: number
  temperature?: number
}): Promise<string> {
  const { prompt, systemPrompt, maxTokens = 8000, temperature = 0.3 } = options
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY environment variable is required")
  }

  const messages: Array<{ role: string; content: string }> = []
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt })
  }
  messages.push({ role: "user", content: prompt })

  const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://artispreneur.com",
      "X-Title": "Artispreneur Contract Generator",
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      messages,
      max_tokens: maxTokens,
      temperature,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`OpenRouter API error ${response.status}: ${errorText}`)
  }

  const data = await response.json()
  return data.choices[0]?.message?.content || ""
}

export async function callOpenAI(endpoint: string, options: RequestInit): Promise<Response> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY environment variable is required for contract generation")
  }

  const response = await fetch(`https://api.openai.com/v1${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  })
  return response
}

export async function callGeminiDirect(options: {
  prompt: string
  systemPrompt?: string
  maxTokens?: number
}): Promise<string> {
  const { prompt, systemPrompt, maxTokens = 2000 } = options

  const gemini = getGeminiClient()

  try {
    const result = await generateText({
      model: gemini("gemini-3.5-flash-lite"),
      system: systemPrompt,
      prompt,
      // @ts-ignore
      maxTokens: maxTokens,
    })

    return result.text
  } catch (error) {
    // Try fallback
    console.error("[AI] Gemini direct error, trying fallback:", error)
    const result = await generateText({
      model: gemini("gemini-3.5-flash-lite"),
      system: systemPrompt,
      prompt,
      // @ts-ignore
      maxTokens: maxTokens,
    })

    return result.text
  }
}
