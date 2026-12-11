import { NextResponse } from "next/server";

import { createDualScopeRateLimiter } from "@/lib/rate-limit";
import { geocodeLocationSearchQuery } from "@/lib/services/church-map-service";

const locationSearchRateLimiter = createDualScopeRateLimiter({
  advisoryPerClient: {
    maxRequests: 20,
    windowMs: 60 * 1000,
    maxTrackedKeys: 1000,
  },
  globalPerInstance: {
    maxRequests: 120,
    windowMs: 60 * 1000,
  },
});

export async function GET(request: Request) {
  const rateLimit = locationSearchRateLimiter.consume(request, "location-search");

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many location search requests. Please wait a moment and try again.",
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
  const locationQuery = requestUrl.searchParams.get("query")?.trim() ?? "";

  if (!locationQuery) {
    return NextResponse.json(
      {
        error: "A location query is required.",
      },
      { status: 400 },
    );
  }

  if (locationQuery.length > 160) {
    return NextResponse.json(
      {
        error: "Please keep the location search under 160 characters.",
      },
      { status: 400 },
    );
  }

  const coordinates = await geocodeLocationSearchQuery(locationQuery);

  return NextResponse.json({
    found: Boolean(coordinates),
    coordinates,
  });
}
