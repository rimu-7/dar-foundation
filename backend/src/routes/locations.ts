import {
  and,
  asc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import {
  db,
  attendanceRecords,
  departments,
  employeeLocations,
  employeeProfiles,
  locationPoints,
  locationSessions,
  user,
} from "../db/index.js"
import {
  type AppBindings,
  isOwnerSuperAdmin,
  requireAdminAccess,
  requireRole,
} from "../middleware/auth.js"
import { env } from "../lib/env.js"
import {
  LOCATION_STALE_AFTER_MS,
  locationQuality,
  locationUuid,
  sessionEnd,
} from "../lib/location-policy.js"
import {
  refreshLatestLocation,
  locationAudit,
  lockLocationEmployee,
  stopLocationSession,
} from "../lib/locations.js"
import { getEatDateString } from "../lib/timezone.js"

export const adminLocationRoutes = new Hono<AppBindings>()
adminLocationRoutes.use("*", requireRole(["super_admin", "supervisor"]))
adminLocationRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store")
  await next()
})
const pageLimit = (
  value: string | undefined,
  fallback: number,
  maximum: number
) => Math.min(maximum, Math.max(1, Math.floor(Number(value) || fallback)))
const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url")
function decode(value: string) {
  if (value.length > 1024) throw new Error()
  return JSON.parse(Buffer.from(value, "base64url").toString())
}

