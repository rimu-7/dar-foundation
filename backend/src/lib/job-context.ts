import { AsyncLocalStorage } from "node:async_hooks"
import { and, eq, gt, sql } from "drizzle-orm"
import {
  backgroundJobs,
  employeeProfiles,
  user,
  type DatabaseTransaction,
} from "../db/index.js"
import type { Job } from "./jobs.js"
const context = new AsyncLocalStorage<{
  job: Job
  signal: AbortSignal
  actorRole?: string
}>()
export const runJobContext = <T>(
  job: Job,
  signal: AbortSignal,
  fn: () => Promise<T>
) => context.run({ job, signal }, fn)
export function authorizeJobActor(role: string) {
  const current = context.getStore()
  if (current) current.actorRole = role
}
export function assertJobRunning() {
  context.getStore()?.signal.throwIfAborted()
}
export async function assertJobLease(tx: DatabaseTransaction) {
  const current = context.getStore()
  if (!current) return
  current.signal.throwIfAborted()
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${"job-fence:" + current.job.id},0))`
  )
  const [owned] = await tx
    .select({ id: backgroundJobs.id })
    .from(backgroundJobs)
    .where(
      and(
        eq(backgroundJobs.id, current.job.id),
        eq(backgroundJobs.leaseToken, current.job.leaseToken!),
        eq(backgroundJobs.status, "running"),
        gt(backgroundJobs.leaseUntil, new Date())
      )
    )
    .limit(1)
  if (!owned) throw new Error("Job lease lost; refusing side effects")
  if (current.job.requestedBy && current.actorRole) {
    const [actor] = await tx
      .select({
        role: user.role,
        banned: user.banned,
        mustChange: user.mustChangePassword,
        active: employeeProfiles.isActive,
      })
      .from(user)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, user.id))
      .where(eq(user.id, current.job.requestedBy))
      .limit(1)
      .for("share")
    if (
      !actor ||
      actor.banned ||
      actor.mustChange ||
      !actor.active ||
      actor.role !== current.actorRole
    )
      throw new Error("Requesting account authorization changed during job")
  }
}
