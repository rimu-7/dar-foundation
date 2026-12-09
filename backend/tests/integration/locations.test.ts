import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { before, after, test } from "node:test"
import { hashPassword } from "better-auth/crypto"
import { and, eq, gte, sql } from "drizzle-orm"
import {
  db,
  pgClient,
  user,
  account,
  departments,
  employeeProfiles,
  attendanceRecords,
  locationSessions,
  locationPoints,
  employeeLocations,
  auditLogs,
} from "../../src/db/index.js"
import { app } from "../../src/app.js"
import { env } from "../../src/lib/env.js"
import { getRedis } from "../../src/lib/redis.js"
import { getEatDateString } from "../../src/lib/timezone.js"
import { maintainLocations } from "../../src/lib/location-maintenance.js"

assert.equal(process.env.TEST_DATABASE_MODE, "isolated")
assert.ok(new URL(env.DATABASE_URL).pathname.endsWith("_test"))
const employeeId = randomUUID(),
  strangerId = randomUUID(),
  supervisorId = randomUUID(),
  departmentId = randomUUID(),
  attendanceId = randomUUID(),
  deviceId = randomUUID()
const password = "Location-test-password-123!",
  today = getEatDateString()
let employeeToken: string,
  rawToken: string,
  adminToken: string,
  strangerToken: string,
  supervisorToken: string,
  sessionId: string
