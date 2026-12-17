import { Document, Packer, Paragraph, HeadingLevel, AlignmentType, TextRun } from "docx"
import {
  AGENT_SOUL,
  ARTIST_PROTECTIVE_DEFAULTS,
  ATTORNEY_REVIEW_NOTICE,
  attorneyReviewRecommended,
  isDeniedRequest,
} from "./soul"
import {
  getAgentTemplate,
  getAllAgentTemplates,
  loadAgentQuestionnaire,
  loadAgentTemplateText,
  getAdjacentTemplate,
  type AgentTemplateRecord,
} from "./library"
import { callAgentLLM, type AgentChatMessage } from "./llm"
import { skillsFor } from "./skills"

const INTENT_PATTERNS: Array<{ keywords: string[]; type: string }> = [
  { keywords: ["draft", "create", "write", "generate", "make a contract", "new agreement", "need a contract", "need an"], type: "draft" },
  { keywords: ["review", "check", "look over", "examine", "audit", "redline", "red line", "flag"], type: "review" },
  { keywords: ["explain", "what does", "what is", "help me understand", "clarify", "meaning of", "plain english"], type: "explain" },
  { keywords: ["negotiate", "counter", "push back", "propose change", "amend", "modify"], type: "negotiate" },
  { keywords: ["text", "email", "voice note", "informal", "deal terms", "convert", "texted me", "messaged"], type: "informal" },
]

const TEMPLATE_KEYWORDS: Array<{ keywords: string[]; slug: string }> = [
  { keywords: ["influencer", "content creator", "social media promotion", "brand ambassador", "sponsored post"], slug: "influencer-content-creator-agreement" },
  { keywords: ["brand sponsorship", "sponsor an event", "event sponsor", "sponsorship"], slug: "brand-sponsorship-agreement" },
  { keywords: ["production agreement", "production company", "music production", "studio production"], slug: "production-agreement" },
  { keywords: ["management", "manager", "manage artist", "artist manager"], slug: "artist-management-agreement" },
  { keywords: ["record label", "recording contract", "label deal", "record deal", "recording agreement"], slug: "artist-label-recording-agreement" },
  { keywords: ["artist booking", "band performance", "gig", "show contract", "live show", "concert booking", "booking"], slug: "artist-booking-agreement" },
  { keywords: ["booking agent", "talent agent", "agency"], slug: "booking-agent-agreement" },
  { keywords: ["venue rental", "space rental", "rent venue", "rent a space"], slug: "venue-rental-contract" },
  { keywords: ["venue performance", "artist performance venue", "perform at venue"], slug: "venue-performance-agreement" },
  { keywords: ["dj", "disc jockey", "dj booking", "dj service"], slug: "dj-booking-agreement" },
  { keywords: ["songwriter split sheet", "pro registration", "pro-registration"], slug: "songwriter-split-sheet" },
  { keywords: ["split sheet", "splits", "publishing split", "royalty split"], slug: "split-sheet" },
  { keywords: ["songwriter", "collaboration", "co-write", "co-writer", "songwriting"], slug: "songwriter-collaboration-agreement" },
  { keywords: ["exclusive beat", "buy beat", "purchase beat", "exclusive rights beat"], slug: "exclusive-beat-license-agreement" },
  { keywords: ["beat", "beat license", "instrumental", "lease a beat", "non-exclusive beat"], slug: "non-exclusive-beat-license-agreement" },
  { keywords: ["sync", "master use", "tv placement", "film placement", "sync license"], slug: "sync-master-use-license-agreement" },
  { keywords: ["copyright license", "mechanical license", "publisher license"], slug: "copyright-license-agreement" },
  { keywords: ["distribution", "distribute music", "music distribution", "digital distribution"], slug: "music-distribution-agreement" },
  { keywords: ["merch", "merchandise", "merch license", "branded merch"], slug: "merchandise-license-agreement" },
  { keywords: ["likeness", "talent release", "release form", "name and likeness"], slug: "talent-likeness-release-form" },
  { keywords: ["videographer", "photographer", "photo shoot", "video shoot", "music video"], slug: "videographer-photographer-release" },
  { keywords: ["work for hire", "work-for-hire", "commissioned work", "hire to create"], slug: "work-for-hire-agreement" },
  { keywords: ["nda", "non disclosure", "non-disclosure", "confidentiality", "non circumvention"], slug: "nda-non-circumvention-agreement" },
  { keywords: ["studio time", "recording studio", "studio session", "studio rental"], slug: "studio-time-agreement" },
  { keywords: ["producer royalty", "producer points", "producer royalties"], slug: "producer-royalties-agreement" },
  { keywords: ["producer composer", "composer", "tv composer", "score"], slug: "producer-composer-agreement" },
  { keywords: ["joint venture", "publishing venture", "jv publishing", "publishing"], slug: "joint-venture-publishing-agreement" },
  { keywords: ["llc", "operating agreement", "music llc", "band llc"], slug: "llc-operating-agreement" },
  { keywords: ["independent contractor", "freelancer", "contractor agreement", "service agreement"], slug: "independent-contractor-agreement" },
  { keywords: ["talent producer", "producer talent", "master producer", "producer"], slug: "talent-producer-agreement" },
]

