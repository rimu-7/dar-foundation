# Native mobile location API

Hono owns authentication, attendance checks, storage and authorization. Production base URL: `https://backend.darfoundation.online`. Local API: `http://localhost:4000`; Android emulator reaches the host using `http://10.0.2.2:4000`. A physical phone needs a reachable development host, rather than its own localhost. Restrict cleartext networking to the debug build. No Next.js API routes are involved.

## Authentication

`POST /api/auth/sign-in/email`, JSON `{ "email": "employee@example.com", "password": "..." }`.

On 200, store the **`set-auth-token` response header verbatim** in Android Keystore protected storage. Send `Authorization: Bearer <stored-header-value>` for subsequent calls. This is a signed opaque Better Auth session, not a JWT. The JSON body's raw `token` is intentionally insufficient: this backend enables `requireSignature: true`. Do not URL-decode or otherwise reconstruct the header. Native HTTP requests can omit Origin; browser requests must use the configured trusted frontend. Never store passwords. [Better Auth bearer reference](https://better-auth.com/docs/plugins/bearer).

`POST /api/v1/auth/change-password`, authenticated JSON `{ "currentPassword": "...", "newPassword": "...", "confirmPassword": "..." }`. Replace the stored signed token with the response's `set-auth-token` header. Other sessions are revoked. Bootstrap remains accessible when `mustChangePassword` is true; location start/upload are blocked until the change succeeds.

`POST /api/v1/mobile/logout`, authenticated `{}`: closes sharing for the employee and revokes the current auth session. Stop local sensors first. If offline, stop locally immediately; keep only the encrypted pending stop/logout operation until reconnection, block uploads and further use, then clear credentials after revocation succeeds. Credentials retained for that pending operation must not be available to the UI or another user. If local storage is erased before reconnection, server revocation cannot be guaranteed; account administrators can revoke sessions, and the tracking session still expires automatically.

401 means the session is invalid: stop collection and require sign-in. 403 means the account/role/password policy forbids this operation: stop collection and display the returned error/code. No public employee signup is available.

## Bootstrap and status

`GET /api/v1/mobile/bootstrap` returns:

- `serverTime`, `timezone: "Africa/Dar_es_Salaam"`, `today`.
- Own `user` (id, name, email, role, image, banned, mustChangePassword), own `profile` (employeeCode, departmentId/name, jobTitle, phone, shiftId/name, shift schedule and active flag).
- Own `attendance` or null: `{ id, date, status, checkInAt, checkOutAt, workedMinutes, officeTimeActive }`.
- `permissions: { canShareLocation, canViewEmployeeLocations }`. Supervisors can share their own location; only `super_admin` has location oversight. Super Admin never checks in or shares location.
- Own `trackingSession` or null, and `locationPolicy`.

`GET /api/v1/mobile/tracking` returns `{ serverTime, session, locationPolicy }` for the latest own tracking session. These endpoints return no other employee's positions.

Session shape: `{ id, deviceId, attendanceId, startedAt, expiresAt, stoppedAt, endedAt, stopReason, lastReceivedAt, status: "active"|"stopped", trackingAllowed }`; timestamps are ISO UTC or null. `endedAt` accounts for checkout/expiry even before worker maintenance. `locationPolicy` carries disclosure text, consentVersion, sampling/upload guidance (30/60 seconds), maxBatchPoints (100), maxPointsPerDay (default 6000 per employee across sessions, measured in UTC), maxUploadAgeHours (24), staleAfterSeconds (180), maxSessionHours (default 12), retentionDays (default 30), and attendance/day-boundary requirements. Refresh bootstrap every minute while sharing. Stop collecting if attendance closes, session/device changes, permissions change, expiry arrives, or office time cannot be confirmed for 180 seconds. Server checks remain authoritative for persisted data even when a phone is offline.

## Start, upload, stop

`POST /api/v1/mobile/tracking/sessions`:

```json
{
  "sessionId": "f12bac75-e58d-42eb-a312-9d976de14101",
  "deviceId": "b39aa58e-4ffa-49fc-bc22-3c3b78514102",
  "appVersion": "1.0.0",
  "consentVersion": "office-location-v1",
  "consentAccepted": true
}
```

