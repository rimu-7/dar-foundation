import { browserAuthResponse } from "./lib/auth-response.js"
import { validateQuery } from "./lib/validation.js"
import { idempotency } from "./middleware/idempotency.js"
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { compress } from "hono/compress"
import { cors } from "hono/cors"
import { bodyLimit } from "hono/body-limit"
import { secureHeaders } from "hono/secure-headers"
import { attendanceRecords, db, leaveRequests } from "./db/index.js"
import { auth } from "./lib/auth.js"
import {
  getCacheTelemetrySnapshot,
  runWithCacheTelemetry,
} from "./lib/cache.js"
import { env, isOriginAllowed } from "./lib/env.js"
import { getRedis } from "./lib/redis.js"
import { getEatDateString } from "./lib/timezone.js"
import {
  type AppBindings,
  attachSession,
  requireAuth,
} from "./middleware/auth.js"
import { rateLimit } from "./middleware/rate-limit.js"
import { observability, metricsResponse } from "./middleware/observability.js"
import { analyticsRoutes } from "./routes/analytics.js"
import { attendanceRoutes } from "./routes/attendance.js"
import { auditRoutes } from "./routes/audit.js"
import { authAccountRoutes } from "./routes/auth-account.js"
import { cronRoutes } from "./routes/cron.js"
import { dashboardRoutes } from "./routes/dashboard.js"
import { departmentRoutes } from "./routes/departments.js"
import { employeeRoutes } from "./routes/employees.js"
import { gradingRoutes } from "./routes/grading.js"
import { leaveRoutes } from "./routes/leave.js"
import { notificationRoutes } from "./routes/notifications.js"
import { rankingRoutes } from "./routes/rankings.js"
import { reportRoutes } from "./routes/reports.js"
import { shiftRoutes } from "./routes/shifts.js"
import { taskRoutes } from "./routes/tasks.js"
import { uploadRoutes } from "./routes/uploads.js"
import { jobRoutes } from "./routes/jobs.js"
import { mobileRoutes } from "./routes/mobile.js"
import { adminLocationRoutes } from "./routes/locations.js"

export const app = new Hono<AppBindings>()

app.use(
  "*",
  secureHeaders({
    crossOriginResourcePolicy: "same-site",
    xFrameOptions: "DENY",
    xContentTypeOptions: "nosniff",
    referrerPolicy: "no-referrer",
    xPermittedCrossDomainPolicies: "none",
    strictTransportSecurity: env.BETTER_AUTH_URL.startsWith("https://"),
  })
)
app.use("*", observability)
app.use("*", (c, next) =>
  bodyLimit({
    maxSize: c.req.path.startsWith("/api/v1/uploads/")
      ? 16 * 1024 * 1024
      : 256 * 1024,
  })(c, next)
)
app.use("*", (c, next) => {
  if (c.req.path === "/api/v1/notifications/stream") return next()
  return compress()(c, next)
})
app.use("*", async (c, next) => {
  await runWithCacheTelemetry(async () => {
    await next()
    const telemetry = getCacheTelemetrySnapshot()
    if (telemetry?.status) {
      c.header("X-Cache-Status", telemetry.status)
      c.header("X-Latency-Ms", String(telemetry.latencyMs))
    }
  })
})
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return ""
      if (isOriginAllowed(origin)) return origin
      console.warn(`[cors] Blocked origin: ${origin}`)
      return ""
    },
    allowMethods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Accept",
      "Authorization",
      "Idempotency-Key",
      "X-Requested-With",
    ],
    exposeHeaders: [
      "Content-Length",
      "X-Cache-Status",
      "X-Latency-Ms",
      "X-RateLimit-Limit",
      "X-RateLimit-Remaining",
      "Retry-After",
      "X-Request-ID",
    ],
    maxAge: 600,
    credentials: true,
  })
)

// Cheap, distributed IP protection runs before session/database hydration.
app.use(
  "/health",
  rateLimit({
    keyPrefix: "health",
    identity: "ip",
    windowSeconds: 60,
    maxRequests: 60,
  })
)
app.use(
  "/api/*",
  rateLimit({
    keyPrefix: "ingress",
    identity: "ip",
    windowSeconds: 60,
    maxRequests: env.INGRESS_RATE_LIMIT,
    failClosed: true,
  })
)
app.use(
  "/api/auth/sign-in/email",
  rateLimit({
    keyPrefix: "login-ingress",
    identity: "ip",
    windowSeconds: 60,
    maxRequests: 10,
    failClosed: true,
  })
)
app.use("/api/*", async (c, next) => {
  if (c.req.method === "OPTIONS") return next()
  const origin = c.req.header("origin")
  if (origin && !isOriginAllowed(origin)) {
    return c.json({ error: "Untrusted request origin." }, 403)
  }
  if (c.req.header("sec-fetch-site") === "cross-site") {
    return c.json({ error: "Cross-site requests are not allowed." }, 403)
  }
  await next()
  c.header("Cache-Control", "private, no-store")
  c.header("Pragma", "no-cache")
})
app.get("/metrics", metricsResponse)

