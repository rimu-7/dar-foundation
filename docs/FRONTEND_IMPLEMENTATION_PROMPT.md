# Frontend implementation prompt

**Status:** this implementation has been completed. Keep this prompt as the original scope; consult [implementation and verification](FRONTEND_HARDENING_2026-12-06.md) before starting further work so completed migrations are not repeated.

Copy the request below into a new coding session opened at the repository root. It is self-contained; the companion FRONTEND_AUDIT_2026-12-06.md provides additional evidence. Paths below are relative to /Users/walter/git-6/habib-management.

---

Implement the frontend hardening and Server Component migration described here. Complete the authorized code changes and verification, rather than stopping at an analysis or plan. Preserve existing uncommitted work. Do not deploy to public production or change real secrets as part of this request.

## Objective and constraints

Use Next.js primarily for server-rendered frontend presentation. Hono remains the only backend and owns authentication, authorization, business policies, database access, jobs, uploads, and mutations. The local Hono API runs on port 4000.

Move initial authenticated reads, headings, summaries, read-only tables, profile details, and read-only document presentation into Server Components. Retain small Client Components for forms, dialogs, maps, browser geolocation, notifications, charts requiring browser APIs, offline drafts, editors, and the existing interactive bookshelves.

Do not introduce Next.js API route handlers, server actions for business mutations, a Next-owned auth server, direct SQL/Drizzle/Redis access from Next, or database/auth-signing secrets in the Next process or client bundle. A server-only HTTP GET transport to Hono is allowed and required. Do not use static export for authenticated pages.

Before editing, inspect git status and read applicable AGENTS.md files. Read the installed Next.js docs under frontend/node_modules/next/dist/docs/ for Server Components, fetching, cookies, page props, navigation, and error handling. The audited version is Next.js 16.4.6; follow the installed version rather than remembered older APIs. Read applicable auth/security/database skills before changing their implementations.

Preserve these approved policies:

- Super Admin supervises employees and does not have personal attendance, daily-report, leave, or employee task-completion obligations.
- Automatic grades are provisional. Supervisors review work quality; text length is not evidence of quality.
- Saved mobile location history remains immutable to employees. Tracking is opt-in and valid only during an open attendance record. This task does not add a new live-location feature.
- Preserve the recent rankings/bookshelf flicker, stable-selection, reduced-motion, and color improvements. Preserve the employee profile SMS links and existing local edits.
- Preserve safe Markdown rendering and backend authorization. Frontend guards and role visibility supplement Hono enforcement.

All 15 existing page entry points currently use "use client". The root layout is already server-side. A client provider around server-rendered children is valid and does not automatically turn those children into Client Components.

## 1. Make production session transport work before moving authenticated reads

Current production domains are darfoundation.online for Next and backend.darfoundation.online for Hono. Current Hono session cookies are host-only for the backend domain. They therefore never arrive with a document request to the frontend domain. Localhost ports hide this issue.

