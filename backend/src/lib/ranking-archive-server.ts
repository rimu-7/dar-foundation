import { assertJobLease } from "./job-context.js"
import { transactionContext } from "./transaction-context.js"
import { logAudit } from "./audit.js"
import { randomUUID } from "node:crypto"
import { and, desc, eq, gt, gte, inArray, lte, ne, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import {
  attendanceRecords,
  db as globalDb,
  departments,
  employeeProfiles,
  monthlyRankingArchives,
  monthlyRankingEntries,
  performanceGrades,
  user,
} from "../db/index.js"
import {
  addDaysToDateString,
  computeLetterGrade,
  DAR_TIMEZONE,
  formatPeriodMonthLabel,
  getEatMonthRange,
  getEatWeekdayShort,
} from "./timezone.js"

const db = globalDb

export interface MonthlyRankingPerfSummary {
  employeeId: string
  employeeCode: string
  name: string
  image: string | null
  departmentName: string
  supervisorName: string
  avgScore: number
  letterGrade: string
  evaluationsCount: number
}

export interface MonthlyRankingAttSummary {
  employeeId: string
  employeeCode: string
  name: string
  image: string | null
  supervisorName: string
  daysPresent: number
  onTimeRate: number
  totalLateMinutes: number
  totalWorkedMinutes: number
}

export interface MonthlyPeriodRankings {
  bestEmployee: MonthlyRankingPerfSummary | null
  performance: MonthlyRankingPerfSummary[]
  attendance: MonthlyRankingAttSummary[]
}

export interface DailyWinnerBookItem {
  date: string
  dayNumber: number
  monthShort: string
  weekdayShort: string
  winnerEmployeeId: string | null
  winnerEmployeeCode: string | null
  winnerName: string | null
  winnerImage: string | null
  winnerDepartment: string | null
  winnerSupervisor: string | null
  winnerTotalScore: number | null
  winnerLetterGrade: string | null
  winnerAttendanceStatus: string | null
  winnerWorkedMinutes: number
  evaluatedStaffCount: number
  presentStaffCount: number
}

const shortMonthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: DAR_TIMEZONE,
  month: "short",
})

