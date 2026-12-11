import { formatAddress, type GeoPoint } from "@/lib/church-utils";
import { siteConfig } from "@/lib/config/site";
import { createFixedWindowRateLimiter } from "@/lib/rate-limit";
import type { PublicChurchRecord } from "@/lib/types/directory";

const knownChurchCoordinatesBySlug: Record<string, GeoPoint> = {
  "grace-harbor-fellowship": {
    latitude: 28.7054,
    longitude: -96.2188,
  },
  "st-mark-by-the-bay": {
    latitude: 28.7066,
    longitude: -96.2146,
  },
  "iglesia-esperanza-palacios": {
    latitude: 28.7079,
    longitude: -96.2132,
  },
  "annual-verification-test-church": {
    latitude: 28.7092,
    longitude: -96.2174,
  },
  "annual-verification-test-church-b": {
    latitude: 28.7099,
    longitude: -96.2161,
  },
};

export interface PublicChurchMapCoordinate {
  id: string;
  latitude: number;
  longitude: number;
}

export interface PublicDirectoryMapCoordinatesPage {
  coordinates: PublicChurchMapCoordinate[];
  complete: boolean;
  pendingCount: number;
  nextCursor: string | null;
}

interface GeocodeCacheEntry {
  coordinates: GeoPoint | null;
  expiresAt: number;
}

interface UpstreamFetchOutcome {
  coordinates: GeoPoint | null;
  cacheable: boolean;
}

export interface ChurchMapGeocoderOptions {
  maxCacheEntries?: number;
  successTtlMs?: number;
  negativeTtlMs?: number;
  minProviderIntervalMs?: number;
  requestTimeoutMs?: number;
  maxInFlightRequests?: number;
  maxQueueDepth?: number;
  maxQueueWaitMs?: number;
  globalWindowMs?: number;
  maxUpstreamRequestsPerWindow?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  fetchFn?: typeof fetch;
}

export const defaultMapGeocodeLimits = {
  maxCacheEntries: 500,
  successTtlMs: 24 * 60 * 60 * 1000,
  negativeTtlMs: 10 * 60 * 1000,
  minProviderIntervalMs: 1100,
  requestTimeoutMs: 3500,
  maxInFlightRequests: 16,
  maxQueueDepth: 16,
  maxQueueWaitMs: 4000,
  globalWindowMs: 60 * 1000,
  maxUpstreamRequestsPerWindow: 60,
  maxUncachedLookupsPerBatch: 4,
  batchDeadlineMs: 4000,
} as const;

