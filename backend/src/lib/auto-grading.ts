import { computeLetterGrade, type LetterGrade } from "./timezone.js"

export type AutoGradingAttendanceInput = {
  status: string
  checkInAt: Date | string | null
  checkOutAt: Date | string | null
  lateMinutes: number
  workedMinutes: number
  locationMode?: string | null
} | null

export type AutoGradingReportInput = {
  status: string
  plannedActivities: string | null
  completedActivities: string | null
  pendingActivities: string | null
  challengesAndComments: string | null
  morningSubmittedAt?: Date | string | null
  eveningSubmittedAt?: Date | string | null
} | null

export interface AutoRubricBreakdown {
  taskCompletionScore: number
  workQualityScore: number
  timelyReportingScore: number
  productivityScore: number
  disciplineTeamworkScore: number
  totalScore: number
  letterGrade: LetterGrade
  provisional: true
  requiresSupervisorReview: true
  summary: string
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

/**
 * Pure 100-point rubric calculator matching Dar Charity Foundation policy:
 * - Task Completion: 0-40
 * - Work Quality: 0-25
 * - Timely Reporting: 0-15
 * - Productivity: 0-10
 * - Discipline & Teamwork: 0-10
 */
export function computeAutoRubricBreakdown(input: {
  attendance: AutoGradingAttendanceInput
  report: AutoGradingReportInput
  requiredDailyMinutes?: number
}): AutoRubricBreakdown {
  const { attendance, report } = input
  const reqMinutes = Math.max(60, input.requiredDailyMinutes ?? 480)
  const hasCheckedIn = Boolean(attendance?.checkInAt)
  const hasCheckedOut = Boolean(attendance?.checkOutAt)

  const hasMorning = Boolean(report?.morningSubmittedAt)
  const hasEvening = Boolean(report?.eveningSubmittedAt)
  // Completion signals are provisional. Text length is never evidence of quality.
  const taskCompletionScore = hasEvening
    ? 34
    : hasMorning
      ? 22
      : hasCheckedIn
        ? 10
        : 0
  const workQualityScore = 0

  let timelyReportingScore = 0
  if (hasMorning && hasEvening) {
    timelyReportingScore = 15
  } else if (hasEvening) {
    timelyReportingScore = 12
  } else if (hasMorning) {
    timelyReportingScore = 9
  }

  let productivityScore = 0
  if (hasCheckedOut && (attendance?.workedMinutes ?? 0) > 0) {
    const ratio = (attendance?.workedMinutes ?? 0) / reqMinutes
    productivityScore = clamp(Math.round(ratio * 10), 4, 10)
  } else if (hasCheckedIn) {
    productivityScore = hasEvening ? 9 : 7
  } else if (hasEvening) {
    productivityScore = 6
  }

  let disciplineTeamworkScore = 0
  if (hasCheckedIn && attendance) {
    if (attendance.status === "late") {
      const penalty = Math.ceil((attendance.lateMinutes ?? 0) / 10)
      disciplineTeamworkScore = clamp(10 - penalty, 3, 9)
    } else {
      disciplineTeamworkScore = attendance.locationMode === "manual" ? 9 : 10
    }
  }

  const totalScore =
    taskCompletionScore +
    workQualityScore +
    timelyReportingScore +
    productivityScore +
    disciplineTeamworkScore

  const letterGrade = computeLetterGrade(totalScore)

  const reasons: string[] = []
  if (hasCheckedIn && attendance) {
    reasons.push(
      attendance.status === "late"
        ? `Late check-in (+${attendance.lateMinutes}m)`
        : "On-time check-in"
    )
  } else {
    reasons.push("No attendance check-in")
  }
  if (hasEvening) {
    reasons.push("Completed daily report")
  } else if (hasMorning) {
    reasons.push("Morning plan submitted")
  } else {
    reasons.push("Daily report missing")
  }

  return {
    taskCompletionScore,
    workQualityScore,
    timelyReportingScore,
    productivityScore,
    disciplineTeamworkScore,
    totalScore,
    letterGrade,
    provisional: true,
    requiresSupervisorReview: true,
    summary:
      "Provisional — supervisor quality review required · " +
      reasons.join(" · "),
  }
}
