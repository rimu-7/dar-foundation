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
  const [y, m, d] = dateStr.split("-").map(Number)
  const utc = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
  utc.setUTCDate(utc.getUTCDate() + deltaDays)
  return utc.toISOString().slice(0, 10)
}

export function getEatWeekRange(refDateStr: string): {
  start: string
  end: string
} {
  const [y, m, d] = refDateStr.split("-").map(Number)
  const utc = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
  const day = utc.getUTCDay() // 0 = Sun, 1 = Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day
  const start = addDaysToDateString(refDateStr, diffToMonday)
  const end = addDaysToDateString(start, 6)
  return { start, end }
}

export function getEatMonthRange(refDateStr: string): {
  start: string
  end: string
} {
  const [y, m] = refDateStr.split("-").map(Number)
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

const shortMonthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: DAR_TIMEZONE,
  month: "short",
})

export function isValidPeriodKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function formatPeriodMonthLabel(periodKey: string): string {
  if (!isValidPeriodKey(periodKey)) return periodKey
  const [y, m] = periodKey.split("-").map(Number)
  return monthLabelFormatter.format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)))
}

export function formatPeriodMonthShort(periodKey: string): string {
  if (!isValidPeriodKey(periodKey)) return periodKey
  const [y, m] = periodKey.split("-").map(Number)
  return shortMonthFormatter.format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)))
}

export type LetterGrade = "A" | "B" | "C" | "D" | "F"

export function computeLetterGrade(totalScore: number): LetterGrade {
  if (totalScore >= 90) return "A"
  if (totalScore >= 80) return "B"
  if (totalScore >= 70) return "C"
  if (totalScore >= 60) return "D"
  return "F"
}
