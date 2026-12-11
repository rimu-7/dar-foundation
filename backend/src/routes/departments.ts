import { lockEmployeeManagement } from "../lib/employee-policy.js"
import { HTTPException } from "hono/http-exception"
import { requestDb } from "../middleware/idempotency.js"
import { and, desc, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { createId } from "../lib/id.js"
import { z } from "zod"
import { db, departments, employeeProfiles } from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import {
  type AppBindings,
  requireAuth,
  requireRole,
} from "../middleware/auth.js"

const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().default(""),
})

const updateDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean(),
})

export const departmentRoutes = new Hono<AppBindings>()

departmentRoutes.get("/", requireAuth(), async (c) => {
  const cached = await cachedQuery(
    {
      key: "departments:pg:list:v1",
      tags: ["departments", "employees"],
      ttlSeconds: 300,
    },
    async () => {
      const rows = await db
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
        .orderBy(desc(departments.isActive), departments.name)

      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        description: r.description ?? null,
        isActive: Boolean(r.isActive),
        memberCount: Number(r.memberCount ?? 0),
      }))
    }
  )

  return c.json({ departments: cached.data })
})

departmentRoutes.get("/:id", requireAuth(), async (c) => {
  const departmentId = c.req.param("id").trim()
  if (!departmentId || departmentId.length > 36) {
    return c.json({ error: "Invalid department ID." }, 400)
  }

  const cached = await cachedQuery(
    {
      key: `departments:pg:detail:v1:${departmentId}`,
      tags: ["departments", "employees"],
      ttlSeconds: 300,
    },
    async () => {
      const [row] = await db
        .select({
          id: departments.id,
          name: departments.name,
          code: departments.code,
          description: departments.description,
          isActive: departments.isActive,
          createdAt: departments.createdAt,
          updatedAt: departments.updatedAt,
          memberCount: sql<number>`COUNT(CASE WHEN ${employeeProfiles.isActive} = true THEN 1 END)`,
          inactiveMemberCount: sql<number>`COUNT(CASE WHEN ${employeeProfiles.isActive} = false THEN 1 END)`,
        })
        .from(departments)
        .leftJoin(
          employeeProfiles,
          eq(employeeProfiles.departmentId, departments.id)
        )
        .where(eq(departments.id, departmentId))
        .groupBy(
          departments.id,
          departments.name,
          departments.code,
          departments.description,
          departments.isActive,
          departments.createdAt,
          departments.updatedAt
        )
        .limit(1)

      if (!row) return null

      return {
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description ?? null,
        isActive: Boolean(row.isActive),
        memberCount: Number(row.memberCount ?? 0),
        inactiveMemberCount: Number(row.inactiveMemberCount ?? 0),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }
    }
  )

  if (!cached.data) {
    return c.json({ error: "Department not found." }, 404)
  }

  return c.json({ department: cached.data })
})

departmentRoutes.post("/", requireRole(["super_admin"]), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = createDepartmentSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid department payload.",
      },
      400
    )
  }

  const id = createId()
  try {
    await db.transaction(async (tx) => {
      await lockEmployeeManagement(tx, session.user.id)

      await tx.insert(departments).values({
        id,
        name: parsed.data.name,
        code: parsed.data.code,
        description: parsed.data.description || null,
        isActive: true,
      })

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "department.create",
        entityType: "department",
        entityId: id,
        metadata: { name: parsed.data.name, code: parsed.data.code },
        ipAddress: session.ipAddress,
      })
    })
  } catch (error) {
    if (
      ((error as { cause?: { code?: string }; code?: string }).cause?.code ??
        (error as { code?: string }).code) !== "23505"
    )
      throw error
    return c.json(
      { success: false, error: "Department name or code already exists." },
      409
    )
  }

  await invalidateCacheTags("departments", "employees")
  return c.json({ success: true, data: { id } }, 201)
})

departmentRoutes.patch("/:id", requireRole(["super_admin"]), async (c) => {
  const db = requestDb(c)
  const session = c.get("sessionContext")!
  const departmentId = c.req.param("id")
  const body = await c.req.json().catch(() => null)
  const parsed = updateDepartmentSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid department payload.",
      },
      400
    )
  }

  const existingRows = await db
    .select({
      id: departments.id,
      name: departments.name,
      code: departments.code,
      isActive: departments.isActive,
    })
    .from(departments)
    .where(eq(departments.id, departmentId))
    .limit(1)

  const existing = existingRows[0]
  if (!existing) {
    return c.json(
      { success: false, error: "Department record not found." },
      404
    )
  }

  if (existing.isActive && !parsed.data.isActive) {
    const activeMembers = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(employeeProfiles)
      .where(
        and(
          eq(employeeProfiles.departmentId, existing.id),
          eq(employeeProfiles.isActive, true)
        )
      )
    if (Number(activeMembers[0]?.count ?? 0) > 0) {
      return c.json(
        {
          success: false,
          error:
            "Reassign active employees out of this department before archiving it.",
        },
        409
      )
    }
  }

  try {
    await db.transaction(async (tx) => {
      await lockEmployeeManagement(tx, session.user.id)
      if (!parsed.data.isActive) {
        const [active] = await tx
          .select({ id: employeeProfiles.id })
          .from(employeeProfiles)
          .where(
            and(
              eq(employeeProfiles.departmentId, departmentId),
              eq(employeeProfiles.isActive, true)
            )
          )
          .limit(1)
        if (active)
          throw new HTTPException(409, {
            message:
              "Reassign active employees before archiving this department.",
          })
      }

      await db
        .update(departments)
        .set({
          name: parsed.data.name,
          code: parsed.data.code,
          description: parsed.data.description || null,
          isActive: parsed.data.isActive,
        })
        .where(eq(departments.id, departmentId))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "department.update",
        entityType: "department",
        entityId: departmentId,
        metadata: {
          previousName: existing.name,
          previousCode: existing.code,
          name: parsed.data.name,
          code: parsed.data.code,
          isActive: parsed.data.isActive,
        },
        ipAddress: session.ipAddress,
      })
    })
  } catch (error) {
    if (
      ((error as { cause?: { code?: string }; code?: string }).cause?.code ??
        (error as { code?: string }).code) !== "23505"
    )
      throw error
    return c.json(
      {
        success: false,
        error: "Another department already uses this name or code.",
      },
      409
    )
  }

  await invalidateCacheTags("departments", "employees")
  return c.json({ success: true })
})
