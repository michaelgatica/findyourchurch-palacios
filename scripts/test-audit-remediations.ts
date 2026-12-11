import assert from "node:assert/strict";

import { toPublicChurchRecord, publicChurchInternalFieldNames } from "../src/lib/public-church-record";
import { mapDraftToChurchDocument } from "../src/lib/firebase/firestore";
import { buildChurchStoragePath } from "../src/lib/firebase/storage";
import {
  mapEventDocumentToEventRecord,
  mapPublicEventDocumentToEventRecord,
} from "../src/lib/repositories/firebase-event-repository";
import { filterUpcomingPublishedEvents } from "../src/lib/repositories/event-repository";
import {
  createDualScopeRateLimiter,
  createFixedWindowRateLimiter,
} from "../src/lib/rate-limit";
import {
  executeUpdateApprovalTransaction,
  type UpdateApprovalTransactionClient,
} from "../src/lib/services/church-update-approval-service";
import {
  executeUpdateDecisionTransaction,
  type UpdateDecisionTransactionClient,
} from "../src/lib/services/admin-update-review-service";
import { emailDeliveryTimeouts } from "../src/lib/services/email-service";
import { createChurchMapGeocoder } from "../src/lib/services/church-map-service";
import {
  buildChurchDraftFromUpdateInput,
  hasPhysicalAddressChanged,
} from "../src/lib/services/church-update-service";
import { runNotificationBestEffort } from "../src/lib/services/notification-delivery";
import { getRegistrantSelfServicePermissions } from "../src/lib/services/public-registration-service";
import { normalizeZonedRegistrationDateTimeInput } from "../src/lib/services/registration-form-service";
import { ChurchReviewConflictError } from "../src/lib/services/review-errors";
import { formatZonedDateTimeInputValue } from "../src/lib/date-time";
import { validateChurchListingUpdateFormData } from "../src/lib/validation/church-listing-update";
import { validateChurchSubmissionFormData } from "../src/lib/validation/church-submission";
import {
  isSafeHttpUrl,
  normalizeSafeExternalHttpUrl,
  optionalHttpUrlSchema,
  sanitizeActionHref,
} from "../src/lib/validation/http-url";
import type {
  ChurchDocument,
  ChurchListingDraft,
  ChurchRecord,
  ChurchUpdateRequestRecord,
} from "../src/lib/types/directory";
import type { EventDocument, EventRecord, PublicEventRecord } from "../src/lib/types/events";
import type {
  EventRegistrationConfigurationRecord,
  RegistrationRecord,
} from "../src/lib/types/registrations";

function createSampleChurch(overrides: Partial<ChurchRecord> = {}): ChurchRecord {
  const base: ChurchRecord = {
    id: "grace-harbor-fellowship",
    slug: "grace-harbor-fellowship",
    name: "Grace Harbor Fellowship",
    customShareSlug: null,
    status: "published",
    cityId: "tx-palacios",
    countyId: "tx-matagorda",
    stateId: "tx",
    logoSrc: null,
    photos: [],
    denomination: "Non-denominational",
    specificAffiliation: "",
    clergyLabel: "Pastor",
    primaryClergyName: "Pastor Sample",
    additionalLeaders: [],
    description: "A welcoming fixture church for regression verification.",
    statementOfFaith: "",
    serviceTimes: [
      { id: "sunday-am", label: "Sunday at 10:00 AM", isPrimary: true },
    ],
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
    phone: "361-555-0100",
    email: "info@example.org",
    website: "https://example.org",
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
    isSeedContent: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    publishedAt: "2026-01-01T00:00:00.000Z",
  };

  return {
    ...base,
    ...overrides,
  };
}

function createSampleDraft(church: ChurchRecord): ChurchListingDraft {
  return {
    cityId: church.cityId,
    countyId: church.countyId,
    stateId: church.stateId,
    name: `${church.name} Updated`,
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
  };
}

