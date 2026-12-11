import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  firestoreCollectionNames,
  mapChurchDocumentToChurchRecord,
  stripUndefinedDeep,
  toIsoString,
} from "@/lib/firebase/firestore";
import { safeRevalidatePath } from "@/lib/revalidation";
import { createAuditLogInFirebase, listAuditLogsForEntity } from "@/lib/repositories/firebase-audit-log-repository";
import { getChurchByIdFromFirebase } from "@/lib/repositories/firebase-church-repository";
import { listEmailLogsForEntity } from "@/lib/repositories/firebase-email-log-repository";
import { getChurchUpdateAiReviewByUpdateRequestId } from "@/lib/repositories/firebase-update-ai-review-repository";
import {
  createMessageInFirebase,
  listMessagesForUpdateRequest,
} from "@/lib/repositories/firebase-message-repository";
import { getRepresentativeById } from "@/lib/repositories/firebase-representative-repository";
import {
  getChurchUpdateRequestById,
  listChurchUpdateRequests,
  updateChurchUpdateRequestInFirebase,
} from "@/lib/repositories/firebase-update-request-repository";
import { getUserById } from "@/lib/repositories/firebase-user-repository";
import { approvePendingChurchUpdate } from "@/lib/services/church-update-approval-service";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";
import {
  sendRepresentativeUpdateChangesRequestedNotification,
  sendRepresentativeUpdateDeniedNotification,
  sendRepresentativeUpdateMessageNotification,
} from "@/lib/services/notification-service";
import { ChurchReviewConflictError } from "@/lib/services/review-errors";
import type {
  AppUserRecord,
  ChurchDocument,
  ChurchRecord,
  ChurchUpdateRequestRecord,
} from "@/lib/types/directory";

function sortByCreatedAtDescending<T extends { createdAt: string }>(records: T[]) {
  return [...records].sort((leftRecord, rightRecord) =>
    rightRecord.createdAt.localeCompare(leftRecord.createdAt),
  );
}

function createRequiredMessageError() {
  return new Error("A message is required for this action.");
}

export async function listAdminUpdateRequests(status?: string) {
  return listChurchUpdateRequests({
    status: status as never,
  });
}

export async function getUpdateDashboardCounts() {
  const updateRequests = await listChurchUpdateRequests();

  return {
    pendingReview: updateRequests.filter(
      (updateRequest) => updateRequest.status === "pending_review",
    ).length,
    approved: updateRequests.filter(
      (updateRequest) => updateRequest.status === "approved",
    ).length,
    denied: updateRequests.filter(
      (updateRequest) => updateRequest.status === "denied",
    ).length,
    changesRequested: updateRequests.filter(
      (updateRequest) => updateRequest.status === "changes_requested",
    ).length,
  };
}

export async function getAdminUpdateReviewData(updateRequestId: string) {
  const updateRequest = await getChurchUpdateRequestById(updateRequestId);

  if (!updateRequest) {
    return null;
  }

  const [church, representative, submittedByUser, messages, auditLogs, emailLogs, aiReview] =
    await Promise.all([
      getChurchByIdFromFirebase(updateRequest.churchId),
      getRepresentativeById(updateRequest.submittedByRepresentativeId),
      getUserById(updateRequest.submittedByUserId),
      listMessagesForUpdateRequest(updateRequestId),
      listAuditLogsForEntity("churchUpdateRequest", updateRequestId),
      listEmailLogsForEntity("churchUpdateRequest", updateRequestId),
      getChurchUpdateAiReviewByUpdateRequestId(updateRequestId),
    ]);

  return {
    updateRequest,
    church,
    representative,
    submittedByUser,
    messages: sortByCreatedAtDescending(messages),
    auditLogs: sortByCreatedAtDescending(auditLogs),
    emailLogs: sortByCreatedAtDescending(emailLogs),
    aiReview,
  };
}

