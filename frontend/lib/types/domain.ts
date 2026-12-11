export interface ScopedEmployeeItem {
  profileId: string
  userId: string
  employeeCode: string
  name: string
  email: string
  image: string | null
  role: string
  banned: boolean
  isActive: boolean
  isAdminDelegate?: boolean
  departmentId: string
  departmentName: string
  departmentCode: string
  supervisorId: string | null
  supervisorName: string | null
  shiftId: string | null
  shiftName: string | null
  shiftStartTime: string | null
  shiftEndTime: string | null
  isFlexibleShift: boolean
  workingDays: string[]
  jobTitle: string
  phone: string
  hireDate: string
}

export interface RankedPerformanceRow {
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

export interface RankedAttendanceRow {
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

export interface RankingPeriodData {
  bestEmployee: RankedPerformanceRow | null
  performance: RankedPerformanceRow[]
  attendance: RankedAttendanceRow[]
}

export interface MonthlyArchiveBookItem {
  periodKey: string
  periodYear: number
  periodMonth: number
  periodLabel: string
  isArchived: boolean
  isRunningMonth: boolean
  archiveId: string | null
  winnerEmployeeCode: string | null
  winnerName: string | null
  winnerImage: string | null
  winnerDepartment: string | null
  winnerSupervisor: string | null
  winnerAvgScore: number | null
  winnerLetterGrade: string | null
  winnerEvaluationsCount: number
  winnerDaysPresent: number
  winnerOnTimeRate: number
  totalRankedStaff: number
  generatedAt: string | null
  generatedByName: string | null
  notes: string | null
}

export type { DailyWinnerBookItem } from "./rankings"
