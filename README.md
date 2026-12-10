# Habib Management

Next.js provides the frontend. The separate Hono service owns authentication,
authorization, business logic, PostgreSQL, Redis, uploads, and scheduled work.

```text
frontend/                 Next.js pages and browser components
  app/                    Presentation routes; no API routes or server actions
  components/             Existing UI and authenticated page boundaries
  lib/api/                Direct HTTP requests, queries, and form mutations
  lib/types/              Frontend presentation and API contracts
  tests/                  Request, mapping, and browser integration tests
backend/                  Hono API, PostgreSQL schema, services, and jobs
  src/                    Authentication, routes, and business logic
  postman/                API collection and local environment
```

Each application has its own dependencies, lockfile, environment, and Dockerfile.
The root package provides shortcuts for working with both applications.

The backend has a durable PostgreSQL job queue. A worker processes bulk grading,
monthly archive generation, report reminders, and full analytics exports. It uses
leases, bounded retries, and duplicate protection; multiple workers can claim
different jobs concurrently.

## Git workflow

This is one Git repository containing both applications. Shared ignore rules
live in the root `.gitignore`; application folders inherit them. Source files,
both pnpm lockfiles, reviewed SQL migrations and metadata, Docker configuration,
and sanitized environment examples belong in version control. Real environment
files, private keys, database backups, dependencies, builds, logs, and test output
stay local.

Run `pnpm git:check` before committing. It checks ignore behavior, LF line endings,
large files, common credential patterns, and Git whitespace errors, including
staged credential patterns. Pattern checks complement manual diff review; they
cannot detect every secret. `.gitattributes` preserves binary assets and keeps
text files on LF across platforms; `.editorconfig` supplies matching editor defaults.

The frontend/backend directory move appears as deletions and untracked files
until staged. Stage the complete move together so Git can recognize renames:

```bash
pnpm git:check
git add -A
pnpm git:check
git diff --cached --stat
git diff --cached
```

Review the staged changes before committing. A remote repository must be
configured separately before pushing.

## Run locally

Use Node.js 22 or newer and pnpm 12.18.0:

```bash
pnpm install:all
```

For a new checkout, create the frontend configuration:

```bash
cp frontend/.env.example frontend/.env
```

