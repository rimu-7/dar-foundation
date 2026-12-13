import type { MiddlewareHandler, Handler } from "hono"
import { sql } from "drizzle-orm"
import { db } from "../db/index.js"
import { env } from "../lib/env.js"
import { createId } from "../lib/id.js"
import { type AppBindings, isMatchingBearerSecret } from "./auth.js"

const buckets = [0.01, 0.05, 0.1, 0.5, 1, 5]
const MAX_METRIC_SERIES = 500
const OVERFLOW_LABELS = `method="OTHER",route="overflow",status="0"`
const METRICS_DB_CACHE_MS = 5_000

const counters = new Map<
  string,
  { count: number; seconds: number; buckets: number[] }
>()

let cachedDbMetrics: { expiresAt: number; lines: string[] } | null = null

export function hasOperationsSecret(header: string | undefined): boolean {
  return isMatchingBearerSecret(header, env.CRON_SECRET)
}
export const observability: MiddlewareHandler<AppBindings> = async (
  c,
  next
) => {
  const requestId = createId()
  c.header("X-Request-ID", requestId)
  const start = performance.now()
  await next()
  const seconds = (performance.now() - start) / 1000
  const route = c.req.routePath || "unmatched"
  const rawLabels = `method=${JSON.stringify(c.req.method)},route=${JSON.stringify(route)},status="${c.res.status}"`
  const labels =
    counters.has(rawLabels) || counters.size < MAX_METRIC_SERIES
      ? rawLabels
      : OVERFLOW_LABELS
  const metric = counters.get(labels) ?? {
    count: 0,
    seconds: 0,
    buckets: buckets.map(() => 0),
  }
  metric.count++
  metric.seconds += seconds
  buckets.forEach((bound, index) => {
    if (seconds <= bound) metric.buckets[index]!++
  })
  counters.set(labels, metric)
  console.log(
    JSON.stringify({
      event: "http.request",
      requestId,
      method: c.req.method,
      route,
      status: c.res.status,
      durationMs: Math.round(seconds * 1000),
    })
  )
}

async function getDbMetricLines(): Promise<string[]> {
  const now = Date.now()
  if (cachedDbMetrics && cachedDbMetrics.expiresAt > now) {
    return cachedDbMetrics.lines
  }
  const [connections, jobs] = await Promise.all([
    db.execute(
      sql`SELECT state, COUNT(*)::int AS count FROM pg_stat_activity WHERE datname = current_database() GROUP BY state`
    ),
    db.execute(
      sql`SELECT status, COUNT(*)::int AS count FROM background_jobs GROUP BY status`
    ),
  ])
  const lines: string[] = []
  for (const row of connections)
    lines.push(
      `database_connections{state=${JSON.stringify(row.state ?? "unknown")}} ${row.count}`
    )
  for (const row of jobs)
    lines.push(
      `background_jobs{status=${JSON.stringify(row.status)}} ${row.count}`
    )
  cachedDbMetrics = { expiresAt: now + METRICS_DB_CACHE_MS, lines }
  return lines
}

export const metricsResponse: Handler<AppBindings> = async (c) => {
  if (!hasOperationsSecret(c.req.header("authorization")))
    return c.json({ error: "Unauthorized" }, 401)
  const lines = [
    "# TYPE http_requests_total counter",
    "# TYPE http_request_duration_seconds histogram",
  ]
  for (const [labels, metric] of counters) {
    lines.push(
      `http_requests_total{${labels}} ${metric.count}`,
      `http_request_duration_seconds_sum{${labels}} ${metric.seconds}`,
      `http_request_duration_seconds_count{${labels}} ${metric.count}`
    )
    buckets.forEach((bound, index) =>
      lines.push(
        `http_request_duration_seconds_bucket{${labels},le="${bound}"} ${metric.buckets[index]}`
      )
    )
    lines.push(
      `http_request_duration_seconds_bucket{${labels},le="+Inf"} ${metric.count}`
    )
  }
  lines.push(...(await getDbMetricLines()))
  lines.push(
    `process_resident_memory_bytes ${process.memoryUsage().rss}`,
    `process_uptime_seconds ${process.uptime()}`,
    `database_pool_limit ${env.DB_POOL_MAX}`
  )
  return c.text(lines.join("\n") + "\n", 200, {
    "Content-Type": "text/plain; version=0.0.4",
    "Cache-Control": "no-store",
  })
}
