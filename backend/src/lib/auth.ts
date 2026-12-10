import { APIError } from "better-auth/api"
import { eq } from "drizzle-orm"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { admin } from "better-auth/plugins/admin"
import { bearer } from "better-auth/plugins/bearer"
import { db } from "../db/index.js"
import * as schema from "../db/schema.js"
import { logAudit } from "./audit.js"
import { allowedCorsOrigins, env } from "./env.js"
import { ac, AUTH_COOKIE_PREFIX, roles } from "./permissions.js"
import { authSecondaryStorage } from "./redis.js"

export const auth = betterAuth({
  appName: "Dar Charity Foundation",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [
    ...allowedCorsOrigins,
    ...(env.DEPLOYMENT_MODE === "local"
      ? [
          "https://*.trycloudflare.com",
          "https://attendance.darfoundation.online",
        ]
      : []),
  ],
  database: drizzleAdapter(db, {
    provider: "pg",
    transaction: true,
    schema,
  }),
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  secondaryStorage: authSecondaryStorage,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    storeSessionInDatabase: true,
    cookieCache: {
      enabled: false,
      maxAge: 60 * 15,
      strategy: "compact",
    },
  },
  rateLimit: {
    enabled: true,
    storage: "secondary-storage",
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 15,
      },
    },
  },
  advanced: {
    useSecureCookies: env.BETTER_AUTH_URL.startsWith("https://"),
    cookiePrefix: AUTH_COOKIE_PREFIX,
    ...(env.COOKIE_DOMAIN
      ? {
          crossSubDomainCookies: {
            enabled: true,
            domain: env.COOKIE_DOMAIN,
          },
        }
      : {}),
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for", "x-real-ip"],
    },
    defaultCookieAttributes: {
      sameSite: "lax",
      httpOnly: true,
      path: "/",
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (createdSession) => {
          const [person] = await db
            .select({
              mustChange: schema.user.mustChangePassword,
              expiresAt: schema.user.activationExpiresAt,
            })
            .from(schema.user)
            .where(eq(schema.user.id, createdSession.userId))
            .limit(1)
          if (
            person?.mustChange &&
            (!person.expiresAt || person.expiresAt <= new Date())
          )
            throw new APIError("FORBIDDEN", {
              message:
                "Activation expired. Ask an administrator for a new activation credential.",
            })
          return { data: createdSession }
        },
        after: async (createdSession) => {
          await logAudit({
            actorUserId: createdSession.userId,
            actorRole: "authenticated",
            action: "session.created",
            entityType: "session",
            entityId: createdSession.id,
            metadata: { ipAddress: createdSession.ipAddress ?? null },
            ipAddress: createdSession.ipAddress ?? null,
          })
        },
      },
      delete: {
        before: async (deletedSession) => {
          await logAudit({
            actorUserId: deletedSession.userId,
            actorRole: "authenticated",
            action: "session.revoked",
            entityType: "session",
            entityId: deletedSession.id,
          })
        },
      },
    },
  },
  plugins: [
    bearer({ requireSignature: true }),
    admin({
      ac,
      roles,
      defaultRole: "employee",
      adminRoles: ["super_admin"],
    }),
  ],
})

export type AuthSession = typeof auth.$Infer.Session
