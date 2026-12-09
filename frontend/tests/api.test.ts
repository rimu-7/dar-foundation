import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import { API_ORIGIN, ApiError, apiRequest } from "../lib/api/client"
import { reviewLeaveRequest } from "../lib/api/leave"
import { createLoaders } from "../lib/api/adapters"
import { dispatchTask } from "../lib/api/tasks"
import { safeReturnPath } from "../lib/navigation"
import type { PortalSession } from "../lib/types/session"

const { loadAttendance, loadDashboard, loadEmployees, loadRankings, loadTasks } = createLoaders(apiRequest)

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})
const session: PortalSession = {
  ok: true,
  eatDate: "2026-12-04",
  user: {
    id: "viewer",
    name: "Test Viewer",
    email: "viewer@example.test",
    role: "employee",
    image: null,
    banned: false,
    mustChangePassword: false,
  },
  profile: null,
  rankingsPublished: false,
}
const signal = () => new AbortController().signal
function mockResponse(body: unknown, status = 200) {
  let request: { url: string; init: RequestInit } | undefined
  globalThis.fetch = async (input, init) => {
    request = { url: String(input), init: init ?? {} }
    return Response.json(body, { status })
  }
  return () => {
    assert.ok(request)
    return request
  }
}

test("API requests go directly to Hono and include the session cookie", async () => {
  const request = mockResponse({ ok: true })
  await apiRequest("/me")
  assert.equal(request().url, `${API_ORIGIN}/api/v1/me`)
  assert.equal(request().init.credentials, "include")
  assert.equal(request().init.cache, "no-store")
  assert.ok(request().init.signal)
})

test("JSON bodies receive content type; upload boundaries are left to the browser", async () => {
  const request = mockResponse({ success: true })
  await apiRequest("/tasks", {
    method: "POST",
    body: JSON.stringify({ title: "Task" }),
  })
  assert.equal(
    new Headers(request().init.headers).get("Content-Type"),
    "application/json"
  )
  await apiRequest("/uploads/field-proof", {
    method: "POST",
    body: new FormData(),
  })
  assert.equal(new Headers(request().init.headers).get("Content-Type"), null)
})

test("HTTP and network errors remain distinguishable and actionable", async () => {
  mockResponse({ error: "Authentication required" }, 401)
  await assert.rejects(
    apiRequest("/me"),
    (error) => error instanceof ApiError && error.status === 401
  )
  mockResponse({ error: "Rate limited" }, 429)
  await assert.rejects(apiRequest("/me"), /wait a moment/)
  mockResponse({ error: "SQL query failed: private connection details" }, 500)
  await assert.rejects(
    apiRequest("/me"),
    (error) => error instanceof ApiError && !error.message.includes("SQL")
  )
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch")
  }
  await assert.rejects(
    apiRequest("/me"),
    (error) => error instanceof ApiError && error.status === 0
  )
})

test("a cancelled request stays cancelled", async () => {
  const controller = new AbortController()
  controller.abort()
  globalThis.fetch = async () => {
    throw controller.signal.reason
  }
  await assert.rejects(apiRequest("/me", { signal: controller.signal }), {
    name: "AbortError",
  })
})

test("mutations map frontend identifiers into the Hono contract without server actions", async () => {
  const request = mockResponse({ success: true, data: { createdCount: 1 } })
  const result = await dispatchTask({
    title: "Test task",
    contentMarkdown: "Complete the test task.",
    priority: "normal",
    dueDate: "",
    recipientProfileIds: ["employee-1"],
  })
  assert.equal(result.success, true)
  assert.deepEqual(JSON.parse(String(request().init.body)).recipientIds, [
    "employee-1",
  ])
  assert.equal(request().url, `${API_ORIGIN}/api/v1/tasks`)
  assert.equal(new Headers(request().init.headers).has("Next-Action"), false)
  await reviewLeaveRequest({
    requestId: "leave/1",
    decision: "approved",
    reviewerNote: "Approved",
  })
  assert.equal(request().url, `${API_ORIGIN}/api/v1/leave/leave%2F1/review`)
  assert.equal(request().init.method, "PATCH")
})

