import { HTTPException } from "hono/http-exception"
import {
  lockEmployeeManagement,
  validateEmployeeReferences,
} from "../lib/employee-policy.js"
import { calendarDate } from "../lib/validation.js"
import {
  lockLocationEmployee,
  stopEmployeeLocations,
} from "../lib/locations.js"
import { requestDb } from "../middleware/idempotency.js"
import { createId } from "../lib/id.js"
import { hashPassword } from "better-auth/crypto"
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"
import {
  account,
  attendanceRecords,
  backgroundJobs,
  dailyReports,
  db,
  departments,
  employeeProfiles,
  monthlyRankingArchives,
  passwordResetRequests,
  performanceGrades,
  shifts,
  uploadedAssets,
  user,
  session as authSessions,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import {
  buildCorporateEmailBase,
  CORPORATE_EMAIL_DOMAIN,
  createActivationSecret,
  activationExpiry,
  sanitizeEmailLocalPart,
} from "../lib/employee-email.js"
import { canAccessEmployeeProfile } from "../lib/scoping.js"
import {
  formatCheckInLocationLabel,
  getEatDateString,
} from "../lib/timezone.js"
import { claimProfileAsset } from "../lib/assets.js"
import {
  type AppBindings,
  isOwnerSuperAdmin,
  requireAdminAccess,
  requireAuth,
  requireRole,
} from "../middleware/auth.js"

const registerEmployeeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120),
  email: z.string().trim().min(1, "Work email prefix is required").max(254),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional(),
  role: z.enum(["supervisor", "employee"]).default("employee"),
  departmentId: z.string().min(1, "Department is required"),
  supervisorId: z.string().nullable().optional(),
  shiftId: z.string().nullable().optional(),
  jobTitle: z.string().trim().min(2, "Job title is required").max(120),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required (used as the initial login password)")
    .max(30)
    .refine((value) => value.replace(/\s+/g, "").length >= 8, {
      message:
        "Phone number must be at least 8 characters (used as the initial login password)",
    }),
  hireDate: calendarDate.optional(),
  image: z.string().url().nullable().optional(),
})

const updateEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().min(1).max(254).optional(),
  role: z.enum(["super_admin", "supervisor", "employee"]),
  departmentId: z.string().min(1),
  supervisorId: z.string().nullable().optional(),
  shiftId: z.string().nullable().optional(),
  jobTitle: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().default(""),
  hireDate: calendarDate,
  image: z.string().url().nullable().optional(),
  isAdminDelegate: z.boolean().optional(),
})

const toggleStatusSchema = z.object({
  isActive: z.boolean(),
})

async function findAvailableNumericPrefix(basePrefix: string): Promise<string> {
  const cleanBase =
    sanitizeEmailLocalPart(basePrefix).replace(/\d+$/, "") || "staff"
  const existingMatches = await db
    .select({ email: user.email })
    .from(user)
    .where(ilike(user.email, `${cleanBase}%@${CORPORATE_EMAIL_DOMAIN}`))

  const taken = new Set(existingMatches.map((r) => r.email.toLowerCase()))
  for (let suffix = 0; suffix <= 9999; suffix++) {
    const candidatePrefix = `${cleanBase}${suffix}`
    if (!taken.has(`${candidatePrefix}@${CORPORATE_EMAIL_DOMAIN}`)) {
      return candidatePrefix
    }
  }
  return `${cleanBase}${Date.now()}`
}

export const employeeRoutes = new Hono<AppBindings>()

