import { sql } from "drizzle-orm"
import { db, transactionOutbox } from "../db/index.js"
import { assertJobLease } from "./job-context.js"
import { invalidateCacheTags } from "./cache.js"
import { saveMonthlyRankingArchiveSnapshot } from "./ranking-archive-server.js"
import { computeEatMinutesSinceMidnight, getEatDateString } from "./timezone.js"

export function getPreviousPeriodKey(
  todayEat: string = getEatDateString()
): string {
  const [yearStr, monthStr] = todayEat.split("-")
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return todayEat.slice(0, 7)
  }
  if (month <= 1) {
    return `${year - 1}-12`
  }
  return `${year}-${String(month - 1).padStart(2, "0")}`
}

export async function runPreviousMonthAutoArchive(options?: {
  force?: boolean
}) {
  const todayEat = getEatDateString()
  const periodKey = getPreviousPeriodKey(todayEat)
  const snapshot = await saveMonthlyRankingArchiveSnapshot({
    periodKey,
    generatedByUserId: null,
    generatedByName: "System Auto-Finalizer",
    notes: "Automatically finalized on month rollover.",
    skipIfExists: true,
  })

  if (snapshot.saved)
    await invalidateCacheTags("rankings", "notifications", "audit")

  return {
    periodKey,
    saved: snapshot.saved,
    skippedReason: snapshot.saved
      ? null
      : snapshot.archiveId
        ? "already_exists"
        : "no_data",
    archiveId: snapshot.archiveId,
    totalRankedStaff: snapshot.totalRankedStaff,
    winnerName: snapshot.winnerName,
  }
}

export async function runShiftEndReportNudges(_options?: { force?: boolean }) {
  const now = new Date(),
    todayEat = getEatDateString(now),
    minutes = computeEatMinutesSinceMidnight(now)
  return db.transaction(async (tx) => {
    await assertJobLease(tx)
    const [counts] = await tx.execute(sql`WITH candidates AS (
   SELECT p.id,u.name,s.name AS shift_name,s.end_time FROM attendance_records a
   JOIN employee_profiles p ON p.id=a.employee_id JOIN "user" u ON u.id=p.id JOIN shifts s ON s.id=a.shift_id
   LEFT JOIN daily_reports r ON r.employee_id=p.id AND r.report_date=${todayEat}
   WHERE a.attendance_date=${todayEat} AND a.check_in_at IS NOT NULL AND p.is_active=true AND u.banned=false
    AND u.role IN ('employee','supervisor') AND s.is_flexible=false AND s.end_time ~ '^[0-2][0-9]:[0-5][0-9]$'
    AND COALESCE(r.status,'') NOT IN ('completed','graded') AND r.evening_submitted_at IS NULL
    AND ${minutes} BETWEEN (split_part(s.end_time,':',1)::integer*60+split_part(s.end_time,':',2)::integer)-30 AND (split_part(s.end_time,':',1)::integer*60+split_part(s.end_time,':',2)::integer)+180
  ), inserted AS (
   INSERT INTO notifications(id,recipient_user_id,title,message,type,href,is_read)
   SELECT md5('report-nudge:'||${todayEat}||':'||c.id),c.id,'Evening Report Due Soon',
    'Hi '||split_part(c.name,' ',1)||', your '||c.shift_name||' shift ends at '||c.end_time||' EAT. Submit your Evening Completion Report before wrapping up.',
    'report_nudge','/reports/daily',false FROM candidates c
   WHERE NOT EXISTS(SELECT 1 FROM notifications n WHERE n.recipient_user_id=c.id AND n.type='report_nudge' AND n.created_at>=${new Date(`${todayEat}T00:00:00+03:00`).toISOString()}::timestamptz)
   ON CONFLICT(id) DO NOTHING RETURNING id
  ) SELECT (SELECT count(*) FROM candidates) AS eligible,(SELECT count(*) FROM inserted) AS sent`)
    if (Number(counts?.sent))
      await tx.insert(transactionOutbox).values({ tags: ["notifications"] })
    return {
      todayEat,
      ran: true,
      skippedReason: null,
      checkedInEligible: Number(counts?.eligible ?? 0),
      sentCount: Number(counts?.sent ?? 0),
    }
  })
}
