# Frontend audit — 6 December 2026

**Status:** this is the historical, pre-change audit. The findings have since been addressed; see [implementation and verification](FRONTEND_HARDENING_2026-12-06.md) for current behavior and limits.

This review covers the current Next.js frontend, its Hono API contracts, browser behavior, authentication transport, and deployment prerequisites for Server Components. It is an audit, not an implementation. Existing uncommitted backend work and bookshelf improvements were preserved.

**Main conclusion:** move initial authenticated reads and static presentation into Next.js Server Components, while Hono continues to own authentication, authorization, business rules, jobs, and database access. Fix the existing API contract mismatches before or alongside that migration.

All **15 page entry points** currently declare "use client"; the portal layout does too. The root layout is already a Server Component. This does not mean the application has no server-rendered HTML: Next.js can prerender Client Components. The problem is that authenticated module data is fetched after browser authentication resolves, and large view modules enter the browser dependency graph.

## Evidence and limits

Reviewed the installed Next.js 16.4.6 documentation required by AGENTS.md, page entry points, module views, API adapters, session handling, offline storage, deployment configuration, and existing tests. Applied the Impeccable audit guidance without changing the design.

Checks completed:

- Frontend type checking and ESLint passed.
- All 11 frontend unit tests passed using Node's tsx import loader. The package script initially encountered a sandbox IPC restriction; this was an execution-environment limitation.
- Three existing Playwright cases passed: login/module navigation, failed API handling, and required password change.
- Rendered eight routes at 1440px and 390px in dark mode: 16 route/viewport combinations. No page exceptions or document-level horizontal overflow appeared in those checks. Deeper bounds checks nevertheless found clipped task controls.
- Targeted loader probes reproduced dropped pagination, discarded attendance map pins, and an invented archive winner.
- The production-dependency audit reported six advisories: two high, three moderate, one low. Reachability differs by dependency; these are not six demonstrated application exploits.

No fresh production build, production bundle comparison, load test, complete WCAG assessment, or penetration test was performed in this audit. Mobile checks used browser emulation, not a physical phone. Development request duplication was observed but is not a production request-count measurement.

## Prioritized findings

P1 means a functional defect or a prerequisite that should block shipping the proposed server-rendering migration. P2 means a substantial reliability, maintainability, performance, or accessibility improvement. There are **9 P1 findings and 11 P2 findings** below; no P0 exploit was demonstrated.

### F01 — P1: four modules display incomplete datasets and misleading pagination

Files: frontend/lib/api/loaders.ts; frontend/components/modules/dashboard-view.tsx; grading-view.tsx; tasks-view.tsx; leave-view.tsx; frontend/lib/types/grading.ts; tasks.ts; leave.ts.

Hono now returns bounded pages, normally 50 rows with a maximum page size of 100. Dashboard and task loaders ignore their query parameters. The leave loader also discards backend pagination and global summary values, then recomputes counts from one page. The four views apply client pagination to the returned subset. Grading can forward a page parameter, but its view still computes navigation and employee lookup from the current subset.

Consequence: employees beyond the first page become inaccessible through ordinary UI controls, searches cover only a subset, and totals or selected-employee links can be wrong.

Fix: preserve the pagination and summary DTOs, use URL-backed server pagination, and derive totals from the correct backend scope. Never download every page to recreate client pagination. Existing server pagination in employees, reports, attendance, audit, and analytics should be preserved.

### F02 — P1: required global filtering is absent from four backend read contracts

Files: backend/src/routes/dashboard.ts; grading.ts; tasks.ts; leave.ts; backend/src/lib/daily-directory.ts; validation.ts; corresponding frontend loaders and views.

The preceding issue cannot be solved by forwarding invented filter parameters. Dashboard and grading pass paging options to the daily directory without the UI's search/status filters. Tasks and leave currently restrict rows by actor scope and paginate, without the UI's global search and section filters.

Fix: make narrow, validated Hono GET contract extensions. Apply authorization and filters before pagination. Support the UI's actual dashboard filters, grading queue/search/employee selection, task inbox/sent/organization sections and recipient search, and leave personal/team filters. Distinguish global summary counts from filtered result counts. Cover task child pagination as well: the three-child preview is not the full collection.

This is a small backend integration dependency, not a reason to put SQL or business filtering in Next.js.

### F03 — P1: employee activation UI still assumes a shared default password

Files: frontend/lib/api/employees.ts:19; frontend/lib/employee-email.ts; frontend/components/modules/employees-view.tsx:194; frontend/components/change-password-form.tsx; frontend/lib/api/auth.ts.

