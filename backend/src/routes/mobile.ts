import { auth } from "../lib/auth.js"
import { rateLimit } from "../middleware/rate-limit.js"
import { and, desc, eq } from "drizzle-orm"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { bodyLimit } from "hono/body-limit"
import {
  db,
  attendanceRecords,
  departments,
  employeeProfiles,
  locationSessions,
  shifts,
} from "../db/index.js"
import {
  type AppBindings,
  hasAdminAccess,
  requireAuth,
  requireStaff,
} from "../middleware/auth.js"
import {
  locationPolicy,
  locationStartSchema,
  locationBatchSchema,
  locationStopSchema,
  locationUuid,
} from "../lib/location-policy.js"
import {
  ingestLocationBatch,
  lockLocationEmployee,
  startLocationSession,
  stopLocationSession,
  stopEmployeeLocations,
  trackingSessionData,
} from "../lib/locations.js"
import { getEatDateString } from "../lib/timezone.js"

export const mobileRoutes = new Hono<AppBindings>()
mobileRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store")
  await next()
})
mobileRoutes.use("*", bodyLimit({ maxSize: 128 * 1024 }))

mobileRoutes.get(
  "/bootstrap",
  requireAuth({ allowPasswordChange: true }),
  async (c) => {
    const session = c.get("sessionContext")!,
      now = new Date(),
      today = getEatDateString(now)
    const [organization, attendance, tracking] = await Promise.all([
      db
        .select({ departmentName: departments.name, shiftName: shifts.name })
        .from(employeeProfiles)
        .innerJoin(
          departments,
          eq(employeeProfiles.departmentId, departments.id)
        )
        .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
        .where(eq(employeeProfiles.id, session.user.id))
        .limit(1),
      db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.employeeId, session.user.id),
            eq(attendanceRecords.attendanceDate, today)
          )
        )
        .limit(1),
      db
        .select({
          session: locationSessions,
          checkoutAt: attendanceRecords.checkOutAt,
        })
        .from(locationSessions)
        .innerJoin(
          attendanceRecords,
          eq(locationSessions.attendanceId, attendanceRecords.id)
        )
        .where(eq(locationSessions.employeeId, session.user.id))
        .orderBy(desc(locationSessions.startedAt), desc(locationSessions.id))
        .limit(1),
    ])
    const current = attendance[0],
      row = tracking[0]
    const officeTimeActive = Boolean(current?.checkInAt && !current.checkOutAt)
    const trackingEligible =
      ["supervisor", "employee"].includes(session.user.role) &&
      !session.user.mustChangePassword
    return c.json({
      serverTime: now.toISOString(),
      timezone: "Africa/Dar_es_Salaam",
      today,
      user: session.user,
      profile: { ...session.profile, ...organization[0] },
      attendance: current
        ? {
            id: current.id,
            date: current.attendanceDate,
            status: current.status,
            checkInAt: current.checkInAt?.toISOString() ?? null,
            checkOutAt: current.checkOutAt?.toISOString() ?? null,
            workedMinutes: current.workedMinutes,
            officeTimeActive,
          }
        : null,
      permissions: {
        canShareLocation: trackingEligible,
        canViewEmployeeLocations: hasAdminAccess(session),
      },
      trackingSession: row
        ? trackingSessionData(row.session, row.checkoutAt, now)
        : null,
      locationPolicy: locationPolicy(),
    })
  }
)
mobileRoutes.get(
  "/tracking",
  requireAuth({ allowPasswordChange: true }),
  async (c) => {
    const [row] = await db
      .select({
        session: locationSessions,
        checkoutAt: attendanceRecords.checkOutAt,
      })
      .from(locationSessions)
      .innerJoin(
        attendanceRecords,
        eq(locationSessions.attendanceId, attendanceRecords.id)
      )
      .where(eq(locationSessions.employeeId, c.get("sessionContext")!.user.id))
      .orderBy(desc(locationSessions.startedAt), desc(locationSessions.id))
      .limit(1)
    return c.json({
      serverTime: new Date().toISOString(),
      session: row ? trackingSessionData(row.session, row.checkoutAt) : null,
      locationPolicy: locationPolicy(),
    })
  }
)
mobileRoutes.post("/tracking/sessions", requireStaff(), async (c) => {
  const parsed = locationStartSchema.safeParse(
    await c.req.json().catch(() => null)
  )
  if (!parsed.success)
    return c.json(
      {
        error: "Invalid start request or consent version.",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      422
    )
  const result = await startLocationSession(
    c.get("sessionContext")!.user.id,
    parsed.data
  )
  return c.json(
    {
      session: result.session,
      serverTime: new Date().toISOString(),
      locationPolicy: locationPolicy(),
    },
    result.created ? 201 : 200
  )
})
mobileRoutes.post(
  "/tracking/sessions/:id/points",
  requireStaff(),
  rateLimit({
    keyPrefix: "location-upload",
    windowSeconds: 60,
    maxRequests: 12,
    failClosed: true,
  }),
  async (c) => {
    const id = locationUuid.safeParse(c.req.param("id"))
    const parsed = locationBatchSchema.safeParse(
      await c.req.json().catch(() => null)
    )
    if (!id.success || !parsed.success)
      return c.json(
        {
          error:
            "Invalid location batch. Send 1–100 unique point IDs with valid coordinates, UTC timestamps and accuracy.",
          code: "VALIDATION_ERROR",
        },
        422
      )
    return c.json(
      await ingestLocationBatch(
        c.get("sessionContext")!.user.id,
        id.data,
        parsed.data.deviceId,
        parsed.data.points
      )
    )
  }
)
mobileRoutes.post(
  "/tracking/sessions/:id/stop",
  requireAuth({ allowPasswordChange: true }),
  async (c) => {
    const id = locationUuid.safeParse(c.req.param("id"))
    const parsed = locationStopSchema.safeParse(
      await c.req.json().catch(() => null)
    )
    if (!id.success || !parsed.success)
      return c.json(
        { error: "Invalid stop request.", code: "VALIDATION_ERROR" },
        422
      )
    const actor = c.get("sessionContext")!,
      now = new Date()
    const session = await db.transaction(async (tx) => {
      await lockLocationEmployee(tx, actor.user.id)
      const [session] = await tx
        .select()
        .from(locationSessions)
        .where(
          and(
            eq(locationSessions.id, id.data),
            eq(locationSessions.employeeId, actor.user.id)
          )
        )
        .limit(1)
        .for("update")
      if (!session)
        throw new HTTPException(404, {
          message: "Tracking session not found.",
        })
      // The optional device timestamp is informational, never authority to rewrite history.
      const stopAt = now
      return stopLocationSession(
        tx,
        session,
        stopAt,
        parsed.data.reason,
        actor.user.id,
        actor.user.role
      )
    })
    const [attendance] = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, session.attendanceId))
      .limit(1)
    return c.json({
      session: trackingSessionData(session, attendance?.checkOutAt ?? null),
      serverTime: new Date().toISOString(),
    })
  }
)

mobileRoutes.post(
  "/logout",
  requireAuth({ allowPasswordChange: true }),
  async (c) => {
    const actor = c.get("sessionContext")!
    await db.transaction(async (tx) => {
      await lockLocationEmployee(tx, actor.user.id)
      await stopEmployeeLocations(
        tx,
        actor.user.id,
        new Date(),
        "logout",
        actor.user.id,
        actor.user.role
      )
    })
    return auth.api.signOut({ headers: c.req.raw.headers, asResponse: true })
  }
)
