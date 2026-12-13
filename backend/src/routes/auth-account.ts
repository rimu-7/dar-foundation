import { createId } from "../lib/id.js"
import { isBrowserRequest } from "../lib/auth-response.js"
import { and, eq, ilike, or } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import {
  db,
  employeeProfiles,
  notifications,
  passwordResetRequests,
  user,
} from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { auth } from "../lib/auth.js"
import { invalidateCacheTags } from "../lib/cache.js"
import { DEFAULT_EMPLOYEE_PASSWORD } from "../lib/employee-email.js"
import {
  type AppBindings,
  extractClientIp,
  requireAuth,
} from "../middleware/auth.js"
import { rateLimit } from "../middleware/rate-limit.js"

const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "Password must be at most 128 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword !== DEFAULT_EMPLOYEE_PASSWORD, {
    message:
      'Choose a personal password different from the default "Password123".',
    path: ["newPassword"],
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New password and confirmation do not match.",
    path: ["confirmPassword"],
  })

const forgotPasswordRequestSchema = z.object({
  email: z.string().trim().email("Enter a valid organization email address."),
  note: z
    .string()
    .trim()
    .max(300, "Note must be 300 characters or fewer.")
    .optional(),
})

export const authAccountRoutes = new Hono<AppBindings>()

authAccountRoutes.post(
  "/forgot-password-request",
  rateLimit({
    keyPrefix: "forgot-password",
    identity: "ip",
    windowSeconds: 600,
    maxRequests: 5,
    failClosed: true,
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null)
    const parsed = forgotPasswordRequestSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error:
            parsed.error.issues[0]?.message ??
            "Enter a valid organization email address.",
        },
        400
      )
    }

    const email = parsed.data.email.toLowerCase()
    const note = parsed.data.note?.trim() || null
    const ipAddress = extractClientIp(c)

    const [target] = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        banned: user.banned,
        isActive: employeeProfiles.isActive,
        isAdminDelegate: employeeProfiles.isAdminDelegate,
      })
      .from(user)
      .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .where(ilike(user.email, email))
      .limit(1)

    if (
      target &&
      !target.banned &&
      target.isActive !== false &&
      target.role !== "super_admin"
    ) {
      await db.transaction(async (tx) => {
        const [existingPending] = await tx
          .select({ id: passwordResetRequests.id })
          .from(passwordResetRequests)
          .where(
            and(
              eq(passwordResetRequests.userId, target.id),
              eq(passwordResetRequests.status, "pending")
            )
          )
          .limit(1)

        if (existingPending) {
          await tx
            .update(passwordResetRequests)
            .set({ note, requestedAt: new Date() })
            .where(eq(passwordResetRequests.id, existingPending.id))
        } else {
          await tx.insert(passwordResetRequests).values({
            id: createId(),
            userId: target.id,
            email: target.email,
            note,
            status: "pending",
          })
        }

        const targetIsDelegate =
          target.role === "supervisor" && Boolean(target.isAdminDelegate)
        const admins = await tx
          .select({ id: user.id })
          .from(user)
          .leftJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
          .where(
            and(
              eq(user.banned, false),
              targetIsDelegate
                ? eq(user.role, "super_admin")
                : or(
                    eq(user.role, "super_admin"),
                    and(
                      eq(user.role, "supervisor"),
                      eq(employeeProfiles.isActive, true),
                      eq(employeeProfiles.isAdminDelegate, true)
                    )
                  )
            )
          )

        if (admins.length > 0) {
          await tx.insert(notifications).values(
            admins.map((adminUser) => ({
              id: createId(),
              recipientUserId: adminUser.id,
              title: "Password reset requested",
              message: `${target.name} (${target.email}) requested a password reset.${note ? ` Note: ${note}` : ""}`,
              type: "warning",
              href: "/employees",
              isRead: false,
            }))
          )
        }

        await logAudit({
          actorUserId: target.id,
          actorRole: target.role,
          action: "user.password_reset_requested",
          entityType: "user",
          entityId: target.id,
          metadata: { hasNote: Boolean(note) },
          ipAddress,
        })
      })

      await invalidateCacheTags("notifications", "employees")
    }

    return c.json({
      success: true,
      message:
        "If an active staff account matches that email, your password reset request has been sent to the Super Administrator.",
    })
  }
)

authAccountRoutes.post(
  "/change-password",
  requireAuth({ allowPasswordChange: true }),
  rateLimit({
    keyPrefix: "change-password",
    identity: "user",
    windowSeconds: 900,
    maxRequests: 10,
    failClosed: true,
  }),
  async (c) => {
    const session = c.get("sessionContext")!
    const body = await c.req.json().catch(() => null)
    const parsed = passwordChangeSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? "Invalid password details.",
        },
        400
      )
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return c.json(
        {
          success: false,
          error: "New password must differ from your current password.",
        },
        400
      )
    }

    try {
      const changed = await auth.api.changePassword({
        asResponse: true,
        headers: c.req.raw.headers,
        body: {
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
          revokeOtherSessions: true,
        },
      })
      if (!changed.ok)
        return c.json(
          {
            success: false,
            error:
              "Current password is incorrect or the new password is invalid.",
          },
          400
        )
      for (const cookie of changed.headers.getSetCookie())
        c.header("Set-Cookie", cookie, { append: true })
      const token = changed.headers.get("set-auth-token")
      if (token && !isBrowserRequest(c.req.raw))
        c.header("set-auth-token", token)
    } catch (err) {
      console.error("[auth] Password change failed", {
        name: err instanceof Error ? err.name : "UnknownError",
      })
      return c.json(
        {
          success: false,
          error: "Unable to change your password. Please try again.",
        },
        500
      )
    }

    const wasForced = session.user.mustChangePassword
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({ mustChangePassword: false, activationExpiresAt: null })
        .where(eq(user.id, session.user.id))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: wasForced
          ? "user.password_changed_first_login"
          : "user.password_changed",
        entityType: "user",
        entityId: session.user.id,
        ipAddress: session.ipAddress,
      })
    })
    await invalidateCacheTags("employees")
    return c.json({ success: true })
  }
)

authAccountRoutes.post("/revoke-other-sessions", requireAuth(), async (c) => {
  const current = c.get("sessionContext")!
  await auth.api.revokeOtherSessions({ headers: c.req.raw.headers })
  await logAudit({
    actorUserId: current.user.id,
    actorRole: current.user.role,
    action: "session.revoke_other",
    entityType: "user",
    entityId: current.user.id,
    metadata: {},
    ipAddress: current.ipAddress,
  })
  return c.json({ success: true })
})
