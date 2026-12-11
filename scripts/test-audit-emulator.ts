import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import type { ChurchDocument, ChurchListingDraft, ChurchSubmissionRecord } from "@/lib/types/directory";
import type { EventDocument } from "@/lib/types/events";
import type {
  EventRegistrationConfigurationRecord,
  RegistrationFormVersionRecord,
  RegistrationRecord,
} from "@/lib/types/registrations";

delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY_PATH;
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
delete process.env.FIREBASE_DATABASE_ID;
process.env.FIREBASE_PROJECT_ID = "demo-find-your-church";
process.env.GCLOUD_PROJECT = "demo-find-your-church";
process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8180";
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
process.env.EMAIL_PROVIDER = "console";
process.env.REGISTRATION_TOKEN_SECRET = "emulator-only-audit-secret";

function buildSampleDraft(name: string, overrides: Partial<ChurchListingDraft> = {}): ChurchListingDraft {
  return {
    cityId: "tx-palacios",
    countyId: "tx-matagorda",
    stateId: "tx",
    name,
    customShareSlug: null,
    logoSrc: null,
    photos: [],
    denomination: "Non-denominational",
    specificAffiliation: "",
    clergyLabel: "Pastor",
    primaryClergyName: "Pastor Sample",
    additionalLeaders: [],
    description: "A welcoming congregation in Palacios committed to community worship.",
    statementOfFaith: "",
    serviceTimes: [{ id: "sunday-1", label: "Sunday at 10:00 AM", isPrimary: true }],
    address: {
      line1: "400 Bay St",
      line2: "",
      city: "Palacios",
      stateCode: "TX",
      postalCode: "77465",
      countyId: "tx-matagorda",
      countryCode: "US",
      latitude: 28.7047,
      longitude: -96.2175,
    },
    mailingAddress: null,
    phone: "(361) 555-0100",
    email: "info@example.test",
    website: "https://example.test",
    socialLinks: {},
    worshipStyle: "Contemporary",
    languages: ["English"],
    features: {
      childrenMinistry: false,
      youthMinistry: false,
      nurseryCare: false,
      spanishService: false,
      livestream: false,
      wheelchairAccessible: false,
    },
    accessibilityDetails: "",
    visitorParkingDetails: "",
    firstTimeVisitorNotes: "",
    livestreamDetails: "",
    onlineGivingUrl: "",
    ministryTags: [],
    lastVerifiedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

async function run() {
  const [
    { getFirebaseAdminAuth, getFirebaseAdminFirestore },
    { firestoreCollectionNames, mapDraftToChurchDocument },
    { publicChurchInternalFieldNames },
    {
      previewChurchListingAcknowledgementByToken,
      acknowledgeChurchListingByToken,
    },
    { activateMatchingRepresentativeInvites },
    { upsertUserProfile, getUserById },
    { getChurchByIdFromFirebase },
    { createPendingChurchClaimRequest },
    { approveClaimRequest, denyClaimRequest },
    {
      createOwnershipTransferRequest,
      approveOwnershipTransferRequest,
      denyOwnershipTransferRequest,
      inviteChurchEditor,
    },
    { approveSubmission, denySubmission },
    { approveUpdateRequest, denyUpdateRequest },
    { ChurchReviewConflictError },
    {
      listEventsForChurchFromFirebase,
      getUpcomingPublishedEventsForChurchFromFirebase,
    },
    { duplicateManagedEvent },
    {
      getDefaultRegistrationConfiguration,
      validateRegistrationFormSections,
    },
    registrationRepository,
    {
      getRegistrantManagementContext,
      updateRegistrationWithAccessToken,
      cancelRegistrationWithAccessToken,
    },
    {
      createSchemaFingerprint,
      createRegistrationSearchPrefixes,
      hashRegistrationSecret,
      normalizeRegistrationSearchText,
    },
  ] = await Promise.all([
    import("@/lib/firebase/admin"),
    import("@/lib/firebase/firestore"),
    import("@/lib/public-church-record"),
    import("@/lib/services/listing-verification-service"),
    import("@/lib/services/representative-access-service"),
    import("@/lib/repositories/firebase-user-repository"),
    import("@/lib/repositories/firebase-church-repository"),
    import("@/lib/services/church-claim-service"),
    import("@/lib/services/admin-claim-review-service"),
    import("@/lib/services/representative-team-service"),
    import("@/lib/services/admin-submission-service"),
    import("@/lib/services/admin-update-review-service"),
    import("@/lib/services/review-errors"),
    import("@/lib/repositories/firebase-event-repository"),
    import("@/lib/services/event-management-service"),
    import("@/lib/validation/registration"),
    import("@/lib/repositories/firebase-registration-repository"),
    import("@/lib/services/public-registration-service"),
    import("@/lib/registration-utils"),
  ]);

  const firestore = getFirebaseAdminFirestore();
  const auth = getFirebaseAdminAuth();
  assert.ok(firestore, "Expected Firestore emulator client.");
  assert.ok(auth, "Expected Auth emulator client.");
  const now = new Date().toISOString();

  // Seed admin reviewer & admin-role user who will also be assigned as church manager.
  await upsertUserProfile({
    firebaseUid: "admin-reviewer",
    name: "Platform Admin",
    email: "admin-reviewer@example.test",
    role: "admin",
  });
  await upsertUserProfile({
    firebaseUid: "admin-manager",
    name: "Admin Manager",
    email: "admin-manager@example.test",
    role: "admin",
  });

  // 1) Listing acknowledgement GET preview vs explicit POST confirm.
  const ackDraft = buildSampleDraft("Acknowledge Bay Church");
  const ackDoc: ChurchDocument = {
    ...mapDraftToChurchDocument("ack-church", "ack-church", ackDraft, "published", now, now),
    listingVerificationStatus: "acknowledgement_due",
    listingVerificationToken: "ack-secret-token-123",
    lastListingAcknowledgedAt: null,
    primaryRepresentativeId: "rep-owner-a",
    autoPublishUpdates: true,
  };
  await firestore.collection(firestoreCollectionNames.churches).doc("ack-church").set(ackDoc);

  const invalidPreview = await previewChurchListingAcknowledgementByToken("wrong-token");
  assert.equal(invalidPreview.status, "invalid");
  assert.equal(invalidPreview.church, null);

  const previewResult = await previewChurchListingAcknowledgementByToken("ack-secret-token-123");
  assert.equal(previewResult.status, "ready");
  assert.ok(previewResult.church);
  for (const internalField of publicChurchInternalFieldNames) {
    assert.equal(internalField in previewResult.church, false, `Preview leaked ${internalField}`);
  }
  const rawAfterPreview = (
    await firestore.collection(firestoreCollectionNames.churches).doc("ack-church").get()
  ).data() as ChurchDocument;
  assert.equal(rawAfterPreview.listingVerificationStatus, "acknowledgement_due");
  assert.equal(rawAfterPreview.lastListingAcknowledgedAt, null);

  const confirmedResult = await acknowledgeChurchListingByToken("ack-secret-token-123");
  assert.equal(confirmedResult.status, "acknowledged");
  assert.ok(confirmedResult.church);
  assert.equal("listingVerificationToken" in confirmedResult.church, false);
  const rawAfterConfirm = (
    await firestore.collection(firestoreCollectionNames.churches).doc("ack-church").get()
  ).data() as ChurchDocument;
  assert.equal(rawAfterConfirm.listingVerificationStatus, "current");
  assert.ok(rawAfterConfirm.lastListingAcknowledgedAt);

  // 2) Displaced owner role sync across Claim + Ownership Transfer & Email-verified Invite Activation.
  await upsertUserProfile({
    firebaseUid: "owner-a",
    name: "Owner A",
    email: "owner-a@example.test",
    role: "church_primary",
  });
  await firestore.collection(firestoreCollectionNames.churchRepresentatives).doc("rep-owner-a").set({
    id: "rep-owner-a",
    churchId: "ack-church",
    userId: "owner-a",
    name: "Owner A",
    email: "owner-a@example.test",
    roleTitle: "Pastor",
    permissionRole: "primary_owner",
    status: "active",
    createdAt: now,
    updatedAt: now,
  });

  await upsertUserProfile({
    firebaseUid: "claimant-b",
    name: "Claimant B",
    email: "claimant-b@example.test",
    role: "pending_user",
  });
  const claim = await createPendingChurchClaimRequest({
    churchId: "ack-church",
    requesterUserId: "claimant-b",
    requesterName: "Claimant B",
    requesterEmail: "claimant-b@example.test",
    requesterRoleTitle: "Lead Pastor",
    authorizationExplanation: "Verified pastoral leadership transition.",
    communicationConsent: true,
    termsAccepted: true,
    followUpEmailOptIn: false,
  });
  await approveClaimRequest({ claimRequestId: claim.id, adminUserId: "admin-reviewer" });
  assert.equal((await getUserById("owner-a"))?.role, "pending_user", "Displaced claim owner must lose primary role when no other church exists.");
  assert.equal((await getUserById("claimant-b"))?.role, "church_primary");
  await assert.rejects(
    () =>
      denyClaimRequest({
        claimRequestId: claim.id,
        adminUserId: "admin-reviewer",
        adminMessage: "Conflicting deny.",
      }),
    ChurchReviewConflictError,
  );

  // Test email verification gating for invited editor on ack-church (currently owned by claimant-b).
  const invitedEditor = await inviteChurchEditor({
    churchId: "ack-church",
    actorUserId: "claimant-b",
    editorName: "Editor Invite",
    editorEmail: "verified-editor@example.test",
    editorRoleTitle: "Admin Assistant",
  });
  const unverifiedProfile = await upsertUserProfile({
    firebaseUid: "user-unverified-editor",
    name: "Unverified User",
    email: "verified-editor@example.test",
    role: "pending_user",
  });
  const staleAttackerProfile = await upsertUserProfile({
    firebaseUid: "user-stale-attacker",
    name: "Stale Attacker",
    email: "verified-editor@example.test",
    role: "pending_user",
  });
  assert.equal(
    (
      await activateMatchingRepresentativeInvites({
        profile: unverifiedProfile,
        trustedEmail: "verified-editor@example.test",
        emailVerified: false,
      })
    ).length,
    0,
  );
  assert.equal(
    (
      await activateMatchingRepresentativeInvites({
        profile: staleAttackerProfile,
        trustedEmail: "attacker-real@example.test",
        emailVerified: true,
      })
    ).length,
    0,
  );
  const activated = await activateMatchingRepresentativeInvites({
    profile: unverifiedProfile,
    trustedEmail: "VERIFIED-EDITOR@example.test",
    emailVerified: true,
  });
  assert.equal(activated.length, 1);
  assert.equal(activated[0].id, invitedEditor.id);
  assert.equal((await getUserById("user-unverified-editor"))?.role, "church_editor");

  // Ownership transfer: unverified/mismatched Auth guard, competing requests, stale source guard & displaced role sync.
  await auth.createUser({
    uid: "new-owner-c",
    email: "new-owner-c@example.test",
    emailVerified: true,
  });
  await upsertUserProfile({
    firebaseUid: "new-owner-c",
    name: "New Owner C",
    email: "new-owner-c@example.test",
    role: "pending_user",
  });

  // Unverified recipient Auth user must reject without displacing current owner.
  await auth.createUser({
    uid: "unverified-target",
    email: "unverified-target@example.test",
    emailVerified: false,
  });
  await upsertUserProfile({
    firebaseUid: "unverified-target",
    name: "Unverified Target",
    email: "unverified-target@example.test",
    role: "pending_user",
  });
  const unverifiedTransfer = await createOwnershipTransferRequest({
    churchId: "ack-church",
    actorUserId: "claimant-b",
    newOwnerName: "Unverified Target",
    newOwnerEmail: "unverified-target@example.test",
    newOwnerRoleTitle: "Associate Pastor",
    reasonMessage: "Must fail while Auth email is unverified.",
  });
  await assert.rejects(
    () =>
      approveOwnershipTransferRequest({
        transferRequestId: unverifiedTransfer.id,
        adminUserId: "admin-reviewer",
      }),
    /verify their email/i,
  );
  assert.equal((await getUserById("claimant-b"))?.role, "church_primary");

  // Spoofed Firestore profile email differing from Firebase Auth email must reject.
  await auth.createUser({
    uid: "spoofed-target",
    email: "real-attacker@example.test",
    emailVerified: true,
  });
  await upsertUserProfile({
    firebaseUid: "spoofed-target",
    name: "Spoofed Target",
    email: "spoof-victim@example.test",
    role: "pending_user",
  });
  const spoofedTransfer = await createOwnershipTransferRequest({
    churchId: "ack-church",
    actorUserId: "claimant-b",
    newOwnerName: "Spoofed Target",
    newOwnerEmail: "spoof-victim@example.test",
    newOwnerRoleTitle: "Elder",
    reasonMessage: "Must fail when Auth email mismatches profile email.",
  });
  await assert.rejects(
    () =>
      approveOwnershipTransferRequest({
        transferRequestId: spoofedTransfer.id,
        adminUserId: "admin-reviewer",
      }),
    /verify their email/i,
  );

  // Two competing pending transfers from claimant-b: strictly one wins, opposing fails as stale!
  const staleBeforeClaimTransfer = await createOwnershipTransferRequest({
    churchId: "ack-church",
    actorUserId: "claimant-b",
    newOwnerName: "New Owner C",
    newOwnerEmail: "new-owner-c@example.test",
    newOwnerRoleTitle: "Senior Pastor",
    reasonMessage: "First transfer competing with second.",
  });
  await auth.createUser({
    uid: "competing-target-d",
    email: "competing-target-d@example.test",
    emailVerified: true,
  });
  await upsertUserProfile({
    firebaseUid: "competing-target-d",
    name: "Competing Target D",
    email: "competing-target-d@example.test",
    role: "pending_user",
  });
  const competingTransfer = await createOwnershipTransferRequest({
    churchId: "ack-church",
    actorUserId: "claimant-b",
    newOwnerName: "Competing Target D",
    newOwnerEmail: "competing-target-d@example.test",
    newOwnerRoleTitle: "Interim Pastor",
    reasonMessage: "Competing transfer from same source.",
  });

  const transferRace = await Promise.allSettled([
    approveOwnershipTransferRequest({
      transferRequestId: staleBeforeClaimTransfer.id,
      adminUserId: "admin-reviewer",
    }),
    approveOwnershipTransferRequest({
      transferRequestId: competingTransfer.id,
      adminUserId: "admin-reviewer",
    }),
  ]);
  assert.equal(transferRace.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(transferRace.filter((r) => r.status === "rejected").length, 1);
  assert.equal(
    transferRace.find((r) => r.status === "rejected")?.reason instanceof ChurchReviewConflictError,
    true,
  );
  const winningTransferId =
    transferRace[0]?.status === "fulfilled" ? staleBeforeClaimTransfer.id : competingTransfer.id;
  assert.equal((await getUserById("claimant-b"))?.role, "pending_user");

  // Ensure church is now owned by whichever winner succeeded, and confirm stale claim transfer check too:
  const ackChurchNow = await getChurchByIdFromFirebase("ack-church");
  assert.ok(ackChurchNow?.primaryRepresentativeId);

  // If primary owner changes via another claim, an older pending transfer from previous owner MUST fail cleanly and not displace new owner.
  await auth.createUser({
    uid: "post-claim-owner-e",
    email: "post-claim-owner-e@example.test",
    emailVerified: true,
  });
  await upsertUserProfile({
    firebaseUid: "post-claim-owner-e",
    name: "Post Claim Owner E",
    email: "post-claim-owner-e@example.test",
    role: "pending_user",
  });
  const winningOwnerUserId =
    (await getUserById("new-owner-c"))?.role === "church_primary"
      ? "new-owner-c"
      : "competing-target-d";
  const currentActiveTransfer = await createOwnershipTransferRequest({
    churchId: "ack-church",
    actorUserId: winningOwnerUserId,
    newOwnerName: "Post Claim Owner E",
    newOwnerEmail: "post-claim-owner-e@example.test",
    newOwnerRoleTitle: "Pastor",
    reasonMessage: "Pending before claim overrides.",
  });
  await upsertUserProfile({
    firebaseUid: "claimant-override-f",
    name: "Claim Override F",
    email: "claim-override-f@example.test",
    role: "pending_user",
  });
  const overrideClaim = await createPendingChurchClaimRequest({
    churchId: "ack-church",
    requesterUserId: "claimant-override-f",
    requesterName: "Claim Override F",
    requesterEmail: "claim-override-f@example.test",
    requesterRoleTitle: "Pastor",
    authorizationExplanation: "Verified override claim.",
    communicationConsent: true,
    termsAccepted: true,
    followUpEmailOptIn: false,
  });
  await approveClaimRequest({ claimRequestId: overrideClaim.id, adminUserId: "admin-reviewer" });
  const claimantOverrideRepId = (await getChurchByIdFromFirebase("ack-church"))
    ?.primaryRepresentativeId;
  await assert.rejects(
    () =>
      approveOwnershipTransferRequest({
        transferRequestId: currentActiveTransfer.id,
        adminUserId: "admin-reviewer",
      }),
    ChurchReviewConflictError,
  );
  assert.equal(
    (await getChurchByIdFromFirebase("ack-church"))?.primaryRepresentativeId,
    claimantOverrideRepId,
    "Stale transfer request must never displace new active primary owner.",
  );
  await assert.rejects(
    () =>
      denyOwnershipTransferRequest({
        transferRequestId: winningTransferId,
        adminUserId: "admin-reviewer",
        adminMessage: "Conflicting denial on decided transfer.",
      }),
    ChurchReviewConflictError,
  );

  // 3) Submission slug collision prevention, idempotent retry, admin role preservation & conflict guard.
  const collisionDoc = mapDraftToChurchDocument(
    "collision-church",
    "collision-church",
    buildSampleDraft("Original Existing Church"),
    "published",
    now,
    now,
  );
  await firestore.collection(firestoreCollectionNames.churches).doc("collision-church").set(collisionDoc);
  const collidingSubmission: ChurchSubmissionRecord = {
    id: "sub-collision",
    slug: "collision-church",
    status: "pending_review",
    churchDraft: buildSampleDraft("Attempted Overwrite Church"),
    submitterName: "Submitter",
    submitterEmail: "submitter@example.test",
    submitterPhone: "(361) 555-0199",
    submitterRole: "Pastor",
    communicationConsentAcceptedAt: now,
    termsAcceptedAt: now,
    followUpEmailOptIn: false,
    internalNotes: [],
    createdAt: now,
    updatedAt: now,
    source: "public_form",
    uploads: [],
  };
  await firestore
    .collection(firestoreCollectionNames.churchSubmissions)
    .doc(collidingSubmission.id)
    .set(collidingSubmission);
  await assert.rejects(
    () =>
      approveSubmission({
        submissionId: "sub-collision",
        adminUserId: "admin-reviewer",
      }),
    ChurchReviewConflictError,
  );
  assert.equal(
    (await getChurchByIdFromFirebase("collision-church"))?.name,
    "Original Existing Church",
    "Colliding submission must never overwrite an existing church listing.",
  );

  const brandNewSubmission: ChurchSubmissionRecord = {
    ...collidingSubmission,
    id: "sub-brand-new",
    slug: "brand-new-test-church",
    churchDraft: buildSampleDraft("Brand New Test Church"),
    requestedManagerAccount: {
      firebaseUid: "admin-manager",
      name: "Admin Manager",
      email: "admin-manager@example.test",
      roleTitle: "Admin Liaison",
      requestedAt: now,
      assignmentStatus: "pending_submission_approval",
    },
  };
  await firestore
    .collection(firestoreCollectionNames.churchSubmissions)
    .doc(brandNewSubmission.id)
    .set(brandNewSubmission);

  await approveSubmission({ submissionId: "sub-brand-new", adminUserId: "admin-reviewer" });
  assert.equal(
    (await getUserById("admin-manager"))?.role,
    "admin",
    "Assigning an admin account as requested manager must preserve admin role.",
  );
  await firestore
    .collection(firestoreCollectionNames.churches)
    .doc("brand-new-test-church")
    .set({ name: "Edited Post Approval Name" }, { merge: true });
  await approveSubmission({ submissionId: "sub-brand-new", adminUserId: "admin-reviewer" });
  assert.equal(
    (await getChurchByIdFromFirebase("brand-new-test-church"))?.name,
    "Edited Post Approval Name",
    "Completed submission retry must be idempotent and never replay old draft.",
  );
  await assert.rejects(
    () =>
      denySubmission({
        submissionId: "sub-brand-new",
        adminUserId: "admin-reviewer",
        adminMessage: "Conflicting denial.",
      }),
    ChurchReviewConflictError,
  );

  // 4) Real Firestore transaction concurrency race on churchUpdateRequests.
  const raceUpdateId = "upd-emulator-race";
  await firestore.collection(firestoreCollectionNames.churchUpdateRequests).doc(raceUpdateId).set({
    id: raceUpdateId,
    churchId: "brand-new-test-church",
    submittedByUserId: "admin-manager",
    submittedByRepresentativeId: "rep-placeholder",
    proposedChanges: buildSampleDraft("Race Updated Name"),
    status: "pending_review",
    internalNotes: [],
    createdAt: now,
    updatedAt: now,
    source: "church_portal",
    autoPublished: false,
  });
  const raceResults = await Promise.allSettled([
    approveUpdateRequest({ updateRequestId: raceUpdateId, adminUserId: "admin-reviewer" }),
    denyUpdateRequest({
      updateRequestId: raceUpdateId,
      adminUserId: "admin-reviewer",
      adminMessage: "Concurrent opposing deny.",
    }),
  ]);
  assert.equal(raceResults.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(raceResults.filter((r) => r.status === "rejected").length, 1);
  const rejectedResult = raceResults.find((r) => r.status === "rejected");
  assert.equal(rejectedResult?.reason instanceof ChurchReviewConflictError, true);

  // 5) Event repository mapper verification (private creator/recurrence on admin vs stripped on public).
  const futureStart = "2031-05-01T15:00:00.000Z";
  const futureEnd = "2031-05-01T18:00:00.000Z";
  const mapperEvent: EventDocument = {
    id: "evt-mapper-test",
    churchId: "brand-new-test-church",
    churchName: "Brand New Test Church",
    churchSlug: "brand-new-test-church",
    churchRoutePath: "/tx/palacios/brand-new-test-church",
    createdByUserId: "private-creator-id",
    createdByName: "Private Creator",
    lastEditedByUserId: "private-editor-id",
    lastEditedByName: "Private Editor",
    title: "Mapper Audit Event",
    slug: "mapper-audit-event",
    summary: "Audit event verifying swapped mapper fix.",
    description: "Longer description verifying private creator and recurrence handling.",
    primaryType: "Community Event",
    audienceTags: ["All Ages"],
    customTags: [],
    status: "published",
    visibility: "public",
    isFeatured: false,
    flyerImage: null,
    additionalImages: [],
    startsAt: futureStart,
    endsAt: futureEnd,
    allDay: false,
    timeZone: "America/Chicago",
    isRecurring: true,
    recurrenceRule: "FREQ=WEEKLY;INTERVAL=1",
    recurrenceExceptions: ["2031-05-08T15:00:00.000Z"],
    locationMode: "in_person",
    venueName: "Hall",
    address: buildSampleDraft("Brand New Test Church").address,
    onlineUrl: null,
    mapUrl: null,
    hostMinistry: null,
    coHostDescription: null,
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    languages: ["English"],
    accessibilityDetails: null,
    childcareProvided: false,
    mealProvided: false,
    mealDetails: null,
    costStatus: "free",
    costDetails: null,
    informationUrl: null,
    additionalInstructions: null,
    registration: {
      mode: "internal_custom",
      opensAt: null,
      closesAt: null,
      capacity: 1,
      waitlistEnabled: true,
      externalRegistrationUrl: null,
      externalRegistrationLabel: null,
      setupEnabled: true,
    },
    cancellationMessage: null,
    createdAt: now,
    publishedAt: now,
    updatedAt: now,
    cancelledAt: null,
    archivedAt: null,
    wasPublished: true,
  };
  await Promise.all([
    firestore.collection(firestoreCollectionNames.events).doc(mapperEvent.id).set(mapperEvent),
    firestore.collection(firestoreCollectionNames.publicEvents).doc(mapperEvent.id).set({
      ...mapperEvent,
      createdByUserId: "should-never-appear-publicly",
      isRecurring: true,
    }),
  ]);
  const adminChurchEvents = await listEventsForChurchFromFirebase({
    churchId: "brand-new-test-church",
  });
  const publicChurchEvents = await getUpcomingPublishedEventsForChurchFromFirebase(
    "brand-new-test-church",
    6,
  );
  assert.equal(adminChurchEvents[0]?.createdByUserId, "private-creator-id");
  assert.equal(adminChurchEvents[0]?.isRecurring, true);
  assert.equal(publicChurchEvents[0]?.createdByUserId, null);
  assert.equal(publicChurchEvents[0]?.isRecurring, false);

  // 6) Duplicated event resets setupEnabled, GET management does not mutate lastUsedAt,
  // checked-in / ended blocks token edit/cancel, and waitlist promotes even if email throws!
  const duplicatedEvent = await duplicateManagedEvent({
    eventId: mapperEvent.id,
    churchId: mapperEvent.churchId,
    actorUserId: "admin-manager",
  });
  assert.equal(duplicatedEvent.registration.setupEnabled, false);

  const sections = validateRegistrationFormSections([
    {
      id: "sec-1",
      title: "Registrant",
      displayOrder: 0,
      fields: [
        {
          id: "contact_name",
          type: "full_name",
          label: "Full name",
          required: true,
          options: [],
          displayOrder: 0,
          includeInExports: true,
          sensitiveClassification: "standard_contact",
          condition: null,
        },
        {
          id: "contact_email",
          type: "email",
          label: "Email",
          required: false,
          options: [],
          displayOrder: 1,
          includeInExports: true,
          sensitiveClassification: "standard_contact",
          condition: null,
        },
        {
          id: "attendee_count",
          type: "number",
          label: "Attendees",
          required: true,
          options: [],
          minValue: 1,
          maxValue: 5,
          defaultValue: 1,
          displayOrder: 2,
          includeInExports: true,
          sensitiveClassification: "none",
          condition: null,
        },
      ],
    },
  ]);
  const formVersion: RegistrationFormVersionRecord = {
    id: "form-audit-1",
    eventId: mapperEvent.id,
    churchId: mapperEvent.churchId,
    version: 1,
    status: "active",
    title: "Registration",
    sections,
    schemaFingerprint: createSchemaFingerprint(sections),
    createdByUserId: "admin-manager",
    createdAt: now,
    activatedAt: now,
    retiredAt: null,
  };
  const configuration: EventRegistrationConfigurationRecord = {
    ...getDefaultRegistrationConfiguration({
      eventId: mapperEvent.id,
      churchId: mapperEvent.churchId,
      mode: "internal_custom",
      actorUserId: "admin-manager",
      capacity: 1,
      now,
    }),
    activeFormVersionId: formVersion.id,
    capacityUnit: "registrations",
    waitlistEnabled: true,
    waitlistCapacity: 5,
    automaticWaitlistPromotion: true,
    allowRegistrantEditing: true,
    allowRegistrantCancellation: true,
  };
  await Promise.all([
    firestore.collection(firestoreCollectionNames.eventFormVersions).doc(formVersion.id).set(formVersion),
    firestore.collection(firestoreCollectionNames.eventRegistrationConfigurations).doc(mapperEvent.id).set(configuration),
  ]);

  const makeRegInput = (suffix: string, contactEmail: string, submittedOffsetMs: number) => {
    const id = `reg-${suffix}`;
    const contactName = `Registrant ${suffix}`;
    const rawToken = `audit-token-${suffix}`;
    const tokenHash = hashRegistrationSecret(rawToken);
    const registration: RegistrationRecord = {
      id,
      eventId: mapperEvent.id,
      churchId: mapperEvent.churchId,
      formVersionId: formVersion.id,
      formVersion: 1,
      formTitle: formVersion.title,
      confirmationNumber: `FYC-${suffix.toUpperCase()}`,
      status: "confirmed",
      contactName,
      contactNameNormalized: normalizeRegistrationSearchText(contactName),
      contactSearchPrefixes: createRegistrationSearchPrefixes(contactName),
      contactEmail,
      contactPhone: null,
      attendeeCount: 1,
      capacityUnits: 1,
      answers: { contact_name: contactName, contact_email: contactEmail, attendee_count: 1 },
      answerLabels: { contact_name: "Full name", contact_email: "Email", attendee_count: "Attendees" },
      privateOrganizerNotes: null,
      source: "public",
      idempotencyKeyHash: hashRegistrationSecret(`idem-${suffix}`),
      submittedAt: new Date(Date.now() + submittedOffsetMs).toISOString(),
      updatedAt: now,
      cancelledAt: null,
      checkedInAt: null,
      attendedAt: null,
      noShowAt: null,
      lastEditedByUserId: null,
    };
    return {
      rawToken,
      tokenHash,
      payload: {
        registration,
        accessToken: {
          id: tokenHash,
          registrationId: id,
          eventId: mapperEvent.id,
          churchId: mapperEvent.churchId,
          tokenHash,
          expiresAt: futureEnd,
          createdAt: now,
          lastUsedAt: null,
          revokedAt: null,
        },
        idempotencyDocumentId: hashRegistrationSecret(`idem-${suffix}`),
        duplicateFingerprintDocumentId: hashRegistrationSecret(`dup-${suffix}`),
        rateLimitDocumentId: hashRegistrationSecret(`rate-${suffix}`),
        configuration,
        formVersion,
        now,
        rateLimitWindowMs: 60_000,
        rateLimitMaximum: 20,
        auditId: randomUUID(),
      },
    };
  };

  const reg1 = makeRegInput("first", "first@example.test", 0);
  const regWait = makeRegInput("second", "waitlist@example.test", 1000);
  const created1 = await registrationRepository.createRegistrationAtomically(reg1.payload);
  const createdWait = await registrationRepository.createRegistrationAtomically(regWait.payload);
  assert.equal(created1.registration.status, "confirmed");
  assert.equal(createdWait.registration.status, "waitlisted");

  // GET management context must NOT mutate lastUsedAt.
  const fetchedContext = await getRegistrantManagementContext(reg1.rawToken);
  assert.ok(fetchedContext);
  const tokenAfterGet = (
    await firestore.collection(firestoreCollectionNames.eventRegistrationTokens).doc(reg1.tokenHash).get()
  ).data();
  assert.equal(tokenAfterGet?.lastUsedAt ?? null, null, "GET context lookup must not write token lastUsedAt.");

  // Force email failure in production-like throw mode while cancelling reg1.
  const prevNodeEnv = process.env.NODE_ENV;
  const prevEmailProvider = process.env.EMAIL_PROVIDER;
  const prevEmailFrom = process.env.EMAIL_FROM;
  try {
    (process.env as { NODE_ENV?: string }).NODE_ENV = "production";
    process.env.EMAIL_PROVIDER = "smtp";
    delete process.env.EMAIL_FROM;

    const cancelled = await cancelRegistrationWithAccessToken(reg1.rawToken);
    assert.equal(cancelled.status, "cancelled");
  } finally {
    (process.env as { NODE_ENV?: string }).NODE_ENV = prevNodeEnv;
    process.env.EMAIL_PROVIDER = prevEmailProvider;
    if (prevEmailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevEmailFrom;
  }

  const tokenAfterCancel = (
    await firestore.collection(firestoreCollectionNames.eventRegistrationTokens).doc(reg1.tokenHash).get()
  ).data();
  assert.ok(tokenAfterCancel?.lastUsedAt, "Explicit mutation should update token lastUsedAt.");
  const promotedReg = await registrationRepository.getRegistrationById(createdWait.registration.id);
  assert.equal(
    promotedReg?.status,
    "confirmed",
    "Waitlisted registrant must be promoted even when notification delivery throws.",
  );

  // Checked-in registration cannot be edited/cancelled via token OR stale direct transactional calls;
  // counters must remain accurate.
  await registrationRepository.updateRegistrationStatusAtomically({
    registrationId: createdWait.registration.id,
    churchId: mapperEvent.churchId,
    eventId: mapperEvent.id,
    nextStatus: "checked_in",
    actorUserId: "admin-manager",
  });
  const countersAfterCheckIn = (
    await firestore
      .collection(firestoreCollectionNames.eventRegistrationCounters)
      .doc(mapperEvent.id)
      .get()
  ).data();
  assert.equal(countersAfterCheckIn?.checkedIn, 1);
  assert.equal(countersAfterCheckIn?.confirmed, 1);

  await assert.rejects(() =>
    updateRegistrationWithAccessToken({
      accessToken: regWait.rawToken,
      answerPayload: JSON.stringify({ contact_name: "Should Fail", attendee_count: 1 }),
    }),
  );
  await assert.rejects(() => cancelRegistrationWithAccessToken(regWait.rawToken));

  // Direct stale-context repository calls with selfServiceGuard MUST reject inside transaction too.
  await assert.rejects(() =>
    registrationRepository.updateRegistrationAnswersAtomically({
      registrationId: createdWait.registration.id,
      answers: { contact_name: "Stale Bypass", contact_email: "w@example.test", attendee_count: 1 },
      answerLabels: { contact_name: "Full name", contact_email: "Email", attendee_count: "Attendees" },
      contactName: "Stale Bypass",
      contactEmail: "w@example.test",
      contactPhone: null,
      attendeeCount: 1,
      selfServiceGuard: { action: "edit" },
    }),
  );
  await assert.rejects(() =>
    registrationRepository.updateRegistrationStatusAtomically({
      registrationId: createdWait.registration.id,
      churchId: mapperEvent.churchId,
      eventId: mapperEvent.id,
      nextStatus: "cancelled",
      actorUserId: "public-token",
      selfServiceGuard: { action: "cancel" },
    }),
  );
  const countersAfterStaleAttempts = (
    await firestore
      .collection(firestoreCollectionNames.eventRegistrationCounters)
      .doc(mapperEvent.id)
      .get()
  ).data();
  assert.equal(countersAfterStaleAttempts?.checkedIn, 1);
  assert.equal(countersAfterStaleAttempts?.confirmed, 1);
  assert.equal(countersAfterStaleAttempts?.cancelled, 1);
  assert.equal(countersAfterStaleAttempts?.confirmedAttendees, 1);

  console.log("Audit emulator integration tests passed.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
