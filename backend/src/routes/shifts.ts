import { lockEmployeeManagement } from "../lib/employee-policy.js"
import { HTTPException } from "hono/http-exception"
import { createId } from "../lib/id.js"
import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import { db, employeeProfiles, shifts, user } from "../db/index.js"
import { STAFF_ROLES } from "../lib/permissions.js"
import { logAudit } from "../lib/audit.js"
import { cachedQuery, invalidateCacheTags } from "../lib/cache.js"
import {
  type AppBindings,
  isOwnerSuperAdmin,
  requireAdminAccess,
} from "../middleware/auth.js"

const saveShiftSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Shift name is required").max(100),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Start time must be HH:mm"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "End time must be HH:mm"),
  gracePeriodMinutes: z.coerce.number().int().min(0).max(180),
  isFlexible: z.boolean(),
  requiredDailyMinutes: z.coerce.number().int().min(60).max(960),
  workingDays: z
    .array(z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]))
    .min(1, "Select at least one working day"),
  isActive: z.boolean(),
})

const assignShiftSchema = z.object({
  shiftId: z.string().min(1, "Select a shift"),
  employeeIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one employee"),
})

export const shiftRoutes = new Hono<AppBindings>()

shiftRoutes.get("/", requireAdminAccess(), async (c) => {
  const cached = await cachedQuery(
    {
      key: "shifts:pg:page:v2",
      tags: ["shifts", "employees"],
      ttlSeconds: 300,
    },
    async () => {
      const [shiftRows, staffRows] = await Promise.all([
        db
          .select({
            id: shifts.id,
            name: shifts.name,
            startTime: shifts.startTime,
            endTime: shifts.endTime,
            gracePeriodMinutes: shifts.gracePeriodMinutes,
            isFlexible: shifts.isFlexible,
            requiredDailyMinutes: shifts.requiredDailyMinutes,
            workingDays: shifts.workingDays,
            isActive: shifts.isActive,
            assignedCount: sql<number>`COUNT(${employeeProfiles.id}) FILTER (WHERE ${inArray(user.role, [...STAFF_ROLES])})`,
          })
          .from(shifts)
          .leftJoin(employeeProfiles, eq(employeeProfiles.shiftId, shifts.id))
          .leftJoin(user, eq(employeeProfiles.id, user.id))
          .groupBy(
            shifts.id,
            shifts.name,
            shifts.startTime,
            shifts.endTime,
            shifts.gracePeriodMinutes,
            shifts.isFlexible,
            shifts.requiredDailyMinutes,
            shifts.workingDays,
            shifts.isActive
          )
          .orderBy(desc(shifts.isActive), shifts.name),
        db
          .select({
            id: employeeProfiles.id,
            employeeCode: employeeProfiles.employeeCode,
            name: user.name,
            image: user.image,
            shiftId: employeeProfiles.shiftId,
            jobTitle: employeeProfiles.jobTitle,
          })
          .from(employeeProfiles)
          .innerJoin(user, eq(employeeProfiles.id, user.id))
          .where(
            and(
              eq(employeeProfiles.isActive, true),
              inArray(user.role, [...STAFF_ROLES])
            )
          )
          .orderBy(employeeProfiles.employeeCode),
      ])

      return {
        shifts: shiftRows.map((s) => ({
          ...s,
          workingDays: Array.isArray(s.workingDays) ? s.workingDays : [],
          assignedCount: Number(s.assignedCount ?? 0),
        })),
        employees: staffRows,
      }
    }
  )

  return c.json(cached.data)
})

