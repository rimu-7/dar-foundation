# Backend security, correctness and query review

Review date: 6 December 2026, Asia/Dhaka. Scope: the current working tree, including the pending mobile/location implementation. This review leaves application code, dependencies and business data unchanged.

The backend has **19 actionable technical findings and one grading-policy concern** below. Priorities cover security, data correctness and scalability; a high-priority performance finding is not a security exploit.

Validation performed:

- Backend application/test TypeScript checks passed; all 42 existing unit tests passed.
- `pnpm --dir backend audit --prod --json` reported seven advisories: five high and two moderate according to the registry. Maintainer advisories change the interpretation of several results; see dependency triage below.
- Isolated in-memory probes confirmed bulk grading's query growth, swallowed Redis deletion errors, and duplicate cache-loader execution. These probes issued no SQL or Redis commands.
- A pure-function probe produced a 100/100 grade from repeated meaningless report text plus favorable attendance inputs.
- A read-only transaction inspected the local PostgreSQL foreign-key/index catalog.

This run did not perform live exploitation, destructive testing, production load testing, or rerun the Docker database integration suite. Existing tests passing does not cover the newly identified failure cases. Concurrency schedules described below are source-confirmed possibilities and still need deterministic regression tests.

## High-priority findings

### B01 — Shared temporary password allows account takeover before first use

