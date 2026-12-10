# Dar Charity Foundation — Management Portal

Clean, separated Alpine Docker workspace with two independent services:

- `backend/` — Hono API + Background Worker + PostgreSQL 17 Alpine + Redis 7 Alpine (`node:22-alpine`)
- `frontend/` — Next.js standalone web portal (`node:22-alpine`)

Both run completely separately in local Docker and deploy as two independent resources in Coolify.

---

## 1. Run Locally with Docker

### Start Backend (`http://localhost:4000`)

```bash
cd backend
cp .env.example .env
docker compose up --build -d
```

- Health check: `http://localhost:4000/health`
- Runs Drizzle migrations + idempotent admin bootstrap automatically (creates only the single `super_admin` account, no demo data).
- Stop with `docker compose down` (add `-v` to reset local database/Redis volumes).

### Start Frontend (`http://localhost:3000`)

```bash
cd frontend
cp .env.example .env
docker compose up --build -d
```

- Portal: `http://localhost:3000/login`
- Browser requests go to `http://localhost:4000`; Next.js Server Components call `http://host.docker.internal:4000`.
- Stop with `docker compose down`.

---

## 2. Deploy to Production (Coolify + Contabo)

Point two DNS `A` records to your Contabo server IP:
- `darcharityfoundation.com.de`
- `api.darcharityfoundation.com.de`

### Coolify Resource 1 — Backend

- **Repository:** this repo (`main`)
- **Build Pack:** Docker Compose
- **Base Directory:** `/backend`
- **Docker Compose Location:** `compose.coolify.yml`
- **Domains:** assign `https://api.darcharityfoundation.com.de:4000` **only** to the `api` service (leave `postgres`, `redis`, `worker`, `migrate` private)
- **Environment Variables:**
  - `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD`
  - `BETTER_AUTH_SECRET` (32+ random hex chars)
  - `CRON_SECRET` (32+ random hex chars)
  - `BETTER_AUTH_URL=https://api.darcharityfoundation.com.de`
  - `FRONTEND_URL=https://darcharityfoundation.com.de`
  - `CORS_ORIGINS=https://darcharityfoundation.com.de`
  - `COOKIE_DOMAIN=.darcharityfoundation.com.de`
  - `SEED_ADMIN_EMAIL=habib@darcharityfoundation.com.de`
  - `SEED_ADMIN_PASSWORD=<strong-password>`

On first deploy, `migrate` (`exclude_from_hc: true`, `restart: "no"`) applies all migrations and creates only the initial `super_admin` account. On subsequent deploys it leaves existing accounts unchanged.

### Coolify Resource 2 — Frontend

- **Repository:** this repo (`main`)
- **Build Pack:** Dockerfile
- **Base Directory:** `/frontend`
- **Dockerfile Location:** `Dockerfile`
- **Port:** `3000`
- **Domain:** `https://darcharityfoundation.com.de`
- **Environment Variables:**
  - `NEXT_PUBLIC_API_URL=https://api.darcharityfoundation.com.de` *(enable **Available at Buildtime**)*
  - `HONO_INTERNAL_URL=https://api.darcharityfoundation.com.de`