function normalizeLocationQuery(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function defaultSleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createChurchMapGeocoder(options: ChurchMapGeocoderOptions = {}) {
  const maxCacheEntries = Math.max(
    options.maxCacheEntries ?? defaultMapGeocodeLimits.maxCacheEntries,
    1,
  );
  const successTtlMs =
    options.successTtlMs ?? defaultMapGeocodeLimits.successTtlMs;
  const negativeTtlMs =
    options.negativeTtlMs ?? defaultMapGeocodeLimits.negativeTtlMs;
  const minProviderIntervalMs = Math.max(
    options.minProviderIntervalMs ?? defaultMapGeocodeLimits.minProviderIntervalMs,
    0,
  );
  const requestTimeoutMs = Math.max(
    options.requestTimeoutMs ?? defaultMapGeocodeLimits.requestTimeoutMs,
    1,
  );
  const maxInFlightRequests = Math.max(
    options.maxInFlightRequests ?? defaultMapGeocodeLimits.maxInFlightRequests,
    1,
  );
  const maxQueueDepth = Math.max(
    options.maxQueueDepth ?? defaultMapGeocodeLimits.maxQueueDepth,
    1,
  );
  const maxQueueWaitMs = Math.max(
    options.maxQueueWaitMs ?? defaultMapGeocodeLimits.maxQueueWaitMs,
    1,
  );
  const globalLimiter = createFixedWindowRateLimiter({
    maxRequests: Math.max(
      options.maxUpstreamRequestsPerWindow ??
        defaultMapGeocodeLimits.maxUpstreamRequestsPerWindow,
      1,
    ),
    windowMs: Math.max(
      options.globalWindowMs ?? defaultMapGeocodeLimits.globalWindowMs,
      1,
    ),
    maxTrackedKeys: 1,
  });

  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const fetchFn = options.fetchFn ?? fetch;

  const geocodeCache = new Map<string, GeocodeCacheEntry>();
  const inFlightRequests = new Map<string, Promise<UpstreamFetchOutcome>>();
  let providerQueue: Promise<void> = Promise.resolve();
  let nextProviderRequestAt = 0;
  let queuedCount = 0;

  function pruneCacheIfFull(currentNow: number) {
    if (geocodeCache.size < maxCacheEntries) {
      return;
    }

    for (const [key, entry] of geocodeCache.entries()) {
      if (entry.expiresAt <= currentNow) {
        geocodeCache.delete(key);
      }
    }

    while (geocodeCache.size >= maxCacheEntries) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      geocodeCache.delete(oldestKey);
    }
  }

  function readFreshCache(normalizedQuery: string): GeocodeCacheEntry | null {
    const cached = geocodeCache.get(normalizedQuery);

    if (!cached) {
      return null;
    }

    const currentNow = now();

    if (cached.expiresAt <= currentNow) {
      geocodeCache.delete(normalizedQuery);
      return null;
    }

    geocodeCache.delete(normalizedQuery);
    geocodeCache.set(normalizedQuery, cached);
    return cached;
  }

  function writeCache(normalizedQuery: string, coordinates: GeoPoint | null) {
    const currentNow = now();
    geocodeCache.delete(normalizedQuery);
    pruneCacheIfFull(currentNow);
    const ttlMs = coordinates ? successTtlMs : negativeTtlMs;
    geocodeCache.set(normalizedQuery, {
      coordinates,
      expiresAt: currentNow + ttlMs,
    });
  }

  function enqueueUpstreamFetch(query: string): Promise<UpstreamFetchOutcome> {
    if (queuedCount >= maxQueueDepth) {
      return Promise.resolve({ coordinates: null, cacheable: false });
    }

    const enqueuedAt = now();
    const deadlineAt = enqueuedAt + maxQueueWaitMs;
    queuedCount += 1;

    const runTask = async (): Promise<UpstreamFetchOutcome> => {
      try {
        const remainingBeforeSleep = deadlineAt - now();
        if (remainingBeforeSleep <= 0) {
          return { coordinates: null, cacheable: false };
        }

        if (minProviderIntervalMs > 0) {
          const waitMs = Math.max(0, nextProviderRequestAt - now());
          if (waitMs >= remainingBeforeSleep) {
            return { coordinates: null, cacheable: false };
          }
          if (waitMs > 0) {
            await sleep(waitMs);
          }
          nextProviderRequestAt = now() + minProviderIntervalMs;
        }

        const remainingForFetch = deadlineAt - now();
        if (remainingForFetch <= 0) {
          return { coordinates: null, cacheable: false };
        }

        if (!globalLimiter.consume("__global_upstream__", now()).allowed) {
          return { coordinates: null, cacheable: false };
        }

        const effectiveTimeoutMs = Math.min(
          requestTimeoutMs,
          Math.max(1, remainingForFetch),
        );

        try {
          const requestUrl = new URL("https://nominatim.openstreetmap.org/search");
          requestUrl.searchParams.set("q", query);
          requestUrl.searchParams.set("format", "jsonv2");
          requestUrl.searchParams.set("limit", "1");
          requestUrl.searchParams.set("countrycodes", "us");

          const response = await fetchFn(requestUrl, {
            headers: {
              "Accept-Language": "en-US,en;q=0.9",
              "User-Agent": `${siteConfig.launchName.replace(/\s+/g, "")}/1.0 (${siteConfig.contactEmail})`,
            },
            signal: AbortSignal.timeout(effectiveTimeoutMs),
          });

          if (!response.ok) {
            return { coordinates: null, cacheable: true };
          }

          const payload = (await response.json()) as Array<{
            lat?: string;
            lon?: string;
          }>;
          const match = payload[0];

          if (!match?.lat || !match.lon) {
            return { coordinates: null, cacheable: true };
          }

          const latitude = Number(match.lat);
          const longitude = Number(match.lon);

          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            return { coordinates: null, cacheable: true };
          }

          return {
            coordinates: {
              latitude,
              longitude,
            },
            cacheable: true,
          };
        } catch (error) {
          console.warn(`Unable to geocode location query "${query}".`, error);
          return { coordinates: null, cacheable: true };
        }
      } finally {
        queuedCount = Math.max(0, queuedCount - 1);
      }
    };

    const queuedTask = providerQueue.then(runTask, runTask);
    providerQueue = queuedTask.then(
      () => undefined,
      () => undefined,
    );
    return queuedTask;
  }

  async function geocodeWithOutcome(query: string): Promise<UpstreamFetchOutcome> {
    const normalizedQuery = normalizeLocationQuery(query);

    if (!normalizedQuery) {
      return { coordinates: null, cacheable: false };
    }

    const freshCache = readFreshCache(normalizedQuery);
    if (freshCache !== null) {
      return { coordinates: freshCache.coordinates, cacheable: true };
    }

    const existingInFlight = inFlightRequests.get(normalizedQuery);
    if (existingInFlight) {
      return existingInFlight;
    }

    if (inFlightRequests.size >= maxInFlightRequests || queuedCount >= maxQueueDepth) {
      return { coordinates: null, cacheable: false };
    }

    const requestPromise = (async () => {
      const outcome = await enqueueUpstreamFetch(query.trim());
      if (outcome.cacheable) {
        writeCache(normalizedQuery, outcome.coordinates);
      }
      return outcome;
    })().finally(() => {
      inFlightRequests.delete(normalizedQuery);
    });

    inFlightRequests.set(normalizedQuery, requestPromise);
    return requestPromise;
  }

  async function geocode(query: string): Promise<GeoPoint | null> {
    const outcome = await geocodeWithOutcome(query);
    return outcome.coordinates;
  }

  async function resolvePublicCoordinates(
    churches: PublicChurchRecord[],
    batchOptions?: {
      cursor?: string | null;
      maxUncachedLookups?: number;
      batchDeadlineMs?: number;
    },
  ): Promise<PublicDirectoryMapCoordinatesPage> {
    const maxUncachedLookups = Math.max(
      batchOptions?.maxUncachedLookups ??
        defaultMapGeocodeLimits.maxUncachedLookupsPerBatch,
      0,
    );
    const batchDeadlineMs = Math.max(
      batchOptions?.batchDeadlineMs ?? defaultMapGeocodeLimits.batchDeadlineMs,
      0,
    );
    const deadlineAt = now() + batchDeadlineMs;

    const results: PublicChurchMapCoordinate[] = [];
    const uncachedCandidates: Array<{ churchId: string; query: string }> = [];

    const orderedChurches = [...churches].sort((left, right) =>
      left.id.localeCompare(right.id),
    );

    for (const church of orderedChurches) {
      if (
        typeof church.address.latitude === "number" &&
        typeof church.address.longitude === "number"
      ) {
        results.push({
          id: church.id,
          latitude: church.address.latitude,
          longitude: church.address.longitude,
        });
        continue;
      }

      const knownCoordinates = knownChurchCoordinatesBySlug[church.slug];
      if (knownCoordinates) {
        results.push({
          id: church.id,
          latitude: knownCoordinates.latitude,
          longitude: knownCoordinates.longitude,
        });
        continue;
      }

      const addressQuery = `${formatAddress(church.address)}, United States`;
      const freshCache = readFreshCache(normalizeLocationQuery(addressQuery));

      if (freshCache !== null) {
        if (freshCache.coordinates) {
          results.push({
            id: church.id,
            latitude: freshCache.coordinates.latitude,
            longitude: freshCache.coordinates.longitude,
          });
        }
        continue;
      }

      uncachedCandidates.push({
        churchId: church.id,
        query: addressQuery,
      });
    }

    const normalizedCursor = batchOptions?.cursor?.trim() || null;
    const startIndex = normalizedCursor
      ? Math.max(
          uncachedCandidates.findIndex(
            (candidate) => candidate.churchId === normalizedCursor,
          ),
          0,
        )
      : 0;

    let lookupsCompleted = 0;
    let nextCandidateIndex = startIndex;

    for (
      let index = startIndex;
      index < uncachedCandidates.length;
      index += 1
    ) {
      if (lookupsCompleted >= maxUncachedLookups || now() >= deadlineAt) {
        break;
      }

      const candidate = uncachedCandidates[index];
      lookupsCompleted += 1;
      const outcome = await geocodeWithOutcome(candidate.query);

      if (!outcome.cacheable) {
        // Shed/timed-out request remains unfinished so continuation can retry cleanly.
        break;
      }

      nextCandidateIndex = index + 1;
      if (outcome.coordinates) {
        results.push({
          id: candidate.churchId,
          latitude: outcome.coordinates.latitude,
          longitude: outcome.coordinates.longitude,
        });
      }
    }

    const remainingUncached = uncachedCandidates.slice(nextCandidateIndex);

    return {
      coordinates: results,
      complete: remainingUncached.length === 0,
      pendingCount: remainingUncached.length,
      nextCursor: remainingUncached[0]?.churchId ?? null,
    };
  }

  return {
    geocode,
    resolvePublicCoordinates,
    getCacheSize: () => geocodeCache.size,
    getQueueDepth: () => queuedCount,
    getInFlightSize: () => inFlightRequests.size,
  };
}

