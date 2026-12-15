import type { ContractTemplate } from "./contracts"
import type { ArtistProfile } from "./firebase/provider"

/**
 * Maps a user's saved Contract Arsenal (legal name, stage/LLC name, address,
 * contact details, default pricing, deposit %, payment terms, governing state, PRO)
 * onto the dynamic fields of any of the 30 music contract templates.
 */
export function buildArsenalPrefill(
  template: ContractTemplate,
  profile: ArtistProfile | null,
): Record<string, string> {
  if (!profile) return {}
  const d = profile.contractDefaults || {}

  const fullAddress = [d.businessAddress, d.cityStateZip].filter(Boolean).join(", ")
  const brandEntity = d.businessName || profile.stageName || d.legalName || profile.displayName || ""
  const artistIdentity =
    d.legalName && profile.stageName && d.legalName !== profile.stageName
      ? `${d.legalName} p/k/a ${profile.stageName}`
      : profile.stageName || d.legalName || d.businessName || profile.displayName || ""
  const contactEmail = d.contactEmail || profile.email || ""
  const isBeatLease = template.slug.includes("non-exclusive-beat")
  const isExclusiveBeat = template.slug.includes("exclusive-beat")
  const isLiveBooking =
    template.category === "Live Performance & Venue" ||
    template.slug.includes("booking") ||
    template.slug.includes("dj-")

  const prefilled: Record<string, string> = {}

  for (const field of template.fields) {
    const key = `${field.name} ${field.label}`.toLowerCase()

    if (
      key.includes("artist") ||
      key.includes("band") ||
      key.includes("talent") ||
      key.includes("creator") ||
      key.includes("performer") ||
      key.includes("dj") ||
      key.includes("party_1") ||
      key.includes("primary_party") ||
      key.includes("writer_1") ||
      key.includes("licensor")
    ) {
      if (artistIdentity) prefilled[field.name] = artistIdentity
      continue
    }

    if (
      key.includes("producer") &&
      (profile.artistType || "").toLowerCase().includes("producer")
    ) {
      if (brandEntity) prefilled[field.name] = brandEntity
      continue
    }

    if (key.includes("company") || key.includes("llc") || key.includes("business_name")) {
      if (d.businessName) prefilled[field.name] = d.businessName
      continue
    }

    if (key.includes("email")) {
      if (contactEmail) prefilled[field.name] = contactEmail
      continue
    }

    if (key.includes("phone") || key.includes("telephone")) {
      if (d.phone) prefilled[field.name] = d.phone
      continue
    }

    if (key.includes("address") && !key.includes("venue")) {
      if (fullAddress) prefilled[field.name] = fullAddress
      continue
    }

    if (key.includes("state") || key.includes("governing") || key.includes("jurisdiction")) {
      if (d.defaultState) prefilled[field.name] = d.defaultState
      continue
    }

    if (key.includes("deposit")) {
      if (d.defaultDepositPercent) prefilled[field.name] = d.defaultDepositPercent
      continue
    }

    if (key.includes("royalt") || key.includes("split") || key.includes("points")) {
      if (d.defaultRoyaltySplit) prefilled[field.name] = d.defaultRoyaltySplit
      continue
    }

    if (key.includes("payment_term") || key.includes("payment_schedule")) {
      if (d.defaultPaymentTerms) prefilled[field.name] = d.defaultPaymentTerms
      continue
    }

    if (key.includes("cancel")) {
      if (d.defaultCancellationNotice) prefilled[field.name] = d.defaultCancellationNotice
      continue
    }

    if (key.includes("pro") && (key.includes("ascap") || key.includes("affiliation"))) {
      if (d.proAffiliation) prefilled[field.name] = d.proAffiliation
      continue
    }

    if (
      key.includes("fee") ||
      key.includes("price") ||
      key.includes("compensation") ||
      key.includes("rate") ||
      key.includes("amount")
    ) {
      if (isBeatLease && d.defaultBeatLeaseFee) {
        prefilled[field.name] = d.defaultBeatLeaseFee
      } else if (isExclusiveBeat && d.defaultExclusiveFee) {
        prefilled[field.name] = d.defaultExclusiveFee
      } else if (isLiveBooking && d.defaultBookingFee) {
        prefilled[field.name] = d.defaultBookingFee
      } else if (d.defaultBookingFee) {
        prefilled[field.name] = d.defaultBookingFee
      }
      continue
    }
  }

  return prefilled
}

export function buildBrandingHeader(profile: ArtistProfile | null): {
  brandName?: string
  brandTagline?: string
  address?: string
  contactEmail?: string
  phone?: string
  website?: string
  proAffiliation?: string
} | undefined {
  if (!profile) return undefined
  const d = profile.contractDefaults || {}
  const address = [d.businessAddress, d.cityStateZip].filter(Boolean).join(", ")
  const brandName = d.businessName || profile.stageName || d.legalName || profile.displayName
  if (!brandName && !address && !d.phone && !d.brandTagline) return undefined
  return {
    brandName,
    brandTagline: d.brandTagline,
    address,
    contactEmail: d.contactEmail || profile.email,
    phone: d.phone,
    website: d.website,
    proAffiliation: d.proAffiliation,
  }
}