function testPublicChurchDto() {
  const secretChurch = createSampleChurch({
    primaryRepresentativeId: "rep-secret-1",
    autoPublishUpdates: true,
    listingVerificationStatus: "acknowledgement_due",
    lastListingAcknowledgedAt: "2026-01-01T00:00:00.000Z",
    lastRepresentativeActivityAt: "2026-01-02T00:00:00.000Z",
    listingVerificationRequestedAt: "2026-02-01T00:00:00.000Z",
    listingVerificationGraceEndsAt: "2026-03-01T00:00:00.000Z",
    listingVerificationReminder7SentAt: "2026-02-22T00:00:00.000Z",
    listingVerificationReminder3SentAt: "2026-02-26T00:00:00.000Z",
    listingVerificationToken: "top-secret-listing-token",
    archivedAt: "2026-03-02T00:00:00.000Z",
    archivedReason: "verification_expired",
  });
  const publicChurch = toPublicChurchRecord(secretChurch);
  const serialized = JSON.stringify(publicChurch);

  for (const fieldName of publicChurchInternalFieldNames) {
    assert.equal(
      fieldName in publicChurch,
      false,
      `PublicChurchRecord must omit internal field ${fieldName}`,
    );
  }
  assert.equal(serialized.includes("top-secret-listing-token"), false);
  assert.equal(publicChurch.id, secretChurch.id);
  assert.equal(publicChurch.name, secretChurch.name);
}

async function testUrlValidationAndSanitization() {
  for (const validUrl of [
    "https://example.org",
    "http://palacioschurch.org/giving?fund=general",
  ]) {
    assert.equal(isSafeHttpUrl(validUrl), true);
    assert.equal(optionalHttpUrlSchema.safeParse(validUrl).success, true);
    assert.equal(normalizeSafeExternalHttpUrl(validUrl), validUrl);
  }

  for (const badUrl of [
    "javascript:alert(1)",
    "JavaScript:alert(document.cookie)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "mailto:pastor@example.org",
    "tel:+13615550100",
  ]) {
    assert.equal(isSafeHttpUrl(badUrl), false, `Must reject protocol in ${badUrl}`);
    assert.equal(optionalHttpUrlSchema.safeParse(badUrl).success, false);
    assert.equal(normalizeSafeExternalHttpUrl(badUrl), undefined);
  }

  assert.equal(
    sanitizeActionHref("mailto:pastor@example.org", { allowMailto: true }),
    "mailto:pastor@example.org",
  );
  assert.equal(
    sanitizeActionHref("tel:3615550100", { allowTel: true }),
    "tel:3615550100",
  );
  assert.equal(
    sanitizeActionHref("javascript:alert(1)", { allowMailto: true, allowTel: true }),
    undefined,
  );

  const church = createSampleChurch();
  const badUpdateForm = new FormData();
  badUpdateForm.set("churchId", church.id);
  badUpdateForm.set("churchSlug", church.slug);
  badUpdateForm.set("churchName", church.name);
  badUpdateForm.set("addressLine1", church.address.line1);
  badUpdateForm.set("city", church.address.city);
  badUpdateForm.set("county", "Matagorda County");
  badUpdateForm.set("stateCode", church.address.stateCode);
  badUpdateForm.set("postalCode", church.address.postalCode);
  badUpdateForm.set("phone", "361-555-0100");
  badUpdateForm.set("email", "info@example.org");
  badUpdateForm.set("websiteUrl", "javascript:alert(1)");
  badUpdateForm.set("denomination", church.denomination);
  badUpdateForm.set("clergyName", "Pastor Test");
  badUpdateForm.set("shortDescription", "Welcoming church in Palacios serving families each week.");
  badUpdateForm.set("worshipStyle", "Contemporary");
  badUpdateForm.set("languages", "English");
  badUpdateForm.set("serviceTimes", "Sunday at 10:00 AM");
  const badUpdateResult = await validateChurchListingUpdateFormData(badUpdateForm, church);
  assert.equal(badUpdateResult.success, false);

  const badSubmissionForm = new FormData();
  badSubmissionForm.set("churchName", "New Hope Palacios");
  badSubmissionForm.set("addressLine1", "100 Main St");
  badSubmissionForm.set("city", "Palacios");
  badSubmissionForm.set("stateCode", "TX");
  badSubmissionForm.set("postalCode", "77465");
  badSubmissionForm.set("phone", "361-555-0100");
  badSubmissionForm.set("email", "info@example.org");
  badSubmissionForm.set("websiteUrl", "data:text/html,xss");
  badSubmissionForm.set("denomination", "Baptist");
  badSubmissionForm.set("clergyName", "Pastor Test");
  badSubmissionForm.set("shortDescription", "Welcoming church in Palacios serving families each week.");
  badSubmissionForm.set("worshipStyle", "Traditional");
  badSubmissionForm.set("languages", "English");
  badSubmissionForm.set("serviceTimes", "Sunday at 10:00 AM");
  badSubmissionForm.set("primaryContactName", "Pastor Test");
  badSubmissionForm.set("primaryContactRole", "Pastor");
  badSubmissionForm.set("primaryContactEmail", "pastor@example.org");
  badSubmissionForm.set("primaryContactPhone", "361-555-0100");
  badSubmissionForm.set("communicationConsent", "on");
  badSubmissionForm.set("termsAccepted", "on");
  const badSubmissionResult = await validateChurchSubmissionFormData(badSubmissionForm);
  assert.equal(badSubmissionResult.success, false);
}

