"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  DollarSign,
  Loader2,
  MapPin,
  Scale,
  SkipForward,
} from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useFirebase, type ContractArsenalDefaults } from "@/lib/firebase/provider"

const ARTIST_ROLES = [
  "Independent Artist",
  "Producer / Beatmaker",
  "Songwriter",
  "Artist Manager",
  "Record Label / Executive",
  "DJ / Live Performer",
]

const PRO_OPTIONS = ["", "ASCAP", "BMI", "SESAC", "GMR", "SOCAN", "PRS", "None yet"]

const STEPS = [
  {
    id: 1,
    title: "Legal & Brand Identity",
    subtitle: "Used as your party name and header across all 30 contracts.",
    icon: Building2,
  },
  {
    id: 2,
    title: "Address & Contact Info",
    subtitle: "Auto-fills notice blocks, legal addresses, and contact lines.",
    icon: MapPin,
  },
  {
    id: 3,
    title: "Default Pricing & Splits",
    subtitle: "Pre-loads your standard booking fees, beat rates, and deposit terms.",
    icon: DollarSign,
  },
  {
    id: 4,
    title: "Standard Terms & Branding",
    subtitle: "Sets your governing state, cancellation rules, and agreement header.",
    icon: Scale,
  },
] as const

export default function SignUpArsenalOnboardingPage() {
  const router = useRouter()
  const { user, profile, signInWithGoogle, saveProfile } = useFirebase()

  const [step, setStep] = useState(1)
  const [stageName, setStageName] = useState("")
  const [artistType, setArtistType] = useState("Independent Artist")
  const [defaults, setDefaults] = useState<ContractArsenalDefaults>({
    legalName: "",
    businessName: "",
    proAffiliation: "",
    businessAddress: "",
    cityStateZip: "",
    phone: "",
    contactEmail: "",
    website: "",
    defaultBookingFee: "",
    defaultBeatLeaseFee: "",
    defaultExclusiveFee: "",
    defaultRoyaltySplit: "",
    defaultDepositPercent: "50%",
    defaultState: "",
    defaultPaymentTerms: "50% non-refundable deposit upon signing; balance due prior to performance or final master delivery.",
    defaultCancellationNotice: "14 days written notice required; deposits remain non-refundable.",
    brandTagline: "",
  })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!profile && !user) return
    setStageName((prev) => prev || profile?.stageName || profile?.displayName || user?.displayName || "")
    if (profile?.artistType) setArtistType(profile.artistType)
    if (profile?.contractDefaults) {
      setDefaults((prev) => ({
        ...prev,
        ...profile.contractDefaults,
        contactEmail: profile.contractDefaults?.contactEmail || user?.email || prev.contactEmail || "",
      }))
    } else if (user?.email) {
      setDefaults((prev) => ({ ...prev, contactEmail: prev.contactEmail || user.email || "" }))
    }
  }, [profile, user])

  const updateField = (key: keyof ContractArsenalDefaults, value: string) => {
    setDefaults((prev) => ({ ...prev, [key]: value }))
  }

  const handleGoogleConnect = async () => {
    setError(null)
    setLoading(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.")
    } finally {
      setLoading(false)
    }
  }

  const persistAndFinish = async (markComplete: boolean) => {
    setError(null)
    setLoading(true)
    try {
      const resolvedName =
        stageName.trim() || defaults.businessName?.trim() || defaults.legalName?.trim() || user?.displayName || "Artist"
      await saveProfile({
        displayName: resolvedName,
        stageName: resolvedName,
        artistType,
        contractDefaults: {
          ...defaults,
          onboardingCompleted: markComplete,
        },
      })
      router.push("/dashboard")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your Contract Arsenal.")
    } finally {
      setLoading(false)
    }
  }

  const handleNextStep = () => {
    if (step < STEPS.length) {
      setStep((s) => s + 1)
    } else {
      persistAndFinish(true)
    }
  }

  const currentStep = STEPS[step - 1]
  const StepIcon = currentStep.icon

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-2xl rounded-lg border border-white/12 bg-[#0A0A0A] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <img
                src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                alt="Artispreneur"
                className="h-11 w-11 object-contain shrink-0 mt-0.5"
              />
              <div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#C9A227] font-semibold">
                  ArtispreneurContracts · Contract Arsenal Setup
                </p>
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-1">
                  {user ? "Brand Your 30-Contract Arsenal" : "Create Your Contract Arsenal"}
                </h1>
                <p className="text-xs sm:text-sm text-white/55 mt-1">
                  {user
                    ? "Every section is optional and skippable. Anything you fill in automatically populates your contract templates."
                    : "Sign in with Google, then optionally add your legal info, rates, and terms so every contract auto-brands for you."}
                </p>
              </div>
            </div>
            {user && (
              <button
                type="button"
                onClick={() => persistAndFinish(true)}
                className="text-xs text-white/50 hover:text-white whitespace-nowrap shrink-0 underline underline-offset-4"
              >
                Skip all & open vault
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          {!user ? (
            <div className="space-y-4 pt-2">
              <Button
                type="button"
                disabled={loading}
                onClick={handleGoogleConnect}
                className="w-full h-12 bg-white hover:bg-white/90 text-black font-semibold text-sm flex items-center justify-center gap-3"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Continue with Google
              </Button>
              <p className="text-center text-xs text-white/50">
                Already set up?{" "}
                <Link href="/auth/sign-in" className="text-[#C9A227] hover:underline font-medium">
                  Sign in directly
                </Link>
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Tiered Step Indicator */}
              <div className="grid grid-cols-4 gap-2">
                {STEPS.map((s) => {
                  const active = s.id === step
                  const done = s.id < step
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStep(s.id)}
                      className={`text-left rounded-md border px-3 py-2 transition-colors ${
                        active
                          ? "border-[#C9A227] bg-[#C9A227]/10"
                          : done
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-white/10 bg-[#050505] hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase text-white/50">
                          Tier {s.id}
                        </span>
                        {done && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                      </div>
                      <p className="text-[11px] font-medium text-white truncate mt-0.5">
                        {s.title}
                      </p>
                    </button>
                  )
                })}
              </div>

              {/* Active Tier Form */}
              <div className="rounded-lg border border-white/10 bg-[#050505] p-5 space-y-5">
                <div className="flex items-start gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="h-9 w-9 rounded-md border border-[#C9A227]/30 bg-[#C9A227]/10 flex items-center justify-center shrink-0">
                    <StepIcon className="h-4 w-4 text-[#C9A227]" />
                  </div>
                  <div>
                    <h2 className="font-serif text-lg font-bold text-white">
                      {currentStep.title}
                    </h2>
                    <p className="text-xs text-white/50 mt-0.5">{currentStep.subtitle}</p>
                  </div>
                </div>

                {step === 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Artist / Stage Name</label>
                      <Input
                        value={stageName}
                        onChange={(e) => setStageName(e.target.value)}
                        placeholder="e.g. Nova Reign"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Full Legal Name</label>
                      <Input
                        value={defaults.legalName || ""}
                        onChange={(e) => updateField("legalName", e.target.value)}
                        placeholder="e.g. Jordan Marcus Taylor"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs text-white/65">Business / LLC / Label Name</label>
                      <Input
                        value={defaults.businessName || ""}
                        onChange={(e) => updateField("businessName", e.target.value)}
                        placeholder="e.g. Midnight Sound Entertainment LLC"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Primary Contract Role</label>
                      <select
                        value={artistType}
                        onChange={(e) => setArtistType(e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#0A0A0A] px-3 text-sm text-white"
                      >
                        {ARTIST_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">PRO Affiliation (for Split Sheets)</label>
                      <select
                        value={defaults.proAffiliation || ""}
                        onChange={(e) => updateField("proAffiliation", e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#0A0A0A] px-3 text-sm text-white"
                      >
                        {PRO_OPTIONS.map((p) => (
                          <option key={p || "none"} value={p}>
                            {p || "Select PRO (optional)"}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs text-white/65">Mailing / Legal Notice Address</label>
                      <Input
                        value={defaults.businessAddress || ""}
                        onChange={(e) => updateField("businessAddress", e.target.value)}
                        placeholder="e.g. 1240 Sunset Blvd, Suite 400"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">City, State & ZIP</label>
                      <Input
                        value={defaults.cityStateZip || ""}
                        onChange={(e) => updateField("cityStateZip", e.target.value)}
                        placeholder="e.g. Los Angeles, CA 90028"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Business Phone</label>
                      <Input
                        value={defaults.phone || ""}
                        onChange={(e) => updateField("phone", e.target.value)}
                        placeholder="e.g. (323) 555-0194"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Contract Contact Email</label>
                      <Input
                        type="email"
                        value={defaults.contactEmail || ""}
                        onChange={(e) => updateField("contactEmail", e.target.value)}
                        placeholder="bookings@yourdomain.com"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Website or Handle</label>
                      <Input
                        value={defaults.website || ""}
                        onChange={(e) => updateField("website", e.target.value)}
                        placeholder="e.g. https://novareign.com"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Default Show / Booking Fee</label>
                      <Input
                        value={defaults.defaultBookingFee || ""}
                        onChange={(e) => updateField("defaultBookingFee", e.target.value)}
                        placeholder="e.g. $2,500"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Required Upfront Deposit</label>
                      <Input
                        value={defaults.defaultDepositPercent || ""}
                        onChange={(e) => updateField("defaultDepositPercent", e.target.value)}
                        placeholder="e.g. 50%"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Non-Exclusive Beat Lease Rate</label>
                      <Input
                        value={defaults.defaultBeatLeaseFee || ""}
                        onChange={(e) => updateField("defaultBeatLeaseFee", e.target.value)}
                        placeholder="e.g. $49"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Exclusive Buyout / Production Fee</label>
                      <Input
                        value={defaults.defaultExclusiveFee || ""}
                        onChange={(e) => updateField("defaultExclusiveFee", e.target.value)}
                        placeholder="e.g. $1,500"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs text-white/65">Standard Royalty / Split Terms</label>
                      <Input
                        value={defaults.defaultRoyaltySplit || ""}
                        onChange={(e) => updateField("defaultRoyaltySplit", e.target.value)}
                        placeholder="e.g. 50% Publishing / 3% Master Points"
                        className="bg-[#0A0A0A] border-white/15 text-white h-10"
                      />
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs text-white/65">Governing Law State</label>
                        <Input
                          value={defaults.defaultState || ""}
                          onChange={(e) => updateField("defaultState", e.target.value)}
                          placeholder="e.g. California, Georgia, New York"
                          className="bg-[#0A0A0A] border-white/15 text-white h-10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-white/65">Contract Header Brand Tagline</label>
                        <Input
                          value={defaults.brandTagline || ""}
                          onChange={(e) => updateField("brandTagline", e.target.value)}
                          placeholder="e.g. Official Recording & Booking Agreement"
                          className="bg-[#0A0A0A] border-white/15 text-white h-10"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Standard Payment Schedule</label>
                      <Textarea
                        rows={2}
                        value={defaults.defaultPaymentTerms || ""}
                        onChange={(e) => updateField("defaultPaymentTerms", e.target.value)}
                        className="bg-[#0A0A0A] border-white/15 text-white text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-white/65">Default Cancellation / Reschedule Terms</label>
                      <Textarea
                        rows={2}
                        value={defaults.defaultCancellationNotice || ""}
                        onChange={(e) => updateField("defaultCancellationNotice", e.target.value)}
                        className="bg-[#0A0A0A] border-white/15 text-white text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Navigation & Skip Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  {step > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setStep((s) => s - 1)}
                      className="text-white/65 hover:text-white"
                    >
                      <ArrowLeft className="h-4 w-4 mr-1.5" />
                      Back
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading}
                    onClick={handleNextStep}
                    className="border-white/15 bg-transparent text-white/75 hover:text-white hover:bg-white/5 text-xs h-10"
                  >
                    <SkipForward className="h-3.5 w-3.5 mr-1.5" />
                    {step < STEPS.length ? "Skip Section" : "Skip & Finish"}
                  </Button>

                  <Button
                    type="button"
                    disabled={loading}
                    onClick={handleNextStep}
                    className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs h-10 px-5"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                        Saving Arsenal...
                      </>
                    ) : step < STEPS.length ? (
                      <>
                        Next Tier
                        <ArrowRight className="h-4 w-4 ml-1.5" />
                      </>
                    ) : (
                      <>
                        Save Arsenal & Open Vault
                        <ArrowRight className="h-4 w-4 ml-1.5" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
