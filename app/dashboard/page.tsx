"use client"

import React, { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Loader2,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react"
import { Header } from "@/components/header"
import { StripePortalButton } from "@/components/stripe-portal-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useFirebase, type ContractArsenalDefaults } from "@/lib/firebase/provider"
import {
  deleteSavedContract,
  deleteSignatureEnvelope,
  listUserContracts,
  listUserSignatureRequests,
  type SavedContractRecord,
  type SignatureRequestRecord,
} from "@/lib/firebase/contracts-repo"
import { downloadContractPdf } from "@/lib/esign/pdf-export"
import { authHeaders, ensurePaid } from "@/lib/billing/client"
import { SendSignatureModal } from "@/components/send-signature-modal"

type DashboardTab = "contracts" | "signatures" | "arsenal"

export default function DashboardPage() {
  const { user, profile, authReady, signInWithGoogle, saveProfile } = useFirebase()

  const [activeTab, setActiveTab] = useState<DashboardTab>("contracts")
  const [contracts, setContracts] = useState<SavedContractRecord[]>([])
  const [envelopes, setEnvelopes] = useState<SignatureRequestRecord[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [viewingContract, setViewingContract] = useState<SavedContractRecord | null>(null)
  const [sendingContract, setSendingContract] = useState<SavedContractRecord | null>(null)
  const [copiedToken, setCopiedToken] = useState<string | null>(null)

  // Contract Arsenal form state
  const [stageName, setStageName] = useState("")
  const [artistType, setArtistType] = useState("Independent Artist")
  const [arsenal, setArsenal] = useState<ContractArsenalDefaults>({})
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null)

  useEffect(() => {
    if (profile) {
      setStageName(profile.stageName || profile.displayName || "")
      setArtistType(profile.artistType || "Independent Artist")
      setArsenal({
        contactEmail: profile.email || "",
        ...(profile.contractDefaults || {}),
      })
    }
  }, [profile])

  const updateArsenal = (key: keyof ContractArsenalDefaults, value: string) => {
    setArsenal((prev) => ({ ...prev, [key]: value }))
  }

  const loadVault = useCallback(async () => {
    if (!user) return
    setLoadingData(true)
    setLoadError(null)
    try {
      const [cList, eList] = await Promise.all([
        listUserContracts(user.uid),
        listUserSignatureRequests(user.uid),
      ])
      setContracts(cList)
      setEnvelopes(eList)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load your Firestore vault.")
    } finally {
      setLoadingData(false)
    }
  }, [user])

  useEffect(() => {
    if (authReady && user) {
      loadVault()
    }
  }, [authReady, user, loadVault])

  const handleDeleteContract = async (id: string) => {
    await deleteSavedContract(id)
    setContracts((prev) => prev.filter((c) => c.id !== id))
  }

  const handleDeleteEnvelope = async (token: string) => {
    await deleteSignatureEnvelope(token)
    setEnvelopes((prev) => prev.filter((e) => e.token !== token))
  }

  const handleDownloadDocx = async (contract: SavedContractRecord) => {
    if (!(await ensurePaid(contract.templateSlug || contract.id))) return
    const res = await fetch("/api/agent/render", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders()) },
      body: JSON.stringify({
        contract_key: contract.templateSlug || contract.id,
        title: contract.title,
        contract_content: contract.content,
      }),
    })
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${contract.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80)}.docx`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleCopySignUrl = async (token: string) => {
    const url = `${window.location.origin}/sign/${token}`
    await navigator.clipboard.writeText(url)
    setCopiedToken(token)
    setTimeout(() => setCopiedToken(null), 2000)
  }

  const handleArsenalSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    setProfileSavedMsg(null)
    try {
      await saveProfile({
        displayName: stageName.trim() || "Artist",
        stageName: stageName.trim() || "Artist",
        artistType: artistType.trim(),
        contractDefaults: {
          ...arsenal,
          onboardingCompleted: true,
        },
      })
      setProfileSavedMsg("Contract Arsenal saved — all 30 templates will auto-brand with these details.")
    } finally {
      setSavingProfile(false)
    }
  }

  const pendingSignatures = envelopes.filter((e) => e.status !== "completed").length
  const completedDeals = envelopes.filter((e) => e.status === "completed").length
  const hasArsenalConfigured = Boolean(
    profile?.contractDefaults?.businessName ||
      profile?.contractDefaults?.legalName ||
      profile?.contractDefaults?.defaultBookingFee ||
      profile?.contractDefaults?.businessAddress,
  )

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {!authReady ? (
          <div className="py-24 flex items-center justify-center gap-3 text-white/55">
            <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
            <span>Loading your vault...</span>
          </div>
        ) : !user ? (
          <div className="max-w-lg mx-auto py-20 text-center space-y-5 rounded-lg border border-white/10 bg-[#0A0A0A] p-8">
            <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
              Cloud Contract Vault
            </p>
            <h1 className="font-serif text-3xl font-bold text-white">
              Sign In to Manage Your Deals
            </h1>
            <p className="text-sm text-white/60 leading-relaxed">
              Sign in with Google to save your Contract Arsenal, store drafted agreements, track electronic signatures, and download executed PDFs.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button
                type="button"
                onClick={() => signInWithGoogle()}
                className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
              >
                Continue with Google
              </Button>
              <Button
                asChild
                variant="outline"
                className="border-white/15 bg-transparent text-white hover:bg-white/10"
              >
                <Link href="/generate">Open Contract Agent</Link>
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/10">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                  ArtispreneurContracts Cloud Vault
                </p>
                <h1 className="font-serif text-3xl sm:text-4xl font-bold text-white mt-1">
                  {profile?.contractDefaults?.businessName ||
                    profile?.stageName ||
                    profile?.displayName ||
                    user.displayName ||
                    "Artist Vault"}
                </h1>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Button
                  asChild
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs h-10"
                >
                  <Link href="/generate">
                    <Plus className="h-4 w-4 mr-1.5" />
                    New Contract
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="border-white/15 bg-transparent text-white hover:bg-white/10 text-xs h-10"
                >
                  <Link href="/auth/sign-up">Guided Arsenal Setup</Link>
                </Button>
                <StripePortalButton />
              </div>
            </div>

            {!hasArsenalConfigured && (
              <div className="rounded-lg border border-[#C9A227]/35 bg-[#C9A227]/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Auto-brand all 30 templates with your Contract Arsenal
                  </p>
                  <p className="text-xs text-white/60 mt-0.5">
                    Add your legal name, LLC/brand, address, booking rates, and standard terms once — every section is skippable.
                  </p>
                </div>
                <Button
                  asChild
                  size="sm"
                  className="bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold shrink-0"
                >
                  <Link href="/auth/sign-up">Set Up Arsenal</Link>
                </Button>
              </div>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5">
                <p className="text-xs uppercase tracking-wider text-white/45">Saved Contracts</p>
                <p className="font-serif text-3xl font-bold text-white mt-2 tabular-nums">
                  {contracts.length}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5">
                <p className="text-xs uppercase tracking-wider text-white/45">Pending Signatures</p>
                <p className="font-serif text-3xl font-bold text-[#C9A227] mt-2 tabular-nums">
                  {pendingSignatures}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5">
                <p className="text-xs uppercase tracking-wider text-white/45">Completed Deals</p>
                <p className="font-serif text-3xl font-bold text-emerald-400 mt-2 tabular-nums">
                  {completedDeals}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5">
                <p className="text-xs uppercase tracking-wider text-white/45">Arsenal Templates</p>
                <p className="font-serif text-3xl font-bold text-white mt-2 tabular-nums">30</p>
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "contracts", label: `My Contracts (${contracts.length})`, icon: FileText },
                  { id: "signatures", label: `Signature Requests (${envelopes.length})`, icon: Send },
                  { id: "arsenal", label: "Contract Arsenal & Branding", icon: SlidersHorizontal },
                ] as const
              ).map((t) => {
                const Icon = t.icon
                const active = activeTab === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
                      active
                        ? "bg-[#C9A227] text-black border-[#C9A227] font-semibold"
                        : "bg-[#0A0A0A] text-white/65 border-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </button>
                )
              })}
            </div>

            {loadError && (
              <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                {loadError}
              </div>
            )}

            {/* MY CONTRACTS */}
            {activeTab === "contracts" && (
              <div>
                {loadingData ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-white/55">
                    <Loader2 className="h-5 w-5 animate-spin text-[#C9A227]" />
                    Loading saved contracts...
                  </div>
                ) : contracts.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-[#0A0A0A] py-16 text-center space-y-4">
                    <FileText className="h-9 w-9 text-white/30 mx-auto" />
                    <h2 className="font-serif text-xl font-bold text-white">Your Vault Is Empty</h2>
                    <p className="text-sm text-white/55 max-w-md mx-auto">
                      Assemble any of our 30 music contracts in the Contract Agent and save it here for permanent cloud storage and one-click e-signing.
                    </p>
                    <Button asChild className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold">
                      <Link href="/generate">Draft Your First Contract</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {contracts.map((contract) => (
                      <div
                        key={contract.id}
                        className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider">
                            <span className="text-[#C9A227] font-semibold">{contract.category}</span>
                            <span className="text-white/50 font-mono">{contract.status}</span>
                          </div>
                          <h3 className="font-serif text-lg font-bold text-white mt-1">
                            {contract.title}
                          </h3>
                          <p className="text-xs text-white/45 mt-1 line-clamp-2">
                            {contract.content.slice(0, 180)}...
                          </p>
                        </div>

                        <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={async () => {
                              if (await ensurePaid(contract.templateSlug || contract.id)) setSendingContract(contract)
                            }}
                            className="h-8 bg-[#CC0000] hover:bg-[#b30000] text-white text-xs font-semibold"
                          >
                            <Send className="h-3.5 w-3.5 mr-1.5" />
                            Send to Sign
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setViewingContract(contract)}
                            className="h-8 border-white/15 bg-transparent text-white text-xs"
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            View
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (!(await ensurePaid(contract.templateSlug || contract.id))) return
                              await downloadContractPdf({ title: contract.title, content: contract.content })
                            }}
                            className="h-8 border-white/15 bg-transparent text-white text-xs"
                          >
                            <Download className="h-3.5 w-3.5 mr-1" />
                            PDF
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadDocx(contract)}
                            className="h-8 border-white/15 bg-transparent text-white text-xs"
                          >
                            <FileDown className="h-3.5 w-3.5 mr-1" />
                            DOCX
                          </Button>
                          <button
                            type="button"
                            onClick={() => handleDeleteContract(contract.id)}
                            className="ml-auto p-1.5 text-white/35 hover:text-red-400"
                            aria-label="Delete contract"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SIGNATURE REQUESTS */}
            {activeTab === "signatures" && (
              <div>
                {envelopes.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-[#0A0A0A] py-16 text-center space-y-4">
                    <Send className="h-9 w-9 text-white/30 mx-auto" />
                    <h2 className="font-serif text-xl font-bold text-white">
                      No Signature Requests Yet
                    </h2>
                    <p className="text-sm text-white/55 max-w-md mx-auto">
                      Send any drafted contract via Built-In E-Sign, Documenso, or OpenSign to track execution progress and download sealed PDFs.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {envelopes.map((env) => {
                      const signedCount = env.signers.filter((s) => s.status === "signed").length
                      const isDone = env.status === "completed"
                      return (
                        <div
                          key={env.token}
                          className="rounded-lg border border-white/10 bg-[#0A0A0A] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              {isDone ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Completed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#C9A227] font-semibold">
                                  <Clock className="h-3.5 w-3.5" />
                                  {signedCount} / {env.signers.length} Signed
                                </span>
                              )}
                              <span className="text-white/40 uppercase font-mono text-[11px]">
                                via {env.provider}
                              </span>
                            </div>
                            <h3 className="font-serif text-lg font-bold text-white">
                              {env.contractTitle}
                            </h3>
                            <p className="text-xs text-white/50">
                              Parties:{" "}
                              {env.signers
                                .map((s) => `${s.name} (${s.status})`)
                                .join(" · ")}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopySignUrl(env.token)}
                              className="h-9 border-white/15 bg-transparent text-white text-xs"
                            >
                              {copiedToken === env.token ? (
                                <>
                                  <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                                  Copied Link
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                                  Copy Link
                                </>
                              )}
                            </Button>
                            <Button
                              asChild
                              size="sm"
                              className="h-9 bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold text-xs"
                            >
                              <Link href={`/sign/${env.token}`}>
                                Signing Room
                                <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
                              </Link>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                downloadContractPdf({
                                  title: env.contractTitle,
                                  content: env.contractContent,
                                  contentHash: env.contentHash,
                                  signers: env.signers,
                                  auditLog: env.auditLog,
                                })
                              }
                              className="h-9 border-white/15 bg-transparent text-white text-xs"
                            >
                              <Download className="h-3.5 w-3.5 mr-1" />
                              PDF
                            </Button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEnvelope(env.token)}
                              className="p-2 text-white/35 hover:text-red-400"
                              aria-label="Delete signature request"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* CONTRACT ARSENAL EDITOR */}
            {activeTab === "arsenal" && (
              <form
                onSubmit={handleArsenalSave}
                className="max-w-3xl rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-6"
              >
                <div>
                  <h2 className="font-serif text-2xl font-bold text-white">
                    Contract Arsenal & Auto-Branding
                  </h2>
                  <p className="text-xs text-white/55 mt-1">
                    Every detail you enter below automatically pre-fills and brands all 30 templates in the Contract Agent. Leave any field blank to skip it.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Artist / Stage Name</label>
                    <Input
                      value={stageName}
                      onChange={(e) => setStageName(e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Full Legal Name</label>
                    <Input
                      value={arsenal.legalName || ""}
                      onChange={(e) => updateArsenal("legalName", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Business / LLC / Label Name</label>
                    <Input
                      value={arsenal.businessName || ""}
                      onChange={(e) => updateArsenal("businessName", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">PRO Affiliation</label>
                    <Input
                      value={arsenal.proAffiliation || ""}
                      onChange={(e) => updateArsenal("proAffiliation", e.target.value)}
                      placeholder="ASCAP, BMI, SESAC..."
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs text-white/60">Legal Street Address</label>
                    <Input
                      value={arsenal.businessAddress || ""}
                      onChange={(e) => updateArsenal("businessAddress", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">City, State & ZIP</label>
                    <Input
                      value={arsenal.cityStateZip || ""}
                      onChange={(e) => updateArsenal("cityStateZip", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Phone</label>
                    <Input
                      value={arsenal.phone || ""}
                      onChange={(e) => updateArsenal("phone", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Contract Contact Email</label>
                    <Input
                      type="email"
                      value={arsenal.contactEmail || ""}
                      onChange={(e) => updateArsenal("contactEmail", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Website / Social</label>
                    <Input
                      value={arsenal.website || ""}
                      onChange={(e) => updateArsenal("website", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Default Show / Booking Fee</label>
                    <Input
                      value={arsenal.defaultBookingFee || ""}
                      onChange={(e) => updateArsenal("defaultBookingFee", e.target.value)}
                      placeholder="$2,500"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Default Deposit %</label>
                    <Input
                      value={arsenal.defaultDepositPercent || ""}
                      onChange={(e) => updateArsenal("defaultDepositPercent", e.target.value)}
                      placeholder="50%"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Beat Lease Rate</label>
                    <Input
                      value={arsenal.defaultBeatLeaseFee || ""}
                      onChange={(e) => updateArsenal("defaultBeatLeaseFee", e.target.value)}
                      placeholder="$49"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Exclusive Buyout Fee</label>
                    <Input
                      value={arsenal.defaultExclusiveFee || ""}
                      onChange={(e) => updateArsenal("defaultExclusiveFee", e.target.value)}
                      placeholder="$1,500"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Default Royalty / Split Terms</label>
                    <Input
                      value={arsenal.defaultRoyaltySplit || ""}
                      onChange={(e) => updateArsenal("defaultRoyaltySplit", e.target.value)}
                      placeholder="50% Publishing / 3% Master Points"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-white/60">Governing Law State</label>
                    <Input
                      value={arsenal.defaultState || ""}
                      onChange={(e) => updateArsenal("defaultState", e.target.value)}
                      placeholder="California"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs text-white/60">Brand Header Tagline</label>
                    <Input
                      value={arsenal.brandTagline || ""}
                      onChange={(e) => updateArsenal("brandTagline", e.target.value)}
                      placeholder="Official Agreement — Midnight Sound LLC"
                      className="bg-[#050505] border-white/15 text-white h-10"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs text-white/60">Default Payment Terms</label>
                    <Textarea
                      rows={2}
                      value={arsenal.defaultPaymentTerms || ""}
                      onChange={(e) => updateArsenal("defaultPaymentTerms", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white text-sm"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs text-white/60">Default Cancellation Terms</label>
                    <Textarea
                      rows={2}
                      value={arsenal.defaultCancellationNotice || ""}
                      onChange={(e) => updateArsenal("defaultCancellationNotice", e.target.value)}
                      className="bg-[#050505] border-white/15 text-white text-sm"
                    />
                  </div>
                </div>

                {profileSavedMsg && (
                  <p className="text-xs text-emerald-400">{profileSavedMsg}</p>
                )}

                <Button
                  type="submit"
                  disabled={savingProfile}
                  className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                >
                  {savingProfile ? "Saving Arsenal..." : "Save Contract Arsenal"}
                </Button>
              </form>
            )}
          </>
        )}
      </main>

      {/* Contract Viewer Modal */}
      {viewingContract && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-lg border border-white/12 bg-[#0A0A0A] overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold">
                  {viewingContract.category}
                </p>
                <h3 className="font-serif text-xl font-bold text-white">
                  {viewingContract.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingContract(null)}
                className="p-1.5 text-white/50 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 whitespace-pre-wrap font-serif text-sm leading-relaxed text-white/85">
              {viewingContract.content}
            </div>
          </div>
        </div>
      )}

      {sendingContract && (
        <SendSignatureModal
          open={Boolean(sendingContract)}
          onClose={() => setSendingContract(null)}
          contractTitle={sendingContract.title}
          contractContent={sendingContract.content}
          contractId={sendingContract.id}
          onSent={() => loadVault()}
        />
      )}
    </div>
  )
}
