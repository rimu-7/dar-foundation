import { and, eq, ilike, ne, or, sql } from "drizzle-orm"
import {
  attendanceRecords as a,
  dailyReports as r,
  db,
  employeeProfiles as p,
  performanceGrades as g,
  shifts,
  user,
} from "../db/index.js"
import type { VerifiedSessionContext } from "../middleware/auth.js"
import { buildScopedProfileCondition } from "./scoping.js"
import { getEatWeekdayShort } from "./timezone.js"

/** Summaries cover the entire authorized scope; only the requested detail page reaches Node. */
export async function dailyDirectory(
  session: VerifiedSessionContext,
  date: string,
  input: {
    page?: number
    pageSize?: number
    search?: string
    status?: string
    excludeSelf?: boolean
    attendanceStatus?: string
    gradeMode?: string
    employeeId?: string
    recent?: boolean
    teamOnlyForSupervisor?: boolean
  } = {}
) {
  const onLeave = sql`EXISTS (SELECT 1 FROM leave_requests l WHERE l.employee_id=${p.id} AND l.status='approved' AND l.start_date<=${date} AND l.end_date>=${date})`
  const status = sql`COALESCE(${r.status},CASE WHEN ${onLeave} THEN 'on_leave' ELSE 'missing' END)`
  const weekday = getEatWeekdayShort(new Date(`${date}T12:00:00+03:00`))
  const scope = and(
    buildScopedProfileCondition(session, {
      teamOnlyForSupervisor: input.teamOnlyForSupervisor,
    }),
    input.excludeSelf ? ne(p.id, session.profile?.id ?? "__none__") : undefined
  )
  const filters =
    and(
      input.search
        ? or(
            ilike(user.name, `%${input.search}%`),
            ilike(p.employeeCode, `%${input.search}%`),
            ilike(p.jobTitle, `%${input.search}%`)
          )
        : undefined,
      input.employeeId ? eq(p.id, input.employeeId) : undefined,
      input.status && input.status !== "all"
        ? sql`${status}=${input.status}`
        : undefined,
      input.attendanceStatus === "pending_report"
        ? sql`${status} NOT IN ('completed','graded')`
        : input.attendanceStatus === "absent"
          ? sql`${a.checkInAt} IS NULL`
          : input.attendanceStatus && input.attendanceStatus !== "all"
            ? eq(a.status, input.attendanceStatus)
            : undefined,
      input.gradeMode === "auto"
        ? eq(g.isAutoCalculated, true)
        : input.gradeMode === "override"
          ? eq(g.isAutoCalculated, false)
          : input.gradeMode === "ungraded"
            ? sql`${g.id} IS NULL`
            : undefined
    ) ?? sql`true`

  const joins = <T extends ReturnType<typeof db.select>>(query: T) =>
    query
      .from(p)
      .innerJoin(user, eq(p.id, user.id))
      .leftJoin(shifts, eq(p.shiftId, shifts.id))
      .leftJoin(a, and(eq(a.employeeId, p.id), eq(a.attendanceDate, date)))
      .leftJoin(r, and(eq(r.employeeId, p.id), eq(r.reportDate, date)))
      .leftJoin(g, and(eq(g.employeeId, p.id), eq(g.evaluationDate, date)))
  const [raw] = await joins(
    db.select({
      total: sql<number>`COUNT(*)`,
      filtered: sql<number>`COUNT(*) FILTER(WHERE ${filters})`,
      graded: sql<number>`COUNT(${g.id})`,
      manual: sql<number>`COUNT(*) FILTER(WHERE ${g.isAutoCalculated}=false)`,
      avg: sql<number>`COALESCE(ROUND(AVG(${g.totalScore}),1),0)`,
      awaiting: sql<number>`COUNT(*) FILTER(WHERE ${r.status} IN ('completed','morning_submitted') AND ${g.id} IS NULL)`,
      reviewable: sql<number>`COUNT(*) FILTER(WHERE ${r.status}='completed' AND (${g.id} IS NULL OR ${g.isAutoCalculated}=true))`,
      gradedReports: sql<number>`COUNT(*) FILTER(WHERE ${status}='graded')`,
      completed: sql<number>`COUNT(*) FILTER(WHERE ${status}='completed')`,
      morning: sql<number>`COUNT(*) FILTER(WHERE ${status}='morning_submitted')`,
      missing: sql<number>`COUNT(*) FILTER(WHERE ${status}='missing')`,
      onLeave: sql<number>`COUNT(*) FILTER(WHERE ${status}='on_leave')`,
      present: sql<number>`COUNT(${a.checkInAt})`,
      late: sql<number>`COUNT(*) FILTER(WHERE ${a.checkInAt} IS NOT NULL AND ${a.status}='late')`,
      checkedOut: sql<number>`COUNT(${a.checkOutAt})`,
      absent: sql<number>`COUNT(*) FILTER(WHERE ${a.checkInAt} IS NULL AND NOT ${onLeave} AND (COALESCE(jsonb_array_length(${shifts.workingDays}),0)=0 OR ${shifts.workingDays} ? ${weekday}))`,
    })
  ).where(scope)
  const counts = Object.fromEntries(
    Object.entries(raw!).map(([key, value]) => [key, Number(value)])
  ) as Record<
    | "total"
    | "filtered"
    | "graded"
    | "manual"
    | "avg"
    | "awaiting"
    | "reviewable"
    | "gradedReports"
    | "completed"
    | "morning"
    | "missing"
    | "onLeave"
    | "present"
    | "late"
    | "checkedOut"
    | "absent",
    number
  >
  const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 50)),
    totalPages = Math.max(1, Math.ceil(counts.filtered / pageSize)),
    page = Math.min(input.page ?? 1, totalPages)
  const ids = await joins(db.select({ id: p.id }))
    .where(and(scope, filters))
    .orderBy(
      ...(input.recent
        ? [
            sql`GREATEST(${a.checkOutAt},${a.checkInAt}) DESC NULLS LAST`,
            p.employeeCode,
          ]
        : [p.employeeCode])
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize)
  return {
    ids: ids.map((row) => String(row.id)),
    counts,
    pagination: { page, pageSize, totalCount: counts.filtered, totalPages },
  }
}
