import contractsJson from "./contracts-data.json"

export interface ContractField {
  id: string
  name: string
  label: string
  type: "text" | "email" | "date" | "number" | "textarea" | "select" | "currency" | "percentage"
  placeholder?: string
  description?: string
  required: boolean
  options?: string[]
}

export interface ContractRiskFlag {
  severity: string
  text: string
}

export interface ContractTemplate {
  id: string
  slug: string
  name: string
  description: string
  category: string
  categoryKey: string
  image: string
  parties: string[]
  rightsAffected: string[]
  moneyFields: string[]
  controlFields: string[]
  intakeQuestions: string[]
  riskFlags: ContractRiskFlag[]
  fields: ContractField[]
  pdfUrl: string
}

export const categoryImages: Record<string, string> = {
  "Recording & Production": "/images/contracts/recording_production.jpg",
  "Live Performance & Venue": "/images/contracts/live_booking.jpg",
  "Management & Booking": "/images/contracts/management_business.jpg",
  "Songwriting & Publishing": "/images/contracts/songwriting_publishing.jpg",
  Licensing: "/images/contracts/licensing_sync.jpg",
  "Brand & Content": "/images/contracts/brand_media.jpg",
  "Release Forms": "/images/contracts/brand_media.jpg",
  "Business Formation": "/images/contracts/management_business.jpg",
  "Protective & General": "/images/contracts/management_business.jpg",
}

export const categoryColors: Record<string, { from: string; to: string }> = {
  "Recording & Production": { from: "#8B1E1E", to: "#C9A227" },
  "Live Performance & Venue": { from: "#7C2D12", to: "#C9A227" },
  "Management & Booking": { from: "#3F2E18", to: "#C9A227" },
  "Songwriting & Publishing": { from: "#5C3D1E", to: "#C9A227" },
  Licensing: { from: "#6B2118", to: "#C9A227" },
  "Brand & Content": { from: "#4A2511", to: "#C9A227" },
  "Release Forms": { from: "#3B1D1D", to: "#C9A227" },
  "Business Formation": { from: "#2E2618", to: "#C9A227" },
  "Protective & General": { from: "#3A281A", to: "#C9A227" },
}

const LEGACY_SLUG_MAP: Record<string, string> = {
  "influencer-agreement": "influencer-content-creator-agreement",
  "music-production-agreement": "production-agreement",
  "recording-agreement": "artist-label-recording-agreement",
  "management-agreement": "artist-management-agreement",
  "booking-agreement": "artist-booking-agreement",
  "sponsorship-agreement": "brand-sponsorship-agreement",
  "venue-contract": "venue-performance-agreement",
  "dj-agreement": "dj-booking-agreement",
  "beat-lease-agreement": "non-exclusive-beat-license-agreement",
  "exclusive-beat-agreement": "exclusive-beat-license-agreement",
  "sync-license": "sync-master-use-license-agreement",
  "distribution-agreement": "music-distribution-agreement",
  "merchandise-agreement": "merchandise-license-agreement",
  "talent-release": "talent-likeness-release-form",
  "nda-agreement": "nda-non-circumvention-agreement",
  "studio-agreement": "studio-time-agreement",
  "producer-agreement": "producer-composer-agreement",
  "collaboration-agreement": "songwriter-collaboration-agreement",
  "publishing-agreement": "joint-venture-publishing-agreement",
  "operating-agreement": "llc-operating-agreement",
  "contractor-agreement": "independent-contractor-agreement",
}

export const contractTemplates: ContractTemplate[] = contractsJson as ContractTemplate[]
export const contracts: ContractTemplate[] = contractTemplates

export function getContractBySlug(slug: string): ContractTemplate | undefined {
  if (!slug) return undefined
  const clean = slug.trim().toLowerCase()
  const canonical = LEGACY_SLUG_MAP[clean] || clean
  return contractTemplates.find((c) => c.slug === canonical)
}

export function getContractImage(contract: Pick<ContractTemplate, "image" | "category">): string {
  return contract.image || categoryImages[contract.category] || "/images/contracts/management_business.jpg"
}