employeeRoutes.get(
  "/",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const q = c.req.query()
  const page = Math.max(1, Number(q.page) || 1)
  const rawPageSize = Number(q.pageSize) || 10
  const pageSize = [10, 20, 50].includes(rawPageSize) ? rawPageSize : 10
  const search = (q.search ?? q.q ?? "").trim()
  const role =
    q.role === "super_admin" || q.role === "supervisor" || q.role === "employee"
      ? q.role
      : "all"
  const departmentId = q.departmentId?.trim() || "all"
  const supervisorId = q.supervisorId?.trim() || "all"
  const shiftId = q.shiftId?.trim() || "all"
  const status =
    q.status === "active" || q.status === "inactive" ? q.status : "all"

  const cacheKey = `employees:pg:v2:${session.user.id}:p=${page}:s=${pageSize}:q=${search.toLowerCase()}:r=${role}:d=${departmentId}:sup=${supervisorId}:sh=${shiftId}:st=${status}`

  const cached = await cachedQuery(
    {
      key: cacheKey,
      tags: ["employees", "departments", "shifts"],
      ttlSeconds: 300,
    },
    async () => {
      const supProfile = alias(employeeProfiles, "sup_profile")
      const supUser = alias(user, "sup_user")
      const conditions: SQL[] = []

      if (search) {
        const pattern = `%${search}%`
        conditions.push(
          or(
            ilike(user.name, pattern),
            ilike(user.email, pattern),
            ilike(employeeProfiles.employeeCode, pattern),
            ilike(employeeProfiles.jobTitle, pattern),
            ilike(employeeProfiles.phone, pattern)
          )!
        )
      }
      if (role !== "all") conditions.push(eq(user.role, role))
      if (departmentId !== "all") {
        conditions.push(eq(employeeProfiles.departmentId, departmentId))
      }
      if (supervisorId === "none") {
        conditions.push(isNull(employeeProfiles.supervisorId))
      } else if (supervisorId !== "all") {
        conditions.push(eq(employeeProfiles.supervisorId, supervisorId))
      }
      if (shiftId === "none") {
        conditions.push(isNull(employeeProfiles.shiftId))
      } else if (shiftId !== "all") {
        conditions.push(eq(employeeProfiles.shiftId, shiftId))
      }
      if (status === "active") {
        conditions.push(
          and(eq(employeeProfiles.isActive, true), eq(user.banned, false))!
        )
      } else if (status === "inactive") {
        conditions.push(
          or(eq(employeeProfiles.isActive, false), eq(user.banned, true))!
        )
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined

      const selectFields = {
        id: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        name: user.name,
        email: user.email,
        image: user.image,
        role: user.role,
        banned: user.banned,
        departmentId: employeeProfiles.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        supervisorId: employeeProfiles.supervisorId,
        supervisorName: supUser.name,
        shiftId: employeeProfiles.shiftId,
        shiftName: shifts.name,
        shiftStartTime: shifts.startTime,
        shiftEndTime: shifts.endTime,
        gracePeriodMinutes: shifts.gracePeriodMinutes,
        isFlexibleShift: shifts.isFlexible,
        requiredDailyMinutes: shifts.requiredDailyMinutes,
        workingDays: shifts.workingDays,
        jobTitle: employeeProfiles.jobTitle,
        phone: employeeProfiles.phone,
        hireDate: employeeProfiles.hireDate,
        isActive: employeeProfiles.isActive,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
      }

      const [
        totalCountRows,
        filteredCountRows,
        rawRows,
        deptRows,
        shiftRows,
        supervisorRows,
      ] = await Promise.all([
        db.select({ count: sql<number>`COUNT(*)` }).from(employeeProfiles),
        db
          .select({ count: sql<number>`COUNT(*)` })
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .where(whereClause),
        db
          .select(selectFields)
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .innerJoin(
            departments,
            eq(employeeProfiles.departmentId, departments.id)
          )
          .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
          .leftJoin(
            supProfile,
            eq(employeeProfiles.supervisorId, supProfile.id)
          )
          .leftJoin(supUser, eq(supProfile.id, supUser.id))
          .where(whereClause)
          .orderBy(
            desc(employeeProfiles.createdAt),
            desc(employeeProfiles.employeeCode)
          )
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        db
          .select({
            id: departments.id,
            name: departments.name,
            code: departments.code,
            description: departments.description,
            isActive: departments.isActive,
            memberCount: sql<number>`COUNT(CASE WHEN ${employeeProfiles.isActive} = true THEN 1 END)`,
          })
          .from(departments)
          .leftJoin(
            employeeProfiles,
            eq(employeeProfiles.departmentId, departments.id)
          )
          .groupBy(
            departments.id,
            departments.name,
            departments.code,
            departments.description,
            departments.isActive
          )
          .orderBy(desc(departments.isActive), departments.name),
        db
          .select()
          .from(shifts)
          .where(eq(shifts.isActive, true))
          .orderBy(desc(shifts.createdAt), shifts.name),
        db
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
              or(eq(user.role, "supervisor"), eq(user.role, "super_admin"))
            )
          )
          .orderBy(employeeProfiles.employeeCode),
      ])

      const totalCount = Number(filteredCountRows[0]?.count ?? 0)
      const totalDirectoryCount = Number(totalCountRows[0]?.count ?? 0)
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
      const effectivePage = Math.min(page, totalPages)

      const finalRows =
        effectivePage !== page && totalCount > 0
          ? await db
              .select(selectFields)
              .from(employeeProfiles)
              .innerJoin(user, eq(employeeProfiles.id, user.id))
              .innerJoin(
                departments,
                eq(employeeProfiles.departmentId, departments.id)
              )
              .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
              .leftJoin(
                supProfile,
                eq(employeeProfiles.supervisorId, supProfile.id)
              )
              .leftJoin(supUser, eq(supProfile.id, supUser.id))
              .where(whereClause)
              .orderBy(
                desc(employeeProfiles.createdAt),
                desc(employeeProfiles.employeeCode)
              )
              .limit(pageSize)
              .offset((effectivePage - 1) * pageSize)
          : rawRows

      const allDepartments = deptRows.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description ?? null,
        isActive: Boolean(d.isActive),
        memberCount: Number(d.memberCount ?? 0),
      }))

      return {
        employees: finalRows.map((r) => ({
          ...r,
          banned: Boolean(r.banned),
          isAdminDelegate: r.role === "supervisor" && Boolean(r.isAdminDelegate),
          isFlexibleShift: Boolean(r.isFlexibleShift),
          workingDays: Array.isArray(r.workingDays) ? r.workingDays : [],
        })),
        departments: allDepartments.filter((d) => d.isActive),
        allDepartments,
        shifts: shiftRows,
        supervisors: supervisorRows,
        pagination: {
          page: effectivePage,
          pageSize,
          totalCount,
          totalPages,
          totalDirectoryCount,
        },
        filters: {
          search,
          role,
          departmentId,
          supervisorId,
          shiftId,
          status,
        },
      }
    }
  )

  return c.json(cached.data)
})

employeeRoutes.get(
  "/password-reset-requests",
  requireAdminAccess(),
  async (c) => {
    const actor = c.get("sessionContext")!
    const ownerAdmin = isOwnerSuperAdmin(actor)
    const rows = await db
      .select({
        id: passwordResetRequests.id,
        userId: passwordResetRequests.userId,
        email: passwordResetRequests.email,
        note: passwordResetRequests.note,
        status: passwordResetRequests.status,
        requestedAt: passwordResetRequests.requestedAt,
        name: user.name,
        role: user.role,
        image: user.image,
        employeeCode: employeeProfiles.employeeCode,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
        jobTitle: employeeProfiles.jobTitle,
        departmentName: departments.name,
      })
      .from(passwordResetRequests)
      .innerJoin(user, eq(user.id, passwordResetRequests.userId))
      .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .leftJoin(departments, eq(departments.id, employeeProfiles.departmentId))
      .where(eq(passwordResetRequests.status, "pending"))
      .orderBy(desc(passwordResetRequests.requestedAt))
      .limit(50)

    const visibleRows = ownerAdmin
      ? rows
      : rows.filter(
          (row) =>
            row.userId !== actor.user.id &&
            row.role !== "super_admin" &&
            !row.isAdminDelegate
        )

    return c.json({
      success: true,
      data: visibleRows.map((row) => ({
        id: row.id,
        userId: row.userId,
        email: row.email,
        note: row.note,
        status: row.status,
        requestedAt: row.requestedAt.toISOString(),
        name: row.name,
        role: row.role,
        image: row.image,
        employeeCode: row.employeeCode,
        jobTitle: row.jobTitle,
        departmentName: row.departmentName,
      })),
    })
  }
)

