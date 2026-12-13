export const DAR_TIMEZONE = "Africa/Dar_es_Salaam"

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: DAR_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DAR_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: DAR_TIMEZONE,
  weekday: "short",
})

const dateTimeDisplayFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DAR_TIMEZONE,
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

export function getEatDateString(date: Date = new Date()): string {
  return dateFormatter.format(date)
}

export function getEatTimeString(date: Date = new Date()): string {
  return timeFormatter.format(date)
}

export function getEatWeekdayShort(date: Date = new Date()): string {
  return weekdayFormatter.format(date)
}

export function formatEatDateTime(value: Date | string | null): string {
  if (!value) return "—"
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return "—"
  return `${dateTimeDisplayFormatter.format(d)} EAT`
}

export function formatEatTime(value: Date | string | null): string {
  if (!value) return "—"
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return "—"
  return `${timeFormatter.format(d)} EAT`
}

export function parseMinutesFromHHmm(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":")
  const hours = Number(hStr ?? 0)
  const minutes = Number(mStr ?? 0)
  return hours * 60 + minutes
}

export function computeEatMinutesSinceMidnight(date: Date): number {
  return parseMinutesFromHHmm(getEatTimeString(date))
}

export function computeLateStatus(
  checkInAt: Date,
  shift: {
    startTime: string
    gracePeriodMinutes: number
    isFlexible: boolean
  } | null
): { status: "present" | "late"; lateMinutes: number } {
  if (!shift || shift.isFlexible) {
    return { status: "present", lateMinutes: 0 }
  }

  const checkInMinutes = computeEatMinutesSinceMidnight(checkInAt)
  const shiftStartMinutes = parseMinutesFromHHmm(shift.startTime)
  const graceEndMinutes = shiftStartMinutes + shift.gracePeriodMinutes

  if (checkInMinutes > graceEndMinutes) {
    return {
      status: "late",
      lateMinutes: checkInMinutes - shiftStartMinutes,
    }
  }

  return { status: "present", lateMinutes: 0 }
}

export function computeWorkedMinutes(
  checkInAt: Date,
  checkOutAt: Date
): number {
  const diffMs = checkOutAt.getTime() - checkInAt.getTime()
  if (diffMs <= 0) return 0
  return Math.round(diffMs / 60000)
}

export const DEFAULT_REQUIRED_DAILY_MINUTES = 480
export const EARLY_CHECKOUT_GRACE_MINUTES = 5
export const LATE_CHECKOUT_GRACE_MINUTES = 30

export interface CheckoutGraceEvaluation {
  timingStatus: "early" | "on_time" | "late"
  earlyCheckoutMinutes: number
  lateCheckoutMinutes: number
  noteRequired: boolean
}

export function evaluateCheckoutGraceWindow(
  checkOutAt: Date,
  shift: {
    startTime: string
    endTime: string
    isFlexible: boolean
    requiredDailyMinutes: number
  } | null,
  workedMinutes: number,
  attendanceDate: string
): CheckoutGraceEvaluation {
  let deltaMinutes: number
  if (!shift) {
    // Positive means checked out after required minutes; negative means before.
    deltaMinutes = workedMinutes - DEFAULT_REQUIRED_DAILY_MINUTES
  } else if (shift.isFlexible) {
    deltaMinutes = workedMinutes - shift.requiredDailyMinutes
  } else {
    const startMinutes = parseMinutesFromHHmm(shift.startTime)
    const endMinutes = parseMinutesFromHHmm(shift.endTime)
    const endDateStr =
      endMinutes <= startMinutes
        ? addDaysToDateString(attendanceDate, 1)
        : attendanceDate
    const shiftEndAt = new Date(`${endDateStr}T${shift.endTime}:00+03:00`)
    if (Number.isNaN(shiftEndAt.getTime())) {
      return {
        timingStatus: "on_time",
        earlyCheckoutMinutes: 0,
        lateCheckoutMinutes: 0,
        noteRequired: false,
      }
    }
    const diffMs = checkOutAt.getTime() - shiftEndAt.getTime()
    deltaMinutes =
      diffMs < 0
        ? -Math.ceil(Math.abs(diffMs) / 60000)
        : Math.floor(diffMs / 60000)
  }

  if (deltaMinutes < -EARLY_CHECKOUT_GRACE_MINUTES) {
    const earlyMinutes = Math.abs(deltaMinutes)
    return {
      timingStatus: "early",
      earlyCheckoutMinutes: earlyMinutes,
      lateCheckoutMinutes: 0,
      noteRequired: true,
    }
  }

  if (deltaMinutes > LATE_CHECKOUT_GRACE_MINUTES) {
    return {
      timingStatus: "late",
      earlyCheckoutMinutes: 0,
      lateCheckoutMinutes: deltaMinutes,
      noteRequired: true,
    }
  }

  return {
    timingStatus: "on_time",
    earlyCheckoutMinutes: 0,
    lateCheckoutMinutes: 0,
    noteRequired: false,
  }
}

