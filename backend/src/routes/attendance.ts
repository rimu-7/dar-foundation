import { createId } from "../lib/id.js"
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"
import {
  type AttendanceCheckoutEvent,
  attendanceRecords,
  db,
  departments,
  employeeProfiles,
  shifts,
  user,
} from "../db/index.js"
import { csvCell } from "../lib/analytics-export.js"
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
  addDaysToDateString,
  computeEarlyCheckoutMinutes,
  computeLateStatus,
  computeWorkedMinutes,
  EARLY_CHECKOUT_GRACE_MINUTES,
  evaluateCheckoutGraceWindow,
  formatCheckInLocationLabel,
  getEatDateString,
  LATE_CHECKOUT_GRACE_MINUTES,
} from "../lib/timezone.js"
import {
  type AppBindings,
  hasAdminAccess,
  isOwnerSuperAdmin,
  requireAdminAccess,
  requireAuth,
  requireStaff,
} from "../middleware/auth.js"
import { rateLimit } from "../middleware/rate-limit.js"

export const MAX_DAILY_CHECKOUT_UNDOS = 2
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const locationPayloadSchema = z.object({
  mode: z.literal("gps", {
    error:
      "GPS location is required to record attendance. Please enable location access and try again.",
  }),
  lat: z
    .number({
      error: "GPS latitude is required to record attendance.",
    })
    .min(-90)
    .max(90),
  lng: z
    .number({
      error: "GPS longitude is required to record attendance.",
    })
    .min(-180)
    .max(180),
  accuracy: z.number().int().min(0).max(100000).nullable().optional(),
  manualLocation: z.null().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
})

const undoCheckOutSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please provide a brief reason (at least 5 characters).")
    .max(300, "Reason must be 300 characters or less."),
})

const editTodayNoteSchema = z.object({
  notes: z.string().trim().max(500, "Note must be 500 characters or less."),
})

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const adminAdjustAttendanceSchema = z.object({
  checkInTime: z
    .string()
    .trim()
    .regex(HHMM_RE, "Check-in time must be HH:mm (24-hour EAT).")
    .optional(),
  checkOutTime: z
    .string()
    .trim()
    .regex(HHMM_RE, "Check-out time must be HH:mm (24-hour EAT).")
    .nullable()
    .optional(),
  checkInManualLocation: z.string().trim().max(255).nullable().optional(),
  checkOutManualLocation: z.string().trim().max(255).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  reason: z
    .string()
    .trim()
    .min(5, "Please provide a brief admin reason (at least 5 characters).")
    .max(300, "Reason must be 300 characters or less."),
})

type AttendanceSort =
  | "newest"
  | "earliest"
  | "most_late"
  | "most_worked"
  | "code_asc"

function parseAttendanceFilters(
  q: Record<string, string | undefined>,
  todayEat: string,
  viewerIsAdmin: boolean
) {
  const rawStart = q.startDate ?? q.date
  const startDate =
    rawStart && ISO_DATE_RE.test(rawStart) ? rawStart : todayEat
  const rawEnd = q.endDate
  let endDate =
    viewerIsAdmin && rawEnd && ISO_DATE_RE.test(rawEnd) ? rawEnd : startDate
  if (endDate < startDate) {
    endDate = startDate
  }
  const maxEnd = addDaysToDateString(startDate, 90)
  if (endDate > maxEnd) {
    endDate = maxEnd
  }

  const search = (q.search ?? q.q ?? "").trim()
  const status = (q.status ?? "all").trim()
  const employeeId = (q.employeeId ?? "").trim()
  const departmentId = viewerIsAdmin ? (q.departmentId ?? "all").trim() : "all"
  const supervisorId = viewerIsAdmin ? (q.supervisorId ?? "all").trim() : "all"
  const shiftId = viewerIsAdmin ? (q.shiftId ?? "all").trim() : "all"
  const locationMode =
    viewerIsAdmin && (q.locationMode === "gps" || q.locationMode === "manual")
      ? q.locationMode
      : "all"
  const rawSort = (q.sort ?? "newest").trim()
  const sort: AttendanceSort =
    viewerIsAdmin &&
    (rawSort === "newest" ||
      rawSort === "earliest" ||
      rawSort === "most_late" ||
      rawSort === "most_worked" ||
      rawSort === "code_asc")
      ? rawSort
      : "newest"

  const page = Math.max(1, Number(q.page) || 1)
  const rawPageSize = Number(q.pageSize) || 10
  const pageSize = [10, 20, 50].includes(rawPageSize) ? rawPageSize : 10

  return {
    startDate,
    endDate,
    search,
    status,
    employeeId,
    departmentId,
    supervisorId,
    shiftId,
    locationMode,
    sort,
    page,
    pageSize,
  }
}