The frontend validates and sends an editable default password and describes a shared initial password. Hono now generates a random credential with a 24-hour expiry and returns activationExpiresAt. The frontend response type omits that expiry and has no integration for POST /api/v1/employees/:id/activation.

Fix: remove the registration password field and shared-password instructions. Show the actual returned credential and expiry in an ephemeral, authorized activation dialog; support administrator reissue and expired-activation feedback. Clear the secret on close and account change. Never place it in URLs, persistent storage, query caches, telemetry, or server-rendered props. Preserve the backend password policy; rejecting an old insecure password does not require advertising it in UI copy.

### F04 — P1: provisional grades and archive winners are represented incorrectly

Files: frontend/lib/types/grading.ts; frontend/lib/api/loaders.ts:437; frontend/components/modules/grading-view.tsx; dashboard-view.tsx; employee-profile-view.tsx; daily-reports-view.tsx; backend/src/routes/dashboard.ts; reports.ts.

Automatic grades are now provisional and reserve work quality for supervisor review. Current frontend types and labels do not consistently distinguish provisional from reviewed results; dashboard text can describe an automatic result as supervisor evaluated. Some personal dashboard/report grade DTOs omit the necessary isAutoCalculated flag.

Separately, the archive adapter maps every archive entry into performance and chooses performance[0] as the winner. A probe with an attendance-only archive reproduced a frontend winner with zero evaluations while the backend winner was null.

Fix: expose and type the review state, display a provisional label wherever an automatic result appears, and honor Hono's finalized winner metadata. Entries without reviewed evaluations may remain in attendance summaries but must not become performance winners. Do not infer review state from remarks.

### F05 — P1: report outbox can lose the intended retry path or misdate a submission

Files: frontend/lib/api/mutate.ts:54; frontend/lib/types/action-result.ts; frontend/lib/offline-draft.ts; frontend/components/modules/daily-reports-view.tsx:478; frontend/lib/api/reports.ts; backend/src/routes/reports.ts.

The mutation helper catches network errors and returns a failure result. Report handlers expect a thrown network error to enter their offline-queue branch, so an actual connectivity failure while navigator.onLine remains true bypasses that branch. Storage helpers swallow quota/private-mode failures, yet the UI can claim that content was saved safely. UI state alone does not provide an atomic synchronization guard across events or tabs.

Outbox payloads also omit the intended office date. Hono assigns its current office date. A page left open across midnight can therefore submit an old queued payload as a new-day report if the new day's attendance requirements are satisfied. This is a source-derived risk, not a destructive live test.

Fix: preserve typed transport failures, make storage success explicit, scope records by account/date/report kind, serialize sync, retain stable operation IDs, and compare versions before clearing a draft. Send an expectedReportDate that Hono validates against its own current office date; retain stale items for explicit resolution instead of silently relabeling them. Keep validation, authorization, locked-report, and review conflicts out of automatic retry. Do not extend idempotency middleware without respecting its database transaction requirements.

### F06 — P1: dark primary buttons fail normal-text contrast

Files: frontend/app/globals.css:92; frontend/components/ui/button.tsx; consumers of primary foreground/background tokens.

Computed dark-theme buttons use white text on #059669, approximately **3.77:1**. Observed 12px and 14px text needs at least 4.5:1 under WCAG AA. The light primary pair has much stronger contrast.

Fix: tune paired semantic background/foreground tokens and verify normal, hover, disabled, and focus states in both themes. Preserve the green brand and existing bookshelf treatments; the bookshelf's measured empty and forest text pairs were stronger than the failing button pair.

### F07 — P1 migration prerequisite: production cookies will not reach Next.js SSR

Files: backend/src/lib/auth.ts; frontend/lib/api/client.ts; frontend/lib/auth-client.ts; deploy/Caddyfile.combined; deploy/Caddyfile.separate; deploy/combined/start-frontend.py; compose.production.yml; docker-compose.yml; frontend/Dockerfile; Dockerfile; frontend/.env.example; .env.production.example.

Current production authentication uses a host-only cookie for backend.darfoundation.online. The browser can send it to Hono, but requests to darfoundation.online do not carry it. Next.js cannot forward a cookie it never receives. Localhost ports share a host and conceal this distinction. Fetch credentials alone do not forward incoming cookies from a Server Component.

Recommended fix: route the frontend origin's /api/* path through Caddy directly to Hono, including Better Auth routes. Keep backend.darfoundation.online available for the native app. Web login can then establish a host-only, HttpOnly, Secure cookie on the frontend host without introducing Next.js API handlers.