async function login(email: string, pass = password) {
  const response = await app.request(
    `${env.BETTER_AUTH_URL}/api/auth/sign-in/email`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: pass }),
    }
  )
  assert.equal(response.status, 200, await response.clone().text())
  const token = response.headers.get("set-auth-token")
  assert.ok(token, "Native signed bearer header must be present")
  return { signed: token, raw: (await response.json()).token as string }
}
const request = (
  path: string,
  token = employeeToken,
  body?: unknown,
  method = body === undefined ? "GET" : "POST"
) =>
  app.request(`${env.BETTER_AUTH_URL}/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const start = (id: string = randomUUID()) => ({
  sessionId: id,
  deviceId,
  appVersion: "test-1",
  consentVersion: "office-location-v1",
  consentAccepted: true,
})
const point = (time = Date.now() - 500) => ({
  pointId: randomUUID(),
  recordedAt: new Date(time).toISOString(),
  latitude: -6.8,
  longitude: 39.2,
  accuracyMeters: 8,
  precision: "precise",
  isMock: false,
})
const upload = (
  points: ReturnType<typeof point>[],
  token = employeeToken,
  device = deviceId
) =>
  request(`/mobile/tracking/sessions/${sessionId}/points`, token, {
    deviceId: device,
    points,
  })
before(async () => {
  await db.insert(departments).values({
    id: departmentId,
    name: `Location ${departmentId}`,
    code: `LOC-${departmentId.slice(0, 8)}`,
  })
  const people = [employeeId, strangerId, supervisorId]
  await db.insert(user).values(
    people.map((id) => ({
      id,
      name: "Location fixture",
      email: `${id}@example.test`,
      emailVerified: true,
      role: id === supervisorId ? "supervisor" : "employee",
    }))
  )
  await db.insert(employeeProfiles).values(
    people.map((id) => ({
      id,
      employeeCode: `LOC-${id.slice(0, 8)}`,
      departmentId,
      jobTitle: "Location fixture",
      hireDate: today,
    }))
  )
  const hash = await hashPassword(password)
  await db.insert(account).values(
    people.map((id) => ({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hash,
    }))
  )
  const employee = await login(`${employeeId}@example.test`)
  employeeToken = employee.signed
  rawToken = employee.raw
  adminToken = (
    await login(process.env.TEST_LOGIN_EMAIL!, process.env.TEST_LOGIN_PASSWORD!)
  ).signed
  strangerToken = (await login(`${strangerId}@example.test`)).signed
  supervisorToken = (await login(`${supervisorId}@example.test`)).signed
})
test("native signed bearer is required and bootstrap only exposes own basic data", async () => {
  assert.equal((await request("/mobile/bootstrap", rawToken)).status, 401)
  const response = await request("/mobile/bootstrap")
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.user.id, employeeId)
  assert.equal(body.permissions.canViewEmployeeLocations, false)
  assert.equal(body.attendance, null)
  assert.match(response.headers.get("cache-control")!, /no-store/)
  assert.equal(
    (await request("/mobile/tracking/sessions", employeeToken, start())).status,
    409
  )
  assert.equal(
    (await request("/mobile/tracking/sessions", adminToken, start())).status,
    403
  )
  await db.insert(attendanceRecords).values({
    id: attendanceId,
    employeeId,
    attendanceDate: today,
    checkInAt: new Date(Date.now() - 3600000),
    status: "present",
  })
})
test("concurrent starts create exactly one sharing session and retries are idempotent", async () => {
  const a = start(),
    b = start(),
    responses = await Promise.all([
      request("/mobile/tracking/sessions", employeeToken, a),
      request("/mobile/tracking/sessions", employeeToken, b),
    ])
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409])
  const body = await responses.find((r) => r.status === 201)!.json()
  sessionId = body.session.id
  assert.equal(
    (
      await request(
        "/mobile/tracking/sessions",
        employeeToken,
        start(sessionId)
      )
    ).status,
    200
  )
  await db
    .update(locationSessions)
    .set({ startedAt: new Date(Date.now() - 5000) })
    .where(eq(locationSessions.id, sessionId))
})
test("location reads are Super Admin only, and uploads are owner/device bound", async () => {
  for (const token of [employeeToken, strangerToken, supervisorToken])
    for (const path of [
      "/admin/locations/live",
      `/admin/locations/employees/${employeeId}/history`,
    ])
      assert.equal((await request(path, token)).status, 403)
  assert.equal(
    (
      await request(
        `/admin/locations/sessions/${sessionId}/stop`,
        supervisorToken,
        {}
      )
    ).status,
    403
  )
  assert.equal((await upload([point()], strangerToken)).status, 404)
  assert.equal(
    (await upload([point()], employeeToken, randomUUID())).status,
    403
  )
})
test("duplicate uploads acknowledge once; changed IDs conflict; late points cannot replace newest", async () => {
  const newest = point(),
    older = point(Date.parse(newest.recordedAt) - 1000)
  let response = await upload([newest])
  assert.equal(response.status, 200, await response.clone().text())
  assert.deepEqual((await response.json()).acceptedPointIds, [newest.pointId])
  response = await upload([newest])
  assert.deepEqual((await response.json()).duplicatePointIds, [newest.pointId])
  response = await upload([{ ...newest, longitude: 40 }])
  assert.equal((await response.json()).rejected[0].code, "POINT_ID_CONFLICT")
  response = await upload([older])
  assert.equal((await response.json()).acceptedPointIds.length, 1)
  const [latest] = await db
    .select()
    .from(employeeLocations)
    .where(eq(employeeLocations.employeeId, employeeId))
  assert.equal(latest!.pointId, newest.pointId)
  const live = await (
    await request(`/admin/locations/live?employeeId=${employeeId}`, adminToken)
  ).json()
  assert.deepEqual(live.features[0].geometry.coordinates, [39.2, -6.8])
  assert.equal(live.features[0].properties.status, "live")
  const first = await (
    await request(
      `/admin/locations/employees/${employeeId}/history?limit=1`,
      adminToken
    )
  ).json()
  assert.ok(first.pagination.nextCursor)
  const nextResponse = await request(
    `/admin/locations/employees/${employeeId}/history?limit=1&cursor=${first.pagination.nextCursor}`,
    adminToken
  )
  assert.equal(nextResponse.status, 200, await nextResponse.clone().text())
  const next = await nextResponse.json()
  assert.notEqual(first.features[0].id, next.features[0].id)
  assert.deepEqual(first.range, next.range)
})
test("daily point budgets count fresh IDs across sessions while duplicate retries remain free", async () => {
  const dayStart = new Date(
    new Date().toISOString().slice(0, 10) + "T00:00:00Z"
  )
  const [existing] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(locationPoints)
    .where(
      and(
        eq(locationPoints.employeeId, employeeId),
        gte(locationPoints.recordedAt, dayStart)
      )
    )
  const fill = env.LOCATION_MAX_POINTS_PER_DAY - Number(existing!.count) - 1
  const recordedAt = new Date(Date.now() - 100)
  if (fill > 0)
    await db.execute(
      sql`INSERT INTO location_points (session_id,point_id,employee_id,recorded_at,latitude,longitude,accuracy_meters,precision,payload_hash) SELECT ${sessionId},gen_random_uuid(),${employeeId},${recordedAt.toISOString()}::timestamptz,-6.8,39.2,8,'precise',repeat('0',64) FROM generate_series(1,${fill}::integer)`
    )
  const batch = [point(Date.now() - 10), point(Date.now() - 10)]
  const response = await upload(batch),
    body = await response.json()
  assert.equal(response.status, 200, JSON.stringify(body))
  assert.deepEqual(body.acceptedPointIds, [batch[0]!.pointId])
  assert.equal(body.rejected[0].code, "DAILY_POINT_LIMIT")
  const retried = await (await upload([batch[0]!])).json()
  assert.deepEqual(retried.duplicatePointIds, [batch[0]!.pointId])
})
test("invalid/future samples are rejected and checkout atomically closes sharing", async () => {
  const invalid = { ...point(), latitude: 91 }
  assert.equal((await upload([invalid])).status, 422)
  const future = await (await upload([point(Date.now() + 180000)])).json()
  assert.equal(future.rejected[0].code, "FUTURE_TIMESTAMP")
  const racedPoint = point(Date.now() + 30000)
  const [response, racedUpload] = await Promise.all([
    request("/attendance/check-out", employeeToken, {
      mode: "manual",
      manualLocation: "Location test",
    }),
    upload([racedPoint]),
  ])
  assert.equal(racedUpload.status, 200, await racedUpload.clone().text())
  assert.equal(response.status, 200, await response.clone().text())
  const [session] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, sessionId))
  assert.equal(session!.stopReason, "checkout")
  assert.ok(session!.stoppedAt)
  assert.equal(
    (
      await db
        .select()
        .from(locationPoints)
        .where(
          and(
            eq(locationPoints.sessionId, sessionId),
            eq(locationPoints.pointId, racedPoint.pointId)
          )
        )
    ).length,
    0
  )
  const late = point(session!.stoppedAt!.getTime() + 1)
  const result = await (await upload([late])).json()
  assert.equal(result.rejected[0].code, "OUTSIDE_SESSION")
  assert.equal(result.session.trackingAllowed, false)
  const rows = await db
    .select()
    .from(locationPoints)
    .where(
      and(
        eq(locationPoints.sessionId, sessionId),
        eq(locationPoints.pointId, late.pointId)
      )
    )
  assert.equal(rows.length, 0)
})
test("employee backdated stops preserve saved history and closed session boundaries", async () => {
  const [original] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, sessionId))
  const stoppedAt = new Date(original!.startedAt.getTime() + 1).toISOString()
  assert.equal(
    (
      await request(
        `/mobile/tracking/sessions/${sessionId}/stop`,
        employeeToken,
        { stoppedAt, reason: "employee_stop" }
      )
    ).status,
    200
  )
  const history = await (
    await request(
      `/admin/locations/employees/${employeeId}/history`,
      adminToken
    )
  ).json()
  assert.ok(history.features.length > 0)
  const [after] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, sessionId))
  assert.equal(
    after!.stoppedAt!.toISOString(),
    original!.stoppedAt!.toISOString()
  )
})
test("only administrators can apply an audited retrospective history correction", async () => {
  const [session] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, sessionId))
  const correction = {
    cutoffAt: session!.startedAt.toISOString(),
    reason: "Correcting an approved integration fixture",
  }
  const path = `/admin/locations/sessions/${sessionId}/corrections`
  assert.equal((await request(path, employeeToken, correction)).status, 403)
  const response = await request(path, adminToken, correction)
  assert.equal(response.status, 200, await response.clone().text())
  assert.ok((await response.json()).removedPoints > 0)
  const [audit] = await db
    .select()
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.entityId, sessionId),
        eq(auditLogs.action, "location.admin_correction")
      )
    )
  assert.equal(audit?.metadata?.reason, correction.reason)
})
test("bounded worker cleanup expires sessions and removes old retained data", async () => {
  const oldId = randomUUID(),
    oldPoint = point(Date.now() - 35 * 86400000),
    oldStart = new Date(Date.now() - 36 * 86400000),
    oldEnd = new Date(Date.now() - 34 * 86400000)
  await db.insert(locationSessions).values({
    id: oldId,
    employeeId,
    attendanceId,
    deviceId,
    appVersion: "test",
    consentVersion: "office-location-v1",
    startedAt: oldStart,
    expiresAt: oldEnd,
  })
  await db.insert(locationPoints).values({
    ...oldPoint,
    recordedAt: new Date(oldPoint.recordedAt),
    sessionId: oldId,
    employeeId,
    payloadHash: "0".repeat(64),
  })
  await maintainLocations()
  assert.equal(
    (
      await db
        .select()
        .from(locationSessions)
        .where(eq(locationSessions.id, oldId))
    ).length,
    0
  )
  assert.equal(
    (
      await db
        .select()
        .from(locationPoints)
        .where(eq(locationPoints.pointId, oldPoint.pointId))
    ).length,
    0
  )
})
test("role changes stop sharing and rotated bearer sessions revoke old credentials", async () => {
  await db
    .update(attendanceRecords)
    .set({ checkOutAt: null })
    .where(eq(attendanceRecords.id, attendanceId))
  const response = await request(
    "/mobile/tracking/sessions",
    employeeToken,
    start()
  )
  assert.equal(response.status, 201)
  const current = await response.json()
  const update = await request(
    `/employees/${employeeId}`,
    adminToken,
    {
      name: "Location fixture",
      role: "super_admin",
      departmentId,
      supervisorId: "",
      shiftId: "",
      jobTitle: "Location fixture",
      phone: "",
      hireDate: today,
    },
    "PATCH"
  )
  assert.equal(update.status, 200, await update.clone().text())
  const [session] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, current.session.id))
  assert.equal(session!.stopReason, "role_changed")
  await db
    .update(user)
    .set({
      role: "employee",
      mustChangePassword: true,
      activationExpiresAt: new Date(Date.now() + 86400000),
    })
    .where(eq(user.id, employeeId))
  assert.equal((await request("/mobile/bootstrap", employeeToken)).status, 401)
  employeeToken = (await login(`${employeeId}@example.test`)).signed
  const rotated = await request("/auth/change-password", employeeToken, {
    currentPassword: password,
    newPassword: "New-location-test-123!",
    confirmPassword: "New-location-test-123!",
  })
  assert.equal(rotated.status, 200, await rotated.clone().text())
  const newToken = rotated.headers.get("set-auth-token")
  assert.ok(newToken)
  assert.equal((await request("/mobile/bootstrap", employeeToken)).status, 401)
  employeeToken = newToken
  assert.equal((await request("/mobile/bootstrap")).status, 200)
  const started = await request(
    "/mobile/tracking/sessions",
    employeeToken,
    start()
  )
  assert.equal(started.status, 201)
  const startedId = (await started.json()).session.id
  const logout = await request("/mobile/logout", employeeToken, {})
  assert.equal(logout.status, 200, await logout.clone().text())
  assert.equal((await request("/mobile/bootstrap")).status, 401)
  const [stopped] = await db
    .select()
    .from(locationSessions)
    .where(eq(locationSessions.id, startedId))
  assert.equal(stopped!.stopReason, "logout")
})
after(async () => {
  await Promise.allSettled([pgClient.end({ timeout: 5 }), getRedis().quit()])
})
