import { relations, sql } from "drizzle-orm"
import {
  boolean,
  check,
  doublePrecision,
  decimal,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  pgSequence,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { account, session, user } from "./auth-schema.js"

export * from "./auth-schema.js"

export const employeeCodeSequence = pgSequence("employee_code_sequence", {
  startWith: 2,
})
export interface AttendanceCheckoutEvent {
  id: string
  type: "check_out" | "undo_check_out" | "admin_reopen" | "admin_adjust"
  at: string
  actorName?: string | null
  locationMode?: "gps" | "manual" | null
  locationLabel?: string | null
  lat?: string | null
  lng?: string | null
  workedMinutes?: number
  isEarly?: boolean
  earlyMinutes?: number
  reason?: string | null
}

export interface EmployeeHistorySnapshot {
  name: string
  employeeCode: string
  departmentName: string
  supervisorName: string
  requiredDailyMinutes: number
  role: string
  supervisorId?: string | null
  shiftStartTime?: string | null
  shiftEndTime?: string | null
  origin?: "captured" | "legacy_backfill"
}

export const departments = pgTable("departments", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  description: text("description"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

export const shifts = pgTable("shifts", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  startTime: varchar("start_time", { length: 5 }).notNull(),
  endTime: varchar("end_time", { length: 5 }).notNull(),
  gracePeriodMinutes: integer("grace_period_minutes").default(15).notNull(),
  isFlexible: boolean("is_flexible").default(false).notNull(),
  requiredDailyMinutes: integer("required_daily_minutes")
    .default(480)
    .notNull(),
  workingDays: jsonb("working_days").$type<string[]>().notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

export const employeeProfiles = pgTable(
  "employee_profiles",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    employeeCode: varchar("employee_code", { length: 20 }).notNull().unique(),
    departmentId: varchar("department_id", { length: 36 })
      .notNull()
      .references(() => departments.id, { onDelete: "restrict" }),
    supervisorId: varchar("supervisor_id", { length: 36 }),
    shiftId: varchar("shift_id", { length: 36 }).references(() => shifts.id, {
      onDelete: "set null",
    }),
    jobTitle: varchar("job_title", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 30 }).default("").notNull(),
    hireDate: varchar("hire_date", { length: 10 }).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    isAdminDelegate: boolean("is_admin_delegate").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "employee_hire_date_valid",
      sql`${table.hireDate} ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' AND to_char(${table.hireDate}::date,'YYYY-MM-DD')=${table.hireDate}`
    ),
    index("emp_dept_idx").on(table.departmentId),
    index("emp_supervisor_idx").on(table.supervisorId),
    index("emp_shift_idx").on(table.shiftId),
    index("emp_active_idx").on(table.isActive),
    index("emp_admin_delegate_idx")
      .on(table.isAdminDelegate)
      .where(sql`${table.isAdminDelegate} = true`),
    foreignKey({
      name: "fk_emp_supervisor",
      columns: [table.supervisorId],
      foreignColumns: [table.id],
    }).onDelete("set null"),
  ]
)

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    employeeId: varchar("employee_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    shiftId: varchar("shift_id", { length: 36 }).references(() => shifts.id, {
      onDelete: "set null",
    }),
    attendanceDate: varchar("attendance_date", { length: 10 }).notNull(),
    employeeSnapshot:
      jsonb("employee_snapshot").$type<EmployeeHistorySnapshot>(),
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    status: varchar("status", { length: 20 }).default("present").notNull(),
    lateMinutes: integer("late_minutes").default(0).notNull(),
    workedMinutes: integer("worked_minutes").default(0).notNull(),
    checkInLat: decimal("check_in_lat", { precision: 10, scale: 7 }),
    checkInLng: decimal("check_in_lng", { precision: 10, scale: 7 }),
    checkInAccuracy: integer("check_in_accuracy"),
    checkInLocationMode: varchar("check_in_location_mode", { length: 16 }),
    checkInManualLocation: varchar("check_in_manual_location", { length: 255 }),
    checkOutLat: decimal("check_out_lat", { precision: 10, scale: 7 }),
    checkOutLng: decimal("check_out_lng", { precision: 10, scale: 7 }),
    checkOutLocationMode: varchar("check_out_location_mode", { length: 16 }),
    checkOutManualLocation: varchar("check_out_manual_location", {
      length: 255,
    }),
    isEarlyCheckout: boolean("is_early_checkout").default(false).notNull(),
    earlyCheckoutMinutes: integer("early_checkout_minutes").default(0).notNull(),
    checkoutUndoCount: integer("checkout_undo_count").default(0).notNull(),
    checkoutEvents: jsonb("checkout_events")
      .$type<AttendanceCheckoutEvent[]>()
      .$defaultFn(() => [])
      .notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "attendance_date_valid",
      sql`${table.attendanceDate} ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' AND to_char(${table.attendanceDate}::date,'YYYY-MM-DD')=${table.attendanceDate}`
    ),
    uniqueIndex("uniq_employee_attendance_date").on(
      table.employeeId,
      table.attendanceDate
    ),
    index("att_date_idx").on(table.attendanceDate),
    index("att_status_idx").on(table.status),
    index("att_early_checkout_idx")
      .on(table.attendanceDate)
      .where(sql`${table.isEarlyCheckout} = true`),
    index("att_undo_count_idx")
      .on(table.attendanceDate)
      .where(sql`${table.checkoutUndoCount} > 0`),
  ]
)

