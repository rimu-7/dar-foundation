# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN apk add --no-cache libc6-compat && corepack enable && corepack prepare pnpm@12.18.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=habib-backend-pnpm,target=/pnpm/store,sharing=locked pnpm install --frozen-lockfile

FROM deps AS builder
COPY tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY drizzle ./drizzle
RUN pnpm typecheck && pnpm build

# Explicit database jobs and local developer tools; never the API runtime image.
FROM builder AS tooling
ENV NODE_ENV=production
CMD ["node", "dist/db/migrate.js"]

FROM tooling AS test
COPY tests ./tests
COPY tsconfig.tests.json ./
RUN pnpm typecheck:tests && NODE_ENV=test DEPLOYMENT_MODE=local pnpm test
CMD ["pnpm", "test:integration"]

FROM base AS production-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=habib-backend-pnpm,target=/pnpm/store,sharing=locked pnpm install --prod --frozen-lockfile

FROM node:22-alpine AS runner
ENV NODE_ENV=production
ENV PORT=4000
WORKDIR /app
RUN apk add --no-cache libc6-compat wget && addgroup -S -g 1001 hono && adduser -S -u 1001 -G hono hono
COPY --from=production-deps --chown=hono:hono /app/node_modules ./node_modules
COPY --from=builder --chown=hono:hono /app/dist ./dist
COPY --chown=hono:hono package.json ./
USER hono
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/index.js"]
