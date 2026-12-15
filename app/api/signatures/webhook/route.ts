import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Webhook receiver for self-hosted OpenSign or Documenso status events.
 * Verifies shared secret when ESIGN_WEBHOOK_SECRET is configured.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text()
    const secret = process.env.ESIGN_WEBHOOK_SECRET

    if (secret) {
      const provided =
        request.headers.get("x-documenso-secret") ||
        request.headers.get("x-opensign-signature") ||
        request.headers.get("x-webhook-secret") ||
        ""

      const expectedHmac = crypto.createHmac("sha256", secret).update(rawBody).digest("hex")
      const validDirect = provided.length === secret.length && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(secret))
      const validHmac =
        provided.length === expectedHmac.length &&
        crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expectedHmac))

      if (!validDirect && !validHmac) {
        return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 })
      }
    }

    const payload = JSON.parse(rawBody || "{}") as {
      event?: string
      type?: string
      payload?: { id?: string; externalId?: string; status?: string }
      objectId?: string
    }

    const eventType = payload.event || payload.type || "unknown"
    const externalId = payload.payload?.externalId || payload.payload?.id || payload.objectId || null

    console.log(`[esign-webhook] Received ${eventType} for document ${externalId}`)

    return NextResponse.json({
      received: true,
      event: eventType,
      externalId,
    })
  } catch (error) {
    console.error("[esign-webhook] Error:", error)
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 })
  }
}
