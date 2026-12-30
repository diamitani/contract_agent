import { aiHeld, AI_HELD_MESSAGE } from "@/lib/ai-hold"
import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { generateWithFallback } from "@/lib/ai"
import { agentPrompt } from "@/lib/agent/identity"
import { getCurrentUser } from "@/lib/auth/current-user"

export async function POST(request: NextRequest) {
  if (aiHeld()) return NextResponse.json({ error: AI_HELD_MESSAGE }, { status: 503 })
  try {
    const { contractText, instruction, history } = await request.json()

    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!contractText || !instruction) {
      return NextResponse.json({ error: "Missing contractText or instruction" }, { status: 400 })
    }

    // Build conversation context from prior edits
    const historyContext =
      history && history.length > 0
        ? `\nPREVIOUS EDIT INSTRUCTIONS AND RESULTS:\n` +
          history
            .map((h: { instruction: string; result: string }) => `User: ${h.instruction}\nResult: (applied)`)
            .join("\n") +
          "\n"
        : ""

    const prompt = `Apply this edit instruction to the contract below and return the COMPLETE updated contract text.

EDIT INSTRUCTION: ${instruction}
${historyContext}
CONTRACT TEXT:
${contractText}

Rules:
- Return the COMPLETE contract text with the edit applied — do not truncate or summarize
- Only change what the instruction asks for; preserve all other language exactly
- If the instruction asks to add a clause, insert it in the most logical location
- If the instruction is ambiguous, make the most reasonable interpretation and note it briefly at the top in a comment like: [EDIT NOTE: ...]
- Do not wrap the output in markdown code blocks
- Return ONLY the contract text (with optional EDIT NOTE at top)`

    const { text } = await generateWithFallback({
      systemPrompt: agentPrompt(
        "Edit a contract: return the complete, untruncated contract text with the edit applied. Never summarize or shorten it. Any new fact you were not given is written [TO CONFIRM].",
      ),
      userPrompt: prompt,
      maxOutputTokens: 8000,
      temperature: 0.2,
    })

    return NextResponse.json({ editedText: text.trim() })
  } catch (error) {
    console.error("[edit-contract] Error:", error)
    return NextResponse.json(
      { error: "Edit failed: " + (error instanceof Error ? error.message : "Unknown error") },
      { status: 500 },
    )
  }
}
