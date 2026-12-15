import { PDFDocument, StandardFonts, rgb } from "pdf-lib"

export interface ExternalSigner {
  name: string
  email: string
  role: string
}

export interface DispatchResult {
  provider: "native" | "opensign" | "documenso"
  externalDocumentId?: string
  externalSignUrl?: string
  emailDispatched: boolean
  message: string
}

function validateSafeExternalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("External e-signature base URL must use http or https.")
  }
  const host = parsed.hostname.toLowerCase()
  const blocked =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "169.254.169.254" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  if (blocked) {
    throw new Error("External e-signature URL points to a blocked private/local host.")
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "")
}

export function getConfiguredEsignProviders() {
  return {
    native: true,
    documenso: Boolean(process.env.DOCUMENSO_API_KEY),
    opensign: Boolean(process.env.OPENSIGN_API_TOKEN),
    emailNotifications: Boolean(process.env.RESEND_API_KEY),
  }
}

async function generateContractPdfBase64(title: string, content: string): Promise<string> {
  const pdfDoc = await PDFDocument.create()
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const pageWidth = 612
  const pageHeight = 792
  const margin = 54
  const maxWidth = pageWidth - margin * 2

  let page = pdfDoc.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  const drawWrapped = (text: string, size: number, isBold = false) => {
    const activeFont = isBold ? bold : font
    const words = text.replace(/\r/g, "").split(/\s+/)
    let line = ""

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      const width = activeFont.widthOfTextAtSize(candidate, size)
      if (width > maxWidth && line) {
        if (y < margin + 24) {
          page = pdfDoc.addPage([pageWidth, pageHeight])
          y = pageHeight - margin
        }
        page.drawText(line, { x: margin, y, size, font: activeFont, color: rgb(0.1, 0.1, 0.1) })
        y -= size + 5
        line = word
      } else {
        line = candidate
      }
    }
    if (line) {
      if (y < margin + 24) {
        page = pdfDoc.addPage([pageWidth, pageHeight])
        y = pageHeight - margin
      }
      page.drawText(line, { x: margin, y, size, font: activeFont, color: rgb(0.1, 0.1, 0.1) })
      y -= size + 6
    }
  }

  drawWrapped(title.toUpperCase(), 15, true)
  y -= 8
  for (const rawLine of content.split("\n")) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      y -= 8
      continue
    }
    const isHeading = trimmed.startsWith("#") || /^ARTICLE\s+[IVX0-9]+/i.test(trimmed)
    drawWrapped(trimmed.replace(/^#+\s*/, "").replace(/\*\*/g, ""), isHeading ? 11.5 : 10, isHeading)
  }

  const bytes = await pdfDoc.save()
  return Buffer.from(bytes).toString("base64")
}

export async function dispatchToDocumenso(input: {
  title: string
  externalId: string
  signers: ExternalSigner[]
}): Promise<DispatchResult> {
  const apiKey = process.env.DOCUMENSO_API_KEY
  if (!apiKey) {
    throw new Error("DOCUMENSO_API_KEY is not configured in server secrets.")
  }

  const baseUrl = validateSafeExternalUrl(process.env.DOCUMENSO_API_URL || "https://app.documenso.com")

  const createRes = await fetch(`${baseUrl}/api/v1/documents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: apiKey,
    },
    body: JSON.stringify({
      title: input.title,
      externalId: input.externalId,
      recipients: input.signers.map((s) => ({
        name: s.name,
        email: s.email,
        role: "SIGNER",
      })),
    }),
  })

  if (!createRes.ok) {
    const errText = await createRes.text()
    throw new Error(`Documenso document creation failed (${createRes.status}): ${errText}`)
  }

  const created = (await createRes.json()) as {
    documentId?: string | number
    id?: string | number
    recipients?: Array<{ signingUrl?: string }>
  }
  const docId = String(created.documentId || created.id || "")

  if (docId) {
    await fetch(`${baseUrl}/api/v1/documents/${encodeURIComponent(docId)}/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: apiKey,
      },
      body: JSON.stringify({ sendEmail: true }),
    }).catch(() => undefined)
  }

  return {
    provider: "documenso",
    externalDocumentId: docId || undefined,
    externalSignUrl: created.recipients?.[0]?.signingUrl,
    emailDispatched: true,
    message: "Dispatched to Documenso e-signature workflow.",
  }
}

export async function dispatchToOpenSign(input: {
  title: string
  content: string
  signers: ExternalSigner[]
  note?: string
}): Promise<DispatchResult> {
  const apiToken = process.env.OPENSIGN_API_TOKEN
  if (!apiToken) {
    throw new Error("OPENSIGN_API_TOKEN is not configured in server secrets.")
  }

  const baseUrl = validateSafeExternalUrl(process.env.OPENSIGN_API_URL || "https://app.opensignlabs.com")
  const fileBase64 = await generateContractPdfBase64(input.title, input.content)

  const res = await fetch(`${baseUrl}/api/v1/documents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-token": apiToken,
    },
    body: JSON.stringify({
      title: input.title,
      note: input.note || "Please review and sign this agreement from ArtispreneurContracts.",
      file: fileBase64,
      signers: input.signers.map((s) => ({
        name: s.name,
        email: s.email,
        role: s.role || "Signer",
      })),
      widgets: input.signers.map((s, idx) => ({
        type: "signature",
        page: 1,
        x: 72,
        y: 620 + idx * 70,
        w: 180,
        h: 48,
        signer_email: s.email,
      })),
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`OpenSign API request failed (${res.status}): ${errText}`)
  }

  const data = (await res.json()) as {
    objectId?: string
    id?: string
    signurl?: Array<{ email?: string; url?: string }>
  }

  return {
    provider: "opensign",
    externalDocumentId: data.objectId || data.id,
    externalSignUrl: data.signurl?.[0]?.url,
    emailDispatched: true,
    message: "Dispatched to OpenSign e-signature workflow.",
  }
}

export async function sendNativeSigningEmails(input: {
  contractTitle: string
  senderName: string
  signingUrl: string
  signers: ExternalSigner[]
  note?: string
}): Promise<boolean> {
  const resendKey = process.env.RESEND_API_KEY
  if (!resendKey) return false

  const fromEmail = process.env.RESEND_FROM_EMAIL || "ArtispreneurContracts <onboarding@resend.dev>"

  let sentAny = false
  for (const signer of input.signers) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [signer.email],
          subject: `${input.senderName} sent you "${input.contractTitle}" to sign`,
          text: [
            `Hi ${signer.name},`,
            "",
            `${input.senderName} has sent you "${input.contractTitle}" via ArtispreneurContracts (Powered by Artispreneur).`,
            input.note ? `\nNote from sender: ${input.note}` : "",
            "",
            `Review and sign securely here: ${input.signingUrl}`,
            "",
            "— ArtispreneurContracts",
          ].join("\n"),
        }),
      })
      if (res.ok) sentAny = true
    } catch {
      // Non-blocking: signing link is always returned to the sender
    }
  }
  return sentAny
}