Generate sessionId once per intentional Start operation; retry using the same ID. A deviceId is a random installation UUID, not a hardware identifier. An open attendance record for today is required. 201 creates the session; 200 replays its existing state. 409 means no open attendance, an already active session, or a reused identifier. Only one unstopped session per employee can exist across devices. Do not automatically replace another device's session. A session ends at checkout, manual stop, account restriction, promotion to Super Admin, configured duration, or the attendance day's midnight, whichever comes first. Start/upload recheck account state within the same employee transaction lock used by checkout and account changes.

Start response: `{ session, serverTime, locationPolicy }`. Do not begin collecting until an active response is received. Consent version changes require renewed disclosure and consent.

`POST /api/v1/mobile/tracking/sessions/:id/points`, max 128 KiB JSON:

```json
{
  "deviceId": "b39aa58e-4ffa-49fc-bc22-3c3b78514102",
  "points": [{
    "pointId": "f14884b2-0402-4fe1-b688-c49ce3154103",
    "recordedAt": "2026-12-05T10:30:00.000Z",
    "latitude": -6.7924,
    "longitude": 39.2083,
    "accuracyMeters": 14.5,
    "altitudeMeters": null,
    "speedMps": null,
    "bearingDegrees": null,
    "batteryPercent": 76,
    "isMock": false,
    "precision": "precise"
  }]
}
```

1–100 distinct UUID points. Lat/lon are WGS84 degrees, accuracy 0–10000 meters, optional speed 0–400 m/s, bearing [0,360), battery integer 0–100; precision is `precise`, `approximate` or `unknown`. Optional metadata can be null; `isMock` defaults false. No employee ID is accepted: ownership comes from the authenticated session. Coordinates are device reports, never a guarantee of accuracy or proof of presence. Mock flags are not tamper proof. Treat approximate/over-100-meter positions as low accuracy.

200 acknowledgement: `{ acceptedPointIds: [], duplicatePointIds: [], rejected: [{ pointId, code }], session, serverTime }`. Remove only acknowledged points from the local queue; handle each rejected ID explicitly. Same ID/same normalized payload is acknowledged as a duplicate; changed payload is rejected as `POINT_ID_CONFLICT`. Other rejection codes: `OUTSIDE_SESSION`, `POINT_TOO_OLD`, `FUTURE_TIMESTAMP`. Capture times must be within the session window and the previous 24 hours, with at most two minutes of future clock skew. Late delivery of pre-stop samples is allowed; capture after checkout/stop/expiry is rejected. Source timestamps determine newest positions, so offline uploads never rewind the live map. Strict invalid JSON/coordinates/batches return 422 for the whole batch. Other device 403, other employee's session 404. Uploads are limited to 12 requests/minute per employee, in addition to global API limits; respect 429/503 Retry-After and exponential backoff with jitter.

`POST /api/v1/mobile/tracking/sessions/:id/stop`: `{ "stoppedAt": "2026-12-05T11:00:00.000Z", "reason": "employee_stop" }`. stoppedAt is optional; reasons: `employee_stop`, `permission_revoked`, `logout`, `device_shutdown`, `service_stopped`. Capture a local stop timestamp immediately and persist the stop operation before networking. Stop is idempotent. Saved points are immutable through employee endpoints. The server uses its receipt time for Stop; the optional device timestamp is informational. Repeating Stop cannot move an already closed session boundary or delete history. Backdated corrections require an administrator with an audit reason. Response: `{ session, serverTime }`. Queue this stop before remaining pre-stop uploads when reconnecting.

## Super Admin map contract

All these endpoints require active `super_admin` and completed password change. Employees and supervisors get 403. Responses have `Cache-Control: private, no-store`; never put them in public caches, analytics or logs.