export const dailyReports = pgTable(
  "daily_reports",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    employeeId: varchar("employee_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    attendanceId: varchar("attendance_id", { length: 36 }).references(
      () => attendanceRecords.id,
      { onDelete: "set null" }
    ),
    reportDate: varchar("report_date", { length: 10 }).notNull(),
    plannedActivities: text("planned_activities"),
    morningWorkLocation: varchar("morning_work_location", { length: 255 }),
    morningSubmittedAt: timestamp("morning_submitted_at", {
      withTimezone: true,
    }),
    completedActivities: text("completed_activities"),
    pendingActivities: text("pending_activities"),
    challengesAndComments: text("challenges_and_comments"),
    eveningSubmittedAt: timestamp("evening_submitted_at", {
      withTimezone: true,
    }),
    attachmentUrls: jsonb("attachment_urls")
      .$type<string[]>()
      .$defaultFn(() => []),
    status: varchar("status", { length: 24 }).default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "report_date_valid",
      sql`${table.reportDate} ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' AND to_char(${table.reportDate}::date,'YYYY-MM-DD')=${table.reportDate}`
    ),
    uniqueIndex("uniq_employee_report_date").on(
      table.employeeId,
      table.reportDate
    ),
    index("report_date_idx").on(table.reportDate),
    index("report_status_idx").on(table.status),
  ]
)

export const performanceGrades = pgTable(
  "performance_grades",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    employeeId: varchar("employee_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    evaluatorId: varchar("evaluator_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    dailyReportId: varchar("daily_report_id", { length: 36 }).references(
      () => dailyReports.id,
      { onDelete: "set null" }
    ),
    evaluationDate: varchar("evaluation_date", { length: 10 }).notNull(),
    employeeSnapshot:
      jsonb("employee_snapshot").$type<EmployeeHistorySnapshot>(),
    taskCompletionScore: integer("task_completion_score").notNull(),
    workQualityScore: integer("work_quality_score").notNull(),
    timelyReportingScore: integer("timely_reporting_score").notNull(),
    productivityScore: integer("productivity_score").notNull(),
    disciplineTeamworkScore: integer("discipline_teamwork_score").notNull(),
    totalScore: integer("total_score").notNull(),
    letterGrade: varchar("letter_grade", { length: 2 }).notNull(),
    isAutoCalculated: boolean("is_auto_calculated").default(false).notNull(),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "grade_date_valid",
      sql`${table.evaluationDate} ~ '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' AND to_char(${table.evaluationDate}::date,'YYYY-MM-DD')=${table.evaluationDate}`
    ),
    uniqueIndex("uniq_employee_eval_date").on(
      table.employeeId,
      table.evaluationDate
    ),
    index("grade_eval_date_idx").on(table.evaluationDate),
    index("grade_evaluator_idx").on(table.evaluatorId),
  ]
)

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    actorUserId: varchar("actor_user_id", { length: 36 }),
    actorRole: varchar("actor_role", { length: 32 }).notNull(),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 60 }).notNull(),
    entityId: varchar("entity_id", { length: 64 }).notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("audit_actor_idx").on(table.actorUserId),
    index("audit_action_idx").on(table.action),
    index("audit_created_idx").on(table.createdAt),
  ]
)

