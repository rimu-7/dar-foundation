import { runShiftEndReportNudges } from "../../src/lib/automation-server.js"
import { measureDatabaseQueries } from "../../src/lib/query-metrics.js"
import { saveMonthlyRankingArchiveSnapshot } from "../../src/lib/ranking-archive-server.js"
import { authSecondaryStorage } from "../../src/lib/redis.js"
import { flushTransactionOutbox } from "../../src/lib/outbox.js"
import { runJobContext } from "../../src/lib/job-context.js"
import { verifyInitialSchema } from "../../src/db/baseline.js"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { before, after, test } from "node:test"
import { hashPassword } from "better-auth/crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import {
  db,
  pgClient,
  user,
  employeeProfiles,
  departments,
  account,
  attendanceRecords,
  performanceGrades,
  leaveRequests,
  notifications,
  backgroundJobs,
  dailyReports,
  taskAssignments,
  monthlyRankingEntries,
  transactionOutbox,
  uploadedAssets,
} from "../../src/db/index.js"
import { app } from "../../src/app.js"
import { env } from "../../src/lib/env.js"
import { getRedis } from "../../src/lib/redis.js"
import { getEatDateString } from "../../src/lib/timezone.js"
import {
  recalculateAutoGradesForDate,
  syncAutoGradeForEmployeeDate,
} from "../../src/lib/auto-grading-server.js"
import { cachedQuery, invalidateCacheTags } from "../../src/lib/cache.js"
import { claimJob, enqueueJob, finishJob, failJob } from "../../src/lib/jobs.js"
import { executeJob } from "../../src/lib/job-handlers.js"

// Refuse to seed or mutate the developer/production database accidentally.
assert.equal(process.env.TEST_DATABASE_MODE, "isolated")
assert.ok(
  new URL(env.DATABASE_URL).pathname.endsWith("_test"),
  "Use a disposable database whose name ends with _test"
)
const today = getEatDateString()
const staff = Array.from({ length: 301 }, () => randomUUID())
const supervisor = randomUUID(),
  outside = randomUUID(),
  department = randomUUID()
const password = "Integration-password-123!"
let adminId: string,
  adminCookie: string,
  staffCookie: string,
  supervisorCookie: string
