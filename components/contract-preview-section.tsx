"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Download, ExternalLink, Loader2, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { contractTemplates, getContractBySlug } from "@/lib/contracts"
import { downloadContractPdf } from "@/lib/esign/pdf-export"

const FEATURED_PREVIEW_SLUGS = [
  "split-sheet",
  "artist-booking-agreement",
  "producer-royalties-agreement",
  "non-exclusive-beat-license-agreement",
  "artist-management-agreement",
  "brand-sponsorship-agreement",
]

export function ContractPreviewSection() {
  const [selectedSlug, setSelectedSlug] = useState<string>(FEATURED_PREVIEW_SLUGS[0])
  const [previewText, setPreviewText] = useState<string>("")
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)

  const activeContract = useMemo(
    () => getContractBySlug(selectedSlug) || contractTemplates[0],
    [selectedSlug],
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch(`/api/agent/templates/${encodeURIComponent(activeContract.slug)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        const raw: string = data.template_text || ""
        const cleaned = raw
          .replace(/\n---\s*\n+##\s*Notes for the drafting agent[\s\S]*$/i, "")
          .replace(/\{\.underline\}/g, "")
          .replace(/\\#/g, "#")
          .trim()
        setPreviewText(cleaned || activeContract.description)
      })
      .catch(() => {
        if (!cancelled) setPreviewText(activeContract.description)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [activeContract])

  const handleDownloadSample = async () => {
    setDownloading(true)
    try {
      await downloadContractPdf({
        title: activeContract.name,
        content: previewText || activeContract.description,
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section id="preview" className="border-y border-white/[0.08] bg-[#080808]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
              Live Agreement Preview
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white mt-1.5">
              Inspect Real Clauses Before You Draft
            </h2>
            <p className="text-sm sm:text-base text-white/55 mt-2">
              Every agreement in ArtispreneurContracts uses vetted music-business language paired with artist-protective watch-outs and your own auto-branded header.
            </p>
          </div>

          <div className="w-full lg:w-72">
            <label htmlFor="preview-all-select" className="sr-only">
              Select any of the 30 contracts to preview
            </label>
            <select
              id="preview-all-select"
              value={activeContract.slug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="w-full h-10 rounded-md border border-white/15 bg-[#050505] px-3 text-xs sm:text-sm text-white"
            >
              {contractTemplates.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Quick-Switch Branded Selector */}
          <div className="lg:col-span-4 space-y-2.5">
            {FEATURED_PREVIEW_SLUGS.map((slug) => {
              const item = getContractBySlug(slug)
              if (!item) return null
              const active = item.slug === activeContract.slug
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setSelectedSlug(item.slug)}
                  className={`w-full text-left rounded-lg border p-4 transition-colors ${
                    active
                      ? "border-[#C9A227] bg-[#120F08]"
                      : "border-white/[0.08] bg-[#0A0A0A] hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold">
                      {item.category}
                    </span>
                    <span className="text-[11px] font-mono text-white/45 tabular-nums">
                      {item.fields.length} fields
                    </span>
                  </div>
                  <p className="font-serif text-base font-bold text-white mt-1">{item.name}</p>
                  <p className="text-xs text-white/50 mt-1 line-clamp-1">
                    {item.parties.join(" × ")}
                  </p>
                </button>
              )
            })}

            {activeContract.riskFlags.length > 0 && (
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-4 space-y-2.5">
                <p className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Key Watch-Outs Included
                </p>
                <ul className="space-y-1.5">
                  {activeContract.riskFlags.slice(0, 2).map((flag, i) => (
                    <li key={i} className="text-xs text-white/60 leading-relaxed">
                      <span className="font-mono uppercase text-[#C9A227] mr-1">
                        [{flag.severity}]
                      </span>
                      {flag.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right: Live Branded Document Sheet */}
          <div className="lg:col-span-8 rounded-lg border border-white/12 bg-[#0A0A0A] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-white/10 bg-[#050505] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                  alt="Artispreneur"
                  className="h-8 w-8 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                    ArtispreneurContracts · Live Document Sheet
                  </p>
                  <h3 className="font-serif text-lg font-bold text-white truncate">
                    {activeContract.name}
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={downloading || loading}
                  onClick={handleDownloadSample}
                  className="h-8 border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Blank PDF
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="h-8 border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                >
                  <Link href={`/preview/${encodeURIComponent(activeContract.slug)}`}>
                    Full View
                    <ExternalLink className="h-3 w-3 ml-1.5" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  className="h-8 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
                >
                  <Link href={`/generate?template=${encodeURIComponent(activeContract.slug)}`}>
                    Customize in Wizard
                    <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="relative p-6 sm:p-8 max-h-[460px] overflow-y-auto bg-[#0D0D0D]">
              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-white/50">
                  <Loader2 className="h-5 w-5 animate-spin text-[#C9A227]" />
                  <span className="text-xs">Loading verified agreement clauses...</span>
                </div>
              ) : (
                <div className="whitespace-pre-wrap font-serif text-[14px] leading-relaxed text-white/85">
                  {previewText}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
