/**
 * The path: the one route every request walks, whatever the screen or mode.
 *
 *   1 listen   read the ask, refuse what must be refused
 *   2 plan     pick the mode (draft / review / explain) and the skills to run
 *   3 check    do we have enough facts? if not, ask ONE question
 *   4 work     the engine drafts / reviews / explains (Vercel AI Gateway)
 *   5 gate     deterministic safety pass in code: [TO CONFIRM], splits, notices
 *   6 deliver  shape the answer (document or chat)
 *   7 remember a run receipt so every answer can be traced
 *
 * Chat is a way of delivering an answer, not a different agent.
 */
import { randomUUID } from "node:crypto"
import {
  buildAllDeliverables,
  classifyRequest,
  extractDealTerms,
  runAgentChat,
  runAgentDraft,
  runAgentExplain,
  runAgentReview,
  type ContractBranding,
} from "./engine"
import type { AgentChatMessage } from "./llm"
import { getAgentTemplate } from "./library"
import { skillsFor, WORK_MODES, type AgentMode } from "./skills"
import { checkSplits, SPLIT_TEMPLATES, type SplitCheck } from "./splits"
import { AGENT_NAME, ATTORNEY_REVIEW_NOTICE, attorneyReviewRecommended, isDeniedRequest } from "./soul"

export type WorkMode = (typeof WORK_MODES)[number]
export type Delivery = "document" | "chat"

export interface AgentRequest {
  message?: string
  /** Leave empty and the agent decides. */
  mode?: WorkMode
  deliver?: Delivery
  templateSlug?: string
  fields?: Record<string, unknown>
  contractText?: string
  clauseText?: string
  history?: AgentChatMessage[]
  userIsArtist?: boolean
  chatInput?: string
  useAiCustomClauses?: boolean
  quickScanOnly?: boolean
  branding?: ContractBranding
}

export interface RunStep {
  step: "listen" | "plan" | "check" | "work" | "gate" | "deliver" | "remember"
  note: string
}

export interface AgentResult {
  ok: boolean
  mode: WorkMode | "refused"
  deliver: Delivery
  output: string
  question: string | null
  open_items: string[]
  next_action: string
  attorney_review_recommended: boolean
  attorney_reasons: string[]
  attorney_notice: string
  split_check: SplitCheck | null
  template_slug: string | null
  template_name: string | null
  extracted_fields: Record<string, unknown>
  deliverables: ReturnType<typeof buildAllDeliverables> | null
  model_used: string
  /** The raw engine result, with the gated text, so older endpoints keep their shapes. */
  legacy: Record<string, unknown>
  receipt: { run_id: string; agent: string; duration_ms: number; skills: string[]; steps: RunStep[] }
}

/** Leftover blanks a model or template can leave behind. */
const PLACEHOLDER = /\[(?:BLANK|TO BE COMPLETED|TBD|INSERT[^\]]*|PLACEHOLDER[^\]]*|[A-Z][A-Z0-9 _/-]{3,})\]/g
const UNDERSCORES = /_{4,}/g

/** Replace leftover blanks with [TO CONFIRM], skipping signature and date lines. Returns the text and what was found. */
export function sweepPlaceholders(text: string): { text: string; found: string[] } {
  const found: string[] = []
  const lines = text.split("\n").map((line) => {
    if (/signature:|date:|^\s*(by|name|title):/i.test(line) && UNDERSCORES.test(line)) {
      UNDERSCORES.lastIndex = 0
      return line
    }
    UNDERSCORES.lastIndex = 0
    let out = line.replace(PLACEHOLDER, (m) => {
      if (/^\[TO CONFIRM/i.test(m)) return m
      found.push(m)
      return "[TO CONFIRM]"
    })
    out = out.replace(UNDERSCORES, () => {
      found.push("blank line")
      return "[TO CONFIRM]"
    })
    return out
  })
  return { text: lines.join("\n"), found }
}

export function listToConfirm(text: string): string[] {
  const items = new Set<string>()
  for (const m of text.matchAll(/\[TO CONFIRM(?::\s*([^\]]+))?\]/g)) items.add(m[1]?.trim() || "a missing detail")
  return [...items]
}

