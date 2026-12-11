import { randomUUID } from "crypto";

import { buildChurchProfilePath } from "@/lib/config/site";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  firestoreCollectionNames,
  mapChurchDocumentToChurchRecord,
  stripUndefinedDeep,
  toIsoString,
} from "@/lib/firebase/firestore";
import {
  safeRevalidatePath,
  safeRevalidatePublicChurchContent,
} from "@/lib/revalidation";
import { createAuditLogInFirebase, listAuditLogsForEntity } from "@/lib/repositories/firebase-audit-log-repository";
import { getChurchByIdFromFirebase } from "@/lib/repositories/firebase-church-repository";
import {
  getChurchClaimRequestById,
  listChurchClaimRequests,
} from "@/lib/repositories/firebase-claim-request-repository";
import { listEmailLogsForEntity } from "@/lib/repositories/firebase-email-log-repository";
import { createMessageInFirebase, listMessagesForClaimRequest } from "@/lib/repositories/firebase-message-repository";
import { getUserById } from "@/lib/repositories/firebase-user-repository";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";
import {
  sendClaimApprovedNotification,
  sendClaimDeniedNotification,
  sendClaimMessageNotification,
  sendClaimMoreInfoNotification,
} from "@/lib/services/notification-service";
import { syncRepresentativeUserRole } from "@/lib/services/representative-access-service";
import { ChurchReviewConflictError } from "@/lib/services/review-errors";
import type {
  AppUserRecord,
  ChurchClaimRequestRecord,
  ChurchDocument,
  ChurchRepresentativeRecord,
} from "@/lib/types/directory";

function sortByCreatedAtDescending<T extends { createdAt: string }>(records: T[]) {
  return [...records].sort((leftRecord, rightRecord) =>
    rightRecord.createdAt.localeCompare(leftRecord.createdAt),
  );
}

function createRequiredMessageError() {
  return new Error("A message is required for this action.");
}

function canReviewClaim(status: string) {
  return status === "pending_review" || status === "more_info_requested";
}

function createClaimAlreadyReviewedError(status: string) {
  return new ChurchReviewConflictError(
    `This claim has already been reviewed and is currently ${status.replace(/_/g, " ")}.`,
  );
}

