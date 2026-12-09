import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm"
import { HTTPException } from "hono/http-exception"
import {
  db,
  attendanceRecords,
  auditLogs,
  transactionOutbox,
  employeeLocations,
  employeeProfiles,
  locationPoints,
  locationSessions,
  user,
} from "../db/index.js"
import { env } from "./env.js"
import { getEatDateString } from "./timezone.js"
import {
  type LocationPointInput,
  pointPayloadHash,
  pointWindowError,
  sessionEnd,
} from "./location-policy.js"

export type LocationTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export type TrackingSession = typeof locationSessions.$inferSelect
export const lockLocationEmployee = (
  tx: LocationTransaction,
  employeeId: string
) =>
  tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${"location:" + employeeId}, 0))`
  )

export async function locationAudit(
  tx: Pick<typeof db, "insert">,
  actorId: string,
  actorRole: string,
  action: string,
  entityId: string,
  metadata: Record<string, unknown> = {}
) {
  await tx.insert(auditLogs).values({
    id: randomUUID(),
    actorUserId: actorId,
    actorRole,
    action,
    entityType: "location_session",
    entityId,
    metadata,
  })
  await tx.insert(transactionOutbox).values({ tags: ["audit"] })
}
export function trackingSessionData(
  session: TrackingSession,
  checkoutAt: Date | null,
  now = new Date()
) {
  const endedAt = sessionEnd(session, checkoutAt)
  const active = !session.stoppedAt && endedAt > now
  return {
    id: session.id,
    deviceId: session.deviceId,
    attendanceId: session.attendanceId,
    startedAt: session.startedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    stoppedAt: session.stoppedAt?.toISOString() ?? null,
    endedAt: active ? null : endedAt.toISOString(),
    stopReason:
      session.stopReason ??
      (checkoutAt ? "checkout" : endedAt <= now ? "expired" : null),
    lastReceivedAt: session.lastReceivedAt?.toISOString() ?? null,
    status: active ? "active" : "stopped",
    trackingAllowed: active,
  }
}
export async function assertStaff(tx: LocationTransaction, employeeId: string) {
  const [person] = await tx
    .select({
      role: user.role,
      banned: user.banned,
      active: employeeProfiles.isActive,
      changePassword: user.mustChangePassword,
    })
    .from(user)
    .innerJoin(employeeProfiles, eq(user.id, employeeProfiles.id))
    .where(eq(user.id, employeeId))
    .limit(1)
    .for("share")
  if (
    !person ||
    !person.active ||
    person.banned ||
    person.changePassword ||
    !["supervisor", "employee"].includes(person.role)
  )
    throw new HTTPException(403, {
      message: "Active staff account required for location sharing.",
    })
  return person
}
export async function refreshLatestLocation(
  tx: LocationTransaction,
  employeeId: string
) {
  const [last] = await tx
    .select()
    .from(locationPoints)
    .where(eq(locationPoints.employeeId, employeeId))
    .orderBy(
      desc(locationPoints.recordedAt),
      desc(locationPoints.sessionId),
      desc(locationPoints.pointId)
    )
    .limit(1)
  await tx
    .delete(employeeLocations)
    .where(eq(employeeLocations.employeeId, employeeId))
  if (last)
    await tx.insert(employeeLocations).values({
      employeeId,
      sessionId: last.sessionId,
      pointId: last.pointId,
      recordedAt: last.recordedAt,
    })
}
export async function stopLocationSession(
  tx: LocationTransaction,
  session: TrackingSession,
  requestedAt: Date,
  reason: string,
  actorId: string,
  actorRole: string
) {
  const boundary = sessionEnd(session, requestedAt)
  const stoppedAt = new Date(
    Math.max(session.startedAt.getTime(), boundary.getTime())
  )
  // Stop is idempotent. It never rewrites a closed session or removes saved history.
  if (!session.stoppedAt) {
    await tx
      .update(locationSessions)
      .set({ stoppedAt, stopReason: reason })
      .where(eq(locationSessions.id, session.id))
    await locationAudit(tx, actorId, actorRole, "location.stop", session.id, {
      reason,
    })
  }
  return {
    ...session,
    stoppedAt: session.stoppedAt ?? stoppedAt,
    stopReason: session.stoppedAt ? session.stopReason : reason,
  }
}
export async function stopEmployeeLocations(
  tx: LocationTransaction,
  employeeId: string,
  stoppedAt: Date,
  reason: string,
  actorId: string,
  actorRole: string
) {
  const sessions = await tx
    .select()
    .from(locationSessions)
    .where(
      and(
        eq(locationSessions.employeeId, employeeId),
        isNull(locationSessions.stoppedAt)
      )
    )
    .for("update")
  for (const session of sessions)
    await stopLocationSession(
      tx,
      session,
      stoppedAt,
      reason,
      actorId,
      actorRole
    )
}
export async function startLocationSession(
  employeeId: string,
  input: {
    sessionId: string
    deviceId: string
    appVersion: string
    consentVersion: string
  }
) {
  return db.transaction(async (tx) => {
    await lockLocationEmployee(tx, employeeId)
    const person = await assertStaff(tx, employeeId)
    const now = new Date()
    const [previous] = await tx
      .select()
      .from(locationSessions)
      .where(eq(locationSessions.id, input.sessionId))
      .limit(1)
    if (previous) {
      if (
        previous.employeeId !== employeeId ||
        previous.deviceId !== input.deviceId
      )
        throw new HTTPException(409, {
          message: "Session identifier was already used.",
        })
      const [attendance] = await tx
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.id, previous.attendanceId))
        .limit(1)
      return {
        session: trackingSessionData(
          previous,
          attendance?.checkOutAt ?? null,
          now
        ),
        created: false,
      }
    }
    const [attendance] = await tx
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, employeeId),
          eq(attendanceRecords.attendanceDate, getEatDateString(now)),
          isNull(attendanceRecords.checkOutAt)
        )
      )
      .limit(1)
      .for("update")
    if (!attendance?.checkInAt)
      throw new HTTPException(409, {
        message: "Check in before starting location sharing.",
      })
    const [active] = await tx
      .select()
      .from(locationSessions)
      .where(
        and(
          eq(locationSessions.employeeId, employeeId),
          isNull(locationSessions.stoppedAt)
        )
      )
      .limit(1)
      .for("update")
    if (active) {
      const [oldAttendance] = await tx
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.id, active.attendanceId))
        .limit(1)
      const end = sessionEnd(active, oldAttendance?.checkOutAt ?? null)
      if (end > now)
        throw new HTTPException(409, {
          message:
            "Location sharing is already active. Stop the existing session before starting another.",
        })
      await stopLocationSession(
        tx,
        active,
        end,
        oldAttendance?.checkOutAt ? "checkout" : "expired",
        employeeId,
        person.role
      )
    }
    const dayEnd = new Date(
      new Date(`${attendance.attendanceDate}T00:00:00+03:00`).getTime() +
        86400000
    )
    const expiresAt = new Date(
      Math.min(
        dayEnd.getTime(),
        now.getTime() + env.LOCATION_MAX_SESSION_HOURS * 3600000
      )
    )
    const [session] = await tx
      .insert(locationSessions)
      .values({
        id: input.sessionId,
        employeeId,
        attendanceId: attendance.id,
        deviceId: input.deviceId,
        appVersion: input.appVersion,
        consentVersion: input.consentVersion,
        startedAt: now,
        expiresAt,
      })
      .returning()
    await locationAudit(
      tx,
      employeeId,
      person.role,
      "location.start",
      session!.id,
      { consentVersion: input.consentVersion, deviceId: input.deviceId }
    )
    return { session: trackingSessionData(session!, null, now), created: true }
  })
}
export async function ingestLocationBatch(
  employeeId: string,
  sessionId: string,
  deviceId: string,
  points: LocationPointInput[]
) {
  return db.transaction(async (tx) => {
    await lockLocationEmployee(tx, employeeId)
    await assertStaff(tx, employeeId)
    const [session] = await tx
      .select()
      .from(locationSessions)
      .where(
        and(
          eq(locationSessions.id, sessionId),
          eq(locationSessions.employeeId, employeeId)
        )
      )
      .limit(1)
      .for("update")
    if (!session)
      throw new HTTPException(404, { message: "Tracking session not found." })
    if (session.deviceId !== deviceId)
      throw new HTTPException(403, {
        message: "This tracking session belongs to another device.",
      })
    const [attendance] = await tx
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, session.attendanceId))
      .limit(1)
    if (!attendance?.checkInAt)
      throw new HTTPException(409, {
        message: "Tracking attendance is unavailable.",
      })
    const now = new Date(),
      end = sessionEnd(session, attendance.checkOutAt)
    const rejected: Array<{ pointId: string; code: string }> = []
    let valid = points.flatMap((point) => {
      const recordedAt = new Date(point.recordedAt)
      const error = pointWindowError(recordedAt, now, session.startedAt, end)
      if (error) {
        rejected.push({ pointId: point.pointId, code: error })
        return []
      }
      return [
        {
          ...point,
          recordedAt,
          employeeId,
          sessionId,
          payloadHash: pointPayloadHash(point),
        },
      ]
    })
    // Employee lock serializes this budget across devices/sessions. Duplicate retries are free.
    const known = valid.length
      ? await tx
          .select({ pointId: locationPoints.pointId })
          .from(locationPoints)
          .where(
            and(
              eq(locationPoints.sessionId, sessionId),
              inArray(
                locationPoints.pointId,
                valid.map((p) => p.pointId)
              )
            )
          )
      : []
    const knownIds = new Set(known.map((p) => p.pointId))
    const days = [
      ...new Set(valid.map((p) => p.recordedAt.toISOString().slice(0, 10))),
    ]
    const usage = new Map<string, number>()
    if (days.length) {
      const rows = await tx
        .select({
          day: sql<string>`(${locationPoints.recordedAt} AT TIME ZONE 'UTC')::date::text`,
          count: sql<number>`COUNT(*)`,
        })
        .from(locationPoints)
        .where(
          and(
            eq(locationPoints.employeeId, employeeId),
            gte(
              locationPoints.recordedAt,
              new Date(`${days.sort()[0]}T00:00:00Z`)
            )
          )
        )
        .groupBy(
          sql`(${locationPoints.recordedAt} AT TIME ZONE 'UTC')::date::text`
        )
      for (const row of rows) usage.set(row.day, Number(row.count))
    }
    valid = valid.filter((point) => {
      if (knownIds.has(point.pointId)) return true
      const day = point.recordedAt.toISOString().slice(0, 10),
        used = usage.get(day) ?? 0
      if (used >= env.LOCATION_MAX_POINTS_PER_DAY) {
        rejected.push({ pointId: point.pointId, code: "DAILY_POINT_LIMIT" })
        return false
      }
      usage.set(day, used + 1)
      return true
    })
    const inserted = valid.length
      ? await tx
          .insert(locationPoints)
          .values(valid)
          .onConflictDoNothing({
            target: [locationPoints.sessionId, locationPoints.pointId],
          })
          .returning()
      : []
    const newIds = new Set(inserted.map((point) => point.pointId))
    const duplicates = valid.filter((point) => !newIds.has(point.pointId))
    const existing = duplicates.length
      ? await tx
          .select({
            pointId: locationPoints.pointId,
            payloadHash: locationPoints.payloadHash,
          })
          .from(locationPoints)
          .where(
            and(
              eq(locationPoints.sessionId, sessionId),
              inArray(
                locationPoints.pointId,
                duplicates.map((point) => point.pointId)
              )
            )
          )
      : []
    const hashes = new Map(
      existing.map((point) => [point.pointId, point.payloadHash])
    )
    const duplicatePointIds: string[] = []
    for (const point of duplicates) {
      if (hashes.get(point.pointId) === point.payloadHash)
        duplicatePointIds.push(point.pointId)
      else rejected.push({ pointId: point.pointId, code: "POINT_ID_CONFLICT" })
    }
    const latest = inserted.sort(
      (a, b) =>
        b.recordedAt.getTime() - a.recordedAt.getTime() ||
        b.pointId.localeCompare(a.pointId)
    )[0]
    if (latest)
      await tx
        .insert(employeeLocations)
        .values({
          employeeId,
          sessionId,
          pointId: latest.pointId,
          recordedAt: latest.recordedAt,
        })
        .onConflictDoUpdate({
          target: employeeLocations.employeeId,
          set: {
            sessionId,
            pointId: latest.pointId,
            recordedAt: latest.recordedAt,
          },
          setWhere: sql`(${employeeLocations.recordedAt}, ${employeeLocations.sessionId}, ${employeeLocations.pointId}) < (excluded.recorded_at, excluded.session_id, excluded.point_id)`,
        })
    await tx
      .update(locationSessions)
      .set({ lastReceivedAt: now })
      .where(eq(locationSessions.id, sessionId))
    const updated =
      !session.stoppedAt && end <= now
        ? await stopLocationSession(
            tx,
            { ...session, lastReceivedAt: now },
            end,
            attendance.checkOutAt ? "checkout" : "expired",
            employeeId,
            "system"
          )
        : { ...session, lastReceivedAt: now }
    return {
      acceptedPointIds: [...newIds],
      duplicatePointIds,
      rejected,
      session: trackingSessionData(updated, attendance.checkOutAt, now),
      serverTime: now.toISOString(),
    }
  })
}
