import { Redis } from "ioredis"
import { env } from "./env.js"

declare global {
  var __honoRedis: Redis | undefined
}

export function getRedis(): Redis {
  if (!globalThis.__honoRedis) {
    globalThis.__honoRedis = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      commandTimeout: 5000,

      enableReadyCheck: true,
      lazyConnect: true,
    })
    globalThis.__honoRedis.on("error", (err) => {
      console.error("[redis] connection error:", err.message)
    })
  }
  return globalThis.__honoRedis
}

const AUTH_PREFIX = "ba:"

/**
 * Better Auth SecondaryStorage backed by Alpine Redis (`ioredis`).
 */
export const authSecondaryStorage = {
  get: async (key: string) => {
    try {
      const value = await getRedis().get(`${AUTH_PREFIX}${key}`)
      return value
    } catch (error) {
      console.error("[redis] secondaryStorage.get failed:", error)
      throw error
    }
  },
  getAndDelete: async (key: string) => {
    try {
      return await getRedis().getdel(`${AUTH_PREFIX}${key}`)
    } catch (error) {
      console.error("[redis] secondaryStorage.getAndDelete failed:", error)
      throw error
    }
  },
  increment: async (key: string, ttl: number) => {
    const client = getRedis()
    const prefixed = `${AUTH_PREFIX}${key}`
    try {
      if (ttl > 0) {
        const results = await client
          .multi()
          .incr(prefixed)
          .expire(prefixed, ttl, "NX")
          .exec()
        if (!results || results.some(([error]) => error))
          throw new Error("Authentication rate-limit storage failed")
        return Number(results[0]![1])
      }
      return await client.incr(prefixed)
    } catch (error) {
      console.error("[redis] secondaryStorage.increment failed:", error)
      throw error
    }
  },
  set: async (key: string, value: string, ttl?: number) => {
    try {
      if (ttl && ttl > 0) {
        await getRedis().set(`${AUTH_PREFIX}${key}`, value, "EX", ttl)
      } else {
        await getRedis().set(`${AUTH_PREFIX}${key}`, value)
      }
    } catch (error) {
      console.error("[redis] secondaryStorage.set failed:", error)
      throw error
    }
  },
  delete: async (key: string) => {
    try {
      await getRedis().del(`${AUTH_PREFIX}${key}`)
    } catch (error) {
      console.error("[redis] secondaryStorage.delete failed:", error)
      throw error
    }
  },
}