// Keep business account mutations behind the Hono domain commands.
app.use("/api/auth/*", async (c, next) => {
  const allowed = new Set([
    "/api/auth/sign-in/email",
    "/api/auth/sign-out",
    "/api/auth/get-session",
  ])
  if (!allowed.has(c.req.path))
    return c.json({ error: "Use the application account endpoints." }, 404)
  return next()
})

/**
 * Infrastructure health endpoint verifying Alpine Postgres + Alpine Redis connectivity.
 */
app.get("/health", async (c) => {
  const [dbHealthy, redisHealthy] = await Promise.all([
    db
      .execute(
        sql`SELECT 1 FROM (
          SELECT 1 AS ok
          UNION ALL SELECT 1 FROM background_jobs WHERE false
          UNION ALL SELECT 1 FROM location_points WHERE false
          UNION ALL SELECT 1 FROM transaction_outbox WHERE false
          UNION ALL SELECT 1 FROM uploaded_assets WHERE false
        ) health_check LIMIT 1`
      )
      .then(() => true)
      .catch((error) => {
        console.error("[health] Postgres check failed:", error)
        return false
      }),
    getRedis()
      .ping()
      .then((pong) => pong === "PONG")
      .catch((error) => {
        console.error("[health] Redis check failed:", error)
        return false
      }),
  ])

  const healthy = dbHealthy && redisHealthy
  c.header("Cache-Control", "no-store")
  return c.json({ status: healthy ? "ok" : "degraded" }, healthy ? 200 : 503)
})

/**
 * Better Auth mounted directly on Hono for email/password sign-in, session management, and RBAC.
 * Native API clients (Bruno, curl, Postman) often omit Origin/Referer even when sending cookies;
 * allow them cleanly in non-production or when sending an explicit non-simple header,
 * while keeping strict Origin/Fetch-Metadata CSRF checks for browsers.
 */
app.get("/api/auth/get-session", attachSession, async (c) => {
  c.header("Cache-Control", "private, no-store")
  const current = c.get("sessionContext")
  if (!current) return c.json(null)
  return browserAuthResponse(
    c.req.raw,
    new Response(
      JSON.stringify({
        session: current.authSession,
        user: current.user,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "private, no-store",
        },
      }
    )
  )
})

app.on(["POST", "GET"], "/api/auth/*", async (c) => {
  const req = c.req.raw
  const hasOrigin = Boolean(
    req.headers.get("origin") || req.headers.get("referer")
  )
  const isBrowserFetch = Boolean(
    req.headers.get("sec-fetch-site") || req.headers.get("sec-fetch-mode")
  )
  const allowSyntheticOrigin =
    env.DEPLOYMENT_MODE !== "production" ||
    Boolean(req.headers.get("x-client-type")) ||
    Boolean(req.headers.get("authorization"))

  if (!hasOrigin && !isBrowserFetch && allowSyntheticOrigin) {
    const headers = new Headers(req.headers)
    headers.set("origin", env.BETTER_AUTH_URL)
    const body =
      req.method === "GET" || req.method === "HEAD"
        ? undefined
        : await req.arrayBuffer()
    return auth.handler(
      new Request(req.url, {
        method: req.method,
        headers,
        body,
      })
    )
  }
  return browserAuthResponse(req, await auth.handler(req))
})

/**
 * Hydrate verified session context + apply distributed Redis rate limits across `/api/v1/*`.
 */
app.use("/api/v1/*", async (c, next) => {
  if (c.req.method === "GET") validateQuery(c.req.query())
  return next()
})
app.use("/api/v1/*", attachSession)
app.use(
  "/api/v1/*",
  rateLimit({
    keyPrefix: "api-read",
    windowSeconds: 60,
    maxRequests: 240,
    methods: ["GET"],
  })
)
app.use(
  "/api/v1/*",
  rateLimit({
    keyPrefix: "api-write",
    windowSeconds: 60,
    maxRequests: 60,
    methods: ["POST", "PUT", "PATCH", "DELETE"],
  })
)

