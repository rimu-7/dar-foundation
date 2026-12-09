import { and, eq, isNull, lt, or, sql } from "drizzle-orm"
import {
  db,
  attendanceRecords,
  employeeProfiles,
  locationSessions,
  user,
} from "../db/index.js"
import { env } from "./env.js"
import { lockLocationEmployee, stopLocationSession } from "./locations.js"
import { sessionEnd } from "./location-policy.js"

// Each sweep is bounded; replica workers serialize each employee with uploads,
// checkout and account changes. Read APIs enforce expiry even between sweeps.
export async function maintainLocations(now = new Date()) {
  const candidates = await db
    .select({
      id: locationSessions.id,
      employeeId: locationSessions.employeeId,
    })
    .from(locationSessions)
    .innerJoin(
      attendanceRecords,
      eq(attendanceRecords.id, locationSessions.attendanceId)
    )
    .innerJoin(
      employeeProfiles,
      eq(employeeProfiles.id, locationSessions.employeeId)
    )
    .innerJoin(user, eq(user.id, locationSessions.employeeId))
    .where(
      and(
        isNull(locationSessions.stoppedAt),
        or(
          lt(locationSessions.expiresAt, now),
          sql`${attendanceRecords.checkOutAt} IS NOT NULL`,
          eq(employeeProfiles.isActive, false),
          eq(user.banned, true),
          eq(user.mustChangePassword, true),
          eq(user.role, "super_admin")
        )
      )
    )
    .orderBy(locationSessions.expiresAt, locationSessions.id)
    .limit(100)
  for (const candidate of candidates) {
    await db.transaction(async (tx) => {
      await lockLocationEmployee(tx, candidate.employeeId)
      const [row] = await tx
        .select({
          session: locationSessions,
          checkout: attendanceRecords.checkOutAt,
          active: employeeProfiles.isActive,
          banned: user.banned,
          changePassword: user.mustChangePassword,
          role: user.role,
        })
        .from(locationSessions)
        .innerJoin(
          attendanceRecords,
          eq(attendanceRecords.id, locationSessions.attendanceId)
        )
        .innerJoin(
          employeeProfiles,
          eq(employeeProfiles.id, locationSessions.employeeId)
        )
        .innerJoin(user, eq(user.id, locationSessions.employeeId))
        .where(eq(locationSessions.id, candidate.id))
        .limit(1)
      if (!row || row.session.stoppedAt) return
      const restricted =
        !row.active ||
        row.banned ||
        row.changePassword ||
        row.role === "super_admin"
      const end = sessionEnd(row.session, row.checkout)
      if (restricted || end <= now)
        await stopLocationSession(
          tx,
          row.session,
          restricted ? now : end,
          restricted
            ? "account_restricted"
            : row.checkout
              ? "checkout"
              : "expired",
          candidate.employeeId,
          "system"
        )
    })
  }
  const cutoff = new Date(
    now.getTime() - env.LOCATION_RETENTION_DAYS * 86400000
  )
  for (let batch = 0; batch < 10; batch++) {
    const deleted =
      await db.execute(sql`DELETE FROM location_points WHERE (session_id,point_id) IN
      (SELECT session_id,point_id FROM location_points WHERE recorded_at < ${cutoff.toISOString()}::timestamptz ORDER BY recorded_at LIMIT 1000 FOR UPDATE SKIP LOCKED)
      RETURNING point_id`)
    if (deleted.length < 1000) break
  }
  await db.execute(sql`DELETE FROM location_sessions WHERE id IN
    (SELECT id FROM location_sessions WHERE expires_at < ${cutoff.toISOString()}::timestamptz AND stopped_at IS NOT NULL
     ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED)`)
}
