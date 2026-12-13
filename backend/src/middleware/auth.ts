import { timingSafeEqual } from "node:crypto"
import { eq, and, gt } from "drizzle-orm"
import type { Context, MiddlewareHandler } from "hono"
import { getConnInfo } from "@hono/node-server/conninfo"
import {
  db,
  employeeProfiles,
  portalSettings,
  shifts,
  user,
  session as authSessions,
} from "../db/index.js"
import { auth } from "../lib/auth.js"
import { env } from "../lib/env.js"
import { type AppRole, isAppRole, STAFF_ROLES } from "../lib/permissions.js"

export interface VerifiedSessionContext {
  authSession: {
    id: string
    userId: string
    expiresAt: Date
    createdAt: Date
    updatedAt: Date
    ipAddress: string | null
    userAgent: string | null
  }
  user: {
    id: string
    name: string
    email: string
    role: AppRole
    hasAdminAccess: boolean
    mustChangePassword: boolean
    banned: boolean
    image: string | null
  }
  profile: {
    id: string
    employeeCode: string
    departmentId: string
    supervisorId: string | null
    shiftId: string | null
    shiftStartTime: string | null
    shiftEndTime: string | null
    gracePeriodMinutes: number
    isFlexibleShift: boolean
    requiredDailyMinutes: number
    jobTitle: string
    phone: string
    hireDate: string
    isActive: boolean
    isAdminDelegate: boolean
  } | null
  rankingsPublished: boolean
  ipAddress: string | null
}

export function isOwnerSuperAdmin(
  session: VerifiedSessionContext | null | undefined
): boolean {
  return session?.user.role === "super_admin"
}

export function isDelegatedAdmin(
  session: VerifiedSessionContext | null | undefined
): boolean {
  return (
    session?.user.role === "supervisor" &&
    Boolean(session.profile?.isAdminDelegate)
  )
}

export function hasAdminAccess(
  session: VerifiedSessionContext | null | undefined
): boolean {
  return isOwnerSuperAdmin(session) || isDelegatedAdmin(session)
}

export interface AppBindings {
  Variables: {
    sessionContext: VerifiedSessionContext | null
  }
}

export function extractClientIp(c: Context): string | null {
  if (env.TRUST_PROXY)
    return (
      c.req.header("cf-connecting-ip") ??
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
      c.req.header("x-real-ip") ??
      null
    )
  try {
    return getConnInfo(c).remote.address ?? null
  } catch {
    return null
  }
}

export const attachSession: MiddlewareHandler<AppBindings> = async (
  c,
  next
) => {
  const result = await auth.api.getSession({
    headers: c.req.raw.headers,
    query: c.req.header("authorization")?.toLowerCase().startsWith("bearer ")
      ? { disableCookieCache: true }
      : undefined,
  })

  if (!result || !result.session || !result.user) {
    c.set("sessionContext", null)
    return next()
  }

  const rows = await db
    .select({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        banned: user.banned,
        mustChangePassword: user.mustChangePassword,
        image: user.image,
        activationExpiresAt: user.activationExpiresAt,
      },
      profile: employeeProfiles,
      shift: {
        startTime: shifts.startTime,
        endTime: shifts.endTime,
        gracePeriodMinutes: shifts.gracePeriodMinutes,
        isFlexible: shifts.isFlexible,
        requiredDailyMinutes: shifts.requiredDailyMinutes,
      },
      rankingsPublished: portalSettings.rankingsPublished,
    })
    .from(user)
    .innerJoin(
      authSessions,
      and(
        eq(authSessions.userId, user.id),
        eq(authSessions.token, result.session.token),
        gt(authSessions.expiresAt, new Date())
      )
    )
    .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
    .leftJoin(shifts, eq(employeeProfiles.shiftId, shifts.id))
    .leftJoin(portalSettings, eq(portalSettings.id, "global"))
    .where(eq(user.id, result.user.id))
    .limit(1)
  const row = rows[0]
  const u = row?.user
  const rawRole = u?.role === "admin" ? "super_admin" : u?.role
  if (
    !u ||
    u.banned ||
    !isAppRole(rawRole) ||
    (u.mustChangePassword &&
      (!u.activationExpiresAt || u.activationExpiresAt <= new Date()))
  ) {
    c.set("sessionContext", null)
    return next()
  }
  const role: AppRole = rawRole
  const p = row.profile
  const isAdminDelegate =
    role === "supervisor" && Boolean(p?.isActive) && Boolean(p?.isAdminDelegate)
  const profile = p
    ? {
        ...p,
        isAdminDelegate,
        shiftStartTime: row.shift?.startTime ?? null,
        shiftEndTime: row.shift?.endTime ?? null,
        gracePeriodMinutes: row.shift?.gracePeriodMinutes ?? 15,
        isFlexibleShift: Boolean(row.shift?.isFlexible),
        requiredDailyMinutes: row.shift?.requiredDailyMinutes ?? 480,
      }
    : null

  c.set("sessionContext", {
    authSession: {
      id: result.session.id,
      userId: result.session.userId,
      expiresAt: result.session.expiresAt,
      createdAt: result.session.createdAt,
      updatedAt: result.session.updatedAt,
      ipAddress: result.session.ipAddress ?? null,
      userAgent: result.session.userAgent ?? null,
    },
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role,
      hasAdminAccess: role === "super_admin" || isAdminDelegate,
      mustChangePassword: Boolean(u.mustChangePassword),
      banned: Boolean(u.banned),
      image: u.image ?? null,
    },
    profile,
    rankingsPublished: Boolean(row.rankingsPublished),
    ipAddress: result.session.ipAddress ?? extractClientIp(c),
  })

  return next()
}