async function handleSaveShift(
  rawBody: unknown,
  explicitId: string | undefined,
  session: NonNullable<AppBindings["Variables"]["sessionContext"]>
) {
  const payload =
    rawBody && typeof rawBody === "object"
      ? {
          ...(rawBody as Record<string, unknown>),
          id: explicitId ?? (rawBody as Record<string, unknown>).id,
        }
      : rawBody
  const parsed = saveShiftSchema.safeParse(payload)
  if (!parsed.success) {
    return {
      status: 400 as const,
      body: {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid shift payload.",
      },
    }
  }

  const shiftId = parsed.data.id || createId()

  try {
    await db.transaction(async (tx) => {
      await lockEmployeeManagement(tx, session.user.id)
      if (parsed.data.id) {
        const updated = await tx
          .update(shifts)
          .set({
            name: parsed.data.name,
            startTime: parsed.data.startTime,
            endTime: parsed.data.endTime,
            gracePeriodMinutes: parsed.data.gracePeriodMinutes,
            isFlexible: parsed.data.isFlexible,
            requiredDailyMinutes: parsed.data.requiredDailyMinutes,
            workingDays: parsed.data.workingDays,
            isActive: parsed.data.isActive,
          })
          .where(eq(shifts.id, parsed.data.id))
          .returning({ id: shifts.id })

        if (updated.length === 0) {
          throw new HTTPException(404, { message: "Shift not found." })
        }
      } else {
        await tx.insert(shifts).values({
          id: shiftId,
          name: parsed.data.name,
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          gracePeriodMinutes: parsed.data.gracePeriodMinutes,
          isFlexible: parsed.data.isFlexible,
          requiredDailyMinutes: parsed.data.requiredDailyMinutes,
          workingDays: parsed.data.workingDays,
          isActive: parsed.data.isActive,
        })
      }
      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "shift.save",
        entityType: "shift",
        entityId: shiftId,
        metadata: {
          name: parsed.data.name,
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          isFlexible: parsed.data.isFlexible,
        },
        ipAddress: session.ipAddress,
      })
    })
  } catch (error) {
    if (error instanceof HTTPException)
      return {
        status: 404 as const,
        body: { success: false, error: error.message },
      }
    if (
      ((error as { cause?: { code?: string }; code?: string }).cause?.code ??
        (error as { code?: string }).code) !== "23505"
    )
      throw error
    return {
      status: 409 as const,
      body: { success: false, error: "A shift with this name already exists." },
    }
  }

  await invalidateCacheTags("shifts", "employees", "attendance")
  return {
    status: parsed.data.id ? (200 as const) : (201 as const),
    body: { success: true, data: { id: shiftId } },
  }
}

shiftRoutes.post("/", requireAdminAccess(), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const result = await handleSaveShift(body, undefined, session)
  return c.json(result.body, result.status)
})

shiftRoutes.put("/:id", requireAdminAccess(), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const result = await handleSaveShift(body, c.req.param("id"), session)
  return c.json(result.body, result.status)
})

shiftRoutes.post("/assign", requireAdminAccess(), async (c) => {
  const session = c.get("sessionContext")!
  const body = await c.req.json().catch(() => null)
  const parsed = assignShiftSchema.safeParse(body)
  if (!parsed.success) {
    return c.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Invalid shift assignment.",
      },
      400
    )
  }

  const targetShift = await db
    .select({ id: shifts.id, name: shifts.name, isActive: shifts.isActive })
    .from(shifts)
    .where(eq(shifts.id, parsed.data.shiftId))
    .limit(1)

  if (!targetShift[0]) {
    return c.json({ success: false, error: "Selected shift not found." }, 404)
  }
  if (!targetShift[0].isActive) {
    return c.json(
      { success: false, error: "Cannot assign an inactive shift." },
      400
    )
  }

  const employeeIds = [...new Set(parsed.data.employeeIds)]
  if (!isOwnerSuperAdmin(session) && employeeIds.includes(session.user.id)) {
    return c.json(
      {
        success: false,
        error: "Delegated admins cannot change their own shift assignment.",
      },
      403
    )
  }
  const eligibleStaff = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .innerJoin(user, eq(employeeProfiles.id, user.id))
    .where(
      and(
        inArray(employeeProfiles.id, employeeIds),
        eq(employeeProfiles.isActive, true),
        inArray(user.role, [...STAFF_ROLES])
      )
    )
  if (eligibleStaff.length !== employeeIds.length) {
    return c.json(
      {
        success: false,
        error:
          "Shifts can only be assigned to active supervisors and employees.",
      },
      400
    )
  }

  await db.transaction(async (tx) => {
    await lockEmployeeManagement(tx, session.user.id)
    const [freshShift] = await tx
      .select({ active: shifts.isActive })
      .from(shifts)
      .where(eq(shifts.id, parsed.data.shiftId))
      .limit(1)
      .for("share")
    if (!freshShift?.active)
      throw new HTTPException(409, { message: "Select an active shift." })
    await tx
      .update(employeeProfiles)
      .set({ shiftId: parsed.data.shiftId })
      .where(inArray(employeeProfiles.id, parsed.data.employeeIds))

    await logAudit({
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "shift.assign",
      entityType: "shift",
      entityId: parsed.data.shiftId,
      metadata: {
        shiftName: targetShift[0]!.name,
        employeeCount: parsed.data.employeeIds.length,
      },
      ipAddress: session.ipAddress,
    })
  })
  await invalidateCacheTags("employees", "shifts", "attendance")
  return c.json({ success: true })
})
