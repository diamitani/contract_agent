"use client"

import React, { Suspense, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileDown,
  FileText,
  Loader2,
  MessageSquare,
  Scale,
  Send,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Wand2,
} from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ContractBrandCover } from "@/components/contract-brand-cover"
import {
  contractTemplates,
  getContractBySlug,
  type ContractField,
  type ContractTemplate,
} from "@/lib/contracts"
import { buildArsenalPrefill, buildBrandingHeader } from "@/lib/contract-arsenal"
import { useFirebase } from "@/lib/firebase/provider"
import { createSavedContract } from "@/lib/firebase/contracts-repo"
import { downloadContractPdf } from "@/lib/esign/pdf-export"
import { authHeaders, ensurePaid } from "@/lib/billing/client"
import { SendSignatureModal } from "@/components/send-signature-modal"

type WorkspaceTab = "form" | "chat" | "review" | "output"
type OutputSubTab = "contract" | "summary" | "guide" | "negotiation" | "notice"

interface ChatMessage {
  role: "user" | "assistant"
  content: string
  suggestedTemplate?: string | null
  templateName?: string | null
  routing?: string
}

interface DraftResult {
  content: string
  template_name: string
  template_slug: string
  category: string
  routing?: string
  deliverables?: {
    deal_summary: string
    assumptions: string[]
    plain_english_guide: string
    negotiation_notes: string
    attorney_notice: string
    attorney_review_recommended: string[]
  }
}

interface ReviewResult {
  overall_risk: "RED" | "YELLOW" | "GREEN"
  red_count: number
  yellow_count: number
  green_count: number
  risk_flags: Array<{ severity: string; pattern: string; explanation: string }>
  ai_analysis: string
  summary: string
  attorney_review_recommended: boolean
  routing?: string
}

interface WizardStep {
  id: string
  prompt: string
  helper: string
  fields: ContractField[]
  isFinalStep?: boolean
}

const STARTER_PROMPTS = [
  "I need a 50/50 split sheet for our new track recorded in Los Angeles",
  "Draft an artist booking agreement for a $2,500 live show with a 50% deposit",
  "Help me set up a producer royalties agreement with 3% master points",
  "I need a non-exclusive beat license for $49 with 500,000 stream cap",
]

function buildConversationalSteps(template: ContractTemplate): WizardStep[] {
  const fields = template.fields || []
  const steps: WizardStep[] = []
  const chunkSize = 2

  const conversationalPrompts = [
    {
      prompt: `First, who is entering into this ${template.name}?`,
      helper: "Fill in the required names below — your saved Contract Arsenal details are pre-filled automatically.",
    },
    {
      prompt: "Next, let's lock in the deal specifics and project details.",
      helper: "Answer what applies to your deal and skip any optional line you don't need yet.",
    },
    {
      prompt: "Now let's set the money, percentages, or key dates.",
      helper: "Putting exact numbers here prevents misunderstandings later.",
    },
    {
      prompt: "A few final legal terms and protections.",
      helper: "Optional items can be skipped — we'll apply artist-protective defaults automatically.",
    },
  ]

  for (let i = 0; i < fields.length; i += chunkSize) {
    const chunk = fields.slice(i, i + chunkSize)
    const idx = Math.floor(i / chunkSize)
    const copy = conversationalPrompts[idx] || {
      prompt: `Section ${idx + 1} — Additional agreement details`,
      helper: "Complete any required fields or skip optional questions to keep moving.",
    }
    steps.push({
      id: `step-${idx + 1}`,
      prompt: copy.prompt,
      helper: copy.helper,
      fields: chunk,
    })
  }

  steps.push({
    id: "step-final",
    prompt: `Ready to assemble your ${template.name}?`,
    helper: "Review your live preview on the right, optionally add custom Schedule B clauses, and generate your signature-ready contract.",
    fields: [],
    isFinalStep: true,
  })

  return steps
}

