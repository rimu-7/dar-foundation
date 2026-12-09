import { transactionContext } from "./transaction-context.js"
import { randomUUID } from "node:crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { db, backgroundJobs } from "../db/index.js"

export type JobKind =
  | "grading"
  | "automation"
  | "archive"
  | "analytics_export"
  | "grade_employee"
  | "asset_cleanup"
export type Job = typeof backgroundJobs.$inferSelect
export async function enqueueJob(input: {
  kind: JobKind
  dedupeKey: string
  requestedBy?: string | null
  payload: Record<string, unknown>
  once?: boolean
}) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.dedupeKey}, 0))`
    )
    const [active] = await tx
      .select()
      .from(backgroundJobs)
      .where(
        and(
          eq(backgroundJobs.dedupeKey, input.dedupeKey),
          input.once
            ? undefined
            : inArray(backgroundJobs.status, ["pending", "running"])
        )
      )
      .limit(1)
    if (active) return active
    const { once, ...values } = input
    const [created] = await tx
      .insert(backgroundJobs)
      .values({ id: randomUUID(), ...values })
      .returning()
    return created!
  })
}

export async function claimJob(kind?: JobKind): Promise<Job | null> {
  return db.transaction(async (tx) => {
    const candidates = await tx
      .select()
      .from(backgroundJobs)
      .where(
        sql`
      ((${backgroundJobs.status} = 'pending' AND ${backgroundJobs.availableAt} <= now())
      OR (${backgroundJobs.status} = 'running' AND ${backgroundJobs.leaseUntil} < now()))
      ${kind ? sql`AND ${backgroundJobs.kind} = ${kind}` : sql``}
    `
      )
      .orderBy(backgroundJobs.availableAt, backgroundJobs.id)
      .limit(10)
      .for("update", { skipLocked: true })
    // Apply the advisory fence only after LIMIT. A volatile lock predicate before
    // sorting can otherwise lock the entire queue and exhaust PostgreSQL locks.
    for (const candidate of candidates) {
      const [fence] = await tx.execute(
        sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${"job-fence:" + candidate.id},0)) AS acquired`
      )
      if (!fence?.acquired) continue
      if (candidate.attempts >= candidate.maxAttempts) {
        await tx
          .update(backgroundJobs)
          .set({
            status: "failed",
            completedAt: sql`now()`,
            leaseUntil: null,
            lastError: "Worker lease expired after maximum attempts",
          })
          .where(eq(backgroundJobs.id, candidate.id))
        continue
      }
      const [claimed] = await tx
        .update(backgroundJobs)
        .set({
          status: "running",
          attempts: candidate.attempts + 1,
          leaseUntil: sql`now() + interval '60 seconds'`,
          leaseToken: randomUUID(),
          lastError: null,
        })
        .where(eq(backgroundJobs.id, candidate.id))
        .returning()
      return claimed!
    }
    return null
  })
}

export async function renewLease(job: Job) {
  const rows = await db
    .update(backgroundJobs)
    .set({ leaseUntil: sql`now() + interval '60 seconds'` })
    .where(
      and(
        eq(backgroundJobs.id, job.id),
        eq(backgroundJobs.leaseToken, job.leaseToken!),
        eq(backgroundJobs.status, "running"),
        sql`${backgroundJobs.leaseUntil} > now()`
      )
    )
    .returning({ id: backgroundJobs.id })
  if (!rows.length) throw new Error("Worker lease lost")
}
export async function finishJob(job: Job, result: Record<string, unknown>) {
  return db
    .update(backgroundJobs)
    .set({
      status: "succeeded",
      result,
      completedAt: new Date(),
      leaseUntil: null,
    })
    .where(
      and(
        eq(backgroundJobs.id, job.id),
        eq(backgroundJobs.leaseToken, job.leaseToken!),
        eq(backgroundJobs.status, "running")
      )
    )
    .returning({ id: backgroundJobs.id })
}
export async function failJob(job: Job, error: unknown) {
  const exhausted = job.attempts >= job.maxAttempts
  await db
    .update(backgroundJobs)
    .set({
      status: exhausted ? "failed" : "pending",
      lastError:
        error instanceof Error ? error.message.slice(0, 2000) : "Job failed",
      availableAt: new Date(
        Date.now() + Math.min(300000, 5000 * 2 ** (job.attempts - 1))
      ),
      completedAt: exhausted ? new Date() : null,
      leaseUntil: null,
    })
    .where(
      and(
        eq(backgroundJobs.id, job.id),
        eq(backgroundJobs.leaseToken, job.leaseToken!),
        eq(backgroundJobs.status, "running")
      )
    )
}

export const publicJob = (job: Job) => ({
  id: job.id,
  kind: job.kind,
  status: job.status,
  attempts: job.attempts,
  createdAt: job.createdAt.toISOString(),
  completedAt: job.completedAt?.toISOString() ?? null,
  result: job.status === "succeeded" ? job.result : null,
  error:
    job.status === "failed"
      ? "Job failed after retries. Contact an administrator with this job ID."
      : null,
})

/** One durable event per source mutation. Pending/running deduplication must not lose later edits. */
export async function enqueueEmployeeGrade(
  employeeId: string,
  evaluationDate: string
) {
  const tx = transactionContext.getStore()
  if (!tx)
    throw new Error("Grade events must commit with their source mutation")
  await tx.insert(backgroundJobs).values({
    id: randomUUID(),
    kind: "grade_employee",
    dedupeKey: `grade-event:${randomUUID()}`,
    payload: { employeeId, evaluationDate },
  })
}
