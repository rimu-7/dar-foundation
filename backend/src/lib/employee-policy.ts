import { and, eq, sql } from "drizzle-orm"
import { HTTPException } from "hono/http-exception"
import {
  departments,
  employeeProfiles,
  shifts,
  user,
  type db,
} from "../db/index.js"
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export async function lockEmployeeManagement(
  tx: Transaction,
  actorId: string,
  options?: { ownerOnly?: boolean }
) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended('employee-management',0))`
  )
  const [actor] = await tx
    .select({
      role: user.role,
      banned: user.banned,
      mustChange: user.mustChangePassword,
      active: employeeProfiles.isActive,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
    })
    .from(user)
    .innerJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
    .where(eq(user.id, actorId))
    .limit(1)
    .for("share")
  const isOwnerSuperAdmin = actor?.role === "super_admin"
  const isDelegatedAdmin =
    actor?.role === "supervisor" && Boolean(actor.isAdminDelegate)
  const allowed = options?.ownerOnly
    ? isOwnerSuperAdmin
    : isOwnerSuperAdmin || isDelegatedAdmin
  if (
    !actor ||
    actor.banned ||
    actor.mustChange ||
    !actor.active ||
    !allowed
  )
    throw new HTTPException(403, {
      message: options?.ownerOnly
        ? "Active Super Admin required."
        : "Active Admin access required.",
    })
  return {
    role: actor.role,
    isOwnerSuperAdmin,
    isDelegatedAdmin,
  }
}

export interface EmployeeManagementActor {
  role: string
  isOwnerSuperAdmin: boolean
  isDelegatedAdmin: boolean
}

export function assertCanManageTargetEmployee(
  actor: EmployeeManagementActor,
  actorId: string,
  target: { id: string; role: string; isAdminDelegate: boolean },
  options: {
    action: "edit" | "status" | "delete" | "reset_password"
    nextRole?: string
    nextIsAdminDelegate?: boolean
  }
): void {
  const targetIsDelegate =
    target.role === "supervisor" && Boolean(target.isAdminDelegate)

  if (options.action === "delete" && target.id === actorId) {
    throw new HTTPException(400, {
      message: "You cannot delete your own account.",
    })
  }

  if (actor.isOwnerSuperAdmin) return

  if (target.id === actorId) {
    throw new HTTPException(403, {
      message: "Delegated admins cannot modify their own account.",
    })
  }

  if (target.role === "super_admin" || targetIsDelegate) {
    throw new HTTPException(403, {
      message:
        "Only the Super Admin can manage Super Admin or delegated admin accounts.",
    })
  }

  if (options.action === "edit") {
    if (options.nextRole === "super_admin") {
      throw new HTTPException(403, {
        message: "Only the Super Admin can assign the Super Admin role.",
      })
    }
    if (
      options.nextIsAdminDelegate !== undefined &&
      options.nextIsAdminDelegate !== targetIsDelegate
    ) {
      throw new HTTPException(403, {
        message: "Only the Super Admin can grant or revoke admin access.",
      })
    }
  }
}
export async function validateEmployeeReferences(
  tx: Transaction,
  input: {
    departmentId: string
    shiftId?: string | null
    supervisorId?: string | null
  },
  employeeId?: string
) {
  const [department] = await tx
    .select({ id: departments.id })
    .from(departments)
    .where(
      and(
        eq(departments.id, input.departmentId),
        eq(departments.isActive, true)
      )
    )
    .limit(1)
    .for("share")
  if (!department)
    throw new HTTPException(409, { message: "Select an active department." })
  if (input.shiftId) {
    const [shift] = await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.id, input.shiftId), eq(shifts.isActive, true)))
      .limit(1)
      .for("share")
    if (!shift)
      throw new HTTPException(409, { message: "Select an active shift." })
  }
  if (input.supervisorId) {
    if (input.supervisorId === employeeId)
      throw new HTTPException(400, {
        message: "An employee cannot supervise themselves.",
      })
    const [supervisor] = await tx
      .select({
        role: user.role,
        banned: user.banned,
        active: employeeProfiles.isActive,
      })
      .from(employeeProfiles)
      .innerJoin(user, eq(user.id, employeeProfiles.id))
      .where(eq(employeeProfiles.id, input.supervisorId))
      .limit(1)
      .for("share")
    if (
      !supervisor ||
      !supervisor.active ||
      supervisor.banned ||
      !["supervisor", "super_admin"].includes(supervisor.role)
    )
      throw new HTTPException(409, { message: "Select an active supervisor." })
    if (employeeId) {
      const rows = await tx.execute(sql`WITH RECURSIVE chain AS (
    SELECT id,supervisor_id,ARRAY[id::text] AS path FROM employee_profiles WHERE id=${input.supervisorId}
    UNION ALL SELECT p.id,p.supervisor_id,c.path||p.id::text FROM employee_profiles p JOIN chain c ON p.id=c.supervisor_id WHERE NOT p.id=ANY(c.path)
   ) SELECT id FROM chain WHERE id=${employeeId} LIMIT 1`)
      if (rows.length)
        throw new HTTPException(409, {
          message: "This assignment would create a supervisor cycle.",
        })
    }
  }
}
