# Frontend implementation and hardening — 6 December 2026

The frontend audit has been implemented. Next.js owns presentation; Hono owns authentication, authorization, business rules, persistence, uploads, and jobs. Existing backend hardening and rankings/bookshelf improvements were preserved. This report records the resulting architecture and verification; the earlier audit and implementation prompt are historical references.

## Rendering and service boundaries

All 15 `page.tsx` entry points and the portal layout are Server Components. Authenticated initial reads use `frontend/lib/api/server.ts`, `auth-server.ts`, and `api/server-loaders.ts`. The transport permits GET requests only, forwards only the recognized session cookie, disables shared caching and redirects, and has a bounded timeout. Session reads deduplicate within a render request. Hono independently authorizes every request.

| Server presentation | Browser interaction |
| --- | --- |
| Session, role and password-change navigation guards | Login, password-change and other forms |
| Initial module reads and validated DTO projection | Filters, pagination navigation and dialogs |
| Dashboard, audit and employee profile readouts | Notifications and resumable job status |
| Employee, attendance, grading, task and leave row headers | Disclosure controls, task recipients and child paging |
| Escaped task Markdown and native profile links | Editor, maps, geolocation and charts |
| Error, forbidden-data and missing-record presentation | Account/date-scoped offline reports and interactive bookshelves |

Some feature views remain Client Components because they coordinate these interactions. Initial reads no longer wait for a browser session/data waterfall. Generated Zod schemas validate and strip undeclared fields before data becomes client props; the production build checks schema freshness. There are no Next API routes, business Server Actions, database clients, or Redis clients. Obsolete resource loaders, feedback components, eager export helpers and unused spreadsheet dependencies were removed.

Dashboard, audit, directory and profile readouts were checked with JavaScript disabled. Route transitions retain existing content; removing the old streaming-only loading boundaries also keeps these initial readouts visible without JavaScript. Successful mutations refresh server presentation without keying whole feature modules to every URL change.

## Credentials, private data and routing

- Production browser requests use `https://darfoundation.online/api/*`. Caddy forwards these paths directly to Hono, preserving the prefix. This is a reverse proxy, not a Next API implementation. The separate `https://backend.darfoundation.online` origin remains available for the future native application.
- Browser sessions use host-only HttpOnly/Secure cookies. Browser authentication responses omit raw session tokens and the native bearer issuance header. Native clients retain the signed `set-auth-token` exchange. Cookie settings and both authentication flows were exercised over TLS.
- `HONO_INTERNAL_URL` is a server setting: loopback in the combined container, `api:4000` in the separate profile, and localhost:4000 for local development. It is not a `NEXT_PUBLIC_*` setting.
- The combined launcher removes backend credentials from the frontend process and uses a different Unix UID. The separate profile uses distinct containers. The smoke check attempts to read the API process environment as the frontend UID and requires that access to fail.
- Both Caddy configurations explicitly omit Authorization, Proxy-Authorization, Cookie, Set-Cookie and Set-Auth-Token from access logs. The production smoke test checks actual access records and searches for its private test credentials without printing them.
- Initial DTOs are allowlisted. Audit metadata recursively redacts credential keys and connection strings. Generic server failures do not serialize raw exceptions or backend error bodies into UI feedback.
- Activation credentials appear only in the authorized administrator's temporary dialog, with their actual expiry. They are cleared on close/account change and are not placed in URLs, query persistence or local storage.
- Query caches are not persisted. Offline report text is intentionally stored on the employee's device, scoped to account and original office date. Background-job storage contains nonsecret identifiers, not authentication tokens.

Authorized information displayed by the application necessarily reaches the user's browser. HttpOnly cookies are still visible to the browser owner in developer tools; they are protected from page JavaScript. These changes keep service credentials and browser-readable bearer tokens out of the ordinary frontend flow, but cannot promise that no information is visible anywhere. Administrators also intentionally receive activation credentials to provision employees.

When moving an existing deployment from backend-host browser cookies to frontend-host cookies, require a fresh web sign-in and plan revocation of old browser sessions. This implementation did not revoke real production sessions or deploy public DNS/TLS changes.

## Audit remediation map