export function accountPolicyError(
  session: VerifiedSessionContext | null | undefined,
  allowPasswordChange = false
): { error: string; code: string; status: 401 | 403 } | null {
  if (!session || session.user.banned)
    return {
      error: "Authentication required.",
      code: "UNAUTHORIZED",
      status: 401,
    }
  if (!session.profile || !session.profile.isActive)
    return {
      error: "Account deactivated. Please contact Super Admin.",
      code: "ACCOUNT_INACTIVE",
      status: 403,
    }
  if (session.user.mustChangePassword && !allowPasswordChange)
    return {
      error: "Change your temporary password before continuing.",
      code: "PASSWORD_CHANGE_REQUIRED",
      status: 403,
    }
  return null
}

export function requireAuth(
  options: { allowPasswordChange?: boolean } = {}
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const failure = accountPolicyError(
      c.get("sessionContext"),
      options.allowPasswordChange
    )
    if (failure)
      return c.json(
        { error: failure.error, code: failure.code },
        failure.status
      )
    return next()
  }
}

export function requireRole(
  allowedRoles: readonly AppRole[]
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const session = c.get("sessionContext")
    const failure = accountPolicyError(session)
    if (failure)
      return c.json(
        { error: failure.error, code: failure.code },
        failure.status
      )
    if (!allowedRoles.includes(session!.user.role))
      return c.json({ error: "Forbidden: Insufficient permissions." }, 403)
    return next()
  }
}

export function requireAdminAccess(): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const session = c.get("sessionContext")
    const failure = accountPolicyError(session)
    if (failure)
      return c.json(
        { error: failure.error, code: failure.code },
        failure.status
      )
    if (!hasAdminAccess(session))
      return c.json({ error: "Forbidden: Admin access required." }, 403)
    return next()
  }
}

export function isMatchingBearerSecret(
  header: string | undefined,
  secret: string | undefined
): boolean {
  const trimmed = secret?.trim()
  if (!trimmed) return false
  const actual = Buffer.from(header ?? "")
  const expected = Buffer.from(`Bearer ${trimmed}`)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function requireCronOrAdmin(): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    if (isMatchingBearerSecret(c.req.header("authorization"), env.CRON_SECRET)) {
      return next()
    }

    const session = c.get("sessionContext")
    if (hasAdminAccess(session) && !accountPolicyError(session)) {
      return next()
    }

    return c.json({ error: "Unauthorized" }, 401)
  }
}

/** Personal staff workflows are unavailable to the oversight-only Super Admin role. */
export function requireStaff(): MiddlewareHandler<AppBindings> {
  return requireRole(STAFF_ROLES)
}
