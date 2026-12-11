import { NextResponse } from "next/server";

import { createDualScopeRateLimiter } from "@/lib/rate-limit";
import { getPublishedChurches } from "@/lib/repositories/church-repository";
import { resolvePublicDirectoryMapCoordinates } from "@/lib/services/church-map-service";

const mapCoordinatesRateLimiter = createDualScopeRateLimiter({
  advisoryPerClient: {
    maxRequests: 45,
    windowMs: 60 * 1000,
    maxTrackedKeys: 1000,
  },
  globalPerInstance: {
    maxRequests: 180,
    windowMs: 60 * 1000,
  },
});

export async function GET(request: Request) {
  const rateLimit = mapCoordinatesRateLimiter.consume(request, "map-coordinates");

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many map coordinate requests. Please wait a moment and try again.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  const requestUrl = new URL(request.url);
  const rawCursor = requestUrl.searchParams.get("cursor")?.trim() ?? null;
  if (rawCursor && rawCursor.length > 160) {
    return NextResponse.json(
      {
        error: "Invalid continuation cursor.",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const publishedChurches = await getPublishedChurches();
  const page = await resolvePublicDirectoryMapCoordinates(publishedChurches, {
    cursor: rawCursor,
  });

  return NextResponse.json(page, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
