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
  notes: string | null
}
