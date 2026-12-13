import type { MiddlewareHandler } from "hono"
import { getRedis } from "../lib/redis.js"
import { type AppBindings, extractClientIp } from "./auth.js"

interface RateLimitOptions {
  keyPrefix: string
  windowSeconds: number
  maxRequests: number
  methods?: readonly string[]
  identity?: "ip" | "user"
  failClosed?: boolean
}

/**
 * Distributed Redis fixed-window rate limiter keyed by authenticated userId or IP.
 * Fails open if Redis is temporarily unavailable so core portal traffic stays up.
 */
export function rateLimit(
  options: RateLimitOptions
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    if (options.methods && !options.methods.includes(c.req.method)) {
      return next()
    }

    const session = c.get("sessionContext")
    const identity =
      (options.identity === "ip" ? undefined : session?.user.id) ??
      extractClientIp(c) ??
      "anonymous"
    const windowMs = options.windowSeconds * 1000
    const now = Date.now()
    const bucket = Math.floor(now / windowMs)
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(((bucket + 1) * windowMs - now) / 1000)
    )
    const key = `rl:${options.keyPrefix}:${identity}:${bucket}`

    try {
      const redis = getRedis()
      const results = await redis
        .multi()
        .incr(key)
        .expire(key, options.windowSeconds, "NX")
        .exec()

      if (!results || results.some(([error]) => error))
        throw new Error("Rate limit storage unavailable")
      const count = Number(results[0]?.[1])
      const remaining = Math.max(0, options.maxRequests - count)

      c.header("X-RateLimit-Limit", String(options.maxRequests))
      c.header("X-RateLimit-Remaining", String(remaining))

      if (count > options.maxRequests) {
        c.header("Retry-After", String(retryAfterSeconds))
        return c.json(
          {
            success: false,
            error: "Too many requests. Please slow down and try again shortly.",
          },
          429
        )
      }
    } catch {
      if (options.failClosed) {
        c.header("Retry-After", "5")
        return c.json(
          { error: "Service temporarily unavailable. Please retry shortly." },
          503
        )
      }
    }

    return next()
  }
}
