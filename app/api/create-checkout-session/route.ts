import { type NextRequest, NextResponse } from "next/server"
import { getStripe, isStripeConfigured, PRODUCTS, type ProductType } from "@/lib/stripe"
import { APP_ID } from "@/lib/constants"
import { getBuyer } from "@/lib/billing/auth"
import { getEntitlement, getOrCreateCustomer } from "@/lib/billing/entitlements"

export async function POST(request: NextRequest) {
  try {
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 })
    }

    const buyer = await getBuyer(request)
    if (!buyer) {
      return NextResponse.json({ error: "Sign in with Google to continue" }, { status: 401 })
    }

    const { productType, contractSlug } = (await request.json()) as {
      productType: ProductType
      contractSlug?: string
    }
    if (!productType || !PRODUCTS[productType]) {
      return NextResponse.json({ error: "Invalid product type" }, { status: 400 })
    }

    if (productType === "unlimited" && (await getEntitlement(buyer)).membership) {
      return NextResponse.json({ error: "You already have an active membership" }, { status: 409 })
    }

    const stripe = getStripe()
    const product = PRODUCTS[productType]
    const customer = await getOrCreateCustomer(buyer)
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || request.headers.get("origin") || "https://contracts.artispreneur.com"
    const metadata = { user_id: buyer.uid, product_type: productType, app_id: APP_ID }

    const session = await stripe.checkout.sessions.create({
      mode: productType === "unlimited" ? "subscription" : "payment",
      ui_mode: "embedded",
      customer,
      return_url: `${baseUrl}/checkout/complete?session_id={CHECKOUT_SESSION_ID}${contractSlug ? `&contract=${encodeURIComponent(contractSlug)}` : ""}`,
      metadata,
      ...(productType === "unlimited" && { subscription_data: { metadata } }),
      allow_promotion_codes: true,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `Artispreneur Contracts: ${product.name}`, description: product.description },
            unit_amount: product.price,
            ...(productType === "unlimited" && { recurring: { interval: "month" as const } }),
          },
          quantity: 1,
        },
      ],
    } as Parameters<typeof stripe.checkout.sessions.create>[0])

    return NextResponse.json({ clientSecret: session.client_secret })
  } catch (error) {
    console.error("Checkout session error:", error)
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 })
  }
}
