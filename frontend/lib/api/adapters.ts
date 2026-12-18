import {
  addDaysToDateString,
  formatPeriodMonthLabel,
  getEatMonthRange,
  getEatWeekRange,
} from "@/lib/timezone"
import type { AuditPageData } from "@/lib/types/audit"
import type {
  MonthlyArchiveBookItem,
  RankingPeriodData,
  ScopedEmployeeItem,
} from "@/lib/types/domain"
import type { EmployeeDetailResponse } from "@/lib/types/employee-detail"
import type { LeavePagePayload, LeaveRequestItem } from "@/lib/types/leave"
import type { ApiRequest, PageLoader } from "@/lib/types/loaders"
import type {
  AnalyticsData,
  AttendanceData,
  DashboardData,
  EmployeesData,
  GradingData,
  RankingsData,
  DailyReportsData as ReportsData,
  ShiftsData,
} from "@/lib/types/portal"
import type { DailyWinnerBookItem } from "@/lib/types/rankings"
import type {
  TaskEntryItem,
  TaskRecipientOption,
  TasksPagePayload,
} from "@/lib/types/tasks"
import { apiPath } from "./paths"

export function createLoaders(apiRequest: ApiRequest) {
  type EmployeeWire = Omit<ScopedEmployeeItem, "profileId" | "userId"> & {
    id: string
  }
  function employee(row: EmployeeWire): ScopedEmployeeItem {
    return { ...row, profileId: row.id, userId: row.id }
  }
  function option<T extends { id: string; name: string; employeeCode: string }>(
    row: T
  ) {
    return { ...row, profileId: row.id }
  }

  function parameters(
    params: URLSearchParams,
    aliases: Record<string, string> = {}
  ) {
    const result = new URLSearchParams(params)
    for (const [from, to] of Object.entries(aliases)) {
      const value = result.get(from)
      if (value !== null) {
        result.set(to, value)
        if (from !== to) result.delete(from)
      }
    }
    return result
  }

  const loadDashboard: PageLoader<DashboardData> = async (
    params,
    _session,
    signal
  ) => {
    const body = await apiRequest<
      Omit<DashboardData, "dailyBoard"> & {
        dailyBoard: (Omit<DashboardData["dailyBoard"][number], "profileId"> & {
          id: string
        })[]
      }
    >(apiPath("/dashboard", parameters(params, { q: "search" })), { signal })
    return {
      ...body,
      dailyBoard: body.dailyBoard.map((row) => ({ ...row, profileId: row.id })),
    }
  }

  const loadEmployees: PageLoader<EmployeesData> = async (
    params,
    _,
    signal
  ) => {
    const body = await apiRequest<
      Omit<EmployeesData, "employees" | "supervisors"> & {
        employees: EmployeeWire[]
        supervisors: Array<{ id: string; name: string; employeeCode: string }>
      }
    >(
      apiPath(
        "/employees",
        parameters(params, {
          q: "search",
          dept: "departmentId",
          sup: "supervisorId",
          shift: "shiftId",
        })
      ),
      { signal }
    )
    return {
      ...body,
      employees: body.employees.map(employee),
      supervisors: body.supervisors.map(option),
    }
  }

  const loadShifts: PageLoader<ShiftsData> = async (_, _session, signal) => {
    const body = await apiRequest<
      Omit<ShiftsData, "employees"> & {
        employees: Array<{
          id: string
          name: string
          employeeCode: string
          image: string | null
          shiftId: string | null
        }>
      }
    >("/shifts", { signal })
    return {
      ...body,
      employees: body.employees.map((row) => ({
        ...option(row),
        shiftName:
          body.shifts.find((shift) => shift.id === row.shiftId)?.name ?? null,
      })),
    }
  }

  type AttendanceRecord = AttendanceData["history"][number]
  type AttendanceWireRecord = Omit<
    AttendanceRecord,
    | "employeeEmail"
    | "departmentCode"
    | "departmentName"
    | "departmentId"
    | "checkOutLat"
    | "checkOutLng"
    | "checkOutLocationMode"
    | "checkOutManualLocation"
  > &
    Partial<AttendanceRecord>
  const loadAttendance: PageLoader<AttendanceData> = async (
    params,
    _,
    signal
  ) => {
    const query = new URLSearchParams()
    for (const key of [
      "date",
      "startDate",
      "endDate",
      "page",
      "pageSize",
      "status",
      "employeeId",
      "departmentId",
      "supervisorId",
      "shiftId",
      "locationMode",
      "sort",
    ]) {
      const value = params.get(key)
      if (value) query.set(key, value)
    }
    if (params.get("q")) query.set("search", params.get("q")!)
    if (params.get("emp") && !query.has("employeeId"))
      query.set("employeeId", params.get("emp")!)
    if (params.get("dept") && !query.has("departmentId"))
      query.set("departmentId", params.get("dept")!)
    if (params.get("sup") && !query.has("supervisorId"))
      query.set("supervisorId", params.get("sup")!)
    if (params.get("shift") && !query.has("shiftId"))
      query.set("shiftId", params.get("shift")!)
    if (params.get("loc") && !query.has("locationMode"))
      query.set("locationMode", params.get("loc")!)
    const body = await apiRequest<{
      todayEat: string
      selectedDate: string
      startDate?: string
      endDate?: string
      myTodayAttendance: AttendanceData["todayOwnRecord"]
      summary?: AttendanceData["summary"]
      filterOptions?: AttendanceData["filterOptions"]
      records: AttendanceWireRecord[]
      mapPins: AttendanceWireRecord[]
      mapSummary: AttendanceData["mapSummary"]
      pagination: AttendanceData["pagination"]
      filters: {
        date: string
        startDate?: string
        endDate?: string
        status: string
        search: string
        employeeId?: string
        departmentId?: string
        supervisorId?: string
        shiftId?: string
        locationMode?: string
        sort?: string
      }
    }>(apiPath("/attendance", query), { signal })
    const history = body.records.map((row) => ({
      employeeEmail: "",
      departmentCode: "",
      departmentName: "",
      departmentId: "",
      checkOutLat: null,
      checkOutLng: null,
      checkOutLocationMode: null,
      checkOutManualLocation: null,
      ...row,
    }))
    return {
      todayEat: body.todayEat,
      startDate: body.startDate ?? body.selectedDate,
      endDate: body.endDate ?? body.selectedDate,
      todayOwnRecord: body.myTodayAttendance,
      summary: body.summary,
      filterOptions: body.filterOptions,
      history,
      mapRecords: body.mapPins.map((row) => ({
        ...row,
        departmentId: row.departmentId ?? "",
      })) as AttendanceData["mapRecords"],
      mapSummary: body.mapSummary,
      pagination: body.pagination,
      filters: {
        search: body.filters.search,
        status: body.filters.status,
        startDate: body.filters.startDate ?? body.filters.date,
        endDate: body.filters.endDate ?? body.filters.date,
        employeeId: body.filters.employeeId ?? "",
        departmentId: body.filters.departmentId ?? "all",
        supervisorId: body.filters.supervisorId ?? "all",
        shiftId: body.filters.shiftId ?? "all",
        locationMode: body.filters.locationMode ?? "all",
        sort: body.filters.sort ?? "newest",
      },
    }
  }

  const loadReports: PageLoader<ReportsData> = (params, _, signal) =>
    apiRequest(apiPath("/reports/daily", parameters(params, { q: "search" })), {
      signal,
    })

  const loadGrading: PageLoader<GradingData> = async (params, _, signal) => {
    type Item = GradingData["items"][number]
    const body = await apiRequest<
      Omit<GradingData, "items"> & {
        items: (Omit<
          Item,
          "grade" | "autoSuggested" | "supervisorName" | "attendance" | "report"
        > & {
          attendance: Omit<NonNullable<Item["attendance"]>, "location"> | null
          report: Omit<
            NonNullable<Item["report"]>,
            "morningWorkLocation"
          > | null
          existingGrade:
            | (Omit<NonNullable<Item["grade"]>, "remarks"> & {
                remarks: string | null
              })
            | null
          autoPreview: Item["autoSuggested"]
          supervisorName?: string
        })[]
      }
    >(apiPath("/grading", params), { signal })
    return {
      ...body,
      items: body.items.map((row) => ({
        ...row,
        supervisorName: row.supervisorName ?? "",
        attendance: row.attendance
          ? { ...row.attendance, location: "Not provided" }
          : null,
        report: row.report
          ? { ...row.report, morningWorkLocation: null }
          : null,
        grade: row.existingGrade
          ? { ...row.existingGrade, remarks: row.existingGrade.remarks ?? "" }
          : null,
        autoSuggested: row.autoPreview,
      })),
    }
  }

  type TaskWire = Omit<
    TaskEntryItem,
    "senderProfileId" | "recipientProfileId" | "delegatedChildren"
  > & {
    senderId: string
    recipientId: string
    delegatedChildren: (Omit<
      TaskEntryItem["delegatedChildren"][number],
      "recipientProfileId"
    > & { recipientId: string })[]
  }
  const loadTasks: PageLoader<TasksPagePayload> = async (
    params,
    _session,
    signal
  ) => {
    const body = await apiRequest<
      Omit<
        TasksPagePayload,
        | "viewerProfileId"
        | "recipients"
        | "inboxTasks"
        | "sentTasks"
        | "allOrgTasks"
        | "reviewTasks"
      > & {
        viewerId: string
        recipients: (Omit<TaskRecipientOption, "profileId"> & { id: string })[]
        inboxTasks: TaskWire[]
        sentTasks: TaskWire[]
        allOrgTasks: TaskWire[]
        reviewTasks?: TaskWire[]
      }
    >(apiPath("/tasks", parameters(params, { q: "search" })), { signal })
    const task = (row: TaskWire): TaskEntryItem => ({
      ...row,
      senderProfileId: row.senderId,
      recipientProfileId: row.recipientId,
      reviewHistory: Array.isArray(row.reviewHistory) ? row.reviewHistory : [],
      delegatedChildren: row.delegatedChildren.map((child) => ({
        ...child,
        recipientProfileId: child.recipientId,
      })),
    })
    return {
      ...body,
      viewerProfileId: body.viewerId,
      recipients: body.recipients.map((row) => ({ ...row, profileId: row.id })),
      inboxTasks: body.inboxTasks.map(task),
      sentTasks: body.sentTasks.map(task),
      allOrgTasks: body.allOrgTasks.map(task),
      reviewTasks: (body.reviewTasks ?? []).map(task),
    }
  }

  const loadLeave: PageLoader<LeavePagePayload> = async (
    params,
    session,
    signal
  ) => {
    const body = await apiRequest<{
      todayEat: string
      viewerRole: string
      requests: (LeaveRequestItem & {
        departmentName?: string
        canReview: boolean
      })[]
      summary: LeavePagePayload["summary"] & {
        teamPendingCount: number
        teamApprovedCount: number
        teamRejectedCount: number
        teamCancelledCount: number
        minePendingCount: number
        mineApprovedCount: number
        mineRejectedCount: number
        mineCancelledCount: number
      }
      pagination: LeavePagePayload["pagination"]
      filters: LeavePagePayload["filters"]
    }>(apiPath("/leave", parameters(params, { q: "search" })), { signal })
    const rows = body.requests.map((row) => ({
      ...row,
      departmentCode: row.departmentCode ?? "",
    }))
    const mine = rows.filter((row) => row.employeeId === session.user.id)
    const team = rows.filter((row) => row.employeeId !== session.user.id)
    return {
      todayEat: body.todayEat,
      viewerRole: session.user.role,
      viewerProfileId: session.profile?.id ?? null,
      canReviewTeam: session.user.role !== "employee",
      myRequests: mine,
      teamRequests: team,
      pagination: body.pagination,
      filters: body.filters,
      summary: {
        mineTotalCount: body.summary.mineTotalCount,
        teamTotalCount: body.summary.teamTotalCount,
        pendingReviewCount: body.summary.pendingReviewCount,
        pendingCount:
          body.filters.tab === "team"
            ? body.summary.teamPendingCount
            : body.summary.minePendingCount,
        approvedCount:
          body.filters.tab === "team"
            ? body.summary.teamApprovedCount
            : body.summary.mineApprovedCount,
        rejectedCount:
          body.filters.tab === "team"
            ? body.summary.teamRejectedCount
            : body.summary.mineRejectedCount,
        cancelledCount:
          body.filters.tab === "team"
            ? body.summary.teamCancelledCount
            : body.summary.mineCancelledCount,
      },
    }
  }

  const loadAudit: PageLoader<AuditPageData> = (params, _, signal) =>
    apiRequest(
      apiPath("/audit", parameters(params, { group: "actionGroup" })),
      {
        signal,
      }
    )

  const loadAnalytics: PageLoader<AnalyticsData> = async (
    params,
    _,
    signal
  ) => {
    const body = await apiRequest<
      Omit<AnalyticsData, "employees" | "supervisors"> & {
        employees: Array<{ id: string; name: string; employeeCode: string }>
        supervisors: Array<{ id: string; name: string; employeeCode: string }>
      }
    >(
      apiPath(
        "/analytics",
        parameters(params, {
          supervisor: "supervisorId",
          employee: "employeeId",
        })
      ),
      { signal }
    )
    return {
      ...body,
      employees: body.employees.map(option),
      supervisors: body.supervisors.map(option),
    }
  }

  type ArchiveWire = Omit<
    MonthlyArchiveBookItem,
    "archiveId" | "isArchived" | "isRunningMonth" | "winnerImage"
  > & { id: string }
  type RankingEntry = {
    employeeId: string | null
    employeeCode: string
    employeeName: string
    departmentName: string
    supervisorName: string
    avgScore: number
    letterGrade: string
    evaluationsCount: number
    daysPresent: number
    onTimeRate: number
    totalLateMinutes: number
    totalWorkedMinutes: number
  }
  const emptyPeriod = (): RankingPeriodData => ({
    bestEmployee: null,
    performance: [],
    attendance: [],
  })
  const loadRankings: PageLoader<RankingsData> = async (
    params,
    session,
    signal
  ) => {
    const body = await apiRequest<{
      todayEat: string
      currentMonthKey: string
      selectedPeriodKey: string | null
      rankingsPublished: boolean
      archives: ArchiveWire[]
      selectedArchiveEntries: RankingEntry[]
      daily: RankingPeriodData
      weekly: RankingPeriodData
      monthly: RankingPeriodData
      dailyBooks: DailyWinnerBookItem[]
      runningMonth: Omit<
        RankingsData["runningMonthInfo"],
        "releaseDate" | "evaluationsCount" | "rankedStaffCount"
      >
    }>(apiPath("/rankings", params), { signal })
    const books = body.archives.map((row) => ({
      ...row,
      archiveId: row.id,
      isArchived: true,
      isRunningMonth: row.periodKey === body.currentMonthKey,
      winnerImage: null,
    }))
    const selected =
      books.find((row) => row.periodKey === body.selectedPeriodKey) ?? null
    const monthRange = getEatMonthRange(body.todayEat)
    const selectedDay = params.get("day") || body.todayEat
    const entries = body.selectedArchiveEntries
    const performance = entries
      .filter((row) => row.evaluationsCount > 0)
      .map((row) => ({
        employeeId: row.employeeId ?? "",
        employeeCode: row.employeeCode,
        name: row.employeeName,
        image: null,
        departmentName: row.departmentName,
        supervisorName: row.supervisorName,
        avgScore: row.avgScore,
        letterGrade: row.letterGrade,
        evaluationsCount: row.evaluationsCount,
      }))
    const archivedPeriod: RankingPeriodData = {
      bestEmployee: selected?.winnerEmployeeCode
        ? (performance.find(
            (row) => row.employeeCode === selected.winnerEmployeeCode
          ) ?? null)
        : null,
      performance,
      attendance: entries.map((row) => ({
        ...row,
        employeeId: row.employeeId ?? "",
        name: row.employeeName,
        image: null,
      })),
    }
    const liveSelected = params.get("period") === body.currentMonthKey
    return {
      todayEat: body.todayEat,
      weekRange: getEatWeekRange(body.todayEat),
      monthRange,
      currentMonthKey: body.currentMonthKey,
      currentMonthLabel: formatPeriodMonthLabel(body.currentMonthKey),
      selectedPeriodKey: liveSelected
        ? body.currentMonthKey
        : (selected?.periodKey ?? body.currentMonthKey),
      selectedPeriodLabel: liveSelected
        ? formatPeriodMonthLabel(body.currentMonthKey)
        : (selected?.periodLabel ??
          formatPeriodMonthLabel(body.currentMonthKey)),
      rankingsPublished: body.rankingsPublished,
      rankingsPublishedAt: null,
      currentProfileId: session.profile?.id ?? null,
      runningMonthInfo: {
        ...body.runningMonth,
        releaseDate: addDaysToDateString(monthRange.end, 1),
      },
      latestFinalizedBook: books[0] ?? null,
      latestDailyWinnerBook:
        body.dailyBooks.find((row) => row.winnerEmployeeId) ?? null,
      daily: body.daily ?? emptyPeriod(),
      weekly: body.weekly ?? emptyPeriod(),
      monthly: body.monthly ?? emptyPeriod(),
      dailyBooks: body.dailyBooks,
      dailyRange:
        params.get("dailyMonth") &&
        /^\d{4}-\d{2}$/.test(params.get("dailyMonth")!)
          ? {
              start: getEatMonthRange(`${params.get("dailyMonth")}-01`).start,
              end:
                params.get("dailyMonth") === body.currentMonthKey
                  ? body.todayEat
                  : getEatMonthRange(`${params.get("dailyMonth")}-01`).end,
            }
          : {
              start: addDaysToDateString(body.todayEat, -29),
              end: body.todayEat,
            },
      selectedDailyWindow: params.get("dailyMonth") || "last30",
      selectedDay,
      selectedDayRankings: body.daily ?? emptyPeriod(),
      selectedArchive: {
        isArchived: !liveSelected && Boolean(selected),
        isRunningMonth: liveSelected || !selected,
        archiveId: liveSelected ? null : (selected?.archiveId ?? null),
        generatedAt: liveSelected ? null : (selected?.generatedAt ?? null),
        generatedByName: liveSelected
          ? null
          : (selected?.generatedByName ?? null),
        notes: liveSelected ? null : (selected?.notes ?? null),
        period: liveSelected ? (body.monthly ?? emptyPeriod()) : archivedPeriod,
      },
      archiveBooks: books,
      availableYears: [
        ...new Set([
          Number(body.currentMonthKey.slice(0, 4)),
          ...books.map((row) => row.periodYear),
        ]),
      ].sort((a, b) => b - a),
    }
  }

  const loadEmployeeDetail: PageLoader<EmployeeDetailResponse> = (
    _,
    _session,
    signal,
    route
  ) => {
    const id = typeof route.id === "string" ? route.id : ""
    return apiRequest(`/employees/${encodeURIComponent(id)}`, { signal })
  }

  return {
    loadDashboard,
    loadEmployees,
    loadShifts,
    loadAttendance,
    loadReports,
    loadGrading,
    loadTasks,
    loadLeave,
    loadAudit,
    loadAnalytics,
    loadRankings,
    loadEmployeeDetail,
  }
}
