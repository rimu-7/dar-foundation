import { and, desc, eq, gte, inArray, lte, or, sql, ilike } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import { enqueueJob, publicJob } from "../lib/jobs.js"
import {
  attendanceRecords,
  dailyReports,
  db,
  departments,
  employeeProfiles,
  performanceGrades,
  user,
} from "../db/index.js"
import { cachedQuery } from "../lib/cache.js"
import { buildScopedProfileCondition } from "../lib/scoping.js"
import {
  formatCheckInLocationLabel,
  getEatDateString,
  getEatMonthRange,
  getEatWeekRange,
} from "../lib/timezone.js"
import { type AppBindings, requireRole } from "../middleware/auth.js"

export const analyticsRoutes = new Hono<AppBindings>()

analyticsRoutes.get(
  "/directory",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const session = c.get("sessionContext")!
    const search = (c.req.query("search") ?? "").slice(0, 100)
    const selected = c.req.query("selected") ?? "all"
    const supervisor = c.req.query("supervisor") ?? "all"
    const supervisorsOnly = c.req.query("kind") === "supervisors"
    const scope = supervisorsOnly
      ? and(
          eq(employeeProfiles.isActive, true),
          eq(user.banned, false),
          inArray(user.role, ["supervisor", "super_admin"])
        )
      : buildScopedProfileCondition(session)
    if (supervisorsOnly && session.user.role !== "super_admin")
      return c.json({ items: [] })
    const items = await db
      .select({
        profileId: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        name: user.name,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(user.id, employeeProfiles.id))
      .where(
        and(
          scope,
          !supervisorsOnly &&
            session.user.role === "super_admin" &&
            supervisor !== "all"
            ? or(
                eq(employeeProfiles.supervisorId, supervisor),
                eq(employeeProfiles.id, supervisor)
              )
            : undefined,
          or(
            ilike(user.name, `%${search}%`),
            ilike(employeeProfiles.employeeCode, `%${search}%`),
            eq(employeeProfiles.id, selected)
          )
        )
      )
      .orderBy(
        desc(eq(employeeProfiles.id, selected)),
        user.name,
        employeeProfiles.id
      )
      .limit(50)
    return c.json({ items })
  }
)

