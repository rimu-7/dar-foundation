import { writeFile } from "node:fs/promises"
import { sql } from "drizzle-orm"
import { db, pgClient } from "./db/index.js"
import { executeJob } from "./lib/job-handlers.js"
import {
  claimJob,
  enqueueJob,
  renewLease,
  finishJob,
  failJob,
} from "./lib/jobs.js"
import { getRedis } from "./lib/redis.js"
import { env } from "./lib/env.js"
import { maintainAssets } from "./lib/assets.js"
import { maintainLocations } from "./lib/location-maintenance.js"
import { flushTransactionOutbox } from "./lib/outbox.js"
import { runJobContext } from "./lib/job-context.js"

let stopping = false
let activeController: AbortController | undefined
const stop = () => {
  stopping = true
  activeController?.abort(new Error("Worker shutting down"))
}
process.on("SIGTERM", stop)
process.on("SIGINT", stop)
const heartbeat = () => writeFile("/tmp/worker-heartbeat", String(Date.now()))
let maintenance: Promise<void> | undefined
let sweep = -1
async function maintain() {
  await heartbeat()
  await flushTransactionOutbox().catch((error) =>
    console.error(
      JSON.stringify({ event: "worker.outbox_retry", error: String(error) })
    )
  )
  const currentSweep = Math.floor(Date.now() / 300000)
  if (sweep === currentSweep) return
  await maintainLocations()
  await maintainAssets()
  await enqueueJob({
    kind: "automation",
    dedupeKey: `automation:scheduled:${currentSweep}`,
    payload: {},
    once: true,
  })
  await db.execute(
    sql`DELETE FROM background_jobs WHERE id IN (SELECT id FROM background_jobs WHERE completed_at < now() - interval '7 days' ORDER BY completed_at LIMIT 100)`
  )
  await db.execute(
    sql`DELETE FROM request_idempotency WHERE key IN (SELECT key FROM request_idempotency WHERE expires_at < now() ORDER BY expires_at LIMIT 1000)`
  )
  sweep = currentSweep
}
function tick() {
  if (stopping || maintenance) return
  maintenance = maintain()
    .catch((error) =>
      console.error(
        JSON.stringify({
          event: "worker.maintenance_failed",
          error: String(error),
        })
      )
    )
    .finally(() => {
      maintenance = undefined
    })
}
async function main() {
  tick()
  // Maintenance is independent of job duration. Replicas coordinate through database locks.
  const maintenanceTimer = setInterval(tick, 1000)
  try {
    while (!stopping) {
      const job = await claimJob()
      if (!job) {
        await new Promise((resolve) => setTimeout(resolve, env.WORKER_POLL_MS))
        continue
      }
      const controller = new AbortController()
      activeController = controller
      const started = performance.now()
      let renewal: Promise<void> | undefined
      const timer = setInterval(() => {
        if (renewal) return
        renewal = renewLease(job)
          .catch((error) => {
            controller.abort(new Error("Worker lease renewal failed"))
            console.error(
              JSON.stringify({
                event: "job.lease_lost",
                jobId: job.id,
                error: String(error),
              })
            )
          })
          .finally(() => {
            renewal = undefined
          })
      }, 10000)
      try {
        const result = await runJobContext(job, controller.signal, () =>
          executeJob(job)
        )
        controller.signal.throwIfAborted()
        const completed = await finishJob(job, result)
        console.log(
          JSON.stringify({
            event: completed.length ? "job.succeeded" : "job.lease_lost",
            jobId: job.id,
            kind: job.kind,
            attempts: job.attempts,
            durationMs: Math.round(performance.now() - started),
          })
        )
      } catch (error) {
        await failJob(job, error)
        console.error(
          JSON.stringify({
            event: "job.failed",
            jobId: job.id,
            kind: job.kind,
            attempts: job.attempts,
            error: error instanceof Error ? error.message : String(error),
          })
        )
      } finally {
        clearInterval(timer)
        await renewal
        activeController = undefined
      }
    }
  } finally {
    clearInterval(maintenanceTimer)
    await maintenance
  }
}
main()
  .catch((error) => {
    console.error("[worker] Fatal error", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await Promise.allSettled([pgClient.end({ timeout: 5 }), getRedis().quit()])
  })