function normalizeClaimSnapshot(
  claim: ChurchClaimRequestRecord,
): ChurchClaimRequestRecord {
  return {
    ...claim,
    createdAt: toIsoString(claim.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(claim.updatedAt) ?? new Date().toISOString(),
    reviewedAt: toIsoString(claim.reviewedAt),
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

export async function listAdminClaimRequests(status?: string) {
  return listChurchClaimRequests({
    status: status as never,
  });
}

export async function getClaimDashboardCounts() {
  const claimRequests = await listChurchClaimRequests();

  return {
    pendingReview: claimRequests.filter((claim) => claim.status === "pending_review").length,
    moreInfoRequested: claimRequests.filter((claim) => claim.status === "more_info_requested")
      .length,
    denied: claimRequests.filter((claim) => claim.status === "denied").length,
    approved: claimRequests.filter((claim) => claim.status === "approved").length,
  };
}

export async function getAdminClaimReviewData(claimRequestId: string) {
  const claimRequest = await getChurchClaimRequestById(claimRequestId);

  if (!claimRequest) {
    return null;
  }

  const [church, requesterProfile, messages, auditLogs, emailLogs] = await Promise.all([
    getChurchByIdFromFirebase(claimRequest.churchId),
    getUserById(claimRequest.requesterUserId),
    listMessagesForClaimRequest(claimRequestId),
    listAuditLogsForEntity("churchClaimRequest", claimRequestId),
    listEmailLogsForEntity("churchClaimRequest", claimRequestId),
  ]);

  return {
    claimRequest,
    church,
    requesterProfile,
    messages: sortByCreatedAtDescending(messages),
    auditLogs: sortByCreatedAtDescending(auditLogs),
    emailLogs: sortByCreatedAtDescending(emailLogs),
  };
}

export async function saveClaimInternalNote(input: {
  claimRequestId: string;
  adminUserId: string;
  note: string;
}) {
  const claimRequest = await getChurchClaimRequestById(input.claimRequestId);

  if (!claimRequest) {
    throw new Error("The church claim request could not be found.");
  }

  const trimmedNote = input.note.trim();

  if (!trimmedNote) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    claimRequestId: claimRequest.id,
    churchId: claimRequest.churchId,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedNote,
    isInternal: true,
  });
  await createAuditLogInFirebase({
    entityType: "churchClaimRequest",
    entityId: claimRequest.id,
    action: "internal_note_saved",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedNote,
  });

  safeRevalidatePath(`/admin/claims/${claimRequest.id}`);
}

export async function requestClaimMoreInfo(input: {
  claimRequestId: string;
  adminUserId: string;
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

  const outcome = await firestore.runTransaction(async (transaction) => {
    const claimRef = firestore
      .collection(firestoreCollectionNames.churchClaimRequests)
      .doc(input.claimRequestId);
    const claimSnapshot = await transaction.get(claimRef);

    if (!claimSnapshot.exists) {
      throw new Error("The church claim request could not be found.");
    }

    const claimRequest = normalizeClaimSnapshot(
      claimSnapshot.data() as ChurchClaimRequestRecord,
    );

    if (!canReviewClaim(claimRequest.status)) {
      throw createClaimAlreadyReviewedError(claimRequest.status);
    }

    const churchSnapshot = await transaction.get(
      firestore
        .collection(firestoreCollectionNames.churches)
        .doc(claimRequest.churchId),
    );

    if (!churchSnapshot.exists) {
      throw new Error("The church linked to this claim request could not be found.");
    }

    const church = mapChurchDocumentToChurchRecord(
      churchSnapshot.data() as ChurchDocument,
    );
    const reviewedAt = new Date().toISOString();

    transaction.set(
      claimRef,
      stripUndefinedDeep({
        status: "more_info_requested",
        adminMessage: trimmedMessage,
        reviewedBy: input.adminUserId,
        reviewedAt,
        updatedAt: reviewedAt,
      }),
      { merge: true },
    );

    return {
      claimRequest,
      church,
    };
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/claims");
  safeRevalidatePath(`/admin/claims/${outcome.claimRequest.id}`);

  await createMessageInFirebase({
    claimRequestId: outcome.claimRequest.id,
    churchId: outcome.church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchClaimRequest",
    entityId: outcome.claimRequest.id,
    action: "more_info_requested",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.claimRequest,
    after: {
      status: "more_info_requested",
      adminMessage: trimmedMessage,
    },
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendClaimMoreInfoNotification({
      claimRequest: outcome.claimRequest,
      church: outcome.church,
      adminMessage: trimmedMessage,
    }),
  );
}

export async function sendClaimPublicMessage(input: {
  claimRequestId: string;
  adminUserId: string;
  messageBody: string;
}) {
  const claimRequest = await getChurchClaimRequestById(input.claimRequestId);

  if (!claimRequest) {
    throw new Error("The church claim request could not be found.");
  }

  const church = await getChurchByIdFromFirebase(claimRequest.churchId);

  if (!church) {
    throw new Error("The church linked to this claim request could not be found.");
  }

  const trimmedMessage = input.messageBody.trim();

  if (!trimmedMessage) {
    throw createRequiredMessageError();
  }

  await createMessageInFirebase({
    claimRequestId: claimRequest.id,
    churchId: church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchClaimRequest",
    entityId: claimRequest.id,
    action: "public_message_sent",
    actorId: input.adminUserId,
    actorType: "admin",
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendClaimMessageNotification({
      claimRequest,
      church,
      messageBody: trimmedMessage,
    }),
  );

  safeRevalidatePath(`/admin/claims/${claimRequest.id}`);
}

export async function denyClaimRequest(input: {
  claimRequestId: string;
  adminUserId: string;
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

  const outcome = await firestore.runTransaction(async (transaction) => {
    const claimRef = firestore
      .collection(firestoreCollectionNames.churchClaimRequests)
      .doc(input.claimRequestId);
    const claimSnapshot = await transaction.get(claimRef);

    if (!claimSnapshot.exists) {
      throw new Error("The church claim request could not be found.");
    }

    const claimRequest = normalizeClaimSnapshot(
      claimSnapshot.data() as ChurchClaimRequestRecord,
    );

    if (claimRequest.status === "denied") {
      return {
        alreadyDenied: true as const,
        claimRequest,
      };
    }

    if (!canReviewClaim(claimRequest.status)) {
      throw createClaimAlreadyReviewedError(claimRequest.status);
    }

    const churchSnapshot = await transaction.get(
      firestore
        .collection(firestoreCollectionNames.churches)
        .doc(claimRequest.churchId),
    );

    if (!churchSnapshot.exists) {
      throw new Error("The church linked to this claim request could not be found.");
    }

    const church = mapChurchDocumentToChurchRecord(
      churchSnapshot.data() as ChurchDocument,
    );
    const reviewedAt = new Date().toISOString();

    transaction.set(
      claimRef,
      stripUndefinedDeep({
        status: "denied",
        adminMessage: trimmedMessage,
        reviewedBy: input.adminUserId,
        reviewedAt,
        updatedAt: reviewedAt,
      }),
      { merge: true },
    );

    return {
      alreadyDenied: false as const,
      claimRequest,
      church,
    };
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/claims");
  safeRevalidatePath(`/admin/claims/${outcome.claimRequest.id}`);

  if (outcome.alreadyDenied) {
    return;
  }

  await createMessageInFirebase({
    claimRequestId: outcome.claimRequest.id,
    churchId: outcome.church.id,
    senderId: input.adminUserId,
    senderType: "admin",
    messageBody: trimmedMessage,
    isInternal: false,
  });
  await createAuditLogInFirebase({
    entityType: "churchClaimRequest",
    entityId: outcome.claimRequest.id,
    action: "claim_denied",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.claimRequest,
    after: {
      status: "denied",
      adminMessage: trimmedMessage,
    },
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendClaimDeniedNotification({
      claimRequest: outcome.claimRequest,
      church: outcome.church,
      adminMessage: trimmedMessage,
    }),
  );
}

export async function approveClaimRequest(input: {
  claimRequestId: string;
  adminUserId: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const outcome = await firestore.runTransaction(async (transaction) => {
    const claimRef = firestore
      .collection(firestoreCollectionNames.churchClaimRequests)
      .doc(input.claimRequestId);
    const claimSnapshot = await transaction.get(claimRef);

    if (!claimSnapshot.exists) {
      throw new Error("The church claim request could not be found.");
    }

    const claimRequest = normalizeClaimSnapshot(
      claimSnapshot.data() as ChurchClaimRequestRecord,
    );

    const churchRef = firestore
      .collection(firestoreCollectionNames.churches)
      .doc(claimRequest.churchId);

    if (claimRequest.status === "approved") {
      const existingChurchSnapshot = await transaction.get(churchRef);
      return {
        alreadyApproved: true as const,
        claimRequest,
        church: existingChurchSnapshot.exists
          ? mapChurchDocumentToChurchRecord(
              existingChurchSnapshot.data() as ChurchDocument,
            )
          : null,
      };
    }

    if (!canReviewClaim(claimRequest.status)) {
      throw createClaimAlreadyReviewedError(claimRequest.status);
    }

    const requesterUserRef = firestore
      .collection(firestoreCollectionNames.users)
      .doc(claimRequest.requesterUserId);

    const [churchSnapshot, requesterUserSnapshot, churchRepsSnapshot] =
      await Promise.all([
        transaction.get(churchRef),
        transaction.get(requesterUserRef),
        transaction.get(
          firestore
            .collection(firestoreCollectionNames.churchRepresentatives)
            .where("churchId", "==", claimRequest.churchId),
        ),
      ]);

    if (!churchSnapshot.exists) {
      throw new Error("The church linked to this claim request could not be found.");
    }

    const church = mapChurchDocumentToChurchRecord(
      churchSnapshot.data() as ChurchDocument,
    );
    const requesterProfile = requesterUserSnapshot.exists
      ? (requesterUserSnapshot.data() as Partial<AppUserRecord>)
      : null;
    const churchReps = churchRepsSnapshot.docs.map((doc) =>
      normalizeRepresentativeSnapshot(doc.data() as ChurchRepresentativeRecord),
    );
    const currentPrimaryRepresentative =
      churchReps.find(
        (representative) =>
          representative.permissionRole === "primary_owner" &&
          representative.status === "active",
      ) ?? null;
    const existingRepresentative =
      churchReps.find(
        (representative) => representative.userId === claimRequest.requesterUserId,
      ) ?? null;

    const now = new Date().toISOString();
    let displacedPrimaryRepresentative: ChurchRepresentativeRecord | null = null;

    if (
      currentPrimaryRepresentative &&
      currentPrimaryRepresentative.userId !== claimRequest.requesterUserId
    ) {
      displacedPrimaryRepresentative = currentPrimaryRepresentative;
      transaction.set(
        firestore
          .collection(firestoreCollectionNames.churchRepresentatives)
          .doc(currentPrimaryRepresentative.id),
        {
          status: "transferred",
          updatedAt: now,
        },
        { merge: true },
      );
    }

    const representative: ChurchRepresentativeRecord = {
      id: existingRepresentative?.id ?? randomUUID(),
      churchId: church.id,
      userId: claimRequest.requesterUserId,
      name: requesterProfile?.name ?? claimRequest.requesterName,
      email: requesterProfile?.email ?? claimRequest.requesterEmail,
      phone: requesterProfile?.phone ?? claimRequest.requesterPhone,
      roleTitle: claimRequest.requesterRoleTitle,
      permissionRole: "primary_owner",
      status: "active",
      createdAt: existingRepresentative?.createdAt ?? now,
      updatedAt: now,
    };

    const userRecord: AppUserRecord = {
      id: claimRequest.requesterUserId,
      firebaseUid: claimRequest.requesterUserId,
      name: requesterProfile?.name ?? claimRequest.requesterName,
      email: requesterProfile?.email ?? claimRequest.requesterEmail,
      phone: requesterProfile?.phone ?? claimRequest.requesterPhone,
      role: requesterProfile?.role === "admin" ? "admin" : "church_primary",
      createdAt: requesterProfile?.createdAt
        ? toIsoString(requesterProfile.createdAt) ?? now
        : now,
      updatedAt: now,
    };

    transaction.set(
      firestore
        .collection(firestoreCollectionNames.churchRepresentatives)
        .doc(representative.id),
      stripUndefinedDeep(representative),
      { merge: true },
    );
    transaction.set(requesterUserRef, stripUndefinedDeep(userRecord), {
      merge: true,
    });
    transaction.set(
      churchRef,
      {
        primaryRepresentativeId: representative.id,
        updatedAt: now,
      },
      { merge: true },
    );
    transaction.set(
      claimRef,
      stripUndefinedDeep({
        status: "approved",
        reviewedBy: input.adminUserId,
        reviewedAt: now,
        updatedAt: now,
      }),
      { merge: true },
    );

    return {
      alreadyApproved: false as const,
      claimRequest,
      church,
      representative,
      displacedPrimaryRepresentative,
    };
  });

  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/claims");
  safeRevalidatePath(`/admin/claims/${outcome.claimRequest.id}`);
  safeRevalidatePath("/admin/churches");
  if (outcome.church) {
    safeRevalidatePublicChurchContent([buildChurchProfilePath(outcome.church)]);
  }

  if (outcome.alreadyApproved) {
    return;
  }

  if (outcome.displacedPrimaryRepresentative?.userId) {
    await syncRepresentativeUserRole(
      outcome.displacedPrimaryRepresentative.userId,
    );
    await createAuditLogInFirebase({
      entityType: "churchRepresentative",
      entityId: outcome.displacedPrimaryRepresentative.id,
      action: "representative_transferred",
      actorId: input.adminUserId,
      actorType: "admin",
      before: outcome.displacedPrimaryRepresentative,
      after: {
        status: "transferred",
      },
      note: "Primary ownership moved to an approved claim requester.",
    });
  }

  await createAuditLogInFirebase({
    entityType: "churchClaimRequest",
    entityId: outcome.claimRequest.id,
    action: "claim_approved",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.claimRequest,
    after: {
      status: "approved",
      representativeId: outcome.representative.id,
    },
    note: "Church claim request approved.",
  });
  await createAuditLogInFirebase({
    entityType: "churchRepresentative",
    entityId: outcome.representative.id,
    action: "representative_assigned",
    actorId: input.adminUserId,
    actorType: "admin",
    after: outcome.representative,
    note: "Primary owner assigned from approved claim request.",
  });
  await runNotificationBestEffort(() =>
    sendClaimApprovedNotification({
      claimRequest: outcome.claimRequest,
      church: {
        ...outcome.church,
        primaryRepresentativeId: outcome.representative.id,
      },
    }),
  );
}
