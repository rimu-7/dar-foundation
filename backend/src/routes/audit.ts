import { and, desc, eq, gte, ilike, lte, or, type SQL, sql } from "drizzle-orm"
import { Hono } from "hono"
import { auditLogs, db, user } from "../db/index.js"
import { cachedQuery } from "../lib/cache.js"
import { getEatDateString } from "../lib/timezone.js"
import { type AppBindings, requireRole } from "../middleware/auth.js"

type AuditActionGroup =
  | "all"
  | "grade"
  | "task"
  | "employee"
  | "attendance"
  | "report"
  | "leave"
  | "ranking"
  | "session"

const VALID_GROUPS = new Set<AuditActionGroup>([
  "all",
  "grade",
  "task",
  "employee",
  "attendance",
  "report",
  "leave",
  "ranking",
  "session",
])

function buildGroupCondition(group: AuditActionGroup): SQL | undefined {
  switch (group) {
    case "grade":
      return ilike(auditLogs.action, "grade.%")
    case "task":
      return ilike(auditLogs.action, "task.%")
    case "employee":
      return or(
        ilike(auditLogs.action, "employee.%"),
        ilike(auditLogs.action, "department.%"),
        ilike(auditLogs.action, "user.%")
      )
    case "attendance":
      return or(
        ilike(auditLogs.action, "attendance.%"),
        ilike(auditLogs.action, "shift.%")
      )
    case "report":
      return ilike(auditLogs.action, "report.%")
    case "leave":
      return ilike(auditLogs.action, "leave.%")
    case "ranking":
      return ilike(auditLogs.action, "ranking%")
    case "session":
      return ilike(auditLogs.action, "session.%")
    default:
      return undefined
  }
}

export const auditRoutes = new Hono<AppBindings>()

auditRoutes.get("/", requireRole(["super_admin"]), async (c) => {
  const q = c.req.query()
  const todayEat = getEatDateString()
  const page = Math.max(1, Number(q.page) || 1)
  const rawPageSize = Number(q.pageSize) || 20
  const pageSize = [10, 20, 50].includes(rawPageSize) ? rawPageSize : 20
  const search = (q.search ?? q.q ?? "").trim()
  const rawGroup = (
    q.group ??
    q.actionGroup ??
    "all"
  ).trim() as AuditActionGroup
  const actionGroup: AuditActionGroup = VALID_GROUPS.has(rawGroup)
    ? rawGroup
    : "all"
  const rawDate = (q.date ?? "").trim()
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ""

  const cached = await cachedQuery(
    {
      key: `audit:pg:v1:${todayEat}:p=${page}:sz=${pageSize}:q=${search.toLowerCase()}:g=${actionGroup}:d=${date || "all"}`,
      tags: ["audit"],
      ttlSeconds: 180,
    },
    async () => {
      const conditions: SQL[] = []
      const groupCond = buildGroupCondition(actionGroup)
      if (groupCond) conditions.push(groupCond)

      if (date) {
        const startUtc = new Date(`${date}T00:00:00+03:00`)
        const endUtc = new Date(`${date}T23:59:59.999+03:00`)
        if (
          !Number.isNaN(startUtc.getTime()) &&
          !Number.isNaN(endUtc.getTime())
        ) {
          conditions.push(
            gte(auditLogs.createdAt, startUtc),
            lte(auditLogs.createdAt, endUtc)
          )
        }
      }

      if (search) {
        const pattern = `%${search}%`
        conditions.push(
          or(
            ilike(auditLogs.action, pattern),
            ilike(auditLogs.entityType, pattern),
            ilike(auditLogs.entityId, pattern),
            ilike(auditLogs.actorRole, pattern),
            ilike(user.name, pattern),
            ilike(user.email, pattern),
            ilike(auditLogs.ipAddress, pattern)
          )!
        )
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined
      const todayStartIso = new Date(`${todayEat}T00:00:00+03:00`).toISOString()

      const [summaryRows, countRows] = await Promise.all([
        db
          .select({
            totalEvents: sql<number>`COUNT(*)`,
            todayEvents: sql<number>`COALESCE(SUM(CASE WHEN ${auditLogs.createdAt} >= ${todayStartIso}::timestamptz THEN 1 ELSE 0 END), 0)`,
            gradeEvents: sql<number>`COALESCE(SUM(CASE WHEN ${auditLogs.action} LIKE 'grade.%' THEN 1 ELSE 0 END), 0)`,
            accountEvents: sql<number>`COALESCE(SUM(CASE WHEN ${auditLogs.action} LIKE 'employee.%' OR ${auditLogs.action} LIKE 'department.%' OR ${auditLogs.action} LIKE 'user.%' THEN 1 ELSE 0 END), 0)`,
            taskEvents: sql<number>`COALESCE(SUM(CASE WHEN ${auditLogs.action} LIKE 'task.%' THEN 1 ELSE 0 END), 0)`,
          })
          .from(auditLogs),
        db
          .select({ total: sql<number>`COUNT(*)` })
          .from(auditLogs)
          .leftJoin(user, eq(auditLogs.actorUserId, user.id))
          .where(whereClause),
      ])

      const total = Number(countRows[0]?.total ?? 0)
      const totalPages = Math.max(1, Math.ceil(total / pageSize))
      const safePage = Math.min(page, totalPages)
      const offset = (safePage - 1) * pageSize

      const rawRows = await db
        .select({
          id: auditLogs.id,
          actorUserId: auditLogs.actorUserId,
          actorName: user.name,
          actorEmail: user.email,
          actorImage: user.image,
          actorRole: auditLogs.actorRole,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          metadata: auditLogs.metadata,
          ipAddress: auditLogs.ipAddress,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(user, eq(auditLogs.actorUserId, user.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(pageSize)
        .offset(offset)

      const s = summaryRows[0]
      return {
        todayEat,
        rows: rawRows.map((row) => ({
          ...row,
          actorName: row.actorName ?? null,
          actorEmail: row.actorEmail ?? null,
          actorImage: row.actorImage ?? null,
          metadata: row.metadata ?? null,
          ipAddress: row.ipAddress ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
        summary: {
          totalEvents: Number(s?.totalEvents ?? 0),
          todayEvents: Number(s?.todayEvents ?? 0),
          gradeEvents: Number(s?.gradeEvents ?? 0),
          accountEvents: Number(s?.accountEvents ?? 0),
          taskEvents: Number(s?.taskEvents ?? 0),
        },
        pagination: {
          page: safePage,
          pageSize,
          total,
          totalPages,
        },
        filters: {
          search,
          actionGroup,
          date,
        },
      }
    }
  )

  return c.json(cached.data)
})
