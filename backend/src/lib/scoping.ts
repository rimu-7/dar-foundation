import { and, eq, or, inArray, type SQL } from "drizzle-orm"
import { employeeProfiles, user } from "../db/index.js"
import { STAFF_ROLES } from "./permissions.js"
import type { VerifiedSessionContext } from "../middleware/auth.js"

/**
 * Produces row-level Drizzle conditions scoping staff report/attendance queries
 * cleanly by caller role (super_admin -> org-wide, supervisor -> self + team, employee -> self).
 */
export function buildScopedProfileCondition(
  session: VerifiedSessionContext
): SQL {
  const conditions: SQL[] = [
    eq(employeeProfiles.isActive, true),
    eq(user.banned, false),
    inArray(user.role, [...STAFF_ROLES]),
  ]

  if (session.user.role === "super_admin") {
    return and(...conditions)!
  }

  const selfId = session.profile?.id ?? "__none__"
  if (session.user.role === "supervisor") {
    conditions.push(
      or(
        eq(employeeProfiles.supervisorId, selfId),
        eq(employeeProfiles.id, selfId)
      )!
    )
    return and(...conditions)!
  }

  conditions.push(eq(employeeProfiles.id, selfId))
  return and(...conditions)!
}

export function canAccessEmployeeProfile(
  session: VerifiedSessionContext,
  target: { id: string; supervisorId: string | null }
): boolean {
  if (session.user.role === "super_admin") return true
  if (session.user.id === target.id) return true
  if (
    session.user.role === "supervisor" &&
    target.supervisorId === session.user.id
  ) {
    return true
  }
  return false
}