- `GET /api/v1/admin/locations/live?limit=100&cursor=...&employeeId=...&departmentId=...&search=...&bbox=west,south,east,north` returns a GeoJSON FeatureCollection. Maximum page 200. Each feature represents an active, unbanned staff profile. Geometry is `Point [longitude,latitude]`, or null when no retained position exists. Properties: employee `{ id, employeeCode, name, image, role, jobTitle, departmentId, departmentName }`, status (`off`, `waiting_for_location`, `live`, `stale`), sessionId, pointSessionId, sharingExpiresAt, recordedAt, receivedAt, sourceAgeSeconds, quality, batteryPercent and profilePath. `live` requires an active session and both capture/receipt within three minutes. `off`/`stale` coordinates are explicitly last known. `serverTime`, `staleAfterSeconds`, and `pagination: {limit,hasMore,nextCursor}` accompany features. Request all pages; reset pagination when filters change. Poll about every 15–30 seconds while the map is visible and pause in hidden tabs. Skip null geometries, show employee identity/avatar, accuracy circle, age and status, and link profilePath. Never draw stale points as live.
- `GET /api/v1/admin/locations/employees/:id/history?from=<ISO>&to=<ISO>&limit=200&sessionId=<UUID>&cursor=...`: ascending GeoJSON points, employee metadata and fixed `range`. Maximum page 500, maximum range 24 hours; default today through request time. Follow nextCursor without changing filters; the cursor preserves original default bounds. History outside retention returns 410. Points carry source/receipt timestamps, sessionId, quality, altitude, speed, bearing and battery. Distinguish gaps and sessions rather than drawing an unbroken route through them.
- `POST /api/v1/admin/locations/sessions/:id/stop`, `{}`: stop the selected sharing session, with an audit entry. This does not revoke the employee's ability to start a later session during office time.

Map reads and session lifecycle changes are audited without coordinates in audit metadata. There is no admin map screen in the Android employee v1 scope; these APIs are ready for the web admin map.

## Deployment and capacity

Apply the additive `0002` versioned migration before starting the updated API and worker. No seeding or schema push. Run the worker: it closes expired/restricted sessions and purges old points in bounded batches every five minutes. Read APIs filter retention immediately; physical deletion can lag behind the cutoff/sweep during outages or a backlog. Monitor purge throughput, table/index size, request failures, DB pool usage, queue age and worker health. Default capture every 30 seconds for an eight-hour day produces about 960 points/employee/day; 1,000 staff produces about 960,000 rows/day. Benchmark with representative load before setting a production capacity claim; consider time partitioning, dedicated ingestion workers and measured indexes as volume grows. Keep PostgreSQL backups encrypted and apply a backup expiry policy consistent with location retention. TLS, least privilege DB access and encrypted infrastructure storage remain deployment responsibilities.

Local: `pnpm api:migrate`, then rebuild/start API and worker. Production: the Compose migration service runs before API/worker startup. Configure `LOCATION_RETENTION_DAYS=30` and `LOCATION_MAX_SESSION_HOURS=12` consistently for every API/worker replica. Test with `pnpm --dir backend test` and the isolated `pnpm docker:test` suite; integration tests refuse non-test databases.

## Backend hardening contract

New employee accounts receive a random temporary activation credential valid for 24 hours. `mustChangePassword` requires the existing password-change flow. An expired activation returns 403 on login; an administrator can issue a fresh credential using `POST /api/v1/employees/:id/activation`. Role changes and account activation resets revoke existing database sessions immediately, including cached bearer sessions. The provider's public account mutation endpoints are unavailable; use the documented Hono commands.

A batch can include points from multiple capture dates. Each new point consumes the employee's UTC capture-day allowance across all sessions. Retries with identical point IDs/payloads are acknowledged without consuming more allowance. `DAILY_POINT_LIMIT` is a terminal per-point rejection for that capture day. Never generate replacement IDs to bypass a rejection. Future capture timestamps are rejected; use server time to detect a device clock problem, without rewriting stored samples.

`POST /api/v1/admin/locations/sessions/:id/corrections`, Super Admin only: `{ "cutoffAt": "ISO UTC timestamp", "reason": "10–500 characters" }`. It closes or shortens the session, deletes points after the corrected cutoff, refreshes the latest position, and saves an audit record containing the reason and removed count in the same transaction. Ordinary Stop never deletes saved history. Retention cleanup still applies.
