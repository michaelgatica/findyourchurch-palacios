import type {
  ChurchRecord,
  PublicChurchInternalFieldName,
  PublicChurchRecord,
} from "@/lib/types/directory";

export const publicChurchInternalFieldNames: readonly PublicChurchInternalFieldName[] = [
  "listingVerificationStatus",
  "lastListingAcknowledgedAt",
  "lastRepresentativeActivityAt",
  "listingVerificationRequestedAt",
  "listingVerificationGraceEndsAt",
  "listingVerificationReminder7SentAt",
  "listingVerificationReminder3SentAt",
  "listingVerificationToken",
  "archivedAt",
  "archivedReason",
  "primaryRepresentativeId",
  "autoPublishUpdates",
  "submittedAt",
] as const;

/**
 * Projects a church record onto an allowlisted public DTO so internal
 * verification tokens, representative assignments, activity timestamps,
 * and workflow settings never cross into public SSR/RSC caches or payloads.
 */
export function toPublicChurchRecord(church: ChurchRecord): PublicChurchRecord {
  return {
    cityId: church.cityId,
    countyId: church.countyId,
    stateId: church.stateId,
    name: church.name,
    customShareSlug: church.customShareSlug ?? null,
    logoSrc: church.logoSrc ?? null,
    photos: church.photos,
    denomination: church.denomination,
    specificAffiliation: church.specificAffiliation,
    clergyLabel: church.clergyLabel,
    primaryClergyName: church.primaryClergyName,
    additionalLeaders: church.additionalLeaders,
    description: church.description,
    statementOfFaith: church.statementOfFaith,
    serviceTimes: church.serviceTimes,
    address: church.address,
    mailingAddress: church.mailingAddress ?? null,
    phone: church.phone,
    email: church.email,
    website: church.website,
    socialLinks: church.socialLinks,
    worshipStyle: church.worshipStyle,
    languages: church.languages,
    features: church.features,
    accessibilityDetails: church.accessibilityDetails,
    visitorParkingDetails: church.visitorParkingDetails,
    firstTimeVisitorNotes: church.firstTimeVisitorNotes,
    livestreamDetails: church.livestreamDetails,
    onlineGivingUrl: church.onlineGivingUrl,
    ministryTags: church.ministryTags,
    lastVerifiedAt: church.lastVerifiedAt ?? null,
    id: church.id,
    slug: church.slug,
    status: church.status,
    createdAt: church.createdAt,
    updatedAt: church.updatedAt,
    publishedAt: church.publishedAt ?? null,
    isSeedContent: church.isSeedContent,
  };
}