employeeRoutes.post(
  "/password-reset-requests/:requestId/dismiss",
  requireAdminAccess(),
  async (c) => {
    const actor = c.get("sessionContext")!
    const requestId = c.req.param("requestId")

    const [targetReq] = await db
      .select({
        id: passwordResetRequests.id,
        userId: passwordResetRequests.userId,
        role: user.role,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
      })
      .from(passwordResetRequests)
      .innerJoin(user, eq(user.id, passwordResetRequests.userId))
      .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .where(
        and(
          eq(passwordResetRequests.id, requestId),
          eq(passwordResetRequests.status, "pending")
        )
      )
      .limit(1)

    if (!targetReq) {
      return c.json({ error: "Pending password reset request not found." }, 404)
    }
    if (
      !isOwnerSuperAdmin(actor) &&
      (targetReq.userId === actor.user.id ||
        targetReq.role === "super_admin" ||
        Boolean(targetReq.isAdminDelegate))
    ) {
      return c.json(
        { error: "Only the Super Admin can manage this account's reset request." },
        403
      )
    }

    const [updated] = await db
      .update(passwordResetRequests)
      .set({
        status: "dismissed",
        resolvedAt: new Date(),
        resolvedByUserId: actor.user.id,
      })
      .where(
        and(
          eq(passwordResetRequests.id, requestId),
          eq(passwordResetRequests.status, "pending")
        )
      )
      .returning({
        id: passwordResetRequests.id,
        userId: passwordResetRequests.userId,
      })

    if (!updated) {
      return c.json({ error: "Pending password reset request not found." }, 404)
    }

    await logAudit({
      actorUserId: actor.user.id,
      actorRole: actor.user.role,
      action: "employee.password_reset_request_dismissed",
      entityType: "employee_profile",
      entityId: updated.userId,
      ipAddress: actor.ipAddress,
      metadata: { requestId: updated.id },
    })

    await invalidateCacheTags("employees")
    return c.json({ success: true })
  }
)

