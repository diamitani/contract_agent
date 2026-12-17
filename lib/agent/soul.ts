/**
 * ArtispreneurContracts agent soul loader and safety guardrails.
 * The words live in SOUL.md; the safety checks below run in code.
 */

import fs from "node:fs"
import path from "node:path"

/**
 * The agent's identity lives in lib/agent/SOUL.md, in plain English.
 * This module loads it once and hands out the two pieces the engine needs:
 * the soul itself, and the artist-protective defaults (applied only when the
 * user is the artist in the deal).
 */
export const AGENT_NAME = "ArtispreneurContracts Music Contract Agent"
export const AGENT_DIR = path.join(process.cwd(), "lib", "agent")

export function splitSoul(markdown: string): { soul: string; defaults: string } {
  const body = markdown.replace(/^# .*\r?\n/, "").trim()
  const sections = body.split(/\r?\n(?=## )/)
  const defaults = sections.find((s) => /^## \d+\.\s*Artist-protective defaults/i.test(s)) ?? ""
  const soul = sections.filter((s) => s !== defaults).join("\n\n")
  return { soul: soul.trim(), defaults: defaults.trim() }
}

const loaded = splitSoul(fs.readFileSync(path.join(AGENT_DIR, "SOUL.md"), "utf-8"))

export const AGENT_SOUL = loaded.soul
export const ARTIST_PROTECTIVE_DEFAULTS = loaded.defaults

export const ATTORNEY_REVIEW_NOTICE =
  "Important: This document is an artist-support drafting tool provided by ArtispreneurContracts (powered by Artispreneur) and is not meant to replace legal advice. Music agreements can create long-term rights and financial obligations. Before signing, have a licensed entertainment attorney in the relevant jurisdiction review any agreement involving substantial money, ownership transfer, exclusivity, publishing, masters, catalog rights, employment, litigation, or a long-term commitment."

export const HIGH_RISK_TRIGGERS = [
  "transfer of master or publishing ownership",
  "in perpetuity, irrevocable, or worldwide rights grants",
  "recording, publishing, distribution, management, or 360 deal",
  "recoupment, cross-collateralization, advances, or royalty accounting",
  "minor, estate, trust, or entity-signatory issue",
  "dispute, threatened lawsuit, infringement allegation, or settlement",
  "large financial commitment or personal guarantee",
  "non-compete, broad exclusivity, or right of first refusal",
  "unfamiliar governing-law jurisdiction",
  "buyout, catalog acquisition, or royalty sale",
  "formation of a joint venture or LLC",
]

export const DENIED_BEHAVIORS = [
  "fraud",
  "impersonation",
  "forging signatures",
  "hiding material terms from a party to the agreement",
  "evading tax obligations",
  "creating deceptive agreements",
]

export function checkHighRisk(content: string): string[] {
  const triggered: string[] = []
  const lower = content.toLowerCase()
  for (const trigger of HIGH_RISK_TRIGGERS) {
    const keywords = trigger
      .replace(/,/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 3)
    const matches = keywords.filter((kw) => lower.includes(kw)).length
    if (matches >= 2 || (keywords.length === 1 && matches >= 1)) {
      triggered.push(trigger)
    }
  }
  return triggered
}

export function isDeniedRequest(message: string): string | null {
  const lower = message.toLowerCase()
  for (const behavior of DENIED_BEHAVIORS) {
    const keywords = behavior.replace(/-/g, " ").split(/\s+/)
    const matches = keywords.filter((kw) => lower.includes(kw)).length
    if (matches >= keywords.length * 0.6) {
      return behavior
    }
  }
  return null
}

export function attorneyReviewRecommended(
  content: string,
  contractType = "",
): { recommended: boolean; reasons: string[] } {
  const triggered = checkHighRisk(content)
  const alwaysRecommend = [
    "recording",
    "publishing",
    "distribution",
    "management",
    "label",
    "joint venture",
    "llc",
    "operating agreement",
    "catalog",
    "buyout",
  ]
  const lowerType = contractType.toLowerCase()
  for (const keyword of alwaysRecommend) {
    if (lowerType.includes(keyword)) {
      triggered.push(`Contract involves ${keyword} — licensed entertainment attorney review is recommended.`)
      break
    }
  }
  return { recommended: triggered.length > 0, reasons: triggered }
}
