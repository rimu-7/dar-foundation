import { transactionContext } from "./transaction-context.js"
import { randomUUID } from "node:crypto"
import { and, eq, gt, gte, inArray, lte, sql } from "drizzle-orm"
import {
  transactionOutbox,
  attendanceRecords,
  dailyReports,
  db,
  employeeProfiles,
  leaveRequests,
  performanceGrades,
  user,
  type DatabaseTransaction,
} from "../db/index.js"
import { STAFF_ROLES } from "./permissions.js"
import { computeAutoRubricBreakdown } from "./auto-grading.js"
import { loadEmployeeSnapshots } from "./employee-history.js"
import { assertJobLease, assertJobRunning } from "./job-context.js"

export const lockGradeDates = (
  tx: DatabaseTransaction,
  ids: string[],
  date: string
) =>
  tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended('grade:'||person_id||':'||${date},0)) FROM unnest(${sql.param([...new Set(ids)].sort())}::text[]) AS person_id ORDER BY person_id`
  )
type Outcome = {
  status:
    "updated" | "created" | "skipped_manual" | "skipped_empty" | "skipped_leave"
  totalScore?: number
  letterGrade?: string
}
async function gradePage(
  ids: string[],
  date: string,
  forceOverwriteManual = false,
  supervisorId?: string
): Promise<Outcome[]> {
  const run = async (tx: DatabaseTransaction) => {
    await assertJobLease(tx)
    if (supervisorId) {
      const scoped = await tx
        .select({ id: employeeProfiles.id })
        .from(employeeProfiles)
        .where(
          and(
            inArray(employeeProfiles.id, ids),
            eq(employeeProfiles.supervisorId, supervisorId)
          )
        )
        .for("share")
      ids = scoped.map((r) => r.id)
      if (!ids.length) return []
    }
    await lockGradeDates(tx, ids, date)
    // Fixed-size reads per page; source mutations take the same date locks.
    const [people, attendance, reports, existing, leaves, admins] =
      await Promise.all([
        loadEmployeeSnapshots(tx, ids),
        tx
          .select()
          .from(attendanceRecords)
          .where(
            and(
              inArray(attendanceRecords.employeeId, ids),
              eq(attendanceRecords.attendanceDate, date)
            )
          ),
        tx
          .select()
          .from(dailyReports)
          .where(
            and(
              inArray(dailyReports.employeeId, ids),
              eq(dailyReports.reportDate, date)
            )
          ),
        tx
          .select()
          .from(performanceGrades)
          .where(
            and(
              inArray(performanceGrades.employeeId, ids),
              eq(performanceGrades.evaluationDate, date)
            )
          ),
        tx
          .select({ employeeId: leaveRequests.employeeId })
          .from(leaveRequests)
          .where(
            and(
              inArray(leaveRequests.employeeId, ids),
              eq(leaveRequests.status, "approved"),
              lte(leaveRequests.startDate, date),
              gte(leaveRequests.endDate, date)
            )
          ),
        tx
          .select({ id: employeeProfiles.id })
          .from(employeeProfiles)
          .innerJoin(user, eq(user.id, employeeProfiles.id))
          .where(
            and(
              eq(user.role, "super_admin"),
              eq(user.banned, false),
              eq(employeeProfiles.isActive, true)
            )
          )
          .orderBy(employeeProfiles.id)
          .limit(1),
      ])
    const attMap = new Map(attendance.map((row) => [row.employeeId, row])),
      repMap = new Map(reports.map((row) => [row.employeeId, row])),
      gradeMap = new Map(existing.map((row) => [row.employeeId, row])),
      leaveSet = new Set(leaves.map((row) => row.employeeId))
    const missingHistory = attendance
      .filter((row) => !row.employeeSnapshot)
      .map((row) => ({
        employee_id: row.employeeId,
        snapshot:
          gradeMap.get(row.employeeId)?.employeeSnapshot ??
          people.get(row.employeeId),
      }))
      .filter((row) => row.snapshot)
    if (missingHistory.length)
      await tx.execute(
        sql`UPDATE attendance_records a SET employee_snapshot=s.snapshot FROM jsonb_to_recordset(${JSON.stringify(missingHistory)}::jsonb) AS s(employee_id text,snapshot jsonb) WHERE a.employee_id=s.employee_id AND a.attendance_date=${date} AND a.employee_snapshot IS NULL`
      )
    const outcomes: Outcome[] = [],
      values: (typeof performanceGrades.$inferInsert)[] = []
    const completedReports: string[] = []
    for (const id of ids) {
      const person = people.get(id),
        att = attMap.get(id),
        report = repMap.get(id),
        grade = gradeMap.get(id)
      if (!person) {
        outcomes.push({ status: "skipped_empty" })
        continue
      }
      if (grade && !grade.isAutoCalculated && !forceOverwriteManual) {
        outcomes.push({ status: "skipped_manual" })
        continue
      }
      if (!att?.checkInAt && !report && !forceOverwriteManual) {
        outcomes.push({
          status: leaveSet.has(id) ? "skipped_leave" : "skipped_empty",
        })
        continue
      }
      const snapshot =
        att?.employeeSnapshot ?? grade?.employeeSnapshot ?? person
      if (
        !STAFF_ROLES.includes(snapshot.role as (typeof STAFF_ROLES)[number])
      ) {
        outcomes.push({ status: "skipped_empty" })
        continue
      }
      const breakdown = computeAutoRubricBreakdown({
        attendance: att
          ? { ...att, locationMode: att.checkInLocationMode }
          : null,
        report: report ?? null,
        requiredDailyMinutes: snapshot.requiredDailyMinutes,
      })
      values.push({
        id: grade?.id ?? randomUUID(),
        employeeId: id,
        evaluatorId: snapshot.supervisorId ?? admins[0]?.id ?? id,
        dailyReportId: report?.id ?? null,
        evaluationDate: date,
        employeeSnapshot: snapshot,
        taskCompletionScore: breakdown.taskCompletionScore,
        workQualityScore: breakdown.workQualityScore,
        timelyReportingScore: breakdown.timelyReportingScore,
        productivityScore: breakdown.productivityScore,
        disciplineTeamworkScore: breakdown.disciplineTeamworkScore,
        totalScore: breakdown.totalScore,
        letterGrade: breakdown.letterGrade,
        isAutoCalculated: true,
        remarks: `Auto-calculated: ${breakdown.summary}`,
      })
      if (forceOverwriteManual && report?.status === "graded")
        completedReports.push(report.id)
      outcomes.push({
        status: grade ? "updated" : "created",
        totalScore: breakdown.totalScore,
        letterGrade: breakdown.letterGrade,
      })
    }
    if (values.length) {
      await assertJobLease(tx)
      await tx
        .insert(performanceGrades)
        .values(values)
        .onConflictDoUpdate({
          target: [
            performanceGrades.employeeId,
            performanceGrades.evaluationDate,
          ],
          set: {
            evaluatorId: sql`excluded.evaluator_id`,
            dailyReportId: sql`excluded.daily_report_id`,
            employeeSnapshot: sql`excluded.employee_snapshot`,
            taskCompletionScore: sql`excluded.task_completion_score`,
            workQualityScore: sql`excluded.work_quality_score`,
            timelyReportingScore: sql`excluded.timely_reporting_score`,
            productivityScore: sql`excluded.productivity_score`,
            disciplineTeamworkScore: sql`excluded.discipline_teamwork_score`,
            totalScore: sql`excluded.total_score`,
            letterGrade: sql`excluded.letter_grade`,
            isAutoCalculated: true,
            remarks: sql`excluded.remarks`,
          },
          setWhere: forceOverwriteManual
            ? undefined
            : eq(performanceGrades.isAutoCalculated, true),
        })
      await tx
        .insert(transactionOutbox)
        .values({ tags: ["grades", "reports", "rankings"] })
      if (forceOverwriteManual && completedReports.length)
        await tx
          .update(dailyReports)
          .set({ status: "completed" })
          .where(inArray(dailyReports.id, completedReports))
    }
    return outcomes
  }
  const parent = transactionContext.getStore()
  return parent ? run(parent) : db.transaction(run)
}
export async function syncAutoGradeForEmployeeDate(
  employeeId: string,
  evaluationDate: string,
  options?: { forceOverwriteManual?: boolean }
): Promise<Outcome> {
  return (
    await gradePage([employeeId], evaluationDate, options?.forceOverwriteManual)
  )[0]!
}
export async function recalculateAutoGradesForDate(
  evaluationDate: string,
  scopedEmployeeIds?: string[],
  supervisorId?: string
) {
  let processedCount = 0,
    updatedCount = 0,
    skippedManualCount = 0,
    cursor: string | undefined
  if (scopedEmployeeIds?.length === 0)
    return { processedCount, updatedCount, skippedManualCount }
  while (true) {
    assertJobRunning()
    const rows = await db
      .select({ id: employeeProfiles.id })
      .from(employeeProfiles)
      .innerJoin(user, eq(user.id, employeeProfiles.id))
      .where(
        and(
          eq(employeeProfiles.isActive, true),
          eq(user.banned, false),
          inArray(user.role, [...STAFF_ROLES]),
          supervisorId
            ? eq(employeeProfiles.supervisorId, supervisorId)
            : undefined,
          scopedEmployeeIds
            ? inArray(employeeProfiles.id, scopedEmployeeIds)
            : undefined,
          cursor ? gt(employeeProfiles.id, cursor) : undefined
        )
      )
      .orderBy(employeeProfiles.id)
      .limit(100)
    if (!rows.length) break
    const results = await gradePage(
      rows.map((row) => row.id),
      evaluationDate,
      false,
      supervisorId
    )
    for (const result of results) {
      processedCount++
      if (result.status === "created" || result.status === "updated")
        updatedCount++
      if (result.status === "skipped_manual") skippedManualCount++
    }
    cursor = rows.at(-1)!.id
    if (rows.length < 100) break
  }
  return { processedCount, updatedCount, skippedManualCount }
}
