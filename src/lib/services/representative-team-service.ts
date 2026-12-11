import { randomUUID } from "crypto";

import { FieldValue } from "firebase-admin/firestore";

import { buildChurchProfilePath } from "@/lib/config/site";
import { getFirebaseAdminAuth, getFirebaseAdminFirestore } from "@/lib/firebase/admin";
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
import { createAuditLogInFirebase } from "@/lib/repositories/firebase-audit-log-repository";
import {
  getChurchByIdFromFirebase,
  updateChurchAutoPublishSetting,
} from "@/lib/repositories/firebase-church-repository";
import { getOwnershipTransferRequestById, createOwnershipTransferRequestInFirebase, listOwnershipTransferRequests } from "@/lib/repositories/firebase-ownership-transfer-repository";
import {
  getActiveEditorForChurch,
  getRepresentativeById,
  listChurchRepresentativesForChurch,
  updateRepresentativeStatus,
  upsertChurchRepresentative,
} from "@/lib/repositories/firebase-representative-repository";
import { getUserByEmail, getUserById } from "@/lib/repositories/firebase-user-repository";
import { runNotificationBestEffort } from "@/lib/services/notification-delivery";
import {
  sendEditorInviteNotification,
  sendOwnershipTransferApprovedNotification,
  sendOwnershipTransferDeniedNotification,
  sendOwnershipTransferPreviousOwnerNotification,
  sendOwnershipTransferRequestedNotification,
} from "@/lib/services/notification-service";
import {
  requireRepresentativeChurchAccess,
  syncRepresentativeUserRole,
} from "@/lib/services/representative-access-service";
import { ChurchReviewConflictError } from "@/lib/services/review-errors";
import type {
  AppUserRecord,
  ChurchDocument,
  ChurchRepresentativeRecord,
  OwnershipTransferRequestRecord,
} from "@/lib/types/directory";

