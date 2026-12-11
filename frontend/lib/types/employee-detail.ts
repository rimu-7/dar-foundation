import type { ScopedEmployeeItem } from "./domain"

export interface EmployeeDetailResponse {
  employee: Omit<ScopedEmployeeItem, "profileId" | "userId"> & {
    id: string
    supervisorCode: string | null
    supervisorPhone: string | null
    requiredDailyMinutes: number | null
  }
  attendanceSummary: {
    totalDays: number
    presentDays: number
    lateDays: number
    totalWorkedMinutes: number
    totalLateMinutes: number
  }
  gradeSummary: {
    evaluationsCount: number
    avgScore: number
    bestScore: number
  }
  recentAttendance: {
    id: string
    attendanceDate: string
    status: string
    checkInAt: string | null
    checkOutAt: string | null
    lateMinutes: number
    workedMinutes: number
    locationLabel: string
    notes: string | null
  }[]
  recentReports: {
    id: string
    reportDate: string
    status: string
    morningWorkLocation: string | null
    plannedActivities: string | null
    completedActivities: string | null
    pendingActivities: string | null
    challengesAndComments: string | null
    attachmentUrls: string[]
  }[]
  recentGrades: {
    id: string
    evaluationDate: string
    totalScore: number
    letterGrade: string
    isAutoCalculated: boolean
    evaluatorName: string | null
    remarks: string | null
  }[]
  awards: {
    id: string
    periodKey: string
    periodLabel: string
    winnerAvgScore: string | number | null
    winnerLetterGrade: string | null
  }[]
  directReports: {
    id: string
    employeeCode: string
    name: string
    jobTitle: string
    image: string | null
  }[]
}
