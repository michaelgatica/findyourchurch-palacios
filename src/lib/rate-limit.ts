export interface FixedWindowRateLimitConfig {
  maxRequests: number;
  windowMs: number;
  maxTrackedKeys?: number;
}

export interface FixedWindowRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Advisory client key derived from proxy headers. Because App Hosting hop counts
 * and strip behavior are not documented in this repository, callers must NOT
 * rely on this key alone as a spoof-proof boundary and must pair it with
 * global per-instance caps.
 */
export function getAdvisoryRateLimitClientKey(request: Request, scope: string) {
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const clientIp = forwardedFor || realIp || "local";

  return `${scope}:${clientIp.slice(0, 128)}`;
}

export const getRateLimitClientKey = getAdvisoryRateLimitClientKey;

export function createFixedWindowRateLimiter(config: FixedWindowRateLimitConfig) {
  const maxTrackedKeys = Math.max(config.maxTrackedKeys ?? 1000, 1);
  const buckets = new Map<string, RateLimitBucket>();

  function pruneIfNeeded(now: number) {
    if (buckets.size < maxTrackedKeys) {
      return;
    }

    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }

    while (buckets.size >= maxTrackedKeys) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      buckets.delete(oldestKey);
    }
  }

  return {
    consume(key: string, now = Date.now()): FixedWindowRateLimitResult {
      const existing = buckets.get(key);

      if (!existing || existing.resetAt <= now) {
        buckets.delete(key);
        pruneIfNeeded(now);
        const resetAt = now + config.windowMs;
        buckets.set(key, {
          count: 1,
          resetAt,
        });
        return {
          allowed: true,
          remaining: Math.max(config.maxRequests - 1, 0),
          resetAt,
          retryAfterSeconds: 0,
        };
      }

      // Refresh insertion order for LRU eviction.
      buckets.delete(key);
      buckets.set(key, existing);

      if (existing.count >= config.maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: existing.resetAt,
          retryAfterSeconds: Math.max(Math.ceil((existing.resetAt - now) / 1000), 1),
        };
      }

      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(config.maxRequests - existing.count, 0),
        resetAt: existing.resetAt,
        retryAfterSeconds: 0,
      };
    },
    size() {
      return buckets.size;
    },
  };
}

export function createDualScopeRateLimiter(input: {
  advisoryPerClient: FixedWindowRateLimitConfig;
  globalPerInstance: FixedWindowRateLimitConfig;
}) {
  const globalLimiter = createFixedWindowRateLimiter({
    ...input.globalPerInstance,
    maxTrackedKeys: 1,
  });
  const advisoryLimiter = createFixedWindowRateLimiter(input.advisoryPerClient);

  return {
    consume(request: Request, scope: string, now = Date.now()) {
      const globalResult = globalLimiter.consume(`__global__:${scope}`, now);
      if (!globalResult.allowed) {
        return {
          ...globalResult,
          limitedBy: "global" as const,
        };
      }

      const clientKey = getAdvisoryRateLimitClientKey(request, scope);
      const clientResult = advisoryLimiter.consume(clientKey, now);
      return {
        ...clientResult,
        limitedBy: clientResult.allowed ? null : ("advisory_client" as const),
      };
    },
  };
}