export const portalSettings = pgTable("portal_settings", {
  id: varchar("id", { length: 36 }).primaryKey(),
  rankingsPublished: boolean("rankings_published").default(false).notNull(),
  rankingsPublishedAt: timestamp("rankings_published_at", {
    withTimezone: true,
  }),
  rankingsPublishedBy: varchar("rankings_published_by", {
    length: 36,
  }).references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

export const notifications = pgTable(
  "notifications",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    recipientUserId: varchar("recipient_user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 160 }).notNull(),
    message: text("message").notNull(),
    type: varchar("type", { length: 32 }).default("system").notNull(),
    href: varchar("href", { length: 255 }),
    isRead: boolean("is_read").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("notif_recipient_idx").on(table.recipientUserId),
    index("notif_unread_idx").on(table.recipientUserId, table.isRead),
    index("notif_created_idx").on(table.createdAt),
  ]
)

export const monthlyRankingArchives = pgTable(
  "monthly_ranking_archives",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    periodKey: varchar("period_key", { length: 7 }).notNull(),
    periodYear: integer("period_year").notNull(),
    periodMonth: integer("period_month").notNull(),
    periodLabel: varchar("period_label", { length: 40 }).notNull(),
    winnerEmployeeId: varchar("winner_employee_id", { length: 36 }),
    winnerEmployeeCode: varchar("winner_employee_code", { length: 32 }),
    winnerName: varchar("winner_name", { length: 120 }),
    winnerDepartment: varchar("winner_department", { length: 80 }),
    winnerSupervisor: varchar("winner_supervisor", { length: 120 }),
    winnerAvgScore: decimal("winner_avg_score", { precision: 5, scale: 1 }),
    winnerLetterGrade: varchar("winner_letter_grade", { length: 2 }),
    winnerEvaluationsCount: integer("winner_evaluations_count")
      .default(0)
      .notNull(),
    winnerDaysPresent: integer("winner_days_present").default(0).notNull(),
    winnerOnTimeRate: integer("winner_on_time_rate").default(0).notNull(),
    totalRankedStaff: integer("total_ranked_staff").default(0).notNull(),
    generatedByUserId: varchar("generated_by_user_id", {
      length: 36,
    }).references(() => user.id, { onDelete: "set null" }),
    generatedByName: varchar("generated_by_name", { length: 120 }),
    notes: text("notes"),
    generatedAt: timestamp("generated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("uq_rank_archives_period").on(table.periodKey),
    index("rank_arch_year_month_idx").on(table.periodYear, table.periodMonth),
    index("rank_arch_winner_idx").on(table.winnerEmployeeId),
    foreignKey({
      name: "fk_rank_arch_winner",
      columns: [table.winnerEmployeeId],
      foreignColumns: [employeeProfiles.id],
    }).onDelete("set null"),
  ]
)

export const monthlyRankingEntries = pgTable(
  "monthly_ranking_entries",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    archiveId: varchar("archive_id", { length: 36 }).notNull(),
    periodKey: varchar("period_key", { length: 7 }).notNull(),
    rankPosition: integer("rank_position").notNull(),
    employeeId: varchar("employee_id", { length: 36 }),
    employeeCode: varchar("employee_code", { length: 32 }).notNull(),
    employeeName: varchar("employee_name", { length: 120 }).notNull(),
    departmentName: varchar("department_name", { length: 80 }).notNull(),
    supervisorName: varchar("supervisor_name", { length: 120 }).notNull(),
    avgScore: decimal("avg_score", { precision: 5, scale: 1 })
      .default("0.0")
      .notNull(),
    letterGrade: varchar("letter_grade", { length: 2 }).default("F").notNull(),
    evaluationsCount: integer("evaluations_count").default(0).notNull(),
    daysPresent: integer("days_present").default(0).notNull(),
    onTimeRate: integer("on_time_rate").default(0).notNull(),
    totalLateMinutes: integer("total_late_minutes").default(0).notNull(),
    totalWorkedMinutes: integer("total_worked_minutes").default(0).notNull(),
  },
  (table) => [
    index("rank_entry_archive_idx").on(table.archiveId, table.rankPosition),
    index("rank_entry_period_idx").on(table.periodKey),
    index("rank_entry_emp_idx").on(table.employeeId),
    foreignKey({
      name: "fk_rank_entry_arch",
      columns: [table.archiveId],
      foreignColumns: [monthlyRankingArchives.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_rank_entry_emp",
      columns: [table.employeeId],
      foreignColumns: [employeeProfiles.id],
    }).onDelete("set null"),
  ]
)

export interface TaskReviewEvent {
  id: string
  stage:
    | "employee_submit"
    | "supervisor_approve"
    | "supervisor_return"
    | "admin_approve"
    | "admin_return"
  actorId: string
  actorName: string
  actorRole: string
  note: string | null
  at: string
}

export const taskAssignments = pgTable(
  "task_assignments",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    parentTaskId: varchar("parent_task_id", { length: 36 }),
    title: varchar("title", { length: 200 }).notNull(),
    contentMarkdown: text("content_markdown").notNull(),
    priority: varchar("priority", { length: 16 }).default("normal").notNull(),
    status: varchar("status", { length: 32 }).default("pending").notNull(),
    dueDate: varchar("due_date", { length: 10 }),
    senderId: varchar("sender_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    recipientId: varchar("recipient_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    senderRole: varchar("sender_role", { length: 32 }).notNull(),
    recipientRole: varchar("recipient_role", { length: 32 }).notNull(),
    completionNote: text("completion_note"),
    completionAttachments: jsonb("completion_attachments")
      .$type<string[]>()
      .$defaultFn(() => []),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    reviewHistory: jsonb("review_history")
      .$type<TaskReviewEvent[]>()
      .$defaultFn(() => [])
      .notNull(),
    supervisorReviewedAt: timestamp("supervisor_reviewed_at", {
      withTimezone: true,
    }),
    supervisorReviewedBy: varchar("supervisor_reviewed_by", { length: 36 }),
    adminReviewedAt: timestamp("admin_reviewed_at", { withTimezone: true }),
    adminReviewedBy: varchar("admin_reviewed_by", { length: 36 }),
    lastReturnNote: text("last_return_note"),
    lastReturnedByRole: varchar("last_returned_by_role", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "task_due_date_valid",
      sql`${table.dueDate} IS NULL OR ${table.dueDate}='' OR to_char(${table.dueDate}::date,'YYYY-MM-DD')=${table.dueDate}`
    ),
    index("task_recipient_created_idx").on(table.recipientId, table.createdAt),
    index("task_sender_created_idx").on(table.senderId, table.createdAt),
    index("task_parent_idx").on(table.parentTaskId),
    index("task_status_idx").on(table.status),
    foreignKey({
      name: "fk_task_parent",
      columns: [table.parentTaskId],
      foreignColumns: [table.id],
    }).onDelete("set null"),
  ]
)

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    employeeId: varchar("employee_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    supervisorId: varchar("supervisor_id", { length: 36 }).references(
      () => employeeProfiles.id,
      { onDelete: "set null" }
    ),
    leaveType: varchar("leave_type", { length: 24 })
      .default("excused")
      .notNull(),
    startDate: varchar("start_date", { length: 10 }).notNull(),
    endDate: varchar("end_date", { length: 10 }).notNull(),
    totalDays: integer("total_days").default(1).notNull(),
    reason: text("reason").notNull(),
    attachmentUrls: jsonb("attachment_urls")
      .$type<string[]>()
      .$defaultFn(() => []),
    status: varchar("status", { length: 20 }).default("pending").notNull(),
    reviewedById: varchar("reviewed_by_id", { length: 36 }).references(
      () => employeeProfiles.id,
      { onDelete: "set null" }
    ),
    reviewerNote: text("reviewer_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "leave_date_range_valid",
      sql`to_char(${table.startDate}::date,'YYYY-MM-DD')=${table.startDate} AND to_char(${table.endDate}::date,'YYYY-MM-DD')=${table.endDate} AND ${table.endDate}>=${table.startDate} AND ${table.totalDays}>0`
    ),
    index("leave_emp_status_idx").on(table.employeeId, table.status),
    index("leave_dates_idx").on(table.startDate, table.endDate),
    index("leave_sup_status_idx").on(table.supervisorId, table.status),
  ]
)

