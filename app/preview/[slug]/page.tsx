"use client"

import React, { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ArrowRight, Download, Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { ContractBrandCover } from "@/components/contract-brand-cover"
import { getContractBySlug } from "@/lib/contracts"
import { downloadContractPdf } from "@/lib/esign/pdf-export"

export default function PreviewContractPage() {
  const params = useParams<{ slug: string }>()
  const slug = params?.slug || ""
  const contract = getContractBySlug(slug)

  const [templateText, setTemplateText] = useState("")
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (!contract) {
      setLoading(false)
      return
    }
    fetch(`/api/agent/templates/${encodeURIComponent(contract.slug)}`)
      .then((res) => res.json())
      .then((data) => {
        const raw: string = data.template_text || ""
        const cleaned = raw
          .replace(/\n---\s*\n+##\s*Notes for the drafting agent[\s\S]*$/i, "")
          .replace(/\{\.underline\}/g, "")
          .replace(/\\#/g, "#")
          .trim()
        setTemplateText(cleaned || contract.description)
      })
      .catch(() => setTemplateText(contract.description))
      .finally(() => setLoading(false))
  }, [contract])

  if (!contract) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center px-4 text-center space-y-4">
          <h1 className="font-serif text-3xl font-bold text-white">Contract Not Found</h1>
          <p className="text-sm text-white/55">
            This contract slug is not in the 30-template library.
          </p>
          <Button asChild className="bg-[#CC0000] hover:bg-[#b30000] text-white">
            <Link href="/templates">Browse All 30 Templates</Link>
          </Button>
        </main>
      </div>
    )
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      await downloadContractPdf({
        title: contract.name,
        content: templateText || contract.description,
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <Link
          href="/templates"
          className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to All 30 Templates
        </Link>

        <div className="rounded-lg border border-white/10 bg-[#0A0A0A] overflow-hidden">
          <ContractBrandCover contract={contract} compact />

          <div className="px-6 sm:px-8 py-5 border-b border-white/10 bg-[#080808] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white">
                {contract.name}
              </h1>
              <p className="text-xs sm:text-sm text-white/55 mt-1">{contract.description}</p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                variant="outline"
                className="border-white/20 bg-transparent text-white hover:bg-white/10 text-xs"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Blank PDF
              </Button>
              <Button
                asChild
                className="bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-xs"
              >
                <Link href={`/generate?template=${encodeURIComponent(contract.slug)}`}>
                  Customize in Wizard
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-white/55">
                <Loader2 className="h-5 w-5 animate-spin text-[#C9A227]" />
                Loading contract text...
              </div>
            ) : (
              <div className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-white/85">
                {templateText}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
