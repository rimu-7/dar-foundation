import { serve } from "@hono/node-server"
import { app } from "./app.js"
import { pgClient } from "./db/index.js"
import { env } from "./lib/env.js"
import { getRedis } from "./lib/redis.js"

const server = serve(
  {
    fetch: app.fetch,
    port: env.PORT,
    hostname: "0.0.0.0",
  },
  (info) => {
    console.log(
      `[hono-api] Dar Charity Foundation API running on http://${info.address}:${info.port} (${env.NODE_ENV})`
    )
  }
)

let shuttingDown = false

async function shutdown(signal: string) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[hono-api] Received ${signal}, shutting down cleanly...`)

  server.close(async () => {
    try {
      await Promise.allSettled([
        pgClient.end({ timeout: 5 }),
        getRedis().quit(),
      ])
    } finally {
      process.exit(0)
    }
  })

  setTimeout(() => {
    console.error("[hono-api] Forced shutdown after timeout")
    process.exit(1)
  }, 10_000).unref()
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))
