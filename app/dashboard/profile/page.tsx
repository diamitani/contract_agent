"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

export default function DashboardProfileRedirectPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace("/dashboard")
  }, [router])

  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center gap-2">
      <Loader2 className="h-5 w-5 animate-spin text-[#C9A227]" />
      <span className="text-sm text-white/60">Opening your ArtispreneurContracts profile...</span>
    </div>
  )
}
