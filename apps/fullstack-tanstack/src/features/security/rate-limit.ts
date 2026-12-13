import { env } from "@/env"

export interface RateLimitConfig {
  key: string
  limit: number
  windowMs: number
  enabled?: boolean
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
  retryAfterSeconds: number
}

interface BucketEntry {
  count: number
  resetAt: number
}

const buckets = new Map<string, BucketEntry>()
let lastCleanupAt = Date.now()
const CLEANUP_INTERVAL_MS = 60_000

export const RATE_LIMIT_PRESETS = {
  login: { limit: 15, windowMs: 60_000 },
  register: { limit: 10, windowMs: 15 * 60_000 },
  recoverPassword: { limit: 5, windowMs: 15 * 60_000 },
  resetPassword: { limit: 10, windowMs: 15 * 60_000 },
  uploadMedia: { limit: 30, windowMs: 60_000 },
  testEmail: { limit: 5, windowMs: 60_000 },
} as const

function cleanupExpiredBuckets(now: number): void {
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return
  }
  lastCleanupAt = now
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key)
    }
  }
}

export function resetRateLimitStore(): void {
  buckets.clear()
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }
  const realIp = headers.get("x-real-ip")?.trim()
  if (realIp) return realIp
  return "unknown"
}

export function checkRateLimit(
  config: RateLimitConfig,
  now: number = Date.now(),
): RateLimitResult {
  const isEnabled =
    config.enabled ?? (env.RATE_LIMIT_ENABLED && env.NODE_ENV !== "test")

  if (!isEnabled) {
    return {
      allowed: true,
      remaining: config.limit,
      resetAt: now + config.windowMs,
      retryAfterSeconds: 0,
    }
  }

  cleanupExpiredBuckets(now)

  const existing = buckets.get(config.key)
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + config.windowMs
    buckets.set(config.key, { count: 1, resetAt })
    return {
      allowed: true,
      remaining: Math.max(0, config.limit - 1),
      resetAt,
      retryAfterSeconds: 0,
    }
  }

  if (existing.count >= config.limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000),
    )
    return {
      allowed: false,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSeconds,
    }
  }

  existing.count += 1
  return {
    allowed: true,
    remaining: Math.max(0, config.limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSeconds: 0,
  }
}

export function enforceRateLimit(config: RateLimitConfig): void {
  const result = checkRateLimit(config)
  if (!result.allowed) {
    throw new Error(
      `Too many requests. Please try again in ${result.retryAfterSeconds} seconds.`,
    )
  }
}
