import assert from "node:assert/strict"
import { after, test } from "node:test"
import { Hono } from "hono"
import { PgDialect } from "drizzle-orm/pg-core"
import { pgClient } from "../src/db/index.js"
import { buildScopedProfileCondition } from "../src/lib/scoping.js"
import { computeEarlyCheckoutMinutes } from "../src/lib/timezone.js"
import { type AppRole } from "../src/lib/permissions.js"
import {
  type AppBindings,
  type VerifiedSessionContext,
} from "../src/middleware/auth.js"
import { attendanceRoutes } from "../src/routes/attendance.js"
import { auditRoutes } from "../src/routes/audit.js"
import { departmentRoutes } from "../src/routes/departments.js"
import { employeeRoutes } from "../src/routes/employees.js"
import { adminLocationRoutes } from "../src/routes/locations.js"
import { reportRoutes } from "../src/routes/reports.js"
import { shiftRoutes } from "../src/routes/shifts.js"
import { taskRoutes } from "../src/routes/tasks.js"
import { leaveRoutes } from "../src/routes/leave.js"

function session(
  role: AppRole,
  isAdminDelegate = false
): VerifiedSessionContext {
  const delegate = role === "supervisor" && isAdminDelegate
  return {
    user: {
      id: "viewer",
      name: "Test Viewer",
      email: "viewer@example.test",
      role,
      hasAdminAccess: role === "super_admin" || delegate,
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
      isAdminDelegate: delegate,
    },
    rankingsPublished: false,
    ipAddress: null,
  }
}

const app = new Hono<AppBindings>()
app.use("*", async (c, next) => {
  const role = c.req.header("x-test-role") as AppRole | undefined
  const isDelegate = c.req.header("x-test-admin-delegate") === "true"
  c.set("sessionContext", role ? session(role, isDelegate) : null)
  await next()
})
app.route("/attendance", attendanceRoutes)
app.route("/audit", auditRoutes)
app.route("/departments", departmentRoutes)
app.route("/employees", employeeRoutes)
app.route("/admin/locations", adminLocationRoutes)
app.route("/reports", reportRoutes)
app.route("/shifts", shiftRoutes)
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

test("supervisor staff read queries allow organization-wide visibility while grading retains team scoping", () => {
  const dialect = new PgDialect()
  const readQuery = dialect.sqlToQuery(
    buildScopedProfileCondition(session("supervisor"))
  )
  assert.doesNotMatch(readQuery.sql, /"supervisor_id"/)

  const gradeQuery = dialect.sqlToQuery(
    buildScopedProfileCondition(session("supervisor"), {
      teamOnlyForSupervisor: true,
    })
  )
  assert.match(gradeQuery.sql, /"supervisor_id"/)
  assert.ok(gradeQuery.params.includes("viewer"))
})

test("only Super Admin can permanently delete employees and cannot self-delete", async () => {
  for (const role of ["supervisor", "employee"] as const) {
    const res = await app.request("/employees/dcf-0005", {
      method: "DELETE",
      headers: { "x-test-role": role },
    })
    assert.equal(res.status, 403)
  }

  const selfDelete = await app.request("/employees/viewer", {
    method: "DELETE",
    headers: { "x-test-role": "super_admin" },
  })
  assert.equal(selfDelete.status, 400)
})

test("live location map endpoints and attendance CSV export are restricted to Super Admin and promoted Supervisor Admins", async () => {
  for (const role of ["employee", "supervisor"] as const) {
    const liveRead = await app.request("/admin/locations/live", {
      headers: { "x-test-role": role },
    })
    assert.equal(liveRead.status, 403)

    const csvExport = await app.request("/attendance/export", {
      headers: { "x-test-role": role },
    })
    assert.equal(csvExport.status, 403)
  }

  const supStop = await app.request(
    "/admin/locations/sessions/00000000-0000-4000-8000-000000000000/stop",
    {
      method: "POST",
      headers: { "x-test-role": "supervisor" },
    }
  )
  assert.equal(supStop.status, 403)

  const anonDept = await app.request("/departments/dept-gen-ops-001")
  assert.equal(anonDept.status, 401)
})

test("early checkout detection and undo-check-out guard enforce shift boundaries and required reason", async () => {
  const fixedShift = {
    startTime: "08:00",
    endTime: "17:00",
    isFlexible: false,
    requiredDailyMinutes: 480,
  }
  const earlyOut = new Date("2026-12-12T15:30:00+03:00")
  assert.equal(
    computeEarlyCheckoutMinutes(earlyOut, fixedShift, 450, "2026-12-12"),
    90
  )
  const onTimeOut = new Date("2026-12-12T17:05:00+03:00")
  assert.equal(
    computeEarlyCheckoutMinutes(onTimeOut, fixedShift, 545, "2026-12-12"),
    0
  )

  const flexShift = {
    startTime: "08:00",
    endTime: "17:00",
    isFlexible: true,
    requiredDailyMinutes: 480,
  }
  assert.equal(
    computeEarlyCheckoutMinutes(earlyOut, flexShift, 420, "2026-12-12"),
    60
  )
  assert.equal(
    computeEarlyCheckoutMinutes(onTimeOut, flexShift, 490, "2026-12-12"),
    0
  )
  assert.equal(
    computeEarlyCheckoutMinutes(earlyOut, null, 68, "2026-12-12"),
    412
  )
  assert.equal(
    computeEarlyCheckoutMinutes(onTimeOut, null, 480, "2026-12-12"),
    0
  )

  const adminUndo = await app.request("/attendance/undo-check-out", {
    method: "POST",
    headers: {
      "x-test-role": "super_admin",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ reason: "Testing admin block" }),
  })
  assert.equal(adminUndo.status, 403)

  const shortReasonUndo = await app.request("/attendance/undo-check-out", {
    method: "POST",
    headers: {
      "x-test-role": "employee",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ reason: "oops" }),
  })
  assert.equal(shortReasonUndo.status, 400)
})

test("delegated admin supervisors retain staff workflows, gain org-wide grading and admin routes, and cannot modify their own shift", async () => {
  const dialect = new PgDialect()
  const delegatedGradeQuery = dialect.sqlToQuery(
    buildScopedProfileCondition(session("supervisor", true), {
      teamOnlyForSupervisor: true,
    })
  )
  assert.doesNotMatch(delegatedGradeQuery.sql, /"supervisor_id"/)

  const staffCheckIn = await app.request("/attendance/check-in", {
    method: "POST",
    headers: {
      "x-test-role": "supervisor",
      "x-test-admin-delegate": "true",
      "Content-Type": "application/json",
    },
    body: "{}",
  })
  assert.equal(staffCheckIn.status, 400)

  const regSupAudit = await app.request("/audit", {
    headers: { "x-test-role": "supervisor" },
  })
  assert.equal(regSupAudit.status, 403)

  const delegateDeptValidation = await app.request("/departments", {
    method: "POST",
    headers: {
      "x-test-role": "supervisor",
      "x-test-admin-delegate": "true",
      "Content-Type": "application/json",
    },
    body: "{}",
  })
  assert.equal(delegateDeptValidation.status, 400)

  const delegateSelfDelete = await app.request("/employees/viewer", {
    method: "DELETE",
    headers: {
      "x-test-role": "supervisor",
      "x-test-admin-delegate": "true",
    },
  })
  assert.equal(delegateSelfDelete.status, 400)
})

after(async () => {
  await pgClient.end({ timeout: 1 })
})