employeeRoutes.get("/:id", requireAuth(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const targetId = c.req.param("id")
  const supProfile = alias(employeeProfiles, "sup_profile")
  const supUser = alias(user, "sup_user")
  const evalProfile = alias(employeeProfiles, "eval_profile")
  const evalUser = alias(user, "eval_user")

  const profileRows = await db
    .select({
      id: employeeProfiles.id,
      employeeCode: employeeProfiles.employeeCode,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      banned: user.banned,
      isActive: employeeProfiles.isActive,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
      jobTitle: employeeProfiles.jobTitle,
      phone: employeeProfiles.phone,
      hireDate: employeeProfiles.hireDate,
      departmentId: departments.id,
      departmentName: departments.name,
      departmentCode: departments.code,
      supervisorId: employeeProfiles.supervisorId,
      supervisorName: supUser.name,
      supervisorCode: supProfile.employeeCode,
      supervisorPhone: supProfile.phone,
      shiftId: shifts.id,
      shiftName: shifts.name,
      shiftStartTime: shifts.startTime,
      shiftEndTime: shifts.endTime,
      gracePeriodMinutes: shifts.gracePeriodMinutes,
      isFlexibleShift: shifts.isFlexible,
      requiredDailyMinutes: shifts.requiredDailyMinutes,
      workingDays: shifts.workingDays,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .innerJoin(departments, eq(employeeProfiles.departmentId, departments.id))
    .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
    .leftJoin(supProfile, eq(employeeProfiles.supervisorId, supProfile.id))
    .leftJoin(supUser, eq(supProfile.id, supUser.id))
    .where(eq(employeeProfiles.id, targetId))
    .limit(1)

  const emp = profileRows[0]
  if (!emp) {
    return c.json({ error: "Employee profile not found." }, 404)
  }

  if (
    !canAccessEmployeeProfile(session, {
      id: emp.id,
      supervisorId: emp.supervisorId,
    })
  ) {
    return c.json({ error: "Forbidden: Access denied for this profile." }, 403)
  }

  const [
    attStatsRows,
    recentAttendance,
    recentReports,
    gradeStatsRows,
    recentGrades,
    awards,
    directReports,
  ] = await Promise.all([
    db
      .select({
        totalDays: sql<number>`COUNT(*)`,
        presentDays: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'present' THEN 1 ELSE 0 END), 0)`,
        lateDays: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'late' THEN 1 ELSE 0 END), 0)`,
        totalWorkedMinutes: sql<number>`COALESCE(SUM(${attendanceRecords.workedMinutes}), 0)`,
        totalLateMinutes: sql<number>`COALESCE(SUM(${attendanceRecords.lateMinutes}), 0)`,
      })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.employeeId, targetId)),
    db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.employeeId, targetId))
      .orderBy(desc(attendanceRecords.attendanceDate))
      .limit(20),
    db
      .select()
      .from(dailyReports)
      .where(eq(dailyReports.employeeId, targetId))
      .orderBy(desc(dailyReports.reportDate))
      .limit(20),
    db
      .select({
        count: sql<number>`COUNT(*)`,
        avgTotal: sql<number>`ROUND(AVG(${performanceGrades.totalScore}), 1)`,
        bestScore: sql<number>`MAX(${performanceGrades.totalScore})`,
      })
      .from(performanceGrades)
      .where(eq(performanceGrades.employeeId, targetId)),
    db
      .select({
        id: performanceGrades.id,
        evaluationDate: performanceGrades.evaluationDate,
        taskCompletionScore: performanceGrades.taskCompletionScore,
        workQualityScore: performanceGrades.workQualityScore,
        timelyReportingScore: performanceGrades.timelyReportingScore,
        productivityScore: performanceGrades.productivityScore,
        disciplineTeamworkScore: performanceGrades.disciplineTeamworkScore,
        totalScore: performanceGrades.totalScore,
        letterGrade: performanceGrades.letterGrade,
        isAutoCalculated: performanceGrades.isAutoCalculated,
        remarks: performanceGrades.remarks,
        evaluatorName: evalUser.name,
      })
      .from(performanceGrades)
      .leftJoin(evalProfile, eq(performanceGrades.evaluatorId, evalProfile.id))
      .leftJoin(evalUser, eq(evalProfile.id, evalUser.id))
      .where(eq(performanceGrades.employeeId, targetId))
      .orderBy(desc(performanceGrades.evaluationDate))
      .limit(20),
    db
      .select({
        id: monthlyRankingArchives.id,
        periodKey: monthlyRankingArchives.periodKey,
        periodLabel: monthlyRankingArchives.periodLabel,
        winnerAvgScore: monthlyRankingArchives.winnerAvgScore,
        winnerLetterGrade: monthlyRankingArchives.winnerLetterGrade,
      })
      .from(monthlyRankingArchives)
      .where(eq(monthlyRankingArchives.winnerEmployeeId, targetId))
      .orderBy(desc(monthlyRankingArchives.periodKey)),
    db
      .select({
        id: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        name: user.name,
        jobTitle: employeeProfiles.jobTitle,
        image: user.image,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .where(
        and(
          eq(employeeProfiles.supervisorId, targetId),
          eq(employeeProfiles.isActive, true)
        )
      )
      .orderBy(employeeProfiles.employeeCode),
  ])

  const attS = attStatsRows[0]
  const gS = gradeStatsRows[0]

  return c.json({
    employee: {
      ...emp,
      banned: Boolean(emp.banned),
      isAdminDelegate: emp.role === "supervisor" && Boolean(emp.isAdminDelegate),
      isFlexibleShift: Boolean(emp.isFlexibleShift),
      gracePeriodMinutes: Number(emp.gracePeriodMinutes ?? 0),
      requiredDailyMinutes: Number(emp.requiredDailyMinutes ?? 480),
      workingDays: Array.isArray(emp.workingDays) ? emp.workingDays : [],
    },
    attendanceSummary: {
      totalDays: Number(attS?.totalDays ?? 0),
      presentDays: Number(attS?.presentDays ?? 0),
      lateDays: Number(attS?.lateDays ?? 0),
      totalWorkedMinutes: Number(attS?.totalWorkedMinutes ?? 0),
      totalLateMinutes: Number(attS?.totalLateMinutes ?? 0),
    },
    gradeSummary: {
      evaluationsCount: Number(gS?.count ?? 0),
      avgScore: Number(gS?.avgTotal ?? 0),
      bestScore: Number(gS?.bestScore ?? 0),
    },
    recentAttendance: recentAttendance.map((a) => ({
      ...a,
      checkInAt: a.checkInAt ? a.checkInAt.toISOString() : null,
      checkOutAt: a.checkOutAt ? a.checkOutAt.toISOString() : null,
      locationLabel: formatCheckInLocationLabel({
        lat: a.checkInLat,
        lng: a.checkInLng,
        accuracy: a.checkInAccuracy,
        manualLocation: a.checkInManualLocation,
      }),
    })),
    recentReports: recentReports.map((r) => ({
      ...r,
      morningSubmittedAt: r.morningSubmittedAt
        ? r.morningSubmittedAt.toISOString()
        : null,
      eveningSubmittedAt: r.eveningSubmittedAt
        ? r.eveningSubmittedAt.toISOString()
        : null,
      attachmentUrls: Array.isArray(r.attachmentUrls) ? r.attachmentUrls : [],
    })),
    recentGrades,
    awards,
    directReports,
  })
})