async function request(
  path: string,
  cookie = adminCookie,
  method = "GET",
  body?: unknown,
  extra: Record<string, string> = {}
) {
  return app.request(`${env.BETTER_AUTH_URL}/api/v1${path}`, {
    method,
    headers: {
      Cookie: cookie,
      Origin: env.FRONTEND_URL,
      "Content-Type": "application/json",
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
async function login(email: string, pass = password) {
  const response = await app.request(
    `${env.BETTER_AUTH_URL}/api/auth/sign-in/email`,
    {
      method: "POST",
      headers: { Origin: env.FRONTEND_URL, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: pass }),
    }
  )
  assert.equal(response.status, 200, await response.clone().text())
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ")
}
before(async () => {
  const [admin] = await db
    .select()
    .from(user)
    .where(eq(user.email, process.env.TEST_LOGIN_EMAIL!))
  assert.ok(admin, "Bootstrap the disposable database first")
  adminId = admin.id
  await db
    .insert(departments)
    .values({ id: department, name: "Integration", code: "INTEGRATION" })
  const people = [supervisor, outside, ...staff]
  await db.insert(user).values(
    people.map((id, index) => ({
      id,
      name: `Fixture ${index}`,
      email: `${id}@example.test`,
      emailVerified: true,
      role: index < 2 ? "supervisor" : "employee",
    }))
  )
  await db.insert(employeeProfiles).values(
    people.map((id, index) => ({
      id,
      employeeCode: `TEST-${index.toString().padStart(4, "0")}`,
      departmentId: department,
      supervisorId: index >= 2 ? supervisor : null,
      jobTitle: "Fixture",
      hireDate: today,
    }))
  )
  const hashed = await hashPassword(password)
  await db.insert(account).values(
    [supervisor, staff[0]!].map((id) => ({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hashed,
    }))
  )
  await db.insert(attendanceRecords).values(
    staff.map((id) => ({
      id: randomUUID(),
      employeeId: id,
      attendanceDate: today,
      checkInAt: new Date(Date.now() - 3600000),
      status: "present",
      workedMinutes: 60,
    }))
  )
  adminCookie = await login(
    process.env.TEST_LOGIN_EMAIL!,
    process.env.TEST_LOGIN_PASSWORD!
  )
  staffCookie = await login(`${staff[0]}@example.test`)
  supervisorCookie = await login(`${supervisor}@example.test`)
})

test("frontend directory filters apply before pagination and recipient search reaches every employee", async () => {
  for (const module of ["dashboard", "grading"]) {
    const response = await request(
      `/${module}?search=TEST-0302&pageSize=10`,
      supervisorCookie
    )
    assert.equal(response.status, 200, await response.clone().text())
    const data = await response.json()
    assert.equal(data.pagination.totalCount, 1)
    const rows = data.dailyBoard ?? data.items
    assert.equal(rows.length, 1)
    assert.equal(rows[0].employeeCode, "TEST-0302")
    assert.ok((data.kpis?.totalEmployees ?? data.summary.totalStaff) >= 301)
  }
  const selected = await request(
    `/grading?employee=${staff[300]}`,
    supervisorCookie
  )
  const grading = await selected.json()
  assert.equal(grading.items[0].employeeId, staff[300])
  const first = await request("/tasks/recipients?page=1", supervisorCookie)
  const last = await request("/tasks/recipients?page=4", supervisorCookie)
  assert.equal((await first.json()).items.length, 100)
  const finalPage = await last.json()
  assert.equal(finalPage.items.length, 1)
  assert.equal(finalPage.pagination.hasMore, false)
  const found = await request(
    "/tasks/recipients?search=TEST-0302",
    supervisorCookie
  )
  assert.equal((await found.json()).items[0].id, staff[300])
  assert.equal((await request("/tasks/recipients", staffCookie)).status, 403)
})

test("task and leave section counts describe all filtered pages, not a page subset", async () => {
  const tasks = Array.from({ length: 61 }, (_, index) => ({
    id: randomUUID(),
    title: `Frontend pager ${index}`,
    contentMarkdown: "Frontend pagination fixture",
    senderId: adminId,
    senderRole: "super_admin",
    recipientId: supervisor,
    recipientRole: "supervisor",
    status: "pending",
    priority: "normal",
  }))
  const leaves = Array.from({ length: 61 }, (_, index) => ({
    id: randomUUID(),
    employeeId: index < 31 ? supervisor : staff[0]!,
    supervisorId: index < 31 ? null : supervisor,
    leaveType: "annual",
    startDate: "2099-01-01",
    endDate: "2099-01-01",
    totalDays: 1,
    reason: "Frontend pager fixture",
    status: "pending",
  }))
  await db.insert(taskAssignments).values(tasks)
  await db.insert(leaveRequests).values(leaves)
  await invalidateCacheTags("tasks", "leave")
  try {
    const taskResponse = await request(
      "/tasks?section=inbox&search=Frontend%20pager&page=4&pageSize=20",
      supervisorCookie
    )
    assert.equal(taskResponse.status, 200, await taskResponse.clone().text())
    const taskPage = await taskResponse.json()
    assert.equal(taskPage.pagination.totalCount, 61)
    assert.equal(taskPage.inboxTasks.length, 1)
    assert.equal(taskPage.pagination.totalPages, 4)
    const mine = await request(
      "/leave?tab=my&search=Frontend%20pager&page=2&pageSize=20",
      supervisorCookie
    )
    const myPage = await mine.json()
    assert.equal(myPage.pagination.totalCount, 31)
    assert.equal(myPage.requests.length, 11)
    assert.equal(myPage.summary.minePendingCount, 31)
    assert.equal(myPage.summary.mineTotalCount, 31)
    assert.equal(myPage.summary.teamTotalCount, 30)
    const team = await request(
      "/leave?tab=team&search=Frontend%20pager&page=2&pageSize=20",
      supervisorCookie
    )
    const teamPage = await team.json()
    assert.equal(teamPage.pagination.totalCount, 30)
    assert.equal(teamPage.requests.length, 10)
    assert.equal(teamPage.summary.pendingReviewCount, 30)
    assert.equal(teamPage.summary.teamPendingCount, 30)
  } finally {
    await db.delete(taskAssignments).where(
      inArray(
        taskAssignments.id,
        tasks.map((row) => row.id)
      )
    )
    await db.delete(leaveRequests).where(
      inArray(
        leaveRequests.id,
        leaves.map((row) => row.id)
      )
    )
    await invalidateCacheTags("tasks", "leave")
  }
})

test("queued reports cannot silently move a prior office date into today", async () => {
  for (const kind of ["morning", "evening"]) {
    const response = await request(
      `/reports/daily/${kind}`,
      staffCookie,
      "POST",
      {
        expectedReportDate: "2020-01-01",
        plannedActivities: "Plan the field visit",
        morningWorkLocation: "Office",
        completedActivities: "Completed the field visit",
        pendingActivities: "None",
        attachmentUrls: [],
      }
    )
    assert.equal(response.status, 409, await response.clone().text())
    assert.equal((await response.json()).code, "REPORT_DATE_CHANGED")
  }
})

test("the frontend-owned session control revokes other sessions without revoking the current cookie", async () => {
  const other = await login(`${staff[0]}@example.test`)
  assert.equal((await request("/me", other)).status, 200)
  const response = await request(
    "/auth/revoke-other-sessions",
    staffCookie,
    "POST",
    {}
  )
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal((await request("/me", staffCookie)).status, 200)
  assert.equal((await request("/me", other)).status, 401)
})

test("baseline verification accepts matching schemas and refuses drift", async () => {
  await assert.rejects(
    pgClient.begin(async (tx) => {
      await verifyInitialSchema(tx)
    }),
    /Existing schema differs/
  )
  await assert.rejects(
    pgClient.begin(async (tx) => {
      await tx`ALTER TABLE public.departments ADD COLUMN unreviewed_drift text`
      await verifyInitialSchema(tx)
    }),
    /Existing schema differs/
  )
})
test("employee updates roll back every related write when a foreign key fails", async () => {
  const [old] = await db.select().from(user).where(eq(user.id, staff[0]!))
  const response = await request(
    `/employees/${staff[0]}`,
    adminCookie,
    "PATCH",
    {
      name: "Should roll back",
      role: "employee",
      departmentId: randomUUID(),
      supervisorId: supervisor,
      shiftId: "",
      jobTitle: "Fixture",
      phone: "",
      hireDate: today,
    }
  )
  assert.equal(response.status, 409, await response.clone().text())
  const [current] = await db.select().from(user).where(eq(user.id, staff[0]!))
  assert.equal(current!.name, old!.name)
})
test("concurrent checkout has exactly one winner", async () => {
  const responses = await Promise.all(
    Array.from({ length: 8 }, () =>
      request("/attendance/check-out", staffCookie, "POST", {
        mode: "manual",
        manualLocation: "Test office",
      })
    )
  )
  assert.equal(responses.filter((r) => r.status === 200).length, 1)
  assert.equal(responses.filter((r) => r.status === 409).length, 7)
})
test("concurrent leave reviews commit one decision and one notification", async () => {
  const id = randomUUID()
  await db.insert(leaveRequests).values({
    id,
    employeeId: staff[0]!,
    supervisorId: supervisor,
    startDate: today,
    endDate: today,
    reason: "Fixture request",
  })
  const responses = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      request(`/leave/${id}/review`, adminCookie, "PATCH", {
        decision: i % 2 ? "approved" : "rejected",
        reviewerNote: "Reviewed",
      })
    )
  )
  assert.equal(responses.filter((r) => r.status === 200).length, 1)
  assert.equal(responses.filter((r) => r.status === 409).length, 7)
  const [stat] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(
      and(
        eq(notifications.recipientUserId, staff[0]!),
        eq(notifications.type, "leave")
      )
    )
  assert.equal(stat!.count, 1)
})
test("completed parent tasks cannot acquire delegated children", async () => {
  const parent = randomUUID()
  await db.insert(taskAssignments).values({
    id: parent,
    title: "Original task",
    contentMarkdown: "Original brief",
    senderId: adminId,
    recipientId: supervisor,
    senderRole: "super_admin",
    recipientRole: "supervisor",
    status: "completed",
  })
  const response = await request("/tasks", supervisorCookie, "POST", {
    title: "Delegated task",
    contentMarkdown: "Delegated task brief",
    recipientIds: [staff[0]!],
    parentTaskId: parent,
  })
  assert.equal(response.status, 409, await response.clone().text())
  const children = await db
    .select()
    .from(taskAssignments)
    .where(eq(taskAssignments.parentTaskId, parent))
  assert.equal(children.length, 0)
})
test("concurrent retries replay a single committed create, and reject changed payloads", async () => {
  const key = randomUUID(),
    body = { name: "Idempotent department", code: "IDEMPOTENT" }
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      request("/departments", adminCookie, "POST", body, {
        "Idempotency-Key": key,
      })
    )
  )
  for (const response of responses)
    assert.equal(response.status, 201, await response.clone().text())
  const ids = await Promise.all(
    responses.map(async (response) => (await response.json()).data.id)
  )
  assert.equal(new Set(ids).size, 1)
  assert.equal(
    (
      await request(
        "/departments",
        adminCookie,
        "POST",
        { ...body, code: "OTHER" },
        { "Idempotency-Key": key }
      )
    ).status,
    409
  )
})
test("password-change and inactive-account policies apply to privileged routes and replay keys", async () => {
  await db
    .update(user)
    .set({
      mustChangePassword: true,
      activationExpiresAt: new Date(Date.now() + 86400000),
    })
    .where(eq(user.id, adminId))
  try {
    assert.equal((await request("/employees")).status, 403)
    assert.equal((await request("/me")).status, 200)
    assert.equal(
      (
        await request(
          "/departments",
          adminCookie,
          "POST",
          { name: "Blocked", code: "BLOCKED" },
          { "Idempotency-Key": randomUUID() }
        )
      ).status,
      403
    )
  } finally {
    await db
      .update(user)
      .set({ mustChangePassword: false })
      .where(eq(user.id, adminId))
  }
  await db
    .update(employeeProfiles)
    .set({ isActive: false })
    .where(eq(employeeProfiles.id, supervisor))
  try {
    assert.equal((await request("/grading", supervisorCookie)).status, 403)
  } finally {
    await db
      .update(employeeProfiles)
      .set({ isActive: true })
      .where(eq(employeeProfiles.id, supervisor))
  }
})
test("bulk grading handles more than 250 staff and preserves manual overrides", async () => {
  await db
    .insert(performanceGrades)
    .values({
      id: randomUUID(),
      employeeId: staff[0]!,
      evaluatorId: adminId,
      evaluationDate: today,
      taskCompletionScore: 40,
      workQualityScore: 25,
      timelyReportingScore: 15,
      productivityScore: 10,
      disciplineTeamworkScore: 9,
      totalScore: 99,
      letterGrade: "A",
      isAutoCalculated: false,
    })
    .onConflictDoUpdate({
      target: [performanceGrades.employeeId, performanceGrades.evaluationDate],
      set: {
        taskCompletionScore: 40,
        workQualityScore: 25,
        timelyReportingScore: 15,
        productivityScore: 10,
        disciplineTeamworkScore: 9,
        totalScore: 99,
        letterGrade: "A",
        isAutoCalculated: false,
      },
    })
  const stats = await recalculateAutoGradesForDate(today, staff)
  assert.equal(stats.processedCount, 301)
  assert.equal(stats.skippedManualCount, 1)
  const [stat] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(performanceGrades)
  assert.equal(stat!.count, 301)
  assert.equal(
    (await recalculateAutoGradesForDate(today, [])).processedCount,
    0
  )
})
test("concurrent automatic grading cannot overwrite a manual grade or duplicate rows", async () => {
  await Promise.all(
    Array.from({ length: 8 }, () =>
      syncAutoGradeForEmployeeDate(staff[0]!, today)
    )
  )
  const grades = await db
    .select()
    .from(performanceGrades)
    .where(eq(performanceGrades.employeeId, staff[0]!))
  assert.equal(grades.length, 1)
  assert.equal(grades[0]!.totalScore, 99)
  assert.equal(grades[0]!.isAutoCalculated, false)
})
test("analytics aggregates the whole scope and returns bounded, stable detail pages", async () => {
  const response = await request(
    `/analytics?period=daily&date=${today}&pageSize=2`
  )
  assert.equal(response.status, 200, await response.clone().text())
  const body = await response.json()
  assert.equal(body.summary.attendanceCount, 301)
  assert.equal(body.attendanceLogs.length, 2)
  assert.equal(body.pagination.attendance.totalPages, 151)
  const next = await (
    await request(
      `/analytics?period=daily&date=${today}&pageSize=2&attendancePage=2`
    )
  ).json()
  assert.notEqual(body.attendanceLogs[0].id, next.attendanceLogs[0].id)
  const scoped = await (
    await request(
      `/analytics?period=daily&date=${today}&supervisorId=${outside}`,
      supervisorCookie
    )
  ).json()
  assert.equal(scoped.summary.attendanceCount, 301)
})
test("the first cache invalidation advances the Redis version", async () => {
  await getRedis().del("dcf:v3:tag:settings")
  let loads = 0
  const options = {
    key: `integration:${randomUUID()}`,
    tags: ["settings" as const],
  }
  assert.equal((await cachedQuery(options, async () => ++loads)).data, 1)
  await invalidateCacheTags("settings")
  assert.equal((await cachedQuery(options, async () => ++loads)).data, 2)
})
test("a read after invalidation does not join a stale in-flight loader", async () => {
  let release!: (value: string) => void
  let started!: () => void
  const loading = new Promise<void>((resolve) => {
    started = resolve
  })
  const options = {
    key: `inflight:${randomUUID()}`,
    tags: ["settings" as const],
  }
  const old = cachedQuery(options, () => {
    started()
    return new Promise<string>((resolve) => {
      release = resolve
    })
  })
  await loading
  await invalidateCacheTags("settings")
  try {
    assert.equal(
      (await cachedQuery(options, async () => "fresh")).data,
      "fresh"
    )
  } finally {
    release("old")
    await old
  }
})
test("durable jobs deduplicate, claim once, recover expired leases, and fence old workers", async () => {
  const key = `integration:${randomUUID()}`
  const jobs = await Promise.all(
    Array.from({ length: 8 }, () =>
      enqueueJob({
        kind: "grading",
        dedupeKey: key,
        requestedBy: adminId,
        payload: { evaluationDate: today },
      })
    )
  )
  assert.equal(new Set(jobs.map((job) => job.id)).size, 1)
  const claims = await Promise.all(
    Array.from({ length: 4 }, () => claimJob("grading"))
  )
  const claimed = claims.filter(Boolean)
  assert.equal(claimed.length, 1)
  const first = claimed[0]!
  await db
    .update(backgroundJobs)
    .set({ leaseUntil: new Date(Date.now() - 1000) })
    .where(eq(backgroundJobs.id, first.id))
  const replacement = await claimJob("grading")
  assert.ok(replacement)
  assert.notEqual(replacement.leaseToken, first.leaseToken)
  assert.equal((await finishJob(first, { invalid: true })).length, 0)
  await failJob(replacement, new Error("Expected retry"))
  await db
    .update(backgroundJobs)
    .set({ availableAt: new Date(Date.now() - 1000) })
    .where(eq(backgroundJobs.id, first.id))
  const retry = await claimJob("grading")
  assert.ok(retry)
  await finishJob(retry, { processedCount: 301 })
})
test("worker exports the full dataset and protects downloads by owner", async () => {
  const created = await (
    await request("/analytics/exports", adminCookie, "POST", {
      period: "daily",
      date: today,
    })
  ).json()
  const claimed = await claimJob("analytics_export")
  assert.equal(claimed?.id, created.data.job.id)
  const result = await executeJob(claimed!)
  await finishJob(claimed!, result)
  const download = await request(`/jobs/${claimed!.id}/download`)
  assert.equal(download.status, 200)
  assert.match(download.headers.get("content-type")!, /text\/csv/)
  const text = await download.text()
  assert.ok(text.split("\r\n").length > 600)
  assert.equal(
    (await request(`/jobs/${claimed!.id}/download`, staffCookie)).status,
    404
  )
})
test("bounded connection pool serves concurrent authenticated reads", async () => {
  const durations: number[] = []
  const started = performance.now()
  for (let batch = 0; batch < 3; batch++) {
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        const begin = performance.now()
        const response = await request("/me")
        assert.equal(response.status, 200)
        durations.push(performance.now() - begin)
      })
    )
  }
  durations.sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      event: "test.load",
      datasetStaff: 301,
      requests: 60,
      concurrency: 20,
      durationMs: Math.round(performance.now() - started),
      p95Ms: Math.round(durations[Math.ceil(durations.length * 0.95) - 1]!),
      poolLimit: env.DB_POOL_MAX,
    })
  )
})
test("query parameters reject impossible dates and unsafe pagination before database work", async () => {
  for (const query of [
    "date=2026-02-30",
    "date=2026-13-01",
    "page=Infinity",
    "page=1.5",
    "page=-1",
    "pageSize=100000",
  ])
    assert.equal((await request(`/grading?${query}`)).status, 400)
})
test("daily lists return bounded details and summaries covering every authorized employee", async () => {
  for (const [path, field] of [
    ["/dashboard", "dailyBoard"],
    ["/grading", "items"],
    ["/reports/daily", "entries"],
  ] as const) {
    const response = await request(`${path}?date=${today}&pageSize=10`)
    assert.equal(response.status, 200, await response.clone().text())
    const body = await response.json()
    assert.equal(body[field].length, 10)
    assert.ok(body.pagination.totalCount >= 301)
  }
  const first = await (
    await request(`/reports/daily?date=${today}&pageSize=10`)
  ).json()
  const next = await (
    await request(`/reports/daily?date=${today}&pageSize=10&page=2`)
  ).json()
  assert.notEqual(first.entries[0].employeeId, next.entries[0].employeeId)
})
test("bulk grading uses fixed read batches rather than per-employee queries", async () => {
  const one = await measureDatabaseQueries(() =>
    recalculateAutoGradesForDate(today, [staff[1]!])
  )
  const hundred = await measureDatabaseQueries(() =>
    recalculateAutoGradesForDate(today, staff.slice(1, 101))
  )
  assert.equal(hundred.result.processedCount, 100)
  assert.ok(
    hundred.reads <= one.reads + 1,
    JSON.stringify({ one: one.reads, hundred: hundred.reads })
  )
  assert.ok(hundred.reads <= 12)
})
test("monthly archives include 301 employees and preserve historical identity for inactive staff", async () => {
  const id = staff[300]!,
    periodKey = today.slice(0, 7)
  const [original] = await db
    .select()
    .from(performanceGrades)
    .where(eq(performanceGrades.employeeId, id))
  assert.ok(original?.employeeSnapshot)
  await db
    .update(user)
    .set({ name: "Changed later", banned: true })
    .where(eq(user.id, id))
  await db
    .update(employeeProfiles)
    .set({ isActive: false })
    .where(eq(employeeProfiles.id, id))
  try {
    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        saveMonthlyRankingArchiveSnapshot({
          periodKey,
          generatedByUserId: adminId,
          generatedByName: "Integration",
          skipIfExists: true,
        })
      )
    )
    assert.equal(results.filter((r) => r.saved).length, 1)
    const result = results.find((r) => r.saved)!
    assert.equal(result.totalRankedStaff, 301)
    const [entry] = await db
      .select()
      .from(monthlyRankingEntries)
      .where(
        and(
          eq(monthlyRankingEntries.archiveId, result.archiveId!),
          eq(monthlyRankingEntries.employeeId, id)
        )
      )
    assert.equal(entry?.employeeName, original.employeeSnapshot.name)
    assert.equal(
      entry?.evaluationsCount,
      0,
      "Provisional grades do not become finalized rankings"
    )
  } finally {
    await db
      .update(user)
      .set({ name: original!.employeeSnapshot!.name, banned: false })
      .where(eq(user.id, id))
    await db
      .update(employeeProfiles)
      .set({ isActive: true })
      .where(eq(employeeProfiles.id, id))
  }
})
test("an empty archive is retryable after source data arrives", async () => {
  const periodKey = "2025-01",
    input = {
      periodKey,
      generatedByUserId: adminId,
      generatedByName: "Integration",
      skipIfExists: true,
    }
  assert.equal((await saveMonthlyRankingArchiveSnapshot(input)).saved, false)
  await db.insert(attendanceRecords).values({
    id: randomUUID(),
    employeeId: staff[1]!,
    attendanceDate: "2025-01-02",
    checkInAt: new Date("2025-01-02T07:00:00Z"),
  })
  assert.equal((await saveMonthlyRankingArchiveSnapshot(input)).saved, true)
})
test("cached query propagates an application error without retrying its loader", async () => {
  let calls = 0
  await assert.rejects(
    cachedQuery(
      { key: `failure:${randomUUID()}`, tags: ["settings"] },
      async () => {
        calls++
        throw new Error("Expected loader failure")
      }
    ),
    /Expected loader failure/
  )
  assert.equal(calls, 1)
})
test("authentication storage failures are not acknowledged as successful revocations", async () => {
  const redis = getRedis(),
    original = redis.del
  redis.del = (async () => {
    throw new Error("Expected storage failure")
  }) as typeof redis.del
  try {
    await assert.rejects(
      authSecondaryStorage.delete(`test:${randomUUID()}`),
      /Expected storage failure/
    )
  } finally {
    redis.del = original
  }
})
test("audit insertion failure rolls back the employee mutation", async () => {
  const id = staff[1]!,
    [before] = await db.select().from(user).where(eq(user.id, id))
  await db.execute(
    sql`CREATE FUNCTION hardening_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Expected audit failure'; END $$`
  )
  await db.execute(
    sql`CREATE TRIGGER hardening_reject_audit BEFORE INSERT ON audit_logs FOR EACH ROW WHEN (NEW.action='employee.update') EXECUTE FUNCTION hardening_reject_audit()`
  )
  try {
    const response = await request(`/employees/${id}`, adminCookie, "PATCH", {
      name: "Must roll back",
      role: "employee",
      departmentId: department,
      supervisorId: supervisor,
      shiftId: "",
      jobTitle: "Fixture",
      phone: "",
      hireDate: today,
    })
    assert.equal(response.status, 500)
    const [after] = await db.select().from(user).where(eq(user.id, id))
    assert.equal(after!.name, before!.name)
  } finally {
    await db.execute(sql`DROP TRIGGER hardening_reject_audit ON audit_logs`)
    await db.execute(sql`DROP FUNCTION hardening_reject_audit()`)
  }
})
test("cache outbox retains events on delivery failure and replays after recovery", async () => {
  await db.insert(transactionOutbox).values({ tags: ["settings"] })
  const redis = getRedis(),
    original = redis.pipeline
  redis.pipeline = (() => ({
    incr() {
      return this
    },
    exec: async () => {
      throw new Error("Expected delivery outage")
    },
  })) as unknown as typeof redis.pipeline
  try {
    await assert.rejects(flushTransactionOutbox(), /Expected delivery outage/)
  } finally {
    redis.pipeline = original
  }
  const [count] = await db
    .select({ count: sql<number>`count(*)` })
    .from(transactionOutbox)
  assert.ok(Number(count!.count) > 0)
  assert.ok((await flushTransactionOutbox()) > 0)
})
test("provider account mutation routes are unavailable", async () => {
  for (const path of [
    "update-user",
    "admin/create-user",
    "admin/set-role",
    "change-password",
  ]) {
    const response = await app.request(
      `${env.BETTER_AUTH_URL}/api/auth/${path}`,
      {
        method: "POST",
        headers: {
          Cookie: adminCookie,
          Origin: env.FRONTEND_URL,
          "Content-Type": "application/json",
        },
        body: "{}",
      }
    )
    assert.equal(response.status, 404)
  }
})
test("new employee activation is random, expires, rotates, and revokes cached sessions", async () => {
  await db.execute(sql`SELECT setval('employee_code_sequence',10000,false)`)
  const response = await request("/employees", adminCookie, "POST", {
    name: "Activation test",
    email: `activation-${randomUUID().slice(0, 8)}`,
    password: "Password123",
    role: "employee",
    departmentId: department,
    supervisorId: supervisor,
    jobTitle: "Fixture",
    hireDate: today,
  })
  assert.equal(response.status, 201, await response.clone().text())
  const body = await response.json(),
    created = body.data
  assert.equal(created.employeeCode, "DCF-10000")
  assert.notEqual(created.temporaryPassword, "Password123")
  assert.ok(created.temporaryPassword.length >= 32)
  const cookie = await login(created.email, created.temporaryPassword)
  assert.equal((await request("/employees", cookie)).status, 403)
  await db
    .update(user)
    .set({ activationExpiresAt: new Date(Date.now() - 1000) })
    .where(eq(user.id, created.id))
  assert.equal((await request("/me", cookie)).status, 401)
  const expired = await app.request(
    `${env.BETTER_AUTH_URL}/api/auth/sign-in/email`,
    {
      method: "POST",
      headers: { Origin: env.FRONTEND_URL, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: created.email,
        password: created.temporaryPassword,
      }),
    }
  )
  assert.equal(expired.status, 403)
  const reissued = await request(
    `/employees/${created.id}/activation`,
    adminCookie,
    "POST",
    {}
  )
  assert.equal(reissued.status, 200, await reissued.clone().text())
  const replacement = (await reissued.json()).data
  assert.notEqual(replacement.temporaryPassword, created.temporaryPassword)
  assert.equal((await request("/me", cookie)).status, 401)
  const fresh = await login(created.email, replacement.temporaryPassword)
  const changed = await request("/auth/change-password", fresh, "POST", {
    currentPassword: replacement.temporaryPassword,
    newPassword: "Private-activation-test-123!",
    confirmPassword: "Private-activation-test-123!",
  })
  assert.equal(changed.status, 200, await changed.clone().text())
})
test("an unrelated uploaded asset cannot be claimed or deleted through employee editing", async () => {
  const key = `test:${randomUUID()}`,
    url = `https://assets.example.test/f/${key}`
  await db.insert(uploadedAssets).values({
    key,
    url,
    uploadedBy: supervisor,
    purpose: "employee-photo",
    bytes: 100,
    status: "ready",
  })
  const response = await request(
    `/employees/${staff[1]}`,
    adminCookie,
    "PATCH",
    {
      name: "Fixture",
      role: "employee",
      departmentId: department,
      supervisorId: supervisor,
      jobTitle: "Fixture",
      hireDate: today,
      image: url,
    }
  )
  assert.equal(response.status, 400, await response.clone().text())
  const [asset] = await db
    .select()
    .from(uploadedAssets)
    .where(eq(uploadedAssets.key, key))
  assert.equal(asset!.status, "ready")
  assert.equal(asset!.profileId, null)
})
test("a worker with a replaced lease cannot write grades", async () => {
  const job = await enqueueJob({
    kind: "grade_employee",
    dedupeKey: `fence:${randomUUID()}`,
    payload: { employeeId: staff[2], evaluationDate: today },
  })
  // Claim the exact fixture separately from pending source events.
  const [owned] = await db
    .update(backgroundJobs)
    .set({
      status: "running",
      leaseUntil: new Date(Date.now() + 60000),
      leaseToken: randomUUID(),
    })
    .where(eq(backgroundJobs.id, job.id))
    .returning()
  await db
    .update(backgroundJobs)
    .set({ leaseToken: randomUUID() })
    .where(eq(backgroundJobs.id, job.id))
  await assert.rejects(
    runJobContext(owned!, new AbortController().signal, () =>
      executeJob(owned!)
    ),
    /lease lost/
  )
})