const RISK_PATTERNS: Array<{ pattern: string; severity: "RED" | "YELLOW" | "GREEN"; explanation: string }> = [
  { pattern: "in perpetuity", severity: "RED", explanation: "Perpetual grant — you never get the rights back. Ask for a defined term with reversion." },
  { pattern: "forever", severity: "RED", explanation: "Perpetual grant — request a specific term instead." },
  { pattern: "irrevocable", severity: "RED", explanation: "Irrevocable grant — once signed, you cannot undo this grant even if circumstances change." },
  { pattern: "assigns all right, title, and interest", severity: "RED", explanation: "Full IP assignment — you give away ownership permanently. Negotiate a license instead when possible." },
  { pattern: "work made for hire", severity: "YELLOW", explanation: "Work-for-hire transfers all ownership to the hiring party. Ensure compensation reflects full buyout value." },
  { pattern: "work-for-hire", severity: "YELLOW", explanation: "Work-for-hire transfers IP ownership. Confirm the fee justifies giving up royalties and masters." },
  { pattern: "cross-collateraliz", severity: "YELLOW", explanation: "Cross-collateralization lets losses on one project eat royalties from another. Push to remove." },
  { pattern: "net profit", severity: "YELLOW", explanation: "'Net profits' is easily eroded by overhead deductions. Ask for 'net receipts' or gross-minus-defined-costs." },
  { pattern: "non-compete", severity: "YELLOW", explanation: "Non-compete restricts your future work. Narrow it strictly in scope, territory, and duration." },
  { pattern: "exclusive", severity: "YELLOW", explanation: "Exclusivity locks you in. Limit it to a specific project, deliverable, and defined timeframe." },
  { pattern: "indemnif", severity: "YELLOW", explanation: "Indemnification shifts legal defense costs onto you. Make it mutual and limited to third-party claims from your breach." },
  { pattern: "arbitration", severity: "GREEN", explanation: "Arbitration clause — standard in music agreements. Verify location and fee-splitting." },
  { pattern: "governing law", severity: "GREEN", explanation: "Governing law — standard. Prefer your home state jurisdiction." },
  { pattern: "severability", severity: "GREEN", explanation: "Severability — standard safeguard preserving the rest of the agreement if one clause fails." },
  { pattern: "entire agreement", severity: "GREEN", explanation: "Entire agreement clause — standard integration clause preventing conflicting verbal claims." },
  { pattern: "force majeure", severity: "GREEN", explanation: "Force majeure — standard protection excusing performance during uncontrollable emergencies." },
]

// Deterministic clause glossary to answer standard music-law concept lookups with 0 LLM tokens
const DETERMINISTIC_CLAUSE_GLOSSARY: Array<{
  terms: string[]
  title: string
  risk: "RED" | "YELLOW" | "GREEN"
  whatItSays: string
  whatItMeans: string
  whatToAskInstead: string
}> = [
  {
    terms: ["in perpetuity", "perpetuity", "perpetual"],
    title: "In Perpetuity",
    risk: "RED",
    whatItSays: "The rights you are giving away last forever with no end date.",
    whatItMeans: "Even 20 years from now, you do not automatically get your music or rights back.",
    whatToAskInstead: "Ask for a fixed term (such as 3 to 7 years) with automatic reversion if the other side stops actively exploiting the work.",
  },
  {
    terms: ["work made for hire", "work for hire", "work-for-hire"],
    title: "Work Made for Hire",
    risk: "YELLOW",
    whatItSays: "Legally treats the hiring party as the original author and owner of everything you create.",
    whatItMeans: "You give up copyright ownership and ongoing royalties unless the contract separately grants you points or splits.",
    whatToAskInstead: "Either charge a full buyout fee that reflects giving up ownership, or switch to a limited license and keep your publishing/master share.",
  },
  {
    terms: ["cross-collateralization", "cross collateralization", "cross-collateralized"],
    title: "Cross-Collateralization",
    risk: "YELLOW",
    whatItSays: "Allows a label or partner to recover expenses from one song/album out of royalties earned on another project.",
    whatItMeans: "A hit song you release can end up paying off an older project's debt before you ever see royalty checks.",
    whatToAskInstead: "Ask for each project or agreement to be accounted for separately with no cross-collateralization across deals.",
  },
  {
    terms: ["sunset clause", "post-term commission", "sunset provision"],
    title: "Sunset Clause",
    risk: "YELLOW",
    whatItSays: "Lets a manager or agent keep taking commission on deals they helped set up even after your contract ends.",
    whatItMeans: "You could still owe 15-20% to a former manager for years if the commission does not step down.",
    whatToAskInstead: "Ask for a step-down schedule (for example: full rate year 1, half rate year 2, quarter rate year 3, then 0%) limited strictly to contracts executed during the term.",
  },
  {
    terms: ["net profits", "net receipts", "gross receipts"],
    title: "Net Profits vs. Net Receipts",
    risk: "YELLOW",
    whatItSays: "Defines the pool of money your percentage is calculated from after expenses are deducted.",
    whatItMeans: "'Net profits' can be shrunk to nearly zero through vague overhead charges, leaving you with little payout.",
    whatToAskInstead: "Insist on 'gross receipts' or 'net receipts' with a short, itemized list of pre-approved, capped out-of-pocket deductions.",
  },
  {
    terms: ["recoupment", "recoupable"],
    title: "Recoupment",
    risk: "YELLOW",
    whatItSays: "Advances and specified costs are paid back out of your future royalty share before you receive additional payouts.",
    whatItMeans: "An advance is not free money — it is a prepayment against your royalties, though normally you do not owe it back out of pocket if sales fall short.",
    whatToAskInstead: "Require written approval before recoupable expenses exceed a set cap, and confirm advances are non-returnable.",
  },
  {
    terms: ["360 deal", "ancillary rights", "passive income"],
    title: "360 Deal / Ancillary Rights",
    risk: "RED",
    whatItSays: "Gives a label or partner a percentage of your non-recording income like touring, merch, and sponsorships.",
    whatItMeans: "Even money you earn outside recorded music gets shared with them.",
    whatToAskInstead: "Carve out touring, merch, and brand deals — or only share net income from opportunities the partner directly funds and secures.",
  },
  {
    terms: ["key man", "key-man", "key person"],
    title: "Key-Man Clause",
    risk: "GREEN",
    whatItSays: "Lets you exit the contract if the specific manager or executive you signed with leaves the company.",
    whatItMeans: "Protects you from being stuck at a firm after your trusted champion departs.",
    whatToAskInstead: "Keep this clause strong — make sure you have a 30-day window to terminate if your named contact leaves.",
  },
  {
    terms: ["indemnification", "indemnify", "hold harmless"],
    title: "Indemnification",
    risk: "YELLOW",
    whatItSays: "One party agrees to pay the other party's legal defense and damages if a lawsuit arises from a breach.",
    whatItMeans: "A one-sided clause can make you pay someone else's legal bills even for unproven claims.",
    whatToAskInstead: "Make indemnification mutual, tie it only to final judgments or approved settlements, and cap liability where possible.",
  },
  {
    terms: ["force majeure"],
    title: "Force Majeure",
    risk: "GREEN",
    whatItSays: "Excuses performance if extreme events outside either party's control (storms, illness, government shutdowns) prevent a show or delivery.",
    whatItMeans: "Protects you from breach lawsuits when emergencies happen.",
    whatToAskInstead: "Confirm whether deposits stay non-refundable or roll over to a rescheduled date.",
  },
]

