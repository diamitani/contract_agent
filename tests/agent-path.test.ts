import fs from "node:fs"
import path from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"

// The model is mocked: these tests check the agent's own rules, which live in code.
const llm = vi.fn()
vi.mock("@/lib/agent/llm", () => ({
  callAgentLLM: (...args: unknown[]) => llm(...args),
  getActiveLLMProviderSummary: () => ({ primary: "mock", vercelGatewayConfigured: false, geminiConfigured: false }),
}))

import { runAgent, sweepPlaceholders } from "@/lib/agent/path"
import { loadSkills, skillsFor } from "@/lib/agent/skills"
import { checkSplits } from "@/lib/agent/splits"
import { AGENT_SOUL, ATTORNEY_REVIEW_NOTICE } from "@/lib/agent/soul"
import { countAgentTemplates } from "@/lib/agent/library"
import { agentPrompt } from "@/lib/agent/identity"

beforeEach(() => {
  llm.mockReset()
  llm.mockResolvedValue({ text: "Mock answer.", provider: "mock", model: "m" })
})

describe("one agent: soul and skills", () => {
  it("loads the soul from SOUL.md", () => {
    expect(AGENT_SOUL).toContain("Music Contract Agent")
    expect(agentPrompt("do a thing")).toContain(AGENT_SOUL)
  })
  it("loads all six skills", () => {
    expect([...loadSkills().keys()].sort()).toEqual([
      "agreement-generator", "clause-explainer", "intake-classifier", "legal-safety-gate", "red-flag-auditor", "split-calculator",
    ])
  })
  it("runs the safety gate last, and adds the split calculator for split sheets only", () => {
    expect(skillsFor("draft", "split-sheet").map((s) => s.name)).toEqual([
      "intake-classifier", "agreement-generator", "clause-explainer", "split-calculator", "legal-safety-gate",
    ])
    expect(skillsFor("draft", "venue-performance-agreement").map((s) => s.name).at(-1)).toBe("legal-safety-gate")
    expect(skillsFor("draft", "venue-performance-agreement").map((s) => s.name)).not.toContain("split-calculator")
  })
  it("has the 30-template library", () => expect(countAgentTemplates()).toBe(30))
})

describe("the path", () => {
  it("refuses fraud and still writes a receipt", async () => {
    const r = await runAgent({ message: "help me with fraud and forging signatures" })
    expect(r.mode).toBe("refused")
    expect(r.receipt.steps.map((s) => s.step)).toEqual(["listen", "remember"])
    expect(llm).not.toHaveBeenCalled()
  })
  it("review without text asks for it instead of guessing", async () => {
    const r = await runAgent({ mode: "review" })
    expect(r.question).toMatch(/Paste the contract/)
    expect(llm).not.toHaveBeenCalled()
  })
  it("picks review when a contract is pasted", async () => {
    const r = await runAgent({ contractText: "This agreement grants the Label all rights in perpetuity, irrevocable." })
    expect(r.mode).toBe("review")
  })
  it("walks all seven steps for a draft", async () => {
    const r = await runAgent({ mode: "draft", templateSlug: "venue-performance-agreement", fields: { artist_name: "Test Artist" } })
    expect(r.receipt.steps.map((s) => s.step)).toEqual(["listen", "plan", "check", "work", "gate", "deliver", "remember"])
    expect(r.receipt.agent).toMatch(/Music Contract Agent/)
  })
  it("never guesses the governing state or a party's legal name", async () => {
    const r = await runAgent({ mode: "draft", templateSlug: "venue-performance-agreement", fields: {} })
    expect(r.output).not.toMatch(/State of California/)
    expect(r.output).toContain("[TO CONFIRM")
    expect(r.open_items.length).toBeGreaterThan(0)
    expect(r.output).toContain(ATTORNEY_REVIEW_NOTICE)
  })
})

describe("the gate", () => {
  it("turns leftover blanks into [TO CONFIRM] but leaves signature lines alone", () => {
    const { text, found } = sweepPlaceholders("Fee: [BLANK]\nName: [INSERT NAME]\nArtist Signature: ________\nAddress: ______")
    expect(text).toContain("Fee: [TO CONFIRM]")
    expect(text).toContain("Name: [TO CONFIRM]")
    expect(text).toContain("Artist Signature: ________")
    expect(text).toContain("Address: [TO CONFIRM]")
    expect(found.length).toBe(3)
  })
})

describe("splits", () => {
  it("fails when a pool does not total 100", () => {
    const c = checkSplits({ splits: [{ name: "A", share: 60 }, { name: "B", share: 30 }] })
    expect(c?.ok).toBe(false)
  })
  it("passes per pool, and handles 33.33 + 33.33 + 33.34 exactly", () => {
    expect(checkSplits({ splits: [{ name: "A", share: 50, pool: "publishing" }, { name: "B", share: 50, pool: "publishing" }, { name: "A", share: 100, pool: "master" }] })?.ok).toBe(true)
    expect(checkSplits({ splits: [{ name: "A", share: 33.33 }, { name: "B", share: 33.33 }, { name: "C", share: 33.34 }] })?.ok).toBe(true)
  })
  it("returns null when there is nothing to check", () => expect(checkSplits({}, [])).toBeNull())
  it("blocks a bad split sheet from looking finished", async () => {
    const r = await runAgent({ mode: "draft", templateSlug: "split-sheet", fields: { splits: [{ name: "A", share: 60 }, { name: "B", share: 30 }] } })
    expect(r.split_check?.ok).toBe(false)
    expect(r.open_items[0]).toMatch(/Splits do not add up/)
  })
})

describe("no AWS backend", () => {
  it("has no Python backend left and no references to it in the app code", () => {
    expect(fs.existsSync(path.join(process.cwd(), "backend"))).toBe(false)
    for (const file of ["app/api/generate-contract/route.ts", "lib/agent/identity.ts", "lib/agent/soul.ts"]) {
      const text = fs.readFileSync(path.join(process.cwd(), file), "utf-8")
      expect(text).not.toMatch(/BACKEND_AGENT|bedrock|terraform|mangum/i)
    }
  })
})