employeeRoutes.post("/", requireAdminAccess(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = registerEmployeeSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid employee payload.",
      },
      400
    )
  }

  const cleanPrefix =
    sanitizeEmailLocalPart(parsed.data.email) ||
    buildCorporateEmailBase(parsed.data.name)
  const normalizedEmail = `${cleanPrefix}@${CORPORATE_EMAIL_DOMAIN}`
  const effectivePassword = parsed.data.phone.replace(/\s+/g, "")

  const [existingUser, deptRows, shiftRows, supRows] = await Promise.all([
    db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, normalizedEmail))
      .limit(1),
    db
      .select({ id: departments.id, name: departments.name })
      .from(departments)
      .where(
        and(
          eq(departments.id, parsed.data.departmentId),
          eq(departments.isActive, true)
        )
      )
      .limit(1),
    parsed.data.shiftId
      ? db
          .select({ id: shifts.id, name: shifts.name })
          .from(shifts)
          .where(
            and(eq(shifts.id, parsed.data.shiftId), eq(shifts.isActive, true))
          )
          .limit(1)
      : Promise.resolve([]),
    parsed.data.supervisorId
      ? db
          .select({ id: employeeProfiles.id, role: user.role })
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .where(
            and(
              eq(employeeProfiles.id, parsed.data.supervisorId),
              eq(employeeProfiles.isActive, true)
            )
          )
          .limit(1)
      : Promise.resolve([]),
  ])

  if (existingUser[0]) {
    const suggestedPrefix = await findAvailableNumericPrefix(cleanPrefix)
    return c.json(
      {
        success: false,
        error: `An employee with "${normalizedEmail}" already exists. Change the first part of the email (e.g. "${suggestedPrefix}@${CORPORATE_EMAIL_DOMAIN}").`,
        suggestedPrefix,
      },
      409
    )
  }

  if (!deptRows[0]) {
    return c.json(
      { success: false, error: "Selected department is invalid." },
      400
    )
  }
  if (parsed.data.shiftId && !shiftRows[0]) {
    return c.json(
      { success: false, error: "Selected shift is invalid or inactive." },
      400
    )
  }
  if (
    parsed.data.supervisorId &&
    (!supRows[0] ||
      (supRows[0].role !== "supervisor" && supRows[0].role !== "super_admin"))
  ) {
    return c.json(
      { success: false, error: "Selected supervisor is invalid." },
      400
    )
  }

  const expiresAt = activationExpiry()
  const passwordHash = await hashPassword(effectivePassword)
  const employeeId = createId()
  const hireDate = parsed.data.hireDate ?? getEatDateString()

  const employeeCode = await db.transaction(async (tx) => {
    await lockEmployeeManagement(tx, session.user.id)
    await validateEmployeeReferences(tx, parsed.data)
    const [allocated] = await tx.execute(
      sql`SELECT nextval('employee_code_sequence') AS number`
    )
    const generatedCode = `DCF-${String(allocated!.number).padStart(4, "0")}`

    await tx.insert(user).values({
      id: employeeId,
      name: parsed.data.name,
      email: normalizedEmail,
      emailVerified: true,
      image: parsed.data.image ?? null,
      role: parsed.data.role,
      mustChangePassword: true,
      activationExpiresAt: expiresAt,
      banned: false,
    })

    await tx.insert(account).values({
      id: createId(),
      accountId: employeeId,
      providerId: "credential",
      userId: employeeId,
      password: passwordHash,
    })

    await tx.insert(employeeProfiles).values({
      id: employeeId,
      employeeCode: generatedCode,
      departmentId: parsed.data.departmentId,
      supervisorId: parsed.data.supervisorId || null,
      shiftId: parsed.data.shiftId || null,
      jobTitle: parsed.data.jobTitle,
      phone: parsed.data.phone ?? "",
      hireDate,
      isActive: true,
    })

    await claimProfileAsset(tx, parsed.data.image, employeeId, session.user.id)
    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "employee.create",
      entityType: "employee_profile",
      entityId: employeeId,
      metadata: {
        employeeCode: generatedCode,
        email: normalizedEmail,
        role: parsed.data.role,
        departmentId: parsed.data.departmentId,
        hasPhoto: Boolean(parsed.data.image),
      },
      ipAddress: session.ipAddress,
    })
    return generatedCode
  })

  await invalidateCacheTags("employees", "departments", "attendance")
  return c.json(
    {
      success: true,
      data: {
        id: employeeId,
        employeeCode,
        name: parsed.data.name,
        email: normalizedEmail,
        phone: parsed.data.phone,
        role: parsed.data.role,
        jobTitle: parsed.data.jobTitle,
        departmentName: deptRows[0].name,
        shiftName: shiftRows[0]?.name ?? null,
        hireDate,
        temporaryPassword: effectivePassword,
        activationExpiresAt: expiresAt.toISOString(),
      },
    },
    201
  )
})