The only required frontend setting is the public API origin:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:4000
```

Keep this value at the origin, without `/api/v1`. The frontend adds that prefix
for application endpoints; Better Auth calls `/api/auth` on the same Hono origin.
All requests include credentials. Use `localhost` consistently for both services;
changing one side to `127.0.0.1` changes the cookie site.

If Hono is already running on port 4000, start only the frontend:

```bash
pnpm dev
```

Open <http://localhost:3000>. Sign in with an account from the Hono PostgreSQL
database. Accounts from the former Next.js MySQL implementation are not migrated
by this frontend integration.

To start the local API services using Docker, first configure `.env.docker`:

```bash
cp .env.docker.example .env.docker
openssl rand -hex 32
openssl rand -hex 32
pnpm api:up
```

Generate two different values and set `POSTGRES_PASSWORD` and
`BETTER_AUTH_SECRET` in `.env.docker` before starting the services. Compose
intentionally refuses to start while either value is missing.

For a **new, empty database**, initialize it explicitly and create the first
administrator after setting `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`:

```bash
pnpm api:migrate
pnpm api:bootstrap
pnpm api:worker
```

Existing local databases continue to work without this initialization. See the
migration notes below before applying the initial migration to an existing
database. Container startup never seeds users or resets passwords.

For local development fixtures, set a unique `SEED_DEMO_PASSWORD` (at least 12
characters) in `.env.docker`, then run `pnpm api:seed`. The same password is used
for development-only seeded accounts and can be set as `TEST_LOGIN_PASSWORD`
when running the browser integration tests. Demo seeding is disabled in
production and never resets credentials for accounts that already exist.

To develop the API outside Docker, run PostgreSQL and Redis separately, configure
`backend/.env` using `backend/src/lib/env.ts`, and run `pnpm dev:backend`.
Run `pnpm dev:worker` in another terminal when developing outside Docker.

## Frontend behavior

All 15 page entry points are Next.js Server Components. They request authenticated
initial data from Hono through a server-only HTTP transport; there are no Next.js
API route handlers, business Server Actions, database clients, or Redis clients.
Hono owns all authentication, authorization, persistence, and business writes.

In production, Caddy forwards the frontend origin's /api/* paths directly to Hono.
Web authentication uses a host-only HttpOnly/Secure cookie on the frontend host;
Next forwards only that session cookie to HONO_INTERNAL_URL for private, uncached
GET requests. The public backend hostname remains available for native clients.
Local browser development can continue using http://localhost:4000 because the
frontend and API share the localhost cookie host. Configure HONO_INTERNAL_URL
in frontend/.env.local if the local API is reachable at a different origin.

Per-page server guards preserve complete login return URLs and enforce role and
password-change navigation. Hono validates every operation independently. Session
reads deduplicate within each RSC request. Explicit generated DTO contracts
validate and project initial data before it becomes client props. After changing
frontend/lib/types transport models, run pnpm --dir frontend contracts:generate;
the production build checks that the generated contracts are current.

Dashboard, audit, and profile presentation, directory row readouts, and task
briefs render on the server. Forms, notifications, geolocation/maps, editors,
export controls, and the existing bookshelves remain interactive client islands.
Read pages work without JavaScript; navigation transitions retain existing content
rather than replacing it with a streaming-only skeleton.

Dashboard, grading, tasks, and leave use backend filtering, counts, and pagination.
Recipient search and delegated children have bounded endpoints that reach beyond
the first page. Attendance uses a separate map collection capped at 100 matching
GPS check-ins and shows a limit notice when needed; history paging does not remove
pins. Check-in pins are distinct from the mobile live-location feature.

Employee activation displays the backend-generated credential and expiry in an
ephemeral administrator dialog. Credentials are cleared when it closes. Automatic
grades are labeled provisional until reviewed, and finalized ranking winners come
from backend metadata. No default registration password is offered.

TanStack Query handles interactive reads and background-job polling. Accepted jobs
return promptly and remain resumable by an account-scoped nonsecret job ID. Full
CSV exports stream from Hono when ready; PDF code loads on demand and exports only
loaded rows. Successful mutations refresh the server-rendered view without
resetting unrelated form or bookshelf state.

Report drafts/outbox entries stay scoped to the account and original office date.
The backend rejects stale-date submissions; the UI preserves prior-date work for
supervisor resolution. Storage failures are explicit, synchronization coordinates
across tabs with Web Locks, and an old acknowledgement cannot erase a newer draft.
Browsers without Web Locks keep drafts and support manual submission rather than
claiming safe automatic synchronization. Query caches are not persisted, and
signing out clears the browser query cache.

See [Frontend hardening](docs/FRONTEND_HARDENING_2026-12-06.md) for the implementation and verification
record, including the public-domain routing and security boundaries.

Inactive accounts and accounts with a required password change cannot use
business or privileged API routes. Session discovery and password change remain
available to active accounts with temporary passwords. Password changes rotate
the current session cookie and revoke earlier sessions.

## Super Admin role

Super Admins oversee employees and manage the organization. They do not clock in
or out, submit daily reports, request personal leave, or complete assigned staff
tasks. Their operational screens show staff records and approval queues. Hono
rejects personal attendance, report, and leave submissions from this role, and
excludes administrators from staff compliance counts, grading, shift assignments,
and report reminders. Supervisors and employees retain their staff workflows.

## Commands

| Command                                           | Action                                                 |
| ------------------------------------------------- | ------------------------------------------------------ |
| `pnpm install:all`                                | Install both applications from their lockfiles         |
| `pnpm dev` / `pnpm dev:frontend`                  | Start the frontend on port 3000                        |
| `pnpm dev:backend`                                | Start the API on port 4000                             |
| `pnpm build`                                      | Build both applications                                |
| `pnpm build:frontend` / `pnpm build:backend`      | Build one application                                  |
| `pnpm start` / `pnpm start:backend`               | Start a built application                              |
| `pnpm typecheck`                                  | Check both applications                                |
| `pnpm lint`                                       | Lint the frontend                                      |
| `pnpm --dir frontend test`                        | Run frontend request and contract tests                |
| `pnpm --dir frontend test:e2e`                    | Run browser integration tests against running services |
| `pnpm db:push` / `pnpm db:seed` / `pnpm db:demo`  | Run backend PostgreSQL commands                        |
| `pnpm api:up` / `pnpm api:down` / `pnpm api:logs` | Manage local API services                              |
| `pnpm docker:up` / `pnpm docker:down`             | Manage the full Docker stack                           |

Run shadcn and other frontend component tooling from `frontend/`.

The production build uses Next.js's supported Webpack builder to avoid the
Turbopack tracing failure observed with the installed Next.js version. Development
continues to use Turbopack.

Browser tests require `TEST_LOGIN_EMAIL` and `TEST_LOGIN_PASSWORD`; supervisor
and employee authorization cases use local demo accounts created by
`pnpm api:seed`. Optionally set `TEST_FRONTEND_URL`. Install Chromium once with
`pnpm --dir frontend exec playwright install chromium`. Browser tests sign in
and read module pages; use a development database.

## Production Docker deployment

Both hostnames can run on the same server and public IP:

| Public hostname                | Internal service                         |
| ------------------------------ | ---------------------------------------- |
| `darfoundation.online`         | Next.js frontend on port 3000            |
| `backend.darfoundation.online` | Hono API and authentication on port 4000 |

### Deploy with Coolify

Use the dedicated `compose.coolify.yml` when Coolify manages the server's
reverse proxy. Do not select the root `docker-compose.yml` (local development)
or `compose.production.yml` (the latter starts its own TLS Caddy proxy on ports
80 and 443). In the Coolify Git repository resource, choose the **Docker
Compose** build pack, keep the base directory at `/`, and set **Docker Compose
Location** to `compose.coolify.yml`.

`compose.coolify.yml` includes a lightweight internal HTTP `gateway` service on
port `8080` (`deploy/Caddyfile.coolify`) that forwards `/api/*` intact to
`api:4000` (with 16 MB upload support and without stripping `/api`) and all
other traffic to `web:3000`. In Coolify's **Domains** settings, assign your
single HTTPS domain (for example `https://darfoundation.online:8080`) **only**
to the `gateway` service. Leave `web`, `api`, `worker`, `postgres`, and `redis`
private with no public domains or ports.

Set the required production environment variables in Coolify's **Environment
Variables** tab (enable **Available at Buildtime** for `APP_URL`):

- `APP_URL` — exact HTTPS origin with no trailing slash (for example `https://darfoundation.online`)
- `POSTGRES_USER` (defaults to `dar_foundation`), `POSTGRES_DB` (defaults to `dar_foundation`), `POSTGRES_PASSWORD`
- `BETTER_AUTH_SECRET` (at least 32 random hex chars)
- `CRON_SECRET` (at least 32 random hex chars)
- `SEED_ADMIN_EMAIL` (defaults to `habib@darfoundation.online`) and `SEED_ADMIN_PASSWORD` (at least 12 characters)

On every deploy, the one-shot `migrate` service (`exclude_from_hc: true`,
`restart: "no"`) runs Drizzle migrations and then runs the idempotent
`bootstrap-admin.js` script. On a fresh database, it creates only the initial
`super_admin` account and `Administration` department with no demo data. On
subsequent deploys, it detects the existing administrator and exits cleanly
without modifying credentials (you may remove `SEED_ADMIN_PASSWORD` from
Coolify after the first successful deployment). Never enable the development
demo seed in production.

`compose.production.yml` provides two mutually exclusive modes. The `combined`
profile runs Next.js, Hono, the worker, and Caddy in **one application container** using
Supervisor. PostgreSQL and Redis remain separate services with persistent volumes.
The `separate` profile runs frontend, backend, worker, and Caddy in separate containers,
allowing frontend, API, and worker replicas to scale independently. Use separate mode when
that independence is important; combined mode shares its application lifecycle
and container security boundary.

The combined image follows Docker's documented
[Supervisor approach for multiple processes](https://docs.docker.com/engine/containers/multi-service_container/).
Caddy provides [automatic HTTPS](https://caddyserver.com/docs/automatic-https)
for the configured public hostnames.

### Configure the server

Use a server with Docker Engine and the Docker Compose v2 plugin. Point DNS A
records for **both** hostnames to that server; configure AAAA records only if
IPv6 reaches it too. Allow inbound TCP ports 80 and 443, and optionally UDP 443
for HTTP/3. Caddy manages HTTPS certificates and HTTP redirects. Another service
must not already occupy these ports. If a hosting platform already terminates
TLS, adapt its routing instead of starting a second public listener.

```bash
cp .env.production.example .env.production
openssl rand -hex 32
```

Edit `.env.production`: generate a **different** value for `POSTGRES_PASSWORD`,
`BETTER_AUTH_SECRET`, and `CRON_SECRET`; set `ACME_EMAIL` and the initial
administrator email/password. Use a random administrator password of at least
12 characters. Keep the file private (`chmod 600 .env.production`). PostgreSQL
passwords generated as hex avoid URL escaping issues in `DATABASE_URL`.

The default URLs already match the requested domains. `FRONTEND_URL` and
`HONO_PUBLIC_URL` must be exact HTTPS origins without a trailing slash or path.
The frontend origin is embedded as NEXT_PUBLIC_API_URL at **build time**; rebuild
when FRONTEND_URL changes. HONO_PUBLIC_URL remains the native API/auth origin.
HONO_INTERNAL_URL is nonpublic and supplied per profile (loopback in combined;
http://api:4000 in separate). Next.js receives no database or signing secrets.
The combined launcher strips backend secrets and uses a separate frontend UID;
separate mode provides container-level isolation. Caddy omits credential headers,
including the native bearer response header, from access logs.

Existing web cookies issued directly on the backend hostname do not authenticate
frontend SSR. Plan a fresh web sign-in when migrating to this routing; revoke old
web sessions as part of an existing-user rollout. Native clients keep their
independent signed bearer flow.

### Start one application container

```bash
pnpm prod:config
pnpm prod:up
pnpm prod:bootstrap
pnpm prod:logs
```

The migration job completes before Hono starts. Bootstrap creates one Super
Admin and no demo users. Repeating it preserves existing administrator records
and passwords. After successful login, remove the bootstrap password from the
environment file. Database, Redis, and TLS certificate data persist across
container restarts and image replacements.

### Run separately and scale

Select **one** profile at a time. To change modes, stop the running deployment
without removing volumes, then start the other mode:

```bash
pnpm prod:down
pnpm prod:up:separate
```

To run two frontend and two API replicas on the same host:

```bash
docker compose --env-file .env.production -f compose.production.yml --profile separate up -d --scale api=2 --scale web=2 --scale worker=2
```

Caddy resolves the service replicas through Docker DNS and distributes requests.
Sessions and query-cache invalidations use shared Redis; production disables
process-local session and query-cache shortcuts to avoid stale data across API
replicas. `DB_POOL_MAX` defaults to 10 **per API replica**; keep the total within
PostgreSQL's connection budget. Workers use `WORKER_DB_POOL_MAX` connections each
(default 4), including the worker inside the combined container. Budget API,
worker, migration, and monitoring connections together. PostgreSQL, Redis, and the proxy still run on one
host: more application replicas do not provide database or host failover.

### Migrations, updates, and data

Commit generated SQL migrations and their `backend/drizzle/meta` journal. For
future schema changes, run `pnpm --dir backend db:generate`, review the SQL, and
rebuild/deploy. Avoid schema `push` and demo seeding in production.

The checked-in initial migration targets a **new database**. For an existing
database created with schema push, take a backup first, then establish its
migration history using the verified baseline command:

```bash
BASELINE_EXISTING_DATABASE=true pnpm db:baseline
pnpm db:migrate
```

For local Docker, use `pnpm api:baseline` followed by `pnpm api:migrate`.
The baseline builds temporary copies of the initial schema and compares actual
columns, defaults, constraints, and indexes. It writes migration history only if
they match, preserves application records, and refuses schema drift. Resolve a
reported mismatch through reviewed SQL; do not force the baseline or drop data.
Migration `0001` adds queue, export, and idempotency tables. Production uses its
own project and volumes, so it does not automatically import local data.

For an update, back up PostgreSQL, choose an `IMAGE_TAG`, then run `pnpm prod:up`
or `pnpm prod:up:separate`. Migrations run before the updated API starts. Use
backward-compatible migrations because existing containers may serve requests
while migrations execute. Compose does not provide rolling deployment guarantees.
An image rollback does not undo database migrations.

`pnpm prod:down` preserves volumes. Never add `--volumes` when stopping a real
deployment unless intentionally deleting its data. Maintain off-host PostgreSQL
backups and test restores; Redis persistence and Caddy certificate volumes also
need to survive server replacement. Configure uploads separately using the
optional UploadThing settings. The worker schedules automation every five minutes.
An external scheduler can additionally enqueue `POST /api/v1/cron/automation`
with `Authorization: Bearer <CRON_SECRET>`; the response is HTTP 202 with a job ID.

Only Caddy publishes production ports. PostgreSQL and Redis use a private
network. Node processes run without root privileges, application filesystems are
read-only, health checks cover each process, and logs rotate. Supervisor restarts
failed application processes in combined mode and stops the container on a fatal
startup failure. Health status reports failures; Docker's restart policy applies
to exited containers, not merely unhealthy ones.

### Verify Docker locally

```bash
pnpm docker:test
```

This builds both modes, creates an isolated project and fresh test volumes, and
checks HTTPS hostname routing, secure login cookies, frontend process recovery,
administrator bootstrap idempotence, migrations, cache invalidation, session
revocation, and two frontend/API replicas. It uses local test certificates and
ports 18080/18443, then removes its own containers and volumes. It does not touch
the development database. Install Playwright Chromium first using
`pnpm --dir frontend exec playwright install chromium`. Override
`DOCKER_TEST_HTTP_PORT` and `DOCKER_TEST_HTTPS_PORT` if those ports are occupied.

The Docker suite also runs database integration tests against a disposable
database whose name ends in `_test`. It verifies schema drift detection, write
rollback, concurrent checkout and leave reviews, duplicate request replay,
301-person grading, manual overrides, export ownership, expired worker leases,
password rotation, session revocation, and concurrent reads. It refuses to run
these fixture writes against a normal application database. This is a correctness
and concurrency smoke test, not a production capacity estimate.

## Backend operations and API contracts

Create requests for employees, departments, leave, tasks, and grades accept an
`Idempotency-Key` header (8–128 letters, numbers, underscores, or hyphens). Reuse
the same key and JSON payload when retrying a request. The business writes and
encrypted replay response commit in one database transaction. A changed payload
with the same key returns 409. Replay protection lasts 24 hours. The frontend
reuses its key for one automatic network retry; API clients must retain their own
keys until they receive a definite response.

Bulk recalculation, manual archive generation, analytics exports, and automation
return HTTP 202 with a job ID. Poll `GET /api/v1/jobs/:id`; successful jobs expose
their result. Jobs belong to the requesting account; Super Admin can inspect job
status, while export downloads require the owning account and its original role.
The worker checks current account permissions before processing privileged work.
Jobs retry up to five times with backoff. Abandoned leases can be reclaimed, and
old workers cannot overwrite a replacement worker's result. Jobs, including CSV
artifacts, expire after seven days. A failed job can be submitted again through
the original action after correcting its cause; inspect worker logs using its ID.

CSV generation reads bounded batches and stores bounded parts in PostgreSQL;
downloads stream those parts. Export jobs are capped at 500,000 records. For
larger reporting workloads, move artifacts to object storage and use a reporting
replica based on measured load. Existing date and employee/date indexes support
these queries; review `EXPLAIN (ANALYZE, BUFFERS)` on representative production
data before introducing additional indexes.

Every API response includes `X-Request-ID`. Structured logs record route,
duration, status, job ID, retries, and failures. Request logs exclude bodies,
and HTTP error logs omit SQL parameters. `GET /metrics` requires `Authorization: Bearer <CRON_SECRET>` and
exposes Prometheus request/latency metrics, database connection counts, queue
states, process memory, and pool limits. Scrape each API replica rather than
treating one replica's process counters as totals for the whole deployment.

An IP limiter runs before session/database hydration. The ingress allowance is
configurable with `INGRESS_RATE_LIMIT` (default 6,000 requests per IP per minute)
to accommodate shared office networks; login has a stricter early limit.
Production rejects untrusted browser write origins. Redis failures stop ingress
with 503 rather than bypassing its limiter. `TRUST_PROXY=true` is set only in the
production deployment behind Caddy, which replaces forwarded client-IP headers.
Keep direct API ports private when using that setting. Direct local development
uses the socket address. Session context uses one joined application query;
database statements have a 30-second timeout and idle transactions a 60-second
timeout.

Relevant implementation references: [Drizzle transactions](https://orm.drizzle.team/docs/transactions),
[PostgreSQL row locking](https://www.postgresql.org/docs/17/sql-select.html#SQL-FOR-UPDATE-SHARE),
and [Hono request testing](https://hono.dev/docs/guides/testing).

## Native Android location integration

The Hono mobile API supports signed bearer login, own profile/attendance bootstrap, explicit office-time location sessions, retry-safe batches and Super Admin GeoJSON reads. See [API contract](docs/MOBILE_LOCATION_API.md) and the [native Android build prompt](ANDROID_APP_PROMPT.md). Apply migrations and run the worker before enabling clients. The Android app itself is a separate implementation task.

Backend hardening, deployment steps, changed account/session behavior, and the audit remediation map are documented in [Backend hardening — 6 December 2026](docs/BACKEND_HARDENING_2026-12-06.md).
