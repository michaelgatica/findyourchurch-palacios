import { buildChurchProfilePath } from "@/lib/config/site";
import {
  createTag,
  mapDraftToChurchDocument,
} from "@/lib/firebase/firestore";
import { normalizeServiceTimeInput } from "@/lib/service-time-options";
import { uploadChurchAssetsToFirebaseStorage } from "@/lib/firebase/storage";
import {
  safeRevalidatePath,
  safeRevalidatePublicChurchContent,
} from "@/lib/revalidation";
import { createAuditLogInFirebase } from "@/lib/repositories/firebase-audit-log-repository";
import {
  getChurchByIdFromFirebase,
  getChurchDocumentByIdFromFirebase,
  saveChurchDocumentToFirebase,
} from "@/lib/repositories/firebase-church-repository";
import {
  createChurchUpdateRequestInFirebase,
  getChurchUpdateRequestById,
  listChurchUpdateRequests,
  updateChurchUpdateRequestInFirebase,
} from "@/lib/repositories/firebase-update-request-repository";
import type { ChurchListingDraft, ChurchPhoto, ChurchRecord } from "@/lib/types/directory";
import type {
  ValidatedChurchListingUpdateInput,
  ValidatedUploadFile,
} from "@/lib/validation/church-listing-update";

import {
  sendRepresentativeUpdateAutoPublishedNotification,
  sendRepresentativeUpdateSubmittedNotification,
} from "@/lib/services/notification-service";
import {
  getAiListingReviewConfiguration,
  scheduleChurchUpdateAiReview,
} from "@/lib/services/church-update-ai-review-service";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";

function createUploadedPhotoRecords(
  churchName: string,
  uploads: Awaited<ReturnType<typeof uploadChurchAssetsToFirebaseStorage>>,
  existingPhotoCount: number,
) {
  return uploads
    .filter((uploadRecord) => uploadRecord.kind === "photo")
    .map<ChurchPhoto>((uploadRecord, index) => ({
      id: uploadRecord.id,
      src: uploadRecord.downloadUrl ?? uploadRecord.relativePath,
      alt: `${churchName} church photo ${existingPhotoCount + index + 1}`,
      sortOrder: existingPhotoCount + index + 1,
    }));
}

