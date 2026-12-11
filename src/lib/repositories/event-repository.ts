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

export function filterUpcomingPublishedEvents(
  events: EventRecord[],
  limit?: number,
  now = new Date().toISOString(),
) {
  const upcoming = events
    .filter((event) => event.status === "published" && event.startsAt >= now)
    .sort((leftEvent, rightEvent) =>
      leftEvent.startsAt.localeCompare(rightEvent.startsAt),
    );

  return typeof limit === "number" ? upcoming.slice(0, limit) : upcoming;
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
  const now = new Date().toISOString();

  if (getRepositoryMode() === "firebase") {
    const events = filterUpcomingPublishedEvents(
      await getCachedUpcomingPublishedEventsFromFirebase(limit),
      limit,
      now,
    );

    if (events.length > 0 || !canUseLocalEventFallback()) {
      return events;
    }
  }

  if (!canUseLocalEventFallback()) {
    return [];
  }

  return filterUpcomingPublishedEvents(localEvents, limit, now);
}

export async function getUpcomingPublishedEventsForChurch(churchId: string, limit = 6) {
  const now = new Date().toISOString();

  if (getRepositoryMode() === "firebase") {
    const events = filterUpcomingPublishedEvents(
      await getCachedUpcomingPublishedEventsForChurchFromFirebase(
        churchId,
        limit,
      ),
      limit,
      now,
    );

    if (events.length > 0 || !canUseLocalEventFallback()) {
      return events;
    }
  }

  if (!canUseLocalEventFallback()) {
    return [];
  }

  return filterUpcomingPublishedEvents(
    localEvents.filter((event) => event.churchId === churchId),
    limit,
    now,
  );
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
