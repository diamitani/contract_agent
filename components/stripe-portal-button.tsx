"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { ExternalLink, Loader2 } from "lucide-react"
import { authHeaders } from "@/lib/billing/client"

export function StripePortalButton() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePortal = async () => {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch("/api/create-portal-session", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ returnUrl: window.location.href }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "Failed to open billing portal")
        return
      }

      window.location.href = data.url
    } catch {
      setError("Failed to open billing portal")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="outline"
        onClick={handlePortal}
        disabled={loading}
        className="border-white/15 bg-transparent text-white hover:bg-white/10 text-xs h-10"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
        ) : (
          <ExternalLink className="w-4 h-4 mr-1" />
        )}
        Manage Billing
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