function buildAttendanceWhere(
  filters: ReturnType<typeof parseAttendanceFilters>,
  scopedCondition: SQL,
  includeStatus = true
): SQL {
  const parts: SQL[] = [scopedCondition]
  if (filters.startDate === filters.endDate) {
    parts.push(eq(attendanceRecords.attendanceDate, filters.startDate))
  } else {
    parts.push(gte(attendanceRecords.attendanceDate, filters.startDate))
    parts.push(lte(attendanceRecords.attendanceDate, filters.endDate))
  }

  if (filters.employeeId) {
    parts.push(eq(attendanceRecords.employeeId, filters.employeeId))
  }
  if (filters.departmentId && filters.departmentId !== "all") {
    parts.push(eq(employeeProfiles.departmentId, filters.departmentId))
  }
  if (filters.supervisorId && filters.supervisorId !== "all") {
    parts.push(eq(employeeProfiles.supervisorId, filters.supervisorId))
  }
  if (filters.shiftId && filters.shiftId !== "all") {
    parts.push(eq(attendanceRecords.shiftId, filters.shiftId))
  }
  if (filters.locationMode === "gps" || filters.locationMode === "manual") {
    parts.push(eq(attendanceRecords.checkInLocationMode, filters.locationMode))
  }
  if (filters.search) {
    const pattern = `%${filters.search}%`
    parts.push(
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

  if (includeStatus) {
    if (filters.status === "present" || filters.status === "late") {
      parts.push(eq(attendanceRecords.status, filters.status))
    } else if (filters.status === "checked_out") {
      parts.push(sql`${attendanceRecords.checkOutAt} IS NOT NULL`)
    } else if (filters.status === "active") {
      parts.push(sql`${attendanceRecords.checkOutAt} IS NULL`)
    } else if (filters.status === "early_checkout") {
      parts.push(eq(attendanceRecords.isEarlyCheckout, true))
    } else if (filters.status === "has_undo") {
      parts.push(sql`${attendanceRecords.checkoutUndoCount} > 0`)
    }
  }

  return and(...parts)!
}

function resolveOrderBy(sort: AttendanceSort) {
  switch (sort) {
    case "earliest":
      return [asc(attendanceRecords.checkInAt), asc(attendanceRecords.id)]
    case "most_late":
      return [
        desc(attendanceRecords.lateMinutes),
        desc(attendanceRecords.checkInAt),
      ]
    case "most_worked":
      return [
        desc(attendanceRecords.workedMinutes),
        desc(attendanceRecords.checkInAt),
      ]
    case "code_asc":
      return [
        asc(employeeProfiles.employeeCode),
        desc(attendanceRecords.attendanceDate),
      ]
    case "newest":
    default:
      return [desc(attendanceRecords.checkInAt), desc(attendanceRecords.id)]
  }
}

export const attendanceRoutes = new Hono<AppBindings>()

attendanceRoutes.get("/", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const q = c.req.query()
  const todayEat = getEatDateString()
  const viewerIsAdmin = hasAdminAccess(session)
  const filters = parseAttendanceFilters(q, todayEat, viewerIsAdmin)
  const scopedCondition = buildScopedProfileCondition(session)

  const cached = await cachedQuery(
    {
      key: `attendance:pg:v7:${session.user.role}:${viewerIsAdmin ? "adm" : "std"}:${session.user.id}:${JSON.stringify(filters)}`,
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

      const whereClause = buildAttendanceWhere(filters, scopedCondition, true)
      const summaryWhere = buildAttendanceWhere(filters, scopedCondition, false)
      const orderByClauses = resolveOrderBy(filters.sort)

      const recordSelect = {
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
        isEarlyCheckout: attendanceRecords.isEarlyCheckout,
        earlyCheckoutMinutes: attendanceRecords.earlyCheckoutMinutes,
        checkoutUndoCount: attendanceRecords.checkoutUndoCount,
        checkoutEvents: attendanceRecords.checkoutEvents,
        notes: attendanceRecords.notes,
      }

      const fetchAttendancePage = (offset: number) =>
        db
          .select(recordSelect)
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
          .orderBy(...orderByClauses)
          .limit(filters.pageSize)
          .offset(offset)

      const [
        countRows,
        summaryRows,
        pagedRows,
        allMapRows,
        deptOptions,
        supOptions,
        shiftOptions,
        empOptions,
      ] = await Promise.all([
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
            activeCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.checkOutAt} IS NULL THEN 1 ELSE 0 END), 0)`,
            checkedOutCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.checkOutAt} IS NOT NULL THEN 1 ELSE 0 END), 0)`,
            earlyCheckoutCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.isEarlyCheckout} = true THEN 1 ELSE 0 END), 0)`,
            undoCount: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.checkoutUndoCount} > 0 THEN 1 ELSE 0 END), 0)`,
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
          .where(summaryWhere),
        fetchAttendancePage((filters.page - 1) * filters.pageSize),
        viewerIsAdmin
          ? db
              .select(recordSelect)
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
              .orderBy(
                desc(attendanceRecords.attendanceDate),
                desc(attendanceRecords.checkInAt),
                attendanceRecords.id
              )
              .limit(501)
          : Promise.resolve([]),
        viewerIsAdmin
          ? db
              .select({
                id: departments.id,
                name: departments.name,
                code: departments.code,
              })
              .from(departments)
              .where(eq(departments.isActive, true))
              .orderBy(departments.name)
          : Promise.resolve([]),
        viewerIsAdmin
          ? db
              .select({
                id: employeeProfiles.id,
                name: user.name,
                employeeCode: employeeProfiles.employeeCode,
              })
              .from(employeeProfiles)
              .innerJoin(user, eq(employeeProfiles.id, user.id))
              .where(
                and(
                  eq(employeeProfiles.isActive, true),
                  eq(user.banned, false),
                  or(eq(user.role, "supervisor"), eq(user.role, "super_admin"))
                )
              )
              .orderBy(user.name)
          : Promise.resolve([]),
        viewerIsAdmin
          ? db
              .select({
                id: shifts.id,
                name: shifts.name,
              })
              .from(shifts)
              .where(eq(shifts.isActive, true))
              .orderBy(shifts.name)
          : Promise.resolve([]),
        viewerIsAdmin
          ? db
              .select({
                id: employeeProfiles.id,
                name: user.name,
                employeeCode: employeeProfiles.employeeCode,
              })
              .from(employeeProfiles)
              .innerJoin(user, eq(employeeProfiles.id, user.id))
              .where(
                and(
                  eq(employeeProfiles.isActive, true),
                  eq(user.banned, false),
                  inArray(user.role, ["employee", "supervisor"])
                )
              )
              .orderBy(user.name)
          : Promise.resolve([]),
      ])

      const totalCount = Number(countRows[0]?.count ?? 0)
      const totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize))
      const effectivePage = Math.min(filters.page, totalPages)
      const finalRows =
        effectivePage !== filters.page && totalCount > 0
          ? await fetchAttendancePage((effectivePage - 1) * filters.pageSize)
          : pagedRows

      const sRow = summaryRows[0]
      const myAtt = myTodayRow[0]

      return {
        todayEat,
        selectedDate: filters.startDate,
        startDate: filters.startDate,
        endDate: filters.endDate,
        myTodayAttendance: myAtt
          ? {
              ...myAtt,
              checkInAt: myAtt.checkInAt ? myAtt.checkInAt.toISOString() : null,
              checkOutAt: myAtt.checkOutAt
                ? myAtt.checkOutAt.toISOString()
                : null,
              isEarlyCheckout: Boolean(myAtt.isEarlyCheckout),
              earlyCheckoutMinutes: Number(myAtt.earlyCheckoutMinutes ?? 0),
              checkoutUndoCount: Number(myAtt.checkoutUndoCount ?? 0),
              canUndoCheckOut:
                Boolean(myAtt.checkOutAt) &&
                Number(myAtt.checkoutUndoCount ?? 0) < MAX_DAILY_CHECKOUT_UNDOS,
              notes: myAtt.notes ?? null,
              checkoutEvents: Array.isArray(myAtt.checkoutEvents)
                ? myAtt.checkoutEvents
                : [],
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
          activeCount: Number(sRow?.activeCount ?? 0),
          checkedOutCount: Number(sRow?.checkedOutCount ?? 0),
          earlyCheckoutCount: Number(sRow?.earlyCheckoutCount ?? 0),
          undoCount: Number(sRow?.undoCount ?? 0),
        },
        records: finalRows.map((r) => ({
          ...r,
          supervisorName: r.supervisorName ?? "Executive / Direct",
          shiftName: r.shiftName ?? "Unassigned",
          checkInAt: r.checkInAt ? r.checkInAt.toISOString() : null,
          checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
          isEarlyCheckout: Boolean(r.isEarlyCheckout),
          earlyCheckoutMinutes: Number(r.earlyCheckoutMinutes ?? 0),
          checkoutUndoCount: Number(r.checkoutUndoCount ?? 0),
          isAdminAdjusted:
            Array.isArray(r.checkoutEvents) &&
            r.checkoutEvents.some(
              (ev) => ev.type === "admin_reopen" || ev.type === "admin_adjust"
            ),
          checkoutEvents:
            viewerIsAdmin || r.employeeId === session.user.id
              ? Array.isArray(r.checkoutEvents)
                ? r.checkoutEvents
                : []
              : [],
          locationLabel: formatCheckInLocationLabel({
            lat: r.checkInLat,
            lng: r.checkInLng,
            accuracy: r.checkInAccuracy,
            manualLocation: r.checkInManualLocation,
          }),
        })),
        mapPins: viewerIsAdmin
          ? allMapRows.slice(0, 500).map((m) => ({
              ...m,
              supervisorName: m.supervisorName ?? "Executive / Direct",
              shiftName: m.shiftName ?? "Unassigned",
              lat: m.checkInLat
                ? Number(m.checkInLat)
                : m.checkOutLat
                  ? Number(m.checkOutLat)
                  : null,
              lng: m.checkInLng
                ? Number(m.checkInLng)
                : m.checkOutLng
                  ? Number(m.checkOutLng)
                  : null,
              checkInAt: m.checkInAt?.toISOString() ?? null,
              checkOutAt: m.checkOutAt?.toISOString() ?? null,
              isEarlyCheckout: Boolean(m.isEarlyCheckout),
              earlyCheckoutMinutes: Number(m.earlyCheckoutMinutes ?? 0),
              checkoutUndoCount: Number(m.checkoutUndoCount ?? 0),
              checkoutEvents: Array.isArray(m.checkoutEvents)
                ? m.checkoutEvents
                : [],
              locationLabel: formatCheckInLocationLabel({
                lat: m.checkInLat,
                lng: m.checkInLng,
                accuracy: m.checkInAccuracy,
                manualLocation: m.checkInManualLocation,
              }),
            }))
          : [],
        mapSummary: {
          limit: 500,
          count: viewerIsAdmin ? Math.min(500, allMapRows.length) : 0,
          mayBeTruncated: viewerIsAdmin ? allMapRows.length > 500 : false,
        },
        filterOptions: {
          departments: deptOptions,
          supervisors: supOptions,
          shifts: shiftOptions,
          employees: empOptions,
        },
        pagination: {
          page: effectivePage,
          pageSize: filters.pageSize,
          totalCount,
          totalPages,
        },
        filters: {
          date: filters.startDate,
          startDate: filters.startDate,
          endDate: filters.endDate,
          status: filters.status,
          search: filters.search,
          employeeId: filters.employeeId,
          departmentId: filters.departmentId,
          supervisorId: filters.supervisorId,
          shiftId: filters.shiftId,
          locationMode: filters.locationMode,
          sort: filters.sort,
        },
      }
    }
  )

  return c.json(cached.data)
})