async function testTransactionalUpdateReviewRaces() {
  const sampleChurch = createSampleChurch();
  const baseChurchDoc: ChurchDocument = {
    ...mapDraftToChurchDocument(
      sampleChurch.id,
      sampleChurch.slug,
      createSampleDraft(sampleChurch),
      "published",
      sampleChurch.createdAt ?? "2026-01-01T00:00:00.000Z",
      sampleChurch.updatedAt,
    ),
    primaryRepresentativeId: "rep-1",
    autoPublishUpdates: false,
    listingVerificationStatus: "current",
  };

  let requestState: ChurchUpdateRequestRecord = {
    id: "upd-race-1",
    churchId: sampleChurch.id,
    submittedByUserId: "user-rep-1",
    submittedByRepresentativeId: "rep-1",
    proposedChanges: createSampleDraft(sampleChurch),
    status: "pending_review",
    source: "church_portal",
    internalNotes: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  let storedChurchDoc = { ...baseChurchDoc };
  let churchWrites = 0;

  let mutex = Promise.resolve();
  function withSerializedTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const next = mutex.then(fn, fn);
    mutex = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function createClients(): {
    approvalClient: UpdateApprovalTransactionClient;
    decisionClient: UpdateDecisionTransactionClient;
  } {
    let stagedChurch: ChurchDocument | null = null;
    let stagedRequest: ChurchUpdateRequestRecord | null = null;
    return {
      approvalClient: {
        getUpdateRequest: async () => structuredClone(requestState),
        getChurchDocument: async () => structuredClone(storedChurchDoc),
        getUser: async (id) => ({ id, email: "rep@example.org" }),
        findChurchDocumentByCustomShareSlug: async () => null,
        saveChurchDocument: async (doc) => {
          stagedChurch = structuredClone(doc);
        },
        markUpdateRequestApproved: async (_id, changes) => {
          stagedRequest = {
            ...requestState,
            ...changes,
          };
          if (stagedChurch) {
            storedChurchDoc = stagedChurch;
            churchWrites += 1;
          }
          requestState = stagedRequest;
        },
      },
      decisionClient: {
        getUpdateRequest: async () => structuredClone(requestState),
        getChurch: async () => createSampleChurch({ name: storedChurchDoc.name }),
        getUser: async (id) => ({ id, email: "rep@example.org" }),
        updateUpdateRequest: async (_id, changes) => {
          requestState = { ...requestState, ...changes };
        },
      },
    };
  }

  // 1) Concurrent approve + approve: only 1 church write occurs, second is idempotent.
  const [firstApproval, secondApproval] = await Promise.all([
    withSerializedTransaction(() =>
      executeUpdateApprovalTransaction(createClients().approvalClient, {
        updateRequestId: requestState.id,
        reviewerId: "admin-1",
      }),
    ),
    withSerializedTransaction(() =>
      executeUpdateApprovalTransaction(createClients().approvalClient, {
        updateRequestId: requestState.id,
        reviewerId: "admin-2",
      }),
    ),
  ]);
  assert.equal(churchWrites, 1);
  assert.equal(
    Number(firstApproval.alreadyApproved) + Number(secondApproval.alreadyApproved),
    1,
  );

  // 2) Conflicting decision (deny after approved) must fail cleanly and preserve approved state.
  await assert.rejects(
    () =>
      executeUpdateDecisionTransaction(createClients().decisionClient, {
        updateRequestId: requestState.id,
        adminUserId: "admin-2",
        targetStatus: "denied",
        adminMessage: "Conflicting deny.",
      }),
    ChurchReviewConflictError,
  );
  assert.equal(requestState.status, "approved");

  // 3) Reset to pending and simulate failed church write: approval status must NOT advance.
  requestState = { ...requestState, status: "pending_review", approvedAt: null };
  let markedApproved = false;
  await assert.rejects(() =>
    executeUpdateApprovalTransaction(
      {
        getUpdateRequest: async () => structuredClone(requestState),
        getChurchDocument: async () => structuredClone(storedChurchDoc),
        getUser: async (id) => ({ id, email: "rep@example.org" }),
        findChurchDocumentByCustomShareSlug: async () => null,
        saveChurchDocument: async () => {
          throw new Error("Simulated church persistence failure");
        },
        markUpdateRequestApproved: async () => {
          markedApproved = true;
        },
      },
      {
        updateRequestId: requestState.id,
        reviewerId: "admin-1",
      },
    ),
  );
  assert.equal(markedApproved, false);
  assert.equal(requestState.status, "pending_review");

  // 4) Concurrent approve vs deny on fresh pending request: strictly one wins, opposing fails with conflict.
  const outcomes = await Promise.allSettled([
    withSerializedTransaction(() =>
      executeUpdateApprovalTransaction(createClients().approvalClient, {
        updateRequestId: requestState.id,
        reviewerId: "admin-approve",
      }),
    ),
    withSerializedTransaction(() =>
      executeUpdateDecisionTransaction(createClients().decisionClient, {
        updateRequestId: requestState.id,
        adminUserId: "admin-deny",
        targetStatus: "denied",
        adminMessage: "Please fix time format.",
      }),
    ),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((item) => item.status === "rejected").length, 1);
  const rejected = outcomes.find((item) => item.status === "rejected");
  assert.equal(rejected?.reason instanceof ChurchReviewConflictError, true);
}

function testUploadPathsAndAddressCoords() {
  const logoUpload = {
    kind: "logo" as const,
    originalName: "logo.png",
    extension: ".png",
    mimeType: "image/png",
    size: 100,
    width: 512,
    height: 512,
    buffer: Buffer.from("x"),
  };
  const photoUpload = {
    ...logoUpload,
    kind: "photo" as const,
    originalName: "sanctuary.png",
  };
  const logoPath1 = buildChurchStoragePath("church-1", logoUpload, 0, {
    uniqueToken: "batch-1-uuid-a",
  });
  const logoPath2 = buildChurchStoragePath("church-1", logoUpload, 0, {
    uniqueToken: "batch-2-uuid-b",
  });
  const photoPath1 = buildChurchStoragePath("church-1", photoUpload, 0, {
    uniqueToken: "batch-1-uuid-c",
  });

  assert.notEqual(logoPath1.storagePath, logoPath2.storagePath);
  assert.equal(logoPath1.storagePath.startsWith("churches/church-1/logo/"), true);
  assert.equal(logoPath1.storagePath.endsWith("church-logo.png"), false);
  assert.equal(photoPath1.storagePath.startsWith("churches/church-1/photos/"), true);
  assert.equal(photoPath1.storagePath.endsWith("church-photo-1.png"), false);

  const church = createSampleChurch({
    photos: [
      {
        id: "photo-1",
        src: "https://storage.googleapis.test/photo-1.jpg",
        alt: "Photo 1",
        sortOrder: 1,
      },
      {
        id: "photo-2",
        src: "https://storage.googleapis.test/photo-2.jpg",
        alt: "Photo 2",
        sortOrder: 2,
      },
    ],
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
  });

  const baseInput = {
    churchId: church.id,
    churchSlug: church.slug,
    churchName: church.name,
    addressLine1: "400  BAY ST ",
    addressLine2: "",
    city: "palacios",
    stateCode: "tx",
    postalCode: "77465",
    cityId: church.cityId,
    countyId: church.countyId,
    stateId: church.stateId,
    phone: "361-555-0100",
    email: "info@example.org",
    additionalLeaders: [],
    denomination: church.denomination,
    shortDescription: "Updated description while preserving physical address.",
    serviceTimes: ["Sunday at 10:00 AM"],
    languages: ["English"],
    ministryTags: [],
    selectedExistingPhotos: [church.photos[1]],
    removeLogo: false,
    childrenMinistryAvailable: false,
    youthMinistryAvailable: false,
    nurseryCareAvailable: false,
    spanishServiceAvailable: false,
    livestreamAvailable: false,
    wheelchairAccessible: false,
  };

  assert.equal(hasPhysicalAddressChanged(church.address, baseInput), false);
  const unchangedDraft = buildChurchDraftFromUpdateInput({
    currentChurch: church,
    validatedInput: baseInput,
    uploads: [],
  });
  assert.equal(unchangedDraft.address.latitude, 28.7047);
  assert.equal(unchangedDraft.address.longitude, -96.2175);
  assert.equal(unchangedDraft.photos.length, 1);
  assert.equal(unchangedDraft.photos[0].id, "photo-2");

  const movedInput = {
    ...baseInput,
    addressLine1: "999 New Highway Blvd",
  };
  assert.equal(hasPhysicalAddressChanged(church.address, movedInput), true);
  const movedDraft = buildChurchDraftFromUpdateInput({
    currentChurch: church,
    validatedInput: movedInput,
    uploads: [],
  });
  assert.equal(movedDraft.address.latitude, null);
  assert.equal(movedDraft.address.longitude, null);
}

function testEventMappers() {
  const baseEvent: Omit<
    EventDocument,
    | "createdByUserId"
    | "createdByName"
    | "lastEditedByUserId"
    | "lastEditedByName"
    | "isRecurring"
    | "recurrenceRule"
    | "recurrenceExceptions"
  > = {
    id: "evt-1",
    churchId: "church-1",
    churchName: "Grace Harbor",
    churchSlug: "grace-harbor",
    churchRoutePath: "/tx/palacios/grace-harbor",
    title: "Sunday Worship",
    slug: "sunday-worship",
    summary: "Weekly worship service.",
    description: "Full description for Sunday worship service.",
    primaryType: "worship",
    audienceTags: ["adults"],
    customTags: [],
    status: "published",
    visibility: "public",
    isFeatured: false,
    flyerImage: null,
    additionalImages: [],
    startsAt: "2030-06-01T15:00:00.000Z",
    endsAt: "2030-06-01T17:00:00.000Z",
    allDay: false,
    timeZone: "America/Chicago",
    locationMode: "in_person",
    address: {
      line1: "100 Main St",
      city: "Palacios",
      stateCode: "TX",
      postalCode: "77465",
      countryCode: "US",
      latitude: null,
      longitude: null,
    },
    languages: ["English"],
    childcareProvided: false,
    mealProvided: false,
    costStatus: "free",
    registration: { mode: "none", waitlistEnabled: false },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    wasPublished: true,
  };

  const adminMapped = mapEventDocumentToEventRecord({
    ...baseEvent,
    createdByUserId: "uid-creator",
    createdByName: "Pastor Jane",
    lastEditedByUserId: "uid-editor",
    lastEditedByName: "Admin Lee",
    isRecurring: true,
    recurrenceRule: "FREQ=WEEKLY;INTERVAL=1",
    recurrenceExceptions: ["2030-06-08T15:00:00.000Z"],
  });
  assert.equal(adminMapped.createdByUserId, "uid-creator");
  assert.equal(adminMapped.createdByName, "Pastor Jane");
  assert.equal(adminMapped.isRecurring, true);
  assert.equal(adminMapped.recurrenceRule, "FREQ=WEEKLY;INTERVAL=1");
  assert.equal(adminMapped.recurrenceExceptions.length, 1);

  const publicDocWithInjectedLeak = {
    ...baseEvent,
    createdByUserId: "should-be-stripped",
    isRecurring: true,
  } as unknown as PublicEventRecord;
  const publicMapped = mapPublicEventDocumentToEventRecord(publicDocWithInjectedLeak);
  assert.equal(publicMapped.createdByUserId, null);
  assert.equal(publicMapped.createdByName, null);
  assert.equal(publicMapped.lastEditedByUserId, null);
  assert.equal(publicMapped.lastEditedByName, null);
  assert.equal(publicMapped.isRecurring, false);
  assert.equal(publicMapped.recurrenceRule, null);
  assert.deepEqual(publicMapped.recurrenceExceptions, []);
}

async function testRegistrationHelpers() {
  // DST summer (-05:00 CDT) and winter (-06:00 CST) in America/Chicago.
  const cdtIso = normalizeZonedRegistrationDateTimeInput("2026-07-15T14:30", "America/Chicago");
  const cstIso = normalizeZonedRegistrationDateTimeInput("2026-01-15T14:30", "America/Chicago");
  const edtIso = normalizeZonedRegistrationDateTimeInput("2026-07-15T14:30", "America/New_York");
  assert.equal(cdtIso, "2026-07-15T19:30:00.000Z");
  assert.equal(cstIso, "2026-01-15T20:30:00.000Z");
  assert.equal(edtIso, "2026-07-15T18:30:00.000Z");
  assert.equal(formatZonedDateTimeInputValue(cdtIso as string, "America/Chicago"), "2026-07-15T14:30");
  assert.equal(formatZonedDateTimeInputValue(cstIso as string, "America/Chicago"), "2026-01-15T14:30");

  const config = {
    allowRegistrantEditing: true,
    allowRegistrantCancellation: true,
  } as EventRegistrationConfigurationRecord;
  const futureEvent = {
    status: "published",
    startsAt: "2030-07-15T19:00:00.000Z",
    endsAt: "2030-07-15T21:00:00.000Z",
  } as EventRecord;
  const endedEvent = {
    ...futureEvent,
    startsAt: "2025-07-15T19:00:00.000Z",
    endsAt: "2025-07-15T21:00:00.000Z",
  } as EventRecord;

  assert.equal(
    getRegistrantSelfServicePermissions({
      event: futureEvent,
      configuration: config,
      registration: { status: "confirmed" } as RegistrationRecord,
      now: Date.parse("2030-07-01T00:00:00.000Z"),
    }).canCancel,
    true,
  );
  assert.equal(
    getRegistrantSelfServicePermissions({
      event: futureEvent,
      configuration: config,
      registration: { status: "checked_in" } as RegistrationRecord,
      now: Date.parse("2030-07-01T00:00:00.000Z"),
    }).canEdit,
    false,
  );
  assert.equal(
    getRegistrantSelfServicePermissions({
      event: endedEvent,
      configuration: config,
      registration: { status: "confirmed" } as RegistrationRecord,
      now: Date.parse("2026-01-01T00:00:00.000Z"),
    }).canCancel,
    false,
  );

  const delivered = await runNotificationBestEffort(async () => {
    throw new Error("Simulated SMTP connection refused");
  });
  assert.equal(delivered, false);
}

async function testGeocoderRateLimitAndEventClock() {
  let clock = 1_000_000;
  const sleeps: number[] = [];
  let fetchCalls = 0;
  let shouldReturnResult = false;
  const geocoder = createChurchMapGeocoder({
    maxCacheEntries: 2,
    successTtlMs: 1_000_000,
    negativeTtlMs: 60_000,
    minProviderIntervalMs: 1_000,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetchFn: (async () => {
      fetchCalls += 1;
      if (!shouldReturnResult) {
        return new Response("[]", { status: 200 });
      }
      return new Response(
        JSON.stringify([{ lat: "28.7050", lon: "-96.2180" }]),
        { status: 200 },
      );
    }) as typeof fetch,
  });

  // 1) Known/stored coords return immediately without invoking slow geocoder.
  const churchWithStored = createSampleChurch({ id: "stored-1", slug: "custom-stored" });
  const churchWithKnownSlug = createSampleChurch({
    id: "known-1",
    slug: "grace-harbor-fellowship",
    address: { ...createSampleChurch().address, latitude: null, longitude: null },
  });
  const immediatePage = await geocoder.resolvePublicCoordinates(
    [churchWithStored, churchWithKnownSlug],
    { maxUncachedLookups: 0 },
  );
  assert.equal(immediatePage.coordinates.length, 2);
  assert.equal(immediatePage.complete, true);
  assert.equal(immediatePage.pendingCount, 0);
  assert.equal(immediatePage.nextCursor, null);
  assert.equal(fetchCalls, 0);

  // 2) Negative caching & retry after negative TTL expires + never inventing fake coords.
  const churchUnknown = createSampleChurch({
    id: "unknown-1",
    slug: "brand-new-unknown",
    address: {
      line1: "1 Unmapped Rd",
      city: "Palacios",
      stateCode: "TX",
      postalCode: "77465",
      countryCode: "US",
      latitude: null,
      longitude: null,
    },
  });
  const firstBatch = await geocoder.resolvePublicCoordinates([churchUnknown]);
  assert.equal(firstBatch.coordinates.length, 0);
  assert.equal(firstBatch.complete, true);
  assert.equal(fetchCalls, 1);

  clock += 30_000; // Still inside negativeTtlMs (60s)
  const cachedNullRetry = await geocoder.resolvePublicCoordinates([churchUnknown]);
  assert.equal(cachedNullRetry.coordinates.length, 0);
  assert.equal(fetchCalls, 1, "Negative cache hit must avoid duplicate upstream request");

  clock += 31_000; // Past negativeTtlMs
  shouldReturnResult = true;
  const recoveredBatch = await geocoder.resolvePublicCoordinates([churchUnknown]);
  assert.equal(recoveredBatch.coordinates.length, 1);
  assert.equal(fetchCalls, 2, "Must retry upstream fetch after negative TTL expires");

  // 3) Request coalescing for concurrent identical queries & pacing across distinct queries.
  const [coalescedA, coalescedB] = await Promise.all([
    geocoder.geocode("Palacios TX 77465"),
    geocoder.geocode("  palacios   tx 77465 "),
  ]);
  assert.deepEqual(coalescedA, coalescedB);
  assert.equal(fetchCalls, 3);
  assert.equal(sleeps.some((ms) => ms >= 900), true, "Must pace consecutive provider fetches");

  // 4) Cache size limit eviction (`maxCacheEntries = 2`).
  await geocoder.geocode("Port Lavaca TX");
  assert.equal(geocoder.getCacheSize() <= 2, true);

  // 5) Continuation across >4 uncached churches (8 unknown + 2 stored).
  let contClock = 10_000;
  const continuationGeocoder = createChurchMapGeocoder({
    maxCacheEntries: 50,
    minProviderIntervalMs: 0,
    maxInFlightRequests: 16,
    maxQueueDepth: 16,
    now: () => contClock,
    fetchFn: (async () =>
      new Response(
        JSON.stringify([{ lat: "28.7100", lon: "-96.2200" }]),
        { status: 200 },
      )) as typeof fetch,
  });
  const storedChurches = [
    createSampleChurch({ id: "stored-a", slug: "stored-a" }),
    createSampleChurch({ id: "stored-b", slug: "stored-b" }),
  ];
  const unknownChurches = Array.from({ length: 8 }, (_, index) =>
    createSampleChurch({
      id: `unknown-${index + 1}`,
      slug: `unknown-${index + 1}`,
      address: {
        line1: `${index + 10} Oak St`,
        city: "Palacios",
        stateCode: "TX",
        postalCode: "77465",
        countryCode: "US",
        latitude: null,
        longitude: null,
      },
    }),
  );
  const allChurches = [...storedChurches, ...unknownChurches];
  const batchOne = await continuationGeocoder.resolvePublicCoordinates(allChurches, {
    maxUncachedLookups: 4,
    batchDeadlineMs: 10_000,
  });
  assert.equal(batchOne.complete, false);
  assert.equal(batchOne.pendingCount, 4);
  assert.ok(batchOne.nextCursor);
  assert.equal(batchOne.coordinates.length, 6);

  const batchTwo = await continuationGeocoder.resolvePublicCoordinates(allChurches, {
    cursor: batchOne.nextCursor,
    maxUncachedLookups: 4,
    batchDeadlineMs: 10_000,
  });
  assert.equal(batchTwo.complete, true);
  assert.equal(batchTwo.pendingCount, 0);
  assert.equal(batchTwo.nextCursor, null);
  const mergedIds = new Set([
    ...batchOne.coordinates.map((c) => c.id),
    ...batchTwo.coordinates.map((c) => c.id),
  ]);
  assert.equal(mergedIds.size, 10, "Continuation batches must eventually resolve all >4 missing churches.");

  // 6) Queue/inFlight flood cap + slow queue deadline timeout without negative-cache poisoning.
  let floodFetchCount = 0;
  let maxObservedQueue = 0;
  let maxObservedInFlight = 0;
  let floodGeocoderRef: ReturnType<typeof createChurchMapGeocoder>;
  let slowClock = 50_000;
  floodGeocoderRef = createChurchMapGeocoder({
    maxInFlightRequests: 4,
    maxQueueDepth: 4,
    maxQueueWaitMs: 60,
    minProviderIntervalMs: 40,
    maxUpstreamRequestsPerWindow: 20,
    now: () => slowClock,
    sleep: async (ms) => {
      slowClock += ms;
    },
    fetchFn: (async () => {
      floodFetchCount += 1;
      maxObservedQueue = Math.max(maxObservedQueue, floodGeocoderRef.getQueueDepth());
      maxObservedInFlight = Math.max(
        maxObservedInFlight,
        floodGeocoderRef.getInFlightSize(),
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
      return new Response(
        JSON.stringify([{ lat: "28.7000", lon: "-96.2100" }]),
        { status: 200 },
      );
    }) as typeof fetch,
  });
  const floodResults = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      floodGeocoderRef.geocode(`Flood Street ${index}`),
    ),
  );
  assert.equal(maxObservedQueue <= 4, true, "Queue depth must stay bounded during floods");
  assert.equal(
    maxObservedInFlight <= 4,
    true,
    "In-flight work must stay bounded during floods",
  );
  assert.equal(
    floodFetchCount <= 4,
    true,
    "Excess flood queries must shed cleanly instead of overflowing upstream",
  );
  assert.equal(
    floodResults.some((item) => item === null),
    true,
  );
  assert.equal(
    floodGeocoderRef.getCacheSize() <= 4,
    true,
    "Queue-shed requests must not pollute cache",
  );

  // Slow queue deadline bailout does not sleep past budget or poison negative cache.
  let slowClock2 = 100_000;
  let slowFetchCalls = 0;
  const slowGeocoder = createChurchMapGeocoder({
    maxQueueDepth: 5,
    maxInFlightRequests: 5,
    maxQueueWaitMs: 30,
    minProviderIntervalMs: 50,
    now: () => slowClock2,
    sleep: async (ms) => {
      slowClock2 += ms;
    },
    fetchFn: (async () => {
      slowFetchCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return new Response(
        JSON.stringify([{ lat: "28.7050", lon: "-96.2180" }]),
        { status: 200 },
      );
    }) as typeof fetch,
  });
  const [slowA, slowB, slowC] = await Promise.all([
    slowGeocoder.geocode("Slow Q 1"),
    slowGeocoder.geocode("Slow Q 2"),
    slowGeocoder.geocode("Slow Q 3"),
  ]);
  assert.ok(slowA);
  assert.equal(slowB, null);
  assert.equal(slowC, null);
  assert.equal(slowFetchCalls, 1, "Queued items exceeding maxQueueWaitMs must time out before calling upstream");
  assert.equal(slowGeocoder.getCacheSize(), 1, "Timed-out queue wait must not pollute negative cache");

  // 7) Rate limiter bounds + dual-scope spoofed-XFF protection.
  const dualLimiter = createDualScopeRateLimiter({
    advisoryPerClient: { maxRequests: 10, windowMs: 60_000, maxTrackedKeys: 10 },
    globalPerInstance: { maxRequests: 3, windowMs: 60_000 },
  });
  const req = (ip: string) =>
    new Request("https://example.test/api/location-search", {
      headers: { "x-forwarded-for": ip },
    });
  assert.equal(dualLimiter.consume(req("1.1.1.1"), "test", 100).allowed, true);
  assert.equal(dualLimiter.consume(req("2.2.2.2"), "test", 100).allowed, true);
  assert.equal(dualLimiter.consume(req("3.3.3.3"), "test", 100).allowed, true);
  const globalBlocked = dualLimiter.consume(req("4.4.4.4"), "test", 100);
  assert.equal(globalBlocked.allowed, false);
  assert.equal(globalBlocked.limitedBy, "global");

  const limiter = createFixedWindowRateLimiter({
    maxRequests: 2,
    windowMs: 60_000,
    maxTrackedKeys: 3,
  });
  assert.equal(limiter.consume("ip-a", 100).allowed, true);
  assert.equal(limiter.consume("ip-a", 200).allowed, true);
  const blocked = limiter.consume("ip-a", 300);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds >= 1, true);
  limiter.consume("ip-b", 400);
  limiter.consume("ip-c", 400);
  limiter.consume("ip-d", 400);
  assert.equal(limiter.size() <= 3, true);

  // 8) Bounded email timeouts configured.
  assert.equal(emailDeliveryTimeouts.smtpConnectionTimeoutMs <= 15_000, true);
  assert.equal(emailDeliveryTimeouts.smtpGreetingTimeoutMs <= 15_000, true);
  assert.equal(emailDeliveryTimeouts.smtpSocketTimeoutMs <= 20_000, true);
  assert.equal(emailDeliveryTimeouts.resendTimeoutMs <= 20_000, true);

  // 6) Clock filtering of cached upcoming events.
  const upcomingFiltered = filterUpcomingPublishedEvents(
    [
      { status: "published", startsAt: "2026-06-01T10:00:00.000Z" } as EventRecord,
      { status: "published", startsAt: "2026-06-01T15:00:00.000Z" } as EventRecord,
    ],
    6,
    "2026-06-01T12:00:00.000Z",
  );
  assert.equal(upcomingFiltered.length, 1);
  assert.equal(upcomingFiltered[0].startsAt, "2026-06-01T15:00:00.000Z");
}

async function main() {
  testPublicChurchDto();
  await testUrlValidationAndSanitization();
  await testTransactionalUpdateReviewRaces();
  testUploadPathsAndAddressCoords();
  testEventMappers();
  await testRegistrationHelpers();
  await testGeocoderRateLimitAndEventClock();
  console.log("Audit remediation unit tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
