import { taskRecipients } from "../lib/task-directory.js"
import { calendarDate } from "../lib/validation.js"
import { requestDb } from "../middleware/idempotency.js"
import { randomUUID } from "node:crypto"
import { sql, and, desc, eq, inArray, or, ilike } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import {
  departments,
  employeeProfiles,
  notifications,
  taskAssignments,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import { getEatDateString } from "../lib/timezone.js"
import {
  type AppBindings,
  requireAuth,
  requireRole,
  requireStaff,
} from "../middleware/auth.js"

const dispatchTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Task title must be at least 3 characters")
    .max(200),
  contentMarkdown: z
    .string()
    .trim()
    .min(5, "Please write the task brief before sending")
    .max(12000),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  dueDate: z
    .union([calendarDate, z.literal("")])
    .optional()
    .default(""),
  recipientIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one recipient")
    .max(100),
  parentTaskId: z.string().trim().optional(),
})

const updateTaskStatusSchema = z.object({
  status: z.enum(["pending", "in_progress", "completed"]),
  completionNote: z.string().trim().max(2000).optional().default(""),
  completionAttachments: z
    .array(z.string().url())
    .max(3)
    .optional()
    .default([]),
})

export const taskRoutes = new Hono<AppBindings>()

taskRoutes.get("/", requireAuth(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const viewerId = session.user.id
  const viewerRole = session.user.role
  const parsedQuery = z
    .object({
      page: z.coerce.number().int().min(1).max(1000000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
      recipientPage: z.coerce.number().int().min(1).max(1000000).default(1),
      recipientSearch: z.string().trim().max(100).default(""),
      search: z.string().trim().max(100).default(""),
      section: z
        .enum(["all", "inbox", "sent"])
        .default(viewerRole === "super_admin" ? "all" : "inbox"),
      status: z
        .enum([
          "all",
          "pending",
          "in_progress",
          "completed",
          "delegated",
          "overdue",
          "due_today",
        ])
        .default("all"),
      priority: z
        .enum(["all", "low", "normal", "high", "urgent"])
        .default("all"),
    })
    .safeParse(c.req.query())
  if (!parsedQuery.success)
    return c.json({ error: "Invalid task filters" }, 400)
  const q = parsedQuery.data,
    { page, pageSize, recipientPage } = q
  const todayEat = getEatDateString()

  const cached = await cachedQuery(
    {
      key: `tasks:pg:v1:${viewerRole}:${viewerId}:${JSON.stringify(q)}`,
      tags: ["tasks", "employees", "departments"],
      ttlSeconds: 180,
    },
    async () => {
      const senderProf = alias(employeeProfiles, "task_sender_prof")
      const senderUser = alias(user, "task_sender_user")
      const recipProf = alias(employeeProfiles, "task_recip_prof")
      const recipUser = alias(user, "task_recip_user")
      const recipDept = alias(departments, "task_recip_dept")
      const parentTask = alias(taskAssignments, "parent_task")

      const recipientResult = await taskRecipients(
        c,
        recipientPage,
        q.recipientSearch
      )
      const recipients = recipientResult.items

      const scopeWhere =
        viewerRole === "super_admin"
          ? undefined
          : or(
              eq(taskAssignments.recipientId, viewerId),
              eq(taskAssignments.senderId, viewerId)
            )

      const whereClause = and(
        scopeWhere,
        q.section === "inbox"
          ? eq(taskAssignments.recipientId, viewerId)
          : q.section === "sent"
            ? eq(taskAssignments.senderId, viewerId)
            : undefined,
        q.status === "overdue"
          ? sql`${taskAssignments.status} NOT IN ('completed','delegated') AND ${taskAssignments.dueDate}<${todayEat}`
          : q.status === "due_today"
            ? sql`${taskAssignments.status} NOT IN ('completed','delegated') AND ${taskAssignments.dueDate}=${todayEat}`
            : q.status !== "all"
              ? eq(taskAssignments.status, q.status)
              : undefined,
        q.priority !== "all"
          ? eq(taskAssignments.priority, q.priority)
          : undefined,
        q.search
          ? or(
              ilike(taskAssignments.title, `%${q.search}%`),
              ilike(taskAssignments.contentMarkdown, `%${q.search}%`),
              sql`EXISTS (SELECT 1 FROM "user" u WHERE (u.id=${taskAssignments.senderId} OR u.id=${taskAssignments.recipientId}) AND u.name ILIKE ${"%" + q.search + "%"})`
            )
          : undefined
      )
      const [filtered] = await db
        .select({ totalCount: sql<number>`COUNT(*)` })
        .from(taskAssignments)
        .where(whereClause)

      const rawTasks = await db
        .select({
          id: taskAssignments.id,
          parentTaskId: taskAssignments.parentTaskId,
          parentTaskTitle: parentTask.title,
          title: taskAssignments.title,
          contentMarkdown: taskAssignments.contentMarkdown,
          priority: taskAssignments.priority,
          status: taskAssignments.status,
          dueDate: taskAssignments.dueDate,
          senderId: taskAssignments.senderId,
          senderName: senderUser.name,
          senderCode: senderProf.employeeCode,
          senderEmail: senderUser.email,
          senderPhone: senderProf.phone,
          senderImage: senderUser.image,
          senderRole: taskAssignments.senderRole,
          recipientId: taskAssignments.recipientId,
          recipientName: recipUser.name,
          recipientCode: recipProf.employeeCode,
          recipientEmail: recipUser.email,
          recipientPhone: recipProf.phone,
          recipientImage: recipUser.image,
          recipientRole: taskAssignments.recipientRole,
          recipientDepartmentCode: recipDept.code,
          completionNote: taskAssignments.completionNote,
          completionAttachments: taskAssignments.completionAttachments,
          completedAt: taskAssignments.completedAt,
          createdAt: taskAssignments.createdAt,
          updatedAt: taskAssignments.updatedAt,
        })
        .from(taskAssignments)
        .innerJoin(senderProf, eq(taskAssignments.senderId, senderProf.id))
        .innerJoin(senderUser, eq(senderProf.id, senderUser.id))
        .innerJoin(recipProf, eq(taskAssignments.recipientId, recipProf.id))
        .innerJoin(recipUser, eq(recipProf.id, recipUser.id))
        .leftJoin(recipDept, eq(recipProf.departmentId, recipDept.id))
        .leftJoin(parentTask, eq(taskAssignments.parentTaskId, parentTask.id))
        .where(whereClause)
        .orderBy(desc(taskAssignments.createdAt), taskAssignments.id)
        .limit(pageSize)
        .offset((page - 1) * pageSize)

      const childRows = rawTasks.length
        ? await db
            .select({
              id: taskAssignments.id,
              parentTaskId: taskAssignments.parentTaskId,
              recipientId: taskAssignments.recipientId,
              recipientName: recipUser.name,
              recipientCode: recipProf.employeeCode,
              recipientEmail: recipUser.email,
              recipientPhone: recipProf.phone,
              recipientImage: recipUser.image,
              status: taskAssignments.status,
              priority: taskAssignments.priority,
              completedAt: taskAssignments.completedAt,
              completionNote: taskAssignments.completionNote,
            })
            .from(taskAssignments)
            .innerJoin(recipProf, eq(taskAssignments.recipientId, recipProf.id))
            .innerJoin(recipUser, eq(recipProf.id, recipUser.id))
            .where(
              sql`${taskAssignments.id} IN (SELECT id FROM (SELECT id,row_number() OVER(PARTITION BY parent_task_id ORDER BY created_at,id) AS position FROM task_assignments WHERE parent_task_id=ANY(${sql.param(rawTasks.map((row) => row.id))}::varchar[])) preview WHERE position<=3)`
            )
            .orderBy(taskAssignments.createdAt, taskAssignments.id)
            .limit(300)
        : []
      const childCounts = rawTasks.length
        ? await db
            .select({
              parentId: taskAssignments.parentTaskId,
              count: sql<number>`COUNT(*)`,
            })
            .from(taskAssignments)
            .where(
              inArray(
                taskAssignments.parentTaskId,
                rawTasks.map((row) => row.id)
              )
            )
            .groupBy(taskAssignments.parentTaskId)
        : []
      const childCountMap = new Map(
        childCounts.map((row) => [row.parentId, Number(row.count)])
      )
      const childrenByParent = new Map<
        string,
        Array<{
          id: string
          recipientId: string
          recipientName: string
          recipientCode: string
          recipientEmail: string
          recipientPhone: string
          recipientImage: string | null
          status: string
          priority: string
          completedAt: string | null
          completionNote: string | null
        }>
      >()

      for (const row of childRows) {
        if (!row.parentTaskId) continue
        const list = childrenByParent.get(row.parentTaskId) ?? []
        list.push({
          id: row.id,
          recipientId: row.recipientId,
          recipientName: row.recipientName,
          recipientCode: row.recipientCode,
          recipientEmail: row.recipientEmail,
          recipientPhone: row.recipientPhone ?? "",
          recipientImage: row.recipientImage ?? null,
          status: row.status,
          priority: row.priority,
          completedAt: row.completedAt ? row.completedAt.toISOString() : null,
          completionNote: row.completionNote ?? null,
        })
        childrenByParent.set(row.parentTaskId, list)
      }

      const todayMs = new Date(`${todayEat}T00:00:00Z`).getTime()
      const entries = rawTasks.map((row) => {
        const isTerminal =
          row.status === "completed" || row.status === "delegated"
        const isOverdue = Boolean(
          row.dueDate && !isTerminal && row.dueDate < todayEat
        )
        const isDueToday = Boolean(
          row.dueDate && !isTerminal && row.dueDate === todayEat
        )
        let daysOverdue = 0
        if (isOverdue && row.dueDate) {
          const dueMs = new Date(`${row.dueDate}T00:00:00Z`).getTime()
          daysOverdue = Math.max(1, Math.round((todayMs - dueMs) / 86_400_000))
        }
        return {
          ...row,
          recipientDepartmentCode: row.recipientDepartmentCode ?? "GEN",
          completionAttachments: Array.isArray(row.completionAttachments)
            ? row.completionAttachments
            : [],
          completedAt: row.completedAt ? row.completedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          isOverdue,
          isDueToday,
          daysOverdue,
          delegatedChildren: childrenByParent.get(row.id) ?? [],
          delegatedChildCount: childCountMap.get(row.id) ?? 0,
          delegatedChildrenMayBeTruncated:
            (childCountMap.get(row.id) ?? 0) >
            (childrenByParent.get(row.id)?.length ?? 0),
        }
      })

      const inboxTasks = entries.filter((e) => e.recipientId === viewerId)
      const sentTasks = entries.filter((e) => e.senderId === viewerId)

      const [counts] = await db
        .select({
          totalCount: sql<number>`COUNT(*)`,
          inboxTotal: sql<number>`COUNT(*) FILTER(WHERE recipient_id=${viewerId})`,
          sentTotal: sql<number>`COUNT(*) FILTER(WHERE sender_id=${viewerId})`,
          pendingCount: sql<number>`COUNT(*) FILTER(WHERE status='pending')`,
          inProgressCount: sql<number>`COUNT(*) FILTER(WHERE status='in_progress')`,
          delegatedCount: sql<number>`COUNT(*) FILTER(WHERE status='delegated')`,
          completedCount: sql<number>`COUNT(*) FILTER(WHERE status='completed')`,
          urgentHighCount: sql<number>`COUNT(*) FILTER(WHERE status<>'completed' AND priority IN ('urgent','high'))`,
          overdueCount: sql<number>`COUNT(*) FILTER(WHERE status NOT IN ('completed','delegated') AND due_date<${todayEat})`,
          dueTodayCount: sql<number>`COUNT(*) FILTER(WHERE status NOT IN ('completed','delegated') AND due_date=${todayEat})`,
        })
        .from(taskAssignments)
        .where(scopeWhere)
      return {
        todayEat,
        viewerRole,
        viewerId,
        canSendTasks:
          viewerRole === "super_admin" || viewerRole === "supervisor",
        recipients,
        inboxTasks,
        sentTasks,
        allOrgTasks: viewerRole === "super_admin" ? entries : [],
        summary: Object.fromEntries(
          Object.entries(counts!).map(([k, v]) => [k, Number(v)])
        ),
        filters: {
          section: q.section,
          search: q.search,
          status: q.status,
          priority: q.priority,
        },
        pagination: {
          page,
          pageSize,
          totalCount: Number(filtered!.totalCount),
          totalPages: Math.max(
            1,
            Math.ceil(Number(filtered!.totalCount) / pageSize)
          ),
        },
        recipientPagination: recipientResult.pagination,
      }
    }
  )

  return c.json(cached.data)
})

taskRoutes.get(
  "/recipients",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const parsed = z
      .object({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
        search: z.string().trim().max(100).default(""),
      })
      .safeParse(c.req.query())
    if (!parsed.success)
      return c.json({ error: "Invalid recipient filters" }, 400)
    return c.json(await taskRecipients(c, parsed.data.page, parsed.data.search))
  }
)