export async function fetchDailyBooksRange(
  startDate: string,
  endDate: string,
  options?: { supervisorProfileId?: string | null }
): Promise<DailyWinnerBookItem[]> {
  if (startDate > endDate) return []
  const supervisor = options?.supervisorProfileId
  const [winners, attendance] = await Promise.all([
    db.execute(sql`WITH ranked AS (
   SELECT g.evaluation_date,g.employee_id,g.total_score,g.letter_grade,
    COALESCE(g.employee_snapshot->>'employeeCode',p.employee_code) AS employee_code,
    COALESCE(g.employee_snapshot->>'name',u.name) AS name,u.image,
    COALESCE(g.employee_snapshot->>'departmentName',d.name) AS department_name,
    COALESCE(g.employee_snapshot->>'supervisorName',su.name) AS supervisor_name,
    count(*) OVER(PARTITION BY g.evaluation_date) AS evaluated_staff_count,
    row_number() OVER(PARTITION BY g.evaluation_date ORDER BY g.total_score DESC,g.timely_reporting_score DESC,g.task_completion_score DESC,g.employee_id) AS position
   FROM performance_grades g JOIN employee_profiles p ON p.id=g.employee_id JOIN "user" u ON u.id=p.id
   LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN "user" su ON su.id=p.supervisor_id
   WHERE g.evaluation_date BETWEEN ${startDate} AND ${endDate} AND g.is_auto_calculated=false
    AND COALESCE(g.employee_snapshot->>'role',u.role) IN ('employee','supervisor')
    ${supervisor ? sql`AND p.supervisor_id=${supervisor}` : sql``}
  ) SELECT r.*,a.status AS attendance_status,a.worked_minutes FROM ranked r LEFT JOIN attendance_records a ON a.employee_id=r.employee_id AND a.attendance_date=r.evaluation_date WHERE position=1`),
    db.execute(
      sql`SELECT a.attendance_date,COUNT(a.check_in_at) AS present_count FROM attendance_records a JOIN employee_profiles p ON p.id=a.employee_id JOIN "user" u ON u.id=p.id WHERE a.attendance_date BETWEEN ${startDate} AND ${endDate} AND COALESCE(a.employee_snapshot->>'role',u.role) IN ('employee','supervisor') ${supervisor ? sql`AND p.supervisor_id=${supervisor}` : sql``} GROUP BY a.attendance_date`
    ),
  ])
  const topByDate = new Map(
      winners.map((row) => [String(row.evaluation_date), row])
    ),
    presentByDate = new Map(
      attendance.map((row) => [
        String(row.attendance_date),
        Number(row.present_count),
      ])
    )
  const books: DailyWinnerBookItem[] = []
  for (
    let date = endDate;
    date >= startDate && books.length < 45;
    date = addDaysToDateString(date, -1)
  ) {
    const top = topByDate.get(date),
      midDay = new Date(`${date}T12:00:00Z`)
    books.push({
      date,
      dayNumber: Number(date.slice(8)),
      monthShort: shortMonthFormatter.format(midDay),
      weekdayShort: getEatWeekdayShort(midDay),
      winnerEmployeeId: top ? String(top.employee_id) : null,
      winnerEmployeeCode: top ? String(top.employee_code) : null,
      winnerName: top ? String(top.name) : null,
      winnerImage: top?.image ? String(top.image) : null,
      winnerDepartment: top?.department_name
        ? String(top.department_name)
        : null,
      winnerSupervisor: top?.supervisor_name
        ? String(top.supervisor_name)
        : null,
      winnerTotalScore: top ? Number(top.total_score) : null,
      winnerLetterGrade: top ? String(top.letter_grade) : null,
      winnerAttendanceStatus: top?.attendance_status
        ? String(top.attendance_status)
        : null,
      winnerWorkedMinutes: Number(top?.worked_minutes ?? 0),
      evaluatedStaffCount: Number(top?.evaluated_staff_count ?? 0),
      presentStaffCount: presentByDate.get(date) ?? 0,
    })
  }
  return books
}

