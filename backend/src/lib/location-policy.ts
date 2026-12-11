import { createHash } from "node:crypto"
import { z } from "zod"
import { env } from "./env.js"

export const LOCATION_CONSENT_VERSION = "office-location-v1"
export const LOCATION_BATCH_LIMIT = 100
export const LOCATION_UPLOAD_MAX_AGE_MS = 24 * 60 * 60 * 1000
export const LOCATION_STALE_AFTER_MS = 3 * 60 * 1000
export const locationUuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase())
export const locationStartSchema = z.strictObject({
  sessionId: locationUuid,
  deviceId: locationUuid,
  appVersion: z.string().trim().min(1).max(40),
  consentVersion: z.literal(LOCATION_CONSENT_VERSION),
  consentAccepted: z.literal(true),
})
export const locationPointSchema = z.strictObject({
  pointId: locationUuid,
  recordedAt: z
    .string()
    .datetime({ offset: true })
    .transform((value) => new Date(value).toISOString()),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(10000),
  altitudeMeters: z
    .number()
    .finite()
    .min(-100000)
    .max(100000)
    .nullable()
    .optional()
    .default(null),
  speedMps: z
    .number()
    .finite()
    .min(0)
    .max(400)
    .nullable()
    .optional()
    .default(null),
  bearingDegrees: z
    .number()
    .finite()
    .min(0)
    .lt(360)
    .nullable()
    .optional()
    .default(null),
  batteryPercent: z
    .number()
    .int()
    .min(0)
    .max(100)
    .nullable()
    .optional()
    .default(null),
  isMock: z.boolean().default(false),
  precision: z.enum(["precise", "approximate", "unknown"]),
})
export const locationBatchSchema = z
  .strictObject({
    deviceId: locationUuid,
    points: z.array(locationPointSchema).min(1).max(LOCATION_BATCH_LIMIT),
  })
  .refine(
    (body) =>
      new Set(body.points.map((point) => point.pointId)).size ===
      body.points.length,
    "Point IDs must be unique within a batch"
  )
export const locationStopSchema = z.strictObject({
  stoppedAt: z.string().datetime({ offset: true }).optional(),
  reason: z
    .enum([
      "employee_stop",
      "permission_revoked",
      "logout",
      "device_shutdown",
      "service_stopped",
    ])
    .default("employee_stop"),
})
export type LocationPointInput = z.infer<typeof locationPointSchema>
export const locationPolicy = () => ({
  consentVersion: LOCATION_CONSENT_VERSION,
  disclosure:
    "While you are checked in and sharing is on, this app collects your device location even when minimized. Super Admin and Supervisors can view saved positions. You can stop sharing at any time. Sharing ends at checkout or the displayed session expiry.",
  requiresOpenAttendance: true,
  savedHistoryImmutableForEmployees: true,
  stopTimestampAuthority: "server",
  sampleIntervalSeconds: 30,
  uploadIntervalSeconds: 60,
  maxOfflineTrackingSeconds: 180,
  maxBatchPoints: LOCATION_BATCH_LIMIT,
  maxPointsPerDay: env.LOCATION_MAX_POINTS_PER_DAY,
  maxUploadAgeHours: 24,
  staleAfterSeconds: LOCATION_STALE_AFTER_MS / 1000,
  maxSessionHours: env.LOCATION_MAX_SESSION_HOURS,
  retentionDays: env.LOCATION_RETENTION_DAYS,
  sessionEndsAtAttendanceDayBoundary: true,
  stopAfterSessionExpiry: true,
})
export function pointPayloadHash(point: LocationPointInput) {
  return createHash("sha256").update(JSON.stringify(point)).digest("hex")
}
export function pointWindowError(
  recordedAt: Date,
  now: Date,
  start: Date,
  end: Date
) {
  if (recordedAt.getTime() > now.getTime()) return "FUTURE_TIMESTAMP"
  if (
    now.getTime() - recordedAt.getTime() > LOCATION_UPLOAD_MAX_AGE_MS ||
    recordedAt.getTime() <
      now.getTime() - env.LOCATION_RETENTION_DAYS * 86400000
  )
    return "POINT_TOO_OLD"
  if (recordedAt < start || recordedAt > end) return "OUTSIDE_SESSION"
  return null
}
export function sessionEnd(
  session: { expiresAt: Date; stoppedAt: Date | null },
  checkout: Date | null
) {
  return new Date(
    Math.min(
      session.expiresAt.getTime(),
      session.stoppedAt?.getTime() ?? Infinity,
      checkout?.getTime() ?? Infinity
    )
  )
}
export function locationQuality(point: {
  accuracyMeters: number
  precision: string
  isMock: boolean
}) {
  return {
    accuracyMeters: point.accuracyMeters,
    precision: point.precision,
    lowAccuracy: point.accuracyMeters > 100 || point.precision !== "precise",
    mockReported: point.isMock,
    integrity: "unverified_device_report" as const,
  }
}