function ContractAgentWorkspace() {
  const searchParams = useSearchParams()
  const initialParam = searchParams.get("template") || ""
  const { user, profile, signInWithGoogle } = useFirebase()

  const initialContract = useMemo(
    () => getContractBySlug(initialParam) || contractTemplates[0],
    [initialParam],
  )

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("form")
  const [selectedSlug, setSelectedSlug] = useState<string>(initialContract.slug)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [arsenalApplied, setArsenalApplied] = useState(false)
  const [wizardStepIndex, setWizardStepIndex] = useState(0)
  const [stepValidationError, setStepValidationError] = useState<string | null>(null)
  const [customNotes, setCustomNotes] = useState("")
  const [useAiCustomClauses, setUseAiCustomClauses] = useState(false)

  // Live preview pane inside wizard
  const [previewMode, setPreviewMode] = useState<"schedule" | "template">("schedule")
  const [rawTemplatePreview, setRawTemplatePreview] = useState<string>("")
  const [templatePreviewLoading, setTemplatePreviewLoading] = useState(false)

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Tell me about the music deal you're putting together — who's involved, what's being created or performed, and any payment or split terms. I'll match you to the right agreement from our 30-contract library and load it into the guided wizard.",
    },
  ])
  const [chatInput, setChatInput] = useState("")
  const [chatLoading, setChatLoading] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [matchedSlug, setMatchedSlug] = useState<string | null>(initialParam ? initialContract.slug : null)

  // Draft & Output state
  const [drafting, setDrafting] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [draftResult, setDraftResult] = useState<DraftResult | null>(null)
  const [outputTab, setOutputTab] = useState<OutputSubTab>("contract")
  const [copied, setCopied] = useState(false)
  const [savingVault, setSavingVault] = useState(false)
  const [savedContractId, setSavedContractId] = useState<string | null>(null)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [downloadingDocx, setDownloadingDocx] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [signModalOpen, setSignModalOpen] = useState(false)

  // Review & Explain state
  const [reviewText, setReviewText] = useState("")
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null)

  const [clauseInput, setClauseInput] = useState("")
  const [explainLoading, setExplainLoading] = useState(false)
  const [explainResult, setExplainResult] = useState<{ explanation: string; routing?: string } | null>(null)
  const [explainError, setExplainError] = useState<string | null>(null)

  const activeTemplate = useMemo(
    () => getContractBySlug(selectedSlug) || contractTemplates[0],
    [selectedSlug],
  )

  const wizardSteps = useMemo(() => buildConversationalSteps(activeTemplate), [activeTemplate])
  const currentWizardStep = wizardSteps[Math.min(wizardStepIndex, wizardSteps.length - 1)]
  const branding = useMemo(() => buildBrandingHeader(profile), [profile])

  useEffect(() => {
    if (initialParam) {
      const resolved = getContractBySlug(initialParam)
      if (resolved) {
        setSelectedSlug(resolved.slug)
        setMatchedSlug(resolved.slug)
        setWizardStepIndex(0)
        setActiveTab("form")
      }
    }
  }, [initialParam])

  useEffect(() => {
    if (!profile) return
    const prefilled = buildArsenalPrefill(activeTemplate, profile)
    if (Object.keys(prefilled).length > 0) {
      setFields((prev) => ({ ...prefilled, ...prev }))
      setArsenalApplied(true)
    }
  }, [activeTemplate, profile])

  // Fetch base template text for the live split-pane preview
  useEffect(() => {
    let cancelled = false
    setTemplatePreviewLoading(true)
    fetch(`/api/agent/templates/${encodeURIComponent(activeTemplate.slug)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        const raw: string = data.template_text || ""
        const cleaned = raw
          .replace(/\n---\s*\n+##\s*Notes for the drafting agent[\s\S]*$/i, "")
          .replace(/\{\.underline\}/g, "")
          .replace(/\\#/g, "#")
          .trim()
        setRawTemplatePreview(cleaned || activeTemplate.description)
      })
      .catch(() => {
        if (!cancelled) setRawTemplatePreview(activeTemplate.description)
      })
      .finally(() => {
        if (!cancelled) setTemplatePreviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeTemplate])

  const handleTemplateChange = (slug: string) => {
    setSelectedSlug(slug)
    const nextTemplate = getContractBySlug(slug) || contractTemplates[0]
    const prefilled = buildArsenalPrefill(nextTemplate, profile)
    setFields(prefilled)
    setArsenalApplied(Object.keys(prefilled).length > 0)
    setWizardStepIndex(0)
    setStepValidationError(null)
    setSavedContractId(null)
    setSaveMessage(null)
  }

  const currentStepMissingRequired = currentWizardStep.fields.filter(
    (f) => f.required && !(fields[f.name] || "").trim(),
  )

  const handleWizardNext = () => {
    if (currentStepMissingRequired.length > 0) {
      const names = currentStepMissingRequired.map((f) => f.label).join(", ")
      setStepValidationError(`Please fill in required field(s) before continuing: ${names}`)
      return
    }
    setStepValidationError(null)
    if (wizardStepIndex < wizardSteps.length - 1) {
      setWizardStepIndex((i) => i + 1)
    }
  }

  const handleWizardSkipStep = () => {
    if (currentStepMissingRequired.length > 0) {
      const names = currentStepMissingRequired.map((f) => f.label).join(", ")
      setStepValidationError(`Required field(s) cannot be skipped: ${names}. Fill them in to continue.`)
      return
    }
    setStepValidationError(null)
    if (wizardStepIndex < wizardSteps.length - 1) {
      setWizardStepIndex((i) => i + 1)
    }
  }

  const handleWizardBack = () => {
    setStepValidationError(null)
    if (wizardStepIndex > 0) {
      setWizardStepIndex((i) => i - 1)
    }
  }

  const allRequiredFilled = activeTemplate.fields
    .filter((f) => f.required)
    .every((f) => Boolean((fields[f.name] || "").trim()))

  const filledFieldCount = activeTemplate.fields.filter((f) => Boolean((fields[f.name] || "").trim())).length

  const handleSendChat = async (textOverride?: string) => {
    const prompt = (textOverride ?? chatInput).trim()
    if (!prompt || chatLoading) return

    setChatError(null)
    setChatInput("")
    const userMsg: ChatMessage = { role: "user", content: prompt }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setChatLoading(true)

    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: prompt,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          context: matchedSlug ? { template_slug: matchedSlug } : undefined,
          user_is_artist: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Unable to reach the contract agent.")
      }

      if (data.suggested_template) {
        setMatchedSlug(data.suggested_template)
        setSelectedSlug(data.suggested_template)
        setWizardStepIndex(0)
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply || "I matched a template for your deal. Switch to the Guided Wizard to assemble it.",
          suggestedTemplate: data.suggested_template,
          templateName: data.template_name,
          routing: data.routing,
        },
      ])
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Chat request failed.")
    } finally {
      setChatLoading(false)
    }
  }

  const handleGenerateContract = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setDraftError(null)
    setDrafting(true)
    setSavedContractId(null)
    setSaveMessage(null)

    try {
      const recentChat = messages
        .filter((m) => m.role === "user")
        .map((m) => m.content)
        .join("\n")

      const combinedNotes = [customNotes.trim(), useAiCustomClauses ? recentChat : ""]
        .filter(Boolean)
        .join("\n\n")

      const res = await fetch("/api/agent/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_slug: activeTemplate.slug,
          fields,
          chat_input: combinedNotes || undefined,
          use_ai_custom_clauses: useAiCustomClauses,
          branding,
          user_is_artist: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to assemble contract.")
      }

      setDraftResult(data)
      setOutputTab("contract")
      setActiveTab("output")
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Failed to draft contract.")
    } finally {
      setDrafting(false)
    }
  }

  const handleSaveToVault = async () => {
    if (!draftResult) return
    setSaveMessage(null)
    if (!user) {
      try {
        await signInWithGoogle()
      } catch {
        setSaveMessage("Sign in with Google to save contracts to your cloud vault.")
        return
      }
    }
    setSavingVault(true)
    try {
      const saved = await createSavedContract({
        templateSlug: draftResult.template_slug,
        title: draftResult.template_name,
        category: draftResult.category,
        content: draftResult.content,
        fields,
        deliverables: draftResult.deliverables as Record<string, unknown>,
        status: "finalized",
      })
      setSavedContractId(saved.id)
      setSaveMessage("Saved to your ArtispreneurContracts cloud vault.")
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : "Could not save contract.")
    } finally {
      setSavingVault(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!draftResult) return
    if (!(await ensurePaid(draftResult.template_slug || activeTemplate.slug))) return
    setDownloadingPdf(true)
    try {
      await downloadContractPdf({
        title: draftResult.template_name,
        content: draftResult.content,
      })
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleDownloadDocx = async () => {
    if (!draftResult) return
    if (!(await ensurePaid(draftResult.template_slug || activeTemplate.slug))) return
    setDownloadingDocx(true)
    try {
      const res = await fetch("/api/agent/render", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({
          contract_key: draftResult.template_slug || activeTemplate.slug,
          title: draftResult.template_name,
          contract_content: draftResult.content,
          parties: activeTemplate.parties,
        }),
      })
      if (!res.ok) throw new Error("DOCX render failed")
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      const safeName = draftResult.template_name.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80)
      a.href = url
      a.download = `${safeName}.docx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } finally {
      setDownloadingDocx(false)
    }
  }

  const handleCopyContract = async () => {
    if (!draftResult) return
    if (!(await ensurePaid(draftResult.template_slug || activeTemplate.slug))) return
    await navigator.clipboard.writeText(draftResult.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleRunReview = async (quickScanOnly: boolean) => {
    if (reviewText.trim().length < 20) {
      setReviewError("Paste at least 20 characters of contract text to scan.")
      return
    }
    setReviewError(null)
    setReviewLoading(true)
    try {
      const res = await fetch("/api/agent/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contract_text: reviewText,
          user_is_artist: true,
          quick_scan_only: quickScanOnly,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Review failed.")
      setReviewResult(data)
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not review contract.")
    } finally {
      setReviewLoading(false)
    }
  }

  const handleExplainClause = async () => {
    if (clauseInput.trim().length < 10) {
      setExplainError("Enter at least 10 characters (for example: 'in perpetuity' or a full clause).")
      return
    }
    setExplainError(null)
    setExplainLoading(true)
    try {
      const res = await fetch("/api/agent/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clause_text: clauseInput,
          user_is_artist: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Explanation failed.")
      setExplainResult(data)
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : "Could not explain clause.")
    } finally {
      setExplainLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 md:py-10 space-y-6">
        {/* Studio Header & Mode Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-white/10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
              ArtispreneurContracts Studio
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-white mt-1">
              Music Contract Agent & Wizard
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "form", label: "Guided Wizard (30)", icon: FileText },
                { id: "chat", label: "Chat with Agent", icon: MessageSquare },
                { id: "review", label: "Review & Explain", icon: Scale },
                { id: "output", label: "Contract Output", icon: Sparkles },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs sm:text-sm font-medium transition-colors border ${
                    active
                      ? "bg-[#C9A227] text-black border-[#C9A227] font-semibold"
                      : "bg-[#0A0A0A] text-white/70 border-white/10 hover:text-white hover:border-white/25"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                  {tab.id === "output" && draftResult && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* TAB 1: CONVERSATIONAL PAGINATED GUIDED WIZARD + LIVE PREVIEW */}
        {activeTab === "form" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Conversational Paginated Wizard */}
            <div className="lg:col-span-7 rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-6">
              {/* Agreement Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="template-selector"
                    className="text-xs uppercase tracking-wider text-white/55 font-semibold"
                  >
                    Active Agreement (30 Templates)
                  </label>
                  <span className="text-[11px] font-mono text-[#C9A227] tabular-nums">
                    {filledFieldCount} / {activeTemplate.fields.length} answered
                  </span>
                </div>
                <select
                  id="template-selector"
                  value={activeTemplate.slug}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  className="w-full h-11 rounded-md border border-white/15 bg-[#050505] px-3 text-sm text-white"
                >
                  {contractTemplates.map((tmpl) => (
                    <option key={tmpl.slug} value={tmpl.slug}>
                      {tmpl.name} — {tmpl.category}
                    </option>
                  ))}
                </select>
              </div>

              {user && (
                <div className="rounded-md border border-[#C9A227]/30 bg-[#C9A227]/5 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-white/80">
                    {arsenalApplied
                      ? "Auto-branded from your Contract Arsenal."
                      : "Set up your Contract Arsenal to auto-brand all 30 templates."}
                  </span>
                  <div className="flex items-center gap-3">
                    {arsenalApplied && (
                      <button
                        type="button"
                        onClick={() => {
                          setFields({})
                          setArsenalApplied(false)
                        }}
                        className="text-white/55 hover:text-white underline"
                      >
                        Clear prefill
                      </button>
                    )}
                    <Link href="/auth/sign-up" className="text-[#C9A227] font-semibold hover:underline">
                      Edit Arsenal →
                    </Link>
                  </div>
                </div>
              )}

              {/* Clickable Wizard Pagination Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono uppercase tracking-wider text-[#C9A227]">
                    Step {wizardStepIndex + 1} of {wizardSteps.length}
                  </span>
                  {allRequiredFilled && !currentWizardStep.isFinalStep && (
                    <button
                      type="button"
                      onClick={() => {
                        setStepValidationError(null)
                        setWizardStepIndex(wizardSteps.length - 1)
                      }}
                      className="text-xs text-white/60 hover:text-white underline underline-offset-4"
                    >
                      Skip remaining & assemble →
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {wizardSteps.map((s, idx) => {
                    const active = idx === wizardStepIndex
                    const stepHasValues =
                      !s.isFinalStep && s.fields.some((f) => Boolean((fields[f.name] || "").trim()))
                    const stepMissingReq =
                      !s.isFinalStep && s.fields.some((f) => f.required && !(fields[f.name] || "").trim())
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setStepValidationError(null)
                          setWizardStepIndex(idx)
                        }}
                        title={`Go to Step ${idx + 1}`}
                        className={`flex-1 h-9 rounded-md border text-xs font-mono flex items-center justify-center gap-1 transition-colors ${
                          active
                            ? "border-[#C9A227] bg-[#C9A227] text-black font-bold"
                            : stepHasValues && !stepMissingReq
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                              : "border-white/10 bg-[#050505] text-white/55 hover:text-white hover:border-white/25"
                        }`}
                      >
                        {stepHasValues && !stepMissingReq && !active ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <span>{idx + 1}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Active Conversational Wizard Step */}
              <div className="rounded-lg border border-white/10 bg-[#050505] p-5 sm:p-6 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-white leading-snug">
                    {currentWizardStep.prompt}
                  </h2>
                  <p className="text-xs sm:text-sm text-white/55">{currentWizardStep.helper}</p>
                </div>

                {!currentWizardStep.isFinalStep ? (
                  <div className="space-y-4">
                    {currentWizardStep.fields.map((field) => {
                      const val = fields[field.name] || ""
                      const isLong = field.type === "textarea"
                      return (
                        <div key={field.id} className="space-y-1.5">
                          <label
                            htmlFor={field.id}
                            className="text-xs font-medium text-white/85 flex items-center justify-between gap-2"
                          >
                            <span>{field.label}</span>
                            {field.required ? (
                              <span className="text-[11px] font-mono text-[#CC0000] font-semibold">
                                Required
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono text-white/40">
                                Optional · Skippable
                              </span>
                            )}
                          </label>

                          {isLong ? (
                            <Textarea
                              id={field.id}
                              value={val}
                              onChange={(e) => {
                                setStepValidationError(null)
                                setFields((prev) => ({ ...prev, [field.name]: e.target.value }))
                              }}
                              placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                              rows={3}
                              className="bg-[#0A0A0A] border-white/15 text-white text-sm"
                            />
                          ) : field.type === "select" && field.options?.length ? (
                            <select
                              id={field.id}
                              value={val}
                              onChange={(e) => {
                                setStepValidationError(null)
                                setFields((prev) => ({ ...prev, [field.name]: e.target.value }))
                              }}
                              className="w-full h-11 rounded-md border border-white/15 bg-[#0A0A0A] px-3 text-sm text-white"
                            >
                              <option value="">Select an option...</option>
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              id={field.id}
                              type={
                                field.type === "date"
                                  ? "date"
                                  : field.type === "email"
                                    ? "email"
                                    : "text"
                              }
                              value={val}
                              onChange={(e) => {
                                setStepValidationError(null)
                                setFields((prev) => ({ ...prev, [field.name]: e.target.value }))
                              }}
                              placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                              className="bg-[#0A0A0A] border-white/15 text-white h-11 text-sm"
                            />
                          )}

                          {field.description && (
                            <p className="text-[11px] text-white/45">{field.description}</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-md border border-white/10 bg-[#0A0A0A] p-4 space-y-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useAiCustomClauses}
                          onChange={(e) => setUseAiCustomClauses(e.target.checked)}
                          className="mt-1 accent-[#C9A227]"
                        />
                        <div>
                          <span className="text-sm font-medium text-white">
                            Add Custom AI Clauses Addendum (Schedule B)
                          </span>
                          <p className="text-xs text-white/50 mt-0.5">
                            Leave unchecked for instant deterministic assembly (standard legal clauses assembled verbatim at zero token cost). Check this only if you want bespoke custom clauses drafted.
                          </p>
                        </div>
                      </label>

                      {useAiCustomClauses && (
                        <Textarea
                          value={customNotes}
                          onChange={(e) => setCustomNotes(e.target.value)}
                          placeholder="Describe any special clauses, custom milestones, kill fees, or reversion terms to add into Schedule B..."
                          rows={3}
                          className="bg-[#050505] border-white/15 text-white text-sm"
                        />
                      )}
                    </div>

                    <p className="text-xs text-white/50">
                      Single contract $9.99 · Unlimited monthly membership $4.99/mo · Free built-in e-signing included.
                    </p>
                  </div>
                )}

                {stepValidationError && (
                  <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-md px-3 py-2">
                    {stepValidationError}
                  </p>
                )}

                {draftError && (
                  <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-3 py-2">
                    {draftError}
                  </p>
                )}
              </div>

              {/* Wizard Pagination Navigation Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={wizardStepIndex === 0}
                  onClick={handleWizardBack}
                  className="text-white/65 hover:text-white disabled:opacity-30"
                >
                  <ArrowLeft className="h-4 w-4 mr-1.5" />
                  Back
                </Button>

                <div className="flex items-center gap-2.5">
                  {!currentWizardStep.isFinalStep ? (
                    <>
                      {currentStepMissingRequired.length === 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleWizardSkipStep}
                          className="border-white/15 bg-transparent text-white/75 hover:text-white hover:bg-white/5 text-xs h-10"
                        >
                          <SkipForward className="h-3.5 w-3.5 mr-1.5" />
                          Skip Step
                        </Button>
                      )}
                      <Button
                        type="button"
                        onClick={handleWizardNext}
                        className="h-10 px-5 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
                      >
                        Next Question
                        <ArrowRight className="h-4 w-4 ml-1.5" />
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      disabled={drafting}
                      onClick={() => handleGenerateContract()}
                      className="h-11 px-6 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-sm"
                    >
                      {drafting ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Assembling Contract...
                        </>
                      ) : (
                        <>
                          <Wand2 className="h-4 w-4 mr-2" />
                          {useAiCustomClauses
                            ? "Assemble + Draft Custom Clauses"
                            : "Assemble Contract Instantly"}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Live Branded Document Preview Pane */}
            <div className="lg:col-span-5 rounded-lg border border-white/10 bg-[#0A0A0A] overflow-hidden flex flex-col">
              <ContractBrandCover contract={activeTemplate} compact />

              <div className="px-5 py-3 border-b border-white/10 bg-[#080808] flex items-center justify-between gap-2">
                <div className="inline-flex rounded-md border border-white/10 bg-[#050505] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("schedule")}
                    className={`px-3 py-1 text-[11px] font-medium rounded transition-colors ${
                      previewMode === "schedule"
                        ? "bg-[#C9A227] text-black font-semibold"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Live Deal Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("template")}
                    className={`px-3 py-1 text-[11px] font-medium rounded transition-colors ${
                      previewMode === "template"
                        ? "bg-[#C9A227] text-black font-semibold"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Base Clauses
                  </button>
                </div>

                <Link
                  href={`/preview/${encodeURIComponent(activeTemplate.slug)}`}
                  className="text-[11px] text-white/55 hover:text-white inline-flex items-center gap-1"
                >
                  <Eye className="h-3 w-3" />
                  Full Page
                </Link>
              </div>

              <div className="p-5 max-h-[540px] overflow-y-auto space-y-4">
                {previewMode === "schedule" ? (
                  <>
                    <div className="rounded-md border border-white/10 bg-[#050505] p-4 space-y-2.5 font-serif">
                      <p className="text-[10px] font-sans uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                        {branding?.brandName || "ArtispreneurContracts"}
                      </p>
                      <h3 className="text-base font-bold text-white uppercase">
                        {activeTemplate.name}
                      </h3>
                      {branding?.brandTagline && (
                        <p className="text-xs italic text-white/55">{branding.brandTagline}</p>
                      )}
                      {(branding?.address || branding?.contactEmail || branding?.phone) && (
                        <p className="text-[11px] font-sans text-white/45 border-t border-white/[0.06] pt-2">
                          {[branding.address, branding.phone, branding.contactEmail]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">
                        Schedule A — Captured Terms
                      </p>
                      <div className="rounded-md border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.06]">
                        {activeTemplate.fields.map((f) => {
                          const val = (fields[f.name] || "").trim()
                          return (
                            <div
                              key={f.id}
                              className="px-3.5 py-2 flex items-start justify-between gap-3 text-xs"
                            >
                              <span className="text-white/50 shrink-0">{f.label}</span>
                              <span
                                className={`text-right break-words ${
                                  val ? "text-white font-medium" : "text-white/25 italic"
                                }`}
                              >
                                {val || (f.required ? "Required" : "Default / Skipped")}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {activeTemplate.riskFlags.length > 0 && (
                      <div className="rounded-md border border-white/[0.08] bg-[#050505] p-3.5 space-y-2">
                        <p className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold flex items-center gap-1.5">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Built-In Artist Watch-Outs
                        </p>
                        <ul className="space-y-1.5">
                          {activeTemplate.riskFlags.slice(0, 2).map((flag, i) => (
                            <li key={i} className="text-[11px] text-white/60 leading-relaxed">
                              <span className="font-mono uppercase text-[#C9A227] mr-1">
                                [{flag.severity}]
                              </span>
                              {flag.text}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : templatePreviewLoading ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-white/50 text-xs">
                    <Loader2 className="h-4 w-4 animate-spin text-[#C9A227]" />
                    Loading base legal clauses...
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap font-serif text-xs leading-relaxed text-white/80">
                    {rawTemplatePreview}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CHAT WITH AGENT */}
        {activeTab === "chat" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 rounded-lg border border-white/10 bg-[#0A0A0A] flex flex-col min-h-[540px]">
              <div className="p-5 flex-1 overflow-y-auto space-y-4 max-h-[60vh]">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.role === "user"
                          ? "bg-[#CC0000] text-white"
                          : "bg-[#121212] border border-white/10 text-white/85"
                      }`}
                    >
                      {msg.content}
                    </div>
                    {msg.suggestedTemplate && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setSelectedSlug(msg.suggestedTemplate!)
                            setWizardStepIndex(0)
                            setActiveTab("form")
                          }}
                          className="h-8 bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold text-xs"
                        >
                          Open {msg.templateName || "Matched Template"} in Wizard
                        </Button>
                      </div>
                    )}
                  </div>
                ))}

                {chatLoading && (
                  <div className="flex items-center gap-2 text-xs text-white/55 px-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#C9A227]" />
                    Matching contract terms...
                  </div>
                )}
              </div>

              {messages.length <= 2 && (
                <div className="px-5 pb-3 flex flex-wrap gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSendChat(prompt)}
                      className="text-left text-xs text-white/65 hover:text-white bg-[#050505] border border-white/10 hover:border-[#C9A227]/50 rounded-md px-3 py-1.5 transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              {chatError && (
                <div className="mx-5 mb-3 text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-3 py-2">
                  {chatError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleSendChat()
                }}
                className="p-4 border-t border-white/10 flex gap-2 bg-[#050505]"
              >
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Describe your deal (e.g. split sheet, booking, producer royalties, beat license)..."
                  className="bg-[#0A0A0A] border-white/15 text-white h-11"
                />
                <Button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="h-11 px-5 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold shrink-0"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </div>

            {/* Side Branded Context Card (Zero Photos) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] overflow-hidden">
                <ContractBrandCover contract={activeTemplate} />
                <div className="p-5 space-y-4">
                  <h2 className="font-serif text-lg font-bold text-white">
                    {activeTemplate.name}
                  </h2>
                  <p className="text-xs text-white/60 leading-relaxed">
                    {activeTemplate.description}
                  </p>
                  <Button
                    type="button"
                    onClick={() => setActiveTab("form")}
                    className="w-full bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold text-xs h-10"
                  >
                    Open in Guided Wizard
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: REVIEW & EXPLAIN */}
        {activeTab === "review" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#C9A227] font-semibold">
                  Red / Yellow / Green Scanner
                </p>
                <h2 className="font-serif text-2xl font-bold text-white mt-0.5">
                  Review a Contract
                </h2>
                <p className="text-xs text-white/55 mt-1">
                  Paste any label, manager, venue, or brand contract to flag perpetual grants, work-for-hire buyouts, and hidden deductions.
                </p>
              </div>

              <Textarea
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                rows={8}
                placeholder="Paste contract text here..."
                className="bg-[#050505] border-white/15 text-white text-sm"
              />

              {reviewError && <p className="text-xs text-red-400">{reviewError}</p>}

              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  disabled={reviewLoading}
                  onClick={() => handleRunReview(true)}
                  variant="outline"
                  className="border-[#C9A227]/50 bg-transparent text-[#C9A227] hover:bg-[#C9A227]/10 text-xs font-semibold"
                >
                  Instant Pattern Scan
                </Button>
                <Button
                  type="button"
                  disabled={reviewLoading}
                  onClick={() => handleRunReview(false)}
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white text-xs font-semibold"
                >
                  {reviewLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    "Deep AI Risk Review"
                  )}
                </Button>
              </div>

              {reviewResult && (
                <div className="pt-4 border-t border-white/10 space-y-4">
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3">
                      <p className="text-xl font-bold text-red-400 tabular-nums">
                        {reviewResult.red_count}
                      </p>
                      <p className="text-[11px] text-white/60">Red Flags</p>
                    </div>
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
                      <p className="text-xl font-bold text-amber-400 tabular-nums">
                        {reviewResult.yellow_count}
                      </p>
                      <p className="text-[11px] text-white/60">Caution</p>
                    </div>
                    <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3">
                      <p className="text-xl font-bold text-emerald-400 tabular-nums">
                        {reviewResult.green_count}
                      </p>
                      <p className="text-[11px] text-white/60">Standard</p>
                    </div>
                  </div>

                  <div className="rounded-md border border-white/10 bg-[#050505] p-4 max-h-80 overflow-y-auto whitespace-pre-wrap text-xs sm:text-sm text-white/80 leading-relaxed">
                    {reviewResult.ai_analysis}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#C9A227] font-semibold">
                  Plain-English Translator
                </p>
                <h2 className="font-serif text-2xl font-bold text-white mt-0.5">
                  Explain Any Clause
                </h2>
                <p className="text-xs text-white/55 mt-1">
                  Enter a legal term or paste a dense paragraph to get a clear, jargon-free explanation and counterproposal.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {["in perpetuity", "work made for hire", "sunset clause", "cross-collateralization"].map(
                  (sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setClauseInput(sample)}
                      className="text-xs px-2.5 py-1 rounded border border-white/12 bg-[#050505] text-white/65 hover:text-white hover:border-[#C9A227]/50"
                    >
                      {sample}
                    </button>
                  ),
                )}
              </div>

              <Textarea
                value={clauseInput}
                onChange={(e) => setClauseInput(e.target.value)}
                rows={5}
                placeholder="Paste a clause or enter a term like 'in perpetuity' or 'net profits'..."
                className="bg-[#050505] border-white/15 text-white text-sm"
              />

              {explainError && <p className="text-xs text-red-400">{explainError}</p>}

              <Button
                type="button"
                disabled={explainLoading}
                onClick={handleExplainClause}
                className="bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold text-xs"
              >
                {explainLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Translating...
                  </>
                ) : (
                  "Explain in Plain English"
                )}
              </Button>

              {explainResult && (
                <div className="rounded-md border border-white/10 bg-[#050505] p-4 whitespace-pre-wrap text-xs sm:text-sm text-white/85 leading-relaxed">
                  {explainResult.explanation}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: CONTRACT & DELIVERABLES OUTPUT */}
        {activeTab === "output" && (
          <div>
            {!draftResult ? (
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] py-20 text-center space-y-4">
                <FileText className="h-10 w-10 text-white/30 mx-auto" />
                <h2 className="font-serif text-2xl font-bold text-white">No Contract Drafted Yet</h2>
                <p className="text-sm text-white/55 max-w-md mx-auto">
                  Step through the Guided Wizard or describe your deal in Chat to generate your signature-ready contract.
                </p>
                <Button
                  type="button"
                  onClick={() => setActiveTab("form")}
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                >
                  Open Guided Wizard
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold">
                      {draftResult.category}
                    </p>
                    <h2 className="font-serif text-xl font-bold text-white">
                      {draftResult.template_name}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      onClick={async () => {
                        if (await ensurePaid(draftResult.template_slug || activeTemplate.slug)) setSignModalOpen(true)
                      }}
                      className="h-9 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
                    >
                      <Send className="h-3.5 w-3.5 mr-1.5" />
                      Send for Signature
                    </Button>
                    <Button
                      type="button"
                      onClick={handleSaveToVault}
                      disabled={savingVault || Boolean(savedContractId)}
                      variant="outline"
                      className="h-9 border-[#C9A227]/50 bg-transparent text-[#C9A227] hover:bg-[#C9A227]/10 text-xs font-semibold"
                    >
                      {savingVault ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <BookmarkCheck className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      {savedContractId ? "Saved to Vault" : "Save to Vault"}
                    </Button>
                    <Button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={downloadingPdf}
                      variant="outline"
                      className="h-9 border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                    >
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      PDF
                    </Button>
                    <Button
                      type="button"
                      onClick={handleDownloadDocx}
                      disabled={downloadingDocx}
                      variant="outline"
                      className="h-9 border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                    >
                      <FileDown className="h-3.5 w-3.5 mr-1.5" />
                      DOCX
                    </Button>
                    <Button
                      type="button"
                      onClick={handleCopyContract}
                      variant="outline"
                      className="h-9 border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>

                {saveMessage && (
                  <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 flex items-center justify-between text-xs text-emerald-300">
                    <span>{saveMessage}</span>
                    {savedContractId && (
                      <Link href="/dashboard" className="underline font-semibold">
                        View in Dashboard →
                      </Link>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "contract", label: "Full Contract" },
                      { id: "summary", label: "Deal Summary" },
                      { id: "guide", label: "Plain-English Guide" },
                      { id: "negotiation", label: "Negotiation Notes" },
                      { id: "notice", label: "Attorney Notice" },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setOutputTab(sub.id)}
                      className={`px-3.5 py-2 rounded-md text-xs font-medium border transition-colors ${
                        outputTab === sub.id
                          ? "bg-white text-black border-white font-semibold"
                          : "bg-[#0A0A0A] text-white/65 border-white/10 hover:text-white"
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 sm:p-8">
                  {outputTab === "contract" && (
                    <div className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-white/90">
                      {draftResult.content}
                    </div>
                  )}
                  {outputTab === "summary" && (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-white/85">
                      {draftResult.deliverables?.deal_summary}
                    </div>
                  )}
                  {outputTab === "guide" && (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-white/85">
                      {draftResult.deliverables?.plain_english_guide}
                    </div>
                  )}
                  {outputTab === "negotiation" && (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-white/85">
                      {draftResult.deliverables?.negotiation_notes}
                    </div>
                  )}
                  {outputTab === "notice" && (
                    <div className="space-y-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="h-5 w-5 text-[#C9A227] shrink-0 mt-0.5" />
                        <p className="text-sm text-white/85 leading-relaxed">
                          {draftResult.deliverables?.attorney_notice}
                        </p>
                      </div>
                      {draftResult.deliverables?.attorney_review_recommended?.length ? (
                        <div className="pt-3 border-t border-white/10 space-y-2">
                          <p className="text-xs uppercase tracking-wider text-[#C9A227] font-semibold">
                            Specific Reasons to Consider Legal Review
                          </p>
                          <ul className="space-y-1.5 text-sm text-white/70">
                            {draftResult.deliverables.attorney_review_recommended.map((r, i) => (
                              <li key={i}>• {r}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {draftResult && (
        <SendSignatureModal
          open={signModalOpen}
          onClose={() => setSignModalOpen(false)}
          contractTitle={draftResult.template_name}
          contractContent={draftResult.content}
          contractId={savedContractId || undefined}
          defaultParties={activeTemplate.parties}
        />
      )}
    </div>
  )
}

export default function GeneratePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
        </div>
      }
    >
      <ContractAgentWorkspace />
    </Suspense>
  )
}