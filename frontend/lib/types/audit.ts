export type AuditActionGroup =
  | "all"
  | "grade"
  | "task"
  | "employee"
  | "attendance"
  | "report"
  | "leave"
  | "ranking"
  | "session"

export interface AuditLogRow {
  id: string
  actorUserId: string | null
  actorName: string | null
  actorEmail: string | null
  actorImage: string | null
  actorRole: string
  action: string
  entityType: string
  entityId: string
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

export interface AuditPageData {
  todayEat: string
  rows: AuditLogRow[]
  summary: {
    totalEvents: number
    todayEvents: number
    gradeEvents: number
    accountEvents: number
    taskEvents: number
  }
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  filters: {
    search: string
    actionGroup: AuditActionGroup
    date: string
  }
}
