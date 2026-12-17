"use client"

import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { loadStripe } from "@stripe/stripe-js"
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js"
import { ArrowLeft, Check, Loader2, ShieldCheck, Sparkles } from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { useFirebase } from "@/lib/firebase/provider"

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
const stripePromise = stripeKey ? loadStripe(stripeKey) : null

const PLAN_DETAILS = {
  per_contract: {
    name: "Single Contract",
    price: "$9.99",
    cadence: "one-time",
    description: "One customized music contract from the 30-template library",
    features: [
      "1 complete customized contract",
      "Formal PDF & editable DOCX download",
      "Built-in electronic signing + SHA-256 certificate",
      "Permanent Firebase cloud vault save",
    ],
  },
  unlimited: {
    name: "Monthly Membership",
    price: "$4.99",
    cadence: "/month",
    description: "Unlimited contracts, AI agent, risk review & e-signing",
    features: [
      "Unlimited contracts across all 30 templates",
      "AI Contract Agent chat & bespoke clause drafting",
      "Red / Yellow / Green contract review & explainer",
      "Unlimited built-in + OpenSign/Documenso e-signing",
      "Cancel anytime",
    ],
  },
} as const

export default function CheckoutPage() {
  const params = useParams<{ plan: string }>()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useFirebase()

  const plan = params?.plan as "per_contract" | "unlimited"
  const contractSlug = searchParams.get("contract")
  const planDetails = PLAN_DETAILS[plan]

  const [loading, setLoading] = useState(true)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [stripeUnavailable, setStripeUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const createCheckoutSession = useCallback(async () => {
    if (!stripeKey) {
      setStripeUnavailable(true)
      setLoading(false)
      return
    }
    try {
      const res = await fetch("/api/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: plan,
          contractSlug,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 503 || String(data.error || "").toLowerCase().includes("stripe")) {
          setStripeUnavailable(true)
          return
        }
        throw new Error(data.error || "Unable to initialize Stripe checkout.")
      }
      setClientSecret(data.clientSecret)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initialize checkout.")
    } finally {
      setLoading(false)
    }
  }, [plan, contractSlug])

  useEffect(() => {
    if (!planDetails) {
      router.push("/pricing")
      return
    }
    createCheckoutSession()
  }, [planDetails, router, createCheckoutSession])

  if (!planDetails) return null

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-12">
        <Link
          href="/pricing"
          className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white mb-8 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Pricing
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Summary */}
          <div className="lg:col-span-5 rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-6">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-[#C9A227] font-semibold">
                Order Summary
              </p>
              <h1 className="font-serif text-2xl font-bold text-white mt-1">
                {planDetails.name}
              </h1>
              <p className="text-sm text-white/55 mt-1">{planDetails.description}</p>
            </div>

            <div className="py-4 border-y border-white/10 flex items-baseline justify-between">
              <span className="text-sm text-white/60">Total</span>
              <div>
                <span className="font-serif text-3xl font-bold text-white tabular-nums">
                  {planDetails.price}
                </span>
                <span className="text-xs text-white/50 ml-1">{planDetails.cadence}</span>
              </div>
            </div>

            <ul className="space-y-2.5">
              {planDetails.features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-sm text-white/75">
                  <Check className="h-4 w-4 text-[#C9A227] shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <div className="pt-4 border-t border-white/10 flex items-center gap-2 text-xs text-white/50">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                {user?.email
                  ? `Signed in as ${user.email}`
                  : "Sign in anytime with Google to sync your cloud vault."}
              </span>
            </div>
          </div>

          {/* Payment Pane */}
          <div className="lg:col-span-7 rounded-lg border border-white/10 bg-[#0A0A0A] p-6">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-white/55">
                <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
                <p className="text-sm">Preparing secure checkout...</p>
              </div>
            ) : clientSecret && stripePromise ? (
              <EmbeddedCheckoutProvider stripe={stripePromise} options={{ clientSecret }}>
                <EmbeddedCheckout className="min-h-[420px]" />
              </EmbeddedCheckoutProvider>
            ) : stripeUnavailable ? (
              <div className="py-10 text-center space-y-4">
                <Sparkles className="h-8 w-8 text-[#C9A227] mx-auto" />
                <h2 className="font-serif text-2xl font-bold text-white">
                  Instant Workspace Access Enabled
                </h2>
                <p className="text-sm text-white/60 max-w-md mx-auto leading-relaxed">
                  Stripe billing keys are not connected in this preview environment yet, so you can draft contracts, test all 30 templates, and send e-signatures immediately in the Contract Agent.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  <Button
                    asChild
                    className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold"
                  >
                    <Link
                      href={
                        contractSlug
                          ? `/generate?template=${encodeURIComponent(contractSlug)}`
                          : "/generate"
                      }
                    >
                      Open Contract Agent
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="border-white/15 bg-transparent text-white hover:bg-white/10"
                  >
                    <Link href="/dashboard">Go to Vault Dashboard</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-4">
                <p className="text-sm text-red-400">{error || "Checkout could not be loaded."}</p>
                <Button asChild variant="outline" className="border-white/15 text-white">
                  <Link href="/pricing">Return to Pricing</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