function normalizeOwnershipTransferSnapshot(
  record: OwnershipTransferRequestRecord,
): OwnershipTransferRequestRecord {
  return {
    ...record,
    createdAt: toIsoString(record.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(record.updatedAt) ?? new Date().toISOString(),
    approvedAt: toIsoString(record.approvedAt),
    deniedAt: toIsoString(record.deniedAt),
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

export async function getRepresentativeTeamData(churchId: string) {
  const [representatives, transferRequests] = await Promise.all([
    listChurchRepresentativesForChurch(churchId),
    listOwnershipTransferRequests({
      churchId,
      limit: 10,
    }),
  ]);

  return {
    representatives,
    transferRequests,
  };
}

export async function hasCurrentChurchEditor(churchId: string) {
  return Boolean(await getActiveEditorForChurch(churchId));
}

export async function inviteChurchEditor(input: {
  churchId: string;
  actorUserId: string;
  editorName: string;
  editorEmail: string;
  editorPhone?: string;
  editorRoleTitle: string;
}) {
  const { church, representative } = await requireRepresentativeChurchAccess({
    userId: input.actorUserId,
    churchId: input.churchId,
    requirePrimary: true,
  });
  const activeEditor = await getActiveEditorForChurch(church.id);
  const trimmedEmail = input.editorEmail.trim().toLowerCase();

  if (activeEditor) {
    throw new Error("This church already has an invited or active editor.");
  }

  if (trimmedEmail === representative.email.toLowerCase()) {
    throw new Error("The primary owner already manages this church listing.");
  }

  const existingUser = await getUserByEmail(trimmedEmail);
  const editorRepresentative = await upsertChurchRepresentative({
    churchId: church.id,
    userId: existingUser?.id ?? null,
    name: input.editorName.trim(),
    email: trimmedEmail,
    phone: input.editorPhone?.trim() || undefined,
    roleTitle: input.editorRoleTitle.trim(),
    permissionRole: "editor",
    status: "invited",
  });

  await createAuditLogInFirebase({
    entityType: "churchRepresentative",
    entityId: editorRepresentative.id,
    action: "editor_invited",
    actorId: input.actorUserId,
    actorType: "church_rep",
    after: editorRepresentative,
    note: "An editor invite was sent from the representative portal.",
  });
  await runNotificationBestEffort(() =>
    sendEditorInviteNotification({
      church,
      representative: editorRepresentative,
    }),
  );

  safeRevalidatePath("/portal/team");
  safeRevalidatePath(`/admin/churches/${church.id}/representatives`);

  return editorRepresentative;
}

export async function createOwnershipTransferRequest(input: {
  churchId: string;
  actorUserId: string;
  newOwnerName: string;
  newOwnerEmail: string;
  newOwnerPhone?: string;
  newOwnerRoleTitle: string;
  reasonMessage: string;
}) {
  const { church, representative } = await requireRepresentativeChurchAccess({
    userId: input.actorUserId,
    churchId: input.churchId,
    requirePrimary: true,
  });
  const transferRequest = await createOwnershipTransferRequestInFirebase({
    churchId: church.id,
    requestedByUserId: input.actorUserId,
    requestedByRepresentativeId: representative.id,
    currentOwnerRepresentativeId: representative.id,
    newOwnerName: input.newOwnerName.trim(),
    newOwnerEmail: input.newOwnerEmail.trim().toLowerCase(),
    newOwnerPhone: input.newOwnerPhone?.trim() || undefined,
    newOwnerRoleTitle: input.newOwnerRoleTitle.trim(),
    reasonMessage: input.reasonMessage.trim(),
  });

  await createAuditLogInFirebase({
    entityType: "ownershipTransferRequest",
    entityId: transferRequest.id,
    action: "ownership_transfer_requested",
    actorId: input.actorUserId,
    actorType: "church_rep",
    after: transferRequest,
    note: "Primary ownership transfer requested from the representative portal.",
  });
  await runNotificationBestEffort(() =>
    sendOwnershipTransferRequestedNotification({
      church,
      transferRequest,
    }),
  );

  safeRevalidatePath("/portal/transfer-ownership");
  safeRevalidatePath(`/admin/churches/${church.id}/representatives`);

  return transferRequest;
}

export async function approveOwnershipTransferRequest(input: {
  transferRequestId: string;
  adminUserId: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const initialTransferRequest = await getOwnershipTransferRequestById(
    input.transferRequestId,
  );

  if (!initialTransferRequest) {
    throw new Error("The ownership transfer request could not be found.");
  }

  let verifiedRecipientUid: string | null = null;
  if (initialTransferRequest.status === "pending_review") {
    const normalizedTargetEmail = initialTransferRequest.newOwnerEmail
      .trim()
      .toLowerCase();
    const candidateUser =
      (await getUserByEmail(initialTransferRequest.newOwnerEmail)) ??
      (normalizedTargetEmail !== initialTransferRequest.newOwnerEmail
        ? await getUserByEmail(normalizedTargetEmail)
        : null);

    if (!candidateUser) {
      throw new Error(
        "The new owner must sign in or create a verified account with the invited email address before approval.",
      );
    }

    const auth = getFirebaseAdminAuth();
    if (!auth) {
      throw new Error("Firebase Authentication is not configured.");
    }

    let authUser;
    try {
      authUser = await auth.getUser(candidateUser.firebaseUid);
    } catch {
      throw new Error(
        "The new owner must sign in or create a verified account with the invited email address before approval.",
      );
    }

    const normalizedAuthEmail = authUser.email?.trim().toLowerCase();
    if (!authUser.emailVerified || normalizedAuthEmail !== normalizedTargetEmail) {
      throw new Error(
        "The proposed new owner must verify their email address before ownership can be transferred.",
      );
    }

    verifiedRecipientUid = candidateUser.firebaseUid;
  }

  const outcome = await firestore.runTransaction(async (transaction) => {
    const transferRef = firestore
      .collection(firestoreCollectionNames.ownershipTransferRequests)
      .doc(input.transferRequestId);
    const transferSnapshot = await transaction.get(transferRef);

    if (!transferSnapshot.exists) {
      throw new Error("The ownership transfer request could not be found.");
    }

    const transferRequest = normalizeOwnershipTransferSnapshot(
      transferSnapshot.data() as OwnershipTransferRequestRecord,
    );

    const churchRef = firestore
      .collection(firestoreCollectionNames.churches)
      .doc(transferRequest.churchId);

    if (transferRequest.status === "approved") {
      const existingChurchSnapshot = await transaction.get(churchRef);
      return {
        alreadyApproved: true as const,
        transferRequest,
        church: existingChurchSnapshot.exists
          ? mapChurchDocumentToChurchRecord(
              existingChurchSnapshot.data() as ChurchDocument,
            )
          : null,
      };
    }

    if (transferRequest.status !== "pending_review") {
      throw new ChurchReviewConflictError(
        "Only a pending ownership transfer request can be approved.",
      );
    }

    const currentOwnerRepRef = firestore
      .collection(firestoreCollectionNames.churchRepresentatives)
      .doc(transferRequest.currentOwnerRepresentativeId);

    const normalizedNewOwnerEmail = transferRequest.newOwnerEmail.trim().toLowerCase();
    const [
      churchSnapshot,
      exactUserSnapshot,
      lowerUserSnapshot,
      churchRepsSnapshot,
      currentOwnerSnapshot,
    ] = await Promise.all([
      transaction.get(churchRef),
      transaction.get(
        firestore
          .collection(firestoreCollectionNames.users)
          .where("email", "==", transferRequest.newOwnerEmail)
          .limit(1),
      ),
      normalizedNewOwnerEmail !== transferRequest.newOwnerEmail
        ? transaction.get(
            firestore
              .collection(firestoreCollectionNames.users)
              .where("email", "==", normalizedNewOwnerEmail)
              .limit(1),
          )
        : Promise.resolve(null),
      transaction.get(
        firestore
          .collection(firestoreCollectionNames.churchRepresentatives)
          .where("churchId", "==", transferRequest.churchId),
      ),
      transaction.get(currentOwnerRepRef),
    ]);

    if (!churchSnapshot.exists) {
      throw new Error("The church linked to this request could not be found.");
    }

    const userDoc = exactUserSnapshot.docs[0] ?? lowerUserSnapshot?.docs[0] ?? null;

    if (!userDoc || (verifiedRecipientUid && userDoc.id !== verifiedRecipientUid)) {
      throw new Error(
        "The new owner must sign in or create a verified account with the invited email address before approval.",
      );
    }

    const churchDocument = churchSnapshot.data() as ChurchDocument;
    const newOwnerUser = {
      ...(userDoc.data() as AppUserRecord),
      createdAt:
        toIsoString(userDoc.data().createdAt) ?? new Date().toISOString(),
      updatedAt:
        toIsoString(userDoc.data().updatedAt) ?? new Date().toISOString(),
    };
    const churchReps = churchRepsSnapshot.docs.map((doc) =>
      normalizeRepresentativeSnapshot(doc.data() as ChurchRepresentativeRecord),
    );
    const currentPrimary =
      churchReps.find(
        (representative) =>
          representative.permissionRole === "primary_owner" &&
          representative.status === "active",
      ) ?? null;
    const updatedCurrentOwner = currentOwnerSnapshot.exists
      ? normalizeRepresentativeSnapshot(
          currentOwnerSnapshot.data() as ChurchRepresentativeRecord,
        )
      : null;

    if (
      !updatedCurrentOwner ||
      updatedCurrentOwner.churchId !== transferRequest.churchId ||
      updatedCurrentOwner.permissionRole !== "primary_owner" ||
      updatedCurrentOwner.status !== "active"
    ) {
      throw new ChurchReviewConflictError(
        "This ownership transfer request is stale because the original requester is no longer the active primary owner.",
      );
    }

    if (
      !currentPrimary ||
      currentPrimary.id !== updatedCurrentOwner.id ||
      (churchDocument.primaryRepresentativeId &&
        churchDocument.primaryRepresentativeId !== updatedCurrentOwner.id)
    ) {
      throw new ChurchReviewConflictError(
        "Ownership changed after this transfer request was submitted. Submit a new request from the current active primary owner.",
      );
    }

    if (newOwnerUser.id === updatedCurrentOwner.userId) {
      throw new ChurchReviewConflictError(
        "This account is already the active primary owner of this church.",
      );
    }

    const existingRepresentative =
      churchReps.find(
        (representative) => representative.userId === newOwnerUser.id,
      ) ??
      churchReps.find(
        (representative) =>
          representative.email.toLowerCase() === normalizedNewOwnerEmail,
      ) ??
      null;

    const approvedAt = new Date().toISOString();
    const displacedUserIds = new Set<string>();

    transaction.set(
      currentOwnerRepRef,
      {
        status: "transferred",
        updatedAt: approvedAt,
      },
      { merge: true },
    );
    if (updatedCurrentOwner.userId) {
      displacedUserIds.add(updatedCurrentOwner.userId);
    }

    const newPrimaryRepresentative: ChurchRepresentativeRecord = {
      id: existingRepresentative?.id ?? randomUUID(),
      churchId: churchDocument.id,
      userId: newOwnerUser.id,
      name: newOwnerUser.name || transferRequest.newOwnerName,
      email: newOwnerUser.email,
      phone: newOwnerUser.phone ?? transferRequest.newOwnerPhone,
      roleTitle: transferRequest.newOwnerRoleTitle,
      permissionRole: "primary_owner",
      status: "active",
      createdAt: existingRepresentative?.createdAt ?? approvedAt,
      updatedAt: approvedAt,
    };

    transaction.set(
      firestore
        .collection(firestoreCollectionNames.churchRepresentatives)
        .doc(newPrimaryRepresentative.id),
      stripUndefinedDeep(newPrimaryRepresentative),
      { merge: true },
    );

    const updatedChurchDocument: ChurchDocument = {
      ...churchDocument,
      primaryRepresentativeId: newPrimaryRepresentative.id,
      updatedAt: approvedAt,
    };

    transaction.set(churchRef, stripUndefinedDeep(updatedChurchDocument), {
      merge: true,
    });
    transaction.set(
      transferRef,
      {
        ...stripUndefinedDeep({
          status: "approved",
          approvedAt,
          reviewedBy: input.adminUserId,
          updatedAt: approvedAt,
        }),
        adminMessage: FieldValue.delete(),
      },
      { merge: true },
    );

    return {
      alreadyApproved: false as const,
      transferRequest,
      updatedChurch: mapChurchDocumentToChurchRecord(updatedChurchDocument),
      newPrimaryRepresentative,
      newOwnerUser,
      updatedCurrentOwner,
      displacedUserIds: [...displacedUserIds],
      approvedAt,
    };
  });

  if (outcome.alreadyApproved) {
    safeRevalidatePath("/portal/team");
    safeRevalidatePath("/portal/transfer-ownership");
    safeRevalidatePath(
      `/admin/churches/${outcome.transferRequest.churchId}/representatives`,
    );
    if (outcome.church) {
      safeRevalidatePublicChurchContent([buildChurchProfilePath(outcome.church)]);
    }
    return;
  }

  safeRevalidatePath("/portal/team");
  safeRevalidatePath("/portal/transfer-ownership");
  safeRevalidatePath(`/admin/churches/${outcome.updatedChurch.id}/representatives`);
  safeRevalidatePublicChurchContent([buildChurchProfilePath(outcome.updatedChurch)]);

  for (const displacedUserId of outcome.displacedUserIds) {
    if (displacedUserId !== outcome.newOwnerUser.id) {
      await syncRepresentativeUserRole(displacedUserId);
    }
  }
  await syncRepresentativeUserRole(outcome.newOwnerUser.id);

  await createAuditLogInFirebase({
    entityType: "ownershipTransferRequest",
    entityId: outcome.transferRequest.id,
    action: "ownership_transfer_approved",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.transferRequest,
    after: {
      status: "approved",
      approvedAt: outcome.approvedAt,
      representativeId: outcome.newPrimaryRepresentative.id,
    },
    note: "Primary ownership transfer approved.",
  });
  await createAuditLogInFirebase({
    entityType: "churchRepresentative",
    entityId: outcome.newPrimaryRepresentative.id,
    action: "representative_assigned",
    actorId: input.adminUserId,
    actorType: "admin",
    after: outcome.newPrimaryRepresentative,
    note: "Primary ownership assigned from approved transfer request.",
  });

  await runNotificationBestEffort(() =>
    sendOwnershipTransferApprovedNotification({
      church: outcome.updatedChurch,
      transferRequest: {
        ...outcome.transferRequest,
        status: "approved",
        approvedAt: outcome.approvedAt,
      },
    }),
  );

  if (
    outcome.updatedCurrentOwner?.email &&
    outcome.updatedCurrentOwner.email.toLowerCase() !==
      outcome.transferRequest.newOwnerEmail.toLowerCase()
  ) {
    await runNotificationBestEffort(() =>
      sendOwnershipTransferPreviousOwnerNotification({
        church: outcome.updatedChurch,
        previousOwnerEmail: outcome.updatedCurrentOwner!.email,
        previousOwnerName: outcome.updatedCurrentOwner!.name,
        transferRequest: {
          ...outcome.transferRequest,
          status: "approved",
          approvedAt: outcome.approvedAt,
        },
      }),
    );
  }
}

export async function denyOwnershipTransferRequest(input: {
  transferRequestId: string;
  adminUserId: string;
  adminMessage: string;
}) {
  const firestore = getFirebaseAdminFirestore();

  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }

  const trimmedMessage = input.adminMessage.trim();

  if (!trimmedMessage) {
    throw new Error("Please enter a message before denying this transfer request.");
  }

  const outcome = await firestore.runTransaction(async (transaction) => {
    const transferRef = firestore
      .collection(firestoreCollectionNames.ownershipTransferRequests)
      .doc(input.transferRequestId);
    const transferSnapshot = await transaction.get(transferRef);

    if (!transferSnapshot.exists) {
      throw new Error("The ownership transfer request could not be found.");
    }

    const transferRequest = normalizeOwnershipTransferSnapshot(
      transferSnapshot.data() as OwnershipTransferRequestRecord,
    );

    if (transferRequest.status === "denied") {
      return {
        alreadyDenied: true as const,
        transferRequest,
      };
    }

    if (transferRequest.status !== "pending_review") {
      throw new ChurchReviewConflictError(
        "Only a pending ownership transfer request can be denied.",
      );
    }

    const churchSnapshot = await transaction.get(
      firestore
        .collection(firestoreCollectionNames.churches)
        .doc(transferRequest.churchId),
    );

    if (!churchSnapshot.exists) {
      throw new Error("The church linked to this request could not be found.");
    }

    const deniedAt = new Date().toISOString();

    transaction.set(
      transferRef,
      stripUndefinedDeep({
        status: "denied",
        deniedAt,
        reviewedBy: input.adminUserId,
        adminMessage: trimmedMessage,
        updatedAt: deniedAt,
      }),
      { merge: true },
    );

    return {
      alreadyDenied: false as const,
      transferRequest,
      church: mapChurchDocumentToChurchRecord(
        churchSnapshot.data() as ChurchDocument,
      ),
      deniedAt,
    };
  });

  if (outcome.alreadyDenied) {
    safeRevalidatePath("/portal/transfer-ownership");
    safeRevalidatePath(
      `/admin/churches/${outcome.transferRequest.churchId}/representatives`,
    );
    return;
  }

  safeRevalidatePath("/portal/transfer-ownership");
  safeRevalidatePath(`/admin/churches/${outcome.church.id}/representatives`);

  const requesterProfile = await getUserById(
    outcome.transferRequest.requestedByUserId,
  );

  await createAuditLogInFirebase({
    entityType: "ownershipTransferRequest",
    entityId: outcome.transferRequest.id,
    action: "ownership_transfer_denied",
    actorId: input.adminUserId,
    actorType: "admin",
    before: outcome.transferRequest,
    after: {
      status: "denied",
      deniedAt: outcome.deniedAt,
      adminMessage: trimmedMessage,
    },
    note: trimmedMessage,
  });
  await runNotificationBestEffort(() =>
    sendOwnershipTransferDeniedNotification({
      church: outcome.church,
      transferRequest: outcome.transferRequest,
      recipientEmail:
        requesterProfile?.email ?? outcome.transferRequest.newOwnerEmail,
      adminMessage: trimmedMessage,
    }),
  );
}

export async function suspendRepresentativeAccess(input: {
  churchId: string;
  representativeId: string;
  adminUserId: string;
}) {
  const representative = await getRepresentativeById(input.representativeId);

  if (!representative || representative.churchId !== input.churchId) {
    throw new Error("The representative could not be found.");
  }

  await updateRepresentativeStatus(representative.id, "suspended");
  await createAuditLogInFirebase({
    entityType: "churchRepresentative",
    entityId: representative.id,
    action: "representative_suspended",
    actorId: input.adminUserId,
    actorType: "admin",
    before: representative,
    after: {
      status: "suspended",
    },
    note: "Representative access was suspended by an administrator.",
  });

  if (representative.userId) {
    await syncRepresentativeUserRole(representative.userId);
  }

  safeRevalidatePath(`/admin/churches/${input.churchId}/representatives`);
}

export async function toggleChurchAutoPublishUpdates(input: {
  churchId: string;
  adminUserId: string;
  autoPublishUpdates: boolean;
}) {
  const church = await getChurchByIdFromFirebase(input.churchId);

  if (!church) {
    throw new Error("The church could not be found.");
  }

  const updatedChurch = await updateChurchAutoPublishSetting(
    church.id,
    input.autoPublishUpdates,
  );

  await createAuditLogInFirebase({
    entityType: "church",
    entityId: church.id,
    action: "auto_publish_updates_changed",
    actorId: input.adminUserId,
    actorType: "admin",
    before: {
      autoPublishUpdates: church.autoPublishUpdates ?? false,
    },
    after: {
      autoPublishUpdates: updatedChurch.autoPublishUpdates ?? false,
    },
    note: `autoPublishUpdates set to ${updatedChurch.autoPublishUpdates ? "true" : "false"}.`,
  });

  safeRevalidatePath("/portal");
  safeRevalidatePath(`/admin/churches/${church.id}/representatives`);

  return updatedChurch;
}
