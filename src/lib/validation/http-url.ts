import { z } from "zod";

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function normalizeSafeExternalHttpUrl(
  value: string | null | undefined,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) {
    return undefined;
  }

  return trimmed;
}

export function sanitizeActionHref(
  value: string | null | undefined,
  options?: { allowMailto?: boolean; allowTel?: boolean },
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    ) {
      return trimmed;
    }

    if (options?.allowMailto && parsed.protocol === "mailto:") {
      return trimmed;
    }

    if (options?.allowTel && parsed.protocol === "tel:") {
      return trimmed;
    }

    return undefined;
  } catch {
    return undefined;
  }
}

export const optionalHttpUrlSchema = z.preprocess(
  (value) => {
    if (typeof value !== "string") {
      return undefined;
    }

    const trimmedValue = value.trim();
    return trimmedValue.length > 0 ? trimmedValue : undefined;
  },
  z
    .string()
    .url("Enter a valid URL.")
    .refine(isSafeHttpUrl, "URL must use http:// or https://.")
    .optional(),
);
