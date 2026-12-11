import { readFileSync } from "fs";
import assert from "node:assert/strict";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";

import {
  publicChurchInternalFieldNames,
  toPublicChurchRecord,
} from "../src/lib/public-church-record";
import type { ChurchRecord } from "../src/lib/types/directory";

const projectId = process.env.GCLOUD_PROJECT ?? "demo-find-your-church";

export async function runFirestoreRuleTests() {
  const testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
    },
  });

  try {
    await seedFirestore(testEnvironment);

    const anonymous = testEnvironment.unauthenticatedContext().firestore();
    const representativeA = testEnvironment
      .authenticatedContext("representative-a", { email: "rep-a@example.test" })
      .firestore();
    const representativeB = testEnvironment
      .authenticatedContext("representative-b", { email: "rep-b@example.test" })
      .firestore();
    const admin = testEnvironment
      .authenticatedContext("platform-admin", { email: "admin@example.test" })
      .firestore();

    await assertFails(getDoc(doc(anonymous, "churches/published-church")));
    await assertFails(getDocs(collection(anonymous, "churches")));
    await assertFails(getDoc(doc(representativeA, "churches/published-church")));
    await assertFails(getDocs(collection(representativeA, "churches")));
    await assertSucceeds(getDoc(doc(admin, "churches/published-church")));

    // DTO canary: ensure public projection drops all internal fields while preserving public fields.
    const canaryChurch: ChurchRecord = {
      id: "canary-church",
      slug: "canary-church",
      name: "Canary Church",
      customShareSlug: null,
      status: "published",
      cityId: "tx-palacios",
      countyId: "tx-matagorda",
      stateId: "tx",
      logoSrc: null,
      photos: [],
      denomination: "Non-denominational",
      additionalLeaders: [],
      description: "Public description.",
      serviceTimes: [],
      address: {
        line1: "100 Main St",
        city: "Palacios",
        stateCode: "TX",
        postalCode: "77465",
        countryCode: "US",
        latitude: 28.7047,
        longitude: -96.2175,
      },
      mailingAddress: null,
      phone: "361-555-0100",
      email: "public@example.test",
      website: "https://example.test",
      socialLinks: {},
      languages: ["English"],
      features: {
        childrenMinistry: false,
        youthMinistry: false,
        nurseryCare: false,
        spanishService: false,
        livestream: false,
        wheelchairAccessible: false,
      },
      ministryTags: [],
      lastVerifiedAt: "2026-08-01T00:00:00.000Z",
      listingVerificationStatus: "acknowledgement_due",
      lastListingAcknowledgedAt: "2025-08-01T00:00:00.000Z",
      lastRepresentativeActivityAt: "2026-07-01T00:00:00.000Z",
      listingVerificationRequestedAt: "2026-08-02T00:00:00.000Z",
      listingVerificationGraceEndsAt: "2026-08-16T00:00:00.000Z",
      listingVerificationReminder7SentAt: "2026-08-09T00:00:00.000Z",
      listingVerificationReminder3SentAt: "2026-08-13T00:00:00.000Z",
      listingVerificationToken: "secret-verification-token",
      archivedAt: null,
      archivedReason: null,
      primaryRepresentativeId: "rep-internal-id",
      autoPublishUpdates: true,
      submittedAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    };
    const publicDto = toPublicChurchRecord(canaryChurch);
    for (const internalField of publicChurchInternalFieldNames) {
      assert.equal(internalField in publicDto, false, `Internal field ${internalField} leaked in public DTO`);
    }
    assert.equal(publicDto.name, "Canary Church");
    assert.equal(publicDto.lastVerifiedAt, "2026-08-01T00:00:00.000Z");

    await assertSucceeds(getDoc(doc(anonymous, "publicEvents/published-event")));
    await assertFails(getDoc(doc(anonymous, "publicEvents/draft-event")));
    await assertSucceeds(getDoc(doc(anonymous, "publicEvents/unlisted-event")));
    await assertSucceeds(getDoc(doc(anonymous, "publicEvents/cancelled-published-event")));
    await assertFails(getDoc(doc(anonymous, "publicEvents/cancelled-unpublished-event")));

    await assertSucceeds(
      getDocs(
        query(
          collection(anonymous, "publicEvents"),
          where("status", "==", "published"),
          where("visibility", "==", "public"),
          where("wasPublished", "==", true),
        ),
      ),
    );
    await assertFails(
      getDocs(query(collection(anonymous, "publicEvents"), where("status", "==", "unlisted"))),
    );

    for (const privateCollection of [
      "events",
      "eventRegistrations",
      "eventRegistrationConfigurations",
      "eventFormVersions",
      "eventRegistrationCounters",
      "eventRegistrationTokens",
      "eventRegistrationConfirmations",
      "eventRegistrationIdempotency",
      "eventRegistrationRateLimits",
      "eventReports",
      "eventExports",
      "eventScheduledJobs",
      "operationalEvents",
      "churchUpdateAiReviews",
    ]) {
      await assertFails(getDoc(doc(anonymous, `${privateCollection}/private-record`)));
      await assertFails(getDocs(collection(anonymous, privateCollection)));
      await assertFails(getDoc(doc(representativeA, `${privateCollection}/private-record`)));
      await assertFails(getDoc(doc(representativeB, `${privateCollection}/private-record`)));
      await assertSucceeds(getDoc(doc(admin, `${privateCollection}/private-record`)));
    }

    await assertFails(
      setDoc(doc(representativeA, "eventRegistrations/forged-registration"), {
        churchId: "church-a",
        eventId: "published-event",
        status: "confirmed",
      }),
    );
    await assertFails(
      setDoc(doc(representativeA, "eventRegistrationCounters/published-event"), {
        confirmed: 999,
      }),
    );
    await assertFails(
      setDoc(doc(admin, "eventRegistrationCounters/published-event"), {
        confirmed: 999,
      }),
    );
    await assertFails(
      setDoc(doc(admin, "eventRegistrations/forged-registration"), {
        churchId: "church-a",
        eventId: "published-event",
        status: "confirmed",
      }),
    );
    await assertFails(
      setDoc(doc(admin, "publicEvents/forged-projection"), {
        status: "published",
        visibility: "public",
        wasPublished: true,
      }),
    );
    await assertFails(
      setDoc(doc(anonymous, "eventReports/public-forgery"), {
        eventId: "published-event",
        message: "Forged browser report",
      }),
    );
    await assertFails(
      setDoc(doc(representativeA, "eventReports/rep-forgery"), {
        eventId: "published-event",
        message: "Forged representative report",
      }),
    );
    await assertFails(
      setDoc(doc(representativeA, "eventFormVersions/forged-version"), {
        churchId: "church-b",
        version: 1,
      }),
    );
    await assertFails(
      setDoc(doc(representativeA, "auditLogs/forged-audit"), {
        action: "registration_approved",
      }),
    );
    await assertFails(
      setDoc(doc(representativeA, "users/representative-a"), {
        role: "admin",
      }),
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          suite: "firestore-rules",
          checks: [
            "raw churches documents cannot be read by anonymous users or representatives",
            "admin can read raw churches documents and public DTO omits internal fields",
            "published public event can be read",
            "draft public projection is denied",
            "unlisted direct read works but enumeration is denied",
            "only previously published cancelled events can be read",
            "registration, form, token, export, job, and counter records are private",
            "AI listing-review records are private to platform administrators",
            "public event reports cannot be forged directly through Firestore",
            "representatives cannot forge protected records or roles",
            "platform admin can read protected records but cannot forge server-maintained event data",
          ],
        },
        null,
        2,
      ),
    );
  } finally {
    await testEnvironment.cleanup();
  }
}