function normalizeAddressPart(value: string | null | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function hasPhysicalAddressChanged(
  previousAddress: ChurchRecord["address"],
  nextInput: Pick<
    ValidatedChurchListingUpdateInput,
    "addressLine1" | "addressLine2" | "city" | "stateCode" | "postalCode"
  >,
) {
  return (
    normalizeAddressPart(previousAddress.line1) !==
      normalizeAddressPart(nextInput.addressLine1) ||
    normalizeAddressPart(previousAddress.line2) !==
      normalizeAddressPart(nextInput.addressLine2) ||
    normalizeAddressPart(previousAddress.city) !==
      normalizeAddressPart(nextInput.city) ||
    normalizeAddressPart(previousAddress.stateCode) !==
      normalizeAddressPart(nextInput.stateCode) ||
    normalizeAddressPart(previousAddress.postalCode) !==
      normalizeAddressPart(nextInput.postalCode)
  );
}

export function buildChurchDraftFromUpdateInput(input: {
  currentChurch: ChurchRecord;
  validatedInput: ValidatedChurchListingUpdateInput;
  uploads: Awaited<ReturnType<typeof uploadChurchAssetsToFirebaseStorage>>;
  existingLogoSrc?: string | null;
}): ChurchListingDraft {
  const logoUpload = input.uploads.find((uploadRecord) => uploadRecord.kind === "logo");
  const existingPhotos = input.validatedInput.selectedExistingPhotos.map((photo, index) => ({
    ...photo,
    sortOrder: index + 1,
  }));
  const uploadedPhotos = createUploadedPhotoRecords(
    input.validatedInput.churchName,
    input.uploads,
    existingPhotos.length,
  );
  const addressChanged = hasPhysicalAddressChanged(
    input.currentChurch.address,
    input.validatedInput,
  );

  return {
    cityId: input.validatedInput.cityId,
    countyId: input.validatedInput.countyId,
    stateId: input.validatedInput.stateId,
    name: input.validatedInput.churchName,
    customShareSlug: input.validatedInput.customShareSlug ?? null,
    logoSrc:
      logoUpload?.downloadUrl ??
      logoUpload?.relativePath ??
      (input.validatedInput.removeLogo
        ? null
        : input.existingLogoSrc !== undefined
          ? input.existingLogoSrc
          : input.currentChurch.logoSrc ?? null),
    photos: [...existingPhotos, ...uploadedPhotos],
    denomination: input.validatedInput.denomination,
    specificAffiliation: input.validatedInput.specificAffiliation,
    clergyLabel: input.validatedInput.clergyName
      ? "Pastor / Priest / Reverend"
      : input.currentChurch.clergyLabel,
    primaryClergyName: input.validatedInput.clergyName,
    additionalLeaders: input.validatedInput.additionalLeaders,
    description: input.validatedInput.shortDescription,
    statementOfFaith: input.validatedInput.statementOfFaith,
    serviceTimes: input.validatedInput.serviceTimes.map(normalizeServiceTimeInput),
    address: {
      line1: input.validatedInput.addressLine1,
      line2: input.validatedInput.addressLine2,
      city: input.validatedInput.city,
      stateCode: input.validatedInput.stateCode,
      postalCode: input.validatedInput.postalCode,
      countyId: input.validatedInput.countyId,
      countryCode: "US",
      latitude: addressChanged ? null : input.currentChurch.address.latitude ?? null,
      longitude: addressChanged ? null : input.currentChurch.address.longitude ?? null,
    },
    mailingAddress: input.validatedInput.mailingAddressLine1
      ? {
          line1: input.validatedInput.mailingAddressLine1,
          line2: input.validatedInput.mailingAddressLine2,
          city: input.validatedInput.mailingCity ?? input.validatedInput.city,
          stateCode: input.validatedInput.mailingStateCode ?? input.validatedInput.stateCode,
          postalCode: input.validatedInput.mailingPostalCode ?? input.validatedInput.postalCode,
          countryCode: "US",
          latitude: null,
          longitude: null,
        }
      : null,
    phone: input.validatedInput.phone,
    email: input.validatedInput.email,
    website: input.validatedInput.websiteUrl,
    socialLinks: {
      facebook: input.validatedInput.facebookUrl,
      instagram: input.validatedInput.instagramUrl,
      youtube: input.validatedInput.youtubeUrl,
    },
    worshipStyle: input.validatedInput.worshipStyle,
    languages: input.validatedInput.languages,
    features: {
      childrenMinistry: input.validatedInput.childrenMinistryAvailable,
      youthMinistry: input.validatedInput.youthMinistryAvailable,
      nurseryCare: input.validatedInput.nurseryCareAvailable,
      spanishService: input.validatedInput.spanishServiceAvailable,
      livestream: input.validatedInput.livestreamAvailable,
      wheelchairAccessible: input.validatedInput.wheelchairAccessible,
    },
    accessibilityDetails: input.validatedInput.accessibilityDetails,
    visitorParkingDetails: input.validatedInput.visitorParkingDetails,
    firstTimeVisitorNotes: input.validatedInput.firstTimeVisitorNotes,
    livestreamDetails: input.currentChurch.livestreamDetails,
    onlineGivingUrl: input.validatedInput.onlineGivingUrl,
    ministryTags: input.validatedInput.ministryTags.map(createTag),
    lastVerifiedAt: input.currentChurch.lastVerifiedAt ?? null,
  };
}

export async function submitRepresentativeChurchUpdate(input: {
  currentChurch: ChurchRecord;
  validatedInput: ValidatedChurchListingUpdateInput;
  uploads: {
    churchLogo?: ValidatedUploadFile;
    churchPhotos: ValidatedUploadFile[];
  };
  submittedByUserId: string;
  submittedByRepresentativeId: string;
  representativeEmail: string;
  resubmissionUpdateRequestId?: string;
}) {
  const currentChurch =
    (await getChurchByIdFromFirebase(input.currentChurch.id)) ?? input.currentChurch;
  const resubmittedUpdateRequest = input.resubmissionUpdateRequestId
    ? await getChurchUpdateRequestById(input.resubmissionUpdateRequestId)
    : null;

  if (input.resubmissionUpdateRequestId) {
    if (!resubmittedUpdateRequest) {
      throw new Error("The requested update draft could not be found.");
    }

    if (
      resubmittedUpdateRequest.churchId !== currentChurch.id ||
      resubmittedUpdateRequest.submittedByUserId !== input.submittedByUserId ||
      resubmittedUpdateRequest.submittedByRepresentativeId !==
        input.submittedByRepresentativeId
    ) {
      throw new Error("You can only resubmit your own church update requests.");
    }

    if (resubmittedUpdateRequest.status !== "changes_requested") {
      throw new Error("This update request is not waiting on requested changes.");
    }
  }

  const uploadedAssets = await uploadChurchAssetsToFirebaseStorage(
    input.currentChurch.id,
    input.uploads,
  );
  const proposedChanges = buildChurchDraftFromUpdateInput({
    currentChurch,
    validatedInput: input.validatedInput,
    uploads: uploadedAssets,
    existingLogoSrc: resubmittedUpdateRequest?.proposedChanges.logoSrc,
  });
  const now = new Date().toISOString();

  const aiReviewMode = getAiListingReviewConfiguration().mode;

  if (currentChurch.autoPublishUpdates && aiReviewMode !== "auto_clear") {
    const churchDocument = await getChurchDocumentByIdFromFirebase(input.currentChurch.id);

    if (!churchDocument) {
      throw new Error("The church listing could not be found.");
    }

    const updatedChurchDocument = mapDraftToChurchDocument(
      input.currentChurch.id,
      input.currentChurch.slug,
      proposedChanges,
      "published",
      churchDocument.createdAt,
      now,
    );

    updatedChurchDocument.primaryRepresentativeId =
      churchDocument.primaryRepresentativeId ?? null;
    updatedChurchDocument.autoPublishUpdates =
      churchDocument.autoPublishUpdates ?? false;
    updatedChurchDocument.publishedAt = churchDocument.publishedAt ?? now;
    updatedChurchDocument.lastVerifiedAt = now;
    updatedChurchDocument.lastRepresentativeActivityAt = now;
    updatedChurchDocument.listingVerificationStatus = "current";
    updatedChurchDocument.listingVerificationRequestedAt = null;
    updatedChurchDocument.listingVerificationGraceEndsAt = null;
    updatedChurchDocument.listingVerificationReminder7SentAt = null;
    updatedChurchDocument.listingVerificationReminder3SentAt = null;
    updatedChurchDocument.archivedAt = null;
    updatedChurchDocument.archivedReason = null;

    const updatedChurch = await saveChurchDocumentToFirebase(updatedChurchDocument);
    const updateRequest = await createChurchUpdateRequestInFirebase({
      churchId: currentChurch.id,
      submittedByUserId: input.submittedByUserId,
      submittedByRepresentativeId: input.submittedByRepresentativeId,
      proposedChanges,
      status: "approved",
      source: "church_portal",
      autoPublished: true,
      reviewedBy: input.submittedByUserId,
      approvedAt: now,
    });

    safeRevalidatePath("/portal");
    safeRevalidatePath("/portal/church");
    safeRevalidatePath("/portal/updates");
    safeRevalidatePath("/admin");
    safeRevalidatePath("/admin/updates");
    safeRevalidatePublicChurchContent([buildChurchProfilePath(updatedChurch)]);

    await createAuditLogInFirebase({
      entityType: "churchUpdateRequest",
      entityId: updateRequest.id,
      action: "representative_listing_update_auto_published",
      actorId: input.submittedByUserId,
      actorType: "church_rep",
      after: updateRequest,
      note: "Representative changes were auto-published immediately.",
    });
    await runNotificationBestEffort(() =>
      sendRepresentativeUpdateAutoPublishedNotification({
        church: updatedChurch,
        representativeEmail: input.representativeEmail,
        updateRequest,
      }),
    );

    return {
      mode: "auto_published" as const,
      church: updatedChurch,
      updateRequest,
    };
  }

  if (resubmittedUpdateRequest) {
    await updateChurchUpdateRequestInFirebase(resubmittedUpdateRequest.id, {
      proposedChanges,
      status: "pending_review",
      autoPublished: false,
      reviewedBy: undefined,
      approvedAt: null,
      deniedAt: null,
    });
  }

  const updateRequest =
    resubmittedUpdateRequest
      ? {
          ...resubmittedUpdateRequest,
          proposedChanges,
          status: "pending_review" as const,
          updatedAt: now,
          autoPublished: false,
          approvedAt: null,
          deniedAt: null,
        }
      : await createChurchUpdateRequestInFirebase({
          churchId: currentChurch.id,
          submittedByUserId: input.submittedByUserId,
          submittedByRepresentativeId: input.submittedByRepresentativeId,
          proposedChanges,
        });

  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: updateRequest.id,
    action: resubmittedUpdateRequest
      ? "representative_listing_update_resubmitted"
      : "representative_listing_update_submitted",
    actorId: input.submittedByUserId,
    actorType: "church_rep",
    before: resubmittedUpdateRequest ?? undefined,
    after: updateRequest,
    note: resubmittedUpdateRequest
      ? "Representative revised a changes-requested listing update."
      : "Representative listing changes were submitted for admin review.",
  });
  await runNotificationBestEffort(() =>
    sendRepresentativeUpdateSubmittedNotification({
      church: currentChurch,
      representativeEmail: input.representativeEmail,
      updateRequest,
    }),
  );

  try {
    await scheduleChurchUpdateAiReview(updateRequest);
  } catch {
    // AI review is an optional recommendation. The already-persisted update
    // stays in the existing human pending-review workflow if queuing fails.
  }

  safeRevalidatePath("/portal");
  safeRevalidatePath("/portal/updates");
  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/updates");

  return {
      mode: "pending_review" as const,
      church: currentChurch,
      updateRequest,
    };
}

