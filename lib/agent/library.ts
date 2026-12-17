import fs from "node:fs"
import path from "node:path"
import { load as loadYaml } from "js-yaml"

export interface AgentRiskFlag {
  severity: "red" | "yellow" | "green" | string
  text: string
}

export interface AgentTemplateRecord {
  id: string
  slug: string
  title: string
  category: string
  category_key: string
  status: string
  image: string
  rights_affected: string[]
  parties: string[]
  money_fields: string[]
  rights_grant_notes: string[]
  control_fields: string[]
  risk_flags: AgentRiskFlag[]
  intake_questions: string[]
  template_file: string
  questionnaire_file: string
}

interface RawYamlRecord {
  id: string
  title: string
  status?: string
  category: string
  rights_affected?: string[]
  parties?: string[]
  money_fields?: string[]
  rights_grant_notes?: string[] | string
  control_fields?: string[]
  risk_flags?: AgentRiskFlag[]
  intake_questions?: string[]
  template_file?: string
  questionnaire_file?: string
}

export const CATEGORY_LABELS: Record<string, string> = {
  management_and_booking: "Management & Booking",
  recording_and_production: "Recording & Production",
  songwriting_and_publishing: "Songwriting & Publishing",
  licensing: "Licensing",
  live_performance_and_venue: "Live Performance & Venue",
  brand_and_content: "Brand & Content",
  release_forms: "Release Forms",
  business_formation: "Business Formation",
  protective_and_general: "Protective & General",
}

export const CATEGORY_ART_MAP: Record<string, string> = {
  recording_and_production: "/images/contracts/recording_production.jpg",
  live_performance_and_venue: "/images/contracts/live_booking.jpg",
  management_and_booking: "/images/contracts/management_business.jpg",
  songwriting_and_publishing: "/images/contracts/songwriting_publishing.jpg",
  licensing: "/images/contracts/licensing_sync.jpg",
  brand_and_content: "/images/contracts/brand_media.jpg",
  release_forms: "/images/contracts/brand_media.jpg",
  business_formation: "/images/contracts/management_business.jpg",
  protective_and_general: "/images/contracts/management_business.jpg",
}

// Maps legacy 21-contract slugs to the canonical 30-contract library slugs
export const LEGACY_SLUG_ALIASES: Record<string, string> = {
  "influencer-agreement": "influencer-content-creator-agreement",
  "music-production-agreement": "production-agreement",
  "recording-agreement": "artist-label-recording-agreement",
  "management-agreement": "artist-management-agreement",
  "booking-agreement": "artist-booking-agreement",
  "sponsorship-agreement": "brand-sponsorship-agreement",
  "venue-contract": "venue-performance-agreement",
  "dj-agreement": "dj-booking-agreement",
  "beat-lease-agreement": "non-exclusive-beat-license-agreement",
  "exclusive-beat-agreement": "exclusive-beat-license-agreement",
  "sync-license": "sync-master-use-license-agreement",
  "distribution-agreement": "music-distribution-agreement",
  "merchandise-agreement": "merchandise-license-agreement",
  "talent-release": "talent-likeness-release-form",
  "nda-agreement": "nda-non-circumvention-agreement",
  "studio-agreement": "studio-time-agreement",
  "producer-agreement": "producer-composer-agreement",
  "collaboration-agreement": "songwriter-collaboration-agreement",
  "publishing-agreement": "joint-venture-publishing-agreement",
  "operating-agreement": "llc-operating-agreement",
  "contractor-agreement": "independent-contractor-agreement",
}

export const ADJACENT_TEMPLATES: Record<string, string | null> = {
  "independent label services agreement": "music-distribution-agreement",
  "music publishing administration agreement": "joint-venture-publishing-agreement",
  "co-publishing agreement": "joint-venture-publishing-agreement",
  "featured artist agreement": "talent-producer-agreement",
  "vocalist/session musician agreement": "independent-contractor-agreement",
  "music video production agreement": "production-agreement",
  "tour support agreement": "artist-booking-agreement",
  "public relations agreement": "independent-contractor-agreement",
  "marketing services agreement": "independent-contractor-agreement",
  "social-media management agreement": "independent-contractor-agreement",
  "artist name, likeness, and publicity release": "talent-likeness-release-form",
}

