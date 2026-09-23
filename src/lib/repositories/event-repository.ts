import { unstable_cache } from "next/cache";

import {
  publicEventDataCacheTag,
  publicEventDataRevalidateSeconds,
} from "@/lib/public-cache";
import {
  getPublicEventBySlugFromFirebase,
  getUpcomingPublishedEventsForChurchFromFirebase,
  getUpcomingPublishedEventsFromFirebase,
} from "@/lib/repositories/firebase-event-repository";
import { getRepositoryMode } from "@/lib/repositories/repository-mode";
import type { EventRecord } from "@/lib/types/events";

const localEvents: EventRecord[] = [];

function canUseLocalEventFallback() {
  return process.env.NODE_ENV !== "production";
}

function sortUpcomingEvents(events: EventRecord[]) {
  const now = new Date().toISOString();

  return events
    .filter((event) => event.status === "published" && event.startsAt >= now)
    .sort((leftEvent, rightEvent) => leftEvent.startsAt.localeCompare(rightEvent.startsAt));
}

const getCachedUpcomingPublishedEventsFromFirebase = unstable_cache(
  async (limit: number) => getUpcomingPublishedEventsFromFirebase(limit),
  ["public-upcoming-events-v1"],
  {
    revalidate: publicEventDataRevalidateSeconds,
    tags: [publicEventDataCacheTag],
  },
);

const getCachedUpcomingPublishedEventsForChurchFromFirebase = unstable_cache(
  async (churchId: string, limit: number) =>
    getUpcomingPublishedEventsForChurchFromFirebase(churchId, limit),
  ["public-upcoming-events-for-church-v1"],
  {
    revalidate: publicEventDataRevalidateSeconds,
    tags: [publicEventDataCacheTag],
  },
);

const getCachedPublicEventBySlugFromFirebase = unstable_cache(
  async (eventSlug: string) => getPublicEventBySlugFromFirebase(eventSlug),
  ["public-event-by-slug-v1"],
  {
    revalidate: publicEventDataRevalidateSeconds,
    tags: [publicEventDataCacheTag],
  },
);

export async function getUpcomingPublishedEvents(limit = 12) {
  if (getRepositoryMode() === "firebase") {
    const events = await getCachedUpcomingPublishedEventsFromFirebase(limit);

    if (events.length > 0 || !canUseLocalEventFallback()) {
      return events;
    }
  }

  if (!canUseLocalEventFallback()) {
    return [];
  }

  return sortUpcomingEvents(localEvents).slice(0, limit);
}

export async function getUpcomingPublishedEventsForChurch(churchId: string, limit = 6) {
  if (getRepositoryMode() === "firebase") {
    const events = await getCachedUpcomingPublishedEventsForChurchFromFirebase(
      churchId,
      limit,
    );

    if (events.length > 0 || !canUseLocalEventFallback()) {
      return events;
    }
  }

  if (!canUseLocalEventFallback()) {
    return [];
  }

  return sortUpcomingEvents(localEvents)
    .filter((event) => event.churchId === churchId)
    .slice(0, limit);
}

export async function getPublicEventBySlug(eventSlug: string) {
  if (getRepositoryMode() === "firebase") {
    const event = await getCachedPublicEventBySlugFromFirebase(eventSlug);

    if (event || !canUseLocalEventFallback()) {
      return event;
    }
  }

  if (!canUseLocalEventFallback()) {
    return null;
  }

  return (
    localEvents.find(
      (event) =>
        event.slug === eventSlug &&
        (event.status === "published" || event.status === "unlisted"),
    ) ?? null
  );
}