attendanceRoutes.get(
  "/export",
  requireAdminAccess(),
  rateLimit({
    keyPrefix: "attendance-export",
    identity: "user",
    windowSeconds: 300,
    maxRequests: 15,
  }),
  async (c) => {
  const session = c.get("sessionContext")!
  const todayEat = getEatDateString()
  const filters = parseAttendanceFilters(c.req.query(), todayEat, true)
  const scopedCondition = buildScopedProfileCondition(session)
  const whereClause = buildAttendanceWhere(filters, scopedCondition, true)
  const orderByClauses = resolveOrderBy(filters.sort)

  const supProfile = alias(employeeProfiles, "exp_sup_profile")
  const supUser = alias(user, "exp_sup_user")

  const rows = await db
    .select({
      attendanceDate: attendanceRecords.attendanceDate,
      employeeCode: employeeProfiles.employeeCode,
      employeeName: user.name,
      employeeEmail: user.email,
      departmentCode: departments.code,
      departmentName: departments.name,
      supervisorName: supUser.name,
      shiftName: shifts.name,
      status: attendanceRecords.status,
      checkInAt: attendanceRecords.checkInAt,
      checkOutAt: attendanceRecords.checkOutAt,
      lateMinutes: attendanceRecords.lateMinutes,
      workedMinutes: attendanceRecords.workedMinutes,
      checkInLocationMode: attendanceRecords.checkInLocationMode,
      checkInManualLocation: attendanceRecords.checkInManualLocation,
      checkOutManualLocation: attendanceRecords.checkOutManualLocation,
      isEarlyCheckout: attendanceRecords.isEarlyCheckout,
      earlyCheckoutMinutes: attendanceRecords.earlyCheckoutMinutes,
      checkoutUndoCount: attendanceRecords.checkoutUndoCount,
      checkoutEvents: attendanceRecords.checkoutEvents,
      notes: attendanceRecords.notes,
    })
    .from(attendanceRecords)
    .innerJoin(
      employeeProfiles,
      eq(attendanceRecords.employeeId, employeeProfiles.id)
    )
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .innerJoin(departments, eq(employeeProfiles.departmentId, departments.id))
    .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
    .leftJoin(supProfile, eq(employeeProfiles.supervisorId, supProfile.id))
    .leftJoin(supUser, eq(supProfile.id, supUser.id))
    .where(whereClause)
    .orderBy(...orderByClauses)
    .limit(5000)

  const header = [
    "Date (EAT)",
    "Employee Code",
    "Name",
    "Email",
    "Department",
    "Supervisor",
    "Shift",
    "Status",
    "Check-In (ISO)",
    "Check-Out (ISO)",
    "Late Minutes",
    "Worked Minutes",
    "Location Mode",
    "Check-In Location",
    "Check-Out Location",
    "Early Check-Out",
    "Early Minutes",
    "Undo Count",
    "Undo Reasons",
    "Notes",
  ]
    .map(csvCell)
    .join(",")

  const lines = rows.map((r) => {
    const events = Array.isArray(r.checkoutEvents) ? r.checkoutEvents : []
    const undoReasons = events
      .filter((e) => e.type === "undo_check_out" && e.reason)
      .map((e) => e.reason)
      .join(" | ")
    return [
      r.attendanceDate,
      r.employeeCode,
      r.employeeName,
      r.employeeEmail,
      `${r.departmentName} (${r.departmentCode})`,
      r.supervisorName ?? "Executive / Direct",
      r.shiftName ?? "Unassigned",
      r.status,
      r.checkInAt ? r.checkInAt.toISOString() : "",
      r.checkOutAt ? r.checkOutAt.toISOString() : "",
      r.lateMinutes,
      r.workedMinutes,
      r.checkInLocationMode ?? "",
      r.checkInManualLocation ?? "",
      r.checkOutManualLocation ?? "",
      r.isEarlyCheckout ? "Yes" : "No",
      r.earlyCheckoutMinutes,
      r.checkoutUndoCount,
      undoReasons,
      r.notes ?? "",
    ]
      .map(csvCell)
      .join(",")
  })

  const csv = [header, ...lines].join("\r\n")
  const filename =
    filters.startDate === filters.endDate
      ? `attendance-${filters.startDate}.csv`
      : `attendance-${filters.startDate}-to-${filters.endDate}.csv`

  c.header("Content-Type", "text/csv; charset=utf-8")
  c.header("Content-Disposition", `attachment; filename="${filename}"`)
  c.header("Cache-Control", "private, no-store")
  return c.body(csv)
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
    resolveAreaName(parsed.data.lat, parsed.data.lng),
  ])

  if (existing[0]) {
    return c.json(
      { success: false, error: "You have already checked in for today." },
      409
    )
  }

  const areaLabel = resolvedArea || null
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
        isEarlyCheckout: false,
        earlyCheckoutMinutes: 0,
        checkoutUndoCount: 0,
        checkoutEvents: [],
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

  const [existing, resolvedArea] = await Promise.all([
    db
      .select({
        id: attendanceRecords.id,
        shiftId: attendanceRecords.shiftId,
        checkInAt: attendanceRecords.checkInAt,
        checkOutAt: attendanceRecords.checkOutAt,
        checkoutUndoCount: attendanceRecords.checkoutUndoCount,
        checkoutEvents: attendanceRecords.checkoutEvents,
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
    resolveAreaName(parsed.data.lat, parsed.data.lng),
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

  const activeShiftId = record.shiftId ?? session.profile.shiftId
  const shiftRows = activeShiftId
    ? await db
        .select({
          startTime: shifts.startTime,
          endTime: shifts.endTime,
          isFlexible: shifts.isFlexible,
          requiredDailyMinutes: shifts.requiredDailyMinutes,
        })
        .from(shifts)
        .where(eq(shifts.id, activeShiftId))
        .limit(1)
    : []

  const areaLabel = resolvedArea || null
  const workedMinutes = computeWorkedMinutes(record.checkInAt, now)
  const checkoutEval = evaluateCheckoutGraceWindow(
    now,
    shiftRows[0] ?? null,
    workedMinutes,
    attendanceDate
  )
  const earlyCheckoutMinutes = checkoutEval.earlyCheckoutMinutes
  const lateCheckoutMinutes = checkoutEval.lateCheckoutMinutes
  const isEarlyCheckout = checkoutEval.timingStatus === "early"
  const isLateCheckout = checkoutEval.timingStatus === "late"
  const trimmedNote = (parsed.data.notes ?? "").trim()

  if (checkoutEval.noteRequired && trimmedNote.length < 5) {
    return c.json(
      {
        success: false,
        code: isEarlyCheckout
          ? "EARLY_CHECKOUT_NOTE_REQUIRED"
          : "LATE_CHECKOUT_NOTE_REQUIRED",
        timingStatus: checkoutEval.timingStatus,
        earlyCheckoutMinutes,
        lateCheckoutMinutes,
        error: isEarlyCheckout
          ? `Early check-out (more than ${EARLY_CHECKOUT_GRACE_MINUTES} minutes before shift end) requires a brief note (at least 5 characters).`
          : `Late check-out (more than ${LATE_CHECKOUT_GRACE_MINUTES} minutes after shift end) requires a brief note (at least 5 characters).`,
      },
      400
    )
  }

  const latStr = parsed.data.lat != null ? parsed.data.lat.toFixed(7) : null
  const lngStr = parsed.data.lng != null ? parsed.data.lng.toFixed(7) : null

  const prevEvents = Array.isArray(record.checkoutEvents)
    ? record.checkoutEvents
    : []
  const newEvent: AttendanceCheckoutEvent = {
    id: createId(),
    type: "check_out",
    at: now.toISOString(),
    locationMode: parsed.data.mode,
    locationLabel: areaLabel,
    lat: latStr,
    lng: lngStr,
    workedMinutes,
    isEarly: isEarlyCheckout,
    earlyMinutes: earlyCheckoutMinutes,
    reason: trimmedNote || null,
  }
  const nextEvents = [...prevEvents, newEvent]

  const mergedNotes = trimmedNote
    ? record.notes
      ? `${record.notes} | Out: ${trimmedNote}`
      : trimmedNote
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
        checkOutLat: latStr,
        checkOutLng: lngStr,
        checkOutLocationMode: parsed.data.mode,
        checkOutManualLocation: areaLabel,
        isEarlyCheckout,
        earlyCheckoutMinutes,
        checkoutEvents: nextEvents,
        notes: mergedNotes,
      })
      .where(
        and(
          eq(attendanceRecords.id, record.id),
          isNull(attendanceRecords.checkOutAt)
        )
      )
      .returning({
        id: attendanceRecords.id,
        checkoutUndoCount: attendanceRecords.checkoutUndoCount,
      })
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
        action: isEarlyCheckout
          ? "attendance.earlyCheckOut"
          : isLateCheckout
            ? "attendance.lateCheckOut"
            : "attendance.checkOut",
        entityType: "attendance_record",
        entityId: record.id,
        metadata: {
          attendanceDate,
          workedMinutes,
          mode: parsed.data.mode,
          areaLabel,
          isEarlyCheckout,
          earlyCheckoutMinutes,
          isLateCheckout,
          lateCheckoutMinutes,
          reason: trimmedNote || null,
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

  await invalidateCacheTags("attendance", "grades", "rankings", "audit")
  const undoCount = Number(updated[0]?.checkoutUndoCount ?? 0)
  return c.json({
    success: true,
    data: {
      workedMinutes,
      areaName: areaLabel,
      isEarlyCheckout,
      earlyCheckoutMinutes,
      isLateCheckout,
      lateCheckoutMinutes,
      checkoutUndoCount: undoCount,
      canUndoCheckOut: undoCount < MAX_DAILY_CHECKOUT_UNDOS,
    },
  })
})

attendanceRoutes.post(
  "/undo-check-out",
  requireStaff(),
  rateLimit({
    keyPrefix: "attendance-undo",
    identity: "user",
    windowSeconds: 300,
    maxRequests: 30,
  }),
  async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = undoCheckOutSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ??
          "Please provide a brief reason to undo your check-out.",
      },
      400
    )
  }

  const now = new Date()
  const attendanceDate = getEatDateString(now)

  const outcome = await db.transaction(async (tx) => {
    await lockLocationEmployee(tx, session.user.id)
    await assertStaff(tx, session.user.id)
    await lockGradeDates(tx, [session.user.id], attendanceDate)

    const [record] = await tx
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, session.profile!.id),
          eq(attendanceRecords.attendanceDate, attendanceDate)
        )
      )
      .limit(1)
      .for("update")

    if (!record || !record.checkInAt || !record.checkOutAt) {
      return {
        ok: false as const,
        status: 400 as const,
        error: "No completed check-out found for today to undo.",
      }
    }

    if (record.checkoutUndoCount >= MAX_DAILY_CHECKOUT_UNDOS) {
      return {
        ok: false as const,
        status: 400 as const,
        error: `You have reached the maximum of ${MAX_DAILY_CHECKOUT_UNDOS} check-out undos for today.`,
      }
    }

    const prevEvents = Array.isArray(record.checkoutEvents)
      ? record.checkoutEvents
      : []
    const undoEvent: AttendanceCheckoutEvent = {
      id: createId(),
      type: "undo_check_out",
      at: now.toISOString(),
      locationMode:
        record.checkOutLocationMode === "gps" ||
        record.checkOutLocationMode === "manual"
          ? record.checkOutLocationMode
          : null,
      locationLabel: record.checkOutManualLocation ?? null,
      workedMinutes: record.workedMinutes,
      isEarly: record.isEarlyCheckout,
      earlyMinutes: record.earlyCheckoutMinutes,
      reason: parsed.data.reason,
    }
    const nextUndoCount = record.checkoutUndoCount + 1

    await tx
      .update(attendanceRecords)
      .set({
        checkOutAt: null,
        checkOutLat: null,
        checkOutLng: null,
        checkOutLocationMode: null,
        checkOutManualLocation: null,
        workedMinutes: 0,
        isEarlyCheckout: false,
        earlyCheckoutMinutes: 0,
        checkoutUndoCount: nextUndoCount,
        checkoutEvents: [...prevEvents, undoEvent],
      })
      .where(eq(attendanceRecords.id, record.id))

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "attendance.undoCheckOut",
      entityType: "attendance_record",
      entityId: record.id,
      metadata: {
        attendanceDate,
        reason: parsed.data.reason,
        undoCount: nextUndoCount,
        previousCheckOutAt: record.checkOutAt.toISOString(),
        previousEarlyMinutes: record.earlyCheckoutMinutes,
        previousWorkedMinutes: record.workedMinutes,
      },
      ipAddress: session.ipAddress,
    })

    await enqueueEmployeeGrade(session.user.id, attendanceDate)

    return {
      ok: true as const,
      undoCount: nextUndoCount,
      remainingUndos: Math.max(0, MAX_DAILY_CHECKOUT_UNDOS - nextUndoCount),
    }
  })

  if (!outcome.ok) {
    return c.json({ success: false, error: outcome.error }, outcome.status)
  }

  await syncAutoGradeForEmployeeDate(session.profile.id, attendanceDate).catch(
    (err) => console.error("[attendance] undo auto-grade sync failed:", err)
  )

  await invalidateCacheTags("attendance", "grades", "rankings", "audit")
  return c.json({
    success: true,
    data: {
      undoCount: outcome.undoCount,
      remainingUndos: outcome.remainingUndos,
    },
  })
})

