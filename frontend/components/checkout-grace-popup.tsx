"use client"

import { useAuth } from "@/components/auth-provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { checkOut } from "@/lib/api/attendance"
import { setLocationConsent } from "@/lib/consent"
import {
  addDaysToDateString,
  formatDurationMinutes,
  formatEatTime,
} from "@/lib/timezone"
import type { PortalSession } from "@/lib/types/session"
import { useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LocateFixed,
  LogOut,
  MapPin,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

const EARLY_GRACE_MINUTES = 5
const LATE_GRACE_MINUTES = 30
const DEFAULT_REQUIRED_MINUTES = 480

type GpsFailReason =
  | "insecure_origin"
  | "permission_denied"
  | "unavailable"
  | "timeout"
  | null

function parseMinutesFromHHmm(hhmm: string): number {
  const [hStr = "0", mStr = "0"] = hhmm.split(":")
  return Number(hStr) * 60 + Number(mStr)
}

function computeShiftEndAt(session: PortalSession): Date | null {
  const profile = session.profile
  if (!profile) return null

  if (profile.isFlexibleShift || !profile.shiftStartTime || !profile.shiftEndTime) {
    if (!session.todayCheckInAt) return null
    const checkInMs = Date.parse(session.todayCheckInAt)
    if (Number.isNaN(checkInMs)) return null
    const requiredMinutes =
      profile.requiredDailyMinutes > 0
        ? profile.requiredDailyMinutes
        : DEFAULT_REQUIRED_MINUTES
    return new Date(checkInMs + requiredMinutes * 60_000)
  }

  const startMinutes = parseMinutesFromHHmm(profile.shiftStartTime)
  const endMinutes = parseMinutesFromHHmm(profile.shiftEndTime)
  const endDateStr =
    endMinutes <= startMinutes
      ? addDaysToDateString(session.eatDate, 1)
      : session.eatDate
  const shiftEndAt = new Date(`${endDateStr}T${profile.shiftEndTime}:00+03:00`)
  return Number.isNaN(shiftEndAt.getTime()) ? null : shiftEndAt
}

function dismissalStorageKey(userId: string, eatDate: string): string {
  return `dar:checkout-prompt:dismissed:${userId}:${eatDate}`
}

function isDismissedForDay(userId: string, eatDate: string): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(dismissalStorageKey(userId, eatDate)) === "1"
  } catch {
    return false
  }
}