test("invalid mutation forms do not send requests", async () => {
  let requests = 0
  globalThis.fetch = async () => {
    requests++
    return Response.json({})
  }
  const result = await dispatchTask({
    title: "",
    contentMarkdown: "",
    priority: "normal",
    dueDate: "",
    recipientProfileIds: [],
  })
  assert.equal(result.success, false)
  assert.equal(requests, 0)
})

test("dashboard and directory map Hono IDs to presentation IDs", async () => {
  mockResponse({ dailyBoard: [{ id: "employee-1", name: "Employee" }] })
  const dashboard = await loadDashboard(
    new URLSearchParams(),
    session,
    signal(),
    {}
  )
  assert.equal(dashboard.dailyBoard[0].profileId, "employee-1")
  const request = mockResponse({
    employees: [{ id: "employee-1", name: "Employee", employeeCode: "EMP-1" }],
    supervisors: [],
  })
  const directory = await loadEmployees(
    new URLSearchParams("dept=field&q=alex&page=2"),
    session,
    signal(),
    {}
  )
  assert.equal(directory.employees[0].profileId, "employee-1")
  const url = new URL(request().url)
  assert.equal(url.searchParams.get("departmentId"), "field")
  assert.equal(url.searchParams.get("search"), "alex")
  assert.equal(url.searchParams.get("page"), "2")
})

test("attendance keeps server pagination and only sends supported filters", async () => {
  const request = mockResponse({
    todayEat: "2026-12-04",
    selectedDate: "2026-12-03",
    myTodayAttendance: null,
    records: [],
    mapPins: [{ id: "pin-one" }, { id: "pin-two" }],
    mapSummary: { limit: 100, count: 2, mayBeTruncated: false },
    pagination: { page: 2, pageSize: 10, totalCount: 31, totalPages: 4 },
    filters: { date: "2026-12-03", search: "alex", status: "all" },
  })
  const data = await loadAttendance(
    new URLSearchParams("date=2026-12-03&page=2&q=alex&unsupported=1"),
    session,
    signal(),
    {}
  )
  assert.equal(data.pagination.totalCount, 31)
  assert.equal(data.mapRecords.length, 2)
  assert.equal(data.startDate, "2026-12-03")
  assert.equal(new URL(request().url).searchParams.get("unsupported"), null)
  assert.equal(new URL(request().url).searchParams.get("search"), "alex")
})

test("task delegation identifiers are mapped at every level", async () => {
  mockResponse({
    viewerId: "viewer",
    recipients: [{ id: "employee-1" }],
    inboxTasks: [],
    sentTasks: [
      {
        senderId: "viewer",
        recipientId: "supervisor",
        delegatedChildren: [{ recipientId: "employee-1" }],
      },
    ],
    allOrgTasks: [],
  })
  const data = await loadTasks(new URLSearchParams(), session, signal(), {})
  assert.equal(data.viewerProfileId, "viewer")
  assert.equal(data.recipients[0].profileId, "employee-1")
  assert.equal(data.sentTasks[0].senderProfileId, "viewer")
  assert.equal(
    data.sentTasks[0].delegatedChildren[0].recipientProfileId,
    "employee-1"
  )
})

test("employee rankings handle restricted live data and a rolling 30 day window", async () => {
  mockResponse({
    todayEat: "2026-12-04",
    currentMonthKey: "2026-12",
    selectedPeriodKey: null,
    rankingsPublished: false,
    archives: [],
    selectedArchiveEntries: [],
    daily: null,
    weekly: null,
    monthly: null,
    dailyBooks: [],
    runningMonth: {
      periodKey: "2026-12",
      periodLabel: "December 2026",
      isArchived: false,
      currentDay: 4,
      totalDays: 31,
      daysRemaining: 27,
      progressPct: 13,
    },
  })
  const data = await loadRankings(new URLSearchParams(), session, signal(), {})
  assert.deepEqual(data.monthly.performance, [])
  assert.equal(data.latestFinalizedBook, null)
  assert.deepEqual(data.dailyRange, { start: "2026-11-05", end: "2026-12-04" })
  assert.equal(data.selectedDailyWindow, "last30")
})

test("return paths cannot redirect users to another origin", () => {
  for (const path of [
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "/\nexample.test",
  ])
    assert.equal(safeReturnPath(path), "/dashboard")
  assert.equal(
    safeReturnPath("/attendance?date=2026-12-03"),
    "/attendance?date=2026-12-03"
  )
})
