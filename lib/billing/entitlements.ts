// Stripe is the record of purchases. No separate database or webhook is needed:
// a membership is an active subscription, and a single contract is a paid checkout
// session, which is tied to one contract on first download or signature.
import type Stripe from "stripe"
import { getStripe } from "@/lib/stripe"
import { APP_ID } from "@/lib/constants"
import type { Buyer } from "./auth"

export async function findCustomers(buyer: Buyer): Promise<Stripe.Customer[]> {
  const list = await getStripe().customers.list({ email: buyer.email, limit: 100 })
  return list.data.filter((c) => c.metadata?.firebase_uid === buyer.uid)
}

export async function getOrCreateCustomer(buyer: Buyer): Promise<string> {
  const [existing] = await findCustomers(buyer)
  if (existing) return existing.id
  const created = await getStripe().customers.create(
    { email: buyer.email, name: buyer.name, metadata: { firebase_uid: buyer.uid, app_id: APP_ID } },
    { idempotencyKey: `customer_${APP_ID}_${buyer.uid}` },
  )
  return created.id
}

export interface Entitlement {
  membership: boolean
  /** Paid single-contract purchases not yet tied to a contract. */
  unused: Stripe.Checkout.Session[]
  /** Contract keys already paid for. */
  owned: string[]
}

function isRefunded(session: Stripe.Checkout.Session) {
  const intent = session.payment_intent
  if (!intent || typeof intent === "string") return false
  const charge = intent.latest_charge
  return Boolean(charge && typeof charge !== "string" && (charge.refunded || charge.disputed))
}

export async function getEntitlement(buyer: Buyer): Promise<Entitlement> {
  const stripe = getStripe()
  const result: Entitlement = { membership: false, unused: [], owned: [] }
  for (const customer of await findCustomers(buyer)) {
    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 100 })
    if (subscriptions.data.some((s) => s.metadata?.app_id === APP_ID && (s.status === "active" || s.status === "trialing"))) {
      result.membership = true
    }
    const sessions = stripe.checkout.sessions.list({
      customer: customer.id,
      status: "complete",
      limit: 100,
      expand: ["data.payment_intent.latest_charge"],
    })
    for await (const session of sessions) {
      if (session.metadata?.app_id !== APP_ID || session.metadata?.product_type !== "per_contract") continue
      if (session.payment_status === "unpaid" || isRefunded(session)) continue
      const key = session.metadata?.contract_key
      if (key) result.owned.push(key)
      else result.unused.push(session)
    }
  }
  return result
}

/** True if the buyer may export or sign this contract; uses one single-contract purchase if needed. */
export async function claimContract(buyer: Buyer, contractKey: string): Promise<boolean> {
  const key = contractKey.slice(0, 200)
  const entitlement = await getEntitlement(buyer)
  if (entitlement.membership || entitlement.owned.includes(key)) return true
  const session = entitlement.unused[0]
  if (!session) return false
  await getStripe().checkout.sessions.update(session.id, { metadata: { ...session.metadata, contract_key: key } })
  return true
}