export const userRelations = relations(user, ({ one, many }) => ({
  profile: one(employeeProfiles, {
    fields: [user.id],
    references: [employeeProfiles.id],
  }),
  sessions: many(session),
  accounts: many(account),
}))

export const departmentRelations = relations(departments, ({ many }) => ({
  employees: many(employeeProfiles),
}))

export const shiftRelations = relations(shifts, ({ many }) => ({
  employees: many(employeeProfiles),
  attendanceRecords: many(attendanceRecords),
}))

export const employeeProfileRelations = relations(
  employeeProfiles,
  ({ one, many }) => ({
    user: one(user, {
      fields: [employeeProfiles.id],
      references: [user.id],
    }),
    department: one(departments, {
      fields: [employeeProfiles.departmentId],
      references: [departments.id],
    }),
    shift: one(shifts, {
      fields: [employeeProfiles.shiftId],
      references: [shifts.id],
    }),
    supervisor: one(employeeProfiles, {
      fields: [employeeProfiles.supervisorId],
      references: [employeeProfiles.id],
      relationName: "supervisor_team",
    }),
    directReports: many(employeeProfiles, { relationName: "supervisor_team" }),
    attendanceRecords: many(attendanceRecords),
    dailyReports: many(dailyReports),
    receivedGrades: many(performanceGrades, { relationName: "grade_employee" }),
    submittedGrades: many(performanceGrades, {
      relationName: "grade_evaluator",
    }),
  })
)