export async function saveUpdateInternalNote(input: {
  updateRequestId: string;
  adminUserId: string;
  note: string;
}) {
  const updateRequest = await getChurchUpdateRequestById(input.updateRequestId);

  if (!updateRequest) {
    throw new Error("The church update request could not be found.");
  }

  const trimmedNote = input.note.trim();

  if (!trimmedNote) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    updateRequestId: updateRequest.id,
    churchId: updateRequest.churchId,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedNote,
    isInternal: true,
  });
  await updateChurchUpdateRequestInFirebase(updateRequest.id, {
    internalNotes: [...updateRequest.internalNotes, trimmedNote],
  });
  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: updateRequest.id,
    action: "internal_note_saved",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedNote,
  });

  safeRevalidatePath(`/admin/updates/${updateRequest.id}`);
}

export async function sendUpdatePublicMessage(input: {
  updateRequestId: string;
  adminUserId: string;
  messageBody: string;
}) {
  const updateRequest = await getChurchUpdateRequestById(input.updateRequestId);

  if (!updateRequest) {
    throw new Error("The church update request could not be found.");
  }

  const church = await getChurchByIdFromFirebase(updateRequest.churchId);
  const submittedByUser = await getUserById(updateRequest.submittedByUserId);
  const trimmedMessage = input.messageBody.trim();

  if (!church || !submittedByUser?.email) {
    throw new Error("The church update request is missing linked review data.");
  }

  if (!trimmedMessage) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    updateRequestId: updateRequest.id,
    churchId: church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: updateRequest.id,
    action: "public_message_sent",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendRepresentativeUpdateMessageNotification({
      church,
      updateRequest,
      representativeEmail: submittedByUser.email,
      messageBody: trimmedMessage,
    }),
  );

  safeRevalidatePath(`/admin/updates/${updateRequest.id}`);
}

export async function approveUpdateRequest(input: {
  updateRequestId: string;
  adminUserId: string;
}) {
  await approvePendingChurchUpdate({
    updateRequestId: input.updateRequestId,
    reviewerId: input.adminUserId,
    reviewerType: "admin",
  });
}

export interface UpdateDecisionTransactionClient {
  getUpdateRequest(updateRequestId: string): Promise<ChurchUpdateRequestRecord | null>;
  getChurch(churchId: string): Promise<ChurchRecord | null>;
  getUser(userId: string): Promise<Pick<AppUserRecord, "id" | "email"> | null>;
  updateUpdateRequest(
    updateRequestId: string,
    changes: Partial<ChurchUpdateRequestRecord>,
  ): void | Promise<void>;
}

export async function executeUpdateDecisionTransaction(
  client: UpdateDecisionTransactionClient,
  input: {
    updateRequestId: string;
    adminUserId: string;
    targetStatus: "denied" | "changes_requested";
    adminMessage: string;
    now?: string;
  },
) {
  const trimmedMessage = input.adminMessage.trim();

  if (!trimmedMessage) {
    throw createRequiredMessageError();
  }

  const updateRequest = await client.getUpdateRequest(input.updateRequestId);

  if (!updateRequest) {
    throw new Error("The church update request could not be found.");
  }

  const [church, submittedByUser] = await Promise.all([
    client.getChurch(updateRequest.churchId),
    client.getUser(updateRequest.submittedByUserId),
  ]);

  if (!church || !submittedByUser?.email) {
    throw new Error("The church update request is missing linked review data.");
  }

  if (updateRequest.status === input.targetStatus) {
    return {
      alreadyDecided: true as const,
      updateRequest,
      church,
      submittedByEmail: submittedByUser.email,
      trimmedMessage,
    };
  }

  if (updateRequest.status !== "pending_review") {
    throw new ChurchReviewConflictError(
      "Only a pending church update request can be reviewed.",
    );
  }

  const decidedAt = input.now ?? new Date().toISOString();
  const changes: Partial<ChurchUpdateRequestRecord> =
    input.targetStatus === "denied"
      ? {
          status: "denied",
          deniedAt: decidedAt,
          reviewedBy: input.adminUserId,
          adminMessage: trimmedMessage,
          updatedAt: decidedAt,
        }
      : {
          status: "changes_requested",
          requestedChangesAt: decidedAt,
          reviewedBy: input.adminUserId,
          adminMessage: trimmedMessage,
          updatedAt: decidedAt,
        };

  await client.updateUpdateRequest(updateRequest.id, changes);

  return {
    alreadyDecided: false as const,
    updateRequest,
    church,
    submittedByEmail: submittedByUser.email,
    trimmedMessage,
    decidedAt,
  };
}