Add a nonpublic HONO_INTERNAL_URL for Next's server GET requests: loopback in combined deployment, the API service hostname in separate deployment, and localhost for development. Forward only the verified auth cookie names, never arbitrary credentials. Update the combined launcher's allowlist without exposing database, Redis, or signing secrets to Next. Verify Better Auth base URL, trusted origins, Set-Cookie, sign-out, and required-password-change behavior over real HTTPS test hostnames.

This is an architectural migration blocker, not a demonstrated vulnerability in the current client-only login.

### F08 — P1: dependency advisories and unnecessary production dependencies need triage

Files: frontend/package.json; frontend/pnpm-lock.yaml; frontend/lib/exports.ts.

The audit snapshot flags:

| Dependency path | Severity | Relevant scope and safe next step |
| --- | --- | --- |
| better-auth → Drizzle adapter → drizzle-orm 0.44.7 | High | Advisory concerns untrusted SQL identifier construction; frontend has no database adapter usage. Resolve compatible packages to a patched version, at least 0.45.2 for this advisory. Do not claim a demonstrated frontend SQL injection. |
| shadcn → execution utilities → cross-spawn 7.1.0 | High | Published issue requires Windows command handling conditions. Current containers use Linux. Move the CLI to devDependencies and resolve a compatible patched version, at least 7.1.1. |
| better-auth → drizzle-kit → esbuild 0.18.20 | Moderate | Advisory concerns esbuild's development server. This Next application builds with webpack. Remove unnecessary paths or update compatibly; do not assume production exposure. |
| exceljs → uuid 8.3.2 | Moderate | Advisory concerns specific external-buffer use in v3/v5/v6. The unused Excel export can be removed rather than forcing an incompatible uuid major override. |
| exceljs → archive utilities → glob 7.2.3 | Moderate | Audit-reported transitive path; remove unused ExcelJS and re-audit. Do not replace glob 7 with a distant major through a blanket override. |
| shadcn → ts-morph → minimatch 11.0.9 | Low | Tooling path; move CLI tooling out of production dependencies and resolve a compatible patched release. |

