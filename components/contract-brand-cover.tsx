"use client"

import React from "react"
import {
  Briefcase,
  Building2,
  Disc3,
  FileCheck2,
  FileSignature,
  Mic2,
  Music2,
  Shield,
  Sparkles,
} from "lucide-react"
import type { ContractTemplate } from "@/lib/contracts"

const CATEGORY_STYLES: Record<
  string,
  {
    accent: string
    tint: string
    code: string
    icon: React.ComponentType<{ className?: string }>
  }
> = {
  "Recording & Production": {
    accent: "#CC0000",
    tint: "from-[#1C0B0B] via-[#0E0A0A] to-[#080808]",
    code: "REC",
    icon: Disc3,
  },
  "Live Performance & Venue": {
    accent: "#C9A227",
    tint: "from-[#1A1409] via-[#0F0C08] to-[#080808]",
    code: "LIVE",
    icon: Mic2,
  },
  "Management & Booking": {
    accent: "#C9A227",
    tint: "from-[#18130B] via-[#0D0B09] to-[#080808]",
    code: "MGMT",
    icon: Briefcase,
  },
  "Songwriting & Publishing": {
    accent: "#D4AF37",
    tint: "from-[#19140A] via-[#0E0B08] to-[#080808]",
    code: "PUB",
    icon: Music2,
  },
  Licensing: {
    accent: "#CC0000",
    tint: "from-[#1A0D0B] via-[#0F0A0A] to-[#080808]",
    code: "LIC",
    icon: FileSignature,
  },
  "Brand & Content": {
    accent: "#C9A227",
    tint: "from-[#1B1209] via-[#0F0B08] to-[#080808]",
    code: "BRND",
    icon: Sparkles,
  },
  "Release Forms": {
    accent: "#B8860B",
    tint: "from-[#16120B] via-[#0D0B09] to-[#080808]",
    code: "REL",
    icon: FileCheck2,
  },
  "Business Formation": {
    accent: "#C9A227",
    tint: "from-[#14120E] via-[#0C0B0A] to-[#080808]",
    code: "CORP",
    icon: Building2,
  },
  "Protective & General": {
    accent: "#CC0000",
    tint: "from-[#170D0D] via-[#0D0A0A] to-[#080808]",
    code: "PROT",
    icon: Shield,
  },
}

interface ContractBrandCoverProps {
  contract: Pick<ContractTemplate, "name" | "category" | "fields" | "parties">
  index?: number
  compact?: boolean
}

export function ContractBrandCover({ contract, index, compact = false }: ContractBrandCoverProps) {
  const style = CATEGORY_STYLES[contract.category] || {
    accent: "#C9A227",
    tint: "from-[#16130C] via-[#0D0B09] to-[#080808]",
    code: "DOC",
    icon: FileSignature,
  }
  const Icon = style.icon
  const docNum = typeof index === "number" ? String(index + 1).padStart(2, "0") : "AC"

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br ${style.tint} border-b border-white/[0.08] select-none ${
        compact ? "px-5 py-4" : "px-5 py-5"
      }`}
    >
      {/* Subtle top accent bar */}
      <div
        className="absolute top-0 left-0 right-0 h-[2px] opacity-80"
        style={{ background: `linear-gradient(90deg, ${style.accent}, #C9A227, transparent)` }}
      />

      {/* Architectural subtle rule lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #C9A227 1px, transparent 1px), linear-gradient(to bottom, #C9A227 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      {/* Subtle embossed Artispreneur crest watermark */}
      <img
        src="/assets/aistudio/artispreneur-logo_810f79e5.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -bottom-5 h-28 w-28 object-contain opacity-[0.09]"
      />

      <div className="relative flex flex-col justify-between gap-4">
        {/* Top Brand Stamp & Doc ID */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-md border border-[#C9A227]/35 bg-black/60 p-1 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                alt="Artispreneur"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55 truncate">
                Artispreneur<span className="text-[#C9A227]">Contracts</span>
              </p>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/85 truncate">
                <Icon className="h-3 w-3 text-[#C9A227] shrink-0" />
                <span className="truncate">{contract.category}</span>
              </div>
            </div>
          </div>

          <span className="font-mono text-[11px] tracking-wider text-[#C9A227]/90 shrink-0 tabular-nums">
            {style.code}-{docNum}
          </span>
        </div>

        {/* Stylized Mini Branded Document Folio Preview */}
        {!compact && (
          <div className="rounded border border-white/[0.08] bg-black/45 px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif text-xs font-semibold text-white/90 truncate">
                {contract.name}
              </span>
              <span className="text-[10px] font-mono text-white/40 shrink-0 tabular-nums">
                {contract.fields.length} fields
              </span>
            </div>
            <div className="space-y-1.5 pt-0.5">
              <div className="h-1 w-full rounded-full bg-white/[0.08]" />
              <div className="h-1 w-5/6 rounded-full bg-white/[0.06]" />
              <div className="h-1 w-2/3 rounded-full bg-white/[0.05]" />
            </div>
            <div className="pt-1.5 flex items-center justify-between text-[10px] text-white/45 border-t border-white/[0.06]">
              <span className="truncate pr-2">
                {contract.parties.slice(0, 2).join(" × ")}
              </span>
              <span className="text-[#C9A227]/85 shrink-0 font-mono">E-SIGN READY</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