export const attendanceRelations = relations(
  attendanceRecords,
  ({ one, many }) => ({
    employee: one(employeeProfiles, {
      fields: [attendanceRecords.employeeId],
      references: [employeeProfiles.id],
    }),
    shift: one(shifts, {
      fields: [attendanceRecords.shiftId],
      references: [shifts.id],
    }),
    dailyReports: many(dailyReports),
  })
)

export const dailyReportRelations = relations(dailyReports, ({ one }) => ({
  employee: one(employeeProfiles, {
    fields: [dailyReports.employeeId],
    references: [employeeProfiles.id],
  }),
  attendance: one(attendanceRecords, {
    fields: [dailyReports.attendanceId],
    references: [attendanceRecords.id],
  }),
}))

export const performanceGradeRelations = relations(
  performanceGrades,
  ({ one }) => ({
    employee: one(employeeProfiles, {
      fields: [performanceGrades.employeeId],
      references: [employeeProfiles.id],
      relationName: "grade_employee",
    }),
    evaluator: one(employeeProfiles, {
      fields: [performanceGrades.evaluatorId],
      references: [employeeProfiles.id],
      relationName: "grade_evaluator",
    }),
    dailyReport: one(dailyReports, {
      fields: [performanceGrades.dailyReportId],
      references: [dailyReports.id],
    }),
  })
)

export const monthlyRankingArchiveRelations = relations(
  monthlyRankingArchives,
  ({ many }) => ({
    entries: many(monthlyRankingEntries),
  })
)

export const monthlyRankingEntryRelations = relations(
  monthlyRankingEntries,
  ({ one }) => ({
    archive: one(monthlyRankingArchives, {
      fields: [monthlyRankingEntries.archiveId],
      references: [monthlyRankingArchives.id],
    }),
  })
)

