"use client"

import { useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { getContractBySlug } from "@/lib/contracts"

export default function GenerateSlugRedirectPage() {
  const params = useParams<{ slug: string }>()
  const router = useRouter()

  useEffect(() => {
    const rawSlug = params?.slug || ""
    const resolved = getContractBySlug(rawSlug)
    const target = resolved
      ? `/generate?template=${encodeURIComponent(resolved.slug)}`
      : "/generate"
    router.replace(target)
  }, [params?.slug, router])

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center gap-3">
      <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
      <p className="text-sm text-white/60">Opening Contract Agent...</p>
    </div>
  )
}