const AGENT_ROOT = path.resolve(process.cwd(), "lib", "agent", "library-data")
const YAML_DIR = path.resolve(AGENT_ROOT, "contracts")
const TEMPLATES_DIR = path.resolve(AGENT_ROOT, "templates")
const QUESTIONNAIRES_DIR = path.resolve(AGENT_ROOT, "questionnaires")

let cachedRecords: AgentTemplateRecord[] | null = null
let cachedBySlug: Map<string, AgentTemplateRecord> | null = null

function safeReadInside(baseDir: string, filename: string): string | null {
  if (!filename || filename.includes("..") || path.isAbsolute(filename)) return null
  const resolved = path.resolve(baseDir, filename)
  if (!resolved.startsWith(baseDir + path.sep)) return null
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null
  return fs.readFileSync(resolved, "utf-8")
}

function ensureLoaded(): void {
  if (cachedRecords && cachedBySlug) return
  const records: AgentTemplateRecord[] = []
  const bySlug = new Map<string, AgentTemplateRecord>()

  if (fs.existsSync(YAML_DIR)) {
    const files = fs
      .readdirSync(YAML_DIR)
      .filter((f) => f.endsWith(".yaml"))
      .sort()

    for (const file of files) {
      const rawContent = safeReadInside(YAML_DIR, file)
      if (!rawContent) continue
      const parsed = loadYaml(rawContent) as RawYamlRecord | null
      if (!parsed?.id) continue

      const notes = Array.isArray(parsed.rights_grant_notes)
        ? parsed.rights_grant_notes
        : parsed.rights_grant_notes
          ? [String(parsed.rights_grant_notes)]
          : []

      const rec: AgentTemplateRecord = {
        id: parsed.id,
        slug: parsed.id,
        title: parsed.title,
        category: CATEGORY_LABELS[parsed.category] || parsed.category,
        category_key: parsed.category,
        status: parsed.status || "sourced",
        image: CATEGORY_ART_MAP[parsed.category] || "/images/contracts/management_business.jpg",
        rights_affected: parsed.rights_affected || [],
        parties: parsed.parties || ["Party A", "Party B"],
        money_fields: parsed.money_fields || [],
        rights_grant_notes: notes,
        control_fields: parsed.control_fields || [],
        risk_flags: parsed.risk_flags || [],
        intake_questions: parsed.intake_questions || [],
        template_file: parsed.template_file || `${parsed.id}.md`,
        questionnaire_file: parsed.questionnaire_file || `${parsed.id}-questionnaire.md`,
      }

      records.push(rec)
      bySlug.set(rec.slug, rec)
    }
  }

  records.sort((a, b) => a.title.localeCompare(b.title))
  cachedRecords = records
  cachedBySlug = bySlug
}

export function resolveSlug(slug: string): string {
  const clean = slug.trim().toLowerCase()
  return LEGACY_SLUG_ALIASES[clean] || clean
}

export function getAllAgentTemplates(): AgentTemplateRecord[] {
  ensureLoaded()
  return cachedRecords || []
}

export function getAgentTemplate(slug: string): AgentTemplateRecord | null {
  ensureLoaded()
  const canonical = resolveSlug(slug)
  return cachedBySlug?.get(canonical) || null
}

export function loadAgentTemplateText(slug: string): string | null {
  const record = getAgentTemplate(slug)
  if (!record?.template_file) return null
  return safeReadInside(TEMPLATES_DIR, record.template_file)
}

export function loadAgentQuestionnaire(slug: string): string | null {
  const record = getAgentTemplate(slug)
  if (!record?.questionnaire_file) return null
  return safeReadInside(QUESTIONNAIRES_DIR, record.questionnaire_file)
}

export function getAdjacentTemplate(query: string): string | null {
  const lower = query.toLowerCase().trim()
  for (const [name, slug] of Object.entries(ADJACENT_TEMPLATES)) {
    if (lower.includes(name) || name.includes(lower)) {
      return slug
    }
  }
  return null
}

export function countAgentTemplates(): number {
  return getAllAgentTemplates().length
}