async function runUpdateDecisionInFirestoreTransaction(input: {
  updateRequestId: string;
  adminUserId: string;
  targetStatus: "denied" | "changes_requested";
  adminMessage: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  return firestore.runTransaction(async (transaction) => {
    const client: UpdateDecisionTransactionClient = {
      async getUpdateRequest(updateRequestId) {
        const snapshot = await transaction.get(
          firestore
            .collection(firestoreCollectionNames.churchUpdateRequests)
            .doc(updateRequestId),
        );
        if (!snapshot.exists) {
          return null;
        }
        const record = snapshot.data() as ChurchUpdateRequestRecord;
        return {
          ...record,
          createdAt: toIsoString(record.createdAt) ?? new Date().toISOString(),
          updatedAt: toIsoString(record.updatedAt) ?? new Date().toISOString(),
          approvedAt: toIsoString(record.approvedAt),
          deniedAt: toIsoString(record.deniedAt),
          requestedChangesAt: toIsoString(record.requestedChangesAt),
        };
      },
      async getChurch(churchId) {
        const snapshot = await transaction.get(
          firestore.collection(firestoreCollectionNames.churches).doc(churchId),
        );
        return snapshot.exists
          ? mapChurchDocumentToChurchRecord(snapshot.data() as ChurchDocument)
          : null;
      },
      async getUser(userId) {
        const snapshot = await transaction.get(
          firestore.collection(firestoreCollectionNames.users).doc(userId),
        );
        return snapshot.exists
          ? (snapshot.data() as Pick<AppUserRecord, "id" | "email">)
          : null;
      },
      updateUpdateRequest(updateRequestId, changes) {
        transaction.set(
          firestore
            .collection(firestoreCollectionNames.churchUpdateRequests)
            .doc(updateRequestId),
          stripUndefinedDeep(changes),
          { merge: true },
        );
      },
    };

    return executeUpdateDecisionTransaction(client, input);
  });
}

export async function denyUpdateRequest(input: {
  updateRequestId: string;
  adminUserId: string;
  adminMessage: string;
}) {
  const outcome = await runUpdateDecisionInFirestoreTransaction({
    ...input,
    targetStatus: "denied",
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/updates");
  safeRevalidatePath(`/admin/updates/${outcome.updateRequest.id}`);
  safeRevalidatePath("/portal/updates");

  if (outcome.alreadyDecided) {
    return;
  }

  await createMessageInFirebase({
    updateRequestId: outcome.updateRequest.id,
    churchId: outcome.church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: outcome.trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: outcome.updateRequest.id,
    action: "admin_denied_update",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.updateRequest,
    after: {
      status: "denied",
      deniedAt: outcome.decidedAt,
      adminMessage: outcome.trimmedMessage,
    },
    note: outcome.trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendRepresentativeUpdateDeniedNotification({
      church: outcome.church,
      updateRequest: outcome.updateRequest,
      representativeEmail: outcome.submittedByEmail,
      adminMessage: outcome.trimmedMessage,
    }),
  );
}

export async function requestUpdateChanges(input: {
  updateRequestId: string;
  adminUserId: string;
  adminMessage: string;
}) {
  const outcome = await runUpdateDecisionInFirestoreTransaction({
    ...input,
    targetStatus: "changes_requested",
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/updates");
  safeRevalidatePath(`/admin/updates/${outcome.updateRequest.id}`);
  safeRevalidatePath("/portal/updates");

  if (outcome.alreadyDecided) {
    return;
  }

  await createMessageInFirebase({
    updateRequestId: outcome.updateRequest.id,
    churchId: outcome.church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: outcome.trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchUpdateRequest",
    entityId: outcome.updateRequest.id,
    action: "admin_requested_update_changes",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.updateRequest,
    after: {
      status: "changes_requested",
      requestedChangesAt: outcome.decidedAt,
      adminMessage: outcome.trimmedMessage,
    },
    note: outcome.trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendRepresentativeUpdateChangesRequestedNotification({
      church: outcome.church,
      updateRequest: outcome.updateRequest,
      representativeEmail: outcome.submittedByEmail,
      adminMessage: outcome.trimmedMessage,
    }),
  );
}
