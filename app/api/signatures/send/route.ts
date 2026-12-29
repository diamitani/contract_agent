import { NextRequest, NextResponse } from "next/server"
import {
  dispatchToDocumenso,
  dispatchToOpenSign,
  getConfiguredEsignProviders,
  sendNativeSigningEmails,
  type ExternalSigner,
} from "@/lib/esign/providers"

import { getBuyer } from "@/lib/billing/auth"
import { getEntitlement } from "@/lib/billing/entitlements"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const configured = getConfiguredEsignProviders()
  return NextResponse.json({
    status: configured,
    providers: [
      {
        id: "native",
        label: "Built-In E-Sign",
        configured: true,
        description: "Instant signing room with SHA-256 integrity seal and signed PDF certificate.",
      },
      {
        id: "documenso",
        label: "Documenso (Open Source)",
        configured: configured.documenso,
        description: configured.documenso
          ? "Ready — dispatches envelopes directly to your Documenso instance."
          : "Configure DOCUMENSO_API_KEY on the server to send via Documenso.",
      },
      {
        id: "opensign",
        label: "OpenSign (Open Source)",
        configured: configured.opensign,
        description: configured.opensign
          ? "Ready — uploads PDF & signature fields directly to OpenSign."
          : "Configure OPENSIGN_API_KEY on the server to send via OpenSign.",
      },
    ],
  })
}

export async function POST(request: NextRequest) {
  try {
    const buyer = await getBuyer(request)
    if (!buyer) return NextResponse.json({ error: "Sign in to send for signature" }, { status: 401 })
    const paid = await getEntitlement(buyer)
    if (!paid.membership && !paid.owned.length) {
      return NextResponse.json({ error: "Purchase required to send for signature" }, { status: 402 })
    }
    const body = (await request.json()) as {
      token?: string
      provider?: "native" | "opensign" | "documenso"
      contractTitle?: string
      contractContent?: string
      senderName?: string
      note?: string
      signingUrl?: string
      signers?: ExternalSigner[]
    }

    const provider = body.provider || "native"
    const contractTitle = String(body.contractTitle || "").trim()
    const contractContent = String(body.contractContent || "").trim()
    const signers = Array.isArray(body.signers) ? body.signers : []

    if (!contractTitle || !contractContent || signers.length === 0) {
      return NextResponse.json(
        { error: "contractTitle, contractContent, and at least one signer are required." },
        { status: 400 },
      )
    }

    const validSigners = signers
      .filter((s) => s && typeof s.name === "string" && typeof s.email === "string" && s.email.includes("@"))
      .slice(0, 10)

    if (validSigners.length === 0) {
      return NextResponse.json({ error: "Provide at least one signer with a valid email address." }, { status: 400 })
    }

    if (provider === "documenso") {
      const result = await dispatchToDocumenso({
        title: contractTitle,
        externalId: body.token || `ac_${Date.now()}`,
        signers: validSigners,
      })
      return NextResponse.json(result)
    }

    if (provider === "opensign") {
      const result = await dispatchToOpenSign({
        title: contractTitle,
        content: contractContent,
        signers: validSigners,
        note: body.note,
      })
      return NextResponse.json(result)
    }

    // Native built-in e-signature flow (with optional Resend email notification)
    let emailDispatched = false
    if (body.signingUrl) {
      emailDispatched = await sendNativeSigningEmails({
        contractTitle,
        senderName: body.senderName || "An ArtispreneurContracts member",
        signingUrl: body.signingUrl,
        signers: validSigners,
        note: body.note,
      })
    }

    return NextResponse.json({
      provider: "native",
      emailDispatched,
      message: emailDispatched
        ? "Signing link generated and invitation email dispatched."
        : "Signing link ready! Share the secure link with your recipients.",
    })
  } catch (error) {
    console.error("[api/signatures/send] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to dispatch signature request" },
      { status: 500 },
    )
  }
}