app.get("/api/v1", requireAuth(), (c) => {
  return c.json({
    ok: true,
    version: "1.0.0",
    timezone: "Africa/Dar_es_Salaam",
  })
})

app.use("/api/v1/*", idempotency)

app.get("/api/v1/me", requireAuth({ allowPasswordChange: true }), async (c) => {
  c.header("Cache-Control", "private, no-store")
  const session = c.get("sessionContext")!
  const eatDate = getEatDateString()
  const isActiveStaff =
    (session.user.role === "employee" || session.user.role === "supervisor") &&
    Boolean(session.profile?.isActive) &&
    !session.user.mustChangePassword &&
    !session.user.banned

  let hasCheckedInToday = false
  let hasCheckedOutToday = false
  let todayCheckInAt: string | null = null
  let isOnApprovedLeaveToday = false

  if (isActiveStaff) {
    const [todayAtt, todayLeave] = await Promise.all([
      db
        .select({
          id: attendanceRecords.id,
          checkInAt: attendanceRecords.checkInAt,
          checkOutAt: attendanceRecords.checkOutAt,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.employeeId, session.user.id),
            eq(attendanceRecords.attendanceDate, eatDate),
            isNotNull(attendanceRecords.checkInAt)
          )
        )
        .limit(1),
      db
        .select({ id: leaveRequests.id })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.employeeId, session.user.id),
            eq(leaveRequests.status, "approved"),
            lte(leaveRequests.startDate, eatDate),
            gte(leaveRequests.endDate, eatDate)
          )
        )
        .limit(1),
    ])
    hasCheckedInToday = Boolean(todayAtt[0])
    hasCheckedOutToday = Boolean(todayAtt[0]?.checkOutAt)
    todayCheckInAt = todayAtt[0]?.checkInAt
      ? todayAtt[0].checkInAt.toISOString()
      : null
    isOnApprovedLeaveToday = Boolean(todayLeave[0])
  }

  const requiresCheckIn =
    isActiveStaff && !hasCheckedInToday && !isOnApprovedLeaveToday

  return c.json({
    ok: true,
    eatDate,
    user: session.user,
    profile: session.profile,
    rankingsPublished: session.rankingsPublished,
    requiresCheckIn,
    hasCheckedInToday,
    hasCheckedOutToday,
    todayCheckInAt,
    isOnApprovedLeaveToday,
  })
})

app.route("/api/v1/auth", authAccountRoutes)
app.route("/api/v1/dashboard", dashboardRoutes)
app.route("/api/v1/employees", employeeRoutes)
app.route("/api/v1/departments", departmentRoutes)
app.route("/api/v1/shifts", shiftRoutes)
app.route("/api/v1/attendance", attendanceRoutes)
app.route("/api/v1/reports", reportRoutes)
app.route("/api/v1/grading", gradingRoutes)
app.route("/api/v1/rankings", rankingRoutes)
app.route("/api/v1/tasks", taskRoutes)
app.route("/api/v1/leave", leaveRoutes)
app.route("/api/v1/analytics", analyticsRoutes)
app.route("/api/v1/notifications", notificationRoutes)
app.route("/api/v1/audit", auditRoutes)
app.route("/api/v1/cron", cronRoutes)
app.route("/api/v1/uploads", uploadRoutes)
app.route("/api/v1/jobs", jobRoutes)
app.route("/api/v1/mobile", mobileRoutes)
app.route("/api/v1/admin/locations", adminLocationRoutes)

app.notFound((c) => {
  return c.json({ error: "Not Found" }, 404)
})

app.onError((err, c) => {
  if (err instanceof HTTPException)
    return c.json({ error: err.message }, err.status)
  const code =
    (err as { cause?: { code?: string }; code?: string }).cause?.code ??
    (err as { code?: string }).code
  console.error(
    JSON.stringify({
      event: "http.error",
      requestId: c.res.headers.get("X-Request-ID"),
      name: err.name,
      code,
      stack: err.stack
        ?.split("\n")
        .filter((line) => line.trim().startsWith("at "))
        .slice(0, 8)
        .join("\n"),
    })
  )
  if (code === "23503")
    return c.json(
      { error: "A referenced record no longer exists. Refresh and try again." },
      409
    )
  if (code === "23505")
    return c.json(
      { error: "A record with these unique details already exists." },
      409
    )
  if (code === "23514") return c.json({ error: "Invalid record values." }, 400)
  return c.json(
    {
      error: "Internal server error",
      requestId: c.res.headers.get("X-Request-ID"),
    },
    500
  )
})