taskRoutes.post("/", requireRole(["super_admin", "supervisor"]), async (c) => {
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
  const parsed = dispatchTaskSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid task details.",
      },
      400
    )
  }

  const senderRole = session.user.role
  const senderId = session.user.id
  const uniqueRecipientIds = Array.from(new Set(parsed.data.recipientIds))

  const targetRows = await db
    .select({
      id: employeeProfiles.id,
      name: user.name,
      role: user.role,
      supervisorId: employeeProfiles.supervisorId,
      isActive: employeeProfiles.isActive,
      banned: user.banned,
    })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .where(inArray(employeeProfiles.id, uniqueRecipientIds))

  if (targetRows.length !== uniqueRecipientIds.length) {
    return c.json(
      {
        success: false,
        error: "One or more selected recipients do not exist.",
      },
      400
    )
  }

  for (const r of targetRows) {
    if (!r.isActive || r.banned) {
      return c.json(
        {
          success: false,
          error: `${r.name} is inactive and cannot receive new tasks.`,
        },
        400
      )
    }
    if (senderRole === "super_admin" && r.role !== "supervisor") {
      return c.json(
        {
          success: false,
          error:
            "Admins dispatch tasks to Supervisors, who then delegate them to their Employees.",
        },
        400
      )
    }
    if (senderRole === "supervisor" && r.supervisorId !== senderId) {
      return c.json(
        {
          success: false,
          error: `You can only assign tasks to employees under your supervision (${r.name} is not in your team).`,
        },
        403
      )
    }
  }

  let validatedParentId: string | null = null
  if (parsed.data.parentTaskId) {
    const parentRows = await db
      .select({
        id: taskAssignments.id,
        recipientId: taskAssignments.recipientId,
      })
      .from(taskAssignments)
      .where(eq(taskAssignments.id, parsed.data.parentTaskId))
      .limit(1)

    const parent = parentRows[0]
    if (!parent) {
      return c.json(
        { success: false, error: "Original Admin task not found." },
        404
      )
    }
    if (senderRole !== "super_admin" && parent.recipientId !== senderId) {
      return c.json(
        {
          success: false,
          error: "You can only delegate tasks that were assigned to you.",
        },
        403
      )
    }
    validatedParentId = parent.id
  }

  const now = new Date()
  const priorityLabel =
    parsed.data.priority === "urgent"
      ? " [URGENT]"
      : parsed.data.priority === "high"
        ? " [HIGH]"
        : ""

  const createdIds: string[] = []
  await db.transaction(async (tx) => {
    const rowsToInsert = targetRows.map((recip) => {
      const id = randomUUID()
      createdIds.push(id)
      return {
        id,
        parentTaskId: validatedParentId,
        title: parsed.data.title,
        contentMarkdown: parsed.data.contentMarkdown,
        priority: parsed.data.priority,
        status: "pending",
        dueDate: parsed.data.dueDate || null,
        senderId,
        recipientId: recip.id,
        senderRole,
        recipientRole: recip.role,
        createdAt: now,
        updatedAt: now,
      }
    })

    await tx.insert(taskAssignments).values(rowsToInsert)

    if (validatedParentId) {
      const changed = await tx
        .update(taskAssignments)
        .set({ status: "delegated" })
        .where(
          and(
            eq(taskAssignments.id, validatedParentId),
            inArray(taskAssignments.status, [
              "pending",
              "in_progress",
              "delegated",
            ]),
            senderRole === "supervisor"
              ? eq(taskAssignments.recipientId, senderId)
              : undefined
          )
        )
        .returning({ id: taskAssignments.id })
      if (!changed.length)
        throw new HTTPException(409, {
          message:
            "The original task is completed or changed; refresh before delegating.",
        })
    }

    await tx.insert(notifications).values(
      targetRows.map((recip) => ({
        id: randomUUID(),
        recipientUserId: recip.id,
        title: `New Official Task${priorityLabel}`,
        message: `${session.user.name} assigned "${parsed.data.title}"${parsed.data.dueDate ? ` (Due ${parsed.data.dueDate})` : ""}.`,
        type: "task",
        href: "/tasks",
        isRead: false,
      }))
    )

    await logAudit({
      actorUserId: session.user.id,
      actorRole: senderRole,
      action: validatedParentId ? "task.delegated" : "task.dispatched",
      entityType: "task_assignment",
      entityId: createdIds[0] ?? randomUUID(),
      metadata: {
        title: parsed.data.title,
        priority: parsed.data.priority,
        recipientCount: targetRows.length,
        parentTaskId: validatedParentId,
      },
      ipAddress: session.ipAddress,
    })
  })

  await invalidateCacheTags("tasks", "notifications")
  return c.json(
    {
      success: true,
      data: { createdCount: createdIds.length, ids: createdIds },
    },
    201
  )
})

