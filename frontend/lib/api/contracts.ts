// Generated from lib/types by scripts/generate-contracts.mjs. Regenerate when DTO types change.
import { z } from "zod"
import { ApiError } from "./errors"
import { redactMetadata } from "./redact"
const contracts = {
  dashboard: z.object({
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
    }),
    filters: z.object({ search: z.string(), status: z.string() }),
    todayEat: z.string(),
    rankingsPublished: z.union([z.literal(false), z.literal(true)]).optional(),
    kpis: z.object({
      totalEmployees: z.number().finite(),
      presentToday: z.number().finite(),
      absentToday: z.number().finite(),
      lateArrivals: z.number().finite(),
      checkedOutToday: z.number().finite(),
      pendingReports: z.number().finite(),
      awaitingGrading: z.number().finite(),
    }),
    dailyBoard: z.array(
      z.object({
        profileId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        image: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        shiftName: z.string(),
        supervisorName: z.string(),
        attendanceStatus: z.string(),
        checkInAt: z.union([z.null(), z.string()]),
        checkOutAt: z.union([z.null(), z.string()]),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        locationLabel: z.string(),
        reportStatus: z.string(),
        morningWorkLocation: z.union([z.null(), z.string()]),
        totalScore: z.union([z.null(), z.number().finite()]),
        letterGrade: z.union([z.null(), z.string()]),
      })
    ),
    topPerformers: z.array(
      z.object({
        employeeId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        image: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        avgScore: z.number().finite(),
        avgLetterGrade: z.string(),
        count: z.number().finite(),
      })
    ),
    attentionNeeded: z.array(
      z.object({
        employeeId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        image: z.union([z.null(), z.string()]).optional(),
        jobTitle: z.string(),
        avgScore: z.number().finite(),
        avgLetterGrade: z.string(),
        count: z.number().finite(),
      })
    ),
    personalSummary: z.object({
      todayAttendance: z.union([
        z.null(),
        z.object({
          status: z.string(),
          checkInAt: z.union([
            z.null(),
            z.string(),
            z.iso.datetime({ offset: true }),
          ]),
          checkOutAt: z.union([
            z.null(),
            z.string(),
            z.iso.datetime({ offset: true }),
          ]),
          lateMinutes: z.number().finite(),
          workedMinutes: z.number().finite(),
          checkInManualLocation: z.union([z.null(), z.string()]),
          checkInLat: z.union([z.null(), z.string()]),
          checkInLng: z.union([z.null(), z.string()]),
        }),
      ]),
      todayReport: z.union([
        z.null(),
        z.object({
          status: z.string(),
          morningSubmittedAt: z.union([
            z.null(),
            z.string(),
            z.iso.datetime({ offset: true }),
          ]),
          eveningSubmittedAt: z.union([
            z.null(),
            z.string(),
            z.iso.datetime({ offset: true }),
          ]),
          morningWorkLocation: z.union([z.null(), z.string()]),
        }),
      ]),
      todayGrade: z.union([
        z.null(),
        z.object({
          totalScore: z.number().finite(),
          letterGrade: z.string(),
          remarks: z.union([z.null(), z.string()]),
          isAutoCalculated: z.union([z.literal(false), z.literal(true)]),
        }),
      ]),
      monthDaysPresent: z.number().finite(),
      monthOnTimeRate: z.number().finite(),
      latestGradeIsProvisional: z.union([z.literal(false), z.literal(true)]),
      latestGrade: z.union([z.null(), z.string()]),
      latestScore: z.union([z.null(), z.number().finite()]),
      latestFinalizedLabel: z.union([z.null(), z.string()]).optional(),
      latestChampionName: z.union([z.null(), z.string()]).optional(),
      latestChampionGrade: z.union([z.null(), z.string()]).optional(),
    }),
  }),
  employees: z.object({
    employees: z.array(
      z.object({
        profileId: z.string(),
        userId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        email: z.string(),
        image: z.union([z.null(), z.string()]),
        role: z.string(),
        banned: z.union([z.literal(false), z.literal(true)]),
        isActive: z.union([z.literal(false), z.literal(true)]),
        isAdminDelegate: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        departmentId: z.string(),
        departmentName: z.string(),
        departmentCode: z.string(),
        supervisorId: z.union([z.null(), z.string()]),
        supervisorName: z.union([z.null(), z.string()]),
        shiftId: z.union([z.null(), z.string()]),
        shiftName: z.union([z.null(), z.string()]),
        shiftStartTime: z.union([z.null(), z.string()]),
        shiftEndTime: z.union([z.null(), z.string()]),
        isFlexibleShift: z.union([z.literal(false), z.literal(true)]),
        workingDays: z.array(z.string()),
        jobTitle: z.string(),
        phone: z.string(),
        hireDate: z.string(),
      })
    ),
    departments: z.array(
      z.object({ id: z.string(), name: z.string(), code: z.string() })
    ),
    allDepartments: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          code: z.string(),
          description: z.union([z.null(), z.string()]),
          isActive: z.union([z.literal(false), z.literal(true)]),
          memberCount: z.number().finite(),
        })
      )
      .optional(),
    shifts: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        startTime: z.string(),
        endTime: z.string(),
        isFlexible: z.union([z.literal(false), z.literal(true)]),
      })
    ),
    supervisors: z.array(
      z.object({
        profileId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
      })
    ),
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
      totalDirectoryCount: z.number().finite(),
    }),
    filters: z.object({
      search: z.string(),
      role: z.string(),
      departmentId: z.string(),
      supervisorId: z.string(),
      shiftId: z.string(),
      status: z.string(),
    }),
  }),
  shifts: z.object({
    shifts: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        startTime: z.string(),
        endTime: z.string(),
        gracePeriodMinutes: z.number().finite(),
        isFlexible: z.union([z.literal(false), z.literal(true)]),
        requiredDailyMinutes: z.number().finite(),
        workingDays: z.array(z.string()),
        isActive: z.union([z.literal(false), z.literal(true)]),
        assignedCount: z.number().finite(),
      })
    ),
    employees: z.array(
      z.object({
        profileId: z.string(),
        name: z.string(),
        employeeCode: z.string(),
        image: z.union([z.null(), z.string()]),
        shiftId: z.union([z.null(), z.string()]),
        shiftName: z.union([z.null(), z.string()]),
      })
    ),
  }),
  attendance: z.object({
    todayEat: z.string(),
    startDate: z.string(),
    endDate: z.string().optional(),
    filters: z.object({
      search: z.string(),
      status: z.string(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      employeeId: z.string().optional(),
      departmentId: z.string().optional(),
      supervisorId: z.string().optional(),
      shiftId: z.string().optional(),
      locationMode: z.string().optional(),
      sort: z.string().optional(),
    }),
    summary: z
      .object({
        totalCount: z.number().finite(),
        presentCount: z.number().finite(),
        lateCount: z.number().finite(),
        activeCount: z.number().finite(),
        checkedOutCount: z.number().finite(),
        earlyCheckoutCount: z.number().finite(),
        undoCount: z.number().finite(),
      })
      .optional(),
    filterOptions: z
      .object({
        departments: z.array(
          z.object({ id: z.string(), name: z.string(), code: z.string() })
        ),
        supervisors: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            employeeCode: z.string(),
          })
        ),
        shifts: z.array(z.object({ id: z.string(), name: z.string() })),
        employees: z
          .array(
            z.object({
              id: z.string(),
              name: z.string(),
              employeeCode: z.string(),
            })
          )
          .optional(),
      })
      .optional(),
    todayOwnRecord: z.union([
      z.null(),
      z.object({
        id: z.string(),
        status: z.string(),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        checkInAt: z.union([
          z.null(),
          z.string(),
          z.iso.datetime({ offset: true }),
        ]),
        checkOutAt: z.union([
          z.null(),
          z.string(),
          z.iso.datetime({ offset: true }),
        ]),
        checkInLocationMode: z.union([z.null(), z.string()]),
        checkInManualLocation: z.union([z.null(), z.string()]),
        checkInLat: z.union([z.null(), z.string()]),
        checkInLng: z.union([z.null(), z.string()]),
        checkInAccuracy: z.union([z.null(), z.number().finite()]).optional(),
        checkOutManualLocation: z.union([z.null(), z.string()]).optional(),
        checkOutLat: z.union([z.null(), z.string()]).optional(),
        checkOutLng: z.union([z.null(), z.string()]).optional(),
        isEarlyCheckout: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        earlyCheckoutMinutes: z.number().finite().optional(),
        checkoutUndoCount: z.number().finite().optional(),
        canUndoCheckOut: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        notes: z.union([z.null(), z.string()]).optional(),
        checkoutEvents: z
          .array(
            z.object({
              id: z.string(),
              type: z.union([
                z.literal("check_out"),
                z.literal("undo_check_out"),
                z.literal("admin_reopen"),
                z.literal("admin_adjust"),
              ]),
              at: z.string(),
              actorName: z.union([z.null(), z.string()]).optional(),
              locationMode: z
                .union([z.null(), z.literal("gps"), z.literal("manual")])
                .optional(),
              locationLabel: z.union([z.null(), z.string()]).optional(),
              lat: z.union([z.null(), z.string()]).optional(),
              lng: z.union([z.null(), z.string()]).optional(),
              workedMinutes: z.number().finite().optional(),
              isEarly: z.union([z.literal(false), z.literal(true)]).optional(),
              earlyMinutes: z.number().finite().optional(),
              reason: z.union([z.null(), z.string()]).optional(),
            })
          )
          .optional(),
      }),
    ]),
    mapSummary: z.object({
      limit: z.number().finite(),
      count: z.number().finite(),
      mayBeTruncated: z.union([z.literal(false), z.literal(true)]),
    }),
    mapRecords: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string(),
        employeeCode: z.string(),
        employeeName: z.string(),
        employeeEmail: z.string(),
        employeeImage: z.union([z.null(), z.string()]),
        departmentCode: z.string(),
        departmentName: z.string(),
        supervisorName: z.union([z.null(), z.string()]),
        shiftName: z.union([z.null(), z.string()]),
        attendanceDate: z.string(),
        checkInAt: z.union([z.null(), z.string()]),
        checkOutAt: z.union([z.null(), z.string()]),
        status: z.string(),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        checkInLat: z.union([z.null(), z.string()]),
        checkInLng: z.union([z.null(), z.string()]),
        checkInAccuracy: z.union([z.null(), z.number().finite()]),
        checkInLocationMode: z.union([z.null(), z.string()]),
        checkInManualLocation: z.union([z.null(), z.string()]),
        checkOutLat: z.union([z.null(), z.string()]),
        checkOutLng: z.union([z.null(), z.string()]),
        checkOutLocationMode: z.union([z.null(), z.string()]),
        checkOutManualLocation: z.union([z.null(), z.string()]),
        isEarlyCheckout: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        earlyCheckoutMinutes: z.number().finite().optional(),
        checkoutUndoCount: z.number().finite().optional(),
        isAdminAdjusted: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        checkoutEvents: z
          .array(
            z.object({
              id: z.string(),
              type: z.union([
                z.literal("check_out"),
                z.literal("undo_check_out"),
                z.literal("admin_reopen"),
                z.literal("admin_adjust"),
              ]),
              at: z.string(),
              actorName: z.union([z.null(), z.string()]).optional(),
              locationMode: z
                .union([z.null(), z.literal("gps"), z.literal("manual")])
                .optional(),
              locationLabel: z.union([z.null(), z.string()]).optional(),
              lat: z.union([z.null(), z.string()]).optional(),
              lng: z.union([z.null(), z.string()]).optional(),
              workedMinutes: z.number().finite().optional(),
              isEarly: z.union([z.literal(false), z.literal(true)]).optional(),
              earlyMinutes: z.number().finite().optional(),
              reason: z.union([z.null(), z.string()]).optional(),
            })
          )
          .optional(),
        notes: z.union([z.null(), z.string()]),
        departmentId: z.string(),
      })
    ),
    history: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string(),
        employeeCode: z.string(),
        employeeName: z.string(),
        employeeEmail: z.string(),
        employeeImage: z.union([z.null(), z.string()]),
        departmentCode: z.string(),
        departmentName: z.string(),
        supervisorName: z.union([z.null(), z.string()]),
        shiftName: z.union([z.null(), z.string()]),
        attendanceDate: z.string(),
        checkInAt: z.union([z.null(), z.string()]),
        checkOutAt: z.union([z.null(), z.string()]),
        status: z.string(),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        checkInLat: z.union([z.null(), z.string()]),
        checkInLng: z.union([z.null(), z.string()]),
        checkInAccuracy: z.union([z.null(), z.number().finite()]),
        checkInLocationMode: z.union([z.null(), z.string()]),
        checkInManualLocation: z.union([z.null(), z.string()]),
        checkOutLat: z.union([z.null(), z.string()]),
        checkOutLng: z.union([z.null(), z.string()]),
        checkOutLocationMode: z.union([z.null(), z.string()]),
        checkOutManualLocation: z.union([z.null(), z.string()]),
        isEarlyCheckout: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        earlyCheckoutMinutes: z.number().finite().optional(),
        checkoutUndoCount: z.number().finite().optional(),
        isAdminAdjusted: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        checkoutEvents: z
          .array(
            z.object({
              id: z.string(),
              type: z.union([
                z.literal("check_out"),
                z.literal("undo_check_out"),
                z.literal("admin_reopen"),
                z.literal("admin_adjust"),
              ]),
              at: z.string(),
              actorName: z.union([z.null(), z.string()]).optional(),
              locationMode: z
                .union([z.null(), z.literal("gps"), z.literal("manual")])
                .optional(),
              locationLabel: z.union([z.null(), z.string()]).optional(),
              lat: z.union([z.null(), z.string()]).optional(),
              lng: z.union([z.null(), z.string()]).optional(),
              workedMinutes: z.number().finite().optional(),
              isEarly: z.union([z.literal(false), z.literal(true)]).optional(),
              earlyMinutes: z.number().finite().optional(),
              reason: z.union([z.null(), z.string()]).optional(),
            })
          )
          .optional(),
        notes: z.union([z.null(), z.string()]),
        departmentId: z.string(),
      })
    ),
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
    }),
  }),
  "reports/daily": z.object({
    todayEat: z.string(),
    reportDate: z.string(),
    statusFilter: z.string(),
    filters: z.object({
      reportDate: z.string(),
      status: z.string(),
      search: z.string(),
    }),
    hasCheckedInToday: z.union([z.literal(false), z.literal(true)]),
    isOnApprovedLeaveToday: z
      .union([z.literal(false), z.literal(true)])
      .optional(),
    autoGpsLocation: z.string(),
    myTodayReport: z.union([
      z.null(),
      z.object({
        status: z.string(),
        plannedActivities: z.union([z.null(), z.string()]),
        morningWorkLocation: z.union([z.null(), z.string()]),
        morningSubmittedAt: z.union([
          z.null(),
          z.string(),
          z.iso.datetime({ offset: true }),
        ]),
        completedActivities: z.union([z.null(), z.string()]),
        pendingActivities: z.union([z.null(), z.string()]),
        challengesAndComments: z.union([z.null(), z.string()]),
        eveningSubmittedAt: z.union([
          z.null(),
          z.string(),
          z.iso.datetime({ offset: true }),
        ]),
        attachmentUrls: z.array(z.string()).optional(),
      }),
    ]),
    suggestedLocation: z.string(),
    activeTasks: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          priority: z.string(),
          dueDate: z.union([z.null(), z.string()]),
          isOverdue: z.union([z.literal(false), z.literal(true)]),
        })
      )
      .optional(),
    summary: z.object({
      totalDirectoryCount: z.number().finite(),
      gradedCount: z.number().finite(),
      completedCount: z.number().finite(),
      morningCount: z.number().finite(),
      onLeaveCount: z.number().finite().optional(),
      missingCount: z.number().finite(),
    }),
    entries: z.array(
      z.object({
        isAutoCalculated: z.union([
          z.null(),
          z.literal(false),
          z.literal(true),
        ]),
        employeeId: z.string(),
        employeeCode: z.string(),
        employeeName: z.string(),
        employeeImage: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        supervisorName: z.string(),
        reportId: z.union([z.null(), z.string()]),
        reportDate: z.string(),
        status: z.string(),
        isOnApprovedLeave: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        plannedActivities: z.union([z.null(), z.string()]),
        morningWorkLocation: z.union([z.null(), z.string()]),
        morningSubmittedAt: z.union([z.null(), z.string()]),
        completedActivities: z.union([z.null(), z.string()]),
        pendingActivities: z.union([z.null(), z.string()]),
        challengesAndComments: z.union([z.null(), z.string()]),
        eveningSubmittedAt: z.union([z.null(), z.string()]),
        updatedAt: z.union([z.null(), z.string()]).optional(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        attachmentUrls: z.array(z.string()),
        totalScore: z.union([z.null(), z.number().finite()]),
        letterGrade: z.union([z.null(), z.string()]),
      })
    ),
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
      totalDirectoryCount: z.number().finite(),
    }),
  }),
  grading: z.object({
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
    }),
    filters: z.object({ search: z.string(), mode: z.string() }),
    summary: z.object({
      totalStaff: z.number().finite(),
      gradedCount: z.number().finite(),
      manualCount: z.number().finite(),
      autoCount: z.number().finite(),
      awaitingGradingCount: z.number().finite(),
      avgScore: z.number().finite(),
    }),
    todayEat: z.string(),
    evaluationDate: z.string(),
    items: z.array(
      z.object({
        employeeId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        image: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        supervisorName: z.string(),
        isOnApprovedLeave: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
        attendance: z.union([
          z.null(),
          z.object({
            status: z.string(),
            checkInAt: z.union([z.null(), z.string()]),
            checkOutAt: z.union([z.null(), z.string()]),
            lateMinutes: z.number().finite(),
            workedMinutes: z.number().finite(),
            location: z.string(),
          }),
        ]),
        report: z.union([
          z.null(),
          z.object({
            status: z.string(),
            plannedActivities: z.union([z.null(), z.string()]),
            morningWorkLocation: z.union([z.null(), z.string()]),
            completedActivities: z.union([z.null(), z.string()]),
            pendingActivities: z.union([z.null(), z.string()]),
            challengesAndComments: z.union([z.null(), z.string()]),
            attachmentUrls: z.array(z.string()).optional(),
          }),
        ]),
        autoSuggested: z.object({
          taskCompletionScore: z.number().finite(),
          workQualityScore: z.number().finite(),
          timelyReportingScore: z.number().finite(),
          productivityScore: z.number().finite(),
          disciplineTeamworkScore: z.number().finite(),
          totalScore: z.number().finite(),
          letterGrade: z.union([
            z.literal("A"),
            z.literal("B"),
            z.literal("C"),
            z.literal("D"),
            z.literal("F"),
          ]),
          summary: z.string(),
        }),
        grade: z.union([
          z.null(),
          z.object({
            taskCompletionScore: z.number().finite(),
            workQualityScore: z.number().finite(),
            timelyReportingScore: z.number().finite(),
            productivityScore: z.number().finite(),
            disciplineTeamworkScore: z.number().finite(),
            totalScore: z.number().finite(),
            letterGrade: z.string(),
            isAutoCalculated: z.union([z.literal(false), z.literal(true)]),
            remarks: z.string(),
          }),
        ]),
      })
    ),
  }),
  rankings: z.object({
    todayEat: z.string(),
    weekRange: z.object({ start: z.string(), end: z.string() }),
    monthRange: z.object({ start: z.string(), end: z.string() }),
    currentMonthKey: z.string(),
    currentMonthLabel: z.string(),
    selectedPeriodKey: z.string(),
    selectedPeriodLabel: z.string(),
    rankingsPublished: z.union([z.literal(false), z.literal(true)]),
    rankingsPublishedAt: z.union([z.null(), z.string()]),
    currentProfileId: z.union([z.null(), z.string()]),
    runningMonthInfo: z.object({
      periodKey: z.string(),
      periodLabel: z.string(),
      isArchived: z.union([z.literal(false), z.literal(true)]),
      currentDay: z.number().finite(),
      totalDays: z.number().finite(),
      daysRemaining: z.number().finite(),
      progressPct: z.number().finite(),
      releaseDate: z.string(),
    }),
    latestFinalizedBook: z.union([
      z.null(),
      z.object({
        periodKey: z.string(),
        periodYear: z.number().finite(),
        periodMonth: z.number().finite(),
        periodLabel: z.string(),
        isArchived: z.union([z.literal(false), z.literal(true)]),
        isRunningMonth: z.union([z.literal(false), z.literal(true)]),
        archiveId: z.union([z.null(), z.string()]),
        winnerEmployeeCode: z.union([z.null(), z.string()]),
        winnerName: z.union([z.null(), z.string()]),
        winnerImage: z.union([z.null(), z.string()]),
        winnerDepartment: z.union([z.null(), z.string()]),
        winnerSupervisor: z.union([z.null(), z.string()]),
        winnerAvgScore: z.union([z.null(), z.number().finite()]),
        winnerLetterGrade: z.union([z.null(), z.string()]),
        winnerEvaluationsCount: z.number().finite(),
        winnerDaysPresent: z.number().finite(),
        winnerOnTimeRate: z.number().finite(),
        totalRankedStaff: z.number().finite(),
        generatedAt: z.union([z.null(), z.string()]),
        generatedByName: z.union([z.null(), z.string()]),
        notes: z.union([z.null(), z.string()]),
      }),
    ]),
    latestDailyWinnerBook: z.union([
      z.null(),
      z.object({
        date: z.string(),
        dayNumber: z.number().finite(),
        monthShort: z.string(),
        weekdayShort: z.string(),
        winnerEmployeeId: z.union([z.null(), z.string()]),
        winnerEmployeeCode: z.union([z.null(), z.string()]),
        winnerName: z.union([z.null(), z.string()]),
        winnerImage: z.union([z.null(), z.string()]),
        winnerDepartment: z.union([z.null(), z.string()]),
        winnerSupervisor: z.union([z.null(), z.string()]),
        winnerTotalScore: z.union([z.null(), z.number().finite()]),
        winnerLetterGrade: z.union([z.null(), z.string()]),
        winnerAttendanceStatus: z.union([z.null(), z.string()]),
        winnerWorkedMinutes: z.number().finite(),
        evaluatedStaffCount: z.number().finite(),
        presentStaffCount: z.number().finite(),
      }),
    ]),
    daily: z.object({
      bestEmployee: z.union([
        z.null(),
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        }),
      ]),
      performance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        })
      ),
      attendance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          supervisorName: z.string(),
          daysPresent: z.number().finite(),
          onTimeRate: z.number().finite(),
          totalLateMinutes: z.number().finite(),
          totalWorkedMinutes: z.number().finite(),
        })
      ),
    }),
    weekly: z.object({
      bestEmployee: z.union([
        z.null(),
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        }),
      ]),
      performance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        })
      ),
      attendance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          supervisorName: z.string(),
          daysPresent: z.number().finite(),
          onTimeRate: z.number().finite(),
          totalLateMinutes: z.number().finite(),
          totalWorkedMinutes: z.number().finite(),
        })
      ),
    }),
    monthly: z.object({
      bestEmployee: z.union([
        z.null(),
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        }),
      ]),
      performance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        })
      ),
      attendance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          supervisorName: z.string(),
          daysPresent: z.number().finite(),
          onTimeRate: z.number().finite(),
          totalLateMinutes: z.number().finite(),
          totalWorkedMinutes: z.number().finite(),
        })
      ),
    }),
    dailyBooks: z.array(
      z.object({
        date: z.string(),
        dayNumber: z.number().finite(),
        monthShort: z.string(),
        weekdayShort: z.string(),
        winnerEmployeeId: z.union([z.null(), z.string()]),
        winnerEmployeeCode: z.union([z.null(), z.string()]),
        winnerName: z.union([z.null(), z.string()]),
        winnerImage: z.union([z.null(), z.string()]),
        winnerDepartment: z.union([z.null(), z.string()]),
        winnerSupervisor: z.union([z.null(), z.string()]),
        winnerTotalScore: z.union([z.null(), z.number().finite()]),
        winnerLetterGrade: z.union([z.null(), z.string()]),
        winnerAttendanceStatus: z.union([z.null(), z.string()]),
        winnerWorkedMinutes: z.number().finite(),
        evaluatedStaffCount: z.number().finite(),
        presentStaffCount: z.number().finite(),
      })
    ),
    dailyRange: z.object({ start: z.string(), end: z.string() }),
    selectedDailyWindow: z.string(),
    selectedDay: z.string(),
    selectedDayRankings: z.object({
      bestEmployee: z.union([
        z.null(),
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        }),
      ]),
      performance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          departmentName: z.string(),
          supervisorName: z.string(),
          avgScore: z.number().finite(),
          letterGrade: z.string(),
          evaluationsCount: z.number().finite(),
        })
      ),
      attendance: z.array(
        z.object({
          employeeId: z.string(),
          employeeCode: z.string(),
          name: z.string(),
          image: z.union([z.null(), z.string()]),
          supervisorName: z.string(),
          daysPresent: z.number().finite(),
          onTimeRate: z.number().finite(),
          totalLateMinutes: z.number().finite(),
          totalWorkedMinutes: z.number().finite(),
        })
      ),
    }),
    selectedArchive: z.object({
      isArchived: z.union([z.literal(false), z.literal(true)]),
      isRunningMonth: z.union([z.literal(false), z.literal(true)]),
      archiveId: z.union([z.null(), z.string()]),
      generatedAt: z.union([z.null(), z.string()]),
      generatedByName: z.union([z.null(), z.string()]),
      notes: z.union([z.null(), z.string()]),
      period: z.object({
        bestEmployee: z.union([
          z.null(),
          z.object({
            employeeId: z.string(),
            employeeCode: z.string(),
            name: z.string(),
            image: z.union([z.null(), z.string()]),
            departmentName: z.string(),
            supervisorName: z.string(),
            avgScore: z.number().finite(),
            letterGrade: z.string(),
            evaluationsCount: z.number().finite(),
          }),
        ]),
        performance: z.array(
          z.object({
            employeeId: z.string(),
            employeeCode: z.string(),
            name: z.string(),
            image: z.union([z.null(), z.string()]),
            departmentName: z.string(),
            supervisorName: z.string(),
            avgScore: z.number().finite(),
            letterGrade: z.string(),
            evaluationsCount: z.number().finite(),
          })
        ),
        attendance: z.array(
          z.object({
            employeeId: z.string(),
            employeeCode: z.string(),
            name: z.string(),
            image: z.union([z.null(), z.string()]),
            supervisorName: z.string(),
            daysPresent: z.number().finite(),
            onTimeRate: z.number().finite(),
            totalLateMinutes: z.number().finite(),
            totalWorkedMinutes: z.number().finite(),
          })
        ),
      }),
    }),
    archiveBooks: z.array(
      z.object({
        periodKey: z.string(),
        periodYear: z.number().finite(),
        periodMonth: z.number().finite(),
        periodLabel: z.string(),
        isArchived: z.union([z.literal(false), z.literal(true)]),
        isRunningMonth: z.union([z.literal(false), z.literal(true)]),
        archiveId: z.union([z.null(), z.string()]),
        winnerEmployeeCode: z.union([z.null(), z.string()]),
        winnerName: z.union([z.null(), z.string()]),
        winnerImage: z.union([z.null(), z.string()]),
        winnerDepartment: z.union([z.null(), z.string()]),
        winnerSupervisor: z.union([z.null(), z.string()]),
        winnerAvgScore: z.union([z.null(), z.number().finite()]),
        winnerLetterGrade: z.union([z.null(), z.string()]),
        winnerEvaluationsCount: z.number().finite(),
        winnerDaysPresent: z.number().finite(),
        winnerOnTimeRate: z.number().finite(),
        totalRankedStaff: z.number().finite(),
        generatedAt: z.union([z.null(), z.string()]),
        generatedByName: z.union([z.null(), z.string()]),
        notes: z.union([z.null(), z.string()]),
      })
    ),
    availableYears: z.array(z.number().finite()),
  }),
  analytics: z.object({
    period: z.union([
      z.literal("daily"),
      z.literal("weekly"),
      z.literal("monthly"),
    ]),
    refDate: z.string(),
    range: z.object({ start: z.string(), end: z.string() }),
    summary: z.object({
      employeeCount: z.number().finite(),
      attendanceCount: z.number().finite(),
      lateCount: z.number().finite(),
      totalWorkedMinutes: z.number().finite(),
      reportsCount: z.number().finite(),
      gradesCount: z.number().finite(),
      avgScore: z.number().finite(),
    }),
    attendanceLogs: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string().optional(),
        employeeCode: z.string(),
        employeeName: z.string(),
        attendanceDate: z.string(),
        checkInAt: z.union([z.null(), z.string()]),
        checkOutAt: z.union([z.null(), z.string()]),
        status: z.string(),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        locationLabel: z.string(),
      })
    ),
    dailyReports: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string().optional(),
        employeeCode: z.string(),
        employeeName: z.string(),
        reportDate: z.string(),
        morningWorkLocation: z.union([z.null(), z.string()]),
        plannedActivities: z.union([z.null(), z.string()]),
        completedActivities: z.union([z.null(), z.string()]),
        pendingActivities: z.union([z.null(), z.string()]),
        challengesAndComments: z.union([z.null(), z.string()]),
        status: z.string(),
      })
    ),
    performanceGrades: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string().optional(),
        employeeCode: z.string(),
        employeeName: z.string(),
        isAutoCalculated: z.union([z.literal(false), z.literal(true)]),
        evaluationDate: z.string(),
        taskCompletionScore: z.number().finite(),
        workQualityScore: z.number().finite(),
        timelyReportingScore: z.number().finite(),
        productivityScore: z.number().finite(),
        disciplineTeamworkScore: z.number().finite(),
        totalScore: z.number().finite(),
        letterGrade: z.string(),
        remarks: z.union([z.null(), z.string()]),
      })
    ),
    pagination: z.object({
      attendance: z.object({
        page: z.number().finite(),
        pageSize: z.number().finite(),
        totalPages: z.number().finite(),
        totalCount: z.number().finite(),
      }),
      reports: z.object({
        page: z.number().finite(),
        pageSize: z.number().finite(),
        totalPages: z.number().finite(),
        totalCount: z.number().finite(),
      }),
      grades: z.object({
        page: z.number().finite(),
        pageSize: z.number().finite(),
        totalPages: z.number().finite(),
        totalCount: z.number().finite(),
      }),
    }),
    supervisors: z.array(
      z.object({
        profileId: z.string(),
        name: z.string(),
        employeeCode: z.string(),
      })
    ),
    employees: z.array(
      z.object({
        profileId: z.string(),
        name: z.string(),
        employeeCode: z.string(),
      })
    ),
  }),
  tasks: z.object({
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
    }),
    recipientPagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      hasMore: z.union([z.literal(false), z.literal(true)]),
    }),
    filters: z.object({
      search: z.string(),
      section: z.string(),
      status: z.string(),
      priority: z.string(),
    }),
    todayEat: z.string(),
    viewerRole: z.string(),
    viewerIsAdmin: z.union([z.literal(false), z.literal(true)]).optional(),
    viewerProfileId: z.union([z.null(), z.string()]),
    canSendTasks: z.union([z.literal(false), z.literal(true)]),
    recipients: z.array(
      z.object({
        profileId: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        email: z.string(),
        phone: z.string(),
        image: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        departmentCode: z.string(),
        role: z.string(),
      })
    ),
    inboxTasks: z.array(
      z.object({
        id: z.string(),
        parentTaskId: z.union([z.null(), z.string()]),
        parentTaskTitle: z.union([z.null(), z.string()]),
        title: z.string(),
        contentMarkdown: z.string(),
        priority: z.string(),
        status: z.string(),
        dueDate: z.union([z.null(), z.string()]),
        senderProfileId: z.string(),
        senderName: z.string(),
        senderCode: z.string(),
        senderEmail: z.string(),
        senderPhone: z.string(),
        senderImage: z.union([z.null(), z.string()]),
        senderRole: z.string(),
        recipientProfileId: z.string(),
        recipientName: z.string(),
        recipientCode: z.string(),
        recipientEmail: z.string(),
        recipientPhone: z.string(),
        recipientImage: z.union([z.null(), z.string()]),
        recipientRole: z.string(),
        recipientSupervisorId: z.union([z.null(), z.string()]).optional(),
        recipientDepartmentCode: z.string(),
        completionNote: z.union([z.null(), z.string()]),
        completionAttachments: z.array(z.string()),
        completedAt: z.union([z.null(), z.string()]),
        reviewHistory: z
          .array(
            z.object({
              id: z.string(),
              stage: z.union([
                z.literal("employee_submit"),
                z.literal("supervisor_approve"),
                z.literal("supervisor_return"),
                z.literal("admin_approve"),
                z.literal("admin_return"),
              ]),
              actorId: z.string(),
              actorName: z.string(),
              actorRole: z.string(),
              note: z.union([z.null(), z.string()]),
              at: z.string(),
            })
          )
          .optional(),
        supervisorReviewedAt: z.union([z.null(), z.string()]).optional(),
        adminReviewedAt: z.union([z.null(), z.string()]).optional(),
        lastReturnNote: z.union([z.null(), z.string()]).optional(),
        lastReturnedByRole: z.union([z.null(), z.string()]).optional(),
        isOverdue: z.union([z.literal(false), z.literal(true)]),
        isDueToday: z.union([z.literal(false), z.literal(true)]),
        daysOverdue: z.number().finite(),
        createdAt: z.string(),
        updatedAt: z.string(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        delegatedChildCount: z.number().finite(),
        delegatedChildrenMayBeTruncated: z.union([
          z.literal(false),
          z.literal(true),
        ]),
        delegatedChildren: z.array(
          z.object({
            id: z.string(),
            recipientProfileId: z.string(),
            recipientName: z.string(),
            recipientCode: z.string(),
            recipientEmail: z.string(),
            recipientPhone: z.string(),
            recipientImage: z.union([z.null(), z.string()]),
            status: z.string(),
            priority: z.string(),
            completedAt: z.union([z.null(), z.string()]),
            completionNote: z.union([z.null(), z.string()]),
          })
        ),
      })
    ),
    sentTasks: z.array(
      z.object({
        id: z.string(),
        parentTaskId: z.union([z.null(), z.string()]),
        parentTaskTitle: z.union([z.null(), z.string()]),
        title: z.string(),
        contentMarkdown: z.string(),
        priority: z.string(),
        status: z.string(),
        dueDate: z.union([z.null(), z.string()]),
        senderProfileId: z.string(),
        senderName: z.string(),
        senderCode: z.string(),
        senderEmail: z.string(),
        senderPhone: z.string(),
        senderImage: z.union([z.null(), z.string()]),
        senderRole: z.string(),
        recipientProfileId: z.string(),
        recipientName: z.string(),
        recipientCode: z.string(),
        recipientEmail: z.string(),
        recipientPhone: z.string(),
        recipientImage: z.union([z.null(), z.string()]),
        recipientRole: z.string(),
        recipientSupervisorId: z.union([z.null(), z.string()]).optional(),
        recipientDepartmentCode: z.string(),
        completionNote: z.union([z.null(), z.string()]),
        completionAttachments: z.array(z.string()),
        completedAt: z.union([z.null(), z.string()]),
        reviewHistory: z
          .array(
            z.object({
              id: z.string(),
              stage: z.union([
                z.literal("employee_submit"),
                z.literal("supervisor_approve"),
                z.literal("supervisor_return"),
                z.literal("admin_approve"),
                z.literal("admin_return"),
              ]),
              actorId: z.string(),
              actorName: z.string(),
              actorRole: z.string(),
              note: z.union([z.null(), z.string()]),
              at: z.string(),
            })
          )
          .optional(),
        supervisorReviewedAt: z.union([z.null(), z.string()]).optional(),
        adminReviewedAt: z.union([z.null(), z.string()]).optional(),
        lastReturnNote: z.union([z.null(), z.string()]).optional(),
        lastReturnedByRole: z.union([z.null(), z.string()]).optional(),
        isOverdue: z.union([z.literal(false), z.literal(true)]),
        isDueToday: z.union([z.literal(false), z.literal(true)]),
        daysOverdue: z.number().finite(),
        createdAt: z.string(),
        updatedAt: z.string(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        delegatedChildCount: z.number().finite(),
        delegatedChildrenMayBeTruncated: z.union([
          z.literal(false),
          z.literal(true),
        ]),
        delegatedChildren: z.array(
          z.object({
            id: z.string(),
            recipientProfileId: z.string(),
            recipientName: z.string(),
            recipientCode: z.string(),
            recipientEmail: z.string(),
            recipientPhone: z.string(),
            recipientImage: z.union([z.null(), z.string()]),
            status: z.string(),
            priority: z.string(),
            completedAt: z.union([z.null(), z.string()]),
            completionNote: z.union([z.null(), z.string()]),
          })
        ),
      })
    ),
    allOrgTasks: z.array(
      z.object({
        id: z.string(),
        parentTaskId: z.union([z.null(), z.string()]),
        parentTaskTitle: z.union([z.null(), z.string()]),
        title: z.string(),
        contentMarkdown: z.string(),
        priority: z.string(),
        status: z.string(),
        dueDate: z.union([z.null(), z.string()]),
        senderProfileId: z.string(),
        senderName: z.string(),
        senderCode: z.string(),
        senderEmail: z.string(),
        senderPhone: z.string(),
        senderImage: z.union([z.null(), z.string()]),
        senderRole: z.string(),
        recipientProfileId: z.string(),
        recipientName: z.string(),
        recipientCode: z.string(),
        recipientEmail: z.string(),
        recipientPhone: z.string(),
        recipientImage: z.union([z.null(), z.string()]),
        recipientRole: z.string(),
        recipientSupervisorId: z.union([z.null(), z.string()]).optional(),
        recipientDepartmentCode: z.string(),
        completionNote: z.union([z.null(), z.string()]),
        completionAttachments: z.array(z.string()),
        completedAt: z.union([z.null(), z.string()]),
        reviewHistory: z
          .array(
            z.object({
              id: z.string(),
              stage: z.union([
                z.literal("employee_submit"),
                z.literal("supervisor_approve"),
                z.literal("supervisor_return"),
                z.literal("admin_approve"),
                z.literal("admin_return"),
              ]),
              actorId: z.string(),
              actorName: z.string(),
              actorRole: z.string(),
              note: z.union([z.null(), z.string()]),
              at: z.string(),
            })
          )
          .optional(),
        supervisorReviewedAt: z.union([z.null(), z.string()]).optional(),
        adminReviewedAt: z.union([z.null(), z.string()]).optional(),
        lastReturnNote: z.union([z.null(), z.string()]).optional(),
        lastReturnedByRole: z.union([z.null(), z.string()]).optional(),
        isOverdue: z.union([z.literal(false), z.literal(true)]),
        isDueToday: z.union([z.literal(false), z.literal(true)]),
        daysOverdue: z.number().finite(),
        createdAt: z.string(),
        updatedAt: z.string(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        delegatedChildCount: z.number().finite(),
        delegatedChildrenMayBeTruncated: z.union([
          z.literal(false),
          z.literal(true),
        ]),
        delegatedChildren: z.array(
          z.object({
            id: z.string(),
            recipientProfileId: z.string(),
            recipientName: z.string(),
            recipientCode: z.string(),
            recipientEmail: z.string(),
            recipientPhone: z.string(),
            recipientImage: z.union([z.null(), z.string()]),
            status: z.string(),
            priority: z.string(),
            completedAt: z.union([z.null(), z.string()]),
            completionNote: z.union([z.null(), z.string()]),
          })
        ),
      })
    ),
    reviewTasks: z
      .array(
        z.object({
          id: z.string(),
          parentTaskId: z.union([z.null(), z.string()]),
          parentTaskTitle: z.union([z.null(), z.string()]),
          title: z.string(),
          contentMarkdown: z.string(),
          priority: z.string(),
          status: z.string(),
          dueDate: z.union([z.null(), z.string()]),
          senderProfileId: z.string(),
          senderName: z.string(),
          senderCode: z.string(),
          senderEmail: z.string(),
          senderPhone: z.string(),
          senderImage: z.union([z.null(), z.string()]),
          senderRole: z.string(),
          recipientProfileId: z.string(),
          recipientName: z.string(),
          recipientCode: z.string(),
          recipientEmail: z.string(),
          recipientPhone: z.string(),
          recipientImage: z.union([z.null(), z.string()]),
          recipientRole: z.string(),
          recipientSupervisorId: z.union([z.null(), z.string()]).optional(),
          recipientDepartmentCode: z.string(),
          completionNote: z.union([z.null(), z.string()]),
          completionAttachments: z.array(z.string()),
          completedAt: z.union([z.null(), z.string()]),
          reviewHistory: z
            .array(
              z.object({
                id: z.string(),
                stage: z.union([
                  z.literal("employee_submit"),
                  z.literal("supervisor_approve"),
                  z.literal("supervisor_return"),
                  z.literal("admin_approve"),
                  z.literal("admin_return"),
                ]),
                actorId: z.string(),
                actorName: z.string(),
                actorRole: z.string(),
                note: z.union([z.null(), z.string()]),
                at: z.string(),
              })
            )
            .optional(),
          supervisorReviewedAt: z.union([z.null(), z.string()]).optional(),
          adminReviewedAt: z.union([z.null(), z.string()]).optional(),
          lastReturnNote: z.union([z.null(), z.string()]).optional(),
          lastReturnedByRole: z.union([z.null(), z.string()]).optional(),
          isOverdue: z.union([z.literal(false), z.literal(true)]),
          isDueToday: z.union([z.literal(false), z.literal(true)]),
          daysOverdue: z.number().finite(),
          createdAt: z.string(),
          updatedAt: z.string(),
          isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
          delegatedChildCount: z.number().finite(),
          delegatedChildrenMayBeTruncated: z.union([
            z.literal(false),
            z.literal(true),
          ]),
          delegatedChildren: z.array(
            z.object({
              id: z.string(),
              recipientProfileId: z.string(),
              recipientName: z.string(),
              recipientCode: z.string(),
              recipientEmail: z.string(),
              recipientPhone: z.string(),
              recipientImage: z.union([z.null(), z.string()]),
              status: z.string(),
              priority: z.string(),
              completedAt: z.union([z.null(), z.string()]),
              completionNote: z.union([z.null(), z.string()]),
            })
          ),
        })
      )
      .optional(),
    summary: z.object({
      totalCount: z.number().finite(),
      inboxTotal: z.number().finite(),
      sentTotal: z.number().finite(),
      pendingCount: z.number().finite(),
      inProgressCount: z.number().finite(),
      supervisorReviewCount: z.number().finite().optional(),
      adminReviewCount: z.number().finite().optional(),
      revisionRequestedCount: z.number().finite().optional(),
      delegatedCount: z.number().finite(),
      completedCount: z.number().finite(),
      urgentHighCount: z.number().finite(),
      overdueCount: z.number().finite(),
      dueTodayCount: z.number().finite(),
    }),
  }),
  leave: z.object({
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      totalCount: z.number().finite(),
      totalPages: z.number().finite(),
    }),
    filters: z.object({
      search: z.string(),
      status: z.string(),
      tab: z.string(),
    }),
    todayEat: z.string(),
    viewerRole: z.string(),
    viewerProfileId: z.union([z.null(), z.string()]),
    canReviewTeam: z.union([z.literal(false), z.literal(true)]),
    myRequests: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string(),
        employeeCode: z.string(),
        employeeName: z.string(),
        employeeImage: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        departmentCode: z.string(),
        supervisorId: z.union([z.null(), z.string()]),
        supervisorName: z.union([z.null(), z.string()]),
        leaveType: z.string(),
        startDate: z.string(),
        endDate: z.string(),
        totalDays: z.number().finite(),
        reason: z.string(),
        attachmentUrls: z.array(z.string()),
        status: z.string(),
        reviewerName: z.union([z.null(), z.string()]),
        reviewerNote: z.union([z.null(), z.string()]),
        reviewedAt: z.union([z.null(), z.string()]),
        createdAt: z.string(),
        updatedAt: z.string().optional(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        canEdit: z.union([z.literal(false), z.literal(true)]).optional(),
      })
    ),
    teamRequests: z.array(
      z.object({
        id: z.string(),
        employeeId: z.string(),
        employeeCode: z.string(),
        employeeName: z.string(),
        employeeImage: z.union([z.null(), z.string()]),
        jobTitle: z.string(),
        departmentCode: z.string(),
        supervisorId: z.union([z.null(), z.string()]),
        supervisorName: z.union([z.null(), z.string()]),
        leaveType: z.string(),
        startDate: z.string(),
        endDate: z.string(),
        totalDays: z.number().finite(),
        reason: z.string(),
        attachmentUrls: z.array(z.string()),
        status: z.string(),
        reviewerName: z.union([z.null(), z.string()]),
        reviewerNote: z.union([z.null(), z.string()]),
        reviewedAt: z.union([z.null(), z.string()]),
        createdAt: z.string(),
        updatedAt: z.string().optional(),
        isEdited: z.union([z.literal(false), z.literal(true)]).optional(),
        canEdit: z.union([z.literal(false), z.literal(true)]).optional(),
      })
    ),
    summary: z.object({
      mineTotalCount: z.number().finite(),
      teamTotalCount: z.number().finite(),
      pendingReviewCount: z.number().finite(),
      pendingCount: z.number().finite(),
      approvedCount: z.number().finite(),
      rejectedCount: z.number().finite(),
      cancelledCount: z.number().finite(),
    }),
  }),
  audit: z.object({
    todayEat: z.string(),
    rows: z.array(
      z.object({
        id: z.string(),
        actorUserId: z.union([z.null(), z.string()]),
        actorName: z.union([z.null(), z.string()]),
        actorEmail: z.union([z.null(), z.string()]),
        actorImage: z.union([z.null(), z.string()]),
        actorRole: z.string(),
        action: z.string(),
        entityType: z.string(),
        entityId: z.string(),
        metadata: z.json().transform((value) => redactMetadata(value)),
        ipAddress: z.union([z.null(), z.string()]),
        createdAt: z.string(),
      })
    ),
    summary: z.object({
      totalEvents: z.number().finite(),
      todayEvents: z.number().finite(),
      gradeEvents: z.number().finite(),
      accountEvents: z.number().finite(),
      taskEvents: z.number().finite(),
    }),
    pagination: z.object({
      page: z.number().finite(),
      pageSize: z.number().finite(),
      total: z.number().finite(),
      totalPages: z.number().finite(),
    }),
    filters: z.object({
      search: z.string(),
      actionGroup: z.union([
        z.literal("attendance"),
        z.literal("all"),
        z.literal("grade"),
        z.literal("task"),
        z.literal("employee"),
        z.literal("report"),
        z.literal("leave"),
        z.literal("ranking"),
        z.literal("session"),
      ]),
      date: z.string(),
    }),
  }),
  employeeDetail: z.object({
    employee: z.object({
      employeeCode: z.string(),
      name: z.string(),
      email: z.string(),
      image: z.union([z.null(), z.string()]),
      role: z.string(),
      banned: z.union([z.literal(false), z.literal(true)]),
      isActive: z.union([z.literal(false), z.literal(true)]),
      isAdminDelegate: z.union([z.literal(false), z.literal(true)]).optional(),
      departmentId: z.string(),
      departmentName: z.string(),
      departmentCode: z.string(),
      supervisorId: z.union([z.null(), z.string()]),
      supervisorName: z.union([z.null(), z.string()]),
      shiftId: z.union([z.null(), z.string()]),
      shiftName: z.union([z.null(), z.string()]),
      shiftStartTime: z.union([z.null(), z.string()]),
      shiftEndTime: z.union([z.null(), z.string()]),
      isFlexibleShift: z.union([z.literal(false), z.literal(true)]),
      workingDays: z.array(z.string()),
      jobTitle: z.string(),
      phone: z.string(),
      hireDate: z.string(),
      id: z.string(),
      supervisorCode: z.union([z.null(), z.string()]),
      supervisorPhone: z.union([z.null(), z.string()]),
      requiredDailyMinutes: z.union([z.null(), z.number().finite()]),
    }),
    attendanceSummary: z.object({
      totalDays: z.number().finite(),
      presentDays: z.number().finite(),
      lateDays: z.number().finite(),
      totalWorkedMinutes: z.number().finite(),
      totalLateMinutes: z.number().finite(),
    }),
    gradeSummary: z.object({
      evaluationsCount: z.number().finite(),
      avgScore: z.number().finite(),
      bestScore: z.number().finite(),
    }),
    recentAttendance: z.array(
      z.object({
        id: z.string(),
        attendanceDate: z.string(),
        status: z.string(),
        checkInAt: z.union([z.null(), z.string()]),
        checkOutAt: z.union([z.null(), z.string()]),
        lateMinutes: z.number().finite(),
        workedMinutes: z.number().finite(),
        locationLabel: z.string(),
        notes: z.union([z.null(), z.string()]),
      })
    ),
    recentReports: z.array(
      z.object({
        id: z.string(),
        reportDate: z.string(),
        status: z.string(),
        morningWorkLocation: z.union([z.null(), z.string()]),
        plannedActivities: z.union([z.null(), z.string()]),
        completedActivities: z.union([z.null(), z.string()]),
        pendingActivities: z.union([z.null(), z.string()]),
        challengesAndComments: z.union([z.null(), z.string()]),
        attachmentUrls: z.array(z.string()),
      })
    ),
    recentGrades: z.array(
      z.object({
        id: z.string(),
        evaluationDate: z.string(),
        totalScore: z.number().finite(),
        letterGrade: z.string(),
        isAutoCalculated: z.union([z.literal(false), z.literal(true)]),
        evaluatorName: z.union([z.null(), z.string()]),
        remarks: z.union([z.null(), z.string()]),
      })
    ),
    awards: z.array(
      z.object({
        id: z.string(),
        periodKey: z.string(),
        periodLabel: z.string(),
        winnerAvgScore: z.union([z.null(), z.string(), z.number().finite()]),
        winnerLetterGrade: z.union([z.null(), z.string()]),
      })
    ),
    directReports: z.array(
      z.object({
        id: z.string(),
        employeeCode: z.string(),
        name: z.string(),
        jobTitle: z.string(),
        image: z.union([z.null(), z.string()]),
      })
    ),
  }),
  session: z.object({
    ok: z.literal(true),
    eatDate: z.string(),
    user: z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.union([
        z.literal("employee"),
        z.literal("super_admin"),
        z.literal("supervisor"),
      ]),
      hasAdminAccess: z.union([z.literal(false), z.literal(true)]).optional(),
      image: z.union([z.null(), z.string()]),
      banned: z.union([z.literal(false), z.literal(true)]),
      mustChangePassword: z.union([z.literal(false), z.literal(true)]),
    }),
    profile: z.union([
      z.null(),
      z.object({
        id: z.string(),
        employeeCode: z.string(),
        departmentId: z.string(),
        supervisorId: z.union([z.null(), z.string()]),
        shiftId: z.union([z.null(), z.string()]),
        shiftStartTime: z.union([z.null(), z.string()]),
        shiftEndTime: z.union([z.null(), z.string()]),
        gracePeriodMinutes: z.number().finite(),
        isFlexibleShift: z.union([z.literal(false), z.literal(true)]),
        requiredDailyMinutes: z.number().finite(),
        jobTitle: z.string(),
        phone: z.string(),
        hireDate: z.string(),
        isActive: z.union([z.literal(false), z.literal(true)]),
        isAdminDelegate: z
          .union([z.literal(false), z.literal(true)])
          .optional(),
      }),
    ]),
    rankingsPublished: z.union([z.literal(false), z.literal(true)]),
    requiresCheckIn: z.union([z.literal(false), z.literal(true)]).optional(),
    hasCheckedInToday: z.union([z.literal(false), z.literal(true)]).optional(),
    hasCheckedOutToday: z.union([z.literal(false), z.literal(true)]).optional(),
    todayCheckInAt: z.union([z.null(), z.string()]).optional(),
    isOnApprovedLeaveToday: z
      .union([z.literal(false), z.literal(true)])
      .optional(),
  }),
} as const

export function projectPortalData<T>(pathname: string, data: T): T {
  const key = pathname.startsWith("/employees/")
    ? "employeeDetail"
    : pathname.replace(/^\//, "")
  const contract = contracts[key as keyof typeof contracts]
  if (!contract) throw new Error("Missing read contract")
  const result = contract.safeParse(data)
  if (!result.success) {
    console.error("[frontend] Invalid Hono read contract", {
      module: key,
      fields: result.error.issues
        .map((issue) => issue.path.join("."))
        .slice(0, 10),
    })
    throw new ApiError(
      "The service returned an incompatible response. Please try again.",
      502
    )
  }
  return result.data as T
}