adminLocationRoutes.get("/live", async (c) => {
  const now = new Date(),
    cutoff = new Date(now.getTime() - env.LOCATION_RETENTION_DAYS * 86400000),
    q = c.req.query()
  const limit = pageLimit(q.limit, 100, 200)
  const conditions: SQL[] = [
    eq(employeeProfiles.isActive, true),
    eq(user.banned, false),
    inArray(user.role, ["employee", "supervisor"]),
  ]
  if (q.cursor) {
    try {
      const cursor = z
        .strictObject({ employeeId: z.string().min(1).max(36) })
        .parse(decode(q.cursor))
      conditions.push(gt(employeeProfiles.id, cursor.employeeId))
    } catch {
      return c.json({ error: "Invalid cursor" }, 400)
    }
  }
  if (q.employeeId)
    conditions.push(eq(employeeProfiles.id, q.employeeId.slice(0, 36)))
  if (q.departmentId)
    conditions.push(
      eq(employeeProfiles.departmentId, q.departmentId.slice(0, 36))
    )
  if (q.search)
    conditions.push(
      or(
        ilike(user.name, `%${q.search.slice(0, 100)}%`),
        ilike(employeeProfiles.employeeCode, `%${q.search.slice(0, 100)}%`)
      )!
    )
  if (q.bbox) {
    const box = z
      .tuple([
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
      ])
      .safeParse(q.bbox.split(",").map(Number))
    if (!box.success || box.data[1] > box.data[3])
      return c.json(
        { error: "bbox must be west,south,east,north in WGS84 degrees" },
        400
      )
    const [west, south, east, north] = box.data
    conditions.push(
      gte(locationPoints.latitude, south),
      lte(locationPoints.latitude, north),
      west <= east
        ? and(
            gte(locationPoints.longitude, west),
            lte(locationPoints.longitude, east)
          )!
        : or(
            gte(locationPoints.longitude, west),
            lte(locationPoints.longitude, east)
          )!
    )
  }
  const rows = await db
    .select({
      profile: {
        id: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        jobTitle: employeeProfiles.jobTitle,
        departmentId: employeeProfiles.departmentId,
        departmentName: departments.name,
        name: user.name,
        image: user.image,
        role: user.role,
      },
      session: locationSessions,
      checkoutAt: attendanceRecords.checkOutAt,
      point: locationPoints,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(user.id, employeeProfiles.id))
    .innerJoin(departments, eq(departments.id, employeeProfiles.departmentId))
    .leftJoin(
      locationSessions,
      and(
        eq(locationSessions.employeeId, employeeProfiles.id),
        isNull(locationSessions.stoppedAt)
      )
    )
    .leftJoin(
      attendanceRecords,
      eq(attendanceRecords.id, locationSessions.attendanceId)
    )
    .leftJoin(
      employeeLocations,
      eq(employeeLocations.employeeId, employeeProfiles.id)
    )
    .leftJoin(
      locationPoints,
      and(
        eq(locationPoints.sessionId, employeeLocations.sessionId),
        eq(locationPoints.pointId, employeeLocations.pointId),
        gte(locationPoints.recordedAt, cutoff)
      )
    )
    .where(and(...conditions))
    .orderBy(employeeProfiles.id)
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const features = page.map((row) => {
    const end = row.session ? sessionEnd(row.session, row.checkoutAt) : null
    const active = Boolean(row.session && end && end > now)
    const point = row.point
    const sourceAgeSeconds = point
      ? Math.max(
          0,
          Math.floor((now.getTime() - point.recordedAt.getTime()) / 1000)
        )
      : null
    const live =
      active &&
      point &&
      point.sessionId === row.session?.id &&
      now.getTime() - point.recordedAt.getTime() <= LOCATION_STALE_AFTER_MS &&
      now.getTime() - point.receivedAt.getTime() <= LOCATION_STALE_AFTER_MS
    const status = !active
      ? "off"
      : !point || point.sessionId !== row.session?.id
        ? "waiting_for_location"
        : live
          ? "live"
          : "stale"
    return {
      type: "Feature" as const,
      id: row.profile.id,
      geometry: point
        ? {
            type: "Point" as const,
            coordinates: [point.longitude, point.latitude],
          }
        : null,
      properties: {
        employee: row.profile,
        status,
        sessionId: row.session?.id ?? null,
        pointSessionId: point?.sessionId ?? null,
        sharingExpiresAt: active ? end!.toISOString() : null,
        sourceAgeSeconds,
        recordedAt: point?.recordedAt.toISOString() ?? null,
        receivedAt: point?.receivedAt.toISOString() ?? null,
        quality: point ? locationQuality(point) : null,
        batteryPercent: point?.batteryPercent ?? null,
        profilePath: `/employees/${encodeURIComponent(row.profile.id)}`,
      },
    }
  })
  const actor = c.get("sessionContext")!
  await locationAudit(
    db,
    actor.user.id,
    actor.user.role,
    "location.live_read",
    "live",
    { returnedCount: features.length }
  )
  return c.json({
    type: "FeatureCollection",
    features,
    serverTime: now.toISOString(),
    staleAfterSeconds: LOCATION_STALE_AFTER_MS / 1000,
    pagination: {
      limit,
      hasMore: rows.length > limit,
      nextCursor:
        rows.length > limit
          ? encode({ employeeId: page.at(-1)!.profile.id })
          : null,
    },
  })
})

const historyCursor = z.strictObject({
  recordedAt: z.string().datetime(),
  sessionId: locationUuid,
  pointId: locationUuid,
  employeeId: z.string().min(1).max(36),
  from: z.string().datetime(),
  to: z.string().datetime(),
  filterSessionId: locationUuid.nullable(),
})
adminLocationRoutes.get("/employees/:id/history", async (c) => {
  const now = new Date(),
    q = c.req.query(),
    employeeId = c.req.param("id")
  let cursor: z.infer<typeof historyCursor> | undefined
  if (q.cursor) {
    try {
      cursor = historyCursor.parse(decode(q.cursor))
    } catch {
      return c.json({ error: "Invalid cursor" }, 400)
    }
  }
  const from =
      q.from ??
      cursor?.from ??
      new Date(`${getEatDateString(now)}T00:00:00+03:00`).toISOString(),
    to = q.to ?? cursor?.to ?? now.toISOString()
  const parsed = z
    .object({
      from: z.string().datetime({ offset: true }),
      to: z.string().datetime({ offset: true }),
    })
    .safeParse({ from, to })
  if (!parsed.success)
    return c.json({ error: "Use ISO 8601 timestamps for from/to" }, 400)
  const start = new Date(from),
    end = new Date(to),
    cutoff = new Date(now.getTime() - env.LOCATION_RETENTION_DAYS * 86400000)
  if (start < cutoff)
    return c.json(
      {
        error: "Requested history is outside the retention window",
        code: "HISTORY_EXPIRED",
      },
      410
    )
  if (
    end < start ||
    end.getTime() - start.getTime() > 86400000 ||
    end.getTime() > now.getTime() + 120000
  )
    return c.json(
      { error: "History ranges must be ordered and at most 24 hours" },
      400
    )
  const [person] = await db
    .select({
      id: employeeProfiles.id,
      employeeCode: employeeProfiles.employeeCode,
      name: user.name,
      image: user.image,
      jobTitle: employeeProfiles.jobTitle,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(user.id, employeeProfiles.id))
    .where(eq(employeeProfiles.id, employeeId))
    .limit(1)
  if (!person) return c.json({ error: "Employee not found" }, 404)
  const conditions = [
    eq(locationPoints.employeeId, employeeId),
    gte(locationPoints.recordedAt, start),
    lte(locationPoints.recordedAt, end),
  ]
  let filterSessionId = q.sessionId ?? cursor?.filterSessionId ?? null
  if (filterSessionId) {
    const id = locationUuid.safeParse(filterSessionId)
    if (!id.success) return c.json({ error: "Invalid session ID" }, 400)
    filterSessionId = id.data
    conditions.push(eq(locationPoints.sessionId, id.data))
  }
  if (cursor) {
    try {
      if (
        cursor.employeeId !== employeeId ||
        cursor.from !== start.toISOString() ||
        cursor.to !== end.toISOString() ||
        cursor.filterSessionId !== filterSessionId
      )
        throw new Error()
      conditions.push(
        sql`(${locationPoints.recordedAt},${locationPoints.sessionId},${locationPoints.pointId}) > (${cursor.recordedAt}::timestamptz,${cursor.sessionId}::uuid,${cursor.pointId}::uuid)`
      )
    } catch {
      return c.json({ error: "Invalid cursor or changed history filters" }, 400)
    }
  }
  const limit = pageLimit(q.limit, 200, 500)
  const rows = await db
    .select()
    .from(locationPoints)
    .where(and(...conditions))
    .orderBy(
      asc(locationPoints.recordedAt),
      asc(locationPoints.sessionId),
      asc(locationPoints.pointId)
    )
    .limit(limit + 1)
  const page = rows.slice(0, limit),
    last = page.at(-1)
  const actor = c.get("sessionContext")!
  await locationAudit(
    db,
    actor.user.id,
    actor.user.role,
    "location.history_read",
    employeeId,
    {
      from: start.toISOString(),
      to: end.toISOString(),
      returnedCount: page.length,
    }
  )
  return c.json({
    type: "FeatureCollection",
    employee: person,
    serverTime: now.toISOString(),
    range: { from: start.toISOString(), to: end.toISOString() },
    features: page.map((point) => ({
      type: "Feature",
      id: point.pointId,
      geometry: {
        type: "Point",
        coordinates: [point.longitude, point.latitude],
      },
      properties: {
        sessionId: point.sessionId,
        recordedAt: point.recordedAt.toISOString(),
        receivedAt: point.receivedAt.toISOString(),
        quality: locationQuality(point),
        altitudeMeters: point.altitudeMeters,
        speedMps: point.speedMps,
        bearingDegrees: point.bearingDegrees,
        batteryPercent: point.batteryPercent,
      },
    })),
    pagination: {
      limit,
      hasMore: rows.length > limit,
      nextCursor:
        rows.length > limit && last
          ? encode({
              employeeId,
              filterSessionId,
              from: start.toISOString(),
              to: end.toISOString(),
              recordedAt: last.recordedAt.toISOString(),
              sessionId: last.sessionId,
              pointId: last.pointId,
            })
          : null,
    },
  })
})
adminLocationRoutes.post(
  "/sessions/:id/stop",
  requireAdminAccess(),
  async (c) => {
  const parsed = locationUuid.safeParse(c.req.param("id"))
  if (!parsed.success) return c.json({ error: "Invalid session ID" }, 400)
  const actor = c.get("sessionContext")!
  const stopped = await db.transaction(async (tx) => {
    const [snapshot] = await tx
      .select()
      .from(locationSessions)
      .where(eq(locationSessions.id, parsed.data))
      .limit(1)
    if (!snapshot) return null
    if (!isOwnerSuperAdmin(actor) && snapshot.employeeId === actor.user.id) {
      throw new HTTPException(403, {
        message: "Delegated admins cannot stop their own location session.",
      })
    }
    await lockLocationEmployee(tx, snapshot.employeeId)
    const [session] = await tx
      .select()
      .from(locationSessions)
      .where(eq(locationSessions.id, parsed.data))
      .limit(1)
      .for("update")
    return session
      ? stopLocationSession(
          tx,
          session,
          new Date(),
          "admin_stop",
          actor.user.id,
          actor.user.role
        )
      : null
  })
  if (!stopped) return c.json({ error: "Tracking session not found" }, 404)
  return c.json({
    success: true,
    sessionId: stopped.id,
    stoppedAt: stopped.stoppedAt?.toISOString(),
    stopReason: stopped.stopReason,
  })
})

const correctionSchema = z.strictObject({
  cutoffAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(10).max(500),
})
adminLocationRoutes.post(
  "/sessions/:id/corrections",
  requireAdminAccess(),
  async (c) => {
  const id = locationUuid.safeParse(c.req.param("id")),
    body = correctionSchema.safeParse(await c.req.json().catch(() => null))
  if (!id.success || !body.success)
    return c.json(
      {
        error:
          "Supply a valid session, cutoff timestamp, and correction reason.",
      },
      422
    )
  const actor = c.get("sessionContext")!
  const result = await db.transaction(async (tx) => {
    const [snapshot] = await tx
      .select()
      .from(locationSessions)
      .where(eq(locationSessions.id, id.data))
      .limit(1)
    if (!snapshot) return null
    if (!isOwnerSuperAdmin(actor) && snapshot.employeeId === actor.user.id) {
      throw new HTTPException(403, {
        message: "Delegated admins cannot modify their own location session.",
      })
    }
    await lockLocationEmployee(tx, snapshot.employeeId)
    const [session] = await tx
      .select()
      .from(locationSessions)
      .where(eq(locationSessions.id, id.data))
      .limit(1)
      .for("update")
    if (!session) return null
    const cutoff = new Date(
      Math.max(
        session.startedAt.getTime(),
        Math.min(
          Date.parse(body.data.cutoffAt),
          sessionEnd(session, new Date()).getTime()
        )
      )
    )
    await tx
      .update(locationSessions)
      .set({ stoppedAt: cutoff, stopReason: "admin_correction" })
      .where(eq(locationSessions.id, id.data))
    const removed = await tx
      .delete(locationPoints)
      .where(
        and(
          eq(locationPoints.sessionId, id.data),
          gt(locationPoints.recordedAt, cutoff)
        )
      )
      .returning({ id: locationPoints.pointId })
    await refreshLatestLocation(tx, session.employeeId)
    await locationAudit(
      tx,
      actor.user.id,
      actor.user.role,
      "location.admin_correction",
      id.data,
      {
        reason: body.data.reason,
        cutoffAt: cutoff.toISOString(),
        removedPoints: removed.length,
        previousStoppedAt: session.stoppedAt?.toISOString() ?? null,
      }
    )
    return {
      sessionId: id.data,
      cutoffAt: cutoff.toISOString(),
      removedPoints: removed.length,
    }
  })
  return result
    ? c.json({ success: true, ...result })
    : c.json({ error: "Tracking session not found" }, 404)
})