attendanceRoutes.patch(
  "/today/note",
  requireStaff(),
  rateLimit({
    keyPrefix: "attendance-note",
    identity: "user",
    windowSeconds: 300,
    maxRequests: 30,
  }),
  async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = editTodayNoteSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid attendance note.",
      },
      400
    )
  }

  const attendanceDate = getEatDateString()
  const nextNote = parsed.data.notes || null

  const [updated] = await db
    .update(attendanceRecords)
    .set({ notes: nextNote })
    .where(
      and(
        eq(attendanceRecords.employeeId, session.profile.id),
        eq(attendanceRecords.attendanceDate, attendanceDate)
      )
    )
    .returning({ id: attendanceRecords.id })

  if (!updated) {
    return c.json(
      { success: false, error: "No attendance check-in found for today." },
      404
    )
  }

  await logAudit({
    actorUserId: session.user.id,
    actorRole: session.user.role,
    action: "attendance.editNote",
    entityType: "attendance_record",
    entityId: updated.id,
    metadata: { attendanceDate, notes: nextNote },
    ipAddress: session.ipAddress,
  })

  await invalidateCacheTags("attendance", "audit")
  return c.json({ success: true, data: { notes: nextNote } })
})

attendanceRoutes.post(
  "/:id/admin-reopen",
  requireAdminAccess(),
  async (c) => {
    const session = c.get("sessionContext")!
    const recordId = c.req.param("id")
    const body = await c.req.json().catch(() => null)
    const parsed = undoCheckOutSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error:
            parsed.error.issues[0]?.message ??
            "Please provide a brief reason (at least 5 characters).",
        },
        400
      )
    }

    const now = new Date()
    const outcome = await db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.id, recordId))
        .limit(1)
        .for("update")

      if (!record) {
        return {
          ok: false as const,
          status: 404 as const,
          error: "Attendance record not found.",
        }
      }

      if (
        !isOwnerSuperAdmin(session) &&
        record.employeeId === session.user.id
      ) {
        return {
          ok: false as const,
          status: 403 as const,
          error: "Delegated admins cannot modify their own attendance record.",
        }
      }

      if (!record.checkOutAt) {
        return {
          ok: false as const,
          status: 400 as const,
          error: "This attendance record does not have a check-out to reopen.",
        }
      }

      await lockGradeDates(tx, [record.employeeId], record.attendanceDate)

      const prevEvents = Array.isArray(record.checkoutEvents)
        ? record.checkoutEvents
        : []
      const adminEvent: AttendanceCheckoutEvent = {
        id: createId(),
        type: "admin_reopen",
        at: now.toISOString(),
        actorName: session.user.name,
        locationMode:
          record.checkOutLocationMode === "gps" ||
          record.checkOutLocationMode === "manual"
            ? record.checkOutLocationMode
            : null,
        locationLabel: record.checkOutManualLocation ?? null,
        workedMinutes: record.workedMinutes,
        isEarly: record.isEarlyCheckout,
        earlyMinutes: record.earlyCheckoutMinutes,
        reason: parsed.data.reason,
      }

      await tx
        .update(attendanceRecords)
        .set({
          checkOutAt: null,
          checkOutLat: null,
          checkOutLng: null,
          checkOutLocationMode: null,
          checkOutManualLocation: null,
          workedMinutes: 0,
          isEarlyCheckout: false,
          earlyCheckoutMinutes: 0,
          checkoutEvents: [...prevEvents, adminEvent],
        })
        .where(eq(attendanceRecords.id, record.id))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "attendance.adminReopen",
        entityType: "attendance_record",
        entityId: record.id,
        metadata: {
          employeeId: record.employeeId,
          attendanceDate: record.attendanceDate,
          reason: parsed.data.reason,
          previousCheckOutAt: record.checkOutAt.toISOString(),
          previousWorkedMinutes: record.workedMinutes,
        },
        ipAddress: session.ipAddress,
      })

      await enqueueEmployeeGrade(record.employeeId, record.attendanceDate)
      return {
        ok: true as const,
        employeeId: record.employeeId,
        attendanceDate: record.attendanceDate,
      }
    })

    if (!outcome.ok) {
      return c.json({ success: false, error: outcome.error }, outcome.status)
    }

    await syncAutoGradeForEmployeeDate(
      outcome.employeeId,
      outcome.attendanceDate
    ).catch((err) => console.error("[attendance] admin reopen sync failed:", err))

    await invalidateCacheTags("attendance", "grades", "rankings", "audit")
    return c.json({ success: true })
  }
)

