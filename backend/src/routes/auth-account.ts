import { isBrowserRequest } from "../lib/auth-response.js"
import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import { db, user } from "../db/index.js"
import { logAudit } from "../lib/audit.js"
import { auth } from "../lib/auth.js"
import { invalidateCacheTags } from "../lib/cache.js"
import { DEFAULT_EMPLOYEE_PASSWORD } from "../lib/employee-email.js"
import { type AppBindings, requireAuth } from "../middleware/auth.js"

const initialPasswordChangeSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Enter your current temporary password."),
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

export const authAccountRoutes = new Hono<AppBindings>()

authAccountRoutes.post(
  "/change-password",
  requireAuth({ allowPasswordChange: true }),
  async (c) => {
    const session = c.get("sessionContext")!
    const body = await c.req.json().catch(() => null)
    const parsed = initialPasswordChangeSchema.safeParse(body)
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
          error: "New password must differ from your temporary password.",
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

    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({ mustChangePassword: false, activationExpiresAt: null })
        .where(eq(user.id, session.user.id))

      await logAudit({
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "user.password_changed_first_login",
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
  })
  return c.json({ success: true })
})
