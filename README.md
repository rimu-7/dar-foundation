# Dar Charity Foundation — Management Portal

Clean, separated Alpine Docker workspace with three independent stacks:

- `backend/` — Hono API + Background Worker + PostgreSQL 17 Alpine + Redis 7 Alpine (`node:22-alpine`)
- `frontend/` — Next.js standalone web portal (`node:22-alpine`)
- `nginx/` — Production Nginx edge proxy (`nginx:1.27-alpine`: Reverse Proxy, Keepalive Load Balancer, TLS Termination, Static Asset HTTP Cache, and Unbuffered SSE)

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

### Start Frontend (`http://localhost:3000`)

```bash
cd frontend
cp .env.example .env
docker compose up --build -d
```

- Portal: `http://localhost:3000/login`
- Browser requests go to `http://localhost:4000`; Next.js Server Components call `http://host.docker.internal:4000`.

---

## 2. Production Deployment on Contabo (Cloudflare → Docker Nginx → Docker App)

1. Point Cloudflare DNS (`@`, `www`, `api` → your server IP, **Orange Cloud / Proxied**, SSL/TLS mode **`Full (strict)`**).
2. Save your Cloudflare Origin Certificate + Private Key on the server at:
   - `/etc/ssl/cloudflare/origin.pem` (`chmod 644`)
   - `/etc/ssl/cloudflare/origin.key` (`chmod 600`)
3. Stop any host Nginx/proxy on ports `80`/`443` (`sudo systemctl disable --now nginx 2>/dev/null || true`).
4. Start all three stacks:

```bash
# Backend
cd ~/dar-foundation/backend && docker compose up --build -d

# Frontend
cd ~/dar-foundation/frontend && docker compose up --build -d

# Nginx Edge Proxy (ports 80 & 443)
cd ~/dar-foundation/nginx && docker compose up --build -d
```

- Live Portal: `https://darcharityfoundation.com.de`
- Live API: `https://api.darcharityfoundation.com.de/health`
