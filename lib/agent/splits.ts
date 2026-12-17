/**
 * Deterministic split check: each pool (publishing, master) must total exactly 100.00%.
 * The model never decides whether splits add up; this code does, and its answer
 * is handed to the model and to the safety gate.
 *
 * Math is done in hundredths of a percent (integers) so 33.33 + 33.33 + 33.34
 * is exactly 100.00 and never 99.99999999.
 */

export const SPLIT_TEMPLATES = new Set([
  "split-sheet",
  "songwriter-split-sheet",
  "songwriter-collaboration-agreement",
  "producer-royalties-agreement",
])

export interface SplitCheck {
  ok: boolean
  source: "fields" | "message"
  totals: Record<string, string>
  math: string[]
  message: string
}

function toHundredths(value: unknown): number | null {
  const n = Number(String(value ?? "").trim().replace(/%$/, ""))
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

const fmt = (hundredths: number) => (hundredths / 100).toFixed(2)

/**
 * Structured input wins: fields.splits = [{ name, share, pool }].
 * Otherwise the percentages found in the artist's message count as one pool.
 * Returns null when there is nothing to check.
 */
export function checkSplits(fields: Record<string, unknown> = {}, percentagesInText: string[] = []): SplitCheck | null {
  const pools = new Map<string, number>()
  const math: string[] = []
  let source: SplitCheck["source"] = "fields"

  const rows = Array.isArray(fields.splits) ? (fields.splits as unknown[]) : null
  if (rows) {
    for (const row of rows) {
      if (!row || typeof row !== "object") continue
      const r = row as Record<string, unknown>
      const share = toHundredths(r.share ?? r.percent)
      if (share === null) continue
      const pool = String(r.pool || "publishing").toLowerCase()
      pools.set(pool, (pools.get(pool) ?? 0) + share)
      math.push(`${r.name ?? "Unnamed"}: ${fmt(share)}% (${pool})`)
    }
  } else if (percentagesInText.length) {
    source = "message"
    for (const pct of percentagesInText) {
      const share = toHundredths(pct)
      if (share === null) continue
      pools.set("publishing", (pools.get("publishing") ?? 0) + share)
      math.push(`${fmt(share)}%`)
    }
  }
  if (!pools.size) return null

  const totals: Record<string, string> = {}
  const bad: string[] = []
  for (const [pool, total] of pools) {
    totals[pool] = fmt(total)
    if (total !== 10000) bad.push(`${pool} totals ${fmt(total)}%`)
  }
  return {
    ok: bad.length === 0,
    source,
    totals,
    math,
    message: bad.length
      ? `Splits do not add up: ${bad.join(", ")}. Each pool must total exactly 100.00%.`
      : "Every pool totals exactly 100.00%.",
  }
}
