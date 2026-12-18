import type { AppRole } from "@/lib/permissions"
import type { Pagination } from "./pagination"

import type { AutoRubricBreakdown } from "./grading"

import type {
  MonthlyArchiveBookItem,
  RankingPeriodData,
  ScopedEmployeeItem,
} from "./domain"

import type { DailyWinnerBookItem } from "./rankings"

import type { ExportAnalyticsPayload } from "./analytics"

import type {
  AttendanceCheckoutEvent,
  AttendanceMapRecord,
} from "./attendance"

export interface DashboardPayload {
  pagination: Pagination
  filters: { search: string; status: string }
  todayEat: string
  rankingsPublished?: boolean
  kpis: {
    totalEmployees: number
    presentToday: number
    absentToday: number
    lateArrivals: number
    checkedOutToday: number
    pendingReports: number
    awaitingGrading: number
  }
  dailyBoard: Array<{
    profileId: string
    employeeCode: string
    name: string
    image: string | null
    jobTitle: string
    shiftName: string
    supervisorName: string
    attendanceStatus: string
    checkInAt: string | null
    checkOutAt: string | null
    lateMinutes: number
    workedMinutes: number
    locationLabel: string
    reportStatus: string
    morningWorkLocation: string | null
    totalScore: number | null
    letterGrade: string | null
  }>
  topPerformers: Array<{
    employeeId: string
    employeeCode: string
    name: string
    image: string | null
    jobTitle: string
    avgScore: number
    avgLetterGrade: string
    count: number
  }>
  attentionNeeded: Array<{
    employeeId: string
    employeeCode: string
    name: string
    image?: string | null
    jobTitle: string
    avgScore: number
    avgLetterGrade: string
    count: number
  }>
  personalSummary: {
    todayAttendance: {
      status: string
      checkInAt: Date | string | null
      checkOutAt: Date | string | null
      lateMinutes: number
      workedMinutes: number
      checkInManualLocation: string | null
      checkInLat: string | null
      checkInLng: string | null
    } | null
    todayReport: {
      status: string
      morningSubmittedAt: Date | string | null
      eveningSubmittedAt: Date | string | null
      morningWorkLocation: string | null
    } | null
    todayGrade: {
      totalScore: number
      letterGrade: string
      remarks: string | null
      isAutoCalculated: boolean
    } | null
    monthDaysPresent: number
    monthOnTimeRate: number
    latestGradeIsProvisional: boolean
    latestGrade: string | null
    latestScore: number | null
    latestFinalizedLabel?: string | null
    latestChampionName?: string | null
    latestChampionGrade?: string | null
  }
}

export interface EmployeesViewProps {
  currentUserId: string
  todayEat: string
  data: {
    employees: ScopedEmployeeItem[]
    departments: Array<{ id: string; name: string; code: string }>
    allDepartments?: Array<{
      id: string
      name: string
      code: string
      description: string | null
      isActive: boolean
      memberCount: number
    }>
    shifts: Array<{
      id: string
      name: string
      startTime: string
      endTime: string
      isFlexible: boolean
    }>
    supervisors: Array<{
      profileId: string
      employeeCode: string
      name: string
    }>
    pagination: {
      page: number
      pageSize: number
      totalCount: number
      totalPages: number
      totalDirectoryCount: number
    }
    filters: {
      search: string
      role: string
      departmentId: string
      supervisorId: string
      shiftId: string
      status: string
    }
  }
}

export interface AttendanceViewProps {
  role: AppRole
  viewerId?: string
  hasAdminAccess?: boolean
  isOwnerSuperAdmin?: boolean
  shiftLabel: string
  data: {
    todayEat: string
    startDate: string
    endDate?: string
    filters: {
      search: string
      status: string
      startDate?: string
      endDate?: string
      employeeId?: string
      departmentId?: string
      supervisorId?: string
      shiftId?: string
      locationMode?: string
      sort?: string
    }
    summary?: {
      totalCount: number
      presentCount: number
      lateCount: number
      activeCount: number
      checkedOutCount: number
      earlyCheckoutCount: number
      undoCount: number
    }
    filterOptions?: {
      departments: Array<{ id: string; name: string; code: string }>
      supervisors: Array<{ id: string; name: string; employeeCode: string }>
      shifts: Array<{ id: string; name: string }>
      employees?: Array<{ id: string; name: string; employeeCode: string }>
    }
    todayOwnRecord: {
      id: string
      status: string
      lateMinutes: number
      workedMinutes: number
      checkInAt: Date | string | null
      checkOutAt: Date | string | null
      checkInLocationMode: string | null
      checkInManualLocation: string | null
      checkInLat: string | null
      checkInLng: string | null
      checkInAccuracy?: number | null
      checkOutManualLocation?: string | null
      checkOutLat?: string | null
      checkOutLng?: string | null
      isEarlyCheckout?: boolean
      earlyCheckoutMinutes?: number
      checkoutUndoCount?: number
      canUndoCheckOut?: boolean
      notes?: string | null
      checkoutEvents?: AttendanceCheckoutEvent[]
    } | null
    mapSummary: { limit: number; count: number; mayBeTruncated: boolean }
    mapRecords: Array<AttendanceMapRecord & { departmentId: string }>
    history: Array<AttendanceMapRecord & { departmentId: string }>
    pagination: {
      page: number
      pageSize: number
      totalCount: number
      totalPages: number
    }
  }
}