taskRoutes.patch("/:id/status", requireStaff(), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const taskId = c.req.param("id")
  const body = await c.req.json().catch(() => null)
  const parsed = updateTaskStatusSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid task status update.",
      },
      400
    )
  }

  const existingRows = await db
    .select({
      id: taskAssignments.id,
      title: taskAssignments.title,
      senderId: taskAssignments.senderId,
      recipientId: taskAssignments.recipientId,
      status: taskAssignments.status,
    })
    .from(taskAssignments)
    .where(eq(taskAssignments.id, taskId))
    .limit(1)

  const existing = existingRows[0]
  if (!existing) {
    return c.json({ success: false, error: "Task record not found." }, 404)
  }

  const viewerId = session.user.id
  const isRecipient = viewerId === existing.recipientId
  const isSender = viewerId === existing.senderId

  if (!isRecipient && !isSender) {
    return c.json(
      { success: false, error: "You are not authorized to update this task." },
      403
    )
  }

  const now = new Date()
  const transitioned = await db.transaction(async (tx) => {
    const changed = await tx
      .update(taskAssignments)
      .set({
        status: parsed.data.status,
        completionNote: parsed.data.completionNote || null,
        completionAttachments: parsed.data.completionAttachments,
        completedAt: parsed.data.status === "completed" ? now : null,
      })
      .where(
        and(
          eq(taskAssignments.id, existing.id),
          eq(taskAssignments.status, existing.status)
        )
      )
      .returning({ id: taskAssignments.id })
    if (!changed.length) return false

    if (
      parsed.data.status === "completed" &&
      existing.status !== "completed" &&
      isRecipient
    ) {
      await tx.insert(notifications).values({
        id: randomUUID(),
        recipientUserId: existing.senderId,
        title: "Task Completed",
        message: `${session.user.name} completed "${existing.title}".`,
        type: "task",
        href: "/tasks",
        isRead: false,
      })
    }

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "task.status_updated",
      entityType: "task_assignment",
      entityId: existing.id,
      metadata: {
        previousStatus: existing.status,
        newStatus: parsed.data.status,
      },
      ipAddress: session.ipAddress,
    })
    return true
  })
  if (!transitioned)
    return c.json(
      {
        success: false,
        error: "Task changed while you were editing. Refresh and try again.",
      },
      409
    )

  await invalidateCacheTags("tasks", "notifications")
  return c.json({ success: true })
})