employeeRoutes.patch("/:id", requireAdminAccess(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const employeeId = c.req.param("id")
  const body = await c.req.json().catch(() => null)
  const parsed = updateEmployeeSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid employee update.",
      },
      400
    )
  }

  const existing = await db
    .select({
      id: employeeProfiles.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      jobTitle: employeeProfiles.jobTitle,
      phone: employeeProfiles.phone,
      hireDate: employeeProfiles.hireDate,
      supervisorId: employeeProfiles.supervisorId,
      shiftId: employeeProfiles.shiftId,
      departmentId: employeeProfiles.departmentId,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .where(eq(employeeProfiles.id, employeeId))
    .limit(1)

  const current = existing[0]
  if (!current) {
    return c.json({ success: false, error: "Employee profile not found." }, 404)
  }

  const actorIsOwner = isOwnerSuperAdmin(session)
  if (!actorIsOwner) {
    if (current.id === session.user.id) {
      return c.json(
        {
          success: false,
          error: "Delegated admins cannot edit their own account.",
        },
        403
      )
    }
    if (current.role === "super_admin" || current.isAdminDelegate) {
      return c.json(
        {
          success: false,
          error:
            "Only the Super Admin can edit Super Admin or delegated admin accounts.",
        },
        403
      )
    }
    if (parsed.data.role === "super_admin") {
      return c.json(
        {
          success: false,
          error: "Only the Super Admin can assign the Super Admin role.",
        },
        403
      )
    }
    if (
      parsed.data.isAdminDelegate !== undefined &&
      parsed.data.isAdminDelegate !== Boolean(current.isAdminDelegate)
    ) {
      return c.json(
        {
          success: false,
          error: "Only the Super Admin can grant or revoke admin access.",
        },
        403
      )
    }
  }

  if (parsed.data.isAdminDelegate === true && parsed.data.role !== "supervisor") {
    return c.json(
      {
        success: false,
        error: "Admin access can only be granted to supervisors.",
      },
      400
    )
  }

  let nextEmail = current.email
  if (parsed.data.email !== undefined) {
    const rawEmail = parsed.data.email.trim().toLowerCase()
    if (rawEmail.includes("@")) {
      const emailCheck = z.string().email("Invalid work email address.").safeParse(rawEmail)
      if (!emailCheck.success) {
        return c.json(
          {
            success: false,
            error: emailCheck.error.issues[0]?.message ?? "Invalid work email address.",
          },
          400
        )
      }
      nextEmail = emailCheck.data
    } else {
      const prefix = sanitizeEmailLocalPart(rawEmail)
      if (!prefix) {
        return c.json(
          { success: false, error: "Enter a valid work email or prefix." },
          400
        )
      }
      nextEmail = `${prefix}@${CORPORATE_EMAIL_DOMAIN}`
    }
  }

  if (current.id === session.user.id && parsed.data.role !== "super_admin") {
    return c.json(
      {
        success: false,
        error: "You cannot demote your own Super Admin account.",
      },
      400
    )
  }

  if (parsed.data.supervisorId === employeeId) {
    return c.json(
      {
        success: false,
        error: "An employee cannot be assigned as their own supervisor.",
      },
      400
    )
  }

  const nextImage =
    parsed.data.image === undefined ? current.image : parsed.data.image

  await db.transaction(async (tx) => {
    const actorAuth = await lockEmployeeManagement(tx, session.user.id)
    await lockLocationEmployee(tx, employeeId)
    await validateEmployeeReferences(tx, parsed.data, employeeId)
    const [fresh] = await tx
      .select({
        role: user.role,
        email: user.email,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
      })
      .from(user)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .where(eq(user.id, employeeId))
      .limit(1)
      .for("update")

    if (!fresh) {
      throw new HTTPException(404, { message: "Employee profile not found." })
    }

    const prevAdminDelegate =
      fresh.role === "supervisor" && Boolean(fresh.isAdminDelegate)
    if (!actorAuth.isOwnerSuperAdmin) {
      if (employeeId === session.user.id) {
        throw new HTTPException(403, {
          message: "Delegated admins cannot edit their own account.",
        })
      }
      if (fresh.role === "super_admin" || prevAdminDelegate) {
        throw new HTTPException(403, {
          message:
            "Only the Super Admin can edit Super Admin or delegated admin accounts.",
        })
      }
      if (parsed.data.role === "super_admin") {
        throw new HTTPException(403, {
          message: "Only the Super Admin can assign the Super Admin role.",
        })
      }
      if (
        parsed.data.isAdminDelegate !== undefined &&
        parsed.data.isAdminDelegate !== prevAdminDelegate
      ) {
        throw new HTTPException(403, {
          message: "Only the Super Admin can grant or revoke admin access.",
        })
      }
    }

    const nextIsAdminDelegate =
      parsed.data.role !== "supervisor"
        ? false
        : parsed.data.isAdminDelegate !== undefined
          ? parsed.data.isAdminDelegate
          : prevAdminDelegate

    const emailChanged =
      Boolean(fresh.email) &&
      fresh.email.toLowerCase() !== nextEmail.toLowerCase()

    if (emailChanged) {
      const [taken] = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(ilike(user.email, nextEmail), ne(user.id, employeeId)))
        .limit(1)
      if (taken) {
        throw new HTTPException(409, {
          message: `An employee with "${nextEmail}" already exists.`,
        })
      }
    }

    if (fresh?.role !== parsed.data.role) {
      if (!["supervisor", "super_admin"].includes(parsed.data.role)) {
        const [children] = await tx
          .select({ id: employeeProfiles.id })
          .from(employeeProfiles)
          .where(eq(employeeProfiles.supervisorId, employeeId))
          .limit(1)
        if (children)
          throw new HTTPException(409, {
            message:
              "Reassign this supervisor's employees before changing their role.",
          })
      }
      await tx.delete(authSessions).where(eq(authSessions.userId, employeeId))
    } else if (emailChanged && employeeId !== session.user.id) {
      await tx.delete(authSessions).where(eq(authSessions.userId, employeeId))
    }

    if (emailChanged) {
      await tx
        .update(passwordResetRequests)
        .set({ email: nextEmail })
        .where(
          and(
            eq(passwordResetRequests.userId, employeeId),
            eq(passwordResetRequests.status, "pending")
          )
        )
    }

    await claimProfileAsset(
      tx,
      nextImage,
      employeeId,
      session.user.id,
      current.image
    )
    if (parsed.data.role === "super_admin")
      await stopEmployeeLocations(
        tx,
        employeeId,
        new Date(),
        "role_changed",
        session.user.id,
        session.user.role
      )
    await tx
      .update(user)
      .set({
        name: parsed.data.name,
        email: nextEmail,
        role: parsed.data.role,
        image: nextImage,
      })
      .where(eq(user.id, current.id))
    await tx
      .update(employeeProfiles)
      .set({
        departmentId: parsed.data.departmentId,
        supervisorId: parsed.data.supervisorId || null,
        shiftId: parsed.data.shiftId || null,
        jobTitle: parsed.data.jobTitle,
        phone: parsed.data.phone ?? "",
        hireDate: parsed.data.hireDate,
        isAdminDelegate: nextIsAdminDelegate,
      })
      .where(eq(employeeProfiles.id, employeeId))

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "employee.update",
      entityType: "employee_profile",
      entityId: employeeId,
      metadata: {
        before: {
          name: current.name,
          email: current.email,
          jobTitle: current.jobTitle,
          phone: current.phone,
          hireDate: current.hireDate,
          role: current.role,
          departmentId: current.departmentId,
          supervisorId: current.supervisorId,
          shiftId: current.shiftId,
          isAdminDelegate: prevAdminDelegate,
        },
        after: {
          name: parsed.data.name,
          email: nextEmail,
          jobTitle: parsed.data.jobTitle,
          phone: parsed.data.phone ?? "",
          hireDate: parsed.data.hireDate,
          role: parsed.data.role,
          departmentId: parsed.data.departmentId,
          supervisorId: parsed.data.supervisorId ?? null,
          shiftId: parsed.data.shiftId ?? null,
          isAdminDelegate: nextIsAdminDelegate,
        },
      },
      ipAddress: session.ipAddress,
    })

    if (nextIsAdminDelegate !== prevAdminDelegate) {
      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: nextIsAdminDelegate
          ? "employee.grantAdminAccess"
          : "employee.revokeAdminAccess",
        entityType: "employee_profile",
        entityId: employeeId,
        metadata: {
          targetName: parsed.data.name,
          targetEmail: nextEmail,
          targetRole: parsed.data.role,
          isAdminDelegate: nextIsAdminDelegate,
        },
        ipAddress: session.ipAddress,
      })
    }
  })

  await invalidateCacheTags(
    "employees",
    "shifts",
    "attendance",
    "reports",
    "grades",
    "audit"
  )
  return c.json({ success: true })
})