Primary advisories: [Drizzle](https://github.com/drizzle-team/drizzle-orm/security/advisories/GHSA-gpj5-g38j-94v9), [cross-spawn](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-w3gc-668g-rf8f), [esbuild](https://github.com/evanw/esbuild/security/advisories/GHSA-67mh-4wv8-2f99), [uuid](https://github.com/uuidjs/uuid/security/advisories/GHSA-w5hq-g745-h8pq). Registry advisory references: [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [minimatch](https://github.com/advisories/GHSA-3924-r96c-gp9w).

Re-run the audit during implementation. Dependency presence, standalone output inclusion, and exploitable runtime reachability are different questions.

### F09 — P2: large client boundaries create avoidable hydration and data waterfalls

Files: all 15 page entry points below; frontend/app/(portal)/layout.tsx; frontend/components/resource-page.tsx; auth-provider.tsx; app-providers.tsx; app-shell.tsx.

The browser resolves /me and then starts module queries. Large client view files range from roughly 600 to 1,900 lines. EmployeeProfileView is an especially straightforward conversion because its own implementation has no hooks or browser event handlers.

Fix: read session and initial module DTOs on the server; render headings, summaries, read-only lists, and profile details there. Isolate forms and browser behavior in small client leaves. Simply making a page server-side while importing its entire existing view as a Client Component does not substantially reduce that view's JavaScript.

A client provider can wrap server-rendered children. Its presence alone does not make those children Client Components. ResourcePage's function-as-children API cannot cross a server/client boundary and must be retired or restructured.

### F10 — P2: API types depend on UI modules and fabricate authoritative fields

Files: frontend/lib/api/loaders.ts; frontend/components/resource-page.tsx; frontend/lib/types/domain.ts; frontend/lib/types/employee-detail.ts.

Loaders derive wire types from component props and use generic assertions without validating server responses. Partial employee adapters manufacture defaults for omitted account/profile fields. These defaults can misrepresent active or banned state and create unnecessary coupling between transport and rendering.

Fix: define pure wire DTOs and validators independent of components, plus explicit adapters. Represent omitted data as absent or nullable instead of inventing security-relevant facts. Keep browser and server transports separate.

### F11 — P2: URL changes remount whole modules; mutations will not refresh server data

Files: portal page entry points; frontend/components/resource-page.tsx; frontend/lib/api/mutate.ts; query-client.ts; frontend/components/modules/rankings-view.tsx.

Most views are keyed by the full query string, resetting local state on filter changes. The recently improved rankings page deliberately has a stable account/role key and retains previous data. Preserve that fix.

Current mutations invalidate React Query only. Once initial data belongs to Server Components, successful writes also need a controlled router.refresh(), with narrowly scoped client-query invalidation. Refreshing must not erase dirty report drafts, open bookshelf selections, or unrelated modal state.

### F12 — P2: attendance map silently uses only the table's current page

Files: frontend/lib/api/loaders.ts:186; frontend/components/modules/attendance-view.tsx; attendance-map.tsx; backend/src/routes/attendance.ts.

Hono returns mapPins separately. The loader discards them and creates mapRecords from paginated table records. A probe with one history row and two returned pins produced one displayed pin.

Fix: explicitly type and use the bounded map collection, preserve its authorized scope, and show any result-limit/truncation information. Do not label a partial page as every employee. These are check-in pins; a future continuous mobile location UI is a separate feature.

### F13 — P2: long-running jobs have no resumable browser lifecycle

Files: frontend/lib/api/jobs.ts; mutate.ts; frontend/components/modules/grading-view.tsx; rankings-view.tsx; analytics-view.tsx.

The shared helper can poll for 15 minutes at 1.5-second intervals without AbortSignal support. Mutation completion waits for the job, and a navigation or polling failure can lose its handle while the worker continues.

Fix: return the accepted job handle promptly; use an abortable, resumable status component. Store only an account-scoped, nonsecret job ID where necessary, respect retry guidance, and refresh data after completion. Aborting polling must not pretend to cancel a backend job.

### F14 — P2: analytics eagerly imports export libraries

Files: frontend/components/modules/analytics-view.tsx:58; frontend/lib/exports.ts; frontend/package.json.

Importing the PDF helper also imports ExcelJS and PDF dependencies at module load. The Excel export helper has no caller, while the full export button already downloads a backend CSV.

Fix: remove unused ExcelJS/XLSX code, split pure payload types from runtime code, and dynamically import PDF generation on demand. Preserve the distinction between a PDF of loaded rows and a complete server-generated CSV. Production byte savings must be measured, not guessed.

### F15 — P2: failed optimistic updates and error metadata are hidden

Files: frontend/components/app-shell.tsx:501; frontend/lib/api/client.ts; mutate.ts; frontend/lib/types/action-result.ts.

Notification read/all-read operations optimistically update UI and swallow failures without rollback. The API layer also discards useful request ID and Retry-After metadata when reducing failures to user text.

Fix: roll back or refetch failed optimistic writes and present accessible feedback. Preserve safe status/code/requestId/retryAfter fields through typed failures. Continue hiding raw server error internals from users.

### F16 — P2: nested interactive identities and a global single-letter shortcut impair accessibility

Files: frontend/components/employee-identity.tsx:151; frontend/components/ui/accordion.tsx; module accordion callers; frontend/components/theme-provider.tsx.

The insideButton branch creates a focusable role=link inside an accordion button. Rendered checks found these combinations across multiple modules. The theme toggle also uses an unrestricted single-letter D shortcut outside text fields, without a disable/remap mechanism.

Fix: use a real employee link alongside a separate expansion button; stopPropagation does not resolve nested interactive semantics. Remove the character shortcut or provide compliant scope/disable/remap behavior. Validate keyboard activation, visible focus, and names.

### F17 — P2: framework error/404 boundaries and complete return URLs are missing

Files: frontend/app/; frontend/components/auth-provider.tsx; frontend/app/(portal)/employees/[id]/page.tsx.

There are no route error or not-found files. Client guards retain pathname but lose search parameters in the login return URL.

Fix: add framework boundaries and an employee 404 page, distinguish invalid filters from missing records and service failures, and preserve a validated local path plus query on authentication redirects. Installed Next.js 16.4.6 documents the error-boundary retry prop; do not copy an older reset signature. Do not swallow redirect/notFound control flow in broad catches.

### F18 — P2: upload UI accepts formats the backend rejects

Files: frontend/components/modules/employee-photo-uploader.tsx; frontend/components/field-attachments.tsx.

The UI uses image/* while Hono restricts decoded uploads to JPEG, PNG, or WebP with bounded size, dimensions, frames, and per-account quotas.

Fix: align accept attributes, client-side checks, and explanatory text with the actual contract. Keep server validation authoritative and handle expired sessions, quota/busy responses, and invalid images with actionable feedback.

### F19 — P2: current browser tests assume every read originates in the browser

Files: frontend/tests/browser/integration.spec.ts; rankings-bookshelf.spec.ts; frontend/tests/docker/deployment.spec.ts; deploy/smoke-test.mjs.

Tests observe browser-side resource requests and assert that the frontend origin's /api route returns 404. A legitimate Caddy → Hono proxy and server-side GETs invalidate those assumptions. Browser page.route mocks cannot intercept Next's outgoing server requests.

Fix: test the ownership boundary and rendered behavior instead: no Next API handlers or DB access, authenticated data present in initial HTML, isolated upstream fixtures for SSR, and real HTTPS cookie behavior. Keep browser mutation assertions where appropriate.

### F20 — P1: mobile task rows hide content and controls behind clipping

Files: frontend/components/ui/accordion.tsx:32; frontend/components/modules/tasks-view.tsx:1195.

At a 390px viewport, a 316px task accordion contained triggers measuring roughly 807px, 527px, and 454px. One expansion icon's right edge was around 836px. Ancestor overflow clipping kept document.scrollWidth within the viewport, so a simple horizontal-overflow test missed the functional failure.

Fix: constrain the header/trigger with appropriate min-width and width rules, allow the task identity/badge rows to wrap, and keep the expansion control visible. Test descendant bounds, clipping, and reachable controls with long names and titles, not just the document width.

## Recommended server/client boundaries

Each path below is relative to the repository root. Make the page a default Server Component; the final column lists the interactive leaves that should remain client-side.

| Exact page file | Server-owned presentation/read work | Client islands |
| --- | --- | --- |
| frontend/app/page.tsx | Session-aware redirect | None required |
| frontend/app/login/page.tsx | Background, heading, authenticated redirect | Login form |
| frontend/app/change-password/page.tsx | Session guard, instructions | Password form |
| frontend/app/(portal)/dashboard/page.tsx | Summary, board, performers | Filter controls and bounded refresh if needed |
| frontend/app/(portal)/employees/page.tsx | Directory, counts, rows | Register/edit/status/activation dialogs, photo upload |
| frontend/app/(portal)/employees/[id]/page.tsx | Profile, summaries, history | Tab interaction, avatar fallback, attachment lightbox |
| frontend/app/(portal)/attendance/page.tsx | History and authorized map DTOs | Check-in/out, geolocation, map |
| frontend/app/(portal)/reports/daily/page.tsx | Ledger and summaries | Personal report form, offline queue, attachments |
| frontend/app/(portal)/grading/page.tsx | Queue, review-state labels, summaries | Grade editor, recalculation/job controls |
| frontend/app/(portal)/rankings/page.tsx | Rankings, finalized summaries | Existing bookshelf selection/interaction, publication controls |
| frontend/app/(portal)/tasks/page.tsx | Task list, read-only brief, counts | Composer, status/reminders, recipient picker, child paging |
| frontend/app/(portal)/leave/page.tsx | Requests and scoped summaries | Request/review/cancel |
| frontend/app/(portal)/shifts/page.tsx | Shift directory and summaries | Create/edit/assignment dialogs |
| frontend/app/(portal)/analytics/page.tsx | Statistics and paged logs | Search picker, lazy PDF and CSV job controls |
| frontend/app/(portal)/audit/page.tsx | Audit ledger and counts | Optional small filter controls |

Also convert frontend/app/(portal)/layout.tsx to a server composition boundary, with session data obtained through a request-scoped helper. Keep authorization at every page/data boundary; persistent layout checks alone are insufficient. A parent layout should not discard a page's original return URL.

Use an internal, server-only GET transport that forwards the necessary incoming session cookie and requests private data with cache: no-store. Request-scoped React memoization can deduplicate session reads; never use a cross-request cache keyed only by pathname.

## What to preserve

- Hono's ownership of authentication, role enforcement, persistence, background jobs, and all business mutations.
- Super Admin's oversight-only role; no personal attendance, daily report, leave, or task-completion requirements.
- Immutable saved location history and supervisor review of provisional automatic grading.
- The current bookshelf's stable selection, retained data, reduced-motion behavior, and recent color/flicker fixes.
- Existing safe Markdown rendering, server-generated full CSV downloads, scoped API authorization, and upload validation.

The UI detector returned 16 style warnings, including violet headings and colored status borders. These are heuristic suggestions, not confirmed defects; their semantic status use should not be removed mechanically.

Implementation order: establish cookie/internal transport and contract types; repair data completeness and policy mismatches; convert routes and split client islands; fix reliability/accessibility/bundle issues; run production and deployment regressions. The companion FRONTEND_IMPLEMENTATION_PROMPT.md contains the complete execution request with exact files and acceptance checks.
