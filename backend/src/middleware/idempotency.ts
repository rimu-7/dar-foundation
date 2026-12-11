import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto"
import type { Context, MiddlewareHandler } from "hono"
import { eq, sql } from "drizzle-orm"
import { db, requestIdempotency } from "../db/index.js"
import { env } from "../lib/env.js"
import type { AppBindings } from "./auth.js"
import { accountPolicyError, hasAdminAccess } from "./auth.js"
import { invalidateCacheTags } from "../lib/cache.js"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
const transactions = new WeakMap<Context, Transaction>()
export const requestDb = (c: Context): typeof db =>
  (transactions.get(c) as unknown as typeof db) ?? db
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex")
const encryptionKey = () =>
  createHash("sha256").update(`idempotency:${env.BETTER_AUTH_SECRET}`).digest()
function encrypt(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64")
}
function decrypt(value: string) {
  const bytes = Buffer.from(value, "base64"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      bytes.subarray(0, 12)
    )
  cipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final(),
  ]).toString()
}
class AbortMutation extends Error {
  constructor(readonly response: Response) {
    super("Mutation rejected")
  }
}

/** The business writes and replay record commit together, including after a lost response. */
export const idempotency: MiddlewareHandler<AppBindings> = async (c, next) => {
  const supplied = c.req.header("idempotency-key")
  const paths = [
    "/api/v1/employees",
    "/api/v1/departments",
    "/api/v1/leave",
    "/api/v1/tasks",
    "/api/v1/grading",
  ]
  if (!supplied || c.req.method !== "POST" || !paths.includes(c.req.path))
    return next()
  if (!/^[\w-]{8,128}$/.test(supplied))
    return c.json(
      {
        error:
          "Invalid Idempotency-Key (8–128 letters, numbers, underscores or hyphens).",
      },
      400
    )
  const actor = c.get("sessionContext")?.user.id
  if (!actor) return next()
  const session = c.get("sessionContext")!
  const failure = accountPolicyError(session)
  if (failure)
    return c.json({ error: failure.error, code: failure.code }, failure.status)
  const isAllowed = c.req.path.endsWith("/leave")
    ? session.user.role === "employee" || session.user.role === "supervisor"
    : c.req.path.endsWith("/tasks") || c.req.path.endsWith("/grading")
      ? session.user.role === "super_admin" || session.user.role === "supervisor"
      : hasAdminAccess(session)
  if (!isAllowed) return c.json({ error: "Forbidden" }, 403)
  const key = digest(`${actor}:${c.req.method}:${c.req.path}:${supplied}`)
  const requestHash = digest(await c.req.raw.clone().text())
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL lock_timeout = '5s'`)
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
      )
      const [existing] = await tx
        .select()
        .from(requestIdempotency)
        .where(eq(requestIdempotency.key, key))
      if (existing && existing.expiresAt > new Date()) {
        if (existing.requestHash !== requestHash)
          throw new AbortMutation(
            c.json(
              {
                error:
                  "Idempotency-Key was already used with a different payload.",
              },
              409
            )
          )
        c.res = new Response(decrypt(existing.response), {
          status: existing.status,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Replayed": "true",
          },
        })
        return
      }
      transactions.set(c, tx)
      await next()
      if (c.res.status >= 400) throw new AbortMutation(c.res)
      const response = encrypt(await c.res.clone().text())
      await tx
        .insert(requestIdempotency)
        .values({
          key,
          requestHash,
          response,
          status: c.res.status,
          expiresAt: new Date(Date.now() + 86400000),
        })
        .onConflictDoUpdate({
          target: requestIdempotency.key,
          set: {
            requestHash,
            response,
            status: c.res.status,
            expiresAt: new Date(Date.now() + 86400000),
          },
        })
    })
    await invalidateCacheTags(
      "employees",
      "departments",
      "leave",
      "tasks",
      "notifications",
      "audit",
      "grades",
      "reports",
      "rankings"
    )
  } catch (error) {
    if (error instanceof AbortMutation) {
      c.res = error.response
      return
    }
    const code =
      (error as { cause?: { code?: string }; code?: string })?.cause?.code ??
      (error as { code?: string })?.code
    if (code === "55P03")
      return c.json(
        {
          error:
            "Matching request is still processing; retry with the same Idempotency-Key.",
        },
        409
      )
    throw error
  } finally {
    transactions.delete(c)
  }
}