function markDismissedForDay(userId: string, eatDate: string): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(dismissalStorageKey(userId, eatDate), "1")
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function CheckoutGracePopup({
  initialSession,
}: {
  initialSession: PortalSession
}) {
  const auth = useAuth()
  const session = auth.data ?? initialSession
  const router = useRouter()
  const queryClient = useQueryClient()

  const [nowMs, setNowMs] = React.useState<number>(() => Date.now())
  const [dismissedScope, setDismissedScope] = React.useState<string | null>(null)
  const [gpsLoading, setGpsLoading] = React.useState(false)
  const [isPending, startTransition] = React.useTransition()
  const [notes, setNotes] = React.useState("")
  const [gpsFailureReason, setGpsFailureReason] =
    React.useState<GpsFailReason>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [completedSummary, setCompletedSummary] = React.useState<{
    workedMinutes: number
    areaName: string | null
  } | null>(null)

  const currentScope = `${session.user.id}:${session.eatDate}`
  const isStaff =
    session.user.role === "employee" || session.user.role === "supervisor"
  const isEligible =
    isStaff &&
    Boolean(session.profile?.isActive) &&
    Boolean(session.hasCheckedInToday) &&
    !session.hasCheckedOutToday &&
    !session.requiresCheckIn &&
    !session.isOnApprovedLeaveToday

  const shiftEndAt = React.useMemo(
    () => (isEligible ? computeShiftEndAt(session) : null),
    [isEligible, session]
  )

  React.useEffect(() => {
    if (!isEligible) return
    if (isDismissedForDay(session.user.id, session.eatDate)) {
      setDismissedScope(currentScope)
      return
    }
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [isEligible, session.user.id, session.eatDate, currentScope])

  const windowStatus = React.useMemo(() => {
    if (!shiftEndAt) return null
    const endMs = shiftEndAt.getTime()
    const windowStartMs = endMs - EARLY_GRACE_MINUTES * 60_000
    const windowEndMs = endMs + LATE_GRACE_MINUTES * 60_000
    const inWindow = nowMs >= windowStartMs && nowMs <= windowEndMs
    if (!inWindow) return null

    const diffToEndMinutes = Math.ceil((endMs - nowMs) / 60_000)
    const remainingGraceMinutes = Math.max(
      1,
      Math.ceil((windowEndMs - nowMs) / 60_000)
    )
    return {
      shiftEndAt,
      beforeShiftEnd: nowMs < endMs,
      minutesUntilShiftEnd: Math.max(0, diffToEndMinutes),
      remainingGraceMinutes,
    }
  }, [shiftEndAt, nowMs])

  const isOpen =
    Boolean(completedSummary) ||
    (isEligible &&
      Boolean(windowStatus) &&
      dismissedScope !== currentScope &&
      !isDismissedForDay(session.user.id, session.eatDate))

  function handleDismiss() {
    markDismissedForDay(session.user.id, session.eatDate)
    setDismissedScope(currentScope)
    setCompletedSummary(null)
    setErrorMessage(null)
    setGpsFailureReason(null)
  }

  const acquireFreshGps = React.useCallback((): Promise<{
    coords: { lat: number; lng: number; accuracy: number } | null
    reason: GpsFailReason
  }> => {
    return new Promise((resolve) => {
      if (typeof window !== "undefined" && !window.isSecureContext) {
        resolve({ coords: null, reason: "insecure_origin" })
        return
      }
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        resolve({ coords: null, reason: "unavailable" })
        return
      }
      setGpsLoading(true)

      const finish = (
        coords: { lat: number; lng: number; accuracy: number } | null,
        reason: GpsFailReason
      ) => {
        setGpsLoading(false)
        resolve({ coords, reason })
      }

      const onSuccess = (pos: GeolocationPosition) => {
        setLocationConsent("accepted")
        finish(
          {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          },
          null
        )
      }

      navigator.geolocation.getCurrentPosition(
        onSuccess,
        (err) => {
          if (err.code === 1) {
            finish(null, "permission_denied")
            return
          }
          navigator.geolocation.getCurrentPosition(
            onSuccess,
            (fallbackErr) => {
              const reason: GpsFailReason =
                fallbackErr.code === 1
                  ? "permission_denied"
                  : fallbackErr.code === 3
                    ? "timeout"
                    : "unavailable"
              finish(null, reason)
            },
            { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 }
          )
        },
        { enableHighAccuracy: true, timeout: 8_000, maximumAge: 15_000 }
      )
    })
  }, [])

  function submitCheckOutPayload(payload: {
    mode: "gps"
    lat: number
    lng: number
    accuracy: number | null
    manualLocation: null
    notes: string | null
  }) {
    setErrorMessage(null)
    startTransition(async () => {
      const res = await checkOut(payload)
      if (!res.success) {
        setErrorMessage(res.error)
        return
      }
      markDismissedForDay(session.user.id, session.eatDate)
      setDismissedScope(currentScope)
      setCompletedSummary({
        workedMinutes: res.data.workedMinutes,
        areaName: res.data.areaName ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: ["session"] })
      router.refresh()
    })
  }

  async function handleGpsCheckOut() {
    setErrorMessage(null)
    setGpsFailureReason(null)
    const { coords, reason } = await acquireFreshGps()
    if (!coords) {
      setGpsFailureReason(reason)
      return
    }
    submitCheckOutPayload({
      mode: "gps",
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      manualLocation: null,
      notes: notes.trim() || null,
    })
  }

  if (!isOpen) return null

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleDismiss()
      }}
    >
      <DialogContent className="sm:max-w-md">
        {completedSummary ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
                <span>Check-Out Recorded</span>
              </DialogTitle>
              <DialogDescription>
                Your shift check-out for {session.eatDate} has been saved. Have
                a great rest of your day!
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm">
              <div className="font-semibold text-foreground">
                Total worked today:{" "}
                {formatDurationMinutes(completedSummary.workedMinutes)}
              </div>
              {completedSummary.areaName && (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{completedSummary.areaName}</span>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={handleDismiss}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="secondary"
                  className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                >
                  <Clock className="size-3" />
                  <span>
                    {windowStatus?.beforeShiftEnd
                      ? `${windowStatus.minutesUntilShiftEnd}m until shift ends`
                      : `${windowStatus?.remainingGraceMinutes ?? 0}m left in on-time window`}
                  </span>
                </Badge>
                {windowStatus && (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    Shift ends{" "}
                    {formatEatTime(windowStatus.shiftEndAt.toISOString())} EAT
                  </Badge>
                )}
              </div>
              <DialogTitle className="flex items-center gap-2">
                <LogOut className="size-4 text-primary" />
                <span>Ready to Check Out?</span>
              </DialogTitle>
              <DialogDescription>
                Your on-time check-out grace window is open (from{" "}
                {EARLY_GRACE_MINUTES} min before to {LATE_GRACE_MINUTES} min
                after shift end). Check out in one click now, or close this
                reminder for today.
              </DialogDescription>
            </DialogHeader>

            {gpsFailureReason && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>GPS Location Required</AlertTitle>
                <AlertDescription>
                  {gpsFailureReason === "permission_denied"
                    ? "Location permission is blocked in your browser or phone settings. Please allow Location access and tap Retry GPS Check-Out."
                    : gpsFailureReason === "insecure_origin"
                      ? "GPS requires HTTPS. Open the portal over HTTPS and try again."
                      : "Could not get a GPS signal right now. Enable Location Services and tap Retry GPS Check-Out."}
                </AlertDescription>
              </Alert>
            )}

            {errorMessage && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Check-out failed</AlertTitle>
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-4">
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="grace-checkout-note">
                    End-of-Day Note (optional)
                  </FieldLabel>
                  <Textarea
                    id="grace-checkout-note"
                    rows={2}
                    maxLength={300}
                    placeholder="Optional note about today's shift..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </FieldGroup>

              <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={gpsLoading || isPending}
                  onClick={handleDismiss}
                >
                  Dismiss for today
                </Button>
                <Button
                  type="button"
                  disabled={gpsLoading || isPending}
                  onClick={() => void handleGpsCheckOut()}
                >
                  {gpsLoading || isPending ? <Spinner /> : <LocateFixed />}
                  <span>
                    {gpsLoading
                      ? "Getting GPS..."
                      : isPending
                        ? "Checking out..."
                        : gpsFailureReason
                          ? "Retry GPS Check-Out"
                          : "Check Out Now with GPS"}
                  </span>
                </Button>
              </DialogFooter>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