export async function getRepresentativeUpdateActivity(churchId: string) {
  return listChurchUpdateRequests({
    churchId,
    limit: 10,
  });
}

export async function getLatestChangesRequestedUpdateDraft(input: {
  churchId: string;
  submittedByUserId: string;
}) {
  const updateRequests = await listChurchUpdateRequests({
    churchId: input.churchId,
    submittedByUserId: input.submittedByUserId,
    status: "changes_requested",
    limit: 1,
  });

  return updateRequests[0] ?? null;
}

export function mergeChurchRecordWithDraft(
  church: ChurchRecord,
  proposedChanges: ChurchListingDraft,
): ChurchRecord {
  return {
    ...church,
    ...proposedChanges,
    id: church.id,
    slug: church.slug,
    status: church.status,
    primaryRepresentativeId: church.primaryRepresentativeId,
    autoPublishUpdates: church.autoPublishUpdates,
    listingVerificationStatus: church.listingVerificationStatus,
    lastListingAcknowledgedAt: church.lastListingAcknowledgedAt,
    lastRepresentativeActivityAt: church.lastRepresentativeActivityAt,
    listingVerificationRequestedAt: church.listingVerificationRequestedAt,
    listingVerificationGraceEndsAt: church.listingVerificationGraceEndsAt,
    listingVerificationReminder7SentAt: church.listingVerificationReminder7SentAt,
    listingVerificationReminder3SentAt: church.listingVerificationReminder3SentAt,
    listingVerificationToken: church.listingVerificationToken,
    archivedAt: church.archivedAt,
    archivedReason: church.archivedReason,
    createdAt: church.createdAt,
    updatedAt: church.updatedAt,
    publishedAt: church.publishedAt,
  };
}