| Finding | Implemented behavior and principal files |
| --- | --- |
| F01: truncated directories | Backend-backed pagination/counts for dashboard, grading, tasks and leave; `api/adapters.ts`, module views, `use-server-pagination.ts`. |
| F02: missing global filters | Validated SQL filtering before pagination in Hono dashboard/grading/tasks/leave routes; bounded task recipient search and full child paging. |
| F03: default activation password | Backend-generated credential, expiry and reissue flow; `activation-credential-dialog.tsx`, employees view/API. |
| F04: provisional scores/winners | Provisional flags preserved through dashboard, reports, grading, profile and exports. Archive winners honor backend metadata; attendance-only entries do not invent a performance winner. |
| F05: outbox reliability | Network failures retain a retry path; original office date is enforced by Hono. Web Locks coordinate sync, operation IDs protect retries, acknowledgements preserve newer drafts, and old-date work remains available for supervisor resolution. |
| F06: primary contrast | Explicit dark foreground/background pairs and contrast-preserving hover in `globals.css` and button styles. |
| F07: production SSR cookies | Same-origin Caddy API routing plus server-only cookie forwarding; browser and native origins remain independently usable. |
| F08: dependencies | Updated lockfile overrides, removed unused ExcelJS, moved component CLI tooling to development dependencies. Production dependency audit reports zero known advisories. |
| F09: client boundaries | Server page/layout entry points, server dashboard/audit/profile and directory readouts, browser islands for interaction. |
| F10: DTO coupling | Pure transport types and shared adapters; generated runtime projection rejects malformed shapes and strips undeclared fields. No fabricated authoritative employee status/role fields. |
| F11: remounts/stale reads | Stable feature identity, URL-synced filter drafts and mutation-driven RSC refresh. Bookshelf selection remains stable. |
| F12: attendance pins | Separate authorized map collection, capped at 100 matching check-ins with an explicit truncation notice. Table paging does not determine map contents. |
| F13: jobs | Account-scoped resumable status, bounded polling, retry feedback, terminal/auth handling and CSV download in `background-job-status.tsx`. |
| F14: export loading | PDF libraries import on demand; complete CSV exports come from backend jobs. PDF UI explicitly describes the loaded-row scope. |
| F15: hidden failures | Confirmed notification updates; structured request IDs, rate-limit metadata and actionable errors; logout/revocation failures remain visible. |
| F16: interaction semantics | Profile links are separate from disclosure buttons; removed global single-letter theme shortcut; native theme control retained. |
| F17: boundaries/return URLs | Next error/global-error/not-found boundaries, per-page server guards and safe complete login return paths. Uses the installed Next version's retry API. |
| F18: upload mismatch | JPEG/PNG/WebP and 12 MiB client checks match server policy; Hono remains authoritative for decoding, pixel limits and quotas. |
| F19: testing SSR | Tests observe server-rendered reads, no-JS output and hydration rather than requiring browser API waterfalls. Production TLS tests cover real proxy/cookie/native flows. |
| F20: clipped mobile tasks | Responsive controls, independent disclosure targets, long-name truncation and tablet header spacing; checks at 320, 768 and 1440 pixels. |

Super Admin remains an oversight role without personal attendance/report obligations. Automatic grades remain provisional until supervisor review. Location tracking remains opt-in during an open attendance record; employee deletion of saved history is not enabled.

## Verification

Final results are recorded after the implementation, rather than inferred from the earlier audit:

- Frontend and backend TypeScript checks, frontend ESLint, generated-contract freshness and repository hygiene checks.
- 24 frontend unit tests; backend suite includes 49 unit tests and 52 isolated PostgreSQL/Redis integration tests.
- All 21 local browser cases pass, covering login, server navigation/error behavior, no-JavaScript readouts, bookshelf state/reduced motion, mobile task bounds, long names, primary contrast and hydration without duplicate module reads. Read-only cases share an in-memory test session so the suite respects the unchanged production login limits. Offline recovery is additionally exercised by the production Docker browser flows.
- Production builds in both Docker layouts. Six TLS browser-flow executions cover combined mode, frontend-process recovery, and separate mode with two API/frontend/worker replicas.
- Production flows exercise native bearer login, browser cookie login, session revocation, activation/reissue, forced password change, attendance, offline report recovery, grading jobs and CSV export beyond the first employee page.
- Proxy access-log redaction and frontend UID/environment isolation are checked against running containers. The smoke test also scans emitted browser JavaScript against the test deployment's private runtime values; this checks specific canaries rather than proving absence of every possible secret.

The final combined build emitted 74 JavaScript assets totaling 3,942,451 bytes, or 1,185,415 bytes when each asset is gzip-compressed. This includes shared and lazy-loaded PDF/map/chart code: it is not an initial-page transfer measurement. No comparable pre-change production bundle baseline or load-capacity result was measured.

The isolated Docker suite creates its own database, Redis instance and volumes, and removes those test resources afterward. It does not reset the local development database. Local API/worker images are rebuilt separately to match the frontend read contracts.

## Operational limits and next steps

These checks are not a penetration test, full accessibility certification, capacity benchmark, physical Android-device test or public Contabo deployment. Production secrets, DNS records, certificates, backups, monitoring and realistic load still need validation in the target environment. Separate containers are the recommended scaling mode because API, web and worker capacity can grow independently; the combined image remains supported and tested.

Browsers without Web Locks keep drafts and offer manual submission rather than automatic cross-tab synchronization. Previous-office-date drafts require supervisor resolution instead of silently changing their date. The attendance map is a bounded check-in map, not a replacement for the dedicated mobile location-history API.
