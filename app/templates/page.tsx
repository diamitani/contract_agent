"use client"

import React, { useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Download,
  Eye,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ContractBrandCover } from "@/components/contract-brand-cover"
import { contractTemplates, type ContractTemplate } from "@/lib/contracts"
import { downloadContractPdf } from "@/lib/esign/pdf-export"

const CATEGORIES = [
  "All",
  "Recording & Production",
  "Live Performance & Venue",
  "Management & Booking",
  "Songwriting & Publishing",
  "Licensing",
  "Brand & Content",
  "Release Forms",
  "Business Formation",
  "Protective & General",
]

export default function TemplatesPage() {
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [search, setSearch] = useState("")
  const [previewContract, setPreviewContract] = useState<ContractTemplate | null>(null)
  const [previewText, setPreviewText] = useState<string>("")
  const [previewLoading, setPreviewLoading] = useState(false)
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return contractTemplates.filter((c) => {
      const catOk = selectedCategory === "All" || c.category === selectedCategory
      const searchOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.parties.some((p) => p.toLowerCase().includes(q))
      return catOk && searchOk
    })
  }, [selectedCategory, search])

  const openPreview = async (contract: ContractTemplate) => {
    setPreviewContract(contract)
    setPreviewText("")
    setPreviewLoading(true)
    try {
      const res = await fetch(`/api/agent/templates/${encodeURIComponent(contract.slug)}`)
      const data = await res.json()
      const raw: string = data.template_text || ""
      const cleaned = raw
        .replace(/\n---\s*\n+##\s*Notes for the drafting agent[\s\S]*$/i, "")
        .replace(/\{\.underline\}/g, "")
        .replace(/\\#/g, "#")
        .trim()
      setPreviewText(cleaned || contract.description)
    } catch {
      setPreviewText("Unable to load template preview right now.")
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleDownloadBlankPdf = async (contract: ContractTemplate) => {
    setDownloadingSlug(contract.slug)
    try {
      const res = await fetch(`/api/agent/templates/${encodeURIComponent(contract.slug)}`)
      const data = await res.json()
      const raw: string = data.template_text || contract.description
      const cleaned = raw
        .replace(/\n---\s*\n+##\s*Notes for the drafting agent[\s\S]*$/i, "")
        .replace(/\{\.underline\}/g, "")
        .replace(/\\#/g, "#")
        .trim()
      await downloadContractPdf({
        title: contract.name,
        content: cleaned,
      })
    } finally {
      setDownloadingSlug(null)
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 md:py-16 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
              ArtispreneurContracts Library
            </p>
            <h1 className="font-serif text-3xl sm:text-5xl font-bold text-white mt-1">
              30 Branded Music Contract Templates
            </h1>
            <p className="text-sm sm:text-base text-white/55 mt-2 max-w-2xl">
              Preview any agreement, download a blank PDF, or launch it in the conversational Contract Wizard for instant assembly and free built-in e-signing.
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all 30 templates..."
              className="pl-10 h-10 bg-[#0A0A0A] border-white/12 text-white placeholder:text-white/35"
            />
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? "bg-[#C9A227] text-black border-[#C9A227] font-semibold"
                    : "bg-[#0A0A0A] text-white/65 border-white/10 hover:text-white hover:border-white/25"
                }`}
              >
                {cat}
              </button>
            )
          })}
        </div>

        {/* Branded Template Grid (Photo-Free) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((contract, idx) => {
            const isDownloading = downloadingSlug === contract.slug
            return (
              <div
                key={contract.slug}
                className="group rounded-lg border border-white/[0.08] bg-[#0A0A0A] overflow-hidden flex flex-col hover:border-[#C9A227]/45 transition-colors"
              >
                <ContractBrandCover contract={contract} index={idx} />

                <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-white">{contract.name}</h2>
                    <p className="text-sm text-white/55 mt-1.5 line-clamp-2 leading-relaxed">
                      {contract.description}
                    </p>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                    <Button
                      asChild
                      className="w-full h-10 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
                    >
                      <Link href={`/generate?template=${encodeURIComponent(contract.slug)}`}>
                        <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                        Customize in Wizard
                      </Link>
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openPreview(contract)}
                        className="h-9 border-white/12 bg-transparent text-white/80 hover:text-white hover:bg-white/5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1.5" />
                        Preview
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isDownloading}
                        onClick={() => handleDownloadBlankPdf(contract)}
                        className="h-9 border-white/12 bg-transparent text-white/80 hover:text-white hover:bg-white/5 text-xs"
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        Blank PDF
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </main>

      {/* Template Preview Modal */}
      {previewContract && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-lg border border-white/12 bg-[#0A0A0A] overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#C9A227] font-semibold">
                  {previewContract.category}
                </p>
                <h3 className="font-serif text-xl font-bold text-white">{previewContract.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewContract(null)}
                className="p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/5"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {previewLoading ? (
                <div className="py-16 flex flex-col items-center gap-3 text-white/50">
                  <Loader2 className="h-6 w-6 animate-spin text-[#C9A227]" />
                  <p className="text-sm">Loading template text...</p>
                </div>
              ) : (
                <div className="whitespace-pre-wrap font-serif text-sm leading-relaxed text-white/85">
                  {previewText}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#050505]">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDownloadBlankPdf(previewContract)}
                className="border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Download Blank PDF
              </Button>
              <Button
                asChild
                className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
              >
                <Link href={`/generate?template=${encodeURIComponent(previewContract.slug)}`}>
                  Customize in Guided Wizard
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
