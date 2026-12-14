import { calendarDate, safeHttpsUrl } from "../lib/validation.js"
import { HTTPException } from "hono/http-exception"
import { assertStaff } from "../lib/locations.js"
import { dailyDirectory } from "../lib/daily-directory.js"
import { createId } from "../lib/id.js"
import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"
import {
  attendanceRecords,
  dailyReports,
  db,
  employeeProfiles,
  leaveRequests,
  notifications,
  performanceGrades,
  shifts,
  taskAssignments,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { enqueueEmployeeGrade } from "../lib/jobs.js"
import {
  lockGradeDates,
  syncAutoGradeForEmployeeDate,
} from "../lib/auto-grading-server.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import {
  formatCheckInLocationLabel,
  getEatDateString,
} from "../lib/timezone.js"
import {
  type AppBindings,
  requireAuth,
  requireStaff,
} from "../middleware/auth.js"

const morningReportSchema = z.object({
  expectedReportDate: calendarDate.optional(),
  plannedActivities: z
    .string()
    .trim()
    .min(5, "Please describe your morning planned activities (min 5 chars)")
    .max(3000),
  morningWorkLocation: z.string().trim().max(255).optional().default(""),
})

const eveningReportSchema = z.object({
  expectedReportDate: calendarDate.optional(),
  completedActivities: z
    .string()
    .trim()
    .min(5, "Please describe your completed activities (min 5 chars)")
    .max(3000),
  pendingActivities: z
    .string()
    .trim()
    .min(2, "Please enter pending activities (or 'None')")
    .max(2000),
  challengesAndComments: z.string().trim().max(2000).optional().default(""),
  attachmentUrls: z.array(safeHttpsUrl).max(3).optional().default([]),
})

export const reportRoutes = new Hono<AppBindings>()

