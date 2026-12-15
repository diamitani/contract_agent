import Stripe from "stripe"

let stripeClient: Stripe | null = null

export function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

export function getStripe() {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY
  if (!stripeSecretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY environment variable")
  }

  if (!stripeClient) {
    stripeClient = new Stripe(stripeSecretKey, {
      apiVersion: "2025-11-17.clover",
    })
  }

  return stripeClient
}

export const PRODUCTS = {
  per_contract: {
    id: "prod_UYXX4VNvQC0wD7",
    name: "Single Contract",
    price: 999, // $9.99 in cents
    description: "One customized music contract + PDF/DOCX & e-signing",
  },
  unlimited: {
    id: "prod_UYXXImpcbyRUsN",
    name: "Monthly Membership",
    price: 499, // $4.99/month in cents
    description: "Unlimited contracts, AI agent, risk review & e-signing",
  },
} as const

export type ProductType = keyof typeof PRODUCTS