export function classifyRequest(message: string) {
  const lower = message.toLowerCase()

  let requestType = "draft"
  let maxIntent = 0
  for (const item of INTENT_PATTERNS) {
    const score = item.keywords.filter((kw) => lower.includes(kw)).length
    if (score > maxIntent) {
      maxIntent = score
      requestType = item.type
    }
  }

  let bestSlug: string | null = null
  let bestScore = 0
  for (const item of TEMPLATE_KEYWORDS) {
    const score = item.keywords.reduce((acc, kw) => acc + (lower.includes(kw) ? (kw.includes(" ") ? 2 : 1) : 0), 0)
    if (score > bestScore) {
      bestScore = score
      bestSlug = item.slug
    }
  }

  if (bestSlug && bestScore >= 2) {
    const tmpl = getAgentTemplate(bestSlug)
    return {
      request_type: requestType,
      matched_template: bestSlug,
      template_name: tmpl?.title || bestSlug,
      confidence: "keyword_match",
      adjacent_note: null as string | null,
    }
  }

  if (bestSlug && bestScore === 1) {
    const tmpl = getAgentTemplate(bestSlug)
    const adjacent = getAdjacentTemplate(lower)
    return {
      request_type: requestType,
      matched_template: bestSlug,
      template_name: tmpl?.title || bestSlug,
      confidence: "adjacent",
      adjacent_note: adjacent ? `Also consider: ${adjacent}` : null,
    }
  }

  const adjacent = getAdjacentTemplate(lower)
  if (adjacent) {
    const tmpl = getAgentTemplate(adjacent)
    return {
      request_type: requestType,
      matched_template: adjacent,
      template_name: tmpl?.title || adjacent,
      confidence: "adjacent",
      adjacent_note: `No exact template match, so I'm adapting ${tmpl?.title || adjacent} as a solid starting point.`,
    }
  }

  return {
    request_type: requestType,
    matched_template: null as string | null,
    template_name: null as string | null,
    confidence: "missing",
    adjacent_note: null as string | null,
  }
}

