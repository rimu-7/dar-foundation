# Backend hardening — 6 December 2026

This implements the remediation work identified in [the backend audit](BACKEND_AUDIT_2026-12-06.md). Hono remains the only business API and database owner. No frontend implementation was changed in this hardening pass.

## Changes mapped to the audit

| Audit | Implemented change |
| --- | --- |
| B01 | New accounts receive independent cryptographically random activation credentials with a 24-hour expiry. Supplied legacy password fields cannot select a shared password. Expired activation is rejected, and administrators can reissue activation through one audited command. |
| B02 | Sharp, the Node HTTP adapter, and the Effect dependencies used by UploadThing are patched. Images must have JPEG/PNG/WebP signatures, remain within 16 million pixels, and contain one frame. Two concurrent image operations per API instance, a 12 MiB file limit, and an atomic 64 MiB/40-attempt daily upload budget bound processing and storage abuse. |
| B03 | Sessions are persisted in PostgreSQL, and application authentication verifies the live database session. Redis errors propagate from the authentication storage adapter. Revocation, role changes, and activation reset cannot leave a cached token authorized against the API. |
| B04 | Employee Stop uses server time, preserves saved points, and leaves a closed boundary unchanged on retries. Super Admin has a separate audited retrospective correction endpoint. This follows the approved policy. |
| B05 | Archive generation pages through every employee with period data rather than reusing display leaderboards. It writes entries and totals atomically and assigns deterministic positions in SQL. |
| B06 | Attendance/report mutations and grading take the same employee/date advisory locks. Each source mutation commits a durable recalculation event. An immediate calculation failure leaves retryable work rather than losing the update. Manual reviews remain protected. |
| B07 | Grading reads employees, attendance, reports, previous grades, leave and evaluator context in fixed batches of 100. It bulk-upserts results and avoids per-employee database calls. |
| B08 | Only sign-in, sign-out and session discovery remain exposed under Better Auth's public routes. Employee changes validate active departments/shifts, supervisor roles and reporting cycles. Management commands serialize and recheck the administrator inside their transaction. |
| B09 | Upload keys, ownership, purpose and profile association are persisted. A photo can be claimed only by its authorized uploader for its intended profile. Cleanup uses registered detached keys and retryable jobs; arbitrary URLs never authorize provider deletion. Abandoned avatar uploads are cleaned up. |
| B10 | Dashboard, report and grading summaries execute in SQL; detail queries use authorized page IDs. Tasks and leave use database pagination and full-scope SQL counts. Recipient directories are bounded, task children use bounded three-item previews in a bulk query, and large delegations have a separate paginated endpoint. Daily winner books return one winner and aggregate counts per date. Export downloads fetch several artifact parts per database call. |
| B11 | The latest-location foreign key now has a matching `(session_id, point_id)` index. Asset owner, profile and cleanup paths also have supporting indexes. |
| B12 | Worker lease renewal failure aborts the handler. Database side effects verify the current token and use an advisory fence respected by claims. Requesting-account authority is checked during long work. Maintenance and outbox delivery run independently of job duration. The response cache namespace is advanced for the new contracts. Process-local data and authentication caches are removed, so local API/worker processes also observe shared invalidation. |
| B13 | Employee numbers come from a database sequence initialized above the greatest numeric existing code. Allocation crosses `DCF-9999` safely. |
| B14 | Attendance and grade snapshots preserve identity, reporting context and required shift minutes. Historical archives use those snapshots and include past staff who are now inactive or banned. |
| B15 | Important employee, attendance, report, grade, department, shift, leave, task and publication mutations write their audit event in the same transaction. Transactional outbox records allow cache invalidations to retry after Redis failure. Notification read changes also emit an outbox event. |
| B16 | A persisted PostgreSQL archive is the completion authority. Empty periods remain retryable. Redundant Redis archive locks and long-lived completion flags are removed; report nudges also use database deduplication. |
| B17 | Fresh location IDs consume an atomic employee/day budget across sessions. Defaults allow legitimate offline catch-up, while identical retries are free. The API exposes the allowance and returns per-point `DAILY_POINT_LIMIT` rejections. |
| B18 | Shared validation rejects impossible calendar dates, non-finite/fractional/negative pages, oversized pages and long search inputs. Database constraints protect calendar/date-range writes. General JSON bodies are bounded separately from image uploads. |
| B19 | Cache infrastructure errors bypass caching; an application loader failure propagates after one invocation. |
| B20 | Report length earns no quality points or completion bonuses. Automatic results explicitly require supervisor review, remain editable, and do not select finalized ranking winners. Supervisor review records quality and locks the report; reset returns it to provisional status. This follows the approved policy. |