export function computeEarlyCheckoutMinutes(
  checkOutAt: Date,
  shift: {
    startTime: string
    endTime: string
    isFlexible: boolean
    requiredDailyMinutes: number
  } | null,
  workedMinutes: number,
  attendanceDate: string
): number {
  return evaluateCheckoutGraceWindow(
    checkOutAt,
    shift,
    workedMinutes,
    attendanceDate
  ).earlyCheckoutMinutes
}

export function formatDurationMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return "0m"
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

export function addDaysToDateString(
  dateStr: string,
  deltaDays: number
): string {
  const [y = 2026, m = 1, d = 1] = dateStr.split("-").map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d))
  utc.setUTCDate(utc.getUTCDate() + deltaDays)
  return utc.toISOString().slice(0, 10)
}

export function getEatWeekRange(refDateStr: string): {
  start: string
  end: string
} {
  const [y = 2026, m = 1, d = 1] = refDateStr.split("-").map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d))
  const day = utc.getUTCDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  const start = addDaysToDateString(refDateStr, diffToMonday)
  const end = addDaysToDateString(start, 6)
  return { start, end }
}

export function getEatMonthRange(refDateStr: string): {
  start: string
  end: string
} {
  const [y = 2026, m = 1] = refDateStr.split("-").map(Number)
  const start = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const end = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
  return { start, end }
}

const monthLabelFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: DAR_TIMEZONE,
  year: "numeric",
  month: "long",
})

export function isValidPeriodKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function formatPeriodMonthLabel(periodKey: string): string {
  if (!isValidPeriodKey(periodKey)) return periodKey
  const [y = 2026, m = 1] = periodKey.split("-").map(Number)
  return monthLabelFormatter.format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)))
}

export type LetterGrade = "A" | "B" | "C" | "D" | "F"

export function computeLetterGrade(totalScore: number): LetterGrade {
  if (totalScore >= 90) return "A"
  if (totalScore >= 80) return "B"
  if (totalScore >= 70) return "C"
  if (totalScore >= 60) return "D"
  return "F"
}

export function formatCheckInLocationLabel(input: {
  lat?: string | number | null
  lng?: string | number | null
  accuracy?: number | null
  manualLocation?: string | null
}): string {
  const manual = input.manualLocation?.trim()
  if (input.lat != null && input.lng != null) {
    const latNum = Number(input.lat)
    const lngNum = Number(input.lng)
    if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
      const coords = `GPS (${latNum.toFixed(5)}, ${lngNum.toFixed(5)})`
      const acc =
        input.accuracy != null && Number.isFinite(input.accuracy)
          ? ` ±${Math.round(input.accuracy)}m`
          : ""
      return manual ? `${manual} · ${coords}${acc}` : `${coords}${acc}`
    }
  }
  return manual || "Checked-In Work Location"
}