export interface GradingItem {
  employeeId: string
  employeeCode: string
  name: string
  image: string | null
  jobTitle: string
  supervisorName: string
  isOnApprovedLeave?: boolean
  attendance: {
    status: string
    checkInAt: string | null
    checkOutAt: string | null
    lateMinutes: number
    workedMinutes: number
    location: string
  } | null
  report: {
    status: string
    plannedActivities: string | null
    morningWorkLocation: string | null
    completedActivities: string | null
    pendingActivities: string | null
    challengesAndComments: string | null
    attachmentUrls?: string[]
  } | null
  autoSuggested: AutoRubricBreakdown
  grade: {
    taskCompletionScore: number
    workQualityScore: number
    timelyReportingScore: number
    productivityScore: number
    disciplineTeamworkScore: number
    totalScore: number
    letterGrade: string
    isAutoCalculated: boolean
    remarks: string
  } | null
}

export type GradingData = {
  pagination: Pagination
  filters: { search: string; mode: string }
  summary: {
    totalStaff: number
    gradedCount: number
    manualCount: number
    autoCount: number
    awaitingGradingCount: number
    avgScore: number
  }
  todayEat: string
  evaluationDate: string
  items: GradingItem[]
}

export interface ShiftItem {
  id: string
  name: string
  startTime: string
  endTime: string
  gracePeriodMinutes: number
  isFlexible: boolean
  requiredDailyMinutes: number
  workingDays: string[]
  isActive: boolean
  assignedCount: number
}

export type ShiftsData = {
  shifts: ShiftItem[]
  employees: Array<
    DirectoryOption & {
      image: string | null
      shiftId: string | null
      shiftName: string | null
    }
  >
}

export interface ReportEntry {
  isAutoCalculated: boolean | null
  employeeId: string
  employeeCode: string
  employeeName: string
  employeeImage: string | null
  jobTitle: string
  supervisorName: string
  reportId: string | null
  reportDate: string
  status: string
  isOnApprovedLeave?: boolean
  plannedActivities: string | null
  morningWorkLocation: string | null
  morningSubmittedAt: string | null
  completedActivities: string | null
  pendingActivities: string | null
  challengesAndComments: string | null
  eveningSubmittedAt: string | null
  updatedAt?: string | null
  isEdited?: boolean
  attachmentUrls: string[]
  totalScore: number | null
  letterGrade: string | null
}

export interface ReportSummary {
  totalDirectoryCount: number
  gradedCount: number
  completedCount: number
  morningCount: number
  onLeaveCount?: number
  missingCount: number
}

export type DailyReportsData = {
  todayEat: string
  reportDate: string
  statusFilter: string
  filters: {
    reportDate: string
    status: string
    search: string
  }
  hasCheckedInToday: boolean
  isOnApprovedLeaveToday?: boolean
  autoGpsLocation: string
  myTodayReport: {
    status: string
    plannedActivities: string | null
    morningWorkLocation: string | null
    morningSubmittedAt: Date | string | null
    completedActivities: string | null
    pendingActivities: string | null
    challengesAndComments: string | null
    eveningSubmittedAt: Date | string | null
    attachmentUrls?: string[]
  } | null
  suggestedLocation: string
  activeTasks?: Array<{
    id: string
    title: string
    priority: string
    dueDate: string | null
    isOverdue: boolean
  }>
  summary: ReportSummary
  entries: ReportEntry[]
  pagination: {
    page: number
    pageSize: number
    totalCount: number
    totalPages: number
    totalDirectoryCount: number
  }
}

export interface RunningMonthInfo {
  periodKey: string
  periodLabel: string
  isArchived: boolean
  currentDay: number
  totalDays: number
  daysRemaining: number
  progressPct: number
  releaseDate: string
}

export type RankingsData = {
  todayEat: string
  weekRange: { start: string; end: string }
  monthRange: { start: string; end: string }
  currentMonthKey: string
  currentMonthLabel: string
  selectedPeriodKey: string
  selectedPeriodLabel: string
  rankingsPublished: boolean
  rankingsPublishedAt: string | null
  currentProfileId: string | null
  runningMonthInfo: RunningMonthInfo
  latestFinalizedBook: MonthlyArchiveBookItem | null
  latestDailyWinnerBook: DailyWinnerBookItem | null
  daily: RankingPeriodData
  weekly: RankingPeriodData
  monthly: RankingPeriodData
  dailyBooks: DailyWinnerBookItem[]
  dailyRange: { start: string; end: string }
  selectedDailyWindow: string
  selectedDay: string
  selectedDayRankings: RankingPeriodData
  selectedArchive: {
    isArchived: boolean
    isRunningMonth: boolean
    archiveId: string | null
    generatedAt: string | null
    generatedByName: string | null
    notes: string | null
    period: RankingPeriodData
  }
  archiveBooks: MonthlyArchiveBookItem[]
  availableYears: number[]
}

export interface AnalyticsViewProps {
  userId: string
  role: AppRole
  selectedSupervisorId: string
  selectedEmployeeId: string
  data: ExportAnalyticsPayload & {
    pagination: Record<
      "attendance" | "reports" | "grades",
      { page: number; pageSize: number; totalPages: number; totalCount: number }
    >
    supervisors: DirectoryOption[]
    employees: DirectoryOption[]
  }
}

export type DashboardData = DashboardPayload

export type EmployeesData = EmployeesViewProps["data"]

export type AttendanceData = AttendanceViewProps["data"]

export type AnalyticsData = AnalyticsViewProps["data"]

export interface DirectoryOption {
  profileId: string
  name: string
  employeeCode: string
}
