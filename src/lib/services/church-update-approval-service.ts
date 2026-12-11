import { FieldValue } from "firebase-admin/firestore";

import {
  buildChurchProfilePath,
  isReservedChurchShareSlug,
  normalizeChurchShareSlug,
} from "@/lib/config/site";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  firestoreCollectionNames,
  mapChurchDocumentToChurchRecord,
  mapDraftToChurchDocument,
  stripUndefinedDeep,
  toIsoString,
} from "@/lib/firebase/firestore";
import {
  safeRevalidatePath,
  safeRevalidatePublicChurchContent,
} from "@/lib/revalidation";
import { createAuditLogInFirebase } from "@/lib/repositories/firebase-audit-log-repository";
import {
  getChurchDocumentByIdFromFirebase,
  saveChurchDocumentToFirebase,
} from "@/lib/repositories/firebase-church-repository";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";
import { sendRepresentativeUpdateApprovedNotification } from "@/lib/services/notification-service";
import { ChurchReviewConflictError } from "@/lib/services/review-errors";
import type {
  AppUserRecord,
  ChurchDocument,
  ChurchListingDraft,
  ChurchRecord,
  ChurchUpdateRequestRecord,
} from "@/lib/types/directory";

function normalizeUpdateRequestSnapshot(
  record: ChurchUpdateRequestRecord,
): ChurchUpdateRequestRecord {
  return {
    ...record,
    createdAt: toIsoString(record.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(record.updatedAt) ?? new Date().toISOString(),
    approvedAt: toIsoString(record.approvedAt),
    deniedAt: toIsoString(record.deniedAt),
    requestedChangesAt: toIsoString(record.requestedChangesAt),
  };
}

export function createApprovedChurchDocumentFromDraft(input: {
  churchDocument: ChurchDocument;
  proposedChanges: ChurchListingDraft;
  customShareSlug: string | null;
  updatedAt?: string;
}): ChurchDocument {
  const updatedAt = input.updatedAt ?? new Date().toISOString();
  const updatedDocument = mapDraftToChurchDocument(
    input.churchDocument.id,
    input.churchDocument.slug,
    input.proposedChanges,
    "published",
    input.churchDocument.createdAt,
    updatedAt,
  );

  updatedDocument.primaryRepresentativeId =
    input.churchDocument.primaryRepresentativeId ?? null;
  updatedDocument.autoPublishUpdates = input.churchDocument.autoPublishUpdates ?? false;
  updatedDocument.publishedAt = input.churchDocument.publishedAt ?? updatedAt;
  updatedDocument.lastVerifiedAt = updatedAt;
  updatedDocument.listingVerificationStatus = "current";
  updatedDocument.listingVerificationRequestedAt = null;
  updatedDocument.listingVerificationGraceEndsAt = null;
  updatedDocument.listingVerificationReminder7SentAt = null;
  updatedDocument.listingVerificationReminder3SentAt = null;
  updatedDocument.archivedAt = null;
  updatedDocument.archivedReason = null;
  updatedDocument.customShareSlug = input.customShareSlug;

  return updatedDocument;
}

export async function buildApprovedChurchRecordFromDraft(input: {
  church: ChurchRecord;
  proposedChanges: ChurchListingDraft;
  updatedAt?: string;
}) {
  const churchDocument = await getChurchDocumentByIdFromFirebase(input.church.id);

  if (!churchDocument) {
    throw new Error("The church listing could not be found.");
  }

  const normalizedCustomShareSlug = normalizeChurchShareSlug(
    input.proposedChanges.customShareSlug,
  );
  const updatedDocument = createApprovedChurchDocumentFromDraft({
    churchDocument,
    proposedChanges: input.proposedChanges,
    customShareSlug: normalizedCustomShareSlug ?? null,
    updatedAt: input.updatedAt,
  });

  await saveChurchDocumentToFirebase(updatedDocument);

  return mapChurchDocumentToChurchRecord(updatedDocument);
}

export interface UpdateApprovalTransactionClient {
  getUpdateRequest(updateRequestId: string): Promise<ChurchUpdateRequestRecord | null>;
  getChurchDocument(churchId: string): Promise<ChurchDocument | null>;
  getUser(userId: string): Promise<Pick<AppUserRecord, "id" | "email"> | null>;
  findChurchDocumentByCustomShareSlug(
    customShareSlug: string,
  ): Promise<ChurchDocument | null>;
  saveChurchDocument(churchDocument: ChurchDocument): void | Promise<void>;
  markUpdateRequestApproved(
    updateRequestId: string,
    changes: {
      status: "approved";
      approvedAt: string;
      updatedAt: string;
      reviewedBy: string;
      autoPublished: boolean;
    },
  ): void | Promise<void>;
}

export type UpdateApprovalTransactionOutcome =
  | {
      alreadyApproved: true;
      church: ChurchRecord;
      updateRequest: ChurchUpdateRequestRecord;
    }
  | {
      alreadyApproved: false;
      church: ChurchRecord;
      updateRequest: ChurchUpdateRequestRecord;
      approvedAt: string;
      submittedByEmail: string;
    };

export async function executeUpdateApprovalTransaction(
  client: UpdateApprovalTransactionClient,
  input: {
    updateRequestId: string;
    reviewerId: string;
    automated?: boolean;
    now?: string;
  },
): Promise<UpdateApprovalTransactionOutcome> {
  const updateRequest = await client.getUpdateRequest(input.updateRequestId);

  if (!updateRequest) {
    throw new Error("The church update request could not be found.");
  }

  const churchDocument = await client.getChurchDocument(updateRequest.churchId);

  // A retry of a completed approval must never reapply an older listing draft.
  if (updateRequest.status === "approved") {
    if (!churchDocument) {
      throw new Error("The church listing could not be found.");
    }

    return {
      alreadyApproved: true,
      church: mapChurchDocumentToChurchRecord(churchDocument),
      updateRequest,
    };
  }

  if (updateRequest.status !== "pending_review") {
    throw new ChurchReviewConflictError(
      "Only a pending church update request can be approved.",
    );
  }

  const submittedByUser = await client.getUser(updateRequest.submittedByUserId);

  if (!churchDocument || !submittedByUser?.email) {
    throw new Error("The church update request is missing linked review data.");
  }

  const normalizedCustomShareSlug =
    normalizeChurchShareSlug(updateRequest.proposedChanges.customShareSlug) ?? null;

  if (normalizedCustomShareSlug) {
    if (isReservedChurchShareSlug(normalizedCustomShareSlug)) {
      throw new Error("That custom share link is reserved. Please choose another.");
    }

    const existingByShareSlug = await client.findChurchDocumentByCustomShareSlug(
      normalizedCustomShareSlug,
    );

    if (existingByShareSlug && existingByShareSlug.id !== churchDocument.id) {
      throw new Error("That custom share link is already being used by another church.");
    }
  }

  const approvedAt = input.now ?? new Date().toISOString();
  const updatedDocument = createApprovedChurchDocumentFromDraft({
    churchDocument,
    proposedChanges: updateRequest.proposedChanges,
    customShareSlug: normalizedCustomShareSlug,
    updatedAt: approvedAt,
  });

  await client.saveChurchDocument(updatedDocument);
  await client.markUpdateRequestApproved(updateRequest.id, {
    status: "approved",
    approvedAt,
    updatedAt: approvedAt,
    reviewedBy: input.reviewerId,
    autoPublished: input.automated ?? false,
  });

  return {
    alreadyApproved: false,
    church: mapChurchDocumentToChurchRecord(updatedDocument),
    updateRequest,
    approvedAt,
    submittedByEmail: submittedByUser.email,
  };
}

export async function approvePendingChurchUpdateWithOutcome(input: {
  updateRequestId: string;
  reviewerId: string;
  reviewerType: "admin" | "system";
  automated?: boolean;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const outcome = await firestore.runTransaction(async (transaction) => {
    const client: UpdateApprovalTransactionClient = {
      async getUpdateRequest(updateRequestId) {
        const snapshot = await transaction.get(
          firestore
            .collection(firestoreCollectionNames.churchUpdateRequests)
            .doc(updateRequestId),
        );
        if (!snapshot.exists) {
          return null;
        }
        return normalizeUpdateRequestSnapshot(
          snapshot.data() as ChurchUpdateRequestRecord,
        );
      },
      async getChurchDocument(churchId) {
        const snapshot = await transaction.get(
          firestore.collection(firestoreCollectionNames.churches).doc(churchId),
        );
        return snapshot.exists ? (snapshot.data() as ChurchDocument) : null;
      },
      async getUser(userId) {
        const snapshot = await transaction.get(
          firestore.collection(firestoreCollectionNames.users).doc(userId),
        );
        return snapshot.exists
          ? (snapshot.data() as Pick<AppUserRecord, "id" | "email">)
          : null;
      },
      async findChurchDocumentByCustomShareSlug(customShareSlug) {
        const snapshot = await transaction.get(
          firestore
            .collection(firestoreCollectionNames.churches)
            .where("customShareSlug", "==", customShareSlug)
            .limit(1),
        );
        return (snapshot.docs[0]?.data() as ChurchDocument | undefined) ?? null;
      },
      saveChurchDocument(churchDocument) {
        transaction.set(
          firestore
            .collection(firestoreCollectionNames.churches)
            .doc(churchDocument.id),
          stripUndefinedDeep(churchDocument),
          { merge: true },
        );
      },
      markUpdateRequestApproved(updateRequestId, changes) {
        transaction.set(
          firestore
            .collection(firestoreCollectionNames.churchUpdateRequests)
            .doc(updateRequestId),
          {
            ...stripUndefinedDeep(changes),
            adminMessage: FieldValue.delete(),
          },
          { merge: true },
        );
      },
    };

    return executeUpdateApprovalTransaction(client, input);
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/updates");
  safeRevalidatePath(`/admin/updates/${outcome.updateRequest.id}`);
  safeRevalidatePath("/portal");
  safeRevalidatePath("/portal/updates");
  safeRevalidatePublicChurchContent([buildChurchProfilePath(outcome.church)]);

  if (outcome.alreadyApproved) {
    return outcome;
  }

  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: outcome.updateRequest.id,
    action: input.automated
      ? "ai_clear_update_auto_approved"
      : "admin_approved_update",
    actorId: input.reviewerId,
    actorType: input.reviewerType,
    before: outcome.updateRequest,
    after: {
      status: "approved",
      approvedAt: outcome.approvedAt,
      autoPublished: input.automated ?? false,
    },
    note: input.automated
      ? "A trusted server workflow auto-approved an eligible update after a clear advisory review."
      : "Representative listing updates were approved.",
  });
  await runNotificationBestEffort(() =>
    sendRepresentativeUpdateApprovedNotification({
      church: outcome.church,
      updateRequest: {
        ...outcome.updateRequest,
        status: "approved",
        approvedAt: outcome.approvedAt,
        autoPublished: input.automated ?? false,
      },
      representativeEmail: outcome.submittedByEmail,
    }),
  );

  return outcome;
}

export async function approvePendingChurchUpdate(input: {
  updateRequestId: string;
  reviewerId: string;
  reviewerType: "admin" | "system";
  automated?: boolean;
}) {
  const outcome = await approvePendingChurchUpdateWithOutcome(input);
  return outcome.church;
}
