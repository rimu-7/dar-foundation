# syntax=docker/dockerfile:1
FROM caddy:2-alpine AS caddy

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN apk add --no-cache libc6-compat && corepack enable && corepack prepare pnpm@12.18.0 --activate

FROM base AS backend-builder
WORKDIR /build/backend
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=habib-backend-pnpm,target=/pnpm/store,sharing=locked pnpm install --frozen-lockfile
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN pnpm typecheck && pnpm build

FROM base AS backend-deps
WORKDIR /build/backend
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=habib-backend-pnpm,target=/pnpm/store,sharing=locked pnpm install --prod --frozen-lockfile

FROM base AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=habib-frontend-pnpm,target=/pnpm/store,sharing=locked pnpm install --frozen-lockfile
COPY frontend ./
ARG NEXT_PUBLIC_API_URL=https://darfoundation.online
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# One application container: supervisor owns the lifecycle of the proxy and both apps.
FROM node:22-alpine AS runner
ENV NODE_ENV=production
ENV WORKER_DB_POOL_MAX=4
ENV NEXT_TELEMETRY_DISABLED=1
ENV XDG_DATA_HOME=/data
ENV XDG_CONFIG_HOME=/config
WORKDIR /app
RUN apk add --no-cache libc6-compat ca-certificates supervisor wget && addgroup -S -g 1001 app && adduser -S -u 1001 -G app app && addgroup -S -g 1002 web && adduser -S -u 1002 -G web web
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=backend-deps --chown=app:app /build/backend/node_modules ./backend/node_modules
COPY --from=backend-builder --chown=app:app /build/backend/dist ./backend/dist
COPY --chown=app:app backend/package.json ./backend/package.json
COPY --from=frontend-builder --chown=web:web /build/frontend/.next/standalone ./frontend
COPY --from=frontend-builder --chown=web:web /build/frontend/.next/static ./frontend/.next/static
COPY --from=frontend-builder --chown=web:web /build/frontend/public ./frontend/public
COPY deploy/Caddyfile.combined /etc/caddy/Caddyfile
COPY deploy/combined/supervisord.conf /etc/supervisord.conf
COPY deploy/combined/exit-on-fatal.py /usr/local/bin/exit-on-fatal.py
COPY deploy/combined/start-frontend.py /usr/local/bin/start-frontend.py
COPY deploy/combined/healthcheck.mjs /usr/local/bin/healthcheck.mjs
RUN mkdir -p /data /config /app/frontend/.next/cache && chown -R web:web /app/frontend/.next/cache
EXPOSE 80 443 443/udp
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=8s --start-period=30s --retries=4 CMD node /usr/local/bin/healthcheck.mjs
CMD ["supervisord", "-c", "/etc/supervisord.conf"]
