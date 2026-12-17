/**
 * Skills: the checklists the agent runs, loaded from skills/<name>/SKILL.md.
 *
 * A skill is not a separate agent. It is a written checklist the one agent
 * follows for part of a job. To change one, edit its SKILL.md; no code change
 * is needed unless you add a new mode.
 */
import fs from "node:fs"
import path from "node:path"
import { load as loadYaml } from "js-yaml"
import { AGENT_DIR } from "./soul"

export type AgentMode = "draft" | "review" | "explain" | "chat"

/** The three modes the agent picks between. Chat is a way of delivering a mode, not a mode of its own. */
export const WORK_MODES = ["draft", "review", "explain"] as const

/** The order each mode runs its skills in. Mirrors SOUL.md section 9. */
export const MODE_SKILLS: Record<AgentMode, string[]> = {
  draft: ["intake-classifier", "agreement-generator", "clause-explainer", "legal-safety-gate"],
  review: ["intake-classifier", "red-flag-auditor", "clause-explainer", "legal-safety-gate"],
  explain: ["clause-explainer", "legal-safety-gate"],
  chat: ["intake-classifier", "clause-explainer", "legal-safety-gate"],
}

export interface Skill {
  name: string
  description: string
  modes: string[]
  appliesTo: string[]
  body: string
}

const SKILLS_DIR = path.join(AGENT_DIR, "skills")
let registry: Map<string, Skill> | null = null

function parseSkill(file: string, fallbackName: string): Skill {
  const text = fs.readFileSync(file, "utf-8")
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  const meta = (match ? loadYaml(match[1]) : {}) as Record<string, unknown>
  return {
    name: typeof meta.name === "string" ? meta.name : fallbackName,
    description: typeof meta.description === "string" ? meta.description : "",
    modes: Array.isArray(meta.modes) ? meta.modes.map(String) : [],
    appliesTo: Array.isArray(meta.applies_to) ? meta.applies_to.map(String) : [],
    body: (match ? match[2] : text).trim(),
  }
}

export function loadSkills(): Map<string, Skill> {
  if (!registry) {
    registry = new Map()
    for (const entry of fs.readdirSync(SKILLS_DIR).sort()) {
      const file = path.join(SKILLS_DIR, entry, "SKILL.md")
      if (fs.existsSync(file)) {
        const skill = parseSkill(file, entry)
        registry.set(skill.name, skill)
      }
    }
  }
  return registry
}

/** The skills a mode runs, in order. Split templates add split-calculator just before the safety gate. */
export function skillsFor(mode: AgentMode, templateSlug?: string | null): Skill[] {
  const skills = loadSkills()
  const names = [...MODE_SKILLS[mode]]
  const splitter = skills.get("split-calculator")
  if (splitter && templateSlug && splitter.appliesTo.includes(templateSlug) && mode !== "explain") {
    names.splice(names.indexOf("legal-safety-gate"), 0, "split-calculator")
  }
  return names.map((n) => skills.get(n)).filter((s): s is Skill => Boolean(s))
}