export async function computeSqlPeriodRankings(
  startDate: string,
  endDate: string,
  options?: {
    supervisorProfileId?: string | null
    history?: boolean
    employeeIds?: string[]
    limit?: number
  }
): Promise<MonthlyPeriodRankings> {
  const db = transactionContext.getStore() ?? globalDb
  const historical = options?.history ?? false
  const supProfile = alias(employeeProfiles, "sup_profile")
  const supUser = alias(user, "sup_user")
  const supervisorConditions = options?.supervisorProfileId
    ? [eq(employeeProfiles.supervisorId, options.supervisorProfileId)]
    : []

  const [perfRows, attRows] = await Promise.all([
    db
      .select({
        employeeId: performanceGrades.employeeId,
        employeeCode: sql<string>`COALESCE((array_agg(${performanceGrades.employeeSnapshot}->>'employeeCode' ORDER BY ${performanceGrades.evaluationDate} DESC))[1],MAX(${employeeProfiles.employeeCode}))`,
        name: sql<string>`COALESCE((array_agg(${performanceGrades.employeeSnapshot}->>'name' ORDER BY ${performanceGrades.evaluationDate} DESC))[1],MAX(${user.name}))`,
        image: sql<string | null>`MAX(${user.image})`,
        departmentName: sql<string>`COALESCE((array_agg(${performanceGrades.employeeSnapshot}->>'departmentName' ORDER BY ${performanceGrades.evaluationDate} DESC))[1],MAX(${departments.name}))`,
        supervisorName: sql<string>`COALESCE((array_agg(${performanceGrades.employeeSnapshot}->>'supervisorName' ORDER BY ${performanceGrades.evaluationDate} DESC))[1],MAX(${supUser.name}))`,
        avgScoreRaw: sql<number>`ROUND(AVG(${performanceGrades.totalScore}), 1)`,
        evalCount: sql<number>`COUNT(*)`,
      })
      .from(performanceGrades)
      .innerJoin(
        employeeProfiles,
        eq(performanceGrades.employeeId, employeeProfiles.id)
      )
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .leftJoin(departments, eq(employeeProfiles.departmentId, departments.id))
      .leftJoin(supProfile, eq(employeeProfiles.supervisorId, supProfile.id))
      .leftJoin(supUser, eq(supProfile.id, supUser.id))
      .where(
        and(
          historical ? undefined : eq(employeeProfiles.isActive, true),
          historical ? undefined : eq(user.banned, false),
          historical
            ? sql`COALESCE(${performanceGrades.employeeSnapshot}->>'role',${user.role}) IN ('employee','supervisor')`
            : ne(user.role, "super_admin"),
          options?.employeeIds
            ? inArray(performanceGrades.employeeId, options.employeeIds)
            : undefined,
          ...supervisorConditions,
          eq(performanceGrades.isAutoCalculated, false),
          gte(performanceGrades.evaluationDate, startDate),
          lte(performanceGrades.evaluationDate, endDate)
        )
      )
      .groupBy(performanceGrades.employeeId)
      .orderBy(desc(sql`AVG(${performanceGrades.totalScore})`))
      .limit(options?.limit ?? 100),

    db
      .select({
        employeeId: attendanceRecords.employeeId,
        employeeCode: sql<string>`COALESCE((array_agg(${attendanceRecords.employeeSnapshot}->>'employeeCode' ORDER BY ${attendanceRecords.attendanceDate} DESC))[1],MAX(${employeeProfiles.employeeCode}))`,
        name: sql<string>`COALESCE((array_agg(${attendanceRecords.employeeSnapshot}->>'name' ORDER BY ${attendanceRecords.attendanceDate} DESC))[1],MAX(${user.name}))`,
        image: sql<string | null>`MAX(${user.image})`,
        supervisorName: sql<string>`COALESCE((array_agg(${attendanceRecords.employeeSnapshot}->>'supervisorName' ORDER BY ${attendanceRecords.attendanceDate} DESC))[1],MAX(${supUser.name}))`,
        daysPresent: sql<number>`COUNT(${attendanceRecords.checkInAt})`,
        onTimeDays: sql<number>`COALESCE(SUM(CASE WHEN ${attendanceRecords.status} = 'present' AND ${attendanceRecords.checkInAt} IS NOT NULL THEN 1 ELSE 0 END), 0)`,
        totalLateMinutes: sql<number>`COALESCE(SUM(${attendanceRecords.lateMinutes}), 0)`,
        totalWorkedMinutes: sql<number>`COALESCE(SUM(${attendanceRecords.workedMinutes}), 0)`,
      })
      .from(attendanceRecords)
      .innerJoin(
        employeeProfiles,
        eq(attendanceRecords.employeeId, employeeProfiles.id)
      )
      .innerJoin(user, eq(employeeProfiles.id, user.id))
      .leftJoin(supProfile, eq(employeeProfiles.supervisorId, supProfile.id))
      .leftJoin(supUser, eq(supProfile.id, supUser.id))
      .where(
        and(
          historical ? undefined : eq(employeeProfiles.isActive, true),
          historical ? undefined : eq(user.banned, false),
          historical
            ? sql`COALESCE(${attendanceRecords.employeeSnapshot}->>'role',${user.role}) IN ('employee','supervisor')`
            : ne(user.role, "super_admin"),
          options?.employeeIds
            ? inArray(attendanceRecords.employeeId, options.employeeIds)
            : undefined,
          ...supervisorConditions,
          gte(attendanceRecords.attendanceDate, startDate),
          lte(attendanceRecords.attendanceDate, endDate)
        )
      )
      .groupBy(attendanceRecords.employeeId)
      .orderBy(
        desc(sql`COUNT(${attendanceRecords.checkInAt})`),
        sql`COALESCE(SUM(${attendanceRecords.lateMinutes}), 0)`
      )
      .limit(options?.limit ?? 100),
  ])

  const performance: MonthlyRankingPerfSummary[] = perfRows.map((row) => {
    const avgScore = Number(row.avgScoreRaw ?? 0)
    return {
      employeeId: row.employeeId,
      employeeCode: row.employeeCode,
      name: row.name,
      image: row.image ?? null,
      departmentName: row.departmentName ?? "General",
      supervisorName: row.supervisorName ?? "—",
      avgScore,
      letterGrade: computeLetterGrade(Math.round(avgScore)),
      evaluationsCount: Number(row.evalCount ?? 0),
    }
  })

  const attendance: MonthlyRankingAttSummary[] = attRows
    .map((row) => {
      const daysPresent = Number(row.daysPresent ?? 0)
      const onTimeDays = Number(row.onTimeDays ?? 0)
      const onTimeRate =
        daysPresent > 0 ? Math.round((onTimeDays / daysPresent) * 100) : 0
      return {
        employeeId: row.employeeId,
        employeeCode: row.employeeCode,
        name: row.name,
        image: row.image ?? null,
        supervisorName: row.supervisorName ?? "—",
        daysPresent,
        onTimeRate,
        totalLateMinutes: Number(row.totalLateMinutes ?? 0),
        totalWorkedMinutes: Number(row.totalWorkedMinutes ?? 0),
      }
    })
    .sort((a, b) => {
      if (b.daysPresent !== a.daysPresent) return b.daysPresent - a.daysPresent
      if (b.onTimeRate !== a.onTimeRate) return b.onTimeRate - a.onTimeRate
      return a.totalLateMinutes - b.totalLateMinutes
    })

  return {
    bestEmployee: performance[0] ?? null,
    performance,
    attendance,
  }
}

