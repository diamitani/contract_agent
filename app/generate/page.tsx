"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { Header } from "@/components/header"
import { contractTemplates, type ContractTemplate } from "@/lib/contracts"
import {
  Sparkles, ArrowRight, Download, FileText, Check, Loader2, ChevronLeft, Shield,
  Brain, AlertCircle, Zap,
} from "lucide-react"

interface AgentChatResponse {
  reply: string
  mode: string
  request_type: string
  suggested_template: string | null
  template_name: string | null
  confidence: string
  extracted_fields: Record<string, any>
  contract_ready: boolean
  adjacent_note: string | null
}

interface AgentDraftResponse {
  content: string
  model_used: string
  template_name: string
  template_slug: string
  deliverables: {
    deal_summary: string
    assumptions: string[]
    plain_english_guide: string
    negotiation_notes: string
    attorney_notice: string
    attorney_review_recommended: any[]
  } | null
}

interface DeliverablesData {
  deal_summary: string
  assumptions: string[]
  plain_english_guide: string
  negotiation_notes: string
  attorney_notice: string
}

export default function GeneratePage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const templateSlug = searchParams.get("template")
  const template = useMemo(() => contractTemplates.find((c) => c.slug === templateSlug), [templateSlug])

  const [step, setStep] = useState<"chat" | "form" | "generating" | "generated">("chat")
  const [chatInput, setChatInput] = useState("")
  const [chatMessages, setChatMessages] = useState<{ role: "user" | "agent"; text: string }[]>([])
  const [chatHistory, setChatHistory] = useState<{ role: string; content: string }[]>([])
  const [formData, setFormData] = useState<Record<string, string>>({})
  const [generating, setGenerating] = useState(false)
  const [isThinking, setIsThinking] = useState(false)
  const [generatedContent, setGeneratedContent] = useState("")
  const [streamingContent, setStreamingContent] = useState("")
  const [deliverables, setDeliverables] = useState<DeliverablesData | null>(null)
  const [matchedTemplate, setMatchedTemplate] = useState<ContractTemplate | null>(null)
  const [agentConfidence, setAgentConfidence] = useState<string>("")
  const [usedModel, setUsedModel] = useState("")
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState("")

  // If template is pre-selected via URL param, initialize with it
  useEffect(() => {
    if (template) {
      setMatchedTemplate(template)
      setChatMessages([
        {
          role: "agent",
          text: `I've loaded the **${template.name}** template (${template.category}). This contract covers: ${template.description}\n\nTell me about your specific situation and I'll help you fill out the right terms. Or click **"Fill Form"** to fill in the fields manually.`,
        },
      ])
      setAgentConfidence("exact_match")
    }
  }, [template])

  const handleChatSend = useCallback(async () => {
    if (!chatInput.trim() || isThinking) return
    const userMsg = chatInput.trim()
    setChatMessages((prev) => [...prev, { role: "user", text: userMsg }])
    setChatInput("")
    setIsThinking(true)
    setError("")

    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMsg,
          history: chatHistory,
          context: templateSlug ? { template_slug: templateSlug } : undefined,
          user_is_artist: true,
        }),
      })

      if (!response.ok) {
        throw new Error(`Agent returned ${response.status}`)
      }

      const data: AgentChatResponse = await response.json()

      // Update chat history for conversation continuity
      const newHistory = [
        ...chatHistory,
        { role: "user", content: userMsg },
        { role: "assistant", content: data.reply },
      ]
      setChatHistory(newHistory)

      setChatMessages((prev) => [...prev, { role: "agent", text: data.reply }])

      // If agent matched a template, update form context
      if (data.suggested_template) {
        const matched = contractTemplates.find((c) => c.slug === data.suggested_template)
        if (matched) {
          setMatchedTemplate(matched)
          setAgentConfidence(data.confidence)
        }
      }

      // Pre-fill form fields from extracted terms
      if (data.extracted_fields && Object.keys(data.extracted_fields).length > 0) {
        const autoFilled: Record<string, string> = {}
        if (data.extracted_fields.parties_detected?.length >= 1) {
          // Try to map to common field names
          if (matchedTemplate) {
            const partyFields = matchedTemplate.fields.filter(
              (f) =>
                f.label.toLowerCase().includes("name") ||
                f.label.toLowerCase().includes("artist") ||
                f.label.toLowerCase().includes("sponsor") ||
                f.label.toLowerCase().includes("brand") ||
                f.label.toLowerCase().includes("influencer")
            )
            data.extracted_fields.parties_detected.forEach((party: string, idx: number) => {
              if (partyFields[idx]) {
                autoFilled[partyFields[idx].id] = party
              }
            })
          }
        }
        if (data.extracted_fields.amounts_found?.length) {
          const moneyField = matchedTemplate?.fields.find((f) => f.type === "currency")
          if (moneyField) {
            autoFilled[moneyField.id] = data.extracted_fields.amounts_found[0]
          }
        }
        setFormData((prev) => ({ ...autoFilled, ...prev }))
      }

      // If contract is ready, suggest switching to form
      if (data.contract_ready && data.suggested_template) {
        setTimeout(() => {
          setStep("form")
        }, 2000)
      }
    } catch (err) {
      console.error("[generate] Chat error:", err)
      setError("Failed to reach the contract agent. Make sure the backend is running.")
    } finally {
      setIsThinking(false)
    }
  }, [chatInput, isThinking, chatHistory, templateSlug, matchedTemplate])

  const handleFormFill = () => {
    setStep("form")
  }

  const handleFieldChange = (fieldId: string, value: string) => {
    setFormData((prev) => ({ ...prev, [fieldId]: value }))
  }

  const handleGenerate = async () => {
    if (!matchedTemplate) {
      setError("No template selected. Please go back to chat and describe your needs.")
      return
    }

    setGenerating(true)
    setStreamingContent("")
    setGeneratedContent("")
    setDeliverables(null)
    setStep("generating")
    setError("")

    try {
      const response = await fetch("/api/agent/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_slug: matchedTemplate.slug,
          fields: formData,
          chat_input: chatMessages
            .filter((m) => m.role === "user")
            .map((m) => m.text)
            .join(" "),
          user_is_artist: true,
        }),
      })

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}))
        throw new Error(errData.detail || `Agent returned ${response.status}`)
      }

      const data: AgentDraftResponse = await response.json()

      setGeneratedContent(data.content)
      setStreamingContent(data.content)
      setUsedModel(data.model_used)

      if (data.deliverables) {
        setDeliverables({
          deal_summary: data.deliverables.deal_summary,
          assumptions: data.deliverables.assumptions,
          plain_english_guide: data.deliverables.plain_english_guide,
          negotiation_notes: data.deliverables.negotiation_notes,
          attorney_notice: data.deliverables.attorney_notice,
        })
      }

      // Save to localStorage
      try {
        const saved = JSON.parse(localStorage.getItem("artispreneur_saved_contracts") || "[]")
        saved.unshift({
          id: Date.now().toString(),
          title: matchedTemplate.name,
          template_slug: matchedTemplate.slug,
          content: data.content,
          fields: formData,
          deliverables: data.deliverables,
          model_used: data.model_used,
          created_at: new Date().toISOString(),
        })
        localStorage.setItem("artispreneur_saved_contracts", JSON.stringify(saved.slice(0, 50)))
      } catch {}

      setStep("generated")
    } catch (err) {
      console.error("[generate] Draft error:", err)
      setError(err instanceof Error ? err.message : "Failed to generate contract")
      setStep("form")
    } finally {
      setGenerating(false)
    }
  }

  const handleCopyText = () => {
    const text = generatedContent || streamingContent
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "12px 14px",
    background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: 8, color: "#FAFAFA", fontFamily: "inherit", fontSize: 14,
    outline: "none", transition: "border-color 200ms",
  }

  return (
    <div style={{ backgroundColor: "#050505", minHeight: "100vh" }}>
      <Header />

      {/* Breadcrumb */}
      <div className="container mx-auto px-4 py-4">
        <Link href="/" className="flex items-center gap-2 text-[12px] font-medium" style={{ color: "rgba(250,250,250,0.4)" }}>
          <ChevronLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </Link>
      </div>

      <section className="container mx-auto px-4 py-4" style={{ maxWidth: 800 }}>
        {/* Title */}
        <div className="mb-8">
          <h1 className="text-2xl md:text-3xl font-bold text-white mb-2" style={{ fontFamily: "var(--font-serif)" }}>
            {matchedTemplate ? matchedTemplate.name : "Generate a Contract"}
          </h1>
          <p className="text-[13px]" style={{ color: "rgba(250,250,250,0.4)" }}>
            {matchedTemplate
              ? `${matchedTemplate.category} · ${matchedTemplate.fields.length} fields · AI-powered generation`
              : "Describe what you need and I'll find the right template"}
          </p>
        </div>

        {error && (
          <div style={{
            background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)",
            borderRadius: 8, padding: "12px 16px", color: "#EF4444", fontSize: 13, marginBottom: 16,
          }}>
            {error}
          </div>
        )}

        {/* Chat Interface */}
        {step === "chat" && (
          <div style={{
            background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: 12, overflow: "hidden",
          }}>
            {/* Chat messages */}
            <div style={{
              padding: "20px 24px", maxHeight: 400, overflowY: "auto",
              display: "flex", flexDirection: "column", gap: 14,
            }}>
              {chatMessages.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  <Brain className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p style={{ color: "rgba(250,250,250,0.3)", fontSize: 13 }}>
                    Describe the contract you need — parties, deal terms, and any specifics
                  </p>
                </div>
              )}
              {chatMessages.map((msg, i) => (
                <div key={i} style={{
                  display: "flex",
                  justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                }}>
                  {msg.role === "agent" ? (
                    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", maxWidth: "85%" }}>
                      <div style={{
                        width: 26, height: 26, borderRadius: "50%",
                        background: "rgba(201,162,39,0.2)", display: "flex",
                        alignItems: "center", justifyContent: "center",
                        flexShrink: 0, marginTop: 2,
                      }}>
                        <Brain className="w-3 h-3" style={{ color: "#C9A227" }} />
                      </div>
                      <div style={{
                        padding: "11px 15px", borderRadius: "10px 10px 10px 2px",
                        background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)",
                        color: "#FAFAFA", fontSize: 13, lineHeight: 1.7,
                        whiteSpace: "pre-wrap",
                      }}>
                        {msg.text.split("**").map((part, j) =>
                          j % 2 === 1 ? <strong key={j} style={{ color: "#C9A227" }}>{part}</strong> : part
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{
                      maxWidth: "75%", padding: "10px 14px",
                      borderRadius: "10px 10px 2px 10px",
                      background: "#CC0000", color: "#fff", fontSize: 13, lineHeight: 1.6,
                    }}>
                      {msg.text}
                    </div>
                  )}
                </div>
              ))}
              {isThinking && (
                <div style={{ display: "flex", gap: 10, alignItems: "center", paddingLeft: 8 }}>
                  <Loader2 className="w-4 h-4 animate-spin" style={{ color: "#C9A227" }} />
                  <span style={{ color: "rgba(250,250,250,0.3)", fontSize: 12 }}>Thinking...</span>
                </div>
              )}
            </div>

            {/* Chat input */}
            <div style={{
              borderTop: "1px solid rgba(255,255,255,0.06)", padding: "14px 20px",
              display: "flex", gap: 10, alignItems: "flex-end",
            }}>
              <textarea
                rows={2}
                placeholder="Describe the contract terms you need..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    handleChatSend()
                  }
                }}
                style={{
                  flex: 1, background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8,
                  padding: "10px 14px", color: "#FAFAFA", fontFamily: "inherit",
                  fontSize: 13, resize: "none", outline: "none",
                  lineHeight: 1.6,
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = "rgba(201,162,39,0.4)" }}
                onBlur={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)" }}
              />
              <div className="flex flex-col gap-2">
                <button
                  onClick={handleChatSend}
                  disabled={!chatInput.trim() || isThinking}
                  style={{
                    background: chatInput.trim() && !isThinking ? "#CC0000" : "rgba(255,255,255,0.05)",
                    color: chatInput.trim() && !isThinking ? "#fff" : "rgba(250,250,250,0.2)",
                    border: "none", borderRadius: 8, padding: "8px 16px",
                    fontSize: 12, fontWeight: 700, cursor: chatInput.trim() && !isThinking ? "pointer" : "not-allowed",
                    fontFamily: "inherit", display: "flex", alignItems: "center", gap: 6,
                  }}>
                  {isThinking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>Send <ArrowRight className="w-3 h-3" /></>
                  )}
                </button>
                <button
                  onClick={handleFormFill}
                  style={{
                    background: "transparent", color: "rgba(250,250,250,0.4)",
                    border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8,
                    padding: "8px 12px", fontSize: 11, fontWeight: 600,
                    cursor: "pointer", fontFamily: "inherit",
                  }}>
                  Fill Form
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Form Mode */}
        {(step === "form" || step === "generating") && matchedTemplate && (
          <div style={{
            background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: 12, padding: "24px 28px",
          }}>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <h3 className="text-[15px] font-bold text-white">Contract Fields</h3>
                {agentConfidence && (
                  <span style={{
                    fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 4,
                    background: agentConfidence === "exact_match" ? "rgba(26,127,75,0.2)" : "rgba(201,162,39,0.15)",
                    color: agentConfidence === "exact_match" ? "#4ADE80" : "#C9A227",
                    letterSpacing: "0.05em", textTransform: "uppercase",
                  }}>
                    {agentConfidence === "exact_match" ? "Exact Match" : "AI Matched"}
                  </span>
                )}
                <span style={{ fontSize: 10, fontWeight: 600, color: "rgba(250,250,250,0.25)", letterSpacing: "0.05em" }}>
                  {matchedTemplate.slug.replace(/-/g, " ")}
                </span>
              </div>
              <button
                onClick={() => setStep("chat")}
                style={{
                  background: "transparent", color: "#C9A227", border: "none",
                  fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                }}>
                ← Back to Chat
              </button>
            </div>

            <div style={{
              display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 14, marginBottom: 24,
            }}>
              {matchedTemplate.fields.map((field) => (
                <div key={field.id}>
                  <label style={{
                    display: "block", fontSize: 11, fontWeight: 600,
                    color: "rgba(250,250,250,0.45)", marginBottom: 6,
                    letterSpacing: "0.02em", textTransform: "uppercase",
                  }}>
                    {field.label} {field.required ? "*" : ""}
                  </label>
                  {field.type === "textarea" ? (
                    <textarea
                      rows={2}
                      style={{ ...inputStyle, resize: "none", fontSize: 13 }}
                      placeholder={field.placeholder || ""}
                      value={formData[field.id] || ""}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                      onFocus={(e) => { e.currentTarget.style.borderColor = "rgba(201,162,39,0.4)" }}
                      onBlur={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)" }}
                    />
                  ) : field.type === "select" && field.options ? (
                    <select
                      style={inputStyle}
                      value={formData[field.id] || ""}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                    >
                      <option value="">Select...</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === "date" ? "date" : field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
                      style={inputStyle}
                      placeholder={field.placeholder || ""}
                      value={formData[field.id] || ""}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                      onFocus={(e) => { e.currentTarget.style.borderColor = "rgba(201,162,39,0.4)" }}
                      onBlur={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)" }}
                    />
                  )}
                  {field.description && (
                    <p className="text-[10px] mt-1" style={{ color: "rgba(250,250,250,0.2)" }}>
                      {field.description}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={handleGenerate}
              disabled={generating}
              style={{
                width: "100%", background: generating ? "rgba(255,255,255,0.05)" : "#CC0000",
                color: generating ? "rgba(250,250,250,0.2)" : "#fff",
                border: "none", borderRadius: 8, padding: "14px 0",
                fontSize: 14, fontWeight: 700, cursor: generating ? "not-allowed" : "pointer",
                fontFamily: "inherit", display: "flex", alignItems: "center",
                justifyContent: "center", gap: 8,
              }}>
              {generating ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Generating Contract...</>
              ) : (
                <><Sparkles className="w-4 h-4" /> Generate Contract</>
              )}
            </button>
          </div>
        )}

        {/* Generating State */}
        {step === "generating" && (
          <div style={{ marginTop: 24, textAlign: "center" }}>
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4" style={{ color: "#C9A227" }} />
            <p style={{ color: "rgba(250,250,250,0.4)", fontSize: 13 }}>
              The Artispreneur Contract Agent is drafting your contract...
            </p>
          </div>
        )}

        {/* Generated Result */}
        {step === "generated" && (
          <div style={{ animation: "fade-in 0.5s ease both" }}>
            {/* Success card */}
            <div style={{
              background: "rgba(201,162,39,0.05)", border: "1px solid rgba(201,162,39,0.15)",
              borderRadius: 12, padding: "28px 32px", textAlign: "center", marginBottom: 24,
            }}>
              <div style={{
                width: 56, height: 56, borderRadius: "50%",
                background: "rgba(201,162,39,0.15)", margin: "0 auto 16px",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Check className="w-7 h-7" style={{ color: "#C9A227" }} />
              </div>
              <h2 style={{ fontFamily: "var(--font-serif)", fontSize: 24, fontWeight: 700, color: "#FAFAFA", marginBottom: 8 }}>
                Contract Generated
              </h2>
              <p className="text-[13px] leading-relaxed" style={{ color: "rgba(250,250,250,0.4)", maxWidth: 480, margin: "0 auto 20px" }}>
                Your <strong style={{ color: "#C9A227" }}>{matchedTemplate?.name || "contract"}</strong> has been generated
                by the Artispreneur Contract Agent with artist-protective defaults.
                {usedModel && <span> Model: {usedModel}.</span>}
              </p>
              <div className="flex gap-3 justify-center flex-wrap">
                <button
                  onClick={handleCopyText}
                  style={{
                    background: copied ? "#1A7F4B" : "#CC0000",
                    color: "#fff", border: "none", borderRadius: 8, padding: "12px 24px",
                    fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                    display: "flex", alignItems: "center", gap: 8, transition: "all 200ms",
                  }}>
                  {copied ? <><Check className="w-4 h-4" /> Copied!</> : <><FileText className="w-4 h-4" /> Copy Contract Text</>}
                </button>
                <button
                  onClick={() => window.print()}
                  style={{
                    background: "transparent", color: "#FAFAFA",
                    border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8,
                    padding: "12px 24px", fontSize: 13, fontWeight: 600,
                    cursor: "pointer", fontFamily: "inherit",
                    display: "flex", alignItems: "center", gap: 8,
                  }}>
                  <Download className="w-4 h-4" /> Print / Save PDF
                </button>
              </div>
            </div>

            {/* Deliverables — Deal Summary, Plain English, Negotiation Notes */}
            {deliverables && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
                {/* Deal Summary */}
                {deliverables.deal_summary && (
                  <details style={{
                    background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                    borderRadius: 8, overflow: "hidden",
                  }}>
                    <summary style={{
                      padding: "14px 20px", cursor: "pointer", color: "#FAFAFA",
                      fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8,
                      fontFamily: "inherit",
                    }}>
                      <Zap className="w-4 h-4" style={{ color: "#C9A227" }} />
                      Deal Summary
                    </summary>
                    <div style={{
                      padding: "0 20px 16px", color: "rgba(250,250,250,0.55)",
                      fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap",
                    }}>
                      {deliverables.deal_summary}
                    </div>
                  </details>
                )}

                {/* Plain English Guide */}
                {deliverables.plain_english_guide && (
                  <details style={{
                    background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                    borderRadius: 8, overflow: "hidden",
                  }}>
                    <summary style={{
                      padding: "14px 20px", cursor: "pointer", color: "#FAFAFA",
                      fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8,
                      fontFamily: "inherit",
                    }}>
                      <FileText className="w-4 h-4" style={{ color: "#C9A227" }} />
                      Plain English Guide
                    </summary>
                    <div style={{
                      padding: "0 20px 16px", color: "rgba(250,250,250,0.55)",
                      fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap",
                    }}>
                      {deliverables.plain_english_guide}
                    </div>
                  </details>
                )}

                {/* Negotiation Notes */}
                {deliverables.negotiation_notes && (
                  <details style={{
                    background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                    borderRadius: 8, overflow: "hidden",
                  }}>
                    <summary style={{
                      padding: "14px 20px", cursor: "pointer", color: "#FAFAFA",
                      fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8,
                      fontFamily: "inherit",
                    }}>
                      <Sparkles className="w-4 h-4" style={{ color: "#C9A227" }} />
                      Negotiation Notes
                    </summary>
                    <div style={{
                      padding: "0 20px 16px", color: "rgba(250,250,250,0.55)",
                      fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap",
                    }}>
                      {deliverables.negotiation_notes}
                    </div>
                  </details>
                )}

                {/* Assumptions */}
                {deliverables.assumptions && deliverables.assumptions.length > 0 && (
                  <details style={{
                    background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                    borderRadius: 8, overflow: "hidden",
                  }}>
                    <summary style={{
                      padding: "14px 20px", cursor: "pointer", color: "#FAFAFA",
                      fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8,
                      fontFamily: "inherit",
                    }}>
                      <AlertCircle className="w-4 h-4" style={{ color: "#C9A227" }} />
                      Assumptions Made
                    </summary>
                    <div style={{
                      padding: "0 20px 16px", color: "rgba(250,250,250,0.55)",
                      fontSize: 12, lineHeight: 1.7,
                    }}>
                      <ul style={{ paddingLeft: 18, margin: 0 }}>
                        {deliverables.assumptions.map((a, i) => (
                          <li key={i} style={{ marginBottom: 4 }}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </details>
                )}

                {/* Attorney Notice */}
                {deliverables.attorney_notice && (
                  <div style={{
                    background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.15)",
                    borderRadius: 8, padding: "14px 20px",
                    display: "flex", alignItems: "flex-start", gap: 10,
                  }}>
                    <Shield className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "#EF4444" }} />
                    <p style={{ color: "rgba(250,250,250,0.45)", fontSize: 11, lineHeight: 1.6, margin: 0 }}>
                      {deliverables.attorney_notice}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Contract Preview */}
            <div style={{
              background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 12, padding: "32px 36px",
            }}>
              <div className="flex items-center gap-2 mb-6 pb-4 border-b border-white/8">
                <Shield className="w-4 h-4" style={{ color: "#C9A227" }} />
                <span className="text-[11px] font-bold tracking-[0.08em] uppercase" style={{ color: "rgba(250,250,250,0.3)", fontFamily: "var(--font-mono)" }}>
                  Contract Preview
                </span>
                {usedModel && (
                  <span className="text-[10px] ml-auto" style={{ color: "rgba(250,250,250,0.2)" }}>
                    via {usedModel}
                  </span>
                )}
              </div>
              <pre style={{
                fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.8,
                color: "rgba(250,250,250,0.6)", whiteSpace: "pre-wrap",
                background: "transparent", padding: 0, margin: 0,
                maxHeight: 600, overflowY: "auto",
              }}>
                {generatedContent || streamingContent}
              </pre>
            </div>

            {/* Next steps */}
            <div style={{
              display: "flex", justifyContent: "center", gap: 12, marginTop: 24, flexWrap: "wrap",
            }}>
              <Link href="/generate">
                <button style={{
                  background: "transparent", color: "#C9A227",
                  border: "1px solid rgba(201,162,39,0.3)", borderRadius: 8,
                  padding: "10px 20px", fontSize: 13, fontWeight: 600,
                  cursor: "pointer", fontFamily: "inherit",
                }}>
                  Generate Another
                </button>
              </Link>
              <Link href="/">
                <button style={{
                  background: "transparent", color: "rgba(250,250,250,0.4)",
                  border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8,
                  padding: "10px 20px", fontSize: 13, fontWeight: 600,
                  cursor: "pointer", fontFamily: "inherit",
                }}>
                  Back to Dashboard
                </button>
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}