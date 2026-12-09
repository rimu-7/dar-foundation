import assert from "node:assert/strict"
import { test, after } from "node:test"
import { Hono } from "hono"
import { pgClient } from "../src/db/index.js"
import { csvCell } from "../src/lib/analytics-export.js"
import {
  accountPolicyError,
  requireAuth,
  requireRole,
  type AppBindings,
  type VerifiedSessionContext,
} from "../src/middleware/auth.js"

for (const role of ["super_admin", "supervisor", "employee"] as const) {
  for (const condition of [
    "inactive",
    "password",
    "missing_profile",
  ] as const) {
    test(`${role} cannot bypass ${condition} account policy through role guards`, async () => {
      const session = {
        user: {
          id: "test",
          role,
          banned: false,
          mustChangePassword: condition === "password",
        },
        profile:
          condition === "missing_profile"
            ? null
            : { isActive: condition !== "inactive" },
      } as VerifiedSessionContext
      const app = new Hono<AppBindings>()
      app.use("*", async (c, next) => {
        c.set("sessionContext", session)
        await next()
      })
      app.get("/", requireRole([role]), (c) => c.json({ ok: true }))
      assert.equal((await app.request("/")).status, 403)
    })
  }
}
test("password change and session discovery remain available to active temporary-password accounts", async () => {
  const session = {
    user: { role: "employee", banned: false, mustChangePassword: true },
    profile: { isActive: true },
  } as VerifiedSessionContext
  const app = new Hono<AppBindings>()
  app.use("*", async (c, next) => {
    c.set("sessionContext", session)
    await next()
  })
  app.get("/", requireAuth({ allowPasswordChange: true }), (c) =>
    c.json({ ok: true })
  )
  assert.equal((await app.request("/")).status, 200)
  assert.equal(
    accountPolicyError(
      { ...session, user: { ...session.user, banned: true } },
      true
    )?.status,
    401
  )
})
test("CSV quotes content and neutralizes spreadsheet formulas", () => {
  assert.equal(csvCell('He said "hello"'), '"He said ""hello"""')
  for (const formula of ["=1+1", "  +cmd", "@SUM(A1)", "-5", "\t=1+1"])
    assert.ok(csvCell(formula).startsWith("\"'"))
})
after(async () => {
  await pgClient.end({ timeout: 1 })
})
