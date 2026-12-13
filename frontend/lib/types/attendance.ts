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

export interface AttendanceMapRecord {
  id: string
  employeeId: string
  employeeCode: string
  employeeName: string
  employeeEmail: string
  employeeImage: string | null
  departmentCode: string
  departmentName: string
  supervisorName: string | null
  shiftName: string | null
  attendanceDate: string
  checkInAt: string | null
  checkOutAt: string | null
  status: string
  lateMinutes: number
  workedMinutes: number
  checkInLat: string | null
  checkInLng: string | null
  checkInAccuracy: number | null
  checkInLocationMode: string | null
  checkInManualLocation: string | null
  checkOutLat: string | null
  checkOutLng: string | null
  checkOutLocationMode: string | null
  checkOutManualLocation: string | null
  isEarlyCheckout?: boolean
  earlyCheckoutMinutes?: number
  checkoutUndoCount?: number
  isAdminAdjusted?: boolean
  checkoutEvents?: AttendanceCheckoutEvent[]
  notes: string | null
}