## Operational and API changes

- Keep the API, worker, PostgreSQL and Redis as separate processes. Both the combined and separate Docker profiles support the backend changes. Replicas share database locks, leases, quotas and the outbox.
- Existing Redis-only login sessions require a fresh sign-in after deployment. Existing accounts still using the legacy mandatory-change credential expire during migration; an administrator must reissue activation. Active personal passwords and ban flags are preserved.
- `POST /api/v1/employees/:id/activation` returns a new `temporaryPassword` and `activationExpiresAt`. Deliver the credential privately; it is not stored in audit metadata or logs. The employee must complete `/api/v1/auth/change-password` before accessing normal work endpoints.
- Dashboard and grading accept `page` and `pageSize` (default 50, maximum 100). Reports keep their existing pagination fields, with filtering/pagination performed in PostgreSQL. Summaries cover the complete authorized scope.
- Tasks and leave return `pagination` alongside their existing data fields. Tasks expose a 100-item recipient page through `recipientPage`; Task entries include `delegatedChildCount` and up to three preview children; `GET /api/v1/tasks/:id/children` supplies paginated delegation details. Client pagination controls belong to the next frontend pass.
- `isAutoCalculated: true` denotes a provisional grade; quality remains zero until review. Automatic previews include `provisional` and `requiresSupervisorReview`. Reporting-completion points are signals, not verified output quality or proof that a deadline was met. Final rankings require reviewed evaluations.
- Mobile Stop, quota and correction contracts are documented in [MOBILE_LOCATION_API.md](MOBILE_LOCATION_API.md), and reflected in [the native Android prompt](../ANDROID_APP_PROMPT.md).

## Deployment procedure

1. Back up PostgreSQL and verify that the dump is readable before applying changes. Keep backups outside Git and protect their permissions.
2. Build the API, worker and tooling images from the same revision. Stop the old API/worker while applying the session/schema transition; never start an old worker against a partially upgraded application.
3. Apply reviewed migrations `0003` and `0004` through the existing migration tooling. Do not run schema push or demo seeding in production.
4. Run `node dist/db/validate-constraints.js` in the tooling image. New checks use `NOT VALID` during migration to avoid scanning legacy tables while holding the migration lock. Validation is a separate deployment operation that permits normal writes. If legacy dates are invalid, investigate and correct the records before considering validation complete.
5. Start the new API and worker, verify `/health`, sign in again, and check queue/outbox progress. Confirm the frontend and native clients use the updated pagination and provisional-grade contracts during their integration passes.

Local tooling equivalents are `pnpm api:migrate` followed by `docker compose --env-file .env.docker --profile tools run --rm dbtools node dist/db/validate-constraints.js`. Production uses the `migrate` service with the corresponding production environment file and Compose file.

## Evidence and limits

The test suite covers query-count budgets, archives above the former 200-person ceiling, concurrent mutations, manual grade protection, full report review/reset, durable events, audit rollback, outbox recovery, activation expiry/reissue, stale-session denial, image limits and provider SDK compatibility, location quotas, and administrator corrections. Docker verification also checks TLS routing, process recovery and multiple API/worker replicas. Executed verification: **46 unit tests, 48 PostgreSQL/Redis integration tests, TypeScript application/test checks, and three Docker browser checks** (combined routing, process recovery, and separate services with two API/two worker replicas). The 501-person archive case verifies multiple source pages. Local migrations and all six existing-data constraint validations passed, and the API on port 4000 and worker are healthy.

The production dependency audit reports no known advisories in the installed production graph. UploadThing's Effect overrides are explicit and covered by SDK compatibility tests; review/remove them when upstream ships compatible patched dependencies.

Legacy snapshots are marked `legacy_backfill`: overwritten historical names or shift definitions cannot be reconstructed exactly from current rows. Existing finalized archives are preserved; regenerate any archive known to have been truncated after reviewing its source data. Capacity still requires a representative load test on deployment hardware, with pool sizes budgeted across all API and worker replicas. Provider network behavior, Android device behavior and an independent penetration test are outside these automated checks. GPS remains an unverified device report.
