import { HTTPException } from "hono/http-exception"
import { dailyDirectory } from "../lib/daily-directory.js"
import { loadEmployeeSnapshots } from "../lib/employee-history.js"
import { calendarDate } from "../lib/validation.js"
import { requestDb } from "../middleware/idempotency.js"
import { enqueueJob, publicJob } from "../lib/jobs.js"
import { createId } from "../lib/id.js"
import { and, inArray, eq, gte, lte, ne } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import {
  type DatabaseTransaction,
  attendanceRecords,
  dailyReports,
  employeeProfiles,
  leaveRequests,
  notifications,
  performanceGrades,
  shifts,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { computeAutoRubricBreakdown } from "../lib/auto-grading.js"
import {
  lockGradeDates,
  syncAutoGradeForEmployeeDate,
} from "../lib/auto-grading-server.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { STAFF_ROLES } from "../lib/permissions.js"
import { computeLetterGrade, getEatDateString } from "../lib/timezone.js"
import {
  type AppBindings,
  type VerifiedSessionContext,
  hasAdminAccess,
  requireRole,
} from "../middleware/auth.js"

async function assertGradeAuthority(
  tx: DatabaseTransaction,
  session: VerifiedSessionContext,
  employeeId: string
) {
  const [actor] = await tx
    .select({
      role: user.role,
      banned: user.banned,
      mustChange: user.mustChangePassword,
      active: employeeProfiles.isActive,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
    })
    .from(user)
    .innerJoin(employeeProfiles, eq(user.id, employeeProfiles.id))
    .where(eq(user.id, session.user.id))
    .limit(1)
    .for("share")
  if (
    !actor ||
    actor.banned ||
    actor.mustChange ||
    !actor.active ||
    actor.role !== session.user.role
  )
    throw new HTTPException(403, {
      message: "Your grading permissions changed. Refresh and try again.",
    })
  const actorHasAdminAccess =
    actor.role === "super_admin" ||
    (actor.role === "supervisor" && Boolean(actor.isAdminDelegate))
  const [target] = await tx
    .select({
      supervisorId: employeeProfiles.supervisorId,
      role: user.role,
      active: employeeProfiles.isActive,
      banned: user.banned,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(user.id, employeeProfiles.id))
    .where(eq(employeeProfiles.id, employeeId))
    .limit(1)
    .for("share")
  if (
    !target ||
    !target.active ||
    target.banned ||
    !["employee", "supervisor"].includes(target.role) ||
    employeeId === session.user.id ||
    (!actorHasAdminAccess &&
      actor.role === "supervisor" &&
      target.supervisorId !== session.user.id)
  )
    throw new HTTPException(403, {
      message: "This employee is outside your grading scope.",
    })
}

const submitGradeSchema = z.object({
  employeeId: z.string().min(1),
  evaluationDate: calendarDate,
  taskCompletionScore: z.coerce.number().int().min(0).max(40),
  workQualityScore: z.coerce.number().int().min(0).max(25),
  timelyReportingScore: z.coerce.number().int().min(0).max(15),
  productivityScore: z.coerce.number().int().min(0).max(10),
  disciplineTeamworkScore: z.coerce.number().int().min(0).max(10),
  remarks: z.string().trim().max(2000).optional().default(""),
})

const dateOnlySchema = z.object({
  evaluationDate: calendarDate,
})

const resetSingleAutoSchema = z.object({
  employeeId: z.string().min(1),
  evaluationDate: calendarDate,
})

export const gradingRoutes = new Hono<AppBindings>()

gradingRoutes.get(
  "/",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    const todayEat = getEatDateString()
    const parsedQuery = z
      .object({
        date: calendarDate.optional(),
        page: z.coerce.number().int().min(1).max(1000000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(50),
        search: z.string().trim().max(100).default(""),
        mode: z.enum(["all", "auto", "override", "ungraded"]).default("all"),
        employee: z.string().max(100).optional(),
      })
      .safeParse(c.req.query())
    if (!parsedQuery.success)
      return c.json({ error: "Invalid grading filters" }, 400)
    const q = parsedQuery.data,
      evaluationDate = q.date ?? todayEat
    const { page, pageSize } = q

    const cached = await cachedQuery(
      {
        key: `grading:pg:v2:${session.user.role}:${hasAdminAccess(session) ? "admin" : "std"}:${session.user.id}:${evaluationDate}:${JSON.stringify(q)}`,
        tags: ["grades", "reports", "attendance", "employees", "leave"],
        ttlSeconds: 120,
      },
      async () => {
        const directory = await dailyDirectory(session, evaluationDate, {
          page,
          pageSize,
          excludeSelf: true,
          teamOnlyForSupervisor: true,
          search: q.search,
          gradeMode: q.mode,
          employeeId: q.employee,
        })
        const pageIds = directory.ids.length ? directory.ids : ["__none__"]
        const [staffRows, attRows, repRows, gradeRows, leaveRows] =
          await Promise.all([
            db
              .select({
                employeeId: employeeProfiles.id,
                employeeCode: employeeProfiles.employeeCode,
                name: user.name,
                image: user.image,
                jobTitle: employeeProfiles.jobTitle,
                requiredDailyMinutes: shifts.requiredDailyMinutes,
              })
              .from(employeeProfiles)
              .innerJoin(user, eq(employeeProfiles.id, user.id))
              .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
              .where(
                and(
                  inArray(employeeProfiles.id, pageIds),
                  ne(employeeProfiles.id, session.profile?.id ?? "__none__")
                )
              )
              .orderBy(employeeProfiles.employeeCode),
            db
              .select()
              .from(attendanceRecords)
              .where(
                and(
                  eq(attendanceRecords.attendanceDate, evaluationDate),
                  inArray(attendanceRecords.employeeId, pageIds)
                )
              ),
            db
              .select()
              .from(dailyReports)
              .where(
                and(
                  eq(dailyReports.reportDate, evaluationDate),
                  inArray(dailyReports.employeeId, pageIds)
                )
              ),
            db
              .select()
              .from(performanceGrades)
              .where(
                and(
                  eq(performanceGrades.evaluationDate, evaluationDate),
                  inArray(performanceGrades.employeeId, pageIds)
                )
              ),
            db
              .select({ employeeId: leaveRequests.employeeId })
              .from(leaveRequests)
              .where(
                and(
                  inArray(leaveRequests.employeeId, pageIds),
                  eq(leaveRequests.status, "approved"),
                  lte(leaveRequests.startDate, evaluationDate),
                  gte(leaveRequests.endDate, evaluationDate)
                )
              ),
          ])

        const attMap = new Map(attRows.map((a) => [a.employeeId, a]))
        const repMap = new Map(repRows.map((r) => [r.employeeId, r]))
        const gradeMap = new Map(gradeRows.map((g) => [g.employeeId, g]))
        const leaveSet = new Set(leaveRows.map((l) => l.employeeId))

        const items = staffRows.map((s) => {
          const att = attMap.get(s.employeeId) ?? null
          const rep = repMap.get(s.employeeId) ?? null
          const grade = gradeMap.get(s.employeeId) ?? null
          const autoPreview = computeAutoRubricBreakdown({
            attendance: att
              ? {
                  status: att.status,
                  checkInAt: att.checkInAt,
                  checkOutAt: att.checkOutAt,
                  lateMinutes: att.lateMinutes,
                  workedMinutes: att.workedMinutes,
                  locationMode: att.checkInLocationMode,
                }
              : null,
            report: rep
              ? {
                  status: rep.status,
                  plannedActivities: rep.plannedActivities,
                  completedActivities: rep.completedActivities,
                  pendingActivities: rep.pendingActivities,
                  challengesAndComments: rep.challengesAndComments,
                  morningSubmittedAt: rep.morningSubmittedAt,
                  eveningSubmittedAt: rep.eveningSubmittedAt,
                }
              : null,
            requiredDailyMinutes:
              att?.employeeSnapshot?.requiredDailyMinutes ??
              grade?.employeeSnapshot?.requiredDailyMinutes ??
              s.requiredDailyMinutes ??
              480,
          })

          return {
            employeeId: s.employeeId,
            employeeCode: s.employeeCode,
            name: s.name,
            image: s.image ?? null,
            jobTitle: s.jobTitle,
            isOnApprovedLeave: leaveSet.has(s.employeeId),
            attendance: att
              ? {
                  status: att.status,
                  checkInAt: att.checkInAt ? att.checkInAt.toISOString() : null,
                  checkOutAt: att.checkOutAt
                    ? att.checkOutAt.toISOString()
                    : null,
                  lateMinutes: att.lateMinutes,
                  workedMinutes: att.workedMinutes,
                }
              : null,
            report: rep
              ? {
                  id: rep.id,
                  status: rep.status,
                  plannedActivities: rep.plannedActivities,
                  completedActivities: rep.completedActivities,
                  pendingActivities: rep.pendingActivities,
                  challengesAndComments: rep.challengesAndComments,
                  attachmentUrls: Array.isArray(rep.attachmentUrls)
                    ? rep.attachmentUrls
                    : [],
                }
              : null,
            existingGrade: grade
              ? {
                  id: grade.id,
                  taskCompletionScore: grade.taskCompletionScore,
                  workQualityScore: grade.workQualityScore,
                  timelyReportingScore: grade.timelyReportingScore,
                  productivityScore: grade.productivityScore,
                  disciplineTeamworkScore: grade.disciplineTeamworkScore,
                  totalScore: grade.totalScore,
                  letterGrade: grade.letterGrade,
                  isAutoCalculated: grade.isAutoCalculated,
                  remarks: grade.remarks,
                }
              : null,
            autoPreview,
          }
        })

        return {
          todayEat,
          evaluationDate,
          pagination: directory.pagination,
          filters: { search: q.search, mode: q.mode },
          summary: {
            totalStaff: directory.counts.total,
            gradedCount: directory.counts.graded,
            manualCount: directory.counts.manual,
            autoCount: directory.counts.graded - directory.counts.manual,
            awaitingGradingCount: directory.counts.reviewable,
            avgScore: directory.counts.avg,
          },
          items,
        }
      }
    )

    return c.json(cached.data)
  }
)

gradingRoutes.post(
  "/",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    if (!session.profile) {
      return c.json(
        { success: false, error: "Evaluator profile not found." },
        400
      )
    }

    const body = await c.req.json().catch(() => null)
    const parsed = submitGradeSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error:
            parsed.error.issues[0]?.message ?? "Invalid grading rubric scores.",
        },
        400
      )
    }

    const targetRows = await db
      .select({
        id: employeeProfiles.id,
        supervisorId: employeeProfiles.supervisorId,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .where(
        and(
          eq(employeeProfiles.id, parsed.data.employeeId),
          inArray(user.role, [...STAFF_ROLES])
        )
      )
      .limit(1)

    const target = targetRows[0]
    if (!target) {
      return c.json(
        { success: false, error: "Employee profile not found." },
        404
      )
    }

    if (target.id === session.profile.id) {
      return c.json(
        {
          success: false,
          error: "Evaluators cannot grade their own performance.",
        },
        400
      )
    }

    if (
      !hasAdminAccess(session) &&
      session.user.role === "supervisor" &&
      target.supervisorId !== session.profile.id
    ) {
      return c.json(
        {
          success: false,
          error:
            "You may only evaluate employees assigned to your supervision.",
        },
        403
      )
    }

    const totalScore =
      parsed.data.taskCompletionScore +
      parsed.data.workQualityScore +
      parsed.data.timelyReportingScore +
      parsed.data.productivityScore +
      parsed.data.disciplineTeamworkScore
    const letterGrade = computeLetterGrade(totalScore)

    const [existingGradeRows, matchingReportRows] = await Promise.all([
      db
        .select({ id: performanceGrades.id })
        .from(performanceGrades)
        .where(
          and(
            eq(performanceGrades.employeeId, target.id),
            eq(performanceGrades.evaluationDate, parsed.data.evaluationDate)
          )
        )
        .limit(1),
      db
        .select({ id: dailyReports.id })
        .from(dailyReports)
        .where(
          and(
            eq(dailyReports.employeeId, target.id),
            eq(dailyReports.reportDate, parsed.data.evaluationDate)
          )
        )
        .limit(1),
    ])

    const gradeId = existingGradeRows[0]?.id ?? createId()
    const dailyReportId = matchingReportRows[0]?.id ?? null

    await db.transaction(async (tx) => {
      await assertGradeAuthority(tx, session, target.id)
      await lockGradeDates(tx, [target.id], parsed.data.evaluationDate)
      const [history] = await tx
        .select({ snapshot: attendanceRecords.employeeSnapshot })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.employeeId, target.id),
            eq(attendanceRecords.attendanceDate, parsed.data.evaluationDate)
          )
        )
        .limit(1)
      const snapshot =
        history?.snapshot ??
        (await loadEmployeeSnapshots(tx, [target.id])).get(target.id)
      const [persisted] = await tx
        .insert(performanceGrades)
        .values({
          id: gradeId,
          employeeId: target.id,
          evaluatorId: session.profile!.id,
          dailyReportId,
          evaluationDate: parsed.data.evaluationDate,
          employeeSnapshot: snapshot,
          taskCompletionScore: parsed.data.taskCompletionScore,
          workQualityScore: parsed.data.workQualityScore,
          timelyReportingScore: parsed.data.timelyReportingScore,
          productivityScore: parsed.data.productivityScore,
          disciplineTeamworkScore: parsed.data.disciplineTeamworkScore,
          totalScore,
          letterGrade,
          isAutoCalculated: false,
          remarks: parsed.data.remarks || null,
        })
        .onConflictDoUpdate({
          target: [
            performanceGrades.employeeId,
            performanceGrades.evaluationDate,
          ],
          set: {
            evaluatorId: session.profile!.id,
            dailyReportId,
            taskCompletionScore: parsed.data.taskCompletionScore,
            workQualityScore: parsed.data.workQualityScore,
            timelyReportingScore: parsed.data.timelyReportingScore,
            productivityScore: parsed.data.productivityScore,
            disciplineTeamworkScore: parsed.data.disciplineTeamworkScore,
            totalScore,
            letterGrade,
            isAutoCalculated: false,
            remarks: parsed.data.remarks || null,
          },
        })
        .returning({ id: performanceGrades.id })
      if (dailyReportId) {
        await tx
          .update(dailyReports)
          .set({ status: "graded" })
          .where(eq(dailyReports.id, dailyReportId))
      }

      await tx.insert(notifications).values({
        id: createId(),
        recipientUserId: target.id,
        title: `Performance Grade Posted (${letterGrade})`,
        message: `Your evaluation for ${parsed.data.evaluationDate} scored ${totalScore}/100 (${letterGrade}).`,
        type: "grade_posted",
        href: "/reports/daily",
        isRead: false,
      })

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "grade.submit",
        entityType: "performance_grade",
        entityId: persisted!.id,
        metadata: {
          employeeId: target.id,
          evaluationDate: parsed.data.evaluationDate,
          totalScore,
          letterGrade,
        },
        ipAddress: session.ipAddress,
      })
    })

    await invalidateCacheTags("grades", "reports", "notifications", "rankings")
    return c.json({ success: true, data: { totalScore, letterGrade } })
  }
)