async function seedFirestore(testEnvironment: RulesTestEnvironment) {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    const now = new Date().toISOString();
    const publicBase = {
      churchId: "church-a",
      churchName: "Test Church A",
      slug: "test-event",
      title: "Test Event",
      startsAt: now,
      visibility: "public",
      wasPublished: true,
      publishedAt: now,
    };

    await Promise.all([
      setDoc(doc(firestore, "churches/published-church"), {
        name: "Published Church",
        slug: "published-church",
        status: "published",
        listingVerificationToken: "secret-token",
        primaryRepresentativeId: "rep-a",
        autoPublishUpdates: false,
      }),
      setDoc(doc(firestore, "users/platform-admin"), { role: "admin" }),
      setDoc(doc(firestore, "users/representative-a"), { role: "church_primary" }),
      setDoc(doc(firestore, "users/representative-b"), { role: "church_primary" }),
      setDoc(doc(firestore, "publicEvents/published-event"), {
        ...publicBase,
        status: "published",
      }),
      setDoc(doc(firestore, "publicEvents/draft-event"), {
        ...publicBase,
        status: "draft",
        wasPublished: false,
      }),
      setDoc(doc(firestore, "publicEvents/unlisted-event"), {
        ...publicBase,
        status: "unlisted",
        visibility: "unlisted",
      }),
      setDoc(doc(firestore, "publicEvents/cancelled-published-event"), {
        ...publicBase,
        status: "cancelled",
      }),
      setDoc(doc(firestore, "publicEvents/cancelled-unpublished-event"), {
        ...publicBase,
        status: "cancelled",
        wasPublished: false,
        publishedAt: null,
      }),
    ]);

    for (const privateCollection of [
      "events",
      "eventRegistrations",
      "eventRegistrationConfigurations",
      "eventFormVersions",
      "eventRegistrationCounters",
      "eventRegistrationTokens",
      "eventRegistrationConfirmations",
      "eventRegistrationIdempotency",
      "eventRegistrationRateLimits",
      "eventReports",
      "eventExports",
      "eventScheduledJobs",
      "operationalEvents",
      "churchUpdateAiReviews",
    ]) {
      await setDoc(doc(firestore, `${privateCollection}/private-record`), {
        churchId: "church-a",
        eventId: "published-event",
        createdAt: now,
      });
    }
  });
}

if (process.argv[1]?.includes("test-firestore-rules")) {
  runFirestoreRuleTests().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
