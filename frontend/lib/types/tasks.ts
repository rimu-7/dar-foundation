import type { Pagination } from "./pagination"
export interface TaskRecipientOption {
  profileId: string
  employeeCode: string
  name: string
  email: string
  phone: string
  image: string | null
  jobTitle: string
  departmentCode: string
  role: string
}

export interface TaskDelegationChildSummary {
  id: string
  recipientProfileId: string
  recipientName: string
  recipientCode: string
  recipientEmail: string
  recipientPhone: string
  recipientImage: string | null
  status: string
  priority: string
  completedAt: string | null
  completionNote: string | null
}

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

export interface TaskEntryItem {
  id: string
  parentTaskId: string | null
  parentTaskTitle: string | null
  title: string
  contentMarkdown: string
  priority: string
  status: string
  dueDate: string | null
  senderProfileId: string
  senderName: string
  senderCode: string
  senderEmail: string
  senderPhone: string
  senderImage: string | null
  senderRole: string
  recipientProfileId: string
  recipientName: string
  recipientCode: string
  recipientEmail: string
  recipientPhone: string
  recipientImage: string | null
  recipientRole: string
  recipientSupervisorId?: string | null
  recipientDepartmentCode: string
  completionNote: string | null
  completionAttachments: string[]
  completedAt: string | null
  reviewHistory?: TaskReviewEvent[]
  supervisorReviewedAt?: string | null
  adminReviewedAt?: string | null
  lastReturnNote?: string | null
  lastReturnedByRole?: string | null
  isOverdue: boolean
  isDueToday: boolean
  daysOverdue: number
  createdAt: string
  updatedAt: string
  isEdited?: boolean
  delegatedChildCount: number
  delegatedChildrenMayBeTruncated: boolean
  delegatedChildren: TaskDelegationChildSummary[]
}

export interface TasksPagePayload {
  pagination: Pagination
  recipientPagination: { page: number; pageSize: number; hasMore: boolean }
  filters: { search: string; section: string; status: string; priority: string }
  todayEat: string
  viewerRole: string
  viewerIsAdmin?: boolean
  viewerProfileId: string | null
  canSendTasks: boolean
  recipients: TaskRecipientOption[]
  inboxTasks: TaskEntryItem[]
  sentTasks: TaskEntryItem[]
  allOrgTasks: TaskEntryItem[]
  reviewTasks?: TaskEntryItem[]
  summary: {
    totalCount: number
    inboxTotal: number
    sentTotal: number
    pendingCount: number
    inProgressCount: number
    supervisorReviewCount?: number
    adminReviewCount?: number
    revisionRequestedCount?: number
    delegatedCount: number
    completedCount: number
    urgentHighCount: number
    overdueCount: number
    dueTodayCount: number
  }
}
