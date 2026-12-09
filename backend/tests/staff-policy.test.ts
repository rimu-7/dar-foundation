import assert from "node:assert/strict"
import { after, test } from "node:test"
import { Hono } from "hono"
import { PgDialect } from "drizzle-orm/pg-core"
import { pgClient } from "../src/db/index.js"
import { buildScopedProfileCondition } from "../src/lib/scoping.js"
import { type AppRole } from "../src/lib/permissions.js"
import {
  type AppBindings,
  type VerifiedSessionContext,
} from "../src/middleware/auth.js"
import { attendanceRoutes } from "../src/routes/attendance.js"
import { reportRoutes } from "../src/routes/reports.js"
import { taskRoutes } from "../src/routes/tasks.js"
import { leaveRoutes } from "../src/routes/leave.js"

function session(role: AppRole): VerifiedSessionContext {
  return {
    user: {
      id: "viewer",
      name: "Test Viewer",
      email: "viewer@example.test",
      role,
      mustChangePassword: false,
      banned: false,
      image: null,
    },
    profile: {
      id: "viewer",
      employeeCode: "TEST-1",
      departmentId: "department",
      supervisorId: null,
      shiftId: null,
      shiftStartTime: null,
      shiftEndTime: null,
      gracePeriodMinutes: 15,
      isFlexibleShift: false,
      requiredDailyMinutes: 480,
      jobTitle: "Test",
      phone: "",
      hireDate: "2026-12-04",
      isActive: true,
    },
    rankingsPublished: false,
    ipAddress: null,
  }
}

const app = new Hono<AppBindings>()
app.use("*", async (c, next) => {
  const role = c.req.header("x-test-role") as AppRole | undefined
  c.set("sessionContext", role ? session(role) : null)
  await next()
})
app.route("/attendance", attendanceRoutes)
app.route("/reports", reportRoutes)
app.route("/leave", leaveRoutes)
app.route("/tasks", taskRoutes)

const personalEndpoints = [
  "/attendance/check-in",
  "/attendance/check-out",
  "/reports/daily/morning",
  "/reports/daily/evening",
  "/leave",
]
for (const endpoint of [...personalEndpoints, "/tasks/task-1/status"]) {
  const method = endpoint.startsWith("/tasks/") ? "PATCH" : "POST"
  test(`Super Admin cannot submit personal staff work through ${endpoint}`, async () => {
    const response = await app.request(endpoint, {
      method,
      headers: {
        "x-test-role": "super_admin",
        "Content-Type": "application/json",
      },
      body: "{}",
    })
    assert.equal(response.status, 403)
  })
  for (const role of ["supervisor", "employee"] as const) {
    test(`${role} retains access to ${endpoint} validation`, async () => {
      const response = await app.request(endpoint, {
        method,
        headers: { "x-test-role": role, "Content-Type": "application/json" },
        body: "{}",
      })
      assert.equal(response.status, 400)
    })
  }
}

test("anonymous callers cannot enter personal workflows", async () => {
  const response = await app.request("/attendance/check-in", {
    method: "POST",
    body: "{}",
  })
  assert.equal(response.status, 401)
})

test("operational SQL excludes administrators while allowing organization oversight", () => {
  const dialect = new PgDialect()
  const query = dialect.sqlToQuery(
    buildScopedProfileCondition(session("super_admin"))
  )
  assert.match(query.sql, /"user"\."role" in/)
  assert.ok(query.params.includes("supervisor"))
  assert.ok(query.params.includes("employee"))
  assert.equal(query.params.includes("super_admin"), false)
  assert.doesNotMatch(query.sql, /"supervisor_id"/)
})

test("supervisor staff queries retain team scoping", () => {
  const query = new PgDialect().sqlToQuery(
    buildScopedProfileCondition(session("supervisor"))
  )
  assert.match(query.sql, /"supervisor_id"/)
  assert.ok(query.params.includes("viewer"))
})

after(async () => {
  await pgClient.end({ timeout: 1 })
})