const defaultChurchMapGeocoder = createChurchMapGeocoder();

export async function geocodeLocationSearchQuery(locationQuery: string) {
  return defaultChurchMapGeocoder.geocode(locationQuery);
}

export async function resolvePublicDirectoryMapCoordinates(
  churches: PublicChurchRecord[],
  options?: {
    cursor?: string | null;
    maxUncachedLookups?: number;
    batchDeadlineMs?: number;
  },
) {
  return defaultChurchMapGeocoder.resolvePublicCoordinates(churches, options);
}

export async function resolveChurchMapCoordinates<T extends PublicChurchRecord>(
  church: T,
): Promise<T> {
  if (
    typeof church.address.latitude === "number" &&
    typeof church.address.longitude === "number"
  ) {
    return church;
  }

  const knownCoordinates = knownChurchCoordinatesBySlug[church.slug];
  const geocodedCoordinates =
    knownCoordinates ??
    (await defaultChurchMapGeocoder.geocode(
      `${formatAddress(church.address)}, United States`,
    ));

  if (!geocodedCoordinates) {
    return church;
  }

  return {
    ...church,
    address: {
      ...church.address,
      latitude: geocodedCoordinates.latitude,
      longitude: geocodedCoordinates.longitude,
    },
  };
}

export async function resolveChurchesForDirectoryMap<T extends PublicChurchRecord>(
  churches: T[],
): Promise<T[]> {
  const resolvedPage = await resolvePublicDirectoryMapCoordinates(churches);
  const byId = new Map(resolvedPage.coordinates.map((entry) => [entry.id, entry]));

  return churches.map((church) => {
    const resolved = byId.get(church.id);
    if (
      !resolved ||
      (typeof church.address.latitude === "number" &&
        typeof church.address.longitude === "number")
    ) {
      return church;
    }

    return {
      ...church,
      address: {
        ...church.address,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      },
    };
  });
}