employeeRoutes.patch("/:id/status", requireAdminAccess(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const employeeId = c.req.param("id")
  const body = await c.req.json().catch(() => null)
  const parsed = toggleStatusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      { success: false, error: "Invalid status toggle request." },
      400
    )
  }

  const existing = await db
    .select({
      id: employeeProfiles.id,
      isActive: employeeProfiles.isActive,
      role: user.role,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .where(eq(employeeProfiles.id, employeeId))
    .limit(1)

  const target = existing[0]
  if (!target) {
    return c.json({ success: false, error: "Employee profile not found." }, 404)
  }

  if (target.id === session.user.id && !parsed.data.isActive) {
    return c.json(
      {
        success: false,
        error: "You cannot deactivate your own account.",
      },
      400
    )
  }

  if (
    !isOwnerSuperAdmin(session) &&
    (target.id === session.user.id ||
      target.role === "super_admin" ||
      target.isAdminDelegate)
  ) {
    return c.json(
      {
        success: false,
        error:
          "Only the Super Admin can change status for Super Admin or delegated admin accounts.",
      },
      403
    )
  }

  await db.transaction(async (tx) => {
    const actorAuth = await lockEmployeeManagement(tx, session.user.id)
    await lockLocationEmployee(tx, employeeId)
    const [freshTarget] = await tx
      .select({
        role: user.role,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
      })
      .from(user)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .where(eq(user.id, employeeId))
      .limit(1)
      .for("update")
    if (!freshTarget) {
      throw new HTTPException(404, { message: "Employee profile not found." })
    }
    if (
      !actorAuth.isOwnerSuperAdmin &&
      (employeeId === session.user.id ||
        freshTarget.role === "super_admin" ||
        freshTarget.isAdminDelegate)
    ) {
      throw new HTTPException(403, {
        message:
          "Only the Super Admin can change status for Super Admin or delegated admin accounts.",
      })
    }
    if (!parsed.data.isActive)
      await tx.delete(authSessions).where(eq(authSessions.userId, employeeId))
    if (!parsed.data.isActive)
      await stopEmployeeLocations(
        tx,
        employeeId,
        new Date(),
        "account_inactive",
        session.user.id,
        session.user.role
      )
    await tx
      .update(employeeProfiles)
      .set({
        isActive: parsed.data.isActive,
        ...(!parsed.data.isActive ? { isAdminDelegate: false } : {}),
      })
      .where(eq(employeeProfiles.id, target.id))
    await tx
      .update(user)
      .set({
        banned: !parsed.data.isActive,
        banReason: parsed.data.isActive
          ? null
          : "Account deactivated by Admin",
      })
      .where(eq(user.id, target.id))

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "employee.toggleStatus",
      entityType: "employee_profile",
      entityId: target.id,
      metadata: {
        isActive: parsed.data.isActive,
        ...(freshTarget.isAdminDelegate && !parsed.data.isActive
          ? { adminAccessRevoked: true }
          : {}),
      },
      ipAddress: session.ipAddress,
    })
  })

  await invalidateCacheTags("employees", "attendance", "audit")
  return c.json({ success: true })
})

