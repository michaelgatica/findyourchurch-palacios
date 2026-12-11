import type { EventRecord } from "@/lib/types/events";
import type {
  EventRegistrationConfigurationRecord,
  RegistrationAnswerValue,
  RegistrationFieldCondition,
  RegistrationFieldSchema,
  RegistrationFormSection,
  RegistrationRecord,
} from "@/lib/types/registrations";

const prohibitedQuestionPatterns = [
  /social security/i,
  /\bssn\b/i,
  /driver'?s? licen[cs]e/i,
  /government (id|identification)/i,
  /passport number/i,
  /credit card/i,
  /debit card/i,
  /bank account/i,
  /routing number/i,
];

export function isProhibitedRegistrationQuestion(field: RegistrationFieldSchema) {
  const searchableText = [field.label, field.helpText, field.organizerExplanation]
    .filter(Boolean)
    .join(" ");
  return prohibitedQuestionPatterns.some((pattern) => pattern.test(searchableText));
}

export function isSensitiveField(field: RegistrationFieldSchema) {
  return (
    field.sensitiveClassification !== "none" &&
    field.sensitiveClassification !== "standard_contact"
  );
}

function valueIsChecked(value: RegistrationAnswerValue) {
  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return Boolean(value);
}

export function conditionIsMet(
  condition: RegistrationFieldCondition | null | undefined,
  answers: Record<string, RegistrationAnswerValue>,
) {
  if (!condition) {
    return true;
  }

  const sourceValue = answers[condition.sourceFieldId];

  if (condition.operator === "checked") {
    return valueIsChecked(sourceValue);
  }

  if (condition.operator === "greater_than") {
    return Number(sourceValue) > Number(condition.value ?? 0);
  }

  if (Array.isArray(sourceValue)) {
    return sourceValue.map(String).includes(String(condition.value ?? ""));
  }

  return String(sourceValue ?? "") === String(condition.value ?? "");
}

export function flattenRegistrationFields(sections: RegistrationFormSection[]) {
  return sections
    .toSorted((left, right) => left.displayOrder - right.displayOrder)
    .flatMap((section) =>
      section.fields.toSorted((left, right) => left.displayOrder - right.displayOrder),
    );
}

export function neutralizeSpreadsheetFormula(value: unknown) {
  if (typeof value !== "string") {
    return value;
  }

  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

export function maskSensitiveValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  return "Sensitive value withheld";
}

const lockedSelfServiceStatuses = new Set<RegistrationRecord["status"]>([
  "cancelled",
  "checked_in",
  "attended",
  "no_show",
]);

export function getRegistrantSelfServicePermissions(input: {
  event: Pick<EventRecord, "status" | "startsAt" | "endsAt">;
  configuration: Pick<
    EventRegistrationConfigurationRecord,
    "allowRegistrantEditing" | "allowRegistrantCancellation"
  >;
  registration: Pick<RegistrationRecord, "status">;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  const eventEnded =
    new Date(input.event.endsAt ?? input.event.startsAt).getTime() < now;
  const eventCancelled = input.event.status === "cancelled";
  const statusLocked = lockedSelfServiceStatuses.has(input.registration.status);

  let blockedReason: string | null = null;
  if (input.registration.status === "cancelled") {
    blockedReason = "This registration has already been cancelled.";
  } else if (statusLocked) {
    blockedReason =
      "This registration is already checked in or marked as attended and can no longer be changed online.";
  } else if (eventCancelled) {
    blockedReason = "This event has been cancelled.";
  } else if (eventEnded) {
    blockedReason =
      "This event has ended, so online changes and cancellations are closed.";
  }

  return {
    canEdit: !blockedReason && input.configuration.allowRegistrantEditing,
    canCancel: !blockedReason && input.configuration.allowRegistrantCancellation,
    blockedReason,
  };
}
