export interface ExportAnalyticsPayload {
  period: "daily" | "weekly" | "monthly"
  refDate: string
  range: { start: string; end: string }
  summary: {
    employeeCount: number
    attendanceCount: number
    lateCount: number
    totalWorkedMinutes: number
    reportsCount: number
    gradesCount: number
    avgScore: number
  }
  attendanceLogs: Array<{
    id: string
    employeeId?: string
    employeeCode: string
    employeeName: string
    attendanceDate: string
    checkInAt: string | null
    checkOutAt: string | null
    status: string
    lateMinutes: number
    workedMinutes: number
    locationLabel: string
  }>
  dailyReports: Array<{
    id: string
    employeeId?: string
    employeeCode: string
    employeeName: string
    reportDate: string
    morningWorkLocation: string | null
    plannedActivities: string | null
    completedActivities: string | null
    pendingActivities: string | null
    challengesAndComments: string | null
    status: string
  }>
  performanceGrades: Array<{
    id: string
    employeeId?: string
    employeeCode: string
    employeeName: string
    isAutoCalculated: boolean
    evaluationDate: string
    taskCompletionScore: number
    workQualityScore: number
    timelyReportingScore: number
    productivityScore: number
    disciplineTeamworkScore: number
    totalScore: number
    letterGrade: string
    remarks: string | null
  }>
}
