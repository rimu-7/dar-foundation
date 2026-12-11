import { createId } from "../lib/id.js"
import { isNull, and, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"
import {
  attendanceRecords,
  db,
  departments,
  employeeProfiles,
  shifts,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import {
  assertStaff,
  lockLocationEmployee,
  stopEmployeeLocations,
} from "../lib/locations.js"
import { enqueueEmployeeGrade } from "../lib/jobs.js"
import { loadEmployeeSnapshots } from "../lib/employee-history.js"
import {
  lockGradeDates,
  syncAutoGradeForEmployeeDate,
} from "../lib/auto-grading-server.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { resolveAreaName } from "../lib/geocode.js"
import { buildScopedProfileCondition } from "../lib/scoping.js"
import {
  computeLateStatus,
  computeWorkedMinutes,
  formatCheckInLocationLabel,
  getEatDateString,
} from "../lib/timezone.js"
import {
  type AppBindings,
  requireAuth,
  requireStaff,
} from "../middleware/auth.js"

const locationPayloadSchema = z
  .object({
    mode: z.enum(["gps", "manual"]),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    accuracy: z.number().int().min(0).max(100000).nullable().optional(),
    manualLocation: z.string().trim().max(255).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "gps" && (val.lat == null || val.lng == null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "GPS coordinates are required when using GPS mode.",
      })
    }
    if (
      val.mode === "manual" &&
      (!val.manualLocation || val.manualLocation.trim().length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a manual work location (at least 2 characters).",
      })
    }
  })

export const attendanceRoutes = new Hono<AppBindings>()

attendanceRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const q = c.req.query()
  const todayEat = getEatDateString()
  const targetDate =
    q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : todayEat
  const search = (q.search ?? q.q ?? "").trim()
  const statusFilter = (q.status ?? "all").trim()
  const employeeIdFilter = (q.employeeId ?? "").trim()
  const page = Math.max(1, Number(q.page) || 1)
  const rawPageSize = Number(q.pageSize) || 10
  const pageSize = [10, 20, 50].includes(rawPageSize) ? rawPageSize : 10
  const scopedCondition = buildScopedProfileCondition(session)

  const cached = await cachedQuery(
    {
      key: `attendance:pg:v5:${session.user.role}:${session.user.id}:d=${targetDate}:s=${statusFilter}:emp=${employeeIdFilter || "all"}:q=${search.toLowerCase()}:p=${page}:sz=${pageSize}`,
      tags: ["attendance", "employees", "shifts", "departments"],
      ttlSeconds: 120,
    },
    async () => {
      const supProfile = alias(employeeProfiles, "sup_profile")
      const supUser = alias(user, "sup_user")

      const myTodayRow =
        session.user.role !== "super_admin" && session.profile
          ? await db
              .select()
              .from(attendanceRecords)
              .where(
                and(
                  eq(attendanceRecords.employeeId, session.profile.id),
                  eq(attendanceRecords.attendanceDate, todayEat)
                )
              )
              .limit(1)
          : []

      const baseWhereParts: SQL[] = [
        eq(attendanceRecords.attendanceDate, targetDate),
        scopedCondition,
      ]
      if (employeeIdFilter) {
        baseWhereParts.push(eq(attendanceRecords.employeeId, employeeIdFilter))
      }
      if (statusFilter === "present" || statusFilter === "late") {
        baseWhereParts.push(eq(attendanceRecords.status, statusFilter))
      } else if (statusFilter === "checked_out") {
        baseWhereParts.push(sql`${attendanceRecords.checkOutAt} IS NOT NULL`)
      } else if (statusFilter === "active") {
        baseWhereParts.push(sql`${attendanceRecords.checkOutAt} IS NULL`)
      }
      if (search) {
        const pattern = `%${search}%`
        baseWhereParts.push(
          or(
            ilike(user.name, pattern),
            ilike(user.email, pattern),
            ilike(employeeProfiles.employeeCode, pattern),
            ilike(attendanceRecords.checkInManualLocation, pattern),
            ilike(employeeProfiles.jobTitle, pattern),
            ilike(departments.name, pattern),
            ilike(departments.code, pattern)
          )!
        )
      }
      const whereClause = and(...baseWhereParts)

      const [countRows, summaryRows, pagedRows, allMapRows] = await Promise.all(
        [
          db
            .select({ count: sql<number>`COUNT(*)` })
            .from(attendanceRecords)
            .innerJoin(
              employeeProfiles,
              eq(attendanceRecords.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .innerJoin(
              departments,
              eq(employeeProfiles.departmentId, departments.id)
            )
            .where(whereClause),
          db
            .select({
              totalCount: sql<number>`COUNT(*)`,
              presentCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'present' THEN 1 ELSE 0 END), 0)`,
              lateCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'late' THEN 1 ELSE 0 END), 0)`,
              checkedOutCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.checkOutAt} IS NOT NULL THEN 1 ELSE 0 END), 0)`,
            })
            .from(attendanceRecords)
            .innerJoin(
              employeeProfiles,
              eq(attendanceRecords.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .where(
              and(
                eq(attendanceRecords.attendanceDate, targetDate),
                scopedCondition
              )
            ),
          db
            .select({
              id: attendanceRecords.id,
              employeeId: employeeProfiles.id,
              employeeCode: employeeProfiles.employeeCode,
              employeeName: user.name,
              employeeEmail: user.email,
              employeeImage: user.image,
              departmentId: departments.id,
              departmentCode: departments.code,
              departmentName: departments.name,
              jobTitle: employeeProfiles.jobTitle,
              supervisorName: supUser.name,
              shiftName: shifts.name,
              attendanceDate: attendanceRecords.attendanceDate,
              checkInAt: attendanceRecords.checkInAt,
              checkOutAt: attendanceRecords.checkOutAt,
              status: attendanceRecords.status,
              lateMinutes: attendanceRecords.lateMinutes,
              workedMinutes: attendanceRecords.workedMinutes,
              checkInLat: attendanceRecords.checkInLat,
              checkInLng: attendanceRecords.checkInLng,
              checkInAccuracy: attendanceRecords.checkInAccuracy,
              checkInLocationMode: attendanceRecords.checkInLocationMode,
              checkInManualLocation: attendanceRecords.checkInManualLocation,
              checkOutLat: attendanceRecords.checkOutLat,
              checkOutLng: attendanceRecords.checkOutLng,
              checkOutLocationMode: attendanceRecords.checkOutLocationMode,
              checkOutManualLocation: attendanceRecords.checkOutManualLocation,
              notes: attendanceRecords.notes,
            })
            .from(attendanceRecords)
            .innerJoin(
              employeeProfiles,
              eq(attendanceRecords.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .innerJoin(
              departments,
              eq(employeeProfiles.departmentId, departments.id)
            )
            .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
            .leftJoin(
              supProfile,
              eq(employeeProfiles.supervisorId, supProfile.id)
            )
            .leftJoin(supUser, eq(supProfile.id, supUser.id))
            .where(whereClause)
            .orderBy(desc(attendanceRecords.checkInAt))
            .limit(pageSize)
            .offset((page - 1) * pageSize),
          db
            .select({
              id: attendanceRecords.id,
              employeeId: employeeProfiles.id,
              employeeCode: employeeProfiles.employeeCode,
              employeeName: user.name,
              employeeEmail: user.email,
              employeeImage: user.image,
              departmentId: departments.id,
              departmentCode: departments.code,
              departmentName: departments.name,
              jobTitle: employeeProfiles.jobTitle,
              supervisorName: supUser.name,
              shiftName: shifts.name,
              attendanceDate: attendanceRecords.attendanceDate,
              status: attendanceRecords.status,
              checkInAt: attendanceRecords.checkInAt,
              checkOutAt: attendanceRecords.checkOutAt,
              lateMinutes: attendanceRecords.lateMinutes,
              workedMinutes: attendanceRecords.workedMinutes,
              checkInLat: attendanceRecords.checkInLat,
              checkInLng: attendanceRecords.checkInLng,
              checkInAccuracy: attendanceRecords.checkInAccuracy,
              checkInLocationMode: attendanceRecords.checkInLocationMode,
              checkInManualLocation: attendanceRecords.checkInManualLocation,
              checkOutLat: attendanceRecords.checkOutLat,
              checkOutLng: attendanceRecords.checkOutLng,
              checkOutLocationMode: attendanceRecords.checkOutLocationMode,
              checkOutManualLocation: attendanceRecords.checkOutManualLocation,
              notes: attendanceRecords.notes,
            })
            .from(attendanceRecords)
            .innerJoin(
              employeeProfiles,
              eq(attendanceRecords.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .innerJoin(
              departments,
              eq(employeeProfiles.departmentId, departments.id)
            )
            .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
            .leftJoin(
              supProfile,
              eq(employeeProfiles.supervisorId, supProfile.id)
            )
            .leftJoin(supUser, eq(supProfile.id, supUser.id))
            .where(
              and(
                whereClause,
                sql`${attendanceRecords.checkInLat} IS NOT NULL`,
                sql`${attendanceRecords.checkInLng} IS NOT NULL`
              )
            )
            .orderBy(desc(attendanceRecords.checkInAt), attendanceRecords.id)
            .limit(101),
        ]
      )

      const totalCount = Number(countRows[0]?.count ?? 0)
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
      const effectivePage = Math.min(page, totalPages)
      const finalRows =
        effectivePage !== page && totalCount > 0
          ? await db
              .select({
                id: attendanceRecords.id,
                employeeId: employeeProfiles.id,
                employeeCode: employeeProfiles.employeeCode,
                employeeName: user.name,
                employeeEmail: user.email,
                employeeImage: user.image,
                departmentId: departments.id,
                departmentCode: departments.code,
                departmentName: departments.name,
                jobTitle: employeeProfiles.jobTitle,
                supervisorName: supUser.name,
                shiftName: shifts.name,
                attendanceDate: attendanceRecords.attendanceDate,
                checkInAt: attendanceRecords.checkInAt,
                checkOutAt: attendanceRecords.checkOutAt,
                status: attendanceRecords.status,
                lateMinutes: attendanceRecords.lateMinutes,
                workedMinutes: attendanceRecords.workedMinutes,
                checkInLat: attendanceRecords.checkInLat,
                checkInLng: attendanceRecords.checkInLng,
                checkInAccuracy: attendanceRecords.checkInAccuracy,
                checkInLocationMode: attendanceRecords.checkInLocationMode,
                checkInManualLocation: attendanceRecords.checkInManualLocation,
                checkOutLat: attendanceRecords.checkOutLat,
                checkOutLng: attendanceRecords.checkOutLng,
                checkOutLocationMode: attendanceRecords.checkOutLocationMode,
                checkOutManualLocation: attendanceRecords.checkOutManualLocation,
                notes: attendanceRecords.notes,
              })
              .from(attendanceRecords)
              .innerJoin(
                employeeProfiles,
                eq(attendanceRecords.employeeId, employeeProfiles.id)
              )
              .innerJoin(user, eq(employeeProfiles.id, user.id))
              .innerJoin(
                departments,
                eq(employeeProfiles.departmentId, departments.id)
              )
              .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
              .leftJoin(
                supProfile,
                eq(employeeProfiles.supervisorId, supProfile.id)
              )
              .leftJoin(supUser, eq(supProfile.id, supUser.id))
              .where(whereClause)
              .orderBy(desc(attendanceRecords.checkInAt))
              .limit(pageSize)
              .offset((effectivePage - 1) * pageSize)
          : pagedRows
      const sRow = summaryRows[0]
      const myAtt = myTodayRow[0]

      return {
        todayEat,
        selectedDate: targetDate,
        myTodayAttendance: myAtt
          ? {
              ...myAtt,
              checkInAt: myAtt.checkInAt ? myAtt.checkInAt.toISOString() : null,
              checkOutAt: myAtt.checkOutAt
                ? myAtt.checkOutAt.toISOString()
                : null,
              locationLabel: formatCheckInLocationLabel({
                lat: myAtt.checkInLat,
                lng: myAtt.checkInLng,
                accuracy: myAtt.checkInAccuracy,
                manualLocation: myAtt.checkInManualLocation,
              }),
            }
          : null,
        summary: {
          totalCount: Number(sRow?.totalCount ?? 0),
          presentCount: Number(sRow?.presentCount ?? 0),
          lateCount: Number(sRow?.lateCount ?? 0),
          checkedOutCount: Number(sRow?.checkedOutCount ?? 0),
        },
        records: finalRows.map((r) => ({
          ...r,
          supervisorName: r.supervisorName ?? "Executive / Direct",
          shiftName: r.shiftName ?? "Unassigned",
          checkInAt: r.checkInAt ? r.checkInAt.toISOString() : null,
          checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
          locationLabel: formatCheckInLocationLabel({
            lat: r.checkInLat,
            lng: r.checkInLng,
            accuracy: r.checkInAccuracy,
            manualLocation: r.checkInManualLocation,
          }),
        })),
        mapPins: allMapRows
          .slice(0, 100)
          .map((m) => ({
            ...m,
            supervisorName: m.supervisorName ?? "Executive / Direct",
            shiftName: m.shiftName ?? "Unassigned",
            lat: Number(m.checkInLat),
            lng: Number(m.checkInLng),
            checkInAt: m.checkInAt?.toISOString() ?? null,
            checkOutAt: m.checkOutAt?.toISOString() ?? null,
            locationLabel: m.checkInManualLocation ?? "GPS Check-In",
          })),
        mapSummary: {
          limit: 100,
          count: Math.min(100, allMapRows.length),
          mayBeTruncated: allMapRows.length > 100,
        },
        pagination: {
          page: effectivePage,
          pageSize,
          totalCount,
          totalPages,
        },
        filters: {
          date: targetDate,
          status: statusFilter,
          search,
        },
      }
    }
  )

  return c.json(cached.data)
})

attendanceRoutes.post("/check-in", requireStaff(), async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = locationPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid check-in location.",
      },
      400
    )
  }

  const now = new Date()
  const attendanceDate = getEatDateString(now)
  const shouldReverseGeocode =
    parsed.data.mode === "gps" &&
    !parsed.data.manualLocation?.trim() &&
    parsed.data.lat != null &&
    parsed.data.lng != null

  const [existing, resolvedArea] = await Promise.all([
    db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, session.profile.id),
          eq(attendanceRecords.attendanceDate, attendanceDate)
        )
      )
      .limit(1),
    shouldReverseGeocode
      ? resolveAreaName(parsed.data.lat!, parsed.data.lng!)
      : Promise.resolve(null),
  ])

  if (existing[0]) {
    return c.json(
      { success: false, error: "You have already checked in for today." },
      409
    )
  }

  const areaLabel = parsed.data.manualLocation?.trim() || resolvedArea || null
  const shiftConfig =
    session.profile.shiftId && session.profile.shiftStartTime
      ? {
          id: session.profile.shiftId,
          startTime: session.profile.shiftStartTime,
          gracePeriodMinutes: session.profile.gracePeriodMinutes,
          isFlexible: session.profile.isFlexibleShift,
        }
      : null

  const { status, lateMinutes } = computeLateStatus(now, shiftConfig)
  const recordId = createId()

  try {
    await db.transaction(async (tx) => {
      await lockLocationEmployee(tx, session.user.id)
      await assertStaff(tx, session.user.id)
      await lockGradeDates(tx, [session.profile!.id], attendanceDate)
      const snapshot = (await loadEmployeeSnapshots(tx, [session.user.id])).get(
        session.user.id
      )
      await tx.insert(attendanceRecords).values({
        employeeSnapshot: snapshot,
        id: recordId,
        employeeId: session.profile!.id,
        shiftId: shiftConfig?.id ?? null,
        attendanceDate,
        checkInAt: now,
        checkOutAt: null,
        status,
        lateMinutes,
        workedMinutes: 0,
        checkInLat: parsed.data.lat != null ? parsed.data.lat.toFixed(7) : null,
        checkInLng: parsed.data.lng != null ? parsed.data.lng.toFixed(7) : null,
        checkInAccuracy: parsed.data.accuracy ?? null,
        checkInLocationMode: parsed.data.mode,
        checkInManualLocation: areaLabel,
        notes: parsed.data.notes || null,
      })
      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "attendance.checkIn",
        entityType: "attendance_record",
        entityId: recordId,
        metadata: {
          attendanceDate,
          status,
          lateMinutes,
          mode: parsed.data.mode,
          areaLabel,
        },
        ipAddress: session.ipAddress,
      })

      await enqueueEmployeeGrade(session.user.id, attendanceDate)
    })
  } catch (error) {
    if (
      (error as { cause?: { code?: string }; code?: string }).cause?.code !==
        "23505" &&
      (error as { code?: string }).code !== "23505"
    )
      throw error
    return c.json(
      { success: false, error: "Duplicate daily check-in detected for today." },
      409
    )
  }

  await syncAutoGradeForEmployeeDate(session.profile.id, attendanceDate).catch(
    (err) => console.error("[attendance] auto-grade sync failed:", err)
  )

  await invalidateCacheTags("attendance", "grades", "rankings")
  return c.json(
    {
      success: true,
      data: { id: recordId, status, lateMinutes, areaName: areaLabel },
    },
    201
  )
})

attendanceRoutes.post("/check-out", requireStaff(), async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = locationPayloadSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid check-out location.",
      },
      400
    )
  }

  const now = new Date()
  const attendanceDate = getEatDateString(now)
  const shouldReverseGeocode =
    parsed.data.mode === "gps" &&
    !parsed.data.manualLocation?.trim() &&
    parsed.data.lat != null &&
    parsed.data.lng != null

  const [existing, resolvedArea] = await Promise.all([
    db
      .select({
        id: attendanceRecords.id,
        checkInAt: attendanceRecords.checkInAt,
        checkOutAt: attendanceRecords.checkOutAt,
        notes: attendanceRecords.notes,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, session.profile.id),
          eq(attendanceRecords.attendanceDate, attendanceDate)
        )
      )
      .limit(1),
    shouldReverseGeocode
      ? resolveAreaName(parsed.data.lat!, parsed.data.lng!)
      : Promise.resolve(null),
  ])

  const record = existing[0]
  if (!record || !record.checkInAt) {
    return c.json(
      {
        success: false,
        error: "Please complete your Morning Check-In before checking out.",
      },
      400
    )
  }

  if (record.checkOutAt) {
    return c.json(
      {
        success: false,
        error: "You have already completed your Evening Check-Out today.",
      },
      409
    )
  }

  const areaLabel = parsed.data.manualLocation?.trim() || resolvedArea || null
  const workedMinutes = computeWorkedMinutes(record.checkInAt, now)
  const mergedNotes = parsed.data.notes
    ? record.notes
      ? `${record.notes} | Out: ${parsed.data.notes}`
      : parsed.data.notes
    : undefined

  const updated = await db.transaction(async (tx) => {
    await lockLocationEmployee(tx, session.user.id)
    await assertStaff(tx, session.user.id)
    await lockGradeDates(tx, [session.user.id], attendanceDate)
    const rows = await tx
      .update(attendanceRecords)
      .set({
        checkOutAt: now,
        workedMinutes,
        checkOutLat:
          parsed.data.lat != null ? parsed.data.lat.toFixed(7) : null,
        checkOutLng:
          parsed.data.lng != null ? parsed.data.lng.toFixed(7) : null,
        checkOutLocationMode: parsed.data.mode,
        checkOutManualLocation: areaLabel,
        notes: mergedNotes,
      })
      .where(
        and(
          eq(attendanceRecords.id, record.id),
          isNull(attendanceRecords.checkOutAt)
        )
      )
      .returning({ id: attendanceRecords.id })
    if (rows.length)
      await stopEmployeeLocations(
        tx,
        session.user.id,
        now,
        "checkout",
        session.user.id,
        session.user.role
      )

    if (rows.length) {
      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "attendance.checkOut",
        entityType: "attendance_record",
        entityId: record.id,
        metadata: {
          attendanceDate,
          workedMinutes,
          mode: parsed.data.mode,
          areaLabel,
        },
        ipAddress: session.ipAddress,
      })
    }
    if (rows.length) await enqueueEmployeeGrade(session.user.id, attendanceDate)
    return rows
  })
  if (!updated.length)
    return c.json({ success: false, error: "Already checked out." }, 409)

  await syncAutoGradeForEmployeeDate(session.profile.id, attendanceDate).catch(
    (err) => console.error("[attendance] checkout auto-grade sync failed:", err)
  )

  await invalidateCacheTags("attendance", "grades", "rankings")
  return c.json({
    success: true,
    data: { workedMinutes, areaName: areaLabel },
  })
})
