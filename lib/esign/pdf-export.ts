"use client"

import { PDFDocument, StandardFonts, rgb } from "pdf-lib"
import type { SignerEntry, AuditLogEntry } from "@/lib/firebase/contracts-repo"

function sanitizePdfText(text: string): string {
  // Replace non-WinAnsi characters cleanly so StandardFonts never throw
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\n\r\t]/g, " ")
}

export async function buildContractPdfBytes(options: {
  title: string
  content: string
  contentHash?: string
  signers?: SignerEntry[]
  auditLog?: AuditLogEntry[]
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const italic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic)

  const pageWidth = 612
  const pageHeight = 792
  const margin = 54
  const maxWidth = pageWidth - margin * 2

  let page = pdfDoc.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  const ensureSpace = (needed: number) => {
    if (y < margin + needed) {
      page = pdfDoc.addPage([pageWidth, pageHeight])
      y = pageHeight - margin
    }
  }

  const drawWrapped = (
    raw: string,
    size: number,
    fontChoice: "regular" | "bold" | "italic" = "regular",
    color = rgb(0.12, 0.12, 0.12),
  ) => {
    const activeFont = fontChoice === "bold" ? bold : fontChoice === "italic" ? italic : regular
    const clean = sanitizePdfText(raw).replace(/\r/g, "")
    const words = clean.split(/\s+/).filter(Boolean)
    let line = ""

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (activeFont.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        ensureSpace(size + 10)
        page.drawText(line, { x: margin, y, size, font: activeFont, color })
        y -= size + 5
        line = word
      } else {
        line = candidate
      }
    }

    if (line) {
      ensureSpace(size + 10)
      page.drawText(line, { x: margin, y, size, font: activeFont, color })
      y -= size + 6
    }
  }

  let brandLogo: Awaited<ReturnType<typeof pdfDoc.embedPng>> | null = null
  if (typeof fetch === "function") {
    try {
      const res = await fetch("/assets/aistudio/artispreneur-logo_810f79e5.png")
      if (res.ok) {
        const buf = await res.arrayBuffer()
        brandLogo = await pdfDoc.embedPng(buf)
      }
    } catch {
      brandLogo = null
    }
  }

  // Header brand stamp
  if (brandLogo) {
    const logoSize = 28
    page.drawImage(brandLogo, {
      x: margin,
      y: y - logoSize + 10,
      width: logoSize,
      height: logoSize,
    })
    page.drawText("ARTISPRENEURCONTRACTS", {
      x: margin + logoSize + 10,
      y: y - 1,
      size: 9.5,
      font: bold,
      color: rgb(0.08, 0.08, 0.08),
    })
    page.drawText("POWERED BY ARTISPRENEUR", {
      x: margin + logoSize + 10,
      y: y - 13,
      size: 7.5,
      font: bold,
      color: rgb(0.55, 0.43, 0.1),
    })
    y -= logoSize + 12
  } else {
    page.drawText("ARTISPRENEURCONTRACTS  |  POWERED BY ARTISPRENEUR", {
      x: margin,
      y,
      size: 8,
      font: bold,
      color: rgb(0.55, 0.43, 0.1),
    })
    y -= 20
  }

  drawWrapped(options.title.toUpperCase(), 15, "bold", rgb(0.05, 0.05, 0.05))
  y -= 6
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 0.75,
    color: rgb(0.79, 0.64, 0.15),
  })
  y -= 18

  for (const rawLine of options.content.split("\n")) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      y -= 8
      continue
    }
    const isHeading =
      trimmed.startsWith("#") ||
      /^ARTICLE\s+[IVX0-9]+/i.test(trimmed) ||
      (/^[0-9]+\.\s+[A-Z ]{3,}/.test(trimmed) && trimmed.length < 90)
    const stripped = trimmed.replace(/^#+\s*/, "").replace(/\*\*/g, "")
    drawWrapped(stripped, isHeading ? 11 : 10, isHeading ? "bold" : "regular")
  }

  // Execution & Audit Certificate page when signers exist
  if (options.signers && options.signers.length > 0) {
    page = pdfDoc.addPage([pageWidth, pageHeight])
    y = pageHeight - margin

    if (brandLogo) {
      const certLogoSize = 30
      page.drawImage(brandLogo, {
        x: margin,
        y: y - certLogoSize + 12,
        width: certLogoSize,
        height: certLogoSize,
      })
      page.drawText("CERTIFICATE OF ELECTRONIC EXECUTION", {
        x: margin + certLogoSize + 10,
        y: y,
        size: 13.5,
        font: bold,
        color: rgb(0.05, 0.05, 0.05),
      })
      page.drawText("ARTISPRENEURCONTRACTS  |  POWERED BY ARTISPRENEUR", {
        x: margin + certLogoSize + 10,
        y: y - 14,
        size: 8,
        font: bold,
        color: rgb(0.55, 0.43, 0.1),
      })
      y -= certLogoSize + 10
    } else {
      page.drawText("CERTIFICATE OF ELECTRONIC EXECUTION", {
        x: margin,
        y,
        size: 14,
        font: bold,
        color: rgb(0.05, 0.05, 0.05),
      })
      y -= 18
      drawWrapped("ArtispreneurContracts (Powered by Artispreneur)", 9.5, "bold", rgb(0.55, 0.43, 0.1))
    }
    if (options.contentHash) {
      drawWrapped(`Document SHA-256 Fingerprint: ${options.contentHash}`, 8.5, "regular", rgb(0.35, 0.35, 0.35))
    }
    y -= 12

    for (const signer of options.signers) {
      ensureSpace(125)
      page.drawRectangle({
        x: margin,
        y: y - 92,
        width: maxWidth,
        height: 98,
        borderColor: rgb(0.82, 0.82, 0.82),
        borderWidth: 0.75,
      })

      page.drawText(`${sanitizePdfText(signer.role.toUpperCase())} — ${sanitizePdfText(signer.name)}`, {
        x: margin + 12,
        y: y - 16,
        size: 10,
        font: bold,
        color: rgb(0.08, 0.08, 0.08),
      })
      page.drawText(`Email: ${sanitizePdfText(signer.email)}  |  Status: ${signer.status.toUpperCase()}`, {
        x: margin + 12,
        y: y - 31,
        size: 8.5,
        font: regular,
        color: rgb(0.35, 0.35, 0.35),
      })

      if (signer.status === "signed") {
        if (signer.signatureDataUrl && signer.signatureDataUrl.startsWith("data:image/png;base64,")) {
          try {
            const base64 = signer.signatureDataUrl.replace("data:image/png;base64,", "")
            const imgBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
            const png = await pdfDoc.embedPng(imgBytes)
            const scaled = png.scaleToFit(180, 40)
            page.drawImage(png, {
              x: margin + 12,
              y: y - 78,
              width: scaled.width,
              height: scaled.height,
            })
          } catch {
            page.drawText(sanitizePdfText(signer.typedName || signer.name), {
              x: margin + 14,
              y: y - 66,
              size: 18,
              font: italic,
              color: rgb(0.05, 0.05, 0.05),
            })
          }
        } else {
          page.drawText(sanitizePdfText(signer.typedName || signer.name), {
            x: margin + 14,
            y: y - 66,
            size: 18,
            font: italic,
            color: rgb(0.05, 0.05, 0.05),
          })
        }

        page.drawText(`Signed at: ${sanitizePdfText(signer.signedAt || "")}`, {
          x: margin + 230,
          y: y - 70,
          size: 8.5,
          font: regular,
          color: rgb(0.25, 0.45, 0.25),
        })
      } else {
        page.drawText("Awaiting electronic signature", {
          x: margin + 12,
          y: y - 64,
          size: 9.5,
          font: italic,
          color: rgb(0.55, 0.55, 0.55),
        })
      }

      y -= 114
    }

    if (options.auditLog && options.auditLog.length > 0) {
      ensureSpace(80)
      y -= 8
      drawWrapped("AUDIT TRAIL", 10.5, "bold")
      for (const entry of options.auditLog) {
        drawWrapped(
          `${entry.timestamp}  |  ${entry.action}  |  ${entry.actor}${entry.details ? ` — ${entry.details}` : ""}`,
          8.5,
          "regular",
          rgb(0.3, 0.3, 0.3),
        )
      }
    }
  }

  return pdfDoc.save()
}

export async function downloadContractPdf(options: {
  title: string
  content: string
  contentHash?: string
  signers?: SignerEntry[]
  auditLog?: AuditLogEntry[]
}) {
  const bytes = await buildContractPdfBytes(options)
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  const safeName = options.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 80)
  a.href = url
  a.download = `${safeName}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
