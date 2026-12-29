import { type NextRequest, NextResponse } from "next/server"
import { getBuyer } from "@/lib/billing/auth"
import { getEntitlement } from "@/lib/billing/entitlements"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const none = { canGenerate: false, status: "free", contractsRemaining: 0 }
  const buyer = await getBuyer(request)
  if (!buyer) return NextResponse.json(none)
  try {
    const e = await getEntitlement(buyer)
    const status = e.membership ? "unlimited" : e.unused.length || e.owned.length ? "per_contract" : "free"
    return NextResponse.json({ canGenerate: e.membership || e.unused.length > 0, status, contractsRemaining: e.unused.length })
  } catch (error) {
    console.error("Check subscription error:", error)
    return NextResponse.json(none)
  }
}
