"use client"

import { useEffect, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { CheckCircle, Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"

function CheckoutCompleteContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading")
  const [email, setEmail] = useState<string | null>(null)
  const sessionId = searchParams.get("session_id")
  const contractSlug = searchParams.get("contract")

  useEffect(() => {
    if (!sessionId) {
      router.push("/pricing")
      return
    }
    const check = async () => {
      try {
        const res = await fetch(`/api/checkout-status?session_id=${encodeURIComponent(sessionId)}`)
        const data = await res.json()
        if (data.status === "open") {
          setTimeout(check, 2000)
          return
        }
        setEmail(data.customer_email || null)
        setStatus(data.status === "complete" && data.payment_status !== "unpaid" ? "success" : "error")
      } catch {
        setStatus("error")
      }
    }
    check()
  }, [sessionId, router])

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 py-20 max-w-lg text-center space-y-6">
        {status === "loading" ? (
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
        ) : status === "success" ? (
          <>
            <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
            <h1 className="text-2xl font-bold text-foreground">Payment received</h1>
            <p className="text-muted-foreground">
              Downloads and e-signing are unlocked for {email || "your account"}. If your draft is open in another tab, go
              back to it and click download again.
            </p>
            <Button asChild size="lg">
              <Link href={contractSlug ? `/generate?template=${encodeURIComponent(contractSlug)}` : "/generate"}>
                Open the contract agent
              </Link>
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-foreground">We could not confirm this payment</h1>
            <p className="text-muted-foreground">If you were charged, email hello@artispreneur.com and we will fix it.</p>
            <Button asChild variant="outline">
              <Link href="/pricing">Back to pricing</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

export default function CheckoutCompletePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <CheckoutCompleteContent />
    </Suspense>
  )
}
