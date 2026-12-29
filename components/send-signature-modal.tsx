"use client"

import { authHeaders } from "@/lib/billing/client"
import React, { useEffect, useState } from "react"
import Link from "next/link"
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useFirebase } from "@/lib/firebase/provider"
import {
  createSignatureEnvelope,
  updateSavedContractStatus,
  type SignatureRequestRecord,
} from "@/lib/firebase/contracts-repo"

interface SendSignatureModalProps {
  open: boolean
  onClose: () => void
  contractTitle: string
  contractContent: string
  contractId?: string
  defaultParties?: string[]
  onSent?: (envelope: SignatureRequestRecord) => void
}

interface SignerDraft {
  name: string
  email: string
  role: string
}

export function SendSignatureModal({
  open,
  onClose,
  contractTitle,
  contractContent,
  contractId,
  defaultParties,
  onSent,
}: SendSignatureModalProps) {
  const { user, profile, signInWithGoogle } = useFirebase()
  const [selfHostedOpenSignReady, setSelfHostedOpenSignReady] = useState(false)
  const [useSelfHostedOpenSign, setUseSelfHostedOpenSign] = useState(false)
  const [signers, setSigners] = useState<SignerDraft[]>([
    { name: "", email: "", role: defaultParties?.[0] || "Artist" },
    { name: "", email: "", role: defaultParties?.[1] || "Counterparty" },
  ])
  const [note, setNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdEnvelope, setCreatedEnvelope] = useState<SignatureRequestRecord | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setCreatedEnvelope(null)
    setUseSelfHostedOpenSign(false)
    fetch("/api/signatures/send")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.status?.opensign) {
          setSelfHostedOpenSignReady(true)
        }
      })
      .catch(() => {})
  }, [open])

  useEffect(() => {
    if (open && user && signers[0] && !signers[0].name && !signers[0].email) {
      setSigners((prev) =>
        prev.map((s, idx) =>
          idx === 0
            ? {
                ...s,
                name: profile?.stageName || profile?.displayName || user.displayName || "",
                email: profile?.contractDefaults?.contactEmail || user.email || "",
              }
            : s,
        ),
      )
    }
  }, [open, user, profile, signers])

  if (!open) return null

  const updateSigner = (index: number, key: keyof SignerDraft, value: string) => {
    setSigners((prev) => prev.map((s, i) => (i === index ? { ...s, [key]: value } : s)))
  }

  const addSigner = () => {
    if (signers.length >= 8) return
    setSigners((prev) => [...prev, { name: "", email: "", role: "Party" }])
  }

  const removeSigner = (index: number) => {
    if (signers.length <= 1) return
    setSigners((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!user) {
      setError("Please sign in with Google first to create a tracked signature envelope.")
      return
    }

    const validSigners = signers
      .map((s) => ({
        name: s.name.trim(),
        email: s.email.trim(),
        role: s.role.trim() || "Party",
      }))
      .filter((s) => s.name && s.email.includes("@"))

    if (validSigners.length === 0) {
      setError("Add at least one recipient with a name and valid email address.")
      return
    }

    setSubmitting(true)
    try {
      const senderName =
        profile?.contractDefaults?.businessName ||
        profile?.stageName ||
        profile?.displayName ||
        user.displayName ||
        "ArtispreneurContracts Member"

      const chosenProvider: "native" | "opensign" =
        useSelfHostedOpenSign && selfHostedOpenSignReady ? "opensign" : "native"

      let externalDocumentId: string | undefined
      let externalSignUrl: string | undefined

      if (chosenProvider === "opensign") {
        const extRes = await fetch("/api/signatures/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await authHeaders()) },
          body: JSON.stringify({
            provider: "opensign",
            contractTitle,
            contractContent,
            senderName,
            note,
            signers: validSigners,
          }),
        })
        const extData = await extRes.json()
        if (!extRes.ok) {
          throw new Error(extData.error || "Failed to send via self-hosted OpenSign.")
        }
        externalDocumentId = extData.externalDocumentId
        externalSignUrl = extData.externalSignUrl
      }

      const envelope = await createSignatureEnvelope({
        contractId,
        contractTitle,
        contractContent,
        senderName,
        senderEmail: user.email || undefined,
        note: note.trim() || undefined,
        provider: chosenProvider,
        externalDocumentId,
        externalSignUrl,
        signers: validSigners,
      })

      if (chosenProvider === "native") {
        const origin = typeof window !== "undefined" ? window.location.origin : ""
        const signingUrl = `${origin}/sign/${envelope.token}`
        await fetch("/api/signatures/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await authHeaders()) },
          body: JSON.stringify({
            token: envelope.token,
            provider: "native",
            contractTitle,
            contractContent,
            senderName,
            note,
            signingUrl,
            signers: validSigners,
          }),
        }).catch(() => {})
      }

      if (contractId) {
        await updateSavedContractStatus(contractId, "sent").catch(() => {})
      }

      setCreatedEnvelope(envelope)
      onSent?.(envelope)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create signature envelope.")
    } finally {
      setSubmitting(false)
    }
  }

  const signingUrl =
    createdEnvelope && typeof window !== "undefined"
      ? createdEnvelope.externalSignUrl || `${window.location.origin}/sign/${createdEnvelope.token}`
      : ""

  const inviteText = createdEnvelope
    ? `Hi,\n\nPlease review and electronically sign "${createdEnvelope.contractTitle}" sent via ArtispreneurContracts:\n\n${signingUrl}\n${
        createdEnvelope.note ? `\nNote: ${createdEnvelope.note}\n` : ""
      }\nDocument SHA-256 Seal: ${createdEnvelope.contentHash.slice(0, 20)}...`
    : ""

  const mailtoHref = createdEnvelope
    ? `mailto:${encodeURIComponent(
        createdEnvelope.signers.map((s) => s.email).join(","),
      )}?subject=${encodeURIComponent(
        `Please sign: ${createdEnvelope.contractTitle}`,
      )}&body=${encodeURIComponent(inviteText)}`
    : "#"

  const copyLink = async () => {
    if (!signingUrl) return
    await navigator.clipboard.writeText(signingUrl)
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 2000)
  }

  const copyInvite = async () => {
    if (!inviteText) return
    await navigator.clipboard.writeText(inviteText)
    setCopiedInvite(true)
    setTimeout(() => setCopiedInvite(false), 2000)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-signature-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-white/12 bg-[#0A0A0A] shadow-2xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#C9A227] font-semibold">
              Built-In Internal E-Sign Engine · Zero API Key Required
            </p>
            <h2 id="send-signature-title" className="font-serif text-xl font-bold text-white mt-0.5">
              Send for Electronic Signature
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/5"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {createdEnvelope ? (
            <div className="space-y-5">
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Internal Signing Room Ready (100% Free & Sealed)
                  </p>
                  <p className="text-xs text-white/70 mt-1">
                    Share the link below via text, DM, or your own email app. Every signature is cryptographically hashed and embedded into the downloadable PDF certificate.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs uppercase tracking-wider text-white/55 font-medium">
                  Direct Signing Link
                </label>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={signingUrl}
                    className="bg-[#050505] border-white/15 text-white font-mono text-xs"
                  />
                  <Button
                    type="button"
                    onClick={copyLink}
                    variant="outline"
                    className="border-white/15 bg-transparent text-white hover:bg-white/10 shrink-0"
                  >
                    {copiedLink ? (
                      <Check className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-[11px] text-white/45 font-mono truncate">
                  SHA-256 Seal: {createdEnvelope.contentHash}
                </p>
              </div>

              {/* Zero-API-Key Sharing Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={copyInvite}
                  className="h-10 border-white/15 bg-[#050505] text-white hover:bg-white/10 text-xs"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                      Copied Invite Message
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 mr-1.5" />
                      Copy Text / Email Invite
                    </>
                  )}
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-10 border-white/15 bg-[#050505] text-white hover:bg-white/10 text-xs"
                >
                  <a href={mailtoHref}>
                    <Mail className="h-3.5 w-3.5 mr-1.5" />
                    Open in Your Email App
                  </a>
                </Button>
              </div>

              <div className="rounded-md border border-white/10 bg-[#050505] p-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/50">
                  Parties ({createdEnvelope.signers.length})
                </p>
                {createdEnvelope.signers.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.06] last:border-0"
                  >
                    <div>
                      <span className="text-white font-medium">{s.name}</span>
                      <span className="text-white/45 ml-2">{s.email}</span>
                    </div>
                    <span className="text-[#C9A227]">{s.role}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClose}
                  className="text-white/65 hover:text-white"
                >
                  Close
                </Button>
                <Button
                  asChild
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                >
                  <Link href={`/sign/${createdEnvelope.token}`}>
                    Open Signing Room
                    <ExternalLink className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </div>
          ) : !user ? (
            <div className="py-8 text-center space-y-4">
              <p className="text-sm text-white/75 max-w-md mx-auto">
                Sign in with Google to generate a free, tamper-evident signing link, track multi-party execution, and store the signed PDF in your cloud vault.
              </p>
              <Button
                type="button"
                onClick={() => signInWithGoogle()}
                className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
              >
                Continue with Google
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="rounded-md border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 flex items-start gap-3">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="text-white font-semibold">{contractTitle}</p>
                  <p className="text-white/55 mt-0.5">
                    Runs 100% internally using open-source PDF signing (`pdf-lib` + SHA-256 certificate + audit trail) — no paid third-party e-sign API key required.
                  </p>
                </div>
              </div>

              {/* Recipients */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs uppercase tracking-wider text-white/55 font-medium">
                    Signers & Parties
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={addSigner}
                    className="h-7 text-xs text-[#C9A227] hover:text-[#C9A227] hover:bg-[#C9A227]/10"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Add Signer
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {signers.map((signer, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-md border border-white/10 bg-[#050505] p-2.5"
                    >
                      <Input
                        value={signer.name}
                        onChange={(e) => updateSigner(idx, "name", e.target.value)}
                        placeholder="Full name"
                        className="sm:col-span-4 bg-transparent border-white/10 text-white text-sm h-9"
                        required
                      />
                      <Input
                        type="email"
                        value={signer.email}
                        onChange={(e) => updateSigner(idx, "email", e.target.value)}
                        placeholder="email@domain.com"
                        className="sm:col-span-4 bg-transparent border-white/10 text-white text-sm h-9"
                        required
                      />
                      <Input
                        value={signer.role}
                        onChange={(e) => updateSigner(idx, "role", e.target.value)}
                        placeholder="Role (e.g. Artist)"
                        className="sm:col-span-3 bg-transparent border-white/10 text-white text-sm h-9"
                      />
                      <div className="sm:col-span-1 flex justify-end">
                        {signers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSigner(idx)}
                            className="p-1.5 text-white/40 hover:text-red-400"
                            aria-label="Remove signer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wider text-white/55 font-medium">
                  Optional Note to Recipients
                </label>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a brief note about deadlines or review instructions..."
                  rows={2}
                  className="bg-[#050505] border-white/15 text-white text-sm"
                />
              </div>

              {selfHostedOpenSignReady && (
                <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSelfHostedOpenSign}
                    onChange={(e) => setUseSelfHostedOpenSign(e.target.checked)}
                    className="accent-[#C9A227]"
                  />
                  <span>Also mirror envelope to my self-hosted OpenSign GitHub instance</span>
                </label>
              )}

              {error && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClose}
                  className="text-white/60 hover:text-white"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating Signing Room...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      Create Free Signing Link
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
