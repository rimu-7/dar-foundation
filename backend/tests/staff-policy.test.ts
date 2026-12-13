import assert from "node:assert/strict"
import { after, test } from "node:test"
import { Hono } from "hono"
import { PgDialect } from "drizzle-orm/pg-core"
import { pgClient } from "../src/db/index.js"
import { getRedis } from "../src/lib/redis.js"
import { assertCanManageTargetEmployee } from "../src/lib/employee-policy.js"
import { buildScopedProfileCondition } from "../src/lib/scoping.js"
import {
  computeEarlyCheckoutMinutes,
  evaluateCheckoutGraceWindow,
} from "../src/lib/timezone.js"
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

  // Grace window boundaries: 5 minutes before shift end and 30 minutes after shift end
  const graceBeforeExact = new Date("2026-12-12T16:55:00+03:00")
  assert.deepEqual(
    evaluateCheckoutGraceWindow(graceBeforeExact, fixedShift, 535, "2026-12-12"),
    {
      timingStatus: "on_time",
      earlyCheckoutMinutes: 0,
      lateCheckoutMinutes: 0,
      noteRequired: false,
    }
  )
  const earlyBeyondGrace = new Date("2026-12-12T16:54:00+03:00")
  assert.deepEqual(
    evaluateCheckoutGraceWindow(earlyBeyondGrace, fixedShift, 534, "2026-12-12"),
    {
      timingStatus: "early",
      earlyCheckoutMinutes: 6,
      lateCheckoutMinutes: 0,
      noteRequired: true,
    }
  )
  const graceAfterExact = new Date("2026-12-12T17:30:00+03:00")
  assert.deepEqual(
    evaluateCheckoutGraceWindow(graceAfterExact, fixedShift, 570, "2026-12-12"),
    {
      timingStatus: "on_time",
      earlyCheckoutMinutes: 0,
      lateCheckoutMinutes: 0,
      noteRequired: false,
    }
  )
  const lateBeyondGrace = new Date("2026-12-12T17:31:00+03:00")
  assert.deepEqual(
    evaluateCheckoutGraceWindow(lateBeyondGrace, fixedShift, 571, "2026-12-12"),
    {
      timingStatus: "late",
      earlyCheckoutMinutes: 0,
      lateCheckoutMinutes: 31,
      noteRequired: true,
    }
  )
  // Flexible / unassigned shift grace boundaries (475m..510m on_time, <=474m early, >=511m late)
  assert.equal(
    evaluateCheckoutGraceWindow(onTimeOut, null, 475, "2026-12-12").noteRequired,
    false
  )
  assert.equal(
    evaluateCheckoutGraceWindow(onTimeOut, null, 474, "2026-12-12").timingStatus,
    "early"
  )
  assert.equal(
    evaluateCheckoutGraceWindow(onTimeOut, null, 510, "2026-12-12").noteRequired,
    false
  )
  assert.equal(
    evaluateCheckoutGraceWindow(onTimeOut, null, 511, "2026-12-12").timingStatus,
    "late"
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

  // Admin attendance reopen/adjust guards
  const empReopen = await app.request("/attendance/att-1/admin-reopen", {
    method: "POST",
    headers: {
      "x-test-role": "employee",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ reason: "Trying to reopen" }),
  })
  assert.equal(empReopen.status, 403)

  const supAdjust = await app.request("/attendance/att-1/admin-adjust", {
    method: "PATCH",
    headers: {
      "x-test-role": "supervisor",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ reason: "Regular supervisor blocked" }),
  })
  assert.equal(supAdjust.status, 403)

  const delegateReopenValidation = await app.request(
    "/attendance/att-1/admin-reopen",
    {
      method: "POST",
      headers: {
        "x-test-role": "supervisor",
        "x-test-admin-delegate": "true",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reason: "bad" }),
    }
  )
  assert.equal(delegateReopenValidation.status, 400)

  // Staff edit note & leave edit validation
  const adminNote = await app.request("/attendance/today/note", {
    method: "PATCH",
    headers: {
      "x-test-role": "super_admin",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ notes: "Admin cannot edit staff note" }),
  })
  assert.equal(adminNote.status, 403)

  const empTaskEdit = await app.request("/tasks/task-1", {
    method: "PATCH",
    headers: {
      "x-test-role": "employee",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: "New Title",
      contentMarkdown: "Updated content body",
    }),
  })
  assert.equal(empTaskEdit.status, 403)
})

test("assertCanManageTargetEmployee enforces owner-only protection for Super Admin, delegates, and self", () => {
  const owner = {
    role: "super_admin",
    isOwnerSuperAdmin: true,
    isDelegatedAdmin: false,
  }
  const delegate = {
    role: "supervisor",
    isOwnerSuperAdmin: false,
    isDelegatedAdmin: true,
  }

  // Delegate can manage a regular employee or regular supervisor
  assert.doesNotThrow(() =>
    assertCanManageTargetEmployee(
      delegate,
      "sup-1",
      { id: "emp-1", role: "employee", isAdminDelegate: false },
      { action: "edit", nextRole: "supervisor" }
    )
  )

  // Delegate cannot edit themselves
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        delegate,
        "sup-1",
        { id: "sup-1", role: "supervisor", isAdminDelegate: true },
        { action: "edit", nextRole: "supervisor" }
      ),
    (err: { status?: number }) => err.status === 403
  )

  // Delegate cannot edit Super Admin or another delegate
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        delegate,
        "sup-1",
        { id: "admin-1", role: "super_admin", isAdminDelegate: false },
        { action: "edit", nextRole: "super_admin" }
      ),
    (err: { status?: number }) => err.status === 403
  )
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        delegate,
        "sup-1",
        { id: "sup-2", role: "supervisor", isAdminDelegate: true },
        { action: "delete" }
      ),
    (err: { status?: number }) => err.status === 403
  )

  // Delegate cannot assign super_admin or grant admin access
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        delegate,
        "sup-1",
        { id: "emp-1", role: "employee", isAdminDelegate: false },
        { action: "edit", nextRole: "super_admin" }
      ),
    (err: { status?: number }) => err.status === 403
  )
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        delegate,
        "sup-1",
        { id: "sup-3", role: "supervisor", isAdminDelegate: false },
        { action: "edit", nextRole: "supervisor", nextIsAdminDelegate: true }
      ),
    (err: { status?: number }) => err.status === 403
  )

  // Owner Super Admin can grant admin access to a supervisor, but still cannot self-delete
  assert.doesNotThrow(() =>
    assertCanManageTargetEmployee(
      owner,
      "admin-1",
      { id: "sup-3", role: "supervisor", isAdminDelegate: false },
      { action: "edit", nextRole: "supervisor", nextIsAdminDelegate: true }
    )
  )
  assert.throws(
    () =>
      assertCanManageTargetEmployee(
        owner,
        "admin-1",
        { id: "admin-1", role: "super_admin", isAdminDelegate: false },
        { action: "delete" }
      ),
    (err: { status?: number }) => err.status === 400
  )
})

after(async () => {
  getRedis().disconnect()
  await pgClient.end({ timeout: 1 })
})
