import { randomUUID } from "crypto";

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
import { createAuditLogInFirebase, listAuditLogsForEntity } from "@/lib/repositories/firebase-audit-log-repository";
import { getChurchByIdFromFirebase } from "@/lib/repositories/firebase-church-repository";
import { listEmailLogsForEntity } from "@/lib/repositories/firebase-email-log-repository";
import {
  createMessageInFirebase,
  listMessagesForSubmission,
} from "@/lib/repositories/firebase-message-repository";
import {
  getChurchSubmissionByIdFromFirebase,
  listChurchSubmissionsFromFirebase,
  updateChurchSubmissionInFirebase,
} from "@/lib/repositories/firebase-submission-repository";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";
import {
  sendSubmissionApprovedNotification,
  sendSubmissionChangesRequestedNotification,
  sendSubmissionDeniedNotification,
  sendSubmissionMessageNotification,
} from "@/lib/services/notification-service";
import { ChurchReviewConflictError } from "@/lib/services/review-errors";
import type {
  AppUserRecord,
  ChurchDocument,
  ChurchRecord,
  ChurchRepresentativeRecord,
  ChurchSubmissionRecord,
} from "@/lib/types/directory";

function createRequiredMessageError() {
  return new Error("A message is required for this action.");
}

function canReviewSubmission(status: string) {
  return status === "pending_review" || status === "changes_requested";
}

function createSubmissionConflictMessage(status: string) {
  return `This submission has already been reviewed and is currently ${status.replace(/_/g, " ")}.`;
}

function normalizeSubmissionSnapshot(
  submission: ChurchSubmissionRecord,
): ChurchSubmissionRecord {
  return {
    ...submission,
    createdAt: toIsoString(submission.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(submission.updatedAt) ?? new Date().toISOString(),
    approvedAt: toIsoString(submission.approvedAt),
    deniedAt: toIsoString(submission.deniedAt),
    requestedChangesAt: toIsoString(submission.requestedChangesAt),
    submittedAt: toIsoString(submission.submittedAt ?? submission.createdAt) ?? undefined,
  };
}

function normalizeRepresentativeSnapshot(
  representative: ChurchRepresentativeRecord,
): ChurchRepresentativeRecord {
  return {
    ...representative,
    createdAt: toIsoString(representative.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(representative.updatedAt) ?? new Date().toISOString(),
  };
}

function sortByCreatedAtDescending<T extends { createdAt: string }>(records: T[]) {
  return [...records].sort((leftRecord, rightRecord) =>
    rightRecord.createdAt.localeCompare(leftRecord.createdAt),
  );
}

export async function listAdminSubmissions(status?: string) {
  return listChurchSubmissionsFromFirebase({
    status: status as never,
  });
}

export async function getSubmissionDashboardCounts() {
  const submissions = await listChurchSubmissionsFromFirebase();

  return {
    pendingReview: submissions.filter((submission) => submission.status === "pending_review").length,
    denied: submissions.filter((submission) => submission.status === "denied").length,
    changesRequested: submissions.filter((submission) => submission.status === "changes_requested")
      .length,
    approved: submissions.filter((submission) => submission.status === "approved").length,
  };
}

export async function getAdminSubmissionReviewData(submissionId: string) {
  const submission = await getChurchSubmissionByIdFromFirebase(submissionId);

  if (!submission) {
    return null;
  }

  const [messages, auditLogs, emailLogs] = await Promise.all([
    listMessagesForSubmission(submissionId),
    listAuditLogsForEntity("churchSubmission", submissionId),
    listEmailLogsForEntity("churchSubmission", submissionId),
  ]);

  return {
    submission,
    messages: sortByCreatedAtDescending(messages),
    auditLogs: sortByCreatedAtDescending(auditLogs),
    emailLogs: sortByCreatedAtDescending(emailLogs),
  };
}

export async function saveSubmissionInternalNote(input: {
  submissionId: string;
  adminUserId: string;
  note: string;
}) {
  const submission = await getChurchSubmissionByIdFromFirebase(input.submissionId);

  if (!submission) {
    throw new Error("The church submission could not be found.");
  }

  const trimmedNote = input.note.trim();

  if (!trimmedNote) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    submissionId: submission.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedNote,
    isInternal: true,
  });
  await updateChurchSubmissionInFirebase(submission.id, {
    internalNotes: [...submission.internalNotes, trimmedNote],
  });
  await createAuditLogInFirebase({
    entityType: "churchSubmission",
    entityId: submission.id,
    action: "internal_note_saved",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedNote,
  });

  safeRevalidatePath(`/admin/submissions/${submission.id}`);
}