export const backgroundJobs = pgTable(
  "background_jobs",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    kind: varchar("kind", { length: 32 }).notNull(),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull(),
    requestedBy: varchar("requested_by", { length: 36 }).references(
      () => user.id,
      { onDelete: "cascade" }
    ),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    availableAt: timestamp("available_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    leaseToken: varchar("lease_token", { length: 36 }),
    result: jsonb("result").$type<Record<string, unknown>>(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("jobs_active_dedupe_idx")
      .on(t.dedupeKey)
      .where(sql`${t.status} IN ('pending', 'running')`),
    index("jobs_claim_idx").on(t.status, t.availableAt),
    index("jobs_lease_idx")
      .on(t.leaseUntil)
      .where(sql`${t.status} = 'running'`),
    index("jobs_owner_idx").on(t.requestedBy, t.createdAt),
  ]
)

export const jobArtifacts = pgTable(
  "job_artifacts",
  {
    jobId: varchar("job_id", { length: 36 })
      .notNull()
      .references(() => backgroundJobs.id, { onDelete: "cascade" }),
    generation: varchar("generation", { length: 36 }).notNull(),
    part: integer("part").notNull(),
    content: text("content").notNull(),
  },
  (t) => [
    uniqueIndex("job_artifact_part_idx").on(t.jobId, t.generation, t.part),
  ]
)

export const requestIdempotency = pgTable(
  "request_idempotency",
  {
    key: varchar("key", { length: 64 }).primaryKey(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    response: text("response").notNull(),
    status: integer("status").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("idempotency_expiry_idx").on(t.expiresAt)]
)

export const locationSessions = pgTable(
  "location_sessions",
  {
    id: uuid("id").primaryKey(),
    employeeId: varchar("employee_id", { length: 36 })
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    attendanceId: varchar("attendance_id", { length: 36 })
      .notNull()
      .references(() => attendanceRecords.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id").notNull(),
    appVersion: varchar("app_version", { length: 40 }).notNull(),
    consentVersion: varchar("consent_version", { length: 40 }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    stopReason: varchar("stop_reason", { length: 32 }),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("location_one_active_employee_idx")
      .on(t.employeeId)
      .where(sql`${t.stoppedAt} IS NULL`),
    unique("location_session_owner_idx").on(t.id, t.employeeId),
    index("location_session_attendance_idx").on(t.attendanceId),
    index("location_session_employee_started_idx").on(
      t.employeeId,
      t.startedAt
    ),
    index("location_session_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.stoppedAt} IS NULL`),
    check(
      "location_session_window_check",
      sql`${t.expiresAt} > ${t.startedAt} AND (${t.stoppedAt} IS NULL OR ${t.stoppedAt} >= ${t.startedAt})`
    ),
  ]
)

export const locationPoints = pgTable(
  "location_points",
  {
    sessionId: uuid("session_id").notNull(),
    pointId: uuid("point_id").notNull(),
    employeeId: varchar("employee_id", { length: 36 }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    accuracyMeters: doublePrecision("accuracy_meters").notNull(),
    altitudeMeters: doublePrecision("altitude_meters"),
    speedMps: doublePrecision("speed_mps"),
    bearingDegrees: doublePrecision("bearing_degrees"),
    batteryPercent: integer("battery_percent"),
    isMock: boolean("is_mock").notNull().default(false),
    precision: varchar("precision", { length: 16 }).notNull(),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.pointId] }),
    foreignKey({
      columns: [t.sessionId, t.employeeId],
      foreignColumns: [locationSessions.id, locationSessions.employeeId],
      name: "location_point_owner_fk",
    }).onDelete("cascade"),
    index("location_history_employee_time_idx").on(
      t.employeeId,
      t.recordedAt,
      t.sessionId,
      t.pointId
    ),
    index("location_point_retention_idx").on(t.recordedAt),
    check(
      "location_point_coordinates_check",
      sql`${t.latitude} BETWEEN -90 AND 90 AND ${t.longitude} BETWEEN -180 AND 180 AND ${t.accuracyMeters} BETWEEN 0 AND 10000`
    ),
    check(
      "location_point_metadata_check",
      sql`(${t.speedMps} IS NULL OR ${t.speedMps} BETWEEN 0 AND 400) AND (${t.bearingDegrees} IS NULL OR (${t.bearingDegrees} >= 0 AND ${t.bearingDegrees} < 360)) AND (${t.batteryPercent} IS NULL OR ${t.batteryPercent} BETWEEN 0 AND 100) AND ${t.precision} IN ('precise','approximate','unknown')`
    ),
  ]
)

export const employeeLocations = pgTable(
  "employee_locations",
  {
    employeeId: varchar("employee_id", { length: 36 })
      .primaryKey()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").notNull(),
    pointId: uuid("point_id").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("employee_location_point_idx").on(t.sessionId, t.pointId),
    foreignKey({
      columns: [t.sessionId, t.pointId],
      foreignColumns: [locationPoints.sessionId, locationPoints.pointId],
      name: "employee_location_point_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.sessionId, t.employeeId],
      foreignColumns: [locationSessions.id, locationSessions.employeeId],
      name: "employee_location_owner_fk",
    }).onDelete("cascade"),
  ]
)

export const uploadedAssets = pgTable(
  "uploaded_assets",
  {
    key: varchar("key", { length: 255 }).primaryKey(),
    url: text("url").notNull().unique(),
    uploadedBy: varchar("uploaded_by", { length: 36 })
      .notNull()
      .references(() => user.id),
    profileId: varchar("profile_id", { length: 36 }).references(
      () => employeeProfiles.id,
      { onDelete: "set null" }
    ),
    purpose: varchar("purpose", { length: 20 }).notNull(),
    bytes: integer("bytes").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("ready"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("asset_owner_created_idx").on(t.uploadedBy, t.createdAt),
    index("asset_profile_idx").on(t.profileId),
    index("asset_status_created_idx").on(t.status, t.createdAt),
  ]
)

export const transactionOutbox = pgTable(
  "transaction_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tags: jsonb("tags").$type<string[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("outbox_created_idx").on(t.createdAt)]
)

export const passwordResetRequests = pgTable(
  "password_reset_requests",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    note: varchar("note", { length: 300 }),
    status: varchar("status", { length: 24 }).default("pending").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedByUserId: varchar("resolved_by_user_id", { length: 36 }).references(
      () => user.id,
      { onDelete: "set null" }
    ),
  },
  (t) => [
    index("pwd_reset_status_requested_idx").on(t.status, t.requestedAt),
    index("pwd_reset_user_status_idx").on(t.userId, t.status),
  ]
)