**Security; confirmed source path.** [employee-email.ts:2](../backend/src/lib/employee-email.ts#L2), [employees.ts:568](../backend/src/routes/employees.ts#L568).

New employees receive the same known fallback password when an administrator omits a password. The mandatory password-change flag restricts business endpoints, but anyone who knows the employee's predictable corporate email and that fallback can sign in and change the password first. The flag does not establish the employee's identity.

**Change:** issue a random per-account temporary secret or a short-lived, single-use activation link through a trusted delivery channel. Expire unused credentials. Stop returning/replaying a universal credential. Review existing unused accounts created with the fallback. Do not rotate every employee's password indiscriminately.

### B02 — Staff-controlled image uploads reach vulnerable Sharp decoders

**Security; affected installed version and reachable decoder path confirmed.** [package.json:33](../backend/package.json#L33), [uploads.ts:88](../backend/src/routes/uploads.ts#L88), [uploadthing.ts:105](../backend/src/lib/uploadthing.ts#L105).

Backend Sharp resolves to 0.34.5. Three upstream advisories affect its decoder dependencies. Any active authenticated staff member can reach field-proof processing, and the MIME check accepts `image/*`. A compressed-byte limit does not sufficiently constrain decoded image size or processing concurrency. Exploitability depends on the format and runtime; the upstream RCE claims for some advisories specifically depend on glibc/build conditions. The supplied Alpine images do not establish that those RCE conditions are present.

**Change:** move to a compatible patched Sharp version covering all three advisories, at least 0.35.5 for the advisory set checked here, and rebuild the native image. Allow only necessary decoder formats; set an explicit decoded-pixel budget, processing concurrency and upload quota. Retest real upload formats and failure handling. See the dependency table for primary sources.

### B03 — Session revocation can report success after Redis deletion fails

**Security/reliability; error swallowing reproduced in isolation.** [redis.ts:108](../backend/src/lib/redis.ts#L108), [auth.ts:50](../backend/src/lib/auth.ts#L50).

The session store is Redis-only. Its `delete` catches a failed `DEL` and resolves normally; Better Auth awaits this adapter when revoking sessions. A transient deletion failure can therefore leave an old token usable after Redis recovers while logout or password rotation appeared successful. `set` also swallows failures, and rate-limit `increment` returns 1 on failure. General ingress checks reduce some outage cases but do not make failed revocation atomic or durable.

**Change:** propagate authentication-storage write/delete failures and return a retryable error. Add durable session revocation/versioning if revocation must survive cache outages or data loss. Test a failure between authentication and deletion, then replay the token after recovery. Keep business account deactivation checks in the database.

### B04 — Employees can erase saved location history by backdating Stop

**Security/data integrity; confirmed source path and existing test behavior.** [mobile.ts:238](../backend/src/routes/mobile.ts#L238), [locations.ts:134](../backend/src/lib/locations.ts#L134), [locations.test.ts:298](../backend/tests/integration/locations.test.ts#L298).

An employee-controlled stop timestamp may be moved back to the session's start. The service then physically deletes points after that boundary. A later request can shorten an already stopped session, including one closed by checkout or an administrator. The existing offline-stop test demonstrates that shortening can remove all historical points.

**Change:** distinguish the employee's claimed stop time from the authoritative server boundary. Bound and audit any allowed offline correction against server-confirmed activity; prevent employees from rewriting administrator/checkout-closed history. Define a privacy-preserving correction policy explicitly. Audit prior/new boundaries and correction authority; arbitrary retroactive deletion should not be a side effect of ordinary Stop. This needs a product-policy decision about offline reconciliation before changing deletion behavior.

### B05 — Monthly archives silently omit lower-ranked employees

**Data correctness; confirmed source path.** [ranking-archive-server.ts:263](../backend/src/lib/ranking-archive-server.ts#L263), [ranking-archive-server.ts:306](../backend/src/lib/ranking-archive-server.ts#L306), [ranking-archive-server.ts:372](../backend/src/lib/ranking-archive-server.ts#L372).

Archive generation reuses a display query limited to 100 performance rows and 100 attendance rows. Its merged snapshot contains at most 200 different employees, often only 100 when both result sets contain the same people. `totalRankedStaff` consequently describes that truncated union rather than the complete eligible population.

**Change:** separate the paginated/top-N display query from complete snapshot generation. Use set-based archive insertion or bounded keyset batches. Add an archive test with more than 200 eligible employees that checks every expected employee and the total. Simply removing limits from one giant multi-row insert can create a parameter/memory problem.

### B06 — Automatic grades can become stale, and failures have no durable retry

**Concurrency/reliability; confirmed transaction boundary, concurrent outcome inferred.** [auto-grading-server.ts:41](../backend/src/lib/auto-grading-server.ts#L41), [auto-grading-server.ts:157](../backend/src/lib/auto-grading-server.ts#L157), [reports.ts:591](../backend/src/routes/reports.ts#L591).

Attendance/report/shift inputs are read before the grading transaction. Two recalculations can read different source states and commit in reverse order, leaving the older calculation last. The conditional upsert correctly preserves manual grades, but does not version automatic calculations. Attendance/report handlers also catch grading errors and return success without recording a retry job; the scheduled automation handler runs archiving/nudges, not a guaranteed grade repair.

**Change:** serialize employee/date recalculation before reading inputs, or use source versions and conditional writes. Persist a coalesced recalculation event/job with the attendance/report transaction, and retry failures. Add a controlled interleaving test and a crash-after-business-commit test.

### B07 — Bulk grading contains a genuine N+1-class read pattern

**Scalability; confirmed source path and instrumented control flow.** [auto-grading-server.ts:250](../backend/src/lib/auto-grading-server.ts#L250), [auto-grading-server.ts:263](../backend/src/lib/auto-grading-server.ts#L263).

Each employee runs five independent reads in `syncAutoGradeForEmployeeDate`; employees without a supervisor may need another evaluator lookup, and applicable grades then have writes. Processing two employees concurrently limits pressure but leaves the query count proportional to employee count.

An in-memory DB stub following the actual code path, with staff having no attendance/report data, recorded:

| Employees | Read calls |
| --- | --- |
| 1 | 7 |
| 10 | 52 |
| 100 | 502 |

These are control-flow counts, not production timings. They include the employee-page reads and exclude connection/transaction protocol messages.

**Change:** fetch employees, attendance, reports, existing grades and leave in a fixed set of queries per 100–500-person page. Resolve the fallback evaluator once. Calculate with in-memory maps, then batch conditional upserts while preserving manual grades and source-version guarantees.

## Medium-priority findings

| ID | Finding and consequence | Evidence | Recommended change |
| --- | --- | --- | --- |
| B08 | Business account mutations exist through both Hono employee commands and public Better Auth handlers. Provider role/create/update operations bypass employee-profile validation, self-demotion safeguards, location lifecycle handling, cache invalidation and domain audit rules. The Hono employee PATCH also omits the active department/shift and supervisor-role validation used by creation. This is inconsistent administrator authority, not a demonstrated employee-to-admin escalation. | [app.ts:135](../backend/src/app.ts#L135), [app.ts:232](../backend/src/app.ts#L232), [employees.ts:730](../backend/src/routes/employees.ts#L730); installed Better Auth admin route implementation. | Expose an explicit necessary auth endpoint allowlist. Route account lifecycle commands through one domain service with shared validation, last-admin protection, audit and invalidation. Keep Better Auth as the authentication provider. |
| B09 | Photo cleanup trusts a URL-derived UploadThing key without ownership validation. Ordinary users can update their own `image` through the provider endpoint. Pointing it at another app-owned image can make a subsequent admin photo replacement delete that other image. This requires the later admin action; no real file was deleted during review. | [uploadthing.ts:124](../backend/src/lib/uploadthing.ts#L124), [employees.ts:820](../backend/src/routes/employees.ts#L820); installed Better Auth `/update-user` accepts own image changes. | Store upload keys with owner/purpose metadata. Delete only an asset associated with the edited profile. Validate permitted hosts, but treat ownership as the actual authorization check. |
| B10 | Several read paths avoid N+1 but still load too much. Dashboard/grading/report queries fetch organization-wide daily child rows before applying staff maps. Reports paginate with JavaScript `slice`; tasks and leave lists load accumulating history. Low query count does not bound memory, response size or work. | [dashboard.ts:105](../backend/src/routes/dashboard.ts#L105), [grading.ts:99](../backend/src/routes/grading.ts#L99), [reports.ts:160](../backend/src/routes/reports.ts#L160), [reports.ts:249](../backend/src/routes/reports.ts#L249), [tasks.ts:151](../backend/src/routes/tasks.ts#L151), [leave.ts:56](../backend/src/routes/leave.ts#L56). | Push authorization/date/status filters into SQL, aggregate summaries there, paginate staff/history in SQL, and load child records only for the selected page. |
| B11 | `employee_locations` has no index supporting its `(session_id, point_id)` foreign key. Deleting each expired point can repeatedly scan the latest-location table to enforce `ON DELETE CASCADE`. This affects the frequent retention path. | [schema.ts:727](../backend/src/db/schema.ts#L727), [location-maintenance.ts:95](../backend/src/lib/location-maintenance.ts#L95); local catalog inspection confirmed the missing exact prefix. | Add the supporting composite index through a migration after checking representative plans. The catalog scan flagged nine candidate FKs without exact prefix indexes, but some have useful alternate/prefix access paths; do not blindly add nine indexes. |
| B12 | Worker lease renewal failures are logged while execution continues. `finishJob` fences job completion, but it does not fence every grade/archive side effect. Long handlers also delay the same loop's cleanup and scheduled enqueueing. Export artifacts already use generation separation and should retain it. | [worker.ts:55](../backend/src/worker.ts#L55), [worker.ts:66](../backend/src/worker.ts#L66), [jobs.ts:40](../backend/src/lib/jobs.ts#L40). | Cancel work on confirmed lease loss, check ownership before side effects, and use idempotent/versioned writes. Schedule maintenance independently of a long-running handler. Test lease takeover while the old process remains alive. |
| B13 | Employee code allocation sorts the formatted code as text. Once `DCF-10000` exists, `DCF-9999` still sorts above it, so the next allocation can generate `DCF-10000` again. A lock prevents concurrent collisions but cannot fix lexical ordering. | [employees.ts:650](../backend/src/routes/employees.ts#L650). | Use a PostgreSQL sequence/identity number and format it for display. Avoid scanning/sorting existing codes to allocate an identifier. |
| B14 | Historical grades and rebuilt archives depend on current staffing configuration. Recalculation uses the employee's current shift; historical ranking queries exclude currently inactive/banned users and join current department/supervisor. Later administrative changes can rewrite the meaning or membership of past results. | [auto-grading-server.ts:43](../backend/src/lib/auto-grading-server.ts#L43), [ranking-archive-server.ts:246](../backend/src/lib/ranking-archive-server.ts#L246), [schema.ts:108](../backend/src/db/schema.ts#L108). | Define historical policy explicitly. Snapshot required minutes and relevant assignment facts when attendance is created; preserve finalized archive membership. Audit/version deliberate historical corrections. |
| B15 | Many audit writes and secondary effects occur outside the business transaction, often with `void`; the audit helper catches failures. An operation can succeed without its audit event, or an audit event can outlive a later rollback of an outer idempotency transaction. | [audit.ts:15](../backend/src/lib/audit.ts#L15), [idempotency.ts:118](../backend/src/middleware/idempotency.ts#L118), [employees.ts:699](../backend/src/routes/employees.ts#L699). | Write important audit/outbox rows in the same transaction. Deliver noncritical notifications/cache events after commit with durable retries. Avoid a separate standalone DB connection for transactional audit effects. |
| B16 | Automatic archiving writes the Redis “done” flag even when the snapshot returns `saved:false` because the period has no data. Data imported later can be skipped for 35 days. Redis lock, done flag, job dedupe and PostgreSQL archive lock duplicate responsibilities. | [automation-server.ts:103](../backend/src/lib/automation-server.ts#L103), [automation-server.ts:110](../backend/src/lib/automation-server.ts#L110), [ranking-archive-server.ts:448](../backend/src/lib/ranking-archive-server.ts#L448). | Treat empty/not-ready separately from completed. Use the persisted archive record and durable job result as authority; remove redundant Redis completion state where possible. |
| B17 | Location request limits allow 100 fresh point IDs × 12 requests/minute = 1,200 inserted points/minute per employee, versus the intended two sampled points/minute. Distinct IDs with identical timestamps/coordinates pass dedupe. Batches are bounded, but there is no employee/day point budget. | [location-policy.ts:6](../backend/src/lib/location-policy.ts#L6), [mobile.ts:179](../backend/src/routes/mobile.ts#L179), [locations.ts:381](../backend/src/lib/locations.ts#L381). | Add an atomic per-employee/session/day accepted-point budget that allows legitimate offline catch-up. Consider sample-density checks and storage quotas. Request rate limits alone do not bound data growth. |
| B18 | Dates are frequently regex-only strings, while page values can be fractional, infinite or extremely large. Inputs can normalize unexpectedly, create invalid SQL offsets or yield 500 responses instead of validation errors. | [reports.ts:74](../backend/src/routes/reports.ts#L74), [attendance.ts:68](../backend/src/routes/attendance.ts#L68), [grading.ts:35](../backend/src/routes/grading.ts#L35). | Use shared query schemas with real calendar validation, finite bounded integer pagination, bounded search and canonical cache keys. Add database constraints where appropriate for direct writes. |
| B19 | `cachedQuery` catches loader exceptions as though they were cache errors and invokes the loader a second time. A failing database query can therefore be repeated unnecessarily and amplify an outage. | [cache.ts:244](../backend/src/lib/cache.ts#L244), [cache.ts:258](../backend/src/lib/cache.ts#L258). | Isolate Redis read/parse/write failures from application-loader failures. Execute the loader once; let deliberate retry policy live in a separate, explicit layer. The injected failing-loader probe confirmed two invocations. |

## B20 — Grading policy needs confirmation before simplification

[auto-grading.ts:65](../backend/src/lib/auto-grading.ts#L65) awards completion and work-quality points from report presence and text length. “Timely reporting” checks whether submissions exist rather than measuring lateness. A pure-function probe using repeated `x` text, sufficient character counts and favorable attendance produced 100/100.

This is a policy/incentive concern rather than a conventional authorization vulnerability. Name this score as reporting compliance if that is its intended meaning. If it represents actual work quality, use reviewed task outcomes/evidence and reserve qualitative scoring for an evaluator. Keep the calculator pure and centralize policy constants; do not expand the character-count heuristics.

## Query-count assessment

For list endpoints, the target is a small fixed number of queries **per page**, with bounded rows. One complex join is not automatically better than several clear batched queries. N+1 concerns round trips that grow per employee/item; row processing will naturally grow with the number of rows.

| Path | Assessment |
| --- | --- |
| Bulk grade recalculation | N+1-class pattern confirmed: five reads per employee plus page/evaluator work and writes. |
| Employee directory | Fixed batched reads and joins; an out-of-range page may trigger an extra bounded query. No per-employee query loop found. |
| Grading page | Five batched business reads; excessive row scope/volume remains. |
| Dashboard | Fixed batch of up to eight business reads depending on role; several daily child reads are broader than necessary. |
| Daily reports | Batched reads followed by application-side filtering/paging; query count is bounded, data volume is not. |
| Rankings/books | Set-based period queries and two range reads for daily books; no query per book/day. Archive truncation and whole-range loading are separate problems. |
| Analytics | SQL summaries and paginated detail queries are already implemented. Improve plans/indexes from measurements rather than reverting to loading raw rows. |
| Location ingestion | Bulk insert and bulk duplicate lookup; loops process memory only. No query per point inside a batch. |
| Location maintenance | Per-session transactional work is deliberate for lifecycle correctness. The missing FK index creates additional repeated scans inside PostgreSQL. |
| Export generation/download | Keyset chunks/generation artifacts bound memory. Download currently queries each artifact part separately; fetching several parts per pull could reduce round trips. This is chunked streaming rather than an employee N+1 lookup. |

These are source/control-flow assessments. Production `pg_stat_statements`, representative `EXPLAIN (ANALYZE, BUFFERS)` and request-scoped query counts are still needed to establish latency, index benefit and capacity.

## Dependency scan triage

| Installed package | Registry finding | Interpretation/action |
| --- | --- | --- |
| `sharp@0.34.5` | Three high advisories affecting libvips, libheif and librsvg. | Reachable through untrusted image processing. Follow the patched-version and platform conditions in the [libvips advisory](https://github.com/lovell/sharp/security/advisories/GHSA-f88m-g3jw-g9cj), [libheif advisory](https://github.com/lovell/sharp/security/advisories/GHSA-rgj7-g3m4-5g8c), and [librsvg advisory](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w). |
| `effect@3.17.7`, through UploadThing | AsyncLocalStorage contamination and TemplateLiteral ReDoS; registry classifies both high. | Affected package versions are installed, but this app does not expose an Effect RPC server and exploit reachability through the SDK was not demonstrated. Maintainer rates the [TemplateLiteral issue moderate](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw); the [context issue](https://github.com/Effect-TS/effect/security/advisories/GHSA-38f7-945m-qr2g) has specific RPC/fiber conditions. Update through a compatible UploadThing/dependency release and test. |
| `@effect/platform@0.90.3`, through UploadThing | Cookie-attribute injection; registry says moderate. | The [maintainer advisory rates it low](https://github.com/Effect-TS/effect/security/advisories/GHSA-chp3-j5qr-2vfr). Application cookies are handled by Better Auth, not this helper; an exploitable app path was not demonstrated. Upgrade the transitive dependency compatibly. |
| `@hono/node-server@1.19.19` | Registry flags `serveStatic` double decoding. | The [maintainer lists 1.19.19 as patched in the 1.x branch](https://github.com/honojs/node-server/security/advisories/GHSA-rmxm-3fg6-px4f), and this backend does not use `serveStatic`. Treat this scan entry as an overbroad registry range for the installed release, not a confirmed bypass. A breaking 2.x upgrade is not established as necessary by this finding. |

The seven registry entries are not seven demonstrated exploitable application vulnerabilities. The scan covers the backend production package graph, not operating-system packages or the separate frontend graph.

## Existing protections to preserve

- Reviewed Drizzle/SQL statements parameterize user values; no SQL-injection path was identified in those statements.
- Active-account/password-change checks and role guards are centralized. Location reads require Super Admin; ordinary staff cannot select a different employee for uploads.
- Signed native bearer tokens, employee/session ownership constraints, checkout transaction locks, point payload hashes and latest-pointer ordering are implemented.
- Unique employee/date keys and conditional state updates protect several existing races and manual grades.
- Production disables local L1 data/session caches and checks Redis cache versions. The old production L1-staleness finding should not be repeated as an unfixed issue.
- Production configuration rejects placeholder auth secrets, wildcard CORS and non-HTTPS origins. Provided Caddy configurations strip untrusted CF/X-Real-IP headers; proxy-header spoofing was not established for that deployment.
- Production seeding is disabled; versioned migrations/bootstrap replaced unsafe startup schema updates and credential resets.
- Analytics SQL aggregation/paging, keyset export chunks, lease-token job completion and export generation isolation already exist.

## Suggested implementation order and simpler design

1. Address B01–B04 first: unique activation credentials, patched image decoding, honest/durable session revocation, and an agreed location correction policy.
2. Repair grade/archive correctness: B05/B06, plus historical policy B14. Keep read snapshots and committed outputs consistent.
3. Batch grade input reads, paginate remaining lists in SQL, and add the measured FK index. Preserve transaction locks and manual-grade protection while optimizing.
4. Consolidate employee account mutations behind one service; expose only needed provider HTTP endpoints. Store upload ownership as data.
5. Use one transaction-aware audit/outbox convention. Make recomputation retryable, and cancel/fence jobs on lease loss.
6. Replace text-code allocation with a sequence, consolidate input schemas, remove the cache loader's implicit retry, and simplify archive completion around PostgreSQL records/jobs.

Keep Hono as a modular backend. These changes fit the existing application, PostgreSQL and Redis; the findings do not establish a need to split the app into microservices or add more servers.
