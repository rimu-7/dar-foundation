import { calendarDate, safeHttpsUrl } from "../lib/validation.js"
import { requestDb } from "../middleware/idempotency.js"
import { createId } from "../lib/id.js"
import { and, desc, eq, sql, or, ilike, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"
import {
  departments,
  employeeProfiles,
  leaveRequests,
  notifications,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { getEatDateString } from "../lib/timezone.js"
import {
  type AppBindings,
  hasAdminAccess,
  requireAuth,
  requireStaff,
  requireRole,
} from "../middleware/auth.js"

const submitLeaveSchema = z.object({
  leaveType: z.enum([
    "sick",
    "annual",
    "field_transit",
    "emergency",
    "excused",
  ]),
  startDate: calendarDate,
  endDate: calendarDate,
  reason: z
    .string()
    .trim()
    .min(5, "Please explain the leave/excuse reason (min 5 characters)")
    .max(2000),
  attachmentUrls: z.array(safeHttpsUrl).max(3).optional().default([]),
})

const reviewLeaveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reviewerNote: z.string().trim().max(1000).optional().default(""),
})

function computeInclusiveDays(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00Z`)
  const end = new Date(`${endDate}T00:00:00Z`)
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
}

export const leaveRoutes = new Hono<AppBindings>()

leaveRoutes.get("/", requireAuth(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const parsedQuery = z
    .object({
      page: z.coerce.number().int().min(1).max(1000000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
      search: z.string().trim().max(100).default(""),
      status: z
        .enum(["all", "pending", "approved", "rejected", "cancelled"])
        .default("all"),
      tab: z.enum(["mine", "my", "team"]).optional(),
    })
    .safeParse(c.req.query())
  if (!parsedQuery.success)
    return c.json({ error: "Invalid leave filters" }, 400)
  const q = parsedQuery.data,
    { page, pageSize } = q
  const todayEat = getEatDateString()
  const viewerProfileId = session.profile?.id ?? null
  const viewerRole = session.user.role
  const viewerHasAdmin = hasAdminAccess(session)

  const cached = await cachedQuery(
    {
      key: `leave:pg:v3:${viewerRole}:${viewerHasAdmin ? "admin" : "std"}:${viewerProfileId ?? session.user.id}:${JSON.stringify(q)}:${todayEat}`,
      tags: ["leave", "employees"],
      ttlSeconds: 180,
    },
    async () => {
      const empProf = alias(employeeProfiles, "leave_emp_prof")
      const empUser = alias(user, "leave_emp_user")
      const supProf = alias(employeeProfiles, "leave_sup_prof")
      const supUser = alias(user, "leave_sup_user")
      const revProf = alias(employeeProfiles, "leave_rev_prof")
      const revUser = alias(user, "leave_rev_user")

      const scopeWhere = viewerHasAdmin
        ? undefined
        : viewerRole === "supervisor" && viewerProfileId
          ? or(
              eq(leaveRequests.employeeId, viewerProfileId),
              eq(leaveRequests.supervisorId, viewerProfileId)
            )
          : eq(leaveRequests.employeeId, viewerProfileId ?? "__none__")

      const tab =
        viewerRole === "super_admin"
          ? "team"
          : viewerRole === "employee"
            ? "mine"
            : q.tab === "my"
              ? "mine"
              : (q.tab ?? "mine")
      const whereClause = and(
        scopeWhere,
        tab === "mine"
          ? eq(leaveRequests.employeeId, viewerProfileId ?? "__none__")
          : ne(leaveRequests.employeeId, viewerProfileId ?? "__none__"),
        q.status !== "all" ? eq(leaveRequests.status, q.status) : undefined,
        q.search
          ? or(
              ilike(leaveRequests.reason, `%${q.search}%`),
              ilike(leaveRequests.leaveType, `%${q.search}%`),
              sql`EXISTS(SELECT 1 FROM "user" u INNER JOIN employee_profiles p ON u.id=p.id WHERE u.id=${leaveRequests.employeeId} AND (u.name ILIKE ${"%" + q.search + "%"} OR p.employee_code ILIKE ${"%" + q.search + "%"}))`
            )
          : undefined
      )
      const [filtered] = await db
        .select({ totalCount: sql<number>`COUNT(*)` })
        .from(leaveRequests)
        .where(whereClause)

      const rows = await db
        .select({
          id: leaveRequests.id,
          employeeId: leaveRequests.employeeId,
          employeeCode: empProf.employeeCode,
          employeeName: empUser.name,
          employeeImage: empUser.image,
          jobTitle: empProf.jobTitle,
          departmentName: departments.name,
          departmentCode: departments.code,
          supervisorId: leaveRequests.supervisorId,
          supervisorName: supUser.name,
          leaveType: leaveRequests.leaveType,
          startDate: leaveRequests.startDate,
          endDate: leaveRequests.endDate,
          totalDays: leaveRequests.totalDays,
          reason: leaveRequests.reason,
          attachmentUrls: leaveRequests.attachmentUrls,
          status: leaveRequests.status,
          reviewerName: revUser.name,
          reviewerNote: leaveRequests.reviewerNote,
          reviewedAt: leaveRequests.reviewedAt,
          createdAt: leaveRequests.createdAt,
          updatedAt: leaveRequests.updatedAt,
        })
        .from(leaveRequests)
        .innerJoin(empProf, eq(leaveRequests.employeeId, empProf.id))
        .innerJoin(empUser, eq(empProf.id, empUser.id))
        .leftJoin(departments, eq(empProf.departmentId, departments.id))
        .leftJoin(supProf, eq(leaveRequests.supervisorId, supProf.id))
        .leftJoin(supUser, eq(supProf.id, supUser.id))
        .leftJoin(revProf, eq(leaveRequests.reviewedById, revProf.id))
        .leftJoin(revUser, eq(revProf.id, revUser.id))
        .where(whereClause)
        .orderBy(desc(leaveRequests.createdAt), leaveRequests.id)
        .limit(pageSize)
        .offset((page - 1) * pageSize)

      const requests = rows.map((r) => ({
        ...r,
        departmentName: r.departmentName ?? "General",
        attachmentUrls: Array.isArray(r.attachmentUrls) ? r.attachmentUrls : [],
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        isEdited: r.updatedAt.getTime() - r.createdAt.getTime() > 5000,
        isActiveToday:
          r.status === "approved" &&
          r.startDate <= todayEat &&
          r.endDate >= todayEat,
        canEdit: r.status === "pending" && viewerProfileId === r.employeeId,
        canReview:
          r.status === "pending" &&
          r.employeeId !== viewerProfileId &&
          (viewerHasAdmin ||
            (viewerRole === "supervisor" &&
              viewerProfileId !== null &&
              r.supervisorId === viewerProfileId)),
        canCancel:
          r.status === "pending" &&
          (viewerProfileId === r.employeeId || viewerHasAdmin),
      }))

      const [counts] = await db
        .select({
          totalCount: sql<number>`COUNT(*)`,
          pendingCount: sql<number>`COUNT(*) FILTER(WHERE status='pending')`,
          approvedCount: sql<number>`COUNT(*) FILTER(WHERE status='approved')`,
          rejectedCount: sql<number>`COUNT(*) FILTER(WHERE status='rejected')`,
          cancelledCount: sql<number>`COUNT(*) FILTER(WHERE status='cancelled')`,
          pendingReviewCount: sql<number>`COUNT(*) FILTER(WHERE status='pending' AND employee_id<>${viewerProfileId ?? "__none__"} AND (${viewerHasAdmin} OR supervisor_id=${viewerProfileId ?? "__none__"}))`,
          mineTotalCount: sql<number>`COUNT(*) FILTER(WHERE employee_id=${viewerProfileId ?? "__none__"})`,
          teamTotalCount: sql<number>`COUNT(*) FILTER(WHERE employee_id<>${viewerProfileId ?? "__none__"})`,
          teamPendingCount: sql<number>`COUNT(*) FILTER(WHERE employee_id<>${viewerProfileId ?? "__none__"} AND status='pending')`,
          teamApprovedCount: sql<number>`COUNT(*) FILTER(WHERE employee_id<>${viewerProfileId ?? "__none__"} AND status='approved')`,
          teamRejectedCount: sql<number>`COUNT(*) FILTER(WHERE employee_id<>${viewerProfileId ?? "__none__"} AND status='rejected')`,
          teamCancelledCount: sql<number>`COUNT(*) FILTER(WHERE employee_id<>${viewerProfileId ?? "__none__"} AND status='cancelled')`,
          minePendingCount: sql<number>`COUNT(*) FILTER(WHERE employee_id=${viewerProfileId ?? "__none__"} AND status='pending')`,
          mineApprovedCount: sql<number>`COUNT(*) FILTER(WHERE employee_id=${viewerProfileId ?? "__none__"} AND status='approved')`,
          mineRejectedCount: sql<number>`COUNT(*) FILTER(WHERE employee_id=${viewerProfileId ?? "__none__"} AND status='rejected')`,
          mineCancelledCount: sql<number>`COUNT(*) FILTER(WHERE employee_id=${viewerProfileId ?? "__none__"} AND status='cancelled')`,
          activeTodayCount: sql<number>`COUNT(*) FILTER(WHERE status='approved' AND start_date<=${todayEat} AND end_date>=${todayEat})`,
        })
        .from(leaveRequests)
        .where(scopeWhere)
      return {
        todayEat,
        viewerRole,
        requests,
        summary: Object.fromEntries(
          Object.entries(counts!).map(([k, v]) => [k, Number(v)])
        ),
        filters: { search: q.search, status: q.status, tab },
        pagination: {
          page,
          pageSize,
          totalCount: Number(filtered!.totalCount),
          totalPages: Math.max(
            1,
            Math.ceil(Number(filtered!.totalCount) / pageSize)
          ),
        },
      }
    }
  )

  return c.json(cached.data)
})

leaveRoutes.post("/", requireStaff(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json(
      {
        success: false,
        error: "No employee profile is linked to your account.",
      },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = submitLeaveSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Invalid leave request details.",
      },
      400
    )
  }

  if (parsed.data.endDate < parsed.data.startDate) {
    return c.json(
      {
        success: false,
        error: "End date must be on or after the start date.",
      },
      400
    )
  }

  const totalDays = computeInclusiveDays(
    parsed.data.startDate,
    parsed.data.endDate
  )
  if (totalDays > 60) {
    return c.json(
      { success: false, error: "Single leave requests cannot exceed 60 days." },
      400
    )
  }

  const requestId = createId()
  const supervisorId = session.profile.supervisorId ?? null

  await db.transaction(async (tx) => {
    await tx.insert(leaveRequests).values({
      id: requestId,
      employeeId: session.profile!.id,
      supervisorId,
      leaveType: parsed.data.leaveType,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      totalDays,
      reason: parsed.data.reason,
      attachmentUrls: parsed.data.attachmentUrls,
      status: "pending",
    })

    let notifyUserId: string | null = supervisorId
    if (!notifyUserId) {
      const admin = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.role, "super_admin"), eq(user.banned, false)))
        .limit(1)
      notifyUserId = admin[0]?.id ?? null
    }

    if (notifyUserId && notifyUserId !== session.user.id) {
      await tx.insert(notifications).values({
        id: createId(),
        recipientUserId: notifyUserId,
        title: "New Leave / Excuse Request",
        message: `${session.user.name} requested ${totalDays} day(s) (${parsed.data.startDate} to ${parsed.data.endDate}).`,
        type: "leave",
        href: "/leave",
        isRead: false,
      })
    }

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "leave.submitted",
      entityType: "leave_request",
      entityId: requestId,
      metadata: {
        leaveType: parsed.data.leaveType,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        totalDays,
      },
      ipAddress: session.ipAddress,
    })
  })

  await invalidateCacheTags("leave", "notifications")
  return c.json({ success: true, data: { id: requestId, totalDays } }, 201)
})

leaveRoutes.patch("/:id", requireStaff(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const requestId = c.req.param("id")
  if (!session.profile) {
    return c.json(
      { success: false, error: "No employee profile linked to your account." },
      400
    )
  }

  const body = await c.req.json().catch(() => null)
  const parsed = submitLeaveSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Invalid leave request details.",
      },
      400
    )
  }

  if (parsed.data.endDate < parsed.data.startDate) {
    return c.json(
      {
        success: false,
        error: "End date must be on or after the start date.",
      },
      400
    )
  }

  const totalDays = computeInclusiveDays(
    parsed.data.startDate,
    parsed.data.endDate
  )
  if (totalDays > 60) {
    return c.json(
      { success: false, error: "Single leave requests cannot exceed 60 days." },
      400
    )
  }

  const [existing] = await db
    .select({
      id: leaveRequests.id,
      employeeId: leaveRequests.employeeId,
      status: leaveRequests.status,
      leaveType: leaveRequests.leaveType,
      startDate: leaveRequests.startDate,
      endDate: leaveRequests.endDate,
      reason: leaveRequests.reason,
    })
    .from(leaveRequests)
    .where(eq(leaveRequests.id, requestId))
    .limit(1)

  if (!existing) {
    return c.json({ success: false, error: "Leave request not found." }, 404)
  }

  if (existing.employeeId !== session.profile.id) {
    return c.json(
      {
        success: false,
        error: "You can only edit your own pending leave requests.",
      },
      403
    )
  }

  if (existing.status !== "pending") {
    return c.json(
      {
        success: false,
        error: "Only pending leave requests can be edited.",
      },
      409
    )
  }

  const updated = await db.transaction(async (tx) => {
    const changed = await tx
      .update(leaveRequests)
      .set({
        leaveType: parsed.data.leaveType,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        totalDays,
        reason: parsed.data.reason,
        attachmentUrls: parsed.data.attachmentUrls,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(leaveRequests.id, existing.id),
          eq(leaveRequests.status, "pending")
        )
      )
      .returning({ id: leaveRequests.id })

    if (!changed.length) return false

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "leave.updated",
      entityType: "leave_request",
      entityId: existing.id,
      metadata: {
        before: {
          leaveType: existing.leaveType,
          startDate: existing.startDate,
          endDate: existing.endDate,
          reason: existing.reason,
        },
        after: {
          leaveType: parsed.data.leaveType,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          totalDays,
          reason: parsed.data.reason,
        },
      },
      ipAddress: session.ipAddress,
    })
    return true
  })

  if (!updated) {
    return c.json(
      {
        success: false,
        error: "This leave request was already reviewed and can no longer be edited.",
      },
      409
    )
  }

  await invalidateCacheTags("leave", "audit")
  return c.json({ success: true, data: { id: existing.id, totalDays } })
})

leaveRoutes.patch(
  "/:id/review",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    const requestId = c.req.param("id")
    const body = await c.req.json().catch(() => null)
    const parsed = reviewLeaveSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error:
            parsed.error.issues[0]?.message ?? "Invalid review submission.",
        },
        400
      )
    }

    const existingRows = await db
      .select({
        id: leaveRequests.id,
        employeeId: leaveRequests.employeeId,
        supervisorId: leaveRequests.supervisorId,
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
        status: leaveRequests.status,
      })
      .from(leaveRequests)
      .where(eq(leaveRequests.id, requestId))
      .limit(1)

    const existing = existingRows[0]
    if (!existing) {
      return c.json({ success: false, error: "Leave request not found." }, 404)
    }

    if (existing.employeeId === session.user.id) {
      return c.json(
        {
          success: false,
          error: "You cannot approve or reject your own leave request.",
        },
        403
      )
    }

    const isAdmin = hasAdminAccess(session)
    const isAssignedSupervisor =
      session.user.role === "supervisor" &&
      Boolean(session.profile?.id) &&
      existing.supervisorId === session.profile!.id

    if (!isAdmin && !isAssignedSupervisor) {
      return c.json(
        {
          success: false,
          error:
            "You can only approve or reject leave requests for your supervised employees.",
        },
        403
      )
    }

    if (existing.status === "cancelled") {
      return c.json(
        {
          success: false,
          error: "Cancelled leave requests cannot be reviewed.",
        },
        409
      )
    }

    if (existing.status === parsed.data.decision) {
      return c.json(
        {
          success: false,
          error: `This leave request is already ${existing.status}.`,
        },
        409
      )
    }

    const isOverride = existing.status !== "pending"
    if (isOverride && !isAdmin) {
      return c.json(
        {
          success: false,
          error:
            "Only Super Admin or a promoted Supervisor Admin can change a finalized leave decision.",
        },
        403
      )
    }

    const now = new Date()
    const reviewed = await db.transaction(async (tx) => {
      const changed = await tx
        .update(leaveRequests)
        .set({
          status: parsed.data.decision,
          reviewedById: session.user.id,
          reviewerNote: parsed.data.reviewerNote || null,
          reviewedAt: now,
        })
        .where(
          and(
            eq(leaveRequests.id, existing.id),
            eq(leaveRequests.status, existing.status)
          )
        )
        .returning({ id: leaveRequests.id })
      if (!changed.length) return false

      if (existing.employeeId !== session.user.id) {
        const decisionWord =
          parsed.data.decision === "approved" ? "Approved" : "Declined"
        await tx.insert(notifications).values({
          id: createId(),
          recipientUserId: existing.employeeId,
          title: isOverride
            ? `Leave Decision Changed to ${decisionWord}`
            : `Leave Request ${decisionWord}`,
          message: isOverride
            ? `${session.user.name} updated your leave request (${existing.startDate} to ${existing.endDate}) from ${existing.status} to ${parsed.data.decision}.`
            : `${session.user.name} ${parsed.data.decision} your request for ${existing.startDate} to ${existing.endDate}.`,
          type: "leave",
          href: "/leave",
          isRead: false,
        })
      }

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: isOverride
          ? `leave.override_${parsed.data.decision}`
          : `leave.${parsed.data.decision}`,
        entityType: "leave_request",
        entityId: existing.id,
        metadata: {
          previousStatus: existing.status,
          newStatus: parsed.data.decision,
          startDate: existing.startDate,
          endDate: existing.endDate,
          reviewerNote: parsed.data.reviewerNote,
        },
        ipAddress: session.ipAddress,
      })
      return true
    })
    if (!reviewed)
      return c.json(
        {
          success: false,
          error: "This request was already updated or cancelled.",
        },
        409
      )

    await invalidateCacheTags(
      "leave",
      "reports",
      "attendance",
      "grades",
      "rankings",
      "notifications",
      "audit"
    )
    return c.json({ success: true })
  }
)

leaveRoutes.post("/:id/cancel", requireAuth(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  if (!session.profile) {
    return c.json({ success: false, error: "Profile missing." }, 400)
  }
  const requestId = c.req.param("id")

  const existingRows = await db
    .select({
      id: leaveRequests.id,
      employeeId: leaveRequests.employeeId,
      status: leaveRequests.status,
    })
    .from(leaveRequests)
    .where(eq(leaveRequests.id, requestId))
    .limit(1)

  const existing = existingRows[0]
  if (!existing) {
    return c.json({ success: false, error: "Leave request not found." }, 404)
  }

  if (
    existing.employeeId !== session.profile.id &&
    !hasAdminAccess(session)
  ) {
    return c.json(
      {
        success: false,
        error: "You can only cancel your own pending leave requests.",
      },
      403
    )
  }

  if (existing.status !== "pending") {
    return c.json(
      { success: false, error: "Only pending requests can be cancelled." },
      409
    )
  }

  const cancelled = await db.transaction(async (tx) => {
    const rows = await tx
      .update(leaveRequests)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(leaveRequests.id, existing.id),
          eq(leaveRequests.status, "pending")
        )
      )
      .returning({ id: leaveRequests.id })

    if (rows.length) {
      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "leave.cancelled",
        entityType: "leave_request",
        entityId: existing.id,
        ipAddress: session.ipAddress,
      })
    }
    return rows
  })
  if (!cancelled.length)
    return c.json(
      {
        success: false,
        error: "This request was already reviewed or cancelled.",
      },
      409
    )

  await invalidateCacheTags("leave")
  return c.json({ success: true })
})