taskRoutes.post(
  "/:id/remind",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    const taskId = c.req.param("id")

    const existingRows = await db
      .select({
        id: taskAssignments.id,
        title: taskAssignments.title,
        dueDate: taskAssignments.dueDate,
        senderId: taskAssignments.senderId,
        recipientId: taskAssignments.recipientId,
      })
      .from(taskAssignments)
      .where(eq(taskAssignments.id, taskId))
      .limit(1)

    const existing = existingRows[0]
    if (!existing) {
      return c.json({ success: false, error: "Task not found." }, 404)
    }

    if (
      session.user.role !== "super_admin" &&
      existing.senderId !== session.user.id
    ) {
      return c.json(
        {
          success: false,
          error: "Only the dispatcher or Super Admin can nudge this task.",
        },
        403
      )
    }

    await db.transaction(async (tx) => {
      await tx.insert(notifications).values({
        id: randomUUID(),
        recipientUserId: existing.recipientId,
        title: "Task Reminder Nudge",
        message: `${session.user.name} sent a reminder on "${existing.title}"${existing.dueDate ? ` (Due ${existing.dueDate})` : ""}.`,
        type: "task_reminder",
        href: "/tasks",
        isRead: false,
      })

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "task.reminded",
        entityType: "task_assignment",
        entityId: existing.id,
        ipAddress: session.ipAddress,
      })
    })

    await invalidateCacheTags("notifications")
    return c.json({ success: true })
  }
)