gradingRoutes.post(
  "/recalculate",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const session = c.get("sessionContext")!
    const body = await c.req.json().catch(() => null)
    const parsed = dateOnlySchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ success: false, error: "Invalid evaluation date." }, 400)
    }

    const job = await enqueueJob({
      kind: "grading",
      requestedBy: session.user.id,
      dedupeKey: `grading:${session.user.id}:${parsed.data.evaluationDate}`,
      payload: { evaluationDate: parsed.data.evaluationDate },
    })
    return c.json({ success: true, data: { job: publicJob(job) } }, 202)
  }
)

gradingRoutes.post(
  "/reset",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    const body = await c.req.json().catch(() => null)
    const parsed = resetSingleAutoSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        { success: false, error: "Invalid auto-grade request." },
        400
      )
    }

    const targetRows = await db
      .select({
        id: employeeProfiles.id,
        supervisorId: employeeProfiles.supervisorId,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .where(
        and(
          eq(employeeProfiles.id, parsed.data.employeeId),
          inArray(user.role, [...STAFF_ROLES])
        )
      )
      .limit(1)

    const target = targetRows[0]
    if (!target) {
      return c.json(
        { success: false, error: "Employee profile not found." },
        404
      )
    }

    if (target.id === session.profile?.id) {
      return c.json(
        {
          success: false,
          error: "Evaluators cannot reset their own performance grade.",
        },
        400
      )
    }

    if (
      !hasAdminAccess(session) &&
      session.user.role === "supervisor" &&
      target.supervisorId !== session.profile?.id
    ) {
      return c.json(
        {
          success: false,
          error: "You may only manage grades for your assigned team.",
        },
        403
      )
    }

    const res = await db.transaction(async (tx) => {
      await assertGradeAuthority(tx, session, parsed.data.employeeId)
      const outcome = await syncAutoGradeForEmployeeDate(
        parsed.data.employeeId,
        parsed.data.evaluationDate,
        { forceOverwriteManual: true }
      )

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "grade.resetAuto",
        entityType: "performance_grade",
        entityId: parsed.data.employeeId,
        metadata: { evaluationDate: parsed.data.evaluationDate, ...outcome },
        ipAddress: session.ipAddress,
      })

      return outcome
    })
    await invalidateCacheTags("grades", "reports", "rankings")
    return c.json({
      success: true,
      data: {
        status: res.status,
        totalScore: res.totalScore ?? 0,
        letterGrade: res.letterGrade ?? "F",
      },
    })
  }
)
