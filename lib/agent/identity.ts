/**
 * One identity for every AI call in the app.
 *
 * The agent lives in lib/agent: SOUL.md is who it is, skills/<name>/SKILL.md are
 * its checklists, and path.ts is the route every request walks.
 *
 * A few routes still call a model directly (field explanations, file analysis,
 * editing, and the drafting fallback). They build their system prompt with
 * agentPrompt() so they sound and think like the same agent. To change the
 * agent's rules, edit SOUL.md; nothing here needs to change.
 */
import { AGENT_NAME, AGENT_SOUL, ARTIST_PROTECTIVE_DEFAULTS } from "./soul"

export { AGENT_NAME }

export const AGENT_IDENTITY = `${AGENT_SOUL}\n\n${ARTIST_PROTECTIVE_DEFAULTS}`

/** Build a system prompt: the agent's soul first, then the specific task. */
export function agentPrompt(task: string): string {
  return `${AGENT_IDENTITY}\n\n## This task\n${task.trim()}`
}
