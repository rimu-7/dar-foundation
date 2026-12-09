import { cleanAsset } from "./assets.js"
import type { Job } from "./jobs.js"
import {
  syncAutoGradeForEmployeeDate,
  recalculateAutoGradesForDate,
} from "./auto-grading-server.js"
import {
  runPreviousMonthAutoArchive,
  runShiftEndReportNudges,
} from "./automation-server.js"
import { saveMonthlyRankingArchiveSnapshot } from "./ranking-archive-server.js"
import { generateAnalyticsExport, jobActor } from "./analytics-export.js"
import { invalidateCacheTags } from "./cache.js"

export async function executeJob(job: Job): Promise<Record<string, unknown>> {
  if (job.kind === "asset_cleanup") return cleanAsset(String(job.payload.key))
  if (job.kind === "grade_employee") {
    const result = await syncAutoGradeForEmployeeDate(
      String(job.payload.employeeId),
      String(job.payload.evaluationDate)
    )
    await invalidateCacheTags("grades", "reports", "rankings")
    return result
  }
  if (job.kind === "grading") {
    const actor = await jobActor(job)
    const stats = await recalculateAutoGradesForDate(
      String(job.payload.evaluationDate),
      undefined,
      actor.role === "supervisor" ? actor.id : undefined
    )
    await invalidateCacheTags("grades", "reports", "rankings")
    return stats
  }
  if (job.kind === "automation") {
    const archive = await runPreviousMonthAutoArchive({
      force: Boolean(job.payload.force),
    })
    const nudges = await runShiftEndReportNudges({
      force: Boolean(job.payload.force),
    })
    return { archive, nudges }
  }
  if (job.kind === "archive") {
    const actor = await jobActor(job)
    if (actor.role !== "super_admin")
      throw new Error("Archive generation requires Super Admin")
    const result = await saveMonthlyRankingArchiveSnapshot({
      periodKey: String(job.payload.periodKey),
      generatedByUserId: actor.id,
      generatedByName: actor.name,
      notes:
        typeof job.payload.notes === "string" ? job.payload.notes : undefined,
    })
    if (!result.saved)
      throw new Error(
        "No attendance or evaluations exist for the selected period"
      )
    await invalidateCacheTags("rankings", "grades")
    return { ...result, periodKey: job.payload.periodKey }
  }
  if (job.kind === "analytics_export") return generateAnalyticsExport(job)
  throw new Error(`Unsupported job kind ${job.kind}`)
}