reportRoutes.get("/daily", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const q = c.req.query()
  const todayEat = getEatDateString()
  const reportDate =
    q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : todayEat
  const statusFilter = (q.status ?? "all").trim()
  const search = (q.search ?? q.q ?? "").trim()
  const page = Math.max(1, Number(q.page) || 1)
  const rawPageSize = Number(q.pageSize) || 10
  const pageSize = [10, 20, 50].includes(rawPageSize) ? rawPageSize : 10

  const cached = await cachedQuery(
    {
      key: `reports:daily:pg:v3:${session.user.role}:${session.user.id}:d=${reportDate}:s=${statusFilter}:q=${search.toLowerCase()}:p=${page}:sz=${pageSize}`,
      tags: ["reports", "attendance", "grades", "employees", "leave", "tasks"],
      ttlSeconds: 120,
    },
    async () => {
      const supProfile = alias(employeeProfiles, "sup_profile")
      const supUser = alias(user, "sup_user")

      const [myTodayRepRows, myTodayAttRows, myTodayLeaveRows, myActiveTasks] =
        session.user.role !== "super_admin" && session.profile
          ? await Promise.all([
              db
                .select()
                .from(dailyReports)
                .where(
                  and(
                    eq(dailyReports.employeeId, session.profile.id),
                    eq(dailyReports.reportDate, todayEat)
                  )
                )
                .limit(1),
              db
                .select()
                .from(attendanceRecords)
                .where(
                  and(
                    eq(attendanceRecords.employeeId, session.profile.id),
                    eq(attendanceRecords.attendanceDate, todayEat)
                  )
                )
                .limit(1),
              db
                .select({ id: leaveRequests.id })
                .from(leaveRequests)
                .where(
                  and(
                    eq(leaveRequests.employeeId, session.profile.id),
                    eq(leaveRequests.status, "approved"),
                    lte(leaveRequests.startDate, todayEat),
                    gte(leaveRequests.endDate, todayEat)
                  )
                )
                .limit(1),
              db
                .select({
                  id: taskAssignments.id,
                  title: taskAssignments.title,
                  priority: taskAssignments.priority,
                  dueDate: taskAssignments.dueDate,
                })
                .from(taskAssignments)
                .where(
                  and(
                    eq(taskAssignments.recipientId, session.user.id),
                    inArray(taskAssignments.status, ["pending", "in_progress"])
                  )
                )
                .orderBy(desc(taskAssignments.createdAt))
                .limit(10),
            ])
          : [[], [], [], []]

      const directory = await dailyDirectory(session, reportDate, {
        page,
        pageSize,
        search,
        status: statusFilter,
      })
      const pageIds = directory.ids.length ? directory.ids : ["__none__"]
      const [staffRows, dateRepRows, dateGradeRows, dateLeaveRows] =
        await Promise.all([
          db
            .select({
              id: employeeProfiles.id,
              employeeCode: employeeProfiles.employeeCode,
              name: user.name,
              image: user.image,
              jobTitle: employeeProfiles.jobTitle,
              supervisorName: supUser.name,
            })
            .from(employeeProfiles)
            .innerJoin(user, eq(employeeProfiles.id, user.id))
            .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
            .leftJoin(
              supProfile,
              eq(employeeProfiles.supervisorId, supProfile.id)
            )
            .leftJoin(supUser, eq(supProfile.id, supUser.id))
            .where(inArray(employeeProfiles.id, pageIds))
            .orderBy(employeeProfiles.employeeCode),
          db
            .select()
            .from(dailyReports)
            .where(
              and(
                eq(dailyReports.reportDate, reportDate),
                inArray(dailyReports.employeeId, pageIds)
              )
            ),
          db
            .select()
            .from(performanceGrades)
            .where(
              and(
                eq(performanceGrades.evaluationDate, reportDate),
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
                lte(leaveRequests.startDate, reportDate),
                gte(leaveRequests.endDate, reportDate)
              )
            ),
        ])

      const repMap = new Map(dateRepRows.map((r) => [r.employeeId, r]))
      const gradeMap = new Map(dateGradeRows.map((g) => [g.employeeId, g]))
      const leaveSet = new Set(dateLeaveRows.map((l) => l.employeeId))

      const allEntries = staffRows.map((s) => {
        const rep = repMap.get(s.id)
        const grade = gradeMap.get(s.id)
        const isOnApprovedLeave = leaveSet.has(s.id)
        const derivedStatus =
          rep?.status ?? (isOnApprovedLeave ? "on_leave" : "missing")

        return {
          employeeId: s.id,
          employeeCode: s.employeeCode,
          employeeName: s.name,
          employeeImage: s.image ?? null,
          jobTitle: s.jobTitle,
          supervisorName: s.supervisorName ?? "Executive / Direct",
          reportId: rep?.id ?? null,
          reportDate,
          status: derivedStatus,
          isOnApprovedLeave,
          plannedActivities: rep?.plannedActivities ?? null,
          morningWorkLocation: rep?.morningWorkLocation ?? null,
          morningSubmittedAt: rep?.morningSubmittedAt
            ? rep.morningSubmittedAt.toISOString()
            : null,
          completedActivities: rep?.completedActivities ?? null,
          pendingActivities: rep?.pendingActivities ?? null,
          challengesAndComments: rep?.challengesAndComments ?? null,
          eveningSubmittedAt: rep?.eveningSubmittedAt
            ? rep.eveningSubmittedAt.toISOString()
            : null,
          updatedAt: rep?.updatedAt ? rep.updatedAt.toISOString() : null,
          isEdited: Boolean(
            rep &&
              (rep.eveningSubmittedAt || rep.morningSubmittedAt) &&
              rep.updatedAt.getTime() -
                (rep.eveningSubmittedAt ?? rep.morningSubmittedAt)!.getTime() >
                5000
          ),
          attachmentUrls: Array.isArray(rep?.attachmentUrls)
            ? rep.attachmentUrls
            : [],
          totalScore: grade?.totalScore ?? null,
          letterGrade: grade?.letterGrade ?? null,
          isAutoCalculated: grade?.isAutoCalculated ?? null,
        }
      })

      const pagedEntries = allEntries
      const { totalCount, totalPages, page: safePage } = directory.pagination

      const myAtt = myTodayAttRows[0]
      const myRep = myTodayRepRows[0]
      const autoGpsLocation = myAtt
        ? formatCheckInLocationLabel({
            lat: myAtt.checkInLat,
            lng: myAtt.checkInLng,
            accuracy: myAtt.checkInAccuracy,
            manualLocation: myAtt.checkInManualLocation,
          })
        : ""

      return {
        todayEat,
        reportDate,
        statusFilter,
        filters: {
          reportDate,
          status: statusFilter,
          search,
        },
        hasCheckedInToday: Boolean(myAtt?.checkInAt),
        isOnApprovedLeaveToday: myTodayLeaveRows.length > 0,
        autoGpsLocation,
        suggestedLocation: autoGpsLocation,
        myTodayReport: myRep
          ? {
              status: myRep.status,
              plannedActivities: myRep.plannedActivities,
              morningWorkLocation: myRep.morningWorkLocation,
              morningSubmittedAt: myRep.morningSubmittedAt
                ? myRep.morningSubmittedAt.toISOString()
                : null,
              completedActivities: myRep.completedActivities,
              pendingActivities: myRep.pendingActivities,
              challengesAndComments: myRep.challengesAndComments,
              eveningSubmittedAt: myRep.eveningSubmittedAt
                ? myRep.eveningSubmittedAt.toISOString()
                : null,
              attachmentUrls: Array.isArray(myRep.attachmentUrls)
                ? myRep.attachmentUrls
                : [],
            }
          : null,
        activeTasks: myActiveTasks.map((t) => ({
          ...t,
          isOverdue: Boolean(t.dueDate && t.dueDate < todayEat),
        })),
        summary: {
          gradedCount: directory.counts.gradedReports,
          completedCount: directory.counts.completed,
          morningCount: directory.counts.morning,
          missingCount: directory.counts.missing,
          onLeaveCount: directory.counts.onLeave,
          totalDirectoryCount: directory.counts.total,
        },
        entries: pagedEntries,
        pagination: {
          page: safePage,
          pageSize,
          totalCount,
          totalPages,
          totalDirectoryCount: directory.counts.total,
        },
      }
    }
  )

  return c.json(cached.data)
})

