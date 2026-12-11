import {
  authorizeJobActor,
  assertJobLease,
  assertJobRunning,
} from "./job-context.js"
import { eq, sql } from "drizzle-orm"
import { db, jobArtifacts, user, employeeProfiles } from "../db/index.js"
import type { Job } from "./jobs.js"
import {
  getEatDateString,
  getEatMonthRange,
  getEatWeekRange,
} from "./timezone.js"

export function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value)
  // Quoting alone does not protect spreadsheet readers from formula injection.
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text
  return `"${text.replaceAll('"', '""')}"`
}

export async function jobActor(job: Job) {
  const [actor] = await db
    .select({
      id: user.id,
      name: user.name,
      role: user.role,
      banned: user.banned,
      mustChangePassword: user.mustChangePassword,
      active: employeeProfiles.isActive,
      isAdminDelegate: employeeProfiles.isAdminDelegate,
    })
    .from(user)
    .innerJoin(employeeProfiles, eq(user.id, employeeProfiles.id))
    .where(eq(user.id, job.requestedBy ?? ""))
    .limit(1)
  if (
    !actor ||
    actor.banned ||
    !actor.active ||
    actor.mustChangePassword ||
    !["super_admin", "admin", "supervisor"].includes(actor.role ?? "")
  ) {
    throw new Error(
      "The requesting account no longer has permission to run this job"
    )
  }
  authorizeJobActor(actor.role ?? "")
  const normalizedRole = actor.role === "admin" ? "super_admin" : actor.role
  return {
    ...actor,
    role: normalizedRole,
    hasAdminAccess:
      normalizedRole === "super_admin" ||
      (normalizedRole === "supervisor" && Boolean(actor.isAdminDelegate)),
  }
}

export async function exportScopeSignature(_supervisorId?: string) {
  const [row] = await db.execute(
    sql`SELECT md5(COALESCE(string_agg(p.id,',' ORDER BY p.id),'')) AS signature FROM employee_profiles p JOIN "user" u ON u.id=p.id WHERE p.is_active=true AND u.banned=false AND u.role IN ('employee','supervisor')`
  )
  return String(row!.signature)
}

export async function generateAnalyticsExport(job: Job) {
  const actor = await jobActor(job)
  const scopeSignature =
    actor.role === "supervisor" ? await exportScopeSignature(actor.id) : null
  const q = job.payload as Record<string, string>
  const refDate = q.date || getEatDateString()
  const range =
    q.period === "daily"
      ? { start: refDate, end: refDate }
      : q.period === "weekly"
        ? getEatWeekRange(refDate)
        : getEatMonthRange(refDate)
  const supervisor = q.supervisorId
  const scope = sql`p.is_active = true AND u.banned IS NOT TRUE AND u.role IN ('employee','supervisor')
    ${supervisor && supervisor !== "all" ? sql`AND (p.supervisor_id = ${supervisor} OR p.id = ${supervisor})` : sql``}
    ${q.employeeId && q.employeeId !== "all" ? sql`AND p.id = ${q.employeeId}` : sql``}`
  const columns = [
    "type",
    "employeeCode",
    "employeeName",
    "date",
    "status",
    "totalScore",
    "lateMinutes",
    "workedMinutes",
    "plannedActivities",
    "completedActivities",
    "pendingActivities",
    "challengesAndComments",
    "remarks",
  ]
  let part = 0,
    rowCount = 0
  const generation = job.leaseToken!
  const save = async (content: string) => {
    await db.transaction(async (tx) => {
      await assertJobLease(tx)
      await tx
        .insert(jobArtifacts)
        .values({ jobId: job.id, generation, part: part++, content })
        .onConflictDoUpdate({
          target: [
            jobArtifacts.jobId,
            jobArtifacts.generation,
            jobArtifacts.part,
          ],
          set: { content },
        })
    })
  }
  await save("\uFEFF" + columns.map(csvCell).join(",") + "\r\n")
  for (const kind of ["attendance", "reports", "grades"] as const) {
    const table =
      kind === "attendance"
        ? sql`attendance_records`
        : kind === "reports"
          ? sql`daily_reports`
          : sql`performance_grades`
    const dateColumn =
      kind === "attendance"
        ? sql`r.attendance_date`
        : kind === "reports"
          ? sql`r.report_date`
          : sql`r.evaluation_date`
    let cursor = ""
    while (true) {
      assertJobRunning()
      const rows =
        await db.execute(sql`SELECT r.id, p.employee_code AS "employeeCode", u.name AS "employeeName", ${dateColumn} AS date, row_to_json(r) AS data
        FROM ${table} r JOIN employee_profiles p ON p.id = r.employee_id JOIN "user" u ON u.id = p.id
        WHERE ${scope} AND ${dateColumn} >= ${range.start} AND ${dateColumn} <= ${range.end} AND r.id > ${cursor}
        ORDER BY r.id LIMIT 100`)
      if (!rows.length) break
      const csv = rows
        .map((row) => {
          const data = row.data as Record<string, unknown>
          const values = [
            kind,
            row.employeeCode,
            row.employeeName,
            row.date,
            data.status,
            data.total_score,
            data.late_minutes,
            data.worked_minutes,
            data.planned_activities,
            data.completed_activities,
            data.pending_activities,
            data.challenges_and_comments,
            data.remarks,
          ]
          return values.map(csvCell).join(",") + "\r\n"
        })
        .join("")
      rowCount += rows.length
      if (rowCount > 500000)
        throw new Error(
          "Export exceeds 500,000 records; narrow the period or employee scope"
        )
      await save(csv)
      cursor = String(rows.at(-1)!.id)
    }
  }
  if (
    actor.role === "supervisor" &&
    scopeSignature !== (await exportScopeSignature(actor.id))
  )
    throw new Error("Supervisor team changed while generating export")
  return {
    scopeSignature,
    generation,
    rowCount,
    filename: `analytics-${range.start}-${range.end}.csv`,
    role: actor.role,
  }
}
