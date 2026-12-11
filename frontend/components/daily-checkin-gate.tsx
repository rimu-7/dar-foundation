"use client"

import { useAuth } from "@/components/auth-provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { checkIn } from "@/lib/api/attendance"
import { signOut } from "@/lib/auth-client"
import { setLocationConsent } from "@/lib/consent"
import type { PortalSession } from "@/lib/types/session"
import { useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  Clock,
  LocateFixed,
  Lock,
  LogIn,
  LogOut,
  MapPin,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

type GpsFailReason =
  | "insecure_origin"
  | "permission_denied"
  | "unavailable"
  | "timeout"
  | null

export function DailyCheckInGate({
  initialSession,
  children,
}: {
  initialSession: PortalSession
  children: React.ReactNode
}) {
  const auth = useAuth()
  const session = auth.data ?? initialSession
  const router = useRouter()
  const queryClient = useQueryClient()

  const currentScope = `${session.user.id}:${session.eatDate}`
  const [unlockedScope, setUnlockedScope] = React.useState<string | null>(null)
  const [gpsLoading, setGpsLoading] = React.useState(false)
  const [signingOut, setSigningOut] = React.useState(false)
  const [isPending, startTransition] = React.useTransition()

  const [mode, setMode] = React.useState<"gps" | "manual">("gps")
  const [manualLocation, setManualLocation] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [gpsFailureReason, setGpsFailureReason] =
    React.useState<GpsFailReason>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  const isLocked = Boolean(session.requiresCheckIn) && unlockedScope !== currentScope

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
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
          )
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      )
    })
  }, [])

  function completeCheckIn(payload: {
    mode: "gps" | "manual"
    lat: number | null
    lng: number | null
    accuracy: number | null
    manualLocation: string | null
    notes: string | null
  }) {
    setErrorMessage(null)
    startTransition(async () => {
      const res = await checkIn(payload)
      if (!res.success) {
        // If already checked in from another tab, unlock immediately
        if (res.error.toLowerCase().includes("already checked in")) {
          setUnlockedScope(currentScope)
          queryClient.setQueryData<PortalSession | null>(["session"], (prev) =>
            prev
              ? { ...prev, requiresCheckIn: false, hasCheckedInToday: true }
              : prev
          )
          router.refresh()
          return
        }
        setErrorMessage(res.error)
        return
      }

      setUnlockedScope(currentScope)
      queryClient.setQueryData<PortalSession | null>(["session"], (prev) =>
        prev
          ? { ...prev, requiresCheckIn: false, hasCheckedInToday: true }
          : prev
      )
      router.refresh()
    })
  }

  async function handleGpsCheckIn() {
    setErrorMessage(null)
    setGpsFailureReason(null)
    const { coords, reason } = await acquireFreshGps()
    if (!coords) {
      setGpsFailureReason(reason)
      setMode("manual")
      return
    }
    completeCheckIn({
      mode: "gps",
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      manualLocation: null,
      notes: notes.trim() || null,
    })
  }

  function handleManualSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (manualLocation.trim().length < 2) {
      setErrorMessage(
        "Please enter your current work site or office location (at least 2 characters)."
      )
      return
    }
    completeCheckIn({
      mode: "manual",
      lat: null,
      lng: null,
      accuracy: null,
      manualLocation: manualLocation.trim(),
      notes: notes.trim() || null,
    })
  }

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
    } finally {
      queryClient.clear()
      router.replace("/login")
      router.refresh()
    }
  }

  if (!isLocked) {
    return <>{children}</>
  }

  const firstName = session.user.name.split(" ")[0] || session.user.name
  const profile = session.profile
  const shiftLabel = profile?.shiftStartTime
    ? profile.isFlexibleShift
      ? "Flexible Daily Schedule"
      : `${profile.shiftStartTime}–${profile.shiftEndTime ?? "17:00"} EAT (${profile.gracePeriodMinutes}m grace)`
    : "Standard Daily Schedule"
  const busy = gpsLoading || isPending || signingOut

  return (
    <>
      <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center py-10">
        <Card className="w-full border-dashed bg-muted/20 text-center shadow-xs">
          <CardHeader className="items-center gap-2">
            <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Lock className="size-5" />
            </div>
            <CardTitle className="text-lg">Daily Check-In Required</CardTitle>
            <CardDescription>
              Complete your morning attendance check-in for{" "}
              <span className="font-mono font-medium text-foreground">
                {session.eatDate}
              </span>{" "}
              to unlock your dashboard and daily workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button
              type="button"
              onClick={() => void handleGpsCheckIn()}
              disabled={busy}
            >
              {gpsLoading || isPending ? <Spinner /> : <LogIn />}
              <span>Open Check-In</span>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Dialog open={true} onOpenChange={() => {}}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[92dvh] overflow-y-auto sm:max-w-md"
        >
          <DialogHeader className="gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary" className="gap-1.5">
                <MapPin className="size-3.5 text-primary" />
                <span>Morning Check-In Gate</span>
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">
                {session.eatDate} · EAT
              </span>
            </div>
            <DialogTitle className="text-lg">
              Welcome, {firstName}! Please Check In First
            </DialogTitle>
            <DialogDescription>
              Verify your arrival before accessing the dashboard and daily
              operations tools.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="size-4 shrink-0 text-primary" />
              <div>
                <div className="font-medium text-foreground">{shiftLabel}</div>
                {profile?.employeeCode && (
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {profile.employeeCode} · {profile.jobTitle}
                  </div>
                )}
              </div>
            </div>
          </div>

          {gpsFailureReason && (
            <Alert>
              <AlertCircle />
              <AlertTitle>GPS unavailable — use manual location</AlertTitle>
              <AlertDescription>
                {gpsFailureReason === "permission_denied"
                  ? "Browser location permission was blocked. Enter your current work site manually below to check in."
                  : gpsFailureReason === "insecure_origin"
                    ? "GPS requires HTTPS or localhost. Enter your current work site manually below."
                    : "Could not acquire a GPS fix indoors. Enter your current work site manually below."}
              </AlertDescription>
            </Alert>
          )}

          {errorMessage && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {mode === "gps" ? (
            <div className="space-y-4">
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="gate-checkin-notes">
                    Arrival Notes (Optional)
                  </FieldLabel>
                  <Textarea
                    id="gate-checkin-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Starting field visits at Kinondoni ward..."
                    disabled={busy}
                  />
                </Field>
              </FieldGroup>

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  size="lg"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleGpsCheckIn()}
                >
                  {gpsLoading || isPending ? <Spinner /> : <LocateFixed />}
                  <span>
                    {gpsLoading
                      ? "Acquiring GPS Location..."
                      : isPending
                        ? "Recording Check-In..."
                        : "Check In Now with GPS"}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={busy}
                  onClick={() => {
                    setErrorMessage(null)
                    setMode("manual")
                  }}
                >
                  <MapPin />
                  <span>Enter Work Site Manually Instead</span>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="gate-manual-location">
                    Current Work Site / Office Location
                  </FieldLabel>
                  <Input
                    id="gate-manual-location"
                    value={manualLocation}
                    onChange={(e) => setManualLocation(e.target.value)}
                    placeholder="e.g. Upanga HQ, Dar es Salaam"
                    autoFocus
                    disabled={busy}
                    required
                  />
                  <FieldDescription>
                    Recorded with your Africa/Dar_es_Salaam arrival timestamp.
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="gate-manual-notes">
                    Arrival Notes (Optional)
                  </FieldLabel>
                  <Textarea
                    id="gate-manual-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Indoor warehouse check-in..."
                    disabled={busy}
                  />
                </Field>
              </FieldGroup>

              <div className="flex flex-col gap-2">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={busy || manualLocation.trim().length < 2}
                >
                  {isPending ? <Spinner /> : <LogIn />}
                  <span>
                    {isPending
                      ? "Recording Check-In..."
                      : "Confirm Manual Check-In"}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  disabled={busy}
                  onClick={() => {
                    setErrorMessage(null)
                    setGpsFailureReason(null)
                    setMode("gps")
                  }}
                >
                  <LocateFixed />
                  <span>Try GPS Check-In Again</span>
                </Button>
              </div>
            </form>
          )}

          <DialogFooter className="border-t border-border/60 pt-3 sm:justify-between">
            <span className="self-center text-[11px] text-muted-foreground">
              Signed in as {session.user.email}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => void handleSignOut()}
            >
              {signingOut ? <Spinner /> : <LogOut />}
              <span>Sign out</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
