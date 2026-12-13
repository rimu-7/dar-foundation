import { and, eq, gt } from "drizzle-orm"
import { Hono } from "hono"
import { db, backgroundJobs, jobArtifacts } from "../db/index.js"
import {
  type AppBindings,
  hasAdminAccess,
  requireAuth,
} from "../middleware/auth.js"
import { exportScopeSignature } from "../lib/analytics-export.js"
import { publicJob } from "../lib/jobs.js"
import { hasOperationsSecret } from "../middleware/observability.js"

export const jobRoutes = new Hono<AppBindings>()
jobRoutes.use("*", async (c, next) => {
  if (hasOperationsSecret(c.req.header("authorization"))) return next()
  return requireAuth()(c, next)
})
jobRoutes.get("/:id", async (c) => {
  const [job] = await db
    .select()
    .from(backgroundJobs)
    .where(eq(backgroundJobs.id, c.req.param("id")))
    .limit(1)
  const session = c.get("sessionContext")
  if (
    !job ||
    (!hasOperationsSecret(c.req.header("authorization")) &&
      job.requestedBy !== session?.user.id &&
      !hasAdminAccess(session))
  )
    return c.json({ error: "Job not found" }, 404)
  c.header("Cache-Control", "no-store")
  return c.json({ job: publicJob(job) })
})
jobRoutes.get("/:id/download", requireAuth(), async (c) => {
  const session = c.get("sessionContext")!
  const [job] = await db
    .select()
    .from(backgroundJobs)
    .where(eq(backgroundJobs.id, c.req.param("id")))
    .limit(1)
  if (
    !job ||
    job.requestedBy !== session.user.id ||
    job.kind !== "analytics_export"
  )
    return c.json({ error: "Export not found" }, 404)
  if (job.status !== "succeeded" || !job.result)
    return c.json({ error: "Export is not ready" }, 409)
  if (job.result.role !== session.user.role)
    return c.json(
      { error: "Account permissions changed; generate a new export" },
      403
    )
  if (
    session.user.role === "supervisor" &&
    job.result.scopeSignature !== (await exportScopeSignature(session.user.id))
  )
    return c.json({ error: "Your team changed; generate a new export." }, 403)
  const generation = String(job.result.generation)
  let cursor = -1
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const parts = await db
          .select()
          .from(jobArtifacts)
          .where(
            and(
              eq(jobArtifacts.jobId, job.id),
              eq(jobArtifacts.generation, generation),
              gt(jobArtifacts.part, cursor)
            )
          )
          .orderBy(jobArtifacts.part)
          .limit(4)
        if (!parts.length) {
          controller.close()
          return
        }
        for (const part of parts) {
          cursor = part.part
          controller.enqueue(new TextEncoder().encode(part.content))
        }
      } catch (error) {
        controller.error(error)
      }
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${String(job.result.filename).replaceAll(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  })
})