reportRoutes.post("/daily/morning", requireStaff(), async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = morningReportSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid morning report.",
      },
      400
    )
  }

  const now = new Date()
  const reportDate = getEatDateString(now)
  if (
    parsed.data.expectedReportDate &&
    parsed.data.expectedReportDate !== reportDate
  )
    return c.json(
      {
        success: false,
        code: "REPORT_DATE_CHANGED",
        error:
          "The office date has changed. Keep your draft and resolve the previous day's report with your supervisor.",
      },
      409
    )

  const [existingReports, todayAttendance] = await Promise.all([
    db
      .select({
        id: dailyReports.id,
        status: dailyReports.status,
        morningSubmittedAt: dailyReports.morningSubmittedAt,
        eveningSubmittedAt: dailyReports.eveningSubmittedAt,
      })
      .from(dailyReports)
      .where(
        and(
          eq(dailyReports.employeeId, session.profile.id),
          eq(dailyReports.reportDate, reportDate)
        )
      )
      .limit(1),
    db
      .select({
        id: attendanceRecords.id,
        checkInAt: attendanceRecords.checkInAt,
        checkInLat: attendanceRecords.checkInLat,
        checkInLng: attendanceRecords.checkInLng,
        checkInAccuracy: attendanceRecords.checkInAccuracy,
        checkInManualLocation: attendanceRecords.checkInManualLocation,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, session.profile.id),
          eq(attendanceRecords.attendanceDate, reportDate)
        )
      )
      .limit(1),
  ])

  const attendance = todayAttendance[0]
  if (!attendance?.checkInAt) {
    return c.json(
      {
        success: false,
        error:
          "Complete Morning Check-In with GPS before submitting your daily report.",
      },
      400
    )
  }

  const existing = existingReports[0]
  if (existing?.status === "graded") {
    return c.json(
      {
        success: false,
        error: "Today's daily report has already been graded and locked.",
      },
      409
    )
  }

  const reportId = existing?.id ?? createId()
  const autoLocation = formatCheckInLocationLabel({
    lat: attendance.checkInLat,
    lng: attendance.checkInLng,
    accuracy: attendance.checkInAccuracy,
    manualLocation: attendance.checkInManualLocation,
  })
  const finalLocation =
    parsed.data.morningWorkLocation &&
    parsed.data.morningWorkLocation.trim().length > 0 &&
    autoLocation === "Checked-In Work Location"
      ? parsed.data.morningWorkLocation.trim()
      : autoLocation

  const saved = await db.transaction(async (tx) => {
    await assertStaff(tx, session.user.id)
    await lockGradeDates(tx, [session.profile!.id], reportDate)
    const [manual] = await tx
      .select({ id: performanceGrades.id })
      .from(performanceGrades)
      .where(
        and(
          eq(performanceGrades.employeeId, session.user.id),
          eq(performanceGrades.evaluationDate, reportDate),
          eq(performanceGrades.isAutoCalculated, false)
        )
      )
      .limit(1)
    if (manual)
      throw new HTTPException(409, {
        message:
          "A supervisor has finalized this report. Request a review before editing.",
      })
    const rows = await tx
      .insert(dailyReports)
      .values({
        id: reportId,
        employeeId: session.profile!.id,
        attendanceId: attendance.id,
        reportDate,
        plannedActivities: parsed.data.plannedActivities,
        morningWorkLocation: finalLocation,
        morningSubmittedAt: now,
        status: "morning_submitted",
      })
      .onConflictDoUpdate({
        target: [dailyReports.employeeId, dailyReports.reportDate],
        set: {
          attendanceId: attendance.id,
          plannedActivities: parsed.data.plannedActivities,
          morningWorkLocation: finalLocation,
          morningSubmittedAt: sql`COALESCE(${dailyReports.morningSubmittedAt}, ${now.toISOString()}::timestamptz)`,
          updatedAt: now,
          status: sql`CASE WHEN ${dailyReports.eveningSubmittedAt} IS NOT NULL THEN 'completed' ELSE 'morning_submitted' END`,
        },
        setWhere: ne(dailyReports.status, "graded"),
      })
      .returning({ id: dailyReports.id })
    if (!rows.length) return rows
    const isMorningEdit = Boolean(existing?.morningSubmittedAt)
    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: isMorningEdit ? "report.editMorning" : "report.submitMorning",
      entityType: "daily_report",
      entityId: rows[0]!.id,
      metadata: {
        reportDate,
        morningWorkLocation: finalLocation,
        isEdit: isMorningEdit,
      },
      ipAddress: session.ipAddress,
    })
    await enqueueEmployeeGrade(session.profile!.id, reportDate)

    return rows
  })
  if (!saved.length)
    return c.json(
      { success: false, error: "Today's report is already graded and locked." },
      409
    )

  await syncAutoGradeForEmployeeDate(session.profile.id, reportDate).catch(
    (err) => console.error("[reports] morning auto-grade sync failed:", err)
  )

  await invalidateCacheTags("reports", "grades", "rankings")
  return c.json({ success: true, data: { id: saved[0]!.id, reportDate } })
})

