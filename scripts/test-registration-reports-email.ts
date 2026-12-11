import assert from "node:assert/strict";

import { writeFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { readTestWorkbook } from "./lib/xlsx-test-reader";
import { PDFDocument } from "pdf-lib";

import { getDefaultRegistrationConfiguration } from "@/lib/validation/registration";
import {
  generateRegistrationPdf,
  generateRegistrationWorkbook,
  resolveExportFields,
} from "@/lib/services/registration-report-service";
import { validateRegistrationReportRecipients } from "@/lib/services/registration-export-service";
import {
  buildEventCancellationEmail,
  buildEventReminderEmail,
  buildOrganizerRegistrationNotificationEmail,
  buildRegistrantRegistrationConfirmationEmail,
  buildRegistrationCancellationNotificationEmail,
  buildRegistrationUpdatedNotificationEmail,
  buildWaitlistPromotionNotificationEmail,
} from "@/lib/services/registration-notification-service";
import type { EventRecord } from "@/lib/types/events";
import type {
  RegistrationFieldSchema,
  RegistrationFormVersionRecord,
  RegistrationRecord,
} from "@/lib/types/registrations";

function field(
  id: string,
  label: string,
  type: RegistrationFieldSchema["type"],
  displayOrder: number,
  options: Partial<RegistrationFieldSchema> = {},
): RegistrationFieldSchema {
  return {
    id,
    label,
    type,
    displayOrder,
    required: options.required ?? false,
    options: options.options ?? [],
    includeInExports: options.includeInExports ?? true,
    sensitiveClassification: options.sensitiveClassification ?? "none",
    minValue: options.minValue ?? null,
    maxValue: options.maxValue ?? null,
    minSelections: options.minSelections ?? null,
    maxSelections: options.maxSelections ?? null,
    minLength: options.minLength ?? null,
    maxLength: options.maxLength ?? null,
    defaultValue: options.defaultValue ?? null,
    condition: options.condition ?? null,
    participantFields: options.participantFields,
  };
}

async function run() {
  const event = {
    id: "event-report-test",
    churchId: "church-report-test",
    churchName: "Report Test Church",
    title: "Community Workshop",
    slug: "community-workshop",
    startsAt: "2030-09-10T23:00:00.000Z",
    endsAt: "2030-09-11T01:00:00.000Z",
    timeZone: "America/Chicago",
    status: "published",
    contactEmail: "events@church.example",
    cancellationMessage: "The host church will share a new date soon.",
  } as EventRecord;
  const safeNotes = field("safe_notes", "Notes", "short_text", 0);
  const mealChoice = field("meal_choice", "Meal choice", "dropdown", 1, {
    options: [
      { id: "meal-one", label: "Standard", value: "standard" },
      { id: "meal-two", label: "Vegetarian", value: "vegetarian" },
    ],
  });
  const allergies = field("allergies", "Allergies", "long_text", 2, {
    sensitiveClassification: "health_accommodation",
  });
  const participantName = field("child_name", "Child name", "full_name", 0, {
    sensitiveClassification: "minor",
  });
  const children = field("children", "Children", "repeating_child_group", 3, {
    sensitiveClassification: "minor",
    participantFields: [participantName],
  });
  const formVersion: RegistrationFormVersionRecord = {
    id: "form-version-one",
    eventId: event.id,
    churchId: event.churchId,
    version: 1,
    status: "active",
    title: "Workshop registration",
    sections: [{
      id: "section-one",
      title: "Registration",
      displayOrder: 0,
      fields: [safeNotes, mealChoice, allergies, children],
    }],
    schemaFingerprint: "test-fingerprint",
    createdByUserId: "user-one",
    createdAt: "2030-01-01T00:00:00.000Z",
    activatedAt: "2030-01-01T00:00:00.000Z",
    retiredAt: null,
  };
  const registration: RegistrationRecord = {
    id: "registration-one",
    eventId: event.id,
    churchId: event.churchId,
    formVersionId: formVersion.id,
    formVersion: 1,
    formTitle: formVersion.title,
    confirmationNumber: "FYC-ABCDEF123456",
    status: "confirmed",
    contactName: "Grace Tester",
    contactNameNormalized: "grace tester",
    contactSearchPrefixes: ["gr", "gra", "grace", "te", "test", "tester"],
    contactEmail: "grace@example.test",
    contactPhone: "361-555-0100",
    attendeeCount: 2,
    capacityUnits: 2,
    answers: {
      safe_notes: "=HYPERLINK(\"https://malicious.example\")",
      meal_choice: "vegetarian",
      allergies: "Private allergy detail",
      children: [{ child_name: "Child Tester" }],
    },
    answerLabels: {
      safe_notes: "Notes",
      meal_choice: "Meal choice",
      allergies: "Allergies",
      children: "Children",
    },
    privateOrganizerNotes: "Private organizer note",
    source: "public",
    idempotencyKeyHash: "test-hash",
    submittedAt: "2030-08-01T12:00:00.000Z",
    updatedAt: "2030-08-01T12:00:00.000Z",
    cancelledAt: null,
    checkedInAt: null,
    attendedAt: null,
    noShowAt: null,
    lastEditedByUserId: null,
  };
  const configuration = getDefaultRegistrationConfiguration({
    eventId: event.id,
    churchId: event.churchId,
    mode: "internal_custom",
    actorUserId: "user-one",
    capacity: 100,
  });
  const reportInput = {
    event,
    configuration,
    registrations: [registration],
    formVersions: [formVersion],
    selectedFieldIds: [safeNotes.id, mealChoice.id],
    includeSensitive: false,
  };

  for (const reportType of ["roster", "sign_in", "check_in"] as const) {
    for (const orientation of ["portrait", "landscape"] as const) {
      const pdfBuffer = await generateRegistrationPdf({ ...reportInput, reportType, orientation });
      assert.equal(pdfBuffer.subarray(0, 4).toString(), "%PDF");
      const pdf = await PDFDocument.load(pdfBuffer);
      assert.ok(pdf.getPageCount() >= 1);
      assert.equal(pdf.getAuthor(), "El Roi Digital Ministries");
      assert.equal(pdf.getCreator(), "Find Your Church Palacios");
      assert.match(pdf.getSubject() ?? "", /Find Your Church Palacios/);
      const [width, height] = pdf.getPage(0).getSize().width > pdf.getPage(0).getSize().height
        ? ["landscape", "portrait"]
        : ["portrait", "landscape"];
      assert.equal(width, orientation);
      assert.notEqual(height, orientation);
    }
  }

  const defaultFields = resolveExportFields({
    formVersions: [formVersion],
    selectedFieldIds: [],
    includeSensitive: false,
  });
  assert.deepEqual(defaultFields.map((entry) => entry.id), ["safe_notes", "meal_choice"]);
  assert.throws(
    () => resolveExportFields({ formVersions: [formVersion], selectedFieldIds: ["allergies"], includeSensitive: false }),
    /deliberate confirmation/i,
  );

  const workbookBuffer = await generateRegistrationWorkbook({
    ...reportInput,
    selectedFieldIds: [safeNotes.id, mealChoice.id, children.id],
    includeSensitive: true,
  });
  const files = unzipSync(workbookBuffer);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseTagValue: false,
    isArray: (_name, path) => [
      "workbook.sheets.sheet", "worksheet.sheetData.row", "worksheet.sheetData.row.c",
      "sst.si", "styleSheet.cellXfs.xf", "styleSheet.fills.fill", "styleSheet.fonts.font",
    ].includes(String(path)),
  });
  const readXml = (name: string) => {
    assert.ok(files[name], `Missing workbook part: ${name}`);
    const content = strFromU8(files[name]);
    assert.equal(XMLValidator.validate(content), true, `Invalid XML: ${name}`);
    return parser.parse(content);
  };
  for (const [name, content] of Object.entries(files)) {
    if (name.endsWith(".xml") || name.endsWith(".rels")) {
      assert.equal(XMLValidator.validate(strFromU8(content)), true, `Invalid XML: ${name}`);
    }
  }
  const workbookSheetNames = readXml("xl/workbook.xml").workbook.sheets.sheet.map((sheet: { name: string }) => sheet.name);
  assert.deepEqual(workbookSheetNames, ["Event Summary", "Registrations", "Participants", "Answer Summary"]);
  const core = readXml("docProps/core.xml")["cp:coreProperties"];
  assert.equal(core["dc:creator"], "Find Your Church Palacios / El Roi Digital Ministries");
  assert.match(core["dc:description"], /provided free of charge/i);
  assert.equal(readXml("docProps/app.xml").Properties.Company, "El Roi Digital Ministries");
  const summary = readXml("xl/worksheets/sheet1.xml").worksheet;
  const registrationsSheet = readXml("xl/worksheets/sheet2.xml").worksheet;
  const styles = readXml("xl/styles.xml").styleSheet;
  const strings = readXml("xl/sharedStrings.xml").sst.si.map((entry: { t: string | { "#text": string } }) =>
    typeof entry.t === "string" ? entry.t : entry.t?.["#text"] ?? "",
  );
  type XmlCell = { r: string; s: string; t?: string; v: string };
  const valueOf = (cell: XmlCell) => cell.t === "s" ? strings[Number(cell.v)] : Number(cell.v);
  const headerCells = registrationsSheet.sheetData.row[0].c as XmlCell[];
  const notesHeader = headerCells.find((cell) => valueOf(cell) === "Notes");
  assert.ok(notesHeader);
  const notesAddress = notesHeader.r.replace(/1$/, "2");
  const notesCell = (registrationsSheet.sheetData.row[1].c as XmlCell[]).find((cell) => cell.r === notesAddress);
  assert.ok(notesCell);
  assert.match(String(valueOf(notesCell)), /^'/);
  const headerStyle = styles.cellXfs.xf[Number(headerCells[0].s)];
  assert.equal(styles.fills.fill[Number(headerStyle.fillId)].patternFill.fgColor.rgb, "FF0B4A24");
  assert.match(registrationsSheet.headerFooter.oddFooter, /provided free/i);
  assert.equal(registrationsSheet.sheetViews.sheetView.pane.state, "frozen");
  assert.equal(registrationsSheet.autoFilter.ref, "A1:H2");
  const summaryStyle = styles.cellXfs.xf[Number(summary.sheetData.row[0].c[0].s)];
  assert.equal(styles.fills.fill[Number(summaryStyle.fillId)].patternFill.fgColor.rgb, "FF06381C");
  assert.equal(summary.hyperlinks.hyperlink.ref, "B12");
  const summaryRelationship = readXml("xl/worksheets/_rels/sheet1.xml.rels").Relationships.Relationship;
  assert.equal(summaryRelationship.Target, "https://elroidigital.org/donate.html");
  assert.equal(summary.pageSetup.orientation, "portrait");
  assert.equal(registrationsSheet.pageSetup.orientation, "landscape");
  const secondRow = registrationsSheet.sheetData.row[1].c as XmlCell[];
  assert.equal(valueOf(secondRow.find((cell) => cell.r === "D2")!), 2);
  const dateCell = secondRow.find((cell) => cell.r === "E2")!;
  assert.ok(Number.isFinite(valueOf(dateCell)));
  assert.equal(styles.cellXfs.xf[Number(dateCell.s)].numFmtId, "164");
  assert.doesNotMatch(strings.join(" "), /Private allergy detail|Private organizer note/);
  for (const [name, content] of Object.entries(files)) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) assert.doesNotMatch(strFromU8(content), /<f[ >]/);
  }

  const privateSafeBuffer = await generateRegistrationWorkbook({ ...reportInput, selectedFieldIds: [], includeSensitive: false });
  const privateSafeFiles = unzipSync(privateSafeBuffer);
  assert.doesNotMatch(strFromU8(privateSafeFiles["xl/sharedStrings.xml"]), /Private allergy detail|Private organizer note|Child Tester/);

  if (process.env.FYC_REPORT_TEST_XLSX_PATH) {
    writeFileSync(process.env.FYC_REPORT_TEST_XLSX_PATH, workbookBuffer);
  }

  const edgeName = 'constructor & <church> 日本語 😀 _x0041_';
  const edgeBuffer = await generateRegistrationWorkbook({
    ...reportInput,
    registrations: [{ ...registration, contactName: edgeName }],
    selectedFieldIds: [],
    includeSensitive: false,
  });
  assert.equal(readTestWorkbook(edgeBuffer).getSheet("Registrations")!.rows[1][0], edgeName);
  if (process.env.FYC_REPORT_TEST_XLSX_PATH) writeFileSync(process.env.FYC_REPORT_TEST_XLSX_PATH + ".edge.xlsx", edgeBuffer);

  const largeInput = Array.from({ length: 500 }, (_, index) => ({
    ...registration,
    id: `load-${index}`,
    status: index < 478 ? "confirmed" as const : index < 499 ? "waitlisted" as const : "cancelled" as const,
    answers: { ...registration.answers, children: Array.from({ length: index < 333 ? 2 : 1 }, () => ({ child_name: "Load-test child" })) },
  }));
  const largeBuffer = await generateRegistrationWorkbook({ ...reportInput, registrations: largeInput, selectedFieldIds: [safeNotes.id, mealChoice.id, children.id], includeSensitive: true });
  const largeWorkbook = readTestWorkbook(largeBuffer);
  assert.equal(largeWorkbook.getSheet("Registrations")!.rowCount, 501);
  assert.equal(largeWorkbook.getSheet("Participants")!.rowCount, 834);
  const largeSummary = new Map(largeWorkbook.getSheet("Event Summary")!.rows.map((row) => [row[0], row[1]]));
  assert.equal(largeSummary.get("Confirmed registrations"), 478);
  assert.equal(largeSummary.get("Waitlist total"), 21);
  assert.equal(largeSummary.get("Cancelled total"), 1);
  assert.ok(largeBuffer.byteLength < 10 * 1024 * 1024);
  const approvedRecipients = validateRegistrationReportRecipients({
    recipients: ["GRACE@EXAMPLE.TEST", "events@church.example", "grace@example.test"],
    approvedRecipients: ["grace@example.test", "events@church.example"],
  });
  assert.deepEqual(approvedRecipients, ["grace@example.test", "events@church.example"]);
  assert.throws(
    () => validateRegistrationReportRecipients({
      recipients: ["attacker@example.test"],
      approvedRecipients: ["events@church.example"],
    }),
    /only to the signed-in representative/i,
  );

  const notificationBuilders = [
    buildRegistrantRegistrationConfirmationEmail({ event, registration, accessToken: "safe-token", managementEnabled: true }),
    buildRegistrationUpdatedNotificationEmail({ event, registration, accessToken: "safe-token" }),
    buildWaitlistPromotionNotificationEmail({ event, registration: { ...registration, status: "confirmed" } }),
    buildRegistrationCancellationNotificationEmail({ event, registration: { ...registration, status: "cancelled" } }),
    buildEventCancellationEmail({ event, registration }),
    buildEventReminderEmail({ event, registration }),
    buildOrganizerRegistrationNotificationEmail({ event, registration, capacityReached: true }),
  ];
  for (const email of notificationBuilders) {
    assert.ok(email);
    assert.doesNotMatch(email!.subject, /allergy|private organizer/i);
    assert.doesNotMatch(email!.body, /Private allergy detail|Private organizer note/i);
    assert.equal(email!.relatedEntityId, registration.id);
  }
  const waitlistEmail = buildRegistrantRegistrationConfirmationEmail({
    event,
    registration: { ...registration, status: "waitlisted" },
    accessToken: "safe-token",
    managementEnabled: true,
  });
  assert.match(waitlistEmail!.subject, /Waitlist confirmation/);
  assert.match(buildOrganizerRegistrationNotificationEmail({ event, registration, capacityReached: true })!.body, /capacity has been reached/i);

  console.log(JSON.stringify({
    ok: true,
    suite: "registration-reports-email",
    pdfVariants: 6,
    workbookSheets: workbookSheetNames,
    emailTemplates: notificationBuilders.length + 1,
  }, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