taskRoutes.delete(
  "/:id",
  requireRole(["super_admin", "supervisor"]),
  async (c) => {
    const db = requestDb(c)
    const session = c.get("sessionContext")!
    const taskId = c.req.param("id")

    const existingRows = await db
      .select({
        id: taskAssignments.id,
        title: taskAssignments.title,
        senderId: taskAssignments.senderId,
      })
      .from(taskAssignments)
      .where(eq(taskAssignments.id, taskId))
      .limit(1)

    const existing = existingRows[0]
    if (!existing) {
      return c.json({ success: false, error: "Task not found." }, 404)
    }

    if (
      session.user.role !== "super_admin" &&
      existing.senderId !== session.user.id
    ) {
      return c.json(
        {
          success: false,
          error: "Only the sender or Super Admin can recall this task.",
        },
        403
      )
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(taskAssignments)
        .where(eq(taskAssignments.id, existing.id))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "task.deleted",
        entityType: "task_assignment",
        entityId: existing.id,
        metadata: { title: existing.title },
        ipAddress: session.ipAddress,
      })
    })

    await invalidateCacheTags("tasks")
    return c.json({ success: true })
  }
)

// A separate detail page keeps very large legacy delegations reachable without unbounded list responses.
taskRoutes.get("/:id/children", requireAuth(), async (c) => {
  const db = requestDb(c),
    actor = c.get("sessionContext")!,
    id = c.req.param("id"),
    q = c.req.query(),
    page = Number(q.page) || 1,
    pageSize = Math.min(100, Number(q.pageSize) || 50)
  const [parent] = await db
    .select({
      senderId: taskAssignments.senderId,
      recipientId: taskAssignments.recipientId,
    })
    .from(taskAssignments)
    .where(eq(taskAssignments.id, id))
    .limit(1)
  if (
    !parent ||
    (actor.user.role !== "super_admin" &&
      parent.senderId !== actor.user.id &&
      parent.recipientId !== actor.user.id)
  )
    return c.json({ error: "Task not found" }, 404)
  const [rows, counts] = await Promise.all([
    db
      .select({
        id: taskAssignments.id,
        recipientId: taskAssignments.recipientId,
        recipientName: user.name,
        status: taskAssignments.status,
        priority: taskAssignments.priority,
        completedAt: taskAssignments.completedAt,
        completionNote: taskAssignments.completionNote,
      })
      .from(taskAssignments)
      .innerJoin(user, eq(user.id, taskAssignments.recipientId))
      .where(eq(taskAssignments.parentTaskId, id))
      .orderBy(taskAssignments.createdAt, taskAssignments.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(taskAssignments)
      .where(eq(taskAssignments.parentTaskId, id)),
  ])
  const totalCount = Number(counts[0]!.count)
  return c.json({
    items: rows,
    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    },
  })
})
