import type { AppRole } from "@/lib/permissions"

export interface PortalSession {
  ok: true
  eatDate: string
  user: {
    id: string
    name: string
    email: string
    role: AppRole
    hasAdminAccess?: boolean
    image: string | null
    banned: boolean
    mustChangePassword: boolean
  }
  profile: {
    id: string
    employeeCode: string
    departmentId: string
    supervisorId: string | null
    shiftId: string | null
    shiftStartTime: string | null
    shiftEndTime: string | null
    gracePeriodMinutes: number
    isFlexibleShift: boolean
    requiredDailyMinutes: number
    jobTitle: string
    phone: string
    hireDate: string
    isActive: boolean
    isAdminDelegate?: boolean
  } | null
  rankingsPublished: boolean
  requiresCheckIn?: boolean
  hasCheckedInToday?: boolean
  hasCheckedOutToday?: boolean
  todayCheckInAt?: string | null
  isOnApprovedLeaveToday?: boolean
}