attendanceRoutes.patch(
  "/:id/admin-adjust",
  requireAdminAccess(),
  async (c) => {
    const session = c.get("sessionContext")!
    const recordId = c.req.param("id")
    const body = await c.req.json().catch(() => null)
    const parsed = adminAdjustAttendanceSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error:
            parsed.error.issues[0]?.message ?? "Invalid attendance adjustment.",
        },
        400
      )
    }

    const now = new Date()
    const outcome = await db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.id, recordId))
        .limit(1)
        .for("update")

      if (!record) {
        return {
          ok: false as const,
          status: 404 as const,
          error: "Attendance record not found.",
        }
      }

      if (
        !isOwnerSuperAdmin(session) &&
        record.employeeId === session.user.id
      ) {
        return {
          ok: false as const,
          status: 403 as const,
          error: "Delegated admins cannot modify their own attendance record.",
        }
      }

      const [empRow] = await tx
        .select({ shiftId: employeeProfiles.shiftId })
        .from(employeeProfiles)
        .where(eq(employeeProfiles.id, record.employeeId))
        .limit(1)

      const activeShiftId = record.shiftId ?? empRow?.shiftId ?? null
      const shiftRows = activeShiftId
        ? await tx
            .select({
              startTime: shifts.startTime,
              endTime: shifts.endTime,
              gracePeriodMinutes: shifts.gracePeriodMinutes,
              isFlexible: shifts.isFlexible,
              requiredDailyMinutes: shifts.requiredDailyMinutes,
            })
            .from(shifts)
            .where(eq(shifts.id, activeShiftId))
            .limit(1)
        : []
      const shift = shiftRows[0] ?? null

      const nextCheckInAt =
        parsed.data.checkInTime !== undefined
          ? new Date(`${record.attendanceDate}T${parsed.data.checkInTime}:00+03:00`)
          : record.checkInAt

      let nextCheckOutAt = record.checkOutAt
      if (parsed.data.checkOutTime === null) {
        nextCheckOutAt = null
      } else if (parsed.data.checkOutTime !== undefined) {
        nextCheckOutAt = new Date(
          `${record.attendanceDate}T${parsed.data.checkOutTime}:00+03:00`
        )
      }

      if (nextCheckInAt && nextCheckOutAt && nextCheckOutAt < nextCheckInAt) {
        return {
          ok: false as const,
          status: 400 as const,
          error: "Check-out time cannot be earlier than check-in time.",
        }
      }

      await lockGradeDates(tx, [record.employeeId], record.attendanceDate)

      const lateCalc = nextCheckInAt
        ? computeLateStatus(
            nextCheckInAt,
            shift
              ? {
                  startTime: shift.startTime,
                  gracePeriodMinutes: shift.gracePeriodMinutes,
                  isFlexible: shift.isFlexible,
                }
              : null
          )
        : { status: record.status as "present" | "late", lateMinutes: record.lateMinutes }

      const nextWorkedMinutes =
        nextCheckInAt && nextCheckOutAt
          ? computeWorkedMinutes(nextCheckInAt, nextCheckOutAt)
          : 0
      const nextEarlyMinutes = nextCheckOutAt
        ? computeEarlyCheckoutMinutes(
            nextCheckOutAt,
            shift,
            nextWorkedMinutes,
            record.attendanceDate
          )
        : 0
      const nextIsEarly = nextEarlyMinutes > 0

      const prevEvents = Array.isArray(record.checkoutEvents)
        ? record.checkoutEvents
        : []
      const adjustEvent: AttendanceCheckoutEvent = {
        id: createId(),
        type: "admin_adjust",
        at: now.toISOString(),
        actorName: session.user.name,
        locationLabel:
          parsed.data.checkOutManualLocation ??
          record.checkOutManualLocation ??
          null,
        workedMinutes: nextWorkedMinutes,
        isEarly: nextIsEarly,
        earlyMinutes: nextEarlyMinutes,
        reason: parsed.data.reason,
      }

      await tx
        .update(attendanceRecords)
        .set({
          checkInAt: nextCheckInAt,
          checkOutAt: nextCheckOutAt,
          status: lateCalc.status,
          lateMinutes: lateCalc.lateMinutes,
          workedMinutes: nextWorkedMinutes,
          isEarlyCheckout: nextIsEarly,
          earlyCheckoutMinutes: nextEarlyMinutes,
          checkInManualLocation:
            parsed.data.checkInManualLocation !== undefined
              ? parsed.data.checkInManualLocation
              : record.checkInManualLocation,
          checkOutManualLocation:
            parsed.data.checkOutTime === null
              ? null
              : parsed.data.checkOutManualLocation !== undefined
                ? parsed.data.checkOutManualLocation
                : record.checkOutManualLocation,
          notes:
            parsed.data.notes !== undefined ? parsed.data.notes : record.notes,
          checkoutEvents: [...prevEvents, adjustEvent],
        })
        .where(eq(attendanceRecords.id, record.id))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "attendance.adminAdjust",
        entityType: "attendance_record",
        entityId: record.id,
        metadata: {
          employeeId: record.employeeId,
          attendanceDate: record.attendanceDate,
          reason: parsed.data.reason,
          before: {
            checkInAt: record.checkInAt?.toISOString() ?? null,
            checkOutAt: record.checkOutAt?.toISOString() ?? null,
            workedMinutes: record.workedMinutes,
            notes: record.notes,
          },
          after: {
            checkInAt: nextCheckInAt?.toISOString() ?? null,
            checkOutAt: nextCheckOutAt?.toISOString() ?? null,
            workedMinutes: nextWorkedMinutes,
            isEarlyCheckout: nextIsEarly,
            earlyCheckoutMinutes: nextEarlyMinutes,
            notes:
              parsed.data.notes !== undefined
                ? parsed.data.notes
                : record.notes,
          },
        },
        ipAddress: session.ipAddress,
      })

      await enqueueEmployeeGrade(record.employeeId, record.attendanceDate)
      return {
        ok: true as const,
        employeeId: record.employeeId,
        attendanceDate: record.attendanceDate,
      }
    })

    if (!outcome.ok) {
      return c.json({ success: false, error: outcome.error }, outcome.status)
    }

    await syncAutoGradeForEmployeeDate(
      outcome.employeeId,
      outcome.attendanceDate
    ).catch((err) => console.error("[attendance] admin adjust sync failed:", err))

    await invalidateCacheTags("attendance", "grades", "rankings", "audit")
    return c.json({ success: true })
  }
)
