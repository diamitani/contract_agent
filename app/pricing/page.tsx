"use client"

import Link from "next/link"
import { ArrowRight, Check, Crown, FileText, ShieldCheck, Zap } from "lucide-react"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

const PLANS = [
  {
    name: "Free Library Preview",
    price: "$0",
    cadence: "forever",
    summary: "Explore all 30 music industry agreements before you commit.",
    features: [
      "Browse all 30 music contract templates",
      "Preview full legal text & intake checklist",
      "Instant deterministic risk-pattern scan",
      "No credit card required",
    ],
    cta: "Browse 30 Templates",
    href: "/templates",
    featured: false,
    icon: FileText,
  },
  {
    name: "Single Contract",
    price: "$9.99",
    cadence: "per contract",
    summary: "Pay once when you need a single deal drafted and signed fast.",
    features: [
      "1 complete customized contract from all 30 templates",
      "Instant template assembly + custom clause addendum",
      "Download formal PDF & editable DOCX",
      "Built-in electronic signing + SHA-256 certificate",
      "Saved permanently in your Firebase cloud vault",
    ],
    cta: "Draft a Contract",
    href: "/checkout/per_contract",
    featured: false,
    icon: Zap,
  },
  {
    name: "Monthly Membership",
    price: "$4.99",
    cadence: "/month",
    summary: "Best value for active artists, producers, managers, and labels.",
    features: [
      "Unlimited contracts across all 30 music templates",
      "Full AI Contract Agent chat & bespoke clause drafting",
      "Red / Yellow / Green contract risk review & clause explainer",
      "Unlimited built-in e-signing + OpenSign & Documenso hook",
      "Cloud contract vault & execution audit tracking",
      "Cancel anytime — less than half the price of a single contract",
    ],
    cta: "Start $4.99/mo Membership",
    href: "/checkout/unlimited",
    featured: true,
    icon: Crown,
  },
]

const FAQS = [
  {
    question: "Why is the Monthly Membership ($4.99/mo) cheaper than a Single Contract ($9.99)?",
    answer:
      "We built ArtispreneurContracts so working artists can protect every single session, show, and release without worrying about per-document fees. If you only want a one-time checkout without a subscription, Single Contract is $9.99. If you create even one contract, the $4.99/month membership immediately saves you 50% and unlocks unlimited drafting, reviews, and e-signatures.",
  },
  {
    question: "How many music contract templates are included?",
    answer:
      "All 30 music industry templates are included — covering split sheets, producer royalties, exclusive & non-exclusive beat licenses, recording contracts, management, live bookings, venue rentals, sync licenses, brand sponsorships, NDAs, LLC operating agreements, and release forms.",
  },
  {
    question: "How does electronic signing work?",
    answer:
      "Every contract can be sent directly through our built-in electronic signing room (with drawn or typed signatures, SHA-256 document hashing, and a downloadable executed PDF certificate) or dispatched through open-source OpenSign and Documenso integrations.",
  },
  {
    question: "Are these contracts a substitute for an entertainment attorney?",
    answer:
      "Our library is built on music-industry standards with artist-protective defaults, and we include plain-English guides and negotiation notes with every draft. For major label deals, long-term exclusivity, or six-figure advances, we always recommend a final review by a licensed entertainment attorney.",
  },
]

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      <Header />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-20">
        {/* Hero */}
        <section className="max-w-3xl mx-auto text-center space-y-5">
          <img
            src="/assets/aistudio/artispreneur-logo_810f79e5.png"
            alt="Artispreneur"
            className="h-12 w-12 mx-auto object-contain"
          />
          <p className="text-xs uppercase tracking-[0.22em] text-[#C9A227] font-semibold">
            ArtispreneurContracts · Powered by Artispreneur
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-white">
            Simple Pricing Built for Independent Artists
          </h1>
          <p className="text-base sm:text-lg text-white/60 leading-relaxed">
            Pay <span className="text-white font-semibold tabular-nums">$9.99</span> for a single contract or unlock unlimited drafting, AI contract review, and e-signatures for{" "}
            <span className="text-[#C9A227] font-semibold tabular-nums">$4.99/month</span>.
          </p>
        </section>

        {/* Pricing Grid */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {PLANS.map((plan) => {
            const Icon = plan.icon
            return (
              <div
                key={plan.name}
                className={`rounded-lg border p-7 flex flex-col justify-between transition-colors ${
                  plan.featured
                    ? "border-[#C9A227] bg-[#0D0B07]"
                    : "border-white/10 bg-[#0A0A0A] hover:border-white/20"
                }`}
              >
                <div className="space-y-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="h-10 w-10 rounded-md border border-white/10 bg-white/[0.04] flex items-center justify-center">
                      <Icon
                        className={`h-5 w-5 ${plan.featured ? "text-[#C9A227]" : "text-white/75"}`}
                      />
                    </div>
                    {plan.featured && (
                      <span className="text-[11px] uppercase tracking-[0.18em] text-[#C9A227] font-semibold">
                        Best Value
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="font-serif text-2xl font-bold text-white">{plan.name}</h2>
                    <p className="text-sm text-white/55 mt-1.5 leading-relaxed">{plan.summary}</p>
                  </div>

                  <div className="pt-2 pb-4 border-b border-white/10 flex items-baseline gap-2">
                    <span className="font-serif text-5xl font-bold text-white tabular-nums">
                      {plan.price}
                    </span>
                    <span className="text-sm text-white/50">{plan.cadence}</span>
                  </div>

                  <ul className="space-y-3">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 text-sm text-white/75">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            plan.featured ? "text-[#C9A227]" : "text-emerald-400"
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-8">
                  <Button
                    asChild
                    className={`w-full h-11 font-semibold ${
                      plan.featured
                        ? "bg-[#C9A227] hover:bg-[#b59120] text-black"
                        : plan.price === "$0"
                          ? "bg-white/10 hover:bg-white/15 text-white"
                          : "bg-[#CC0000] hover:bg-[#b30000] text-white"
                    }`}
                  >
                    <Link href={plan.href}>
                      {plan.cta}
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </Link>
                  </Button>
                </div>
              </div>
            )
          })}
        </section>

        {/* Assurance Strip */}
        <section className="rounded-lg border border-white/10 bg-[#0A0A0A] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-6 w-6 text-[#C9A227] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-serif text-lg font-bold text-white">
                Artist-First Terms & Zero Lock-In
              </h3>
              <p className="text-sm text-white/55 mt-1">
                Every contract you draft stays in your cloud vault forever, even if you pause or cancel your $4.99/month membership.
              </p>
            </div>
          </div>
          <Button
            asChild
            variant="outline"
            className="border-white/15 bg-transparent text-white hover:bg-white/10 shrink-0"
          >
            <Link href="/generate">Try Contract Agent</Link>
          </Button>
        </section>

        {/* FAQ */}
        <section className="max-w-3xl mx-auto space-y-6">
          <div className="text-center">
            <h2 className="font-serif text-3xl font-bold text-white">Frequently Asked Questions</h2>
          </div>
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((faq, idx) => (
              <AccordionItem key={idx} value={`faq-${idx}`} className="border-white/10">
                <AccordionTrigger className="text-left text-white hover:text-[#C9A227] text-base">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-white/60 leading-relaxed">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>
    </div>
  )
}
