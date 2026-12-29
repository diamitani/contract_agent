import { type NextRequest, NextResponse } from "next/server"
import { getBuyer } from "@/lib/billing/auth"
import { findCustomers } from "@/lib/billing/entitlements"
import { getStripe, isStripeConfigured } from "@/lib/stripe"

export async function POST(request: NextRequest) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 })
  }

  const buyer = await getBuyer(request)
  if (!buyer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const returnUrl = `${process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin}/dashboard`
  const stripeCustomerId = (await findCustomers(buyer))[0]?.id

  if (!stripeCustomerId) {
    return NextResponse.json({ error: "No billing account found. Please make a purchase first." }, { status: 400 })
  }

  try {
    const stripe = getStripe()
    const session = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: returnUrl,
    })

    return NextResponse.json({ url: session.url })
  } catch (error) {
    console.error("[portal] Stripe portal session error:", error)
    return NextResponse.json({ error: "Failed to create portal session" }, { status: 500 })
  }
}
