import { revalidatePath, revalidateTag } from "next/cache";

import {
  publicChurchDataCacheTag,
  publicEventDataCacheTag,
} from "@/lib/public-cache";

export function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    // Revalidation is helpful, but it should never break a user-facing workflow.
    console.warn(`Skipping revalidatePath for "${path}": ${message}`);
  }
}

export function safeRevalidateTag(tag: string) {
  try {
    revalidateTag(tag, { expire: 0 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    // Revalidation is helpful, but it should never break a user-facing workflow.
    console.warn(`Skipping revalidateTag for "${tag}": ${message}`);
  }
}

export function safeRevalidatePublicChurchContent(paths: string[] = []) {
  safeRevalidateTag(publicChurchDataCacheTag);
  safeRevalidatePath("/");
  safeRevalidatePath("/churches");
  safeRevalidatePath("/sitemap.xml");

  paths.forEach((path) => safeRevalidatePath(path));
}

export function safeRevalidatePublicEventContent(paths: string[] = []) {
  safeRevalidateTag(publicEventDataCacheTag);
  safeRevalidatePath("/");
  safeRevalidatePath("/events");
  safeRevalidatePath("/sitemap.xml");

  paths.forEach((path) => safeRevalidatePath(path));
}
