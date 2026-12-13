import { EventEmitter } from "node:events"
import { Redis } from "ioredis"
import { env } from "./env.js"
import { getRedis } from "./redis.js"

const REALTIME_CHANNEL = "dcf:realtime:events"

export interface DomainInvalidationEvent {
  tags: string[]
  at: number
}

const emitter = new EventEmitter()
emitter.setMaxListeners(0)

let subscriber: Redis | null = null
let subscribed = false

function ensureSubscriber() {
  if (subscribed) return
  subscribed = true
  try {
    subscriber = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      connectTimeout: 3000,
      enableReadyCheck: true,
      lazyConnect: true,
    })
    subscriber.on("error", () => {
      /* Local EventEmitter still delivers single-instance updates cleanly. */
    })
    subscriber.on("message", (channel, message) => {
      if (channel !== REALTIME_CHANNEL) return
      try {
        const parsed = JSON.parse(message) as DomainInvalidationEvent
        if (Array.isArray(parsed.tags) && parsed.tags.length > 0) {
          emitter.emit("invalidate", parsed)
        }
      } catch {
        /* Ignore malformed pub/sub messages. */
      }
    })
    void subscriber
      .connect()
      .then(() => subscriber?.subscribe(REALTIME_CHANNEL))
      .catch(() => {})
  } catch {
    /* Fallback to in-process EventEmitter only. */
  }
}

export function publishDomainInvalidation(tags: string[]) {
  if (tags.length === 0) return
  const payload: DomainInvalidationEvent = { tags, at: Date.now() }
  // Emit locally for instant sub-millisecond delivery on this instance
  emitter.emit("invalidate", payload)
  // Publish via Redis Pub/Sub so other API replicas also push to their SSE clients
  try {
    void getRedis()
      .publish(REALTIME_CHANNEL, JSON.stringify(payload))
      .catch(() => {})
  } catch {
    /* Ignore Redis publish errors in unit tests or offline dev. */
  }
}

export function subscribeDomainInvalidations(
  listener: (event: DomainInvalidationEvent) => void
): () => void {
  ensureSubscriber()
  emitter.on("invalidate", listener)
  return () => {
    emitter.off("invalidate", listener)
  }
}

/** Backwards-compatible convenience helper for notification-only listeners. */
export function publishNotificationUpdate() {
  publishDomainInvalidation(["notifications"])
}

export function subscribeNotificationUpdates(listener: () => void): () => void {
  return subscribeDomainInvalidations((event) => {
    if (event.tags.includes("notifications")) {
      listener()
    }
  })
}