export function extractDealTerms(message: string): Record<string, string[]> {
  const terms: Record<string, string[]> = {}
  const dollars = message.match(/\$[\d,]+(?:\.\d{2})?/g)
  if (dollars?.length) terms.amounts_found = dollars

  const pcts = message.match(/\b\d+(?:\.\d+)?%/g)
  if (pcts?.length) terms.percentages_found = pcts

  const dates = message.match(
    /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}/gi,
  )
  if (dates?.length) terms.dates_found = dates

  const partyRegex = /(?:between|with|for|from)\s+([A-Z][A-Za-z0-9\s&'.-]{2,40}?)(?=\s+(?:and|for|on|at|with)\b|,|\.|$)/g
  const parties: string[] = []
  let match: RegExpExecArray | null
  while ((match = partyRegex.exec(message)) !== null) {
    const val = match[1].trim()
    if (val.length > 2) parties.push(val)
  }
  if (parties.length) terms.parties_detected = parties

  return terms
}

function cleanTemplateStaticText(raw: string): string {
  // Strip internal agent drafting notes so static legal chunks stay pristine
  const notesIndex = raw.search(/\n---\s*\n+##\s*Notes for the drafting agent/i)
  const body = notesIndex >= 0 ? raw.slice(0, notesIndex) : raw
  return body
    .replace(/\{\.underline\}/g, "")
    .replace(/\\#/g, "#")
    .replace(/\u00A0/g, " ")
    .replace(/^\*\*\[([^\]]+)\]\*\*/gm, "# $1")
    .trim()
}

function pickField(fields: Record<string, string>, patterns: string[]): string {
  for (const [k, v] of Object.entries(fields)) {
    const val = String(v || "").trim()
    if (!val) continue
    const lower = k.toLowerCase()
    if (patterns.some((p) => lower.includes(p))) {
      return val
    }
  }
  return ""
}

function formatFieldLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export interface ContractBranding {
  brandName?: string
  brandTagline?: string
  address?: string
  contactEmail?: string
  phone?: string
  website?: string
  proAffiliation?: string
}

/**
 * Deterministic mass-text assembly: keeps invariant legal boilerplate intact
 * with 0 LLM tokens while injecting all user-provided deal terms and user branding cleanly.
 */
export function renderDeterministicTemplateDraft(options: {
  template: AgentTemplateRecord
  templateText: string
  fields: Record<string, string>
  customAddendum?: string
  branding?: ContractBranding
}): string {
  const { template, fields, branding } = options
  const todayObj = new Date()
  const effectiveDateRaw = pickField(fields, ["date", "effective"])
  const formattedDate =
    effectiveDateRaw ||
    todayObj.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  const stateVal = pickField(fields, ["state", "governing", "jurisdiction", "law"]) || "[TO CONFIRM: governing state]"
  const partyOne =
    pickField(fields, ["artist", "writer", "band", "creator", "party_1", "licensor", "talent", "client", "producer"]) ||
    branding?.brandName ||
    `[TO CONFIRM: ${template.parties[0] || "first party"} legal name]`
  const partyTwo =
    pickField(fields, ["label", "manager", "venue", "operator", "company", "brand", "party_2", "licensee", "promoter", "counterparty", "agency"]) ||
    `[TO CONFIRM: ${template.parties[1] || "second party"} legal name]`
  const feeVal = pickField(fields, ["fee", "amount", "payment", "compensation", "advance", "budget", "price", "rate"])
  const venueVal = pickField(fields, ["venue", "location", "address", "studio"])
  const titleVal = pickField(fields, ["song", "track", "composition", "project", "album", "beat", "work", "title"])

  let staticBody = cleanTemplateStaticText(options.templateText)

  // Deterministic inline placeholder substitution on common tokens across the 30 templates
  const replacements: Array<[RegExp, string]> = [
    [/\[State\]|\[STATE\]|\[Governing Law State\]|Homestate/gi, stateVal],
    [/\[OPERATOR\]|\[VENUE\]|\[COMPANY\]|\[LABEL\]|\[BRAND\]|\[MANAGER\]/gi, partyTwo],
    [/\[ARTIST\]|\[BAND\]|\[CREATOR\]|\[TALENT\]|\[PRODUCER\]|\[WRITER\]/gi, partyOne],
    [/\[DATE\]|\[EFFECTIVE DATE\]/gi, formattedDate],
    [/\[DAY\]\s*day\s*of\s*\[MONTH,\s*YEAR,?\]/gi, formattedDate],
    [/______\s*\(day\)\s*of\s*______\s*\(month\),\s*______\s*\(year\)/gi, formattedDate],
  ]

  if (venueVal) {
    replacements.push([/\[ADDRESS OF VENUE\]|\[LOCATION\]|\[VENUE ADDRESS\]/gi, venueVal])
  }
  if (titleVal) {
    replacements.push([/Song Title:\s*"\s*_{4,}\s*"/gi, `Song Title: "${titleVal}"`])
    replacements.push([/\[SONG TITLE\]|\[TRACK TITLE\]|\[PROJECT TITLE\]/gi, titleVal])
  }
  if (feeVal) {
    replacements.push([/Compensation for the Show will be\s*_{4,}\s*dollars/gi, `Compensation for the Show will be ${feeVal}`])
    replacements.push([/\[FEE\]|\[AMOUNT\]|\[COMPENSATION\]/gi, feeVal])
  }

  for (const [regex, value] of replacements) {
    if (value) {
      staticBody = staticBody.replace(regex, value)
    }
  }

  const filledEntries = Object.entries(fields).filter(([, v]) => v && String(v).trim())

  const brandingLines: string[] = []
  if (branding?.brandName || branding?.brandTagline) {
    brandingLines.push(`**Prepared By**: ${[branding.brandName, branding.brandTagline].filter(Boolean).join(" — ")}`)
  }
  const contactBits = [branding?.address, branding?.phone, branding?.contactEmail, branding?.website].filter(Boolean)
  if (contactBits.length) {
    brandingLines.push(`**Issuing Contact**: ${contactBits.join(" | ")}`)
  }
  if (branding?.proAffiliation) {
    brandingLines.push(`**PRO Affiliation**: ${branding.proAffiliation}`)
  }

  const scheduleBlock = [
    `# ${template.title.toUpperCase()}`,
    `Effective Date: ${formattedDate}`,
    ...(brandingLines.length ? ["", ...brandingLines] : []),
    "",
    "## SCHEDULE A — EXECUTED DEAL TERMS",
    "The specific deal terms below are incorporated into and control over any blank lines in the standard agreement text that follows:",
    "",
    `- **Primary Party (${template.parties[0] || "Party A"})**: ${partyOne}`,
    `- **Counterparty (${template.parties[1] || "Party B"})**: ${partyTwo}`,
    `- **Governing Law**: ${stateVal.startsWith("[") ? stateVal : `State of ${stateVal}`}`,
    ...filledEntries.map(([k, v]) => `- **${formatFieldLabel(k)}**: ${String(v).trim()}`),
    "",
    "---",
    "",
    "## STANDARD AGREEMENT TERMS",
    "",
    staticBody,
  ]

  if (options.customAddendum?.trim()) {
    scheduleBlock.push(
      "",
      "---",
      "",
      "## SCHEDULE B — CUSTOM DEAL PROVISIONS",
      "",
      options.customAddendum.trim(),
    )
  }

  scheduleBlock.push(
    "",
    "---",
    "",
    "## EXECUTION & SIGNATURES",
    "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date set forth above.",
    "",
    `**${template.parties[0] || "First Party"}**: ${partyOne}`,
    "Signature: ______________________________   Date: ________________",
    "",
    `**${template.parties[1] || "Second Party"}**: ${partyTwo}`,
    "Signature: ______________________________   Date: ________________",
    "",
    "---",
    "",
    ATTORNEY_REVIEW_NOTICE,
  )

  return scheduleBlock.join("\n")
}

function composeSystemPrompt(options: {
  mode: "chat" | "draft" | "review" | "explain"
  template?: AgentTemplateRecord | null
  templateText?: string | null
  questionnaireText?: string | null
  userIsArtist?: boolean
  /** What the code already established (split math, risk scan). The model must trust it. */
  findings?: string
}): string {
  const parts = [AGENT_SOUL]
  if (options.userIsArtist !== false) {
    parts.push(ARTIST_PROTECTIVE_DEFAULTS)
  }

  // The skills this run follows, in order (SOUL.md section 9).
  const skills = skillsFor(options.mode, options.template?.slug)
  parts.push(
    `## This run\nMode: ${options.mode}. Run these skills in order, as checklists: ${skills.map((s) => s.name).join(" -> ")}.`,
    ...skills.map((s) => `## Skill: ${s.name}\n${s.body}`),
  )

  if (options.template) {
    parts.push(
      `## Active Template Metadata\n- Title: ${options.template.title}\n- Category: ${options.template.category}\n- Parties: ${options.template.parties.join(", ")}\n- Rights Affected: ${options.template.rights_affected.join(", ")}\n- Key Money Terms: ${options.template.money_fields.join("; ")}\n- Control Terms: ${options.template.control_fields.join("; ")}\n- Known Risk Flags:\n${options.template.risk_flags.map((f) => `  - [${f.severity.toUpperCase()}] ${f.text}`).join("\n")}`,
    )
  }

  if (options.questionnaireText && (options.mode === "chat" || options.mode === "draft")) {
    parts.push(`## Intake Questionnaire\n${options.questionnaireText.slice(0, 2500)}`)
  }

  if (options.findings?.trim()) {
    parts.push(`## Findings from code (trust these)\n${options.findings.trim()}`)
  }

  return parts.join("\n\n")
}

export function buildAllDeliverables(options: {
  contractContent: string
  templateName: string
  fields: Record<string, string>
  templateSlug?: string
}) {
  const template = options.templateSlug ? getAgentTemplate(options.templateSlug) : null
  const riskFlags = template?.risk_flags || []
  const filledEntries = Object.entries(options.fields).filter(([, v]) => v && String(v).trim())
  const emptyKeys = Object.entries(options.fields)
    .filter(([, v]) => !v || !String(v).trim())
    .map(([k]) => k)

  const dealSummary = [
    `# Deal Summary — ${options.templateName}`,
    "",
    "## Key Terms Captured",
    ...(filledEntries.length
      ? filledEntries.map(([k, v]) => `- **${formatFieldLabel(k)}**: ${v}`)
      : ["- Drafted using ArtispreneurContracts artist-protective defaults."]),
    "",
    "## Next Steps",
    "1. Review every section and verify names, dates, and splits.",
    "2. Save the agreement to your ArtispreneurContracts cloud vault.",
    "3. Send for e-signature directly from the workspace or share with an entertainment attorney first.",
  ].join("\n")

  const assumptions: string[] = emptyKeys.length
    ? [
        ...emptyKeys.slice(0, 6).map((k) => `${k.replace(/_/g, " ")} was not provided: it is marked [TO CONFIRM] or left to the standard terms.`),
        "Artist retains underlying ownership unless explicitly granted otherwise.",
      ]
    : ["All provided form fields were incorporated directly into the contract."]
  if (!pickField(options.fields, ["date", "effective"])) {
    assumptions.unshift("No effective date was given, so the draft is dated today. Change it to the date both sides sign.")
  }

  const plainEnglishGuide = [
    `# Plain-English Guide — ${options.templateName}`,
    "",
    `This ${options.templateName} puts your deal in writing so both sides know who owns what, how money flows, and how either side can exit cleanly.`,
    "",
    "## What You Should Double-Check Before Signing",
    ...(template?.money_fields.length
      ? template.money_fields.map((m) => `- **Money**: ${m}`)
      : ["- Confirm all payment amounts, due dates, and royalty splits."]),
    ...(template?.control_fields.length
      ? template.control_fields.map((c) => `- **Control & Exit**: ${c}`)
      : ["- Verify approval rights, term length, and termination notice."]),
    "",
    `**Reminder:** ${ATTORNEY_REVIEW_NOTICE}`,
  ].join("\n")

  const negotiationNotes = [
    `# Negotiation Notes — ${options.templateName}`,
    "",
    ...(riskFlags.length
      ? [
          "## Watch-Outs for This Contract Type",
          ...riskFlags.map((f) => `- **${f.severity.toUpperCase()}**: ${f.text}`),
          "",
        ]
      : []),
    "## Artist-Protective Counterproposals",
    "- **Ownership**: Push to retain master & publishing ownership; offer a limited license instead of full assignment.",
    "- **Term**: Request a fixed term (1–5 years) with automatic reversion if rights go unexploited.",
    "- **Expenses**: Require prior written approval for any recoupable expense over a set threshold.",
    "- **Accounting**: Request semi-annual statements and annual audit rights.",
  ].join("\n")

  const reviewCheck = attorneyReviewRecommended(options.contractContent, options.templateName)

  return {
    deal_summary: dealSummary,
    assumptions,
    plain_english_guide: plainEnglishGuide,
    negotiation_notes: negotiationNotes,
    attorney_notice: ATTORNEY_REVIEW_NOTICE,
    attorney_review_recommended: reviewCheck.reasons,
  }
}

export async function runAgentChat(options: {
  message: string
  history?: AgentChatMessage[]
  context?: { template_slug?: string }
  userIsArtist?: boolean
  findings?: string
}) {
  const denied = isDeniedRequest(options.message)
  if (denied) {
    return {
      reply: `I can't assist with requests involving ${denied}. I'm here to help draft clear, honest, artist-protective music agreements.`,
      mode: "refused",
      request_type: "refused",
      suggested_template: null,
      template_name: null,
      confidence: "refused",
      extracted_fields: {},
      contract_ready: false,
      adjacent_note: null,
      model_used: "deterministic:safety-guard",
      routing: "deterministic",
    }
  }

  const classification = classifyRequest(options.message)
  const extracted = extractDealTerms(options.message)
  const slug = options.context?.template_slug || classification.matched_template
  const template = slug ? getAgentTemplate(slug) : null
  const isFirstTurn = !options.history || options.history.length === 0
  const isSimpleIntake =
    isFirstTurn &&
    Boolean(template) &&
    classification.confidence === "keyword_match" &&
    classification.request_type === "draft" &&
    options.message.length < 220

  // Deterministic intake routing saves 100% of LLM tokens on standard template matching
  if (isSimpleIntake && template) {
    const capturedBits: string[] = []
    if (extracted.parties_detected?.length) capturedBits.push(`Parties noticed: ${extracted.parties_detected.join(", ")}`)
    if (extracted.amounts_found?.length) capturedBits.push(`Amounts noticed: ${extracted.amounts_found.join(", ")}`)
    if (extracted.percentages_found?.length) capturedBits.push(`Splits noticed: ${extracted.percentages_found.join(", ")}`)
    if (extracted.dates_found?.length) capturedBits.push(`Dates noticed: ${extracted.dates_found.join(", ")}`)

    const topQuestions = template.intake_questions.slice(0, 4)
    const topFlags = template.risk_flags.slice(0, 2)

    const deterministicReply = [
      `Great match — the **${template.title}** (${template.category}) is the right starting point for this deal.`,
      capturedBits.length ? `\n**Terms picked up from your message:**\n${capturedBits.map((b) => `- ${b}`).join("\n")}` : "",
      `\n**Key details to lock in before we assemble it:**`,
      ...topQuestions.map((q, idx) => `${idx + 1}. ${q}`),
      topFlags.length
        ? `\n**Artist watch-outs for this agreement:**\n${topFlags.map((f) => `- **${f.severity.toUpperCase()}**: ${f.text}`).join("\n")}`
        : "",
      `\nYou can answer right here, or switch to the **Guided Form** tab to populate the template instantly.`,
    ]
      .filter(Boolean)
      .join("\n")

    const hasEnoughDetails =
      (extracted.amounts_found?.length || 0) +
        (extracted.percentages_found?.length || 0) +
        (extracted.parties_detected?.length || 0) >=
      2

    return {
      reply: deterministicReply,
      mode: classification.request_type,
      request_type: classification.request_type,
      suggested_template: template.slug,
      template_name: template.title,
      confidence: options.context?.template_slug ? "exact_match" : classification.confidence,
      extracted_fields: extracted,
      contract_ready: hasEnoughDetails,
      adjacent_note: classification.adjacent_note,
      model_used: "deterministic:intake-router",
      routing: "deterministic",
    }
  }

  const questionnaire = slug ? loadAgentQuestionnaire(slug) : null
  const systemPrompt = composeSystemPrompt({
    mode: "chat",
    template,
    questionnaireText: questionnaire,
    userIsArtist: options.userIsArtist,
    findings: options.findings,
  })

  const catalogNames = getAllAgentTemplates()
    .map((t) => `${t.title} (${t.slug})`)
    .join(", ")

  const userPrompt = [
    `User message: ${options.message}`,
    template
      ? `Matched library template: ${template.title} (${template.slug}). Key intake questions: ${template.intake_questions.join(" | ")}`
      : `Available 30-template library: ${catalogNames}`,
    Object.keys(extracted).length
      ? `Extracted deal terms so far: ${JSON.stringify(extracted)}`
      : "",
    "Respond concisely in warm, plain English. Confirm which contract fits best, reflect any terms the user already gave, and ask 2–4 focused follow-up questions needed to draft a complete signature-ready contract. If the user already gave enough details (parties, core money/rights terms), tell them they can switch to 'Guided Form' or click 'Generate Contract' now.",
  ]
    .filter(Boolean)
    .join("\n\n")

  const llmRes = await callAgentLLM({
    systemPrompt,
    userPrompt,
    history: options.history,
    fastMode: true,
  })

  const hasEnoughDetails =
    Boolean(template) &&
    ((extracted.amounts_found?.length || 0) +
      (extracted.percentages_found?.length || 0) +
      (extracted.parties_detected?.length || 0) >=
      2 ||
      (options.history?.length || 0) >= 4)

  return {
    reply: llmRes.text,
    mode: classification.request_type,
    request_type: classification.request_type,
    suggested_template: template?.slug || null,
    template_name: template?.title || null,
    confidence: template ? (options.context?.template_slug ? "exact_match" : classification.confidence) : "missing",
    extracted_fields: extracted,
    contract_ready: hasEnoughDetails,
    adjacent_note: classification.adjacent_note,
    model_used: `${llmRes.provider}:${llmRes.model}`,
    routing: "llm",
  }
}

export async function runAgentDraft(options: {
  templateSlug: string
  fields: Record<string, string>
  chatInput?: string
  userIsArtist?: boolean
  useAiCustomClauses?: boolean
  branding?: ContractBranding
  findings?: string
}) {
  const template = getAgentTemplate(options.templateSlug)
  if (!template) {
    throw new Error(`Template '${options.templateSlug}' not found in the ArtispreneurContracts 30-template library.`)
  }

  const templateText = loadAgentTemplateText(template.slug) || ""
  const hasCustomInstructions = Boolean(options.chatInput && options.chatInput.trim().length > 20)
  const needsAiDelta = Boolean(options.useAiCustomClauses) || hasCustomInstructions

  let customAddendum = ""
  let modelUsed = "deterministic:template-engine"
  let routing: "deterministic" | "hybrid-delta" = "deterministic"

  // Deterministic-first hybrid routing:
  // Static mass legal text chunks are NEVER regenerated by the LLM.
  // When custom instructions are requested, the LLM ONLY generates a concise Schedule B addendum (~80% token savings).
  if (needsAiDelta) {
    const questionnaireText = loadAgentQuestionnaire(template.slug) || ""
    const systemPrompt = composeSystemPrompt({
      mode: "draft",
      template,
      questionnaireText,
      userIsArtist: options.userIsArtist,
      findings: options.findings,
    })

    const userPrompt = [
      `Write ONLY a concise "Special Provisions & Custom Clauses" addendum (3 to 6 numbered clauses, max 450 words) for a ${template.title}.`,
      "Do NOT rewrite or repeat standard boilerplate sections — those are already deterministically assembled from the verified template.",
      "## Structured Deal Terms",
      JSON.stringify(options.fields, null, 2),
      options.chatInput ? `## Custom Deal Notes / Requested Changes\n${options.chatInput}` : "",
      "Focus strictly on bespoke deal-specific language (custom payment milestones, ownership/reversion tweaks, deliverables, approvals, or special conditions).",
    ]
      .filter(Boolean)
      .join("\n\n")

    const llmRes = await callAgentLLM({
      systemPrompt,
      userPrompt,
      fastMode: true,
    })
    customAddendum = llmRes.text.trim()
    modelUsed = `hybrid:${llmRes.provider}:${llmRes.model}`
    routing = "hybrid-delta"
  }

  const content = renderDeterministicTemplateDraft({
    template,
    templateText,
    fields: options.fields,
    customAddendum,
    branding: options.branding,
  })

  const deliverables = buildAllDeliverables({
    contractContent: content,
    templateName: template.title,
    fields: options.fields,
    templateSlug: template.slug,
  })

  return {
    content,
    model_used: modelUsed,
    routing,
    template_name: template.title,
    template_slug: template.slug,
    category: template.category,
    deliverables,
  }
}

export async function runAgentReview(options: {
  contractText: string
  userIsArtist?: boolean
  quickScanOnly?: boolean
  findings?: string
}) {
  const lower = options.contractText.toLowerCase()
  const deterministicFlags = RISK_PATTERNS.filter((p) => lower.includes(p.pattern)).map((p) => ({
    severity: p.severity,
    pattern: p.pattern,
    explanation: p.explanation,
    source: "deterministic",
  }))

  const redCount = deterministicFlags.filter((f) => f.severity === "RED").length
  const yellowCount = deterministicFlags.filter((f) => f.severity === "YELLOW").length
  const greenCount = deterministicFlags.filter((f) => f.severity === "GREEN").length

  const overallRisk = redCount >= 2 ? "RED" : redCount >= 1 || yellowCount >= 2 ? "YELLOW" : "GREEN"
  const attorneyNeeded = overallRisk !== "GREEN"

  const summary = [
    `## Contract Risk Review — Overall: ${overallRisk}`,
    "",
    `- High-Risk Flags Detected: ${redCount}`,
    `- Items Needing Attention: ${yellowCount}`,
    `- Standard Protections Found: ${greenCount}`,
    "",
    attorneyNeeded ? ATTORNEY_REVIEW_NOTICE : "No major red flags detected in automated pattern scan.",
  ].join("\n")

  if (options.quickScanOnly) {
    const quickAnalysis = deterministicFlags.length
      ? deterministicFlags
          .map((f) => `- **[${f.severity}] "${f.pattern}"**: ${f.explanation}`)
          .join("\n")
      : "No high-risk pattern triggers were found in the deterministic scan. Run a Deep AI Review for bespoke clause-by-clause commentary."

    return {
      risk_flags: deterministicFlags,
      overall_risk: overallRisk,
      red_count: redCount,
      yellow_count: yellowCount,
      green_count: greenCount,
      attorney_review_recommended: attorneyNeeded,
      ai_analysis: quickAnalysis,
      summary,
      model_used: "deterministic:risk-scanner",
      routing: "deterministic",
    }
  }

  const systemPrompt = composeSystemPrompt({
    mode: "review",
    userIsArtist: options.userIsArtist,
    findings: options.findings,
  })

  const userPrompt = `Review the following music industry contract on behalf of the ${
    options.userIsArtist === false ? "user" : "artist"
  }.

Our deterministic scanner already flagged: ${deterministicFlags.map((f) => `${f.severity}:${f.pattern}`).join(", ") || "none"}.
Skip repeating unchanged standard boilerplate — focus ONLY on concrete risks, hidden imbalances, missing protections, and concise counterproposal language.

--- CONTRACT TEXT ---
${options.contractText.slice(0, 12000)}
--- END CONTRACT TEXT ---`

  const llmRes = await callAgentLLM({
    systemPrompt,
    userPrompt,
    fastMode: false,
  })

  return {
    risk_flags: deterministicFlags,
    overall_risk: overallRisk,
    red_count: redCount,
    yellow_count: yellowCount,
    green_count: greenCount,
    attorney_review_recommended: attorneyNeeded,
    ai_analysis: llmRes.text,
    summary,
    model_used: `${llmRes.provider}:${llmRes.model}`,
    routing: "hybrid-delta",
  }
}

export async function runAgentExplain(options: {
  clauseText: string
  userIsArtist?: boolean
  findings?: string
}) {
  const normalized = options.clauseText.trim().toLowerCase()

  // Deterministic clause glossary lookup for concise standard term questions (0 LLM tokens)
  if (normalized.length <= 160) {
    const hit = DETERMINISTIC_CLAUSE_GLOSSARY.find((entry) =>
      entry.terms.some((t) => normalized.includes(t)),
    )
    if (hit) {
      const explanation = [
        `### ${hit.title} (${hit.risk} RISK)`,
        "",
        `1. **What it says**: ${hit.whatItSays}`,
        `2. **What it means for you**: ${hit.whatItMeans}`,
        `3. **Risk level**: **${hit.risk}**`,
        `4. **What you can ask for instead**: ${hit.whatToAskInstead}`,
      ].join("\n")

      return {
        clause: options.clauseText,
        explanation,
        model_used: "deterministic:clause-glossary",
        routing: "deterministic",
      }
    }
  }

  const systemPrompt = composeSystemPrompt({
    mode: "explain",
    userIsArtist: options.userIsArtist,
    findings: options.findings,
  })

  const userPrompt = `Explain this contract clause in plain English so a smart 12-year-old could understand it:

1. **What it says**
2. **What it means for you**
3. **Risk level** (GREEN / YELLOW / RED)
4. **What you can ask for instead** (if needed)

--- CLAUSE ---
${options.clauseText.slice(0, 4000)}
--- END CLAUSE ---`

  const llmRes = await callAgentLLM({
    systemPrompt,
    userPrompt,
    fastMode: true,
  })

  return {
    clause: options.clauseText,
    explanation: llmRes.text,
    model_used: `${llmRes.provider}:${llmRes.model}`,
    routing: "llm",
  }
}

export async function renderContractDocx(options: {
  contractContent: string
  title: string
  effectiveDate?: string
  parties?: string[]
}): Promise<Buffer> {
  const paragraphs: Paragraph[] = [
    new Paragraph({
      text: options.title.toUpperCase(),
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
  ]

  if (options.effectiveDate) {
    paragraphs.push(
      new Paragraph({
        text: `Effective Date: ${options.effectiveDate}`,
        alignment: AlignmentType.CENTER,
        spacing: { after: 280 },
      }),
    )
  }

  for (const rawLine of options.contractContent.split("\n")) {
    const line = rawLine.trim()
    if (!line) {
      paragraphs.push(new Paragraph({ text: "", spacing: { after: 100 } }))
      continue
    }

    if (line.startsWith("#")) {
      paragraphs.push(
        new Paragraph({
          text: line.replace(/^#+\s*/, ""),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
        }),
      )
    } else if (/^(ARTICLE\s+[IVX0-9]+|[0-9]+\.\s+[A-Z ]{3,})/.test(line)) {
      paragraphs.push(
        new Paragraph({
          text: line,
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 220, after: 100 },
        }),
      )
    } else {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: line.replace(/\*\*/g, ""), size: 22 })],
          spacing: { after: 120 },
        }),
      )
    }
  }

  if (options.parties?.length) {
    paragraphs.push(
      new Paragraph({
        text: "SIGNATURES",
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 320, after: 160 },
      }),
    )
    for (const party of options.parties) {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: `${party}: _________________________________   Date: _______________`, size: 22 })],
          spacing: { after: 200 },
        }),
      )
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: paragraphs,
      },
    ],
  })

  return Packer.toBuffer(doc)
}