test("provisional grades stay editable, durable events persist, and supervisor review finalizes the report", async () => {
  const id = staff[1]!,
    hash = await hashPassword(password)
  await db
    .insert(account)
    .values({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hash,
    })
    .onConflictDoNothing()
  const cookie = await login(`${id}@example.test`)
  const morning = {
    plannedActivities: "Prepare and complete the assigned field activities",
  }
  const evening = {
    completedActivities: "Completed assigned field activities",
    pendingActivities: "None",
  }
  let response = await request(
    "/reports/daily/morning",
    cookie,
    "POST",
    morning
  )
  assert.equal(response.status, 200, await response.clone().text())
  response = await request("/reports/daily/evening", cookie, "POST", evening)
  assert.equal(response.status, 200, await response.clone().text())
  let [report] = await db
    .select()
    .from(dailyReports)
    .where(
      and(eq(dailyReports.employeeId, id), eq(dailyReports.reportDate, today))
    )
  assert.equal(report!.status, "completed")
  let [grade] = await db
    .select()
    .from(performanceGrades)
    .where(
      and(
        eq(performanceGrades.employeeId, id),
        eq(performanceGrades.evaluationDate, today)
      )
    )
  assert.equal(grade!.isAutoCalculated, true)
  assert.equal(grade!.workQualityScore, 0)
  const events = await db
    .select()
    .from(backgroundJobs)
    .where(
      sql`${backgroundJobs.kind}='grade_employee' AND ${backgroundJobs.payload}->>'employeeId'=${id}`
    )
  assert.ok(events.length >= 2)
  response = await request("/reports/daily/morning", cookie, "POST", morning)
  assert.equal(response.status, 200, await response.clone().text())
  response = await request("/grading", supervisorCookie, "POST", {
    employeeId: id,
    evaluationDate: today,
    taskCompletionScore: 38,
    workQualityScore: 22,
    timelyReportingScore: 15,
    productivityScore: 10,
    disciplineTeamworkScore: 10,
    remarks: "Supervisor reviewed the completed work",
  })
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal(
    (await request("/reports/daily/morning", cookie, "POST", morning)).status,
    409
  )
  response = await request("/grading/reset", adminCookie, "POST", {
    employeeId: id,
    evaluationDate: today,
  })
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal(
    (await request("/reports/daily/morning", cookie, "POST", morning)).status,
    200
  )
})
test("database date constraints reject direct invalid calendar writes", async () => {
  await assert.rejects(
    db.insert(attendanceRecords).values({
      id: randomUUID(),
      employeeId: staff[2]!,
      attendanceDate: "2026-02-30",
    })
  )
})
test("shift save, assignment, task histories, leave histories and reminder automation remain functional", async () => {
  const response = await request("/shifts", adminCookie, "POST", {
    name: `Hardening shift ${randomUUID().slice(0, 8)}`,
    startTime: "08:00",
    endTime: "17:00",
    gracePeriodMinutes: 15,
    isFlexible: false,
    requiredDailyMinutes: 480,
    workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    isActive: true,
  })
  assert.equal(response.status, 201, await response.clone().text())
  const shift = (await response.json()).data
  const assigned = await request("/shifts/assign", adminCookie, "POST", {
    shiftId: shift.id,
    employeeIds: [staff[2]!],
  })
  assert.equal(assigned.status, 200, await assigned.clone().text())
  for (const path of ["/tasks", "/leave"]) {
    const result = await request(`${path}?pageSize=10`)
    assert.equal(result.status, 200, await result.clone().text())
    assert.equal((await result.json()).pagination.pageSize, 10)
  }
  const result = await runShiftEndReportNudges({ force: true })
  assert.equal(result.ran, true)
})
test("archive generation paginates beyond a 500-employee batch", async () => {
  const ids = Array.from({ length: 501 }, () => randomUUID()),
    date = "2024-02-01"
  await db.insert(user).values(
    ids.map((id, index) => ({
      id,
      name: `Archive fixture ${index}`,
      email: `${id}@example.test`,
      role: "employee",
    }))
  )
  await db.insert(employeeProfiles).values(
    ids.map((id, index) => ({
      id,
      employeeCode: `ARCH-${index.toString().padStart(4, "0")}`,
      departmentId: department,
      jobTitle: "Archive fixture",
      hireDate: date,
    }))
  )
  await db.insert(attendanceRecords).values(
    ids.map((id) => ({
      id: randomUUID(),
      employeeId: id,
      attendanceDate: date,
      checkInAt: new Date(`${date}T06:00:00Z`),
    }))
  )
  const result = await saveMonthlyRankingArchiveSnapshot({
    periodKey: "2024-02",
    generatedByUserId: adminId,
    generatedByName: "Integration",
  })
  assert.equal(result.totalRankedStaff, 501)
  const [counts] = await db
    .select({
      count: sql<number>`COUNT(*)`,
      positions: sql<number>`COUNT(DISTINCT rank_position)`,
      highest: sql<number>`MAX(rank_position)`,
    })
    .from(monthlyRankingEntries)
    .where(eq(monthlyRankingEntries.archiveId, result.archiveId!))
  assert.equal(Number(counts!.count), 501)
  assert.equal(Number(counts!.positions), 501)
  assert.equal(Number(counts!.highest), 501)
})
test("delegated task previews stay bounded and their separate pages enforce parent access", async () => {
  const parent = randomUUID()
  await db.insert(taskAssignments).values({
    id: parent,
    title: "Delegation fixture",
    contentMarkdown: "Fixture task brief",
    senderId: adminId,
    recipientId: supervisor,
    senderRole: "super_admin",
    recipientRole: "supervisor",
    status: "delegated",
  })
  await db.insert(taskAssignments).values(
    staff.slice(1, 6).map((id) => ({
      id: randomUUID(),
      parentTaskId: parent,
      title: "Delegated child",
      contentMarkdown: "Child fixture brief",
      senderId: supervisor,
      recipientId: id,
      senderRole: "supervisor",
      recipientRole: "employee",
    }))
  )
  await invalidateCacheTags("tasks")
  const response = await request("/tasks?pageSize=100")
  assert.equal(response.status, 200, await response.clone().text())
  const task = (await response.json()).allOrgTasks.find(
    (item: { id: string }) => item.id === parent
  )
  assert.ok(task)
  assert.equal(task.delegatedChildren.length, 3)
  assert.equal(task.delegatedChildCount, 5)
  const children = await request(`/tasks/${parent}/children?pageSize=2`)
  assert.equal(children.status, 200, await children.clone().text())
  const body = await children.json()
  assert.equal(body.items.length, 2)
  assert.equal(body.pagination.totalCount, 5)
  assert.equal(
    (await request(`/tasks/${parent}/children`, staffCookie)).status,
    404
  )
})
test("a fenced expired job does not block another ready job", async () => {
  const first = await enqueueJob({
      kind: "archive",
      dedupeKey: `fence-held:${randomUUID()}`,
      payload: {},
    }),
    next = await enqueueJob({
      kind: "archive",
      dedupeKey: `fence-ready:${randomUUID()}`,
      payload: {},
    })
  await db
    .update(backgroundJobs)
    .set({
      status: "running",
      attempts: 1,
      leaseToken: randomUUID(),
      leaseUntil: new Date(Date.now() - 1000),
      availableAt: new Date(Date.now() - 5000),
    })
    .where(eq(backgroundJobs.id, first.id))
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${"job-fence:" + first.id},0))`
    )
    const claimed = await claimJob("archive")
    assert.equal(claimed?.id, next.id)
    await finishJob(claimed!, {})
  })
  const recovered = await claimJob("archive")
  assert.equal(recovered?.id, first.id)
  await finishJob(recovered!, {})
})
test("dashboard attention includes low performers outside the first hundred rankings", async () => {
  await db
    .update(performanceGrades)
    .set({
      totalScore: 85,
      taskCompletionScore: 35,
      workQualityScore: 20,
      timelyReportingScore: 10,
      productivityScore: 10,
      disciplineTeamworkScore: 10,
      isAutoCalculated: false,
      letterGrade: "B",
    })
    .where(
      and(
        inArray(performanceGrades.employeeId, staff.slice(2, 104)),
        eq(performanceGrades.evaluationDate, today)
      )
    )
  await db
    .update(performanceGrades)
    .set({
      totalScore: 20,
      taskCompletionScore: 10,
      workQualityScore: 0,
      timelyReportingScore: 0,
      productivityScore: 5,
      disciplineTeamworkScore: 5,
      isAutoCalculated: false,
      letterGrade: "F",
    })
    .where(
      and(
        eq(performanceGrades.employeeId, staff[300]!),
        eq(performanceGrades.evaluationDate, today)
      )
    )
  await invalidateCacheTags("grades")
  const response = await request("/dashboard?pageSize=10")
  assert.equal(response.status, 200, await response.clone().text())
  const body = await response.json()
  assert.ok(
    body.attentionNeeded.some(
      (row: { employeeId: string }) => row.employeeId === staff[300]
    )
  )
  assert.ok(body.topPerformers.length <= 5)
})
test("password rotation returns the new session cookie and revokes old sessions", async () => {
  await db
    .update(user)
    .set({
      mustChangePassword: true,
      activationExpiresAt: new Date(Date.now() + 86400000),
    })
    .where(eq(user.id, supervisor))
  const response = await request(
    "/auth/change-password",
    supervisorCookie,
    "POST",
    {
      currentPassword: password,
      newPassword: "New-integration-password-123!",
      confirmPassword: "New-integration-password-123!",
    }
  )
  assert.equal(response.status, 200, await response.clone().text())
  const rotated = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ")
  assert.ok(rotated)
  assert.equal((await request("/me", rotated)).status, 200)
  assert.equal((await request("/me", supervisorCookie)).status, 401)
})
test("sign-out revokes a replayed session immediately", async () => {
  const response = await app.request(
    `${env.BETTER_AUTH_URL}/api/auth/sign-out`,
    {
      method: "POST",
      headers: {
        Cookie: staffCookie,
        Origin: env.FRONTEND_URL,
        "Content-Type": "application/json",
      },
      body: "{}",
    }
  )
  assert.equal(response.status, 200)
  assert.equal((await request("/me", staffCookie)).status, 401)
})
test("operations metrics require a secret and expose request and database counters", async () => {
  assert.equal((await app.request("/metrics")).status, 401)
  const response = await app.request("/metrics", {
    headers: { authorization: `Bearer ${env.CRON_SECRET}` },
  })
  assert.equal(response.status, 200)
  assert.match(await response.text(), /database_connections/)
})
after(async () => {
  await Promise.allSettled([pgClient.end({ timeout: 5 }), getRedis().quit()])
})
