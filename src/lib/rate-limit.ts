import type { NextRequest } from "next/server";

/**
 * Fixed-window in-process rate limiter.
 * Correct for a single Fly machine. The key scheme (`route:identity`) is
 * storage-agnostic: swap the Map for Upstash Redis when scaling past
 * one machine without touching call sites.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const bucket: Bucket = { count: 1, resetAt: now + windowMs };
    buckets.set(key, bucket);
    maybeSweep(now);
    return { success: true, limit, remaining: limit - 1, resetAt: bucket.resetAt };
  }

  existing.count += 1;
  return {
    success: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

function maybeSweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}

/** Test/maintenance helper. */
export function resetRateLimits() {
  buckets.clear();
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("fly-client-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

/** Convenience presets (per IP). */
export const RATE_LIMITS = {
  auth: { limit: 10, windowMs: 60_000 },
  agentChat: { limit: 30, windowMs: 60_000 },
  automation: { limit: 20, windowMs: 60_000 },
  whatsappSend: { limit: 60, windowMs: 60_000 },
  write: { limit: 120, windowMs: 60_000 },
} as const;