export async function sendSubmissionPublicMessage(input: {
  submissionId: string;
  adminUserId: string;
  messageBody: string;
}) {
  const submission = await getChurchSubmissionByIdFromFirebase(input.submissionId);

  if (!submission) {
    throw new Error("The church submission could not be found.");
  }

  const trimmedMessage = input.messageBody.trim();

  if (!trimmedMessage) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    submissionId: submission.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchSubmission",
    entityId: submission.id,
    action: "public_message_sent",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendSubmissionMessageNotification({
      submission,
      messageBody: trimmedMessage,
    }),
  );

  safeRevalidatePath(`/admin/submissions/${submission.id}`);
}

export async function approveSubmission(input: {
  submissionId: string;
  adminUserId: string;
  adminMessage?: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const outcome = await firestore.runTransaction(async (transaction) => {
    const submissionRef = firestore
      .collection(firestoreCollectionNames.churchSubmissions)
      .doc(input.submissionId);
    const submissionSnapshot = await transaction.get(submissionRef);

    if (!submissionSnapshot.exists) {
      throw new Error("The church submission could not be found.");
    }

    const submission = normalizeSubmissionSnapshot(
      submissionSnapshot.data() as ChurchSubmissionRecord,
    );

    const directChurchRef = firestore
      .collection(firestoreCollectionNames.churches)
      .doc(submission.slug);
    const directChurchSnapshot = await transaction.get(directChurchRef);
    const slugMatchSnapshot = await transaction.get(
      firestore
        .collection(firestoreCollectionNames.churches)
        .where("slug", "==", submission.slug)
        .limit(1),
    );

    // Completed retries must return idempotently without replaying the old submission draft.
    if (submission.status === "approved") {
      const existingChurchDoc =
        (directChurchSnapshot.exists
          ? (directChurchSnapshot.data() as ChurchDocument)
          : undefined) ??
        (slugMatchSnapshot.docs[0]?.data() as ChurchDocument | undefined);

      if (!existingChurchDoc) {
        throw new Error("The approved church listing could not be found.");
      }

      return {
        alreadyApproved: true as const,
        submission,
        church: mapChurchDocumentToChurchRecord(existingChurchDoc),
        managerAccountAssigned:
          submission.requestedManagerAccount?.assignmentStatus ===
          "assigned_as_primary_owner",
      };
    }

    if (!canReviewSubmission(submission.status)) {
      throw new ChurchReviewConflictError(
        createSubmissionConflictMessage(submission.status),
      );
    }

    if (directChurchSnapshot.exists || !slugMatchSnapshot.empty) {
      const collidingId = directChurchSnapshot.exists
        ? directChurchSnapshot.id
        : slugMatchSnapshot.docs[0].id;
      throw new ChurchReviewConflictError(
        `A church listing with slug "${submission.slug}" already exists (${collidingId}). Review or update the existing listing instead of overwriting it.`,
      );
    }

    const normalizedCustomShareSlug =
      normalizeChurchShareSlug(submission.churchDraft.customShareSlug) ?? null;

    if (normalizedCustomShareSlug) {
      if (isReservedChurchShareSlug(normalizedCustomShareSlug)) {
        throw new Error("That custom share link is reserved. Please choose another.");
      }

      const shareSlugSnapshot = await transaction.get(
        firestore
          .collection(firestoreCollectionNames.churches)
          .where("customShareSlug", "==", normalizedCustomShareSlug)
          .limit(1),
      );

      if (!shareSlugSnapshot.empty) {
        throw new Error("That custom share link is already being used by another church.");
      }
    }

    const requestedManagerAccount = submission.requestedManagerAccount;
    const managerUserSnapshot = requestedManagerAccount
      ? await transaction.get(
          firestore
            .collection(firestoreCollectionNames.users)
            .doc(requestedManagerAccount.firebaseUid),
        )
      : null;
    const churchRepsSnapshot = requestedManagerAccount
      ? await transaction.get(
          firestore
            .collection(firestoreCollectionNames.churchRepresentatives)
            .where("churchId", "==", submission.slug),
        )
      : null;

    const now = new Date().toISOString();
    const churchId = submission.slug;
    const churchDocument = mapDraftToChurchDocument(
      churchId,
      submission.slug,
      submission.churchDraft,
      "published",
      now,
      now,
    );

    churchDocument.primaryRepresentativeId = null;
    churchDocument.autoPublishUpdates = false;
    churchDocument.lastVerifiedAt = now;
    churchDocument.listingVerificationStatus = "current";
    churchDocument.listingVerificationRequestedAt = null;
    churchDocument.listingVerificationGraceEndsAt = null;
    churchDocument.listingVerificationReminder7SentAt = null;
    churchDocument.listingVerificationReminder3SentAt = null;
    churchDocument.archivedAt = null;
    churchDocument.archivedReason = null;
    churchDocument.customShareSlug = normalizedCustomShareSlug;

    let updatedRequestedManagerAccount = requestedManagerAccount;
    let managerAccountAssigned = false;
    let manualReviewAuditRequired = false;
    let assignedRepresentative: ChurchRepresentativeRecord | null = null;

    if (requestedManagerAccount) {
      const churchReps = (churchRepsSnapshot?.docs ?? []).map((doc) =>
        normalizeRepresentativeSnapshot(doc.data() as ChurchRepresentativeRecord),
      );
      const currentPrimaryRepresentative =
        churchReps.find(
          (representative) =>
            representative.permissionRole === "primary_owner" &&
            representative.status === "active",
        ) ?? null;

      if (
        currentPrimaryRepresentative &&
        currentPrimaryRepresentative.userId !== requestedManagerAccount.firebaseUid
      ) {
        updatedRequestedManagerAccount = {
          ...requestedManagerAccount,
          assignmentStatus: "manual_review_required",
        };
        manualReviewAuditRequired = true;
      } else {
        const existingRepresentative =
          churchReps.find(
            (representative) =>
              representative.userId === requestedManagerAccount.firebaseUid,
          ) ?? null;
        const representativeId = existingRepresentative?.id ?? randomUUID();

        assignedRepresentative = {
          id: representativeId,
          churchId,
          userId: requestedManagerAccount.firebaseUid,
          name: requestedManagerAccount.name,
          email: requestedManagerAccount.email,
          phone: requestedManagerAccount.phone,
          roleTitle: requestedManagerAccount.roleTitle,
          permissionRole: "primary_owner",
          status: "active",
          createdAt: existingRepresentative?.createdAt ?? now,
          updatedAt: now,
        };

        const existingUserData = managerUserSnapshot?.exists
          ? (managerUserSnapshot.data() as Partial<AppUserRecord>)
          : null;
        const userRecord: AppUserRecord = {
          id: requestedManagerAccount.firebaseUid,
          firebaseUid: requestedManagerAccount.firebaseUid,
          name:
            requestedManagerAccount.name ||
            existingUserData?.name ||
            "Find Your Church User",
          email: requestedManagerAccount.email || existingUserData?.email || "",
          phone: requestedManagerAccount.phone ?? existingUserData?.phone,
          role:
            existingUserData?.role === "admin" ? "admin" : "church_primary",
          createdAt: existingUserData?.createdAt
            ? toIsoString(existingUserData.createdAt) ?? now
            : now,
          updatedAt: now,
        };

        transaction.set(
          firestore
            .collection(firestoreCollectionNames.churchRepresentatives)
            .doc(assignedRepresentative.id),
          stripUndefinedDeep(assignedRepresentative),
          { merge: true },
        );
        transaction.set(
          firestore
            .collection(firestoreCollectionNames.users)
            .doc(requestedManagerAccount.firebaseUid),
          stripUndefinedDeep(userRecord),
          { merge: true },
        );

        churchDocument.primaryRepresentativeId = assignedRepresentative.id;
        updatedRequestedManagerAccount = {
          ...requestedManagerAccount,
          assignmentStatus: "assigned_as_primary_owner",
        };
        managerAccountAssigned = true;
      }
    }

    transaction.set(directChurchRef, stripUndefinedDeep(churchDocument), {
      merge: true,
    });
    transaction.set(
      submissionRef,
      stripUndefinedDeep({
        status: "approved",
        approvedAt: now,
        adminMessage: input.adminMessage?.trim() || undefined,
        requestedManagerAccount: updatedRequestedManagerAccount,
        updatedAt: now,
      }),
      { merge: true },
    );

    return {
      alreadyApproved: false as const,
      submission: {
        ...submission,
        requestedManagerAccount: updatedRequestedManagerAccount,
      },
      church: mapChurchDocumentToChurchRecord(churchDocument),
      managerAccountAssigned,
      manualReviewAuditRequired,
      updatedRequestedManagerAccount,
      assignedRepresentative,
      now,
    };
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/submissions");
  safeRevalidatePath(`/admin/submissions/${outcome.submission.id}`);
  safeRevalidatePublicChurchContent([buildChurchProfilePath(outcome.church)]);

  if (outcome.alreadyApproved) {
    return;
  }

  if (
    outcome.manualReviewAuditRequired &&
    outcome.updatedRequestedManagerAccount
  ) {
    await createAuditLogInFirebase({
      entityType: "churchSubmission",
      entityId: outcome.submission.id,
      action: "requested_manager_account_manual_review_required",
      actorId: input.adminUserId,
      actorType: "admin",
      note: "The submission requested a manager account, but the church already has an assigned primary representative.",
      after: outcome.updatedRequestedManagerAccount,
    });
  }

  if (outcome.assignedRepresentative) {
    await createAuditLogInFirebase({
      entityType: "churchRepresentative",
      entityId: outcome.assignedRepresentative.id,
      action: "representative_assigned",
      actorId: input.adminUserId,
      actorType: "admin",
      after: outcome.assignedRepresentative,
      note: "Primary owner assigned from church submission account request.",
    });
  }

  await createAuditLogInFirebase({
    entityType: "churchSubmission",
    entityId: outcome.submission.id,
    action: "submission_approved",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.submission,
    after: outcome.church,
    note: input.adminMessage?.trim() || "Church submission approved and published.",
  });
  await runNotificationBestEffort(() =>
    sendSubmissionApprovedNotification({
      submission: {
        ...outcome.submission,
        status: "approved",
      },
      church: outcome.church,
      managerAccountAssigned: outcome.managerAccountAssigned,
    }),
  );
}

async function runSubmissionStatusDecisionTransaction(input: {
  submissionId: string;
  targetStatus: "denied" | "changes_requested";
  adminMessage: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const trimmedMessage = input.adminMessage.trim();

  if (!trimmedMessage) {
    throw createRequiredMessageError();
  }

  return firestore.runTransaction(async (transaction) => {
    const submissionRef = firestore
      .collection(firestoreCollectionNames.churchSubmissions)
      .doc(input.submissionId);
    const submissionSnapshot = await transaction.get(submissionRef);

    if (!submissionSnapshot.exists) {
      throw new Error("The church submission could not be found.");
    }

    const submission = normalizeSubmissionSnapshot(
      submissionSnapshot.data() as ChurchSubmissionRecord,
    );

    if (submission.status === input.targetStatus) {
      return {
        alreadyDecided: true as const,
        submission,
        trimmedMessage,
      };
    }

    if (!canReviewSubmission(submission.status)) {
      throw new ChurchReviewConflictError(
        createSubmissionConflictMessage(submission.status),
      );
    }

    const decidedAt = new Date().toISOString();
    const changes =
      input.targetStatus === "denied"
        ? {
            status: "denied" as const,
            deniedAt: decidedAt,
            adminMessage: trimmedMessage,
            updatedAt: decidedAt,
          }
        : {
            status: "changes_requested" as const,
            requestedChangesAt: decidedAt,
            adminMessage: trimmedMessage,
            updatedAt: decidedAt,
          };

    transaction.set(submissionRef, stripUndefinedDeep(changes), { merge: true });

    return {
      alreadyDecided: false as const,
      submission,
      trimmedMessage,
      decidedAt,
    };
  });
}

export async function denySubmission(input: {
  submissionId: string;
  adminUserId: string;
  adminMessage: string;
}) {
  const outcome = await runSubmissionStatusDecisionTransaction({
    submissionId: input.submissionId,
    targetStatus: "denied",
    adminMessage: input.adminMessage,
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/submissions");
  safeRevalidatePath(`/admin/submissions/${outcome.submission.id}`);

  if (outcome.alreadyDecided) {
    return;
  }

  await createMessageInFirebase({
    submissionId: outcome.submission.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: outcome.trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchSubmission",
    entityId: outcome.submission.id,
    action: "submission_denied",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.submission,
    after: {
      status: "denied",
      deniedAt: outcome.decidedAt,
      adminMessage: outcome.trimmedMessage,
    },
    note: outcome.trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendSubmissionDeniedNotification({
      submission: outcome.submission,
      adminMessage: outcome.trimmedMessage,
    }),
  );
}

export async function requestSubmissionChanges(input: {
  submissionId: string;
  adminUserId: string;
  adminMessage: string;
}) {
  const outcome = await runSubmissionStatusDecisionTransaction({
    submissionId: input.submissionId,
    targetStatus: "changes_requested",
    adminMessage: input.adminMessage,
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/submissions");
  safeRevalidatePath(`/admin/submissions/${outcome.submission.id}`);

  if (outcome.alreadyDecided) {
    return;
  }

  await createMessageInFirebase({
    submissionId: outcome.submission.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: outcome.trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchSubmission",
    entityId: outcome.submission.id,
    action: "changes_requested",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.submission,
    after: {
      status: "changes_requested",
      requestedChangesAt: outcome.decidedAt,
      adminMessage: outcome.trimmedMessage,
    },
    note: outcome.trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendSubmissionChangesRequestedNotification({
      submission: outcome.submission,
      adminMessage: outcome.trimmedMessage,
    }),
  );
}

export async function getAdminChurchRecord(churchId: string) {
  return getChurchByIdFromFirebase(churchId);
}