export async function saveMonthlyRankingArchiveSnapshot(input: {
  periodKey: string
  generatedByUserId: string | null
  generatedByName: string
  notes?: string | null
  skipIfExists?: boolean
}) {
  const { periodKey } = input,
    range = getEatMonthRange(`${periodKey}-01`)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.transaction(
        async (tx) => {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtextextended(${"archive:" + periodKey},0))`
          )
          await assertJobLease(tx)
          const [existing] = await tx
            .select()
            .from(monthlyRankingArchives)
            .where(eq(monthlyRankingArchives.periodKey, periodKey))
            .limit(1)
          if (existing && input.skipIfExists)
            return {
              saved: false,
              archiveId: existing.id,
              totalRankedStaff: existing.totalRankedStaff,
              winnerName: existing.winnerName,
            }
          const archiveId = existing?.id ?? randomUUID(),
            [periodYear, periodMonth] = periodKey.split("-").map(Number)
          if (!existing)
            await tx.insert(monthlyRankingArchives).values({
              id: archiveId,
              periodKey,
              periodYear: periodYear!,
              periodMonth: periodMonth!,
              periodLabel: formatPeriodMonthLabel(periodKey),
              generatedByUserId: input.generatedByUserId,
              generatedByName: input.generatedByName,
              notes: input.notes?.trim() || null,
            })
          else
            await tx
              .delete(monthlyRankingEntries)
              .where(eq(monthlyRankingEntries.archiveId, archiveId))
          let cursor: string | undefined,
            total = 0
          while (true) {
            await assertJobLease(tx)
            const candidates = await tx
              .select({ id: employeeProfiles.id })
              .from(employeeProfiles)
              .where(
                and(
                  cursor ? gt(employeeProfiles.id, cursor) : undefined,
                  sql`(EXISTS (SELECT 1 FROM performance_grades g WHERE g.employee_id=${employeeProfiles.id} AND g.evaluation_date BETWEEN ${range.start} AND ${range.end}) OR EXISTS (SELECT 1 FROM attendance_records a WHERE a.employee_id=${employeeProfiles.id} AND a.attendance_date BETWEEN ${range.start} AND ${range.end}))`
                )
              )
              .orderBy(employeeProfiles.id)
              .limit(500)
            if (!candidates.length) break
            const page = await computeSqlPeriodRankings(
              range.start,
              range.end,
              {
                history: true,
                employeeIds: candidates.map((r) => r.id),
                limit: 500,
              }
            )
            const grades = new Map(
                page.performance.map((r) => [r.employeeId, r])
              ),
              att = new Map(page.attendance.map((r) => [r.employeeId, r]))
            const entries = [...new Set([...grades.keys(), ...att.keys()])].map(
              (id) => {
                const grade = grades.get(id),
                  attendance = att.get(id),
                  person = grade ?? attendance!
                return {
                  id: randomUUID(),
                  archiveId,
                  periodKey,
                  rankPosition: 0,
                  employeeId: id,
                  employeeCode: person.employeeCode,
                  employeeName: person.name,
                  departmentName: grade?.departmentName ?? "—",
                  supervisorName: person.supervisorName,
                  avgScore: (grade?.avgScore ?? 0).toFixed(1),
                  letterGrade: grade?.letterGrade ?? "F",
                  evaluationsCount: grade?.evaluationsCount ?? 0,
                  daysPresent: attendance?.daysPresent ?? 0,
                  onTimeRate: attendance?.onTimeRate ?? 0,
                  totalLateMinutes: attendance?.totalLateMinutes ?? 0,
                  totalWorkedMinutes: attendance?.totalWorkedMinutes ?? 0,
                }
              }
            )
            if (entries.length)
              await tx.insert(monthlyRankingEntries).values(entries)
            total += entries.length
            cursor = candidates.at(-1)!.id
            if (candidates.length < 500) break
          }
          if (!total) {
            if (!existing)
              await tx
                .delete(monthlyRankingArchives)
                .where(eq(monthlyRankingArchives.id, archiveId))
            // Existing complete snapshots are protected by the transaction rollback below.
            if (existing)
              throw new Error(
                "No source data; refusing to erase an existing archive"
              )
            return {
              saved: false,
              archiveId: null,
              totalRankedStaff: 0,
              winnerName: null,
            }
          }
          await tx.execute(
            sql`WITH ranked AS (SELECT id,row_number() OVER(ORDER BY avg_score DESC,evaluations_count DESC,employee_code,id) AS position FROM monthly_ranking_entries WHERE archive_id=${archiveId}) UPDATE monthly_ranking_entries e SET rank_position=ranked.position FROM ranked WHERE e.id=ranked.id`
          )
          const [winner] = await tx
            .select()
            .from(monthlyRankingEntries)
            .where(
              and(
                eq(monthlyRankingEntries.archiveId, archiveId),
                gt(monthlyRankingEntries.evaluationsCount, 0)
              )
            )
            .orderBy(monthlyRankingEntries.rankPosition)
            .limit(1)
          await assertJobLease(tx)
          await tx
            .update(monthlyRankingArchives)
            .set({
              totalRankedStaff: total,
              winnerEmployeeId: winner?.employeeId ?? null,
              winnerEmployeeCode: winner?.employeeCode ?? null,
              winnerName: winner?.employeeName ?? null,
              winnerDepartment: winner?.departmentName ?? null,
              winnerSupervisor: winner?.supervisorName ?? null,
              winnerAvgScore: winner?.avgScore ?? null,
              winnerLetterGrade: winner?.letterGrade ?? null,
              winnerEvaluationsCount: winner?.evaluationsCount ?? 0,
              winnerDaysPresent: winner?.daysPresent ?? 0,
              winnerOnTimeRate: winner?.onTimeRate ?? 0,
              generatedByUserId: input.generatedByUserId,
              generatedByName: input.generatedByName,
              notes: input.notes?.trim() || null,
              generatedAt: new Date(),
            })
            .where(eq(monthlyRankingArchives.id, archiveId))
          await logAudit({
            actorUserId: input.generatedByUserId,
            actorRole: input.generatedByUserId ? "super_admin" : "system",
            action: "ranking.archive_saved",
            entityType: "monthly_ranking_archive",
            entityId: archiveId,
            metadata: { periodKey, totalRankedStaff: total },
          })
          await assertJobLease(tx)
          return {
            saved: true,
            archiveId,
            totalRankedStaff: total,
            winnerName: winner?.employeeName ?? null,
          }
        },
        { isolationLevel: "repeatable read" }
      )
    } catch (error) {
      const code =
        (error as { cause?: { code?: string }; code?: string }).cause?.code ??
        (error as { code?: string }).code
      if (attempt === 2 || !["40001", "23505"].includes(code ?? "")) throw error
    }
  }
  throw new Error("Archive could not obtain a consistent snapshot")
}