function pickMode(req: AgentRequest, requestType: string): WorkMode {
  if (req.mode) return req.mode
  if ((req.contractText?.trim().length ?? 0) >= 20) return "review"
  if (req.clauseText?.trim()) return "explain"
  if (requestType === "review" || requestType === "negotiate") return "review"
  if (requestType === "explain") return "explain"
  return "draft"
}

function stringFields(fields: Record<string, unknown> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" || typeof v === "number") out[k] = String(v)
  return out
}

export async function runAgent(req: AgentRequest): Promise<AgentResult> {
  const started = Date.now()
  const steps: RunStep[] = []
  const step = (s: RunStep["step"], note: string) => steps.push({ step: s, note })
  const message = (req.message ?? "").trim()
  const deliver: Delivery = req.deliver ?? "document"
  const finish = (r: Omit<AgentResult, "receipt" | "deliver" | "attorney_notice">, skills: string[]): AgentResult => {
    step("remember", "run receipt written")
    return {
      ...r,
      deliver,
      attorney_notice: ATTORNEY_REVIEW_NOTICE,
      receipt: { run_id: randomUUID(), agent: AGENT_NAME, duration_ms: Date.now() - started, skills, steps },
    }
  }

  // 1 LISTEN -----------------------------------------------------------------
  const denied = isDeniedRequest(message)
  if (denied) {
    step("listen", `refused: ${denied}`)
    const reply = `I can't assist with requests involving ${denied}. I'm here to help draft clear, honest, artist-protective music agreements.`
    return finish(
      {
        ok: false, mode: "refused", output: reply, question: null, open_items: [],
        next_action: "Ask me about a real agreement and I'll help.",
        attorney_review_recommended: false, attorney_reasons: [], split_check: null,
        template_slug: null, template_name: null, extracted_fields: {}, deliverables: null,
        model_used: "deterministic:safety-guard",
        legacy: { reply, mode: "refused", model_used: "deterministic:safety-guard", contract_ready: false, extracted_fields: {} },
      },
      [],
    )
  }
  const classification = classifyRequest(message)
  const extracted = extractDealTerms(message)
  step("listen", `request looks like: ${classification.request_type}`)

  // 2 PLAN -------------------------------------------------------------------
  const mode = pickMode(req, classification.request_type)
  const slug = mode === "explain" ? null : req.templateSlug || classification.matched_template
  const template = slug ? getAgentTemplate(slug) : null
  const skillList = skillsFor(deliver === "chat" ? "chat" : mode, slug)
  step("plan", `mode=${mode}, template=${template?.slug ?? "none"}, skills=${skillList.map((s) => s.name).join(" > ")}`)

  // 3 CHECK ------------------------------------------------------------------
  let question: string | null = null
  if (deliver === "chat") question = null
  else if (mode === "review" && (req.contractText?.trim().length ?? 0) < 20) question = "Paste the contract text you want reviewed."
  else if (mode === "explain" && !req.clauseText?.trim() && !message) question = "Paste the clause you want explained."
  else if (mode === "draft" && !template) question = "Which agreement do you need? For example: split sheet, producer agreement, performance agreement."
  else if (mode === "draft" && !req.fields && (extracted.parties_detected?.length ?? 0) < 2 && !req.chatInput)
    question = "Who are the two sides, and which side are you?"
  const splitCheck =
    slug && SPLIT_TEMPLATES.has(slug) ? checkSplits(req.fields ?? {}, extracted.percentages_found ?? []) : null
  step("check", question ? `need one answer: ${question}` : splitCheck ? `splits: ${splitCheck.message}` : "enough to proceed")
  const findings = splitCheck ? `Split check (done in code, do not recompute): ${splitCheck.message} ${splitCheck.math.join("; ")}` : undefined

  if (question) {
    step("work", "skipped: asking instead of guessing")
    step("gate", "nothing to gate")
    step("deliver", "question returned")
    return finish(
      {
        ok: true, mode, output: question, question, open_items: [], next_action: question,
        attorney_review_recommended: false, attorney_reasons: [], split_check: splitCheck,
        template_slug: template?.slug ?? null, template_name: template?.title ?? null,
        extracted_fields: extracted, deliverables: null, model_used: "none",
        legacy: { reply: question, content: "", mode, model_used: "none", contract_ready: false, suggested_template: template?.slug ?? null, extracted_fields: extracted },
      },
      skillList.map((s) => s.name),
    )
  }

  // 4 WORK -------------------------------------------------------------------
  let legacy: Record<string, unknown> = {}
  let text = ""
  let model = ""
  try {
    if (deliver === "chat") {
      const r = await runAgentChat({ message, history: req.history, context: { template_slug: slug ?? undefined }, userIsArtist: req.userIsArtist, findings })
      legacy = r
      text = r.reply
      model = r.model_used
    } else if (mode === "draft" && template) {
      const r = await runAgentDraft({
        templateSlug: template.slug, fields: stringFields(req.fields), chatInput: req.chatInput || message || undefined,
        userIsArtist: req.userIsArtist, useAiCustomClauses: req.useAiCustomClauses, branding: req.branding, findings,
      })
      legacy = r
      text = r.content
      model = r.model_used
    } else if (mode === "review") {
      const r = await runAgentReview({ contractText: req.contractText ?? "", userIsArtist: req.userIsArtist, quickScanOnly: req.quickScanOnly, findings })
      legacy = r
      text = r.ai_analysis
      model = r.model_used
    } else {
      const r = await runAgentExplain({ clauseText: req.clauseText || message, userIsArtist: req.userIsArtist, findings })
      legacy = r
      text = r.explanation
      model = r.model_used
    }
    step("work", `${mode} via ${model}`)
  } catch (err) {
    // The AI model is down or unconfigured: fall back to what code can do alone.
    step("work", `model unavailable (${err instanceof Error ? err.message : "error"}); used deterministic fallback`)
    if (mode === "review" && !req.quickScanOnly) {
      const r = await runAgentReview({ contractText: req.contractText ?? "", userIsArtist: req.userIsArtist, quickScanOnly: true })
      legacy = r; text = r.ai_analysis; model = r.model_used
    } else if (mode === "draft" && template && deliver !== "chat") {
      const r = await runAgentDraft({ templateSlug: template.slug, fields: stringFields(req.fields), userIsArtist: req.userIsArtist, branding: req.branding })
      legacy = r; text = r.content; model = r.model_used
      const notes = (req.chatInput || message).trim()
      if (notes) text += `\n\n## Your notes, not yet drafted\n[TO CONFIRM: add these terms by hand: ${notes.replace(/[\[\]]/g, "").slice(0, 600)}]`
    } else {
      throw err
    }
  }

  // 5 GATE -------------------------------------------------------------------
  const isDoc = deliver === "document" && (mode === "draft" || mode === "review")
  const swept = isDoc && mode === "draft" ? sweepPlaceholders(text) : { text, found: [] as string[] }
  text = swept.text
  const open_items = listToConfirm(text)
  if (splitCheck && !splitCheck.ok) open_items.unshift(splitCheck.message)
  const attorney = attorneyReviewRecommended(text, template?.title ?? "")
  if (isDoc && !text.includes(ATTORNEY_REVIEW_NOTICE)) text += `\n\n---\n${ATTORNEY_REVIEW_NOTICE}`
  step("gate", `${swept.found.length} blanks marked, ${open_items.length} open items, attorney review ${attorney.recommended ? "recommended" : "not required"}`)

  // 6 DELIVER ----------------------------------------------------------------
  if (mode === "draft" && legacy.content !== undefined) legacy.content = text
  const deliverables =
    mode === "draft" && template && deliver !== "chat"
      ? buildAllDeliverables({ contractContent: text, templateName: template.title, fields: stringFields(req.fields), templateSlug: template.slug })
      : null
  if (deliverables) legacy.deliverables = deliverables
  const next_action = open_items.length
    ? `Resolve ${open_items.length} open item${open_items.length === 1 ? "" : "s"} before anyone signs.`
    : mode === "draft" ? "Read it end to end, then have an entertainment attorney review it before signing."
    : mode === "review" ? "Use the counterproposals above, then ask an entertainment attorney to check the final version."
    : "Ask about another clause, or paste the whole contract for a full review."
  step("deliver", `${deliver} delivery`)

  return finish(
    {
      ok: true, mode, output: text, question: null, open_items, next_action,
      attorney_review_recommended: attorney.recommended, attorney_reasons: attorney.reasons, split_check: splitCheck,
      template_slug: template?.slug ?? null, template_name: template?.title ?? null,
      extracted_fields: extracted, deliverables, model_used: model, legacy,
    },
    skillList.map((s) => s.name),
  )
}
