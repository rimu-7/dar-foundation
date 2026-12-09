import assert from "node:assert/strict"
import { test } from "node:test"
import { randomUUID } from "node:crypto"
import {
  locationStartSchema,
  locationPointSchema,
  locationBatchSchema,
  pointPayloadHash,
  pointWindowError,
  sessionEnd,
  locationQuality,
} from "../src/lib/location-policy.js"

const point = () => ({
  pointId: randomUUID(),
  recordedAt: "2026-12-05T10:00:00Z",
  latitude: -6.8,
  longitude: 39.2,
  accuracyMeters: 12,
  precision: "precise" as const,
})
test("location validation requires explicit versioned consent and bounded coordinates", () => {
  assert.equal(
    locationStartSchema.safeParse({
      sessionId: randomUUID(),
      deviceId: randomUUID(),
      appVersion: "1",
      consentVersion: "office-location-v1",
      consentAccepted: false,
    }).success,
    false
  )
  for (const invalid of [
    { latitude: 91 },
    { longitude: -181 },
    { accuracyMeters: -1 },
    { batteryPercent: 101 },
    { speedMps: Infinity },
    { employeeId: randomUUID() },
  ])
    assert.equal(
      locationPointSchema.safeParse({ ...point(), ...invalid }).success,
      false
    )
  const entry = point()
  assert.equal(
    locationBatchSchema.safeParse({
      deviceId: randomUUID(),
      points: [entry, entry],
    }).success,
    false
  )
  assert.equal(
    locationBatchSchema.safeParse({
      deviceId: randomUUID(),
      points: Array.from({ length: 101 }, point),
    }).success,
    false
  )
})
test("equivalent payloads hash identically after normalization; changes do not", () => {
  const entry = point(),
    normalized = locationPointSchema.parse(entry)
  assert.equal(
    pointPayloadHash(normalized),
    pointPayloadHash(
      locationPointSchema.parse({
        ...entry,
        recordedAt: "2026-12-05T13:00:00+03:00",
        speedMps: null,
      })
    )
  )
  assert.notEqual(
    pointPayloadHash(normalized),
    pointPayloadHash({ ...normalized, longitude: 40 })
  )
})
test("office-time boundaries reject future, old and post-stop samples", () => {
  const now = new Date("2026-12-05T12:00:00Z"),
    start = new Date(now.getTime() - 3600000),
    end = new Date(now.getTime() - 1000)
  assert.equal(
    pointWindowError(new Date(now.getTime() + 121000), now, start, end),
    "FUTURE_TIMESTAMP"
  )
  assert.equal(
    pointWindowError(new Date(now.getTime() - 86400001), now, start, end),
    "POINT_TOO_OLD"
  )
  assert.equal(pointWindowError(now, now, start, end), "OUTSIDE_SESSION")
  assert.equal(pointWindowError(start, now, start, end), null)
  assert.equal(
    sessionEnd({ expiresAt: now, stoppedAt: end }, start).getTime(),
    start.getTime()
  )
  assert.equal(
    locationQuality({
      accuracyMeters: 120,
      precision: "approximate",
      isMock: true,
    }).lowAccuracy,
    true
  )
})