analyticsRoutes.get(
  "/",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const session = c.get("sessionContext")!
    const q = c.req.query()
    if (q.date && !z.string().date().safeParse(q.date).success)
      return c.json({ error: "Invalid date" }, 400)
    const todayEat = getEatDateString()
    const period =
      q.period === "daily" || q.period === "weekly" || q.period === "monthly"
        ? q.period
        : "monthly"
    const pageSize = Math.max(
      1,
      Math.min(100, Math.floor(Number(q.pageSize) || 20))
    )
    const pages = ["attendancePage", "reportPage", "gradePage"].map((key) =>
      Math.max(1, Math.min(1000000, Math.floor(Number(q[key]) || 1)))
    )
    const refDate =
      q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : todayEat
    const supervisorId =
      session.user.role === "super_admin"
        ? (q.supervisorId ?? q.supervisor ?? "all").trim()
        : (session.profile?.id ?? "all")
    const employeeId = (q.employeeId ?? q.employee ?? "all").trim()

    const range =
      period === "daily"
        ? { start: refDate, end: refDate }
        : period === "weekly"
          ? getEatWeekRange(refDate)
          : getEatMonthRange(refDate)

    const cached = await cachedQuery(
      {
        key: `analytics:pg:v2:${session.user.role}:${session.user.id}:p=${period}:d=${refDate}:sup=${supervisorId}:emp=${employeeId}:pages=${pages.join("-")}:size=${pageSize}:directory=${q.directorySearch?.slice(0, 100) ?? ""}`,
        tags: ["attendance", "reports", "grades", "employees"],
        ttlSeconds: 300,
      },
      async () => {
        const scopedCondition = buildScopedProfileCondition(session)
        const [supervisors, staffRows] = await Promise.all([
          session.user.role === "super_admin"
            ? db
                .select({
                  id: employeeProfiles.id,
                  employeeCode: employeeProfiles.employeeCode,
                  name: user.name,
                })
                .from(employeeProfiles)
                .innerJoin(user, eq(employeeProfiles.id, user.id))
                .where(
                  and(
                    eq(employeeProfiles.isActive, true),
                    eq(user.banned, false),
                    or(
                      eq(user.role, "supervisor"),
                      eq(user.role, "super_admin")
                    )
                  )
                )
                .orderBy(user.name)
                .limit(50)
            : Promise.resolve([]),
          db
            .select({
              id: employeeProfiles.id,
              employeeCode: employeeProfiles.employeeCode,
              name: user.name,
              supervisorId: employeeProfiles.supervisorId,
              departmentName: departments.name,
            })
            .from(employeeProfiles)
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .leftJoin(
              departments,
              eq(employeeProfiles.departmentId, departments.id)
            )
            .where(
              and(
                scopedCondition,
                q.directorySearch
                  ? or(
                      ilike(user.name, `%${q.directorySearch.slice(0, 100)}%`),
                      ilike(
                        employeeProfiles.employeeCode,
                        `%${q.directorySearch.slice(0, 100)}%`
                      )
                    )
                  : undefined
              )
            )
            .orderBy(
              desc(eq(employeeProfiles.id, employeeId)),
              employeeProfiles.employeeCode
            )
            .limit(50),
        ])

        const targetCondition = and(
          scopedCondition,
          supervisorId !== "all"
            ? or(
                eq(employeeProfiles.supervisorId, supervisorId),
                eq(employeeProfiles.id, supervisorId)
              )
            : undefined,
          employeeId !== "all" ? eq(employeeProfiles.id, employeeId) : undefined
        )
        const targetIds = db
          .select({ id: employeeProfiles.id })
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .where(targetCondition)
        const attCondition = and(
          inArray(attendanceRecords.employeeId, targetIds),
          gte(attendanceRecords.attendanceDate, range.start),
          lte(attendanceRecords.attendanceDate, range.end)
        )
        const repCondition = and(
          inArray(dailyReports.employeeId, targetIds),
          gte(dailyReports.reportDate, range.start),
          lte(dailyReports.reportDate, range.end)
        )
        const gradeCondition = and(
          inArray(performanceGrades.employeeId, targetIds),
          gte(performanceGrades.evaluationDate, range.start),
          lte(performanceGrades.evaluationDate, range.end)
        )
        const [empStats, attStats, repStats, gradeStats] = await Promise.all([
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(employeeProfiles)
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .where(targetCondition),
          db
            .select({
              count: sql<number>`count(*)::int`,
              late: sql<number>`count(*) FILTER (WHERE ${attendanceRecords.status} = 'late')::int`,
              worked: sql<number>`COALESCE(sum(${attendanceRecords.workedMinutes}),0)::int`,
            })
            .from(attendanceRecords)
            .where(attCondition),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(dailyReports)
            .where(repCondition),
          db
            .select({
              count: sql<number>`count(*)::int`,
              average: sql<string>`COALESCE(round(avg(${performanceGrades.totalScore}),1),0)`,
            })
            .from(performanceGrades)
            .where(gradeCondition),
        ])
        const totals = [
          attStats[0]!.count,
          repStats[0]!.count,
          gradeStats[0]!.count,
        ]
        const pagination = totals.map((totalCount, index) => {
          const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
          return {
            page: Math.min(pages[index]!, totalPages),
            pageSize,
            totalCount,
            totalPages,
          }
        })
        const [attPage, repPage, gradePage] = pagination
        const [attendanceRows, reportRows, evaluationRows] = await Promise.all([
          db
            .select({
              record: attendanceRecords,
              name: user.name,
              code: employeeProfiles.employeeCode,
            })
            .from(attendanceRecords)
            .innerJoin(
              employeeProfiles,
              eq(attendanceRecords.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(user.id, employeeProfiles.id))
            .where(attCondition)
            .orderBy(
              desc(attendanceRecords.attendanceDate),
              attendanceRecords.id
            )
            .limit(pageSize)
            .offset((attPage!.page - 1) * pageSize),
          db
            .select({
              record: dailyReports,
              name: user.name,
              code: employeeProfiles.employeeCode,
            })
            .from(dailyReports)
            .innerJoin(
              employeeProfiles,
              eq(dailyReports.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(user.id, employeeProfiles.id))
            .where(repCondition)
            .orderBy(desc(dailyReports.reportDate), dailyReports.id)
            .limit(pageSize)
            .offset((repPage!.page - 1) * pageSize),
          db
            .select({
              record: performanceGrades,
              name: user.name,
              code: employeeProfiles.employeeCode,
            })
            .from(performanceGrades)
            .innerJoin(
              employeeProfiles,
              eq(performanceGrades.employeeId, employeeProfiles.id)
            )
            .innerJoin(user, eq(user.id, employeeProfiles.id))
            .where(gradeCondition)
            .orderBy(
              desc(performanceGrades.evaluationDate),
              performanceGrades.id
            )
            .limit(pageSize)
            .offset((gradePage!.page - 1) * pageSize),
        ])
        const empById = new Map(
          [...attendanceRows, ...reportRows, ...evaluationRows].map((row) => [
            row.record.employeeId,
            { name: row.name, employeeCode: row.code },
          ])
        )
        const attRows = attendanceRows.map((row) => row.record)
        const repRows = reportRows.map((row) => row.record)
        const gradeRows = evaluationRows.map((row) => row.record)
        return {
          period,
          refDate,
          range,
          summary: {
            employeeCount: empStats[0]!.count,
            attendanceCount: attStats[0]!.count,
            lateCount: attStats[0]!.late,
            totalWorkedMinutes: attStats[0]!.worked,
            reportsCount: repStats[0]!.count,
            gradesCount: gradeStats[0]!.count,
            avgScore: Number(gradeStats[0]!.average),
          },
          attendanceLogs: attRows.map((a) => {
            const emp = empById.get(a.employeeId)
            return {
              id: a.id,
              employeeId: a.employeeId,
              employeeCode: emp?.employeeCode ?? "",
              employeeName: emp?.name ?? "",
              attendanceDate: a.attendanceDate,
              checkInAt: a.checkInAt ? a.checkInAt.toISOString() : null,
              checkOutAt: a.checkOutAt ? a.checkOutAt.toISOString() : null,
              status: a.status,
              lateMinutes: a.lateMinutes,
              workedMinutes: a.workedMinutes,
              locationLabel: formatCheckInLocationLabel({
                lat: a.checkInLat,
                lng: a.checkInLng,
                accuracy: a.checkInAccuracy,
                manualLocation: a.checkInManualLocation,
              }),
            }
          }),
          dailyReports: repRows.map((r) => {
            const emp = empById.get(r.employeeId)
            return {
              id: r.id,
              employeeId: r.employeeId,
              employeeCode: emp?.employeeCode ?? "",
              employeeName: emp?.name ?? "",
              reportDate: r.reportDate,
              morningWorkLocation: r.morningWorkLocation,
              plannedActivities: r.plannedActivities,
              completedActivities: r.completedActivities,
              pendingActivities: r.pendingActivities,
              challengesAndComments: r.challengesAndComments,
              status: r.status,
            }
          }),
          performanceGrades: gradeRows.map((g) => {
            const emp = empById.get(g.employeeId)
            return {
              id: g.id,
              employeeId: g.employeeId,
              employeeCode: emp?.employeeCode ?? "",
              employeeName: emp?.name ?? "",
              evaluationDate: g.evaluationDate,
              taskCompletionScore: g.taskCompletionScore,
              workQualityScore: g.workQualityScore,
              timelyReportingScore: g.timelyReportingScore,
              productivityScore: g.productivityScore,
              disciplineTeamworkScore: g.disciplineTeamworkScore,
              totalScore: g.totalScore,
              letterGrade: g.letterGrade,
              isAutoCalculated: g.isAutoCalculated,
              remarks: g.remarks,
            }
          }),
          pagination: {
            attendance: attPage!,
            reports: repPage!,
            grades: gradePage!,
          },
          supervisors,
          employees: staffRows,
        }
      }
    )

    return c.json(cached.data)
  }
)

analyticsRoutes.post(
  "/exports",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const session = c.get("sessionContext")!
    const parsed = z
      .object({
        period: z.enum(["daily", "weekly", "monthly"]),
        date: z.string().date(),
        supervisorId: z.string().max(36).optional(),
        employeeId: z.string().max(36).optional(),
      })
      .safeParse(await c.req.json().catch(() => null))
    if (!parsed.success)
      return c.json({ error: "Invalid export period or scope" }, 400)
    const job = await enqueueJob({
      kind: "analytics_export",
      requestedBy: session.user.id,
      dedupeKey: `export:${session.user.id}:${parsed.data.period}:${parsed.data.date}:${parsed.data.supervisorId ?? "all"}:${parsed.data.employeeId ?? "all"}`,
      payload: parsed.data,
    })
    return c.json({ success: true, data: { job: publicJob(job) } }, 202)
  }
)
