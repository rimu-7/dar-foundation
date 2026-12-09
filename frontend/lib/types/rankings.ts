export interface DailyWinnerBookItem {
  date: string
  dayNumber: number
  monthShort: string
  weekdayShort: string
  winnerEmployeeId: string | null
  winnerEmployeeCode: string | null
  winnerName: string | null
  winnerImage: string | null
  winnerDepartment: string | null
  winnerSupervisor: string | null
  winnerTotalScore: number | null
  winnerLetterGrade: string | null
  winnerAttendanceStatus: string | null
  winnerWorkedMinutes: number
  evaluatedStaffCount: number
  presentStaffCount: number
}
