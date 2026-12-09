import { Hono } from "hono"
import { enqueueJob, publicJob } from "../lib/jobs.js"
import { type AppBindings, requireCronOrAdmin } from "../middleware/auth.js"
export const cronRoutes = new Hono<AppBindings>()
for (const method of ["get", "post"] as const) {
  cronRoutes[method]("/automation", requireCronOrAdmin(), async (c) => {
    const job = await enqueueJob({
      kind: "automation",
      dedupeKey: "automation:manual",
      requestedBy: c.get("sessionContext")?.user.id ?? null,
      payload: { force: c.req.query("force") === "1" },
    })
    return c.json({ ok: true, job: publicJob(job) }, 202)
  })
}