employeeRoutes.delete("/:id", requireAdminAccess(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const employeeId = c.req.param("id")

  if (employeeId === session.user.id) {
    return c.json(
      {
        success: false,
        error: "You cannot delete your own account.",
      },
      400
    )
  }

  await db.transaction(async (tx) => {
    const actorAuth = await lockEmployeeManagement(tx, session.user.id)
    await lockLocationEmployee(tx, employeeId)

    const [target] = await tx
      .select({
        id: employeeProfiles.id,
        employeeCode: employeeProfiles.employeeCode,
        departmentId: employeeProfiles.departmentId,
        jobTitle: employeeProfiles.jobTitle,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
        name: user.name,
        email: user.email,
        role: user.role,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .where(eq(employeeProfiles.id, employeeId))
      .limit(1)
      .for("update")

    if (!target) {
      throw new HTTPException(404, { message: "Employee account not found." })
    }

    if (
      !actorAuth.isOwnerSuperAdmin &&
      (target.role === "super_admin" || target.isAdminDelegate)
    ) {
      throw new HTTPException(403, {
        message:
          "Only the Super Admin can delete Super Admin or delegated admin accounts.",
      })
    }

    if (target.role === "super_admin") {
      const [otherAdmins] = await tx
        .select({ count: sql<number>`COUNT(*)` })
        .from(user)
        .innerJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
        .where(
          and(
            ne(user.id, employeeId),
            eq(user.role, "super_admin"),
            eq(user.banned, false),
            eq(employeeProfiles.isActive, true)
          )
        )
      if (Number(otherAdmins?.count ?? 0) === 0) {
        throw new HTTPException(409, {
          message: "Cannot delete the last active Super Admin account.",
        })
      }
    }

    await stopEmployeeLocations(
      tx,
      employeeId,
      new Date(),
      "account_deleted",
      session.user.id,
      session.user.role
    )

    const readyAssets = await tx
      .select({ key: uploadedAssets.key })
      .from(uploadedAssets)
      .where(
        and(
          or(
            eq(uploadedAssets.profileId, employeeId),
            eq(uploadedAssets.uploadedBy, employeeId)
          ),
          eq(uploadedAssets.status, "ready")
        )
      )
      .for("update")

    if (readyAssets.length > 0) {
      const keys = readyAssets.map((a) => a.key)
      await tx
        .update(uploadedAssets)
        .set({
          uploadedBy: session.user.id,
          profileId: null,
          status: "deleting",
        })
        .where(inArray(uploadedAssets.key, keys))

      await tx.insert(backgroundJobs).values(
        keys.map((key) => ({
          id: createId(),
          kind: "asset_cleanup",
          dedupeKey: `asset-delete:${key}:${createId()}`,
          payload: { key },
        }))
      )
    }

    await tx
      .update(uploadedAssets)
      .set({ uploadedBy: session.user.id, profileId: null })
      .where(
        and(
          eq(uploadedAssets.uploadedBy, employeeId),
          eq(uploadedAssets.status, "deleting")
        )
      )

    await tx
      .delete(uploadedAssets)
      .where(eq(uploadedAssets.uploadedBy, employeeId))

    await tx.delete(user).where(eq(user.id, employeeId))

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "employee.delete",
      entityType: "employee_profile",
      entityId: target.id,
      metadata: {
        employeeCode: target.employeeCode,
        name: target.name,
        email: target.email,
        role: target.role,
        jobTitle: target.jobTitle,
        departmentId: target.departmentId,
      },
      ipAddress: session.ipAddress,
    })
  })

  await invalidateCacheTags(
    "employees",
    "departments",
    "shifts",
    "attendance",
    "reports",
    "grades",
    "rankings",
    "tasks",
    "leave",
    "notifications",
    "audit"
  )
  return c.json({ success: true })
})

const resetPasswordBodySchema = z
  .object({
    temporaryPassword: z
      .string()
      .trim()
      .min(8, "Temporary password must be at least 8 characters.")
      .max(128, "Temporary password must be at most 128 characters.")
      .optional(),
  })
  .optional()

employeeRoutes.post(
  "/:id/activation",
  requireAdminAccess(),
  async (c) => {
    const actor = c.get("sessionContext")!,
      id = c.req.param("id")
    if (id === actor.user.id)
      return c.json({ error: "Use change password for your own account." }, 400)

    const rawBody = await c.req.json().catch(() => undefined)
    const parsedBody = resetPasswordBodySchema.safeParse(rawBody)
    if (!parsedBody.success) {
      return c.json(
        {
          error:
            parsedBody.error.issues[0]?.message ??
            "Invalid temporary password.",
        },
        400
      )
    }

    const customPassword = parsedBody.data?.temporaryPassword?.trim()
    const secret = customPassword || createActivationSecret(),
      hash = await hashPassword(secret),
      expiresAt = activationExpiry()
    await db.transaction(async (tx) => {
      const actorAuth = await lockEmployeeManagement(tx, actor.user.id)
      await lockLocationEmployee(tx, id)
      const [person] = await tx
        .select({
          id: user.id,
          banned: user.banned,
          role: user.role,
          isAdminDelegate: employeeProfiles.isAdminDelegate,
        })
        .from(user)
        .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
        .where(eq(user.id, id))
        .limit(1)
        .for("update")
      if (!person || person.banned)
        throw new HTTPException(404, { message: "Active employee not found." })
      if (
        !actorAuth.isOwnerSuperAdmin &&
        (person.role === "super_admin" || Boolean(person.isAdminDelegate))
      ) {
        throw new HTTPException(403, {
          message:
            "Only the Super Admin can reset passwords for Super Admin or delegated admin accounts.",
        })
      }
      await stopEmployeeLocations(
        tx,
        id,
        new Date(),
        "activation_reset",
        actor.user.id,
        actor.user.role
      )
      await tx
        .update(user)
        .set({ mustChangePassword: true, activationExpiresAt: expiresAt })
        .where(eq(user.id, id))
      const existing = await tx
        .update(account)
        .set({ password: hash })
        .where(
          and(eq(account.userId, id), eq(account.providerId, "credential"))
        )
        .returning({ id: account.id })
      if (!existing.length)
        await tx.insert(account).values({
          id: createId(),
          userId: id,
          accountId: id,
          providerId: "credential",
          password: hash,
        })
      await tx
        .update(passwordResetRequests)
        .set({
          status: "completed",
          resolvedAt: new Date(),
          resolvedByUserId: actor.user.id,
        })
        .where(
          and(
            eq(passwordResetRequests.userId, id),
            eq(passwordResetRequests.status, "pending")
          )
        )
      await tx.delete(authSessions).where(eq(authSessions.userId, id))
      await logAudit({
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        action: "employee.activation_reissued",
        entityType: "employee_profile",
        entityId: id,
        ipAddress: actor.ipAddress,
        metadata: {
          expiresAt: expiresAt.toISOString(),
          mode: customPassword ? "custom_default" : "generated",
        },
      })
    })
    await invalidateCacheTags("employees")
    return c.json({
      success: true,
      data: {
        temporaryPassword: secret,
        activationExpiresAt: expiresAt.toISOString(),
      },
    })
  }
)
