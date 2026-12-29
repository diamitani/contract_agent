import { type NextRequest, NextResponse } from "next/server"
import { getBuyer } from "@/lib/billing/auth"
import { claimContract } from "@/lib/billing/entitlements"
import { isStripeConfigured } from "@/lib/stripe"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  if (!isStripeConfigured()) return NextResponse.json({ error: "Payments are not configured" }, { status: 503 })
  const buyer = await getBuyer(request)
  if (!buyer) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 })
  const { contractKey } = (await request.json().catch(() => ({}))) as { contractKey?: string }
  if (!contractKey) return NextResponse.json({ error: "contractKey is required" }, { status: 400 })
  try {
    const allowed = await claimContract(buyer, String(contractKey))
    return NextResponse.json({ allowed }, { status: allowed ? 200 : 402 })
  } catch (error) {
    console.error("Entitlement check failed:", error)
    return NextResponse.json({ error: "Could not check your purchase. Please try again." }, { status: 500 })
  }
}