Prefer a same-origin web API path: Caddy must forward the frontend host's /api/* requests directly to Hono before forwarding other frontend requests to Next. Include Better Auth's /api/auth/* and the business /api/v1/* routes. Preserve the entire request path; do not accidentally strip /api. Keep the backend hostname operational for native Android/API clients. Do not implement this proxy with Next.js route handlers.

Inspect and update:

- deploy/Caddyfile.combined
- deploy/Caddyfile.separate
- deploy/combined/start-frontend.py
- compose.production.yml
- docker-compose.yml
- Dockerfile
- frontend/Dockerfile
- frontend/.env.example
- .env.production.example
- frontend/lib/api/client.ts
- frontend/lib/auth-client.ts
- backend/src/lib/auth.ts only as required to configure verified base URLs/trusted origins
- deploy/smoke-test.mjs
- frontend/tests/docker/deployment.spec.ts
- README.md

For production web builds, use the frontend origin for browser API/auth calls so login establishes the frontend host's own HttpOnly, Secure session cookie. Validate Better Auth's canonical base URL and trusted origins for the proxy rather than assuming a base URL change is sufficient. Preserve SameSite protections and the existing forwarded-IP/rate-limit trust boundary. Keep request-size limits on the proxied upload path. Do not broaden cookies to every subdomain as a shortcut.

Introduce a nonpublic HONO_INTERNAL_URL used only by Next's server GET transport: http://127.0.0.1:4000 in the combined process deployment, http://api:4000 in a separate-container deployment, and http://localhost:4000 for local development. Validate allowed configured origins and construct paths from application-owned route definitions; user query values must not become arbitrary upstream URLs.

Allow this nonsecret variable through deploy/combined/start-frontend.py while continuing to strip database, Redis, signing, upload-provider, and other backend secrets. Do not prefix the internal variable with NEXT_PUBLIC_. Match runtime/build-time environment behavior to the standalone Docker output.

Verify login, SSR reads, sign-out, session revocation, required password changes, and native backend access using distinct HTTPS test hostnames. A test with two localhost ports is insufficient.

## 2. Separate transport contracts, server reads, and browser mutations

Create these files:

- frontend/lib/api/contracts.ts — pure validated Hono wire DTOs, independent of React components.
- frontend/lib/api/errors.ts — shared safe typed errors with status, code, requestId, and retryAfter where available.
- frontend/lib/api/paths.ts — safe API path and allowlisted query builders; validated local return URLs.
- frontend/lib/api/adapters.ts — pure wire-to-presentation transformations.
- frontend/lib/api/server.ts — server-only Hono GET transport.
- frontend/lib/auth-server.ts — request-scoped session lookup and per-page role/password-policy guards.
- frontend/lib/api/server-loaders.ts — server orchestration for module reads.
- frontend/lib/types/pagination.ts — explicit backend page metadata.
- frontend/hooks/use-portal-mutation.ts — browser mutation orchestration and controlled refresh.

The server transport must import server-only, obtain cookies with the installed async API, forward only the verified Hono auth cookie names needed for session validation, use private cache: no-store requests, enforce timeouts/cancellation, and handle upstream failures safely. Do not forward arbitrary browser headers, authorization credentials, or incoming host values. Do not follow unexpected redirects to unrelated upstreams.

Memoize session lookup with request-scoped React cache so a layout plus page does not generate redundant /me reads within the same render. Do not create a global/session-independent cache of private data. Never serialize raw cookies, session tokens, internal origins, or temporary credentials into client props.

Server Components can read cookies but cannot set or delete them during rendering. Keep login, logout, password changes, and any cookie-renewal operation that must return Set-Cookie on a direct browser-to-Hono response through the proxy; do not silently discard cookie updates from an internal fetch.

Update existing:

- frontend/lib/api/client.ts — browser HTTP transport only.
- frontend/lib/api/loaders.ts — migrate callers to server loaders; retire obsolete loaders after tests/callers move.
- frontend/lib/types/action-result.ts and domain DTO files — preserve failure metadata and pagination.
- frontend/components/auth-provider.tsx and app-providers.tsx — hydrate minimal validated session state where client behavior requires it.
- frontend/lib/api/query-client.ts — isolate account caches and invalidate only relevant client queries.
- frontend/lib/api/mutate.ts — keep direct Hono writes and safe retries, but stop treating all jobs as a blocking mutation.

Remove type dependencies on ComponentProps of client views and on ResourcePage's render callback type. Do not manufacture isActive, banned, identity, or department facts when an endpoint omits them. Use explicit optional/null values or the appropriate authorized endpoint.

After successful browser writes, refresh the relevant RSC data with router.refresh() and invalidate only affected client queries. A pure API helper cannot call useRouter; keep navigation in the hook/client component. Preserve dirty drafts, open unrelated dialogs, and stable bookshelf state. Clear account-scoped caches and sensitive ephemeral state on logout/account change. Server-provided session updates must actually resynchronize a persistent client shell; initialData applied only once is insufficient.

## 3. Fix pagination and filtering contracts, not just rendering

Inspect these frontend files:

- frontend/lib/api/loaders.ts and the new server-loaders.ts/contracts.ts/adapters.ts
- frontend/lib/types/grading.ts
- frontend/lib/types/tasks.ts
- frontend/lib/types/leave.ts
- frontend/components/modules/dashboard-view.tsx
- frontend/components/modules/grading-view.tsx
- frontend/components/modules/tasks-view.tsx
- frontend/components/modules/leave-view.tsx
- frontend/components/backend-pagination.tsx — contains useClientPagination and the current shared footer

Hono defaults these collections to 50 rows, maximum 100. Dashboard/tasks ignore URL parameters today; leave loses pagination and global summary values. Views repaginate the fetched subset in the browser. Fix all four so the server's page, pageSize, total, and summary values survive. Preserve existing working server pagination in other modules.

The backend does not currently support all UI search/status/section filters for those four routes. Implement narrow validated GET contract extensions in:

- backend/src/routes/dashboard.ts
- backend/src/routes/grading.ts
- backend/src/routes/tasks.ts
- backend/src/routes/leave.ts
- backend/src/lib/daily-directory.ts
- backend/src/lib/validation.ts
- backend/tests/integration/correctness.test.ts and focused contract tests as appropriate

Apply role scope and filters before LIMIT/OFFSET or cursor pagination, with stable ordering. Define global and filtered totals explicitly. Cover existing dashboard attendance/pending-report filters, grading mode/search/employee selection, task inbox/sent/organization sections and recipient search, and leave personal/team filters. Match actual current UI semantics; do not silently invent new behavior. Validate real calendar dates rather than regex-only date shapes.

Do not forward invented parameters that Hono ignores. Do not download every page into the browser. Keep counts and queries bounded and batch related data rather than performing a per-row request/query.

Task children have a preview limit of three and a separate paginated children endpoint. Add frontend/components/modules/task-children.tsx to reveal every authorized child using that endpoint with accurate counts. Use the paginated recipient contract for task composition, including employee searches beyond the first page.

Create frontend/components/server-pagination.tsx with real links preserving validated filters and resetting page when filters change. Prefer native GET forms and server links for read navigation; use small client controls only where interaction benefits.

## 4. Convert all page entry points and split views into actual server/client boundaries

Convert each of these to a default Server Component:

1. frontend/app/page.tsx — session-aware server redirect.
2. frontend/app/login/page.tsx — static presentation and signed-in redirect; existing login form stays client.
3. frontend/app/change-password/page.tsx — session/policy guard and instructions; form stays client.
4. frontend/app/(portal)/dashboard/page.tsx — initial dashboard read and summary/list rendering.
5. frontend/app/(portal)/employees/page.tsx — directory and summaries.
6. frontend/app/(portal)/employees/[id]/page.tsx — profile and history.
7. frontend/app/(portal)/attendance/page.tsx — history and authorized map input.
8. frontend/app/(portal)/reports/daily/page.tsx — report ledger and summaries.
9. frontend/app/(portal)/grading/page.tsx — grading queue and provisional/reviewed labels.
10. frontend/app/(portal)/rankings/page.tsx — ranking reads and finalized summaries.
11. frontend/app/(portal)/tasks/page.tsx — paginated task reads and brief presentation.
12. frontend/app/(portal)/leave/page.tsx — requests and scoped summaries.
13. frontend/app/(portal)/shifts/page.tsx — shift directory.
14. frontend/app/(portal)/analytics/page.tsx — statistics and paged logs.
15. frontend/app/(portal)/audit/page.tsx — audit ledger and counts.

Also update frontend/app/(portal)/layout.tsx to server composition. Keep frontend/app/layout.tsx server-side. Await params, searchParams, and cookies according to installed docs. Page searchParams are a plain object, not URLSearchParams. Removing "use client" does not require adding "use server".

Enforce authentication, allowed roles, active-account, and password-change policies at page/data boundaries. A persistent layout check alone is insufficient. Preserve the complete validated local return path plus query on login redirects, including employee and filter deep links. Avoid a layout redirect that replaces the page's return URL with /dashboard.

Refactor these existing views under frontend/components/modules/: dashboard-view.tsx, employees-view.tsx, employee-profile-view.tsx, attendance-view.tsx, daily-reports-view.tsx, grading-view.tsx, rankings-view.tsx, tasks-view.tsx, leave-view.tsx, shifts-view.tsx, analytics-view.tsx, and audit-view.tsx. Remove blanket client boundaries from read-only presentation. Do not merely pass the entire old monolithic view to a Client Component.

Use these explicit new client-island files where needed:

- frontend/components/modules/employees-actions.tsx
- frontend/components/modules/grading-actions.tsx
- frontend/components/modules/attendance-actions.tsx
- frontend/components/modules/daily-report-form.tsx
- frontend/components/modules/tasks-actions.tsx
- frontend/components/modules/task-children.tsx
- frontend/components/modules/leave-actions.tsx
- frontend/components/modules/shifts-actions.tsx
- frontend/components/modules/analytics-actions.tsx
- frontend/components/activation-credential-dialog.tsx
- frontend/components/notifications-menu.tsx
- frontend/components/employee-avatar.tsx

Extract employee avatar image-error behavior into its small client leaf and make frontend/components/employee-identity.tsx server-friendly with native links. EmployeeProfileView itself currently has no hooks/browser event handlers and should render on the server while composing client tabs/lightboxes as necessary. Reuse frontend/components/markdown-document.tsx for safe server-rendered document content.

Keep frontend/components/modules/attendance-map.tsx client-only. Preserve maps' lazy loading and geolocation behavior. Keep the bookshelf components interactive:

- frontend/components/bookshelf.tsx
- frontend/components/modules/daily-ranking-bookshelf.tsx
- frontend/components/modules/ranking-archive-bookshelf.tsx
- frontend/components/modules/ranking-bookshelf.module.css

Do not key whole modules by the full search string. Keep state stable across relevant route refreshes and filters, scoped to account/role as needed. Preserve selected book, scroll position, keyboard behavior, history navigation, and reduced-motion behavior.

Retire or limit frontend/components/resource-page.tsx after its callers migrate. Its function-as-children callback cannot be passed through a Server Component boundary. Providers can accept server children; importing a server helper into a client file is not allowed.

## 5. Reconcile activation, grade review state, winners, and attendance pins

Activation:

- Update frontend/lib/api/employees.ts, frontend/lib/employee-email.ts, frontend/components/modules/employees-view.tsx, frontend/components/change-password-form.tsx, and frontend/lib/api/auth.ts.
- Remove editable/default registration passwords and outdated shared-secret instructions.
- Type the returned temporaryPassword and activationExpiresAt. Add the authorized POST /api/v1/employees/:id/activation reissue operation.
- Use activation-credential-dialog.tsx for explicit copy/expiry feedback and clear its secret on close/account change. Handle expiry through reissue; do not persist or SSR the credential.

Grading and ranking:

- Update frontend/lib/types/grading.ts, employee-detail.ts, rankings.ts, module view labels, and pure adapters.
- Add explicit isAutoCalculated/provisional review-state fields to missing personal dashboard/report DTOs in backend/src/routes/dashboard.ts and reports.ts.
- Automatic scores must be labeled provisional, with work quality awaiting supervisor review. Manual/reviewed scores must be distinguishable wherever shown.
- Fix the archive adapter currently setting bestEmployee to performance[0]. Honor Hono's finalized winner metadata. An attendance-only archive with zero reviewed evaluations must show no performance winner, while retaining attendance entries.
- Do not infer review status from remarks or invent winners in presentation code.

Attendance:

- Update frontend/lib/api/loaders.ts/new adapters and frontend/components/modules/attendance-view.tsx/attendance-map.tsx.
- Use Hono's separate mapPins collection rather than the current table page. Type its shape and expose its authorized bounded scope/limit if necessary.
- Paging the history must not silently discard map pins. Avoid claiming that bounded or partial results show every employee. Do not relabel check-in locations as continuous live GPS.

## 6. Repair report drafts/outbox and long-running job lifecycle

Report files:

- frontend/lib/offline-draft.ts
- frontend/lib/api/reports.ts
- frontend/lib/api/mutate.ts
- frontend/lib/types/action-result.ts
- frontend/components/modules/daily-reports-view.tsx
- frontend/components/modules/daily-report-form.tsx
- backend/src/routes/reports.ts

Preserve network failure status/code through ActionResult so the form's retry/queue path works even when navigator.onLine is true. Storage helpers must report success/failure; do not claim a draft is safely stored if storage throws or quota is exhausted.

Scope drafts/outbox entries by authenticated account, server office date, and morning/evening kind. Include expectedReportDate in submissions and validate it against Hono's current office date before writes; do not trust device time or silently move yesterday's report into today. Retain stale work for user resolution.

Use an atomic/single-flight synchronization strategy with cross-tab coordination where available, stable queued operation IDs, deterministic morning-before-evening ordering, and compare-and-clear semantics so an older acknowledgement cannot erase a newer draft. Do not automatically queue/retry 400/401/403/409/422 business failures. Respect idempotency and existing transaction boundaries; if a report endpoint is made idempotent, test the actual database-backed implementation rather than attaching middleware blindly.

Jobs:

- Update frontend/lib/api/jobs.ts and mutate.ts.
- Create frontend/hooks/use-background-job.ts and frontend/components/background-job-status.tsx.
- Let accepted jobs return their handle promptly, show progress independently, support AbortSignal/backoff and account-scoped resume by nonsecret job ID, and refresh RSC data after completion.
- Navigating away stops browser polling without pretending to cancel worker execution. A temporary polling failure must not encourage duplicate submissions of an already accepted job.

## 7. Fix the verified UI, accessibility, error, and upload defects

Mobile clipping:

- frontend/components/ui/accordion.tsx
- frontend/components/modules/tasks-view.tsx
- Other callers affected by shared accordion constraints

At 390px, a roughly 316px container currently contains 454–807px triggers clipped by ancestors. Constrain header/trigger widths and min-width, wrap long identity and badge content, and keep expansion controls reachable. Do not fix this by merely hiding more overflow.

Contrast:

- frontend/app/globals.css
- frontend/components/ui/button.tsx
- All affected primary-token consumers

Dark primary white-on-#059669 text measures about 3.77:1. Achieve at least 4.5:1 for normal text and appropriate large-text/UI/focus contrast in both themes. Verify hover/disabled states. Preserve the green identity and existing bookshelf state distinctions.

Semantics:

- frontend/components/employee-identity.tsx
- frontend/components/ui/accordion.tsx
- All module insideButton callers
- frontend/components/theme-provider.tsx

Replace the focusable role=link nested inside a button with a real link adjacent to a separate expansion trigger. Event propagation workarounds do not solve nested interactive semantics. Remove or properly scope/disable/remap the single-letter D theme shortcut.

Failure handling:

- Extract notification interaction from frontend/components/app-shell.tsx into notifications-menu.tsx and roll back/refetch failed optimistic read updates with accessible feedback.
- Preserve safe requestId and Retry-After information through client.ts/errors.ts/ActionResult. Do not show raw server internals.
- Add frontend/app/error.tsx, frontend/app/global-error.tsx, frontend/app/not-found.tsx, frontend/app/(portal)/error.tsx, and frontend/app/(portal)/employees/[id]/not-found.tsx.
- Use the installed Next error API: the audited docs specify error: unknown and retry: () => void, rather than an older reset prop. Global error UI must supply its required html/body.
- Distinguish missing records, invalid filters, authorization, and upstream failure. Preserve framework redirect/notFound control flow.

Uploads:

- frontend/components/modules/employee-photo-uploader.tsx
- frontend/components/field-attachments.tsx

Align accept attributes, client checks, and copy with Hono's JPEG/PNG/WebP, 12 MiB, 16-megapixel, single-frame and quota rules after rechecking the actual current constants. Handle authentication, quota/busy retry guidance, and invalid decoding without changing Hono's authority.

Do not mechanically remove the audit detector's semantic colored status borders or violet heading accents; those were style heuristics, not confirmed errors.

## 8. Reduce export cost and clean dependency exposure

Update frontend/components/modules/analytics-view.tsx, frontend/lib/exports.ts, frontend/package.json, and frontend/pnpm-lock.yaml.

The existing PDF import also loads ExcelJS; the XLSX helper has no callers and the full export uses backend CSV. Remove unused ExcelJS/XLSX code after checking call sites. Create frontend/lib/types/analytics.ts for pure export payload types and frontend/lib/exports/pdf.ts for PDF runtime code, loaded dynamically only when requested. Keep loaded-row PDFs clearly labeled and retain backend streaming for full CSV.

Move the shadcn CLI to devDependencies. Re-run the production dependency audit and trace actual paths. The audit snapshot found Drizzle ORM, cross-spawn, esbuild, uuid, glob, and minimatch advisories. Upgrade compatible parents/transitives or remove unused paths. Do not blindly force incompatible major versions or blanket-ignore advisories.

Distinguish runtime inclusion and exploitability from lockfile presence. Current examples include server-only adapter dependencies unused by the frontend, a Windows command issue in tooling, and an esbuild dev-server issue in a webpack app. Document any remaining advisory with its exact path, affected operation, runtime reachability evidence, and follow-up; do not falsely report zero risk.

## 9. Add meaningful regressions and run required checks

Update existing tests:

- frontend/tests/api.test.ts
- frontend/tests/browser/integration.spec.ts
- frontend/tests/browser/rankings-bookshelf.spec.ts
- frontend/tests/docker/deployment.spec.ts
- deploy/smoke-test.mjs

Add focused tests:

- frontend/tests/server-api.test.ts
- frontend/tests/contracts.test.ts
- frontend/tests/offline-outbox.test.ts
- frontend/tests/browser/server-rendering.spec.ts
- frontend/tests/browser/frontend-hardening.spec.ts

Browser page.route cannot mock Next's server-to-Hono requests. Use an isolated real HTTP fixture backend or the existing isolated Hono integration environment for server-rendering tests. Keep test credentials outside committed artifacts. Use the repository's protected disposable test-database setup; do not seed or destructively reset a real database.

Acceptance checks:

1. Authenticated initial HTML contains authorized read-only module data. With JavaScript disabled, basic directory/profile/audit reads and navigation still work. All 15 page entry points are server-side, and read-only view code actually leaves the browser graph.
2. Server-only transport and internal environment values never enter client chunks. No direct database access, Next API handler, or business Server Action is introduced.
3. Per-page guards reject unauthorized roles, inactive/banned accounts, and mandatory password changes. Hono remains authoritative. Complete local return URLs survive login. No session/data crosses accounts.
4. Session reads deduplicate within an RSC request. Hydration does not immediately repeat the same initial module fetch without a reason. Verify production behavior rather than using development Strict Mode counts as performance evidence.
5. Separate HTTPS frontend/backend hostnames work for login, SSR, mutations, sign-out, revocation, and password change. Verify host-only HttpOnly/Secure cookies and native backend access in combined and separate Docker profiles, including multiple API replicas.
6. Test datasets exceeding 50 and 100 employees/tasks/leaves/grades produce reachable final pages, correct filtered/global totals, scoped search, deep-linked grading selection, and recipient search. More than three task children remain accessible.
7. Registration and reissue show the actual temporary credential plus expiry only to authorized administrators; stale credentials fail and no secret persists. Super Admin has no personal employee workflow.
8. Automatic grades remain provisional throughout UI. Attendance-only archives have no performance winner; reviewed winners remain correct.
9. Attendance map pins remain accurate when table pages change, including a fixture with more pins than the history page.
10. Offline tests cover a network drop while navigator.onLine is true, denied/quota storage, concurrent events/tabs, a newer dirty draft during sync, account switches, office midnight, validation/authorization/review conflicts, and duplicate acknowledgements. Do not silently redate reports or claim failed persistence succeeded.
11. Accepted jobs remain resumable after navigation or transient poll failure; polling aborts cleanly and completion updates server-rendered data.
12. Test 320/390/768/1440px, long names/titles, both themes, keyboard focus, reduced motion, and bookshelf filter/history changes. Check descendants for clipped controls, not only document overflow. Verify contrast numerically.
13. Failed optimistic notifications roll back or refetch with feedback. Upload format/size/quota errors and safe request IDs/retry guidance are usable.
14. Existing bookshelf flicker/regression cases continue passing. Do not replace the bookshelf wholesale to avoid testing its behavior.
15. Browser/Docker tests no longer assume that a frontend-origin /api request must return 404 or that every initial read originates in the browser. Assert that Caddy sends API traffic to Hono and Next has no API implementation.

Run from the repository root:

- pnpm --dir frontend typecheck
- pnpm --dir frontend lint
- pnpm --dir frontend test
- pnpm --dir frontend build
- pnpm --dir frontend test:e2e
- Backend type checking and focused unit/integration tests for every changed read/write contract
- pnpm docker:test with the updated hostname, cookie, combined/separate and replica coverage
- pnpm --dir frontend audit --prod
- pnpm git:check

Run production builds in an isolated checkout/output arrangement if a live dev server shares .next; do not corrupt its generated files. Do not add tests that merely mirror trivial implementation details. Retain useful existing regression coverage.

## Completion report

Update repository documentation with the final architecture, environment variables, server/client route matrix, API contract changes, and verification evidence. Provide concrete measured production client-JavaScript comparisons for representative modules where feasible; do not invent bundle savings or Web Vitals.

Explain what changed, why it solves the recorded defects, which tests ran, and any remaining limitation or advisory. Do not claim that passing tests proves the application has no vulnerabilities. Complete all feasible authorized work and report any concrete blocker with its impact.
