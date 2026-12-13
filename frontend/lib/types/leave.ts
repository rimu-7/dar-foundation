import type { Pagination } from "./pagination"
export interface LeaveRequestItem {
  id: string
  employeeId: string
  employeeCode: string
  employeeName: string
  employeeImage: string | null
  jobTitle: string
  departmentCode: string
  supervisorId: string | null
  supervisorName: string | null
  leaveType: string
  startDate: string
  endDate: string
  totalDays: number
  reason: string
  attachmentUrls: string[]
  status: string
  reviewerName: string | null
  reviewerNote: string | null
  reviewedAt: string | null
  createdAt: string
  updatedAt?: string
  isEdited?: boolean
  canEdit?: boolean
}

export interface LeavePagePayload {
  pagination: Pagination
  filters: { search: string; status: string; tab: string }
  todayEat: string
  viewerRole: string
  viewerProfileId: string | null
  canReviewTeam: boolean
  myRequests: LeaveRequestItem[]
  teamRequests: LeaveRequestItem[]
  summary: {
    mineTotalCount: number
    teamTotalCount: number
    pendingReviewCount: number
    pendingCount: number
    approvedCount: number
    rejectedCount: number
    cancelledCount: number
  }
}
