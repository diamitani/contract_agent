"use client"

import React, { useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  Eye,
  PenTool,
  Scale,
  Search,
  Sparkles,
} from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ContractBrandCover } from "@/components/contract-brand-cover"
import { ContractPreviewSection } from "@/components/contract-preview-section"
import { contractTemplates } from "@/lib/contracts"
import { useFirebase } from "@/lib/firebase/provider"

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

export default function HomePage() {
  const { user, profile } = useFirebase()
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [searchQuery, setSearchQuery] = useState("")

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return contractTemplates.filter((c) => {
      const matchesCategory = selectedCategory === "All" || c.category === selectedCategory
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      return matchesCategory && matchesSearch
    })
  }, [selectedCategory, searchQuery])

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1">
        {/* Branded Architectural Hero (Photo-Free) */}
        <section className="relative border-b border-white/[0.08] overflow-hidden bg-gradient-to-b from-[#0D0A06] via-[#070606] to-[#050505]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "linear-gradient(to right, #C9A227 1px, transparent 1px), linear-gradient(to bottom, #C9A227 1px, transparent 1px)",
              backgroundSize: "56px 56px",
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-20 md:pt-24 md:pb-28">
            <div className="max-w-3xl space-y-6">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                  alt="Artispreneur Logo"
                  className="h-11 w-11 object-contain shrink-0"
                />
                <div>
                  <p className="text-xs uppercase tracking-[0.24em] text-[#C9A227] font-semibold">
                    ArtispreneurContracts
                  </p>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-white/50">
                    Powered by Artispreneur
                  </p>
                </div>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl lg:text-[64px] font-bold tracking-tight text-white leading-[1.06]">
                Music Contracts Drafted, Reviewed, and Signed in Minutes.
              </h1>

              <p className="text-base sm:text-lg text-white/65 max-w-2xl leading-relaxed">
                Protect your masters, splits, bookings, and brand deals with 30 artist-protective music industry agreements, a guided contract wizard, and built-in free electronic signing.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Button
                  asChild
                  className="h-12 px-6 bg-[#CC0000] hover:bg-[#b30000] text-white font-semibold text-sm sm:text-base"
                >
                  <Link href="/generate">
                    Launch Contract Wizard
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-12 px-6 border-white/20 bg-white/[0.03] hover:bg-white/[0.08] text-white text-sm sm:text-base"
                >
                  <a href="#preview">Preview Agreements</a>
                </Button>
                {user && (
                  <Link
                    href="/dashboard"
                    className="text-sm font-medium text-[#C9A227] hover:underline ml-1"
                  >
                    Open {profile?.stageName || profile?.displayName || "Your"} Vault →
                  </Link>
                )}
              </div>

              {/* Clean Typographic Metric Strip */}
              <div className="pt-8 mt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-6">
                <div>
                  <p className="font-serif text-2xl sm:text-3xl font-bold text-white tabular-nums">30</p>
                  <p className="text-xs text-white/50 mt-0.5">Music Contracts</p>
                </div>
                <div>
                  <p className="font-serif text-2xl sm:text-3xl font-bold text-[#C9A227] tabular-nums">$4.99</p>
                  <p className="text-xs text-white/50 mt-0.5">Monthly Unlimited</p>
                </div>
                <div>
                  <p className="font-serif text-2xl sm:text-3xl font-bold text-white tabular-nums">$9.99</p>
                  <p className="text-xs text-white/50 mt-0.5">Single Contract</p>
                </div>
                <div>
                  <p className="font-serif text-2xl sm:text-3xl font-bold text-white">Built-In</p>
                  <p className="text-xs text-white/50 mt-0.5">Free Internal E-Sign</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Live Contract Preview Section */}
        <ContractPreviewSection />

        {/* 30-Contract Branded Dossier Catalog */}
        <section id="library" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                Complete Music Business Library
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white mt-1.5">
                All 30 Branded Agreements
              </h2>
            </div>

            <div className="relative w-full md:w-80">
              <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search split sheet, beat lease, booking..."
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

          {/* Branded Dossier Card Grid (Zero Photos) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredContracts.map((contract, idx) => (
              <div
                key={contract.slug}
                className="group rounded-lg border border-white/[0.08] bg-[#0A0A0A] overflow-hidden flex flex-col hover:border-[#C9A227]/50 transition-colors"
              >
                <ContractBrandCover contract={contract} index={idx} />

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-serif text-lg font-bold text-white group-hover:text-[#C9A227] transition-colors">
                      {contract.name}
                    </h3>
                    <p className="text-sm text-white/55 mt-1.5 line-clamp-2 leading-relaxed">
                      {contract.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3 text-xs font-medium">
                    <Link
                      href={`/preview/${encodeURIComponent(contract.slug)}`}
                      className="text-white/55 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Link>
                    <Link
                      href={`/generate?template=${encodeURIComponent(contract.slug)}`}
                      className="text-[#C9A227] inline-flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform"
                    >
                      Draft in Wizard
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filteredContracts.length === 0 && (
            <div className="py-16 text-center rounded-lg border border-white/10 bg-[#0A0A0A]">
              <p className="text-white/60 text-sm">
                No contracts matched &ldquo;{searchQuery}&rdquo;. Try another keyword or ask the Contract Agent directly.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchQuery("")
                  setSelectedCategory("All")
                }}
                className="mt-4 border-white/15 bg-transparent text-white"
              >
                Reset Filters
              </Button>
            </div>
          )}
        </section>

        {/* How ArtispreneurContracts Works */}
        <section className="border-y border-white/[0.08] bg-[#080808]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-12">
            <div className="max-w-2xl">
              <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                Built for Real Music Deals
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white mt-1.5">
                From Studio Handshake to Signed PDF in One Workspace
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-3">
                <Sparkles className="h-6 w-6 text-[#C9A227]" />
                <h3 className="font-serif text-xl font-bold text-white">
                  Guided Wizard & Auto-Branding
                </h3>
                <p className="text-sm text-white/55 leading-relaxed">
                  Step through conversational paginated questions with clear required/skippable options — auto-filled from your Contract Arsenal and assembled deterministically at zero token cost.
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-3">
                <Scale className="h-6 w-6 text-[#C9A227]" />
                <h3 className="font-serif text-xl font-bold text-white">
                  Red / Yellow / Green Risk Review
                </h3>
                <p className="text-sm text-white/55 leading-relaxed">
                  Paste any contract sent to you by a label, manager, or brand to spot perpetual grants, work-for-hire traps, and cross-collateralization in plain English.
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 space-y-3">
                <PenTool className="h-6 w-6 text-[#C9A227]" />
                <h3 className="font-serif text-xl font-bold text-white">
                  Free Internal E-Sign Engine
                </h3>
                <p className="text-sm text-white/55 leading-relaxed">
                  Send contracts directly through our built-in SHA-256 sealed signing room with no paid e-sign API key required, plus downloadable executed PDFs and audit certificates.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Transparent Pricing Band */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24">
          <div className="rounded-xl border border-[#C9A227]/30 bg-gradient-to-br from-[#0F0C06] via-[#0A0A0A] to-[#0A0A0A] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-3 max-w-xl">
              <p className="text-xs uppercase tracking-[0.2em] text-[#C9A227] font-semibold">
                Artist-Friendly Pricing
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white">
                $9.99 Per Contract — or $4.99/mo Unlimited.
              </h2>
              <p className="text-sm sm:text-base text-white/60 leading-relaxed">
                Lock down every release, show, beat lease, and sponsorship without $400/hour legal retainers. Cancel your monthly membership anytime.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                asChild
                className="h-12 px-6 bg-[#C9A227] hover:bg-[#b59120] text-black font-semibold"
              >
                <Link href="/checkout/unlimited">
                  Start $4.99/mo Membership
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-12 px-6 border-white/20 bg-transparent text-white hover:bg-white/10"
              >
                <Link href="/pricing">Compare Plans</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-white/[0.08] bg-[#050505]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/artispreneur-logo_810f79e5.png"
              alt="Artispreneur"
              className="h-9 w-9 object-contain shrink-0"
            />
            <div>
              <p className="font-serif text-lg font-bold text-white">
                Artispreneur<span className="text-[#C9A227]">Contracts</span>
              </p>
              <p className="text-xs text-white/45 mt-0.5">
                Powered by Artispreneur · Music business legal templates & workflow tools (not a law firm).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-white/55">
            <Link href="/generate" className="hover:text-white transition-colors">
              Contract Agent
            </Link>
            <Link href="/templates" className="hover:text-white transition-colors">
              30 Templates
            </Link>
            <Link href="/pricing" className="hover:text-white transition-colors">
              Pricing
            </Link>
            <Link href="/dashboard" className="hover:text-white transition-colors">
              Vault Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