reportRoutes.post("/daily/evening", requireStaff(), async (c) => {
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = eveningReportSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid evening report.",
      },
      400
    )
  }

  const now = new Date()
  const reportDate = getEatDateString(now)
  if (
    parsed.data.expectedReportDate &&
    parsed.data.expectedReportDate !== reportDate
  )
    return c.json(
      {
        success: false,
        code: "REPORT_DATE_CHANGED",
        error:
          "The office date has changed. Keep your draft and resolve the previous day's report with your supervisor.",
      },
      409
    )

  const [existingReports, todayAttendance] = await Promise.all([
    db
      .select({
        id: dailyReports.id,
        status: dailyReports.status,
        eveningSubmittedAt: dailyReports.eveningSubmittedAt,
      })
      .from(dailyReports)
      .where(
        and(
          eq(dailyReports.employeeId, session.profile.id),
          eq(dailyReports.reportDate, reportDate)
        )
      )
      .limit(1),
    db
      .select({
        id: attendanceRecords.id,
        checkInAt: attendanceRecords.checkInAt,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, session.profile.id),
          eq(attendanceRecords.attendanceDate, reportDate)
        )
      )
      .limit(1),
  ])

  const attendance = todayAttendance[0]
  if (!attendance?.checkInAt) {
    return c.json(
      {
        success: false,
        error:
          "Complete Morning Check-In with GPS before submitting your daily report.",
      },
      400
    )
  }

  const existing = existingReports[0]
  if (existing?.status === "graded") {
    return c.json(
      {
        success: false,
        error: "Today's daily report has already been graded and locked.",
      },
      409
    )
  }

  const reportId = existing?.id ?? createId()

  const saved = await db.transaction(async (tx) => {
    await assertStaff(tx, session.user.id)
    await lockGradeDates(tx, [session.profile!.id], reportDate)
    const [manual] = await tx
      .select({ id: performanceGrades.id })
      .from(performanceGrades)
      .where(
        and(
          eq(performanceGrades.employeeId, session.user.id),
          eq(performanceGrades.evaluationDate, reportDate),
          eq(performanceGrades.isAutoCalculated, false)
        )
      )
      .limit(1)
    if (manual)
      throw new HTTPException(409, {
        message:
          "A supervisor has finalized this report. Request a review before editing.",
      })
    const rows = await tx
      .insert(dailyReports)
      .values({
        id: reportId,
        employeeId: session.profile!.id,
        attendanceId: attendance.id,
        reportDate,
        completedActivities: parsed.data.completedActivities,
        pendingActivities: parsed.data.pendingActivities,
        challengesAndComments: parsed.data.challengesAndComments || null,
        attachmentUrls: parsed.data.attachmentUrls,
        eveningSubmittedAt: now,
        status: "completed",
      })
      .onConflictDoUpdate({
        target: [dailyReports.employeeId, dailyReports.reportDate],
        set: {
          attendanceId: attendance.id,
          completedActivities: parsed.data.completedActivities,
          pendingActivities: parsed.data.pendingActivities,
          challengesAndComments: parsed.data.challengesAndComments || null,
          attachmentUrls: parsed.data.attachmentUrls,
          eveningSubmittedAt: sql`COALESCE(${dailyReports.eveningSubmittedAt}, ${now.toISOString()}::timestamptz)`,
          updatedAt: now,
          status: "completed",
        },
        setWhere: ne(dailyReports.status, "graded"),
      })
      .returning({ id: dailyReports.id })
    if (!rows.length) return rows
    const isEveningEdit = Boolean(existing?.eveningSubmittedAt)
    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: isEveningEdit ? "report.editEvening" : "report.submitEvening",
      entityType: "daily_report",
      entityId: rows[0]!.id,
      metadata: { reportDate, isEdit: isEveningEdit },
      ipAddress: session.ipAddress,
    })
    await enqueueEmployeeGrade(session.profile!.id, reportDate)
    if (!isEveningEdit && session.profile!.supervisorId)
      await tx.insert(notifications).values({
        id: createId(),
        recipientUserId: session.profile!.supervisorId,
        title: `Evening Report Submitted (${session.profile!.employeeCode})`,
        message: `${session.user.name} submitted their Evening Completion Report for ${reportDate}.`,
        type: "report_submitted",
        href: "/grading",
        isRead: false,
      })
    return rows
  })
  if (!saved.length)
    return c.json(
      { success: false, error: "Today's report is already graded and locked." },
      409
    )

  await syncAutoGradeForEmployeeDate(session.profile.id, reportDate).catch(
    (err) => console.error("[reports] evening auto-grade sync failed:", err)
  )

  await invalidateCacheTags("reports", "grades", "rankings", "notifications")
  return c.json({ success: true, data: { id: saved[0]!.id, reportDate } })
})
