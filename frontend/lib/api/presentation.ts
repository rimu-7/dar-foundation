import type { PortalSession } from "@/lib/types/session"
export function shiftLabel(session: PortalSession) {
  const shift = session.profile
  if (!shift?.shiftId) return "No shift assigned"
  return shift.isFlexibleShift
    ? `Flexible shift · ${shift.requiredDailyMinutes} minutes/day`
    : `${shift.shiftStartTime}–${shift.shiftEndTime} EAT · ${shift.gracePeriodMinutes} minutes grace`
}
export function rankingTab(
  tab: string | null
): "archive" | "daily" | "week" | "month" {
  return tab === "daily" || tab === "week" || tab === "month" ? tab : "archive"
}
