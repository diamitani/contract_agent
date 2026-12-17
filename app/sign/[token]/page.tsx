"use client"

import React, { useCallback, useEffect, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Loader2,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { SignaturePad, type SignatureValue } from "@/components/signature-pad"
import {
  getSignatureEnvelopeByToken,
  recordSignerCompletion,
  type SignatureRequestRecord,
} from "@/lib/firebase/contracts-repo"
import { downloadContractPdf } from "@/lib/esign/pdf-export"

export default function PublicSigningPage() {
  const params = useParams<{ token: string }>()
  const token = params?.token || ""

  const [envelope, setEnvelope] = useState<SignatureRequestRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedSignerId, setSelectedSignerId] = useState<string>("")
  const [signature, setSignature] = useState<SignatureValue | null>(null)
  const [consentChecked, setConsentChecked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [justSignedName, setJustSignedName] = useState<string | null>(null)

  const loadEnvelope = useCallback(async () => {
    if (!token) {
      setError("Invalid signing link.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const data = await getSignatureEnvelopeByToken(token)
      if (!data) {
        setError("This signature request could not be found or has expired.")
      } else {
        setEnvelope(data)
        const firstPending = data.signers.find((s) => s.status === "pending")
        setSelectedSignerId(firstPending?.id || "")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load signature request.")
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    loadEnvelope()
  }, [loadEnvelope])

  const activeSigner = envelope?.signers.find((s) => s.id === selectedSignerId) || null
  const pendingSigners = envelope?.signers.filter((s) => s.status === "pending") || []
  const signedCount = envelope?.signers.filter((s) => s.status === "signed").length || 0

  const handleSign = async () => {
    if (!envelope || !activeSigner || !signature || !consentChecked) return
    setSubmitting(true)
    setError(null)
    try {
      const updated = await recordSignerCompletion({
        token: envelope.token,
        signerId: activeSigner.id,
        signatureType: signature.type,
        typedName: signature.typedName || activeSigner.name,
        signatureDataUrl: signature.dataUrl,
      })
      setEnvelope(updated)
      setJustSignedName(activeSigner.name)
      const nextPending = updated.signers.find((s) => s.status === "pending")
      setSelectedSignerId(nextPending?.id || "")
      setSignature(null)
      setConsentChecked(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record electronic signature.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!envelope) return
    setDownloading(true)
    try {
      await downloadContractPdf({
        title: envelope.contractTitle,
        content: envelope.contractContent,
        contentHash: envelope.contentHash,
        signers: envelope.signers,
        auditLog: envelope.auditLog,
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10">
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-white/55">
            <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
            <p className="text-sm">Loading secure signature room...</p>
          </div>
        ) : error && !envelope ? (
          <div className="max-w-lg mx-auto py-20 text-center space-y-4">
            <AlertTriangle className="h-10 w-10 text-[#C9A227] mx-auto" />
            <h1 className="font-serif text-2xl font-bold text-white">Signature Link Unavailable</h1>
            <p className="text-sm text-white/60">{error}</p>
            <Button asChild className="bg-[#CC0000] hover:bg-[#b30000] text-white">
              <Link href="/">Return to ArtispreneurContracts</Link>
            </Button>
          </div>
        ) : envelope ? (
          <div className="space-y-8">
            {/* Top summary bar */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
              <div className="flex items-start gap-3.5">
                <img
                  src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                  alt="Artispreneur"
                  className="h-11 w-11 object-contain shrink-0 mt-0.5"
                />
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                    ArtispreneurContracts · Electronic Execution
                  </p>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-1">
                    {envelope.contractTitle}
                  </h1>
                  <p className="text-sm text-white/55 mt-1">
                    Sent by <span className="text-white/85">{envelope.senderName}</span> ·{" "}
                    <span className="font-mono text-xs text-white/45">
                      SHA-256 {envelope.contentHash.slice(0, 16)}...
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloading}
                  variant="outline"
                  className="border-white/15 bg-transparent text-white hover:bg-white/10"
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Download PDF
                </Button>
              </div>
            </div>

            {justSignedName && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <p className="text-sm text-white">
                  Electronic signature recorded for <span className="font-semibold">{justSignedName}</span>. You can download the updated PDF with the execution certificate above.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Full Agreement Document */}
              <div className="lg:col-span-7 space-y-4">
                {envelope.note && (
                  <div className="rounded-md border border-[#C9A227]/30 bg-[#C9A227]/5 px-4 py-3 text-sm text-white/80">
                    <span className="text-xs uppercase tracking-wider text-[#C9A227] font-semibold block mb-1">
                      Note from {envelope.senderName}
                    </span>
                    {envelope.note}
                  </div>
                )}

                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] overflow-hidden">
                  <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between text-xs text-white/50">
                    <span>Full Agreement Text</span>
                    <span className="flex items-center gap-1.5 text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Integrity Sealed
                    </span>
                  </div>
                  <div className="p-6 max-h-[68vh] overflow-y-auto whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-white/85">
                    {envelope.contractContent}
                  </div>
                </div>
              </div>

              {/* Right: Parties & Signing Controls */}
              <div className="lg:col-span-5 space-y-6">
                {/* Party Execution Status */}
                <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-white/75">
                      Execution Status
                    </h2>
                    <span className="text-xs font-mono text-[#C9A227] tabular-nums">
                      {signedCount} / {envelope.signers.length} Signed
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {envelope.signers.map((signer) => {
                      const isSigned = signer.status === "signed"
                      return (
                        <div
                          key={signer.id}
                          className="rounded-md border border-white/[0.08] bg-[#050505] p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{signer.name}</p>
                            <p className="text-xs text-white/45 truncate">
                              {signer.role} · {signer.email}
                            </p>
                          </div>
                          {isSigned ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Signed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 shrink-0">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Signing Box or Completed Certificate */}
                {envelope.status === "completed" ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <FileCheck2 className="h-6 w-6 text-emerald-400" />
                      <h2 className="font-serif text-xl font-bold text-white">
                        Fully Executed
                      </h2>
                    </div>
                    <p className="text-sm text-white/75">
                      Every party has electronically signed this agreement. Download the finalized PDF to retain the complete contract and execution certificate.
                    </p>
                    <Button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={downloading}
                      className="w-full bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold"
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Download Executed PDF
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/12 bg-[#0A0A0A] p-5 space-y-5">
                    <div>
                      <h2 className="font-serif text-lg font-bold text-white">
                        Apply Electronic Signature
                      </h2>
                      <p className="text-xs text-white/55 mt-0.5">
                        Select your name below, review the full agreement, and apply your signature.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="signer-select"
                        className="text-xs uppercase tracking-wider text-white/55 font-medium"
                      >
                        Signing As
                      </label>
                      <select
                        id="signer-select"
                        value={selectedSignerId}
                        onChange={(e) => setSelectedSignerId(e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#050505] px-3 text-sm text-white"
                      >
                        {pendingSigners.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.role}) — {s.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <SignaturePad
                      defaultName={activeSigner?.name || ""}
                      onChange={setSignature}
                    />

                    <label className="flex items-start gap-2.5 text-xs text-white/70 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                        className="mt-0.5 accent-[#C9A227]"
                      />
                      <span>
                        I have reviewed this entire agreement and agree that my electronic signature is legally binding under the U.S. ESIGN Act and UETA.
                      </span>
                    </label>

                    {error && (
                      <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-3 py-2">
                        {error}
                      </p>
                    )}

                    <Button
                      type="button"
                      disabled={!activeSigner || !signature || !consentChecked || submitting}
                      onClick={handleSign}
                      className="w-full h-11 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Recording Signature...
                        </>
                      ) : (
                        "Adopt & Sign Agreement"
                      )}
                    </Button>
                  </div>
                )}

                {/* Audit Trail */}
                {envelope.auditLog?.length > 0 && (
                  <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5 space-y-3">
                    <h3 className="text-xs uppercase tracking-wider text-white/55 font-semibold">
                      Audit Trail
                    </h3>
                    <div className="space-y-2">
                      {envelope.auditLog.map((entry, idx) => (
                        <div
                          key={idx}
                          className="text-xs text-white/60 border-l-2 border-[#C9A227]/40 pl-3 py-0.5"
                        >
                          <p className="text-white/85 font-medium">{entry.details || entry.action}</p>
                          <p className="text-[11px] text-white/45 font-mono">
                            {entry.actor} · {new Date(entry.timestamp).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  )
}
