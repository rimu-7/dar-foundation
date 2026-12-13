import { AsyncLocalStorage } from "node:async_hooks"
import { getRedis } from "./redis.js"
import { publishDomainInvalidation } from "./realtime.js"

export type CacheTag =
  | "employees"
  | "departments"
  | "shifts"
  | "attendance"
  | "reports"
  | "grades"
  | "audit"
  | "settings"
  | "notifications"
  | "rankings"
  | "tasks"
  | "leave"

export interface CachedResult<T> {
  data: T
  cacheStatus: "HIT" | "MISS" | "BYPASS"
  latencyMs: number
  cacheKey: string
}

interface CacheTelemetryStore {
  status: "HIT" | "MISS" | "BYPASS" | null
  latencyMs: number
}

const cacheTelemetryStorage = new AsyncLocalStorage<CacheTelemetryStore>()

export function runWithCacheTelemetry<T>(fn: () => Promise<T> | T): Promise<T> {
  return Promise.resolve(
    cacheTelemetryStorage.run({ status: null, latencyMs: 0 }, fn)
  )
}

export function getCacheTelemetrySnapshot(): CacheTelemetryStore | null {
  return cacheTelemetryStorage.getStore() ?? null
}

function recordCacheTelemetry(
  status: "HIT" | "MISS" | "BYPASS",
  latencyMs: number
) {
  const store = cacheTelemetryStorage.getStore()
  if (store) {
    store.status = status
    store.latencyMs = latencyMs
  }
}

const TAG_KEY_PREFIX = "dcf:v3:tag:"
// Version response data when API contracts or grading policy changes.
const DATA_KEY_PREFIX = "dcf:v4:data:"
declare global {
  var __honoInFlight: Map<string, Promise<unknown>> | undefined
}

function getInFlight(): Map<string, Promise<unknown>> {
  if (!globalThis.__honoInFlight) {
    globalThis.__honoInFlight = new Map()
  }
  return globalThis.__honoInFlight
}

async function getTagVersions(tags: CacheTag[]): Promise<string> {
  const uniqueTags = Array.from(new Set(tags)).sort()
  if (uniqueTags.length === 0) return "0"

  const redis = getRedis()
  const keys = uniqueTags.map((tag) => `${TAG_KEY_PREFIX}${tag}`)
  const values = await redis.mget(...keys)
  // INCR initializes a missing tag to 1; an untouched tag must therefore be 0.
  const version = values.map((v) => v ?? "0").join(".")
  return version
}

export async function invalidateCacheTags(...tags: CacheTag[]): Promise<void> {
  const uniqueTags = Array.from(new Set(tags))
  if (uniqueTags.length === 0) return

  try {
    const redis = getRedis()
    const pipeline = redis.pipeline()
    for (const tag of uniqueTags) {
      pipeline.incr(`${TAG_KEY_PREFIX}${tag}`)
    }
    const results = await pipeline.exec()
    if (!results || results.some(([error]) => error))
      throw new Error("Cache invalidation unavailable")
  } catch (error) {
    console.error("[cache] invalidateCacheTags failed:", error)
  } finally {
    if (uniqueTags.length > 0) {
      publishDomainInvalidation(uniqueTags)
    }
  }
}

export async function cachedQuery<T>(
  options: {
    key: string
    tags: CacheTag[]
    ttlSeconds?: number
  },
  loader: () => Promise<T>
): Promise<CachedResult<T>> {
  const started = performance.now()
  const ttlSeconds = options.ttlSeconds ?? 300
  // Coalesce concurrent cold misses on identical key (single-flight protection)
  // Reads arriving after a mutation must not join a loader from an older tag version.
  let checkedVersion: string | undefined
  try {
    checkedVersion = await getTagVersions(options.tags)
  } catch {
    /* Redis errors bypass caching. */
  }
  const inFlightKey =
    checkedVersion === undefined
      ? options.key
      : `${options.key}:v=${checkedVersion}`
  const inFlight = getInFlight()
  const pending = inFlight.get(inFlightKey) as
    Promise<CachedResult<T>> | undefined
  if (pending) {
    const coalesced = await pending
    recordCacheTelemetry(
      coalesced.cacheStatus,
      Math.max(1, Math.round(performance.now() - started))
    )
    return coalesced
  }

  const work = (async (): Promise<CachedResult<T>> => {
    try {
      let fullKey: string | undefined
      try {
        const versionStamp =
          checkedVersion ?? (await getTagVersions(options.tags))
        fullKey = `${DATA_KEY_PREFIX}${options.key}:v=${versionStamp}`
        const raw = await getRedis().get(fullKey)
        if (raw) {
          const parsed = JSON.parse(raw) as T
          const latencyMs = Math.max(1, Math.round(performance.now() - started))
          recordCacheTelemetry("HIT", latencyMs)
          return {
            data: parsed,
            cacheStatus: "HIT",
            latencyMs,
            cacheKey: fullKey,
          }
        }
      } catch {
        fullKey = undefined
      }
      // Application failures propagate once; Redis failures alone bypass cache.
      const fresh = await loader()
      if (fullKey)
        void getRedis()
          .set(fullKey, JSON.stringify(fresh), "EX", ttlSeconds)
          .catch(() => {})
      const latencyMs = Math.max(1, Math.round(performance.now() - started))
      const cacheStatus = fullKey ? "MISS" : "BYPASS"
      recordCacheTelemetry(cacheStatus, latencyMs)
      return {
        data: fresh,
        cacheStatus,
        latencyMs,
        cacheKey: fullKey ?? `${DATA_KEY_PREFIX}${options.key}:bypass`,
      }
    } finally {
      inFlight.delete(inFlightKey)
    }
  })()
  inFlight.set(inFlightKey, work)
  return work
}
