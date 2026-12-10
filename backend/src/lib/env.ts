import "dotenv/config"
import { randomBytes } from "node:crypto"
import { z } from "zod"

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DEPLOYMENT_MODE: z
      .enum(["local", "production"])
      .default(process.env.NODE_ENV === "production" ? "production" : "local"),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),
    TRUST_PROXY: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    WORKER_POLL_MS: z.coerce.number().int().min(100).max(60000).default(1000),
    INGRESS_RATE_LIMIT: z.coerce
      .number()
      .int()
      .min(60)
      .max(1000000)
      .default(6000),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOCATION_MAX_POINTS_PER_DAY: z.coerce
      .number()
      .int()
      .min(100)
      .max(10000)
      .default(6000),
    LOCATION_RETENTION_DAYS: z.coerce
      .number()
      .int()
      .min(1)
      .max(365)
      .default(30),
    LOCATION_MAX_SESSION_HOURS: z.coerce
      .number()
      .int()
      .min(1)
      .max(24)
      .default(12),
    DATABASE_URL: z
      .string()
      .min(1)
      .default("postgresql://postgres:postgres@localhost:5432/dar_charity"),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    BETTER_AUTH_SECRET: z
      .string()
      .min(16, "BETTER_AUTH_SECRET must be at least 16 characters")
      .default(randomBytes(32).toString("hex")),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:4000"),
    FRONTEND_URL: z.string().url().default("http://localhost:3000"),
    COOKIE_DOMAIN: z
      .string()
      .optional()
      .transform((v) => v?.trim() || undefined),
    CORS_ORIGINS: z
      .string()
      .default("http://localhost:3000,http://127.0.0.1:3000"),
    CRON_SECRET: z.string().optional(),
    UPLOADTHING_TOKEN: z.string().optional(),
    UPLOADTHING_SECRET: z.string().optional(),
    UPLOADTHING_APP_ID: z.string().optional(),
    SEED_ADMIN_EMAIL: z.string().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
  })
  .superRefine((value, context) => {
    if (value.DEPLOYMENT_MODE !== "production") return
    if (!process.env.BETTER_AUTH_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "Production requires BETTER_AUTH_SECRET to be set explicitly.",
      })
    }
    if (
      value.BETTER_AUTH_SECRET.length < 32 ||
      /change|replace|placeholder/i.test(value.BETTER_AUTH_SECRET)
    ) {
      context.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message:
          "Production requires a random authentication secret of at least 32 characters.",
      })
    }
    for (const field of ["BETTER_AUTH_URL", "FRONTEND_URL"] as const) {
      const url = new URL(value[field])
      if (url.protocol !== "https:" || url.origin !== value[field]) {
        context.addIssue({
          code: "custom",
          path: [field],
          message:
            "Use an HTTPS origin without a path or trailing slash in production.",
        })
      }
    }
    for (const origin of value.CORS_ORIGINS.split(",").filter(Boolean)) {
      try {
        const url = new URL(origin.trim())
        if (
          url.protocol !== "https:" ||
          url.origin !== origin.trim() ||
          origin.includes("*")
        )
          throw new Error()
      } catch {
        context.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message: "Production CORS must list exact HTTPS origins.",
        })
      }
    }
  })

export const env = envSchema.parse(process.env)

export const allowedCorsOrigins = Array.from(
  new Set([
    env.FRONTEND_URL,
    env.BETTER_AUTH_URL,
    ...env.CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ])
)

/**
 * Checks whether an HTTP `Origin` matches an allowed origin entry,
 * supporting wildcard prefixes like `https://*.requestly.io` or `chrome-extension://*`.
 */
export function isOriginAllowed(origin: string): boolean {
  if (
    env.DEPLOYMENT_MODE !== "production" &&
    (origin.endsWith(".trycloudflare.com") ||
      origin === "https://attendance.darfoundation.online")
  ) {
    return true
  }

  for (const pattern of allowedCorsOrigins) {
    if (pattern === "*" || pattern === origin) {
      return true
    }
    if (pattern.includes("*")) {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, "[^/]*")
      if (new RegExp(`^${escaped}$`).test(origin)) {
        return true
      }
    }
  }

  return false
}
