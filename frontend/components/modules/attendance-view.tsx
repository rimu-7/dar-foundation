"use client"

import { useSyncedField } from "@/hooks/use-synced-field"

import type { AttendanceViewProps } from "@/lib/types/portal"

import { BackendPagination } from "@/components/backend-pagination"
import { AttendanceMap } from "@/components/modules/attendance-map"
import { AccordionListSkeleton } from "@/components/page-skeleton"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { checkIn, checkOut } from "@/lib/api/attendance"
import {
  getLocationConsent,
  getLocationConsentServerSnapshot,
  setLocationConsent,
  subscribeLocationConsent,
} from "@/lib/consent"
import { isStaffRole } from "@/lib/permissions"
import { formatDurationMinutes, formatEatTime } from "@/lib/timezone"
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  RotateCcw,
  Search,
  UserCheck,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

export function AttendanceView({
  role,
  shiftLabel,
  data,
  rowHeaders,
}: AttendanceViewProps & { rowHeaders: Record<string, React.ReactNode> }) {
  const canParticipate = isStaffRole(role)
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [isFiltering, startFilterTransition] = React.useTransition()
  const consent = React.useSyncExternalStore(
    subscribeLocationConsent,
    getLocationConsent,
    getLocationConsentServerSnapshot
  )

  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)

  const [pendingConsentAction, setPendingConsentAction] = React.useState<
    "in" | "out" | null
  >(null)
  const [fallbackModalType, setFallbackModalType] = React.useState<
    "in" | "out" | null
  >(null)
  const [gpsFailureReason, setGpsFailureReason] = React.useState<
    "insecure_origin" | "permission_denied" | "unavailable" | "timeout" | null
  >(null)
  const [manualLocation, setManualLocation] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [gpsLoading, setGpsLoading] = React.useState(false)

  // Filters & Map selection
  const [startDate, setStartDate] = useSyncedField(data.startDate)
  const [searchQuery, setSearchQuery] = useSyncedField(data.filters.search)
  const [statusFilter, setStatusFilter] = useSyncedField(data.filters.status)
  const [selectedMapRecordId, setSelectedMapRecordId] = React.useState<
    string | null
  >(null)
  const mapSectionRef = React.useRef<HTMLDivElement>(null)

  const acquireFreshGps = React.useCallback((): Promise<{
    coords: { lat: number; lng: number; accuracy: number } | null
    reason:
      | "insecure_origin"
      | "permission_denied"
      | "unavailable"
      | "timeout"
      | null
  }> => {
    return new Promise((resolve) => {
      if (typeof window !== "undefined" && !window.isSecureContext) {
        resolve({ coords: null, reason: "insecure_origin" })
        return
      }
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        resolve({ coords: null, reason: "unavailable" })
        return
      }
      setGpsLoading(true)

      const finish = (
        coords: { lat: number; lng: number; accuracy: number } | null,
        reason:
          | "insecure_origin"
          | "permission_denied"
          | "unavailable"
          | "timeout"
          | null
      ) => {
        setGpsLoading(false)
        resolve({ coords, reason })
      }

      const onSuccess = (pos: GeolocationPosition) => {
        finish(
          {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          },
          null
        )
      }

      // First try high-accuracy GPS; if unavailable or timed out indoors/on desktop,
      // automatically fall back to network/Wi-Fi geolocation before asking for manual location.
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
              const reason =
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

  function submitAttendance(
    type: "in" | "out",
    payload: {
      mode: "gps" | "manual"
      lat: number | null
      lng: number | null
      accuracy: number | null
      manualLocation: string | null
      notes: string | null
    }
  ) {
    startTransition(async () => {
      if (type === "in") {
        const res = await checkIn(payload)
        if (!res.success) {
          setFeedback({
            type: "error",
            title: "Check-in failed",
            text: res.error,
          })
          return
        }
        setFeedback({
          type: "success",
          title:
            res.data.status === "late"
              ? `Checked in (${res.data.lateMinutes}m late)`
              : "Morning Check-In recorded",
          text: res.data.areaName
            ? `Verified at ${res.data.areaName} (Africa/Dar_es_Salaam).`
            : "GPS coordinates and Africa/Dar_es_Salaam timestamp saved.",
        })
      } else {
        const res = await checkOut(payload)
        if (!res.success) {
          setFeedback({
            type: "error",
            title: "Check-out failed",
            text: res.error,
          })
          return
        }
        setFeedback({
          type: "success",
          title: "Evening Check-Out completed",
          text: res.data.areaName
            ? `Checked out at ${res.data.areaName}. Worked ${formatDurationMinutes(res.data.workedMinutes)}.`
            : `Fresh check-out GPS saved. Total worked today: ${formatDurationMinutes(res.data.workedMinutes)}.`,
        })
      }

      setManualLocation("")
      setNotes("")
      setFallbackModalType(null)
    })
  }

  async function executeAutoGpsCheck(type: "in" | "out") {
    setFeedback(null)
    setGpsFailureReason(null)
    const { coords, reason } = await acquireFreshGps()
    if (!coords) {
      setGpsFailureReason(reason)
      setFallbackModalType(type)
      return
    }

    submitAttendance(type, {
      mode: "gps",
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      manualLocation: null,
      notes: notes.trim() || null,
    })
  }

  function handleOneClickCheck(type: "in" | "out") {
    setFeedback(null)
    if (consent !== "accepted") {
      setPendingConsentAction(type)
      return
    }
    void executeAutoGpsCheck(type)
  }

  function handleAcceptConsentAndContinue() {
    const actionType = pendingConsentAction
    setLocationConsent("accepted")
    setPendingConsentAction(null)
    if (actionType) {
      void executeAutoGpsCheck(actionType)
    }
  }

  function handleManualFallbackSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!fallbackModalType) return
    if (manualLocation.trim().length < 2) {
      setFeedback({
        type: "error",
        title: "Location required",
        text: "Please enter a work location (at least 2 characters).",
      })
      return
    }
    submitAttendance(fallbackModalType, {
      mode: "manual",
      lat: null,
      lng: null,
      accuracy: null,
      manualLocation: manualLocation.trim(),
      notes: notes.trim() || null,
    })
  }

  const buildAttendanceUrl = React.useCallback(
    (overrides?: { page?: number; pageSize?: number }) => {
      const params = new URLSearchParams()
      params.set("date", startDate)
      if (searchQuery.trim()) params.set("q", searchQuery.trim())
      if (statusFilter !== "all") params.set("status", statusFilter)
      params.set("page", String(overrides?.page ?? data.pagination.page))
      params.set(
        "pageSize",
        String(overrides?.pageSize ?? data.pagination.pageSize)
      )
      return `/attendance?${params.toString()}`
    },
    [
      startDate,
      searchQuery,
      statusFilter,
      data.pagination.page,
      data.pagination.pageSize,
    ]
  )

  const navigateWithFilters = React.useCallback(
    (overrides?: { page?: number; pageSize?: number }) => {
      startFilterTransition(() => router.push(buildAttendanceUrl(overrides)))
    },
    [buildAttendanceUrl, router]
  )

  function applyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    navigateWithFilters({ page: 1 })
  }

  function resetFilters() {
    setSearchQuery("")
    setStatusFilter("all")
    setSelectedMapRecordId(null)
    startFilterTransition(() => {
      router.push(
        data.pagination.pageSize !== 10
          ? `/attendance?pageSize=${data.pagination.pageSize}`
          : "/attendance"
      )
    })
  }

  // Keep Map pins responsive to client filter inputs while History stays SQL-paginated
  const visibleMapRecords = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return data.mapRecords.filter((row) => {
      if (q) {
        const matchesQ =
          row.employeeName.toLowerCase().includes(q) ||
          row.employeeEmail.toLowerCase().includes(q) ||
          row.employeeCode.toLowerCase().includes(q) ||
          (row.checkInManualLocation ?? "").toLowerCase().includes(q) ||
          (row.checkOutManualLocation ?? "").toLowerCase().includes(q)
        if (!matchesQ) return false
      }
      if (statusFilter === "present" && row.status !== "present") return false
      if (statusFilter === "late" && row.status !== "late") return false
      if (statusFilter === "checked_out" && !row.checkOutAt) return false
      if (statusFilter === "active" && row.checkOutAt) return false
      return true
    })
  }, [data.mapRecords, searchQuery, statusFilter])

  const { page, pageSize, totalCount, totalPages } = data.pagination
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, totalCount)

  function focusOnMap(recordId: string) {
    setSelectedMapRecordId(recordId)
    mapSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    })
  }

  const todayRec = data.todayOwnRecord
  const canCheckIn = !todayRec?.checkInAt
  const canCheckOut = Boolean(todayRec?.checkInAt && !todayRec?.checkOutAt)
  const hasFiltersActive = Boolean(searchQuery.trim()) || statusFilter !== "all"

  return (
    <div className="space-y-6">
      {data.mapSummary.mayBeTruncated && (
        <p role="status" className="text-sm text-muted-foreground">
          Showing the first {data.mapSummary.limit} matching GPS check-ins.
          Narrow the filters to see other locations.
        </p>
      )}
      {feedback && (
        <Alert variant={feedback.type === "error" ? "destructive" : "default"}>
          {feedback.type === "error" ? (
            <AlertCircle />
          ) : (
            <CheckCircle2 className="text-primary" />
          )}
          <AlertTitle>{feedback.title}</AlertTitle>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      <div
        className={
          canParticipate ? "grid gap-6 lg:grid-cols-[0.9fr_1.1fr]" : "space-y-6"
        }
      >
        {canParticipate && (
          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Daily Check-In / Check-Out</span>
                <Badge variant="outline">{data.todayEat}</Badge>
              </CardTitle>
              <CardDescription>Assigned shift: {shiftLabel}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Morning Check-In
                  </div>
                  <div className="mt-1 font-medium">
                    {todayRec?.checkInAt
                      ? formatEatTime(todayRec.checkInAt)
                      : "Pending"}
                  </div>
                  {todayRec?.checkInAt && (
                    <div className="mt-1.5 flex items-start gap-1 text-xs text-muted-foreground">
                      <MapPin className="mt-0.5 size-3 shrink-0 text-primary" />
                      <span className="line-clamp-2">
                        {todayRec.checkInManualLocation ||
                          (todayRec.checkInLat && todayRec.checkInLng
                            ? `GPS (${Number(todayRec.checkInLat).toFixed(4)}, ${Number(todayRec.checkInLng).toFixed(4)})`
                            : "Recorded")}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Evening Check-Out
                  </div>
                  <div className="mt-1 font-medium">
                    {todayRec?.checkOutAt
                      ? formatEatTime(todayRec.checkOutAt)
                      : "Pending"}
                  </div>
                  {todayRec?.checkOutAt && (
                    <div className="mt-1.5 flex items-start gap-1 text-xs text-muted-foreground">
                      <MapPin className="mt-0.5 size-3 shrink-0 text-primary" />
                      <span className="line-clamp-2">
                        {todayRec.checkOutManualLocation ||
                          (todayRec.checkOutLat && todayRec.checkOutLng
                            ? `GPS (${Number(todayRec.checkOutLat).toFixed(4)}, ${Number(todayRec.checkOutLng).toFixed(4)})`
                            : "Recorded")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {(canCheckIn || canCheckOut) && (
                <FieldGroup className="gap-4">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-xs">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <LocateFixed className="size-3.5 text-primary" />
                      <span>
                        {consent === "accepted"
                          ? "1-click auto GPS + area name verification ready."
                          : "Accept cookies & location when prompted to verify GPS & area in 1 click."}
                      </span>
                    </div>
                    <Badge
                      variant={consent === "accepted" ? "default" : "outline"}
                    >
                      {consent === "accepted"
                        ? "GPS Ready"
                        : "Permission Needed"}
                    </Badge>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="att-notes">
                      Shift Notes (Optional)
                    </FieldLabel>
                    <Textarea
                      id="att-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional field visit or shift note..."
                      rows={2}
                    />
                  </Field>

                  <div className="flex gap-3">
                    {canCheckIn && (
                      <Button
                        type="button"
                        className="flex-1"
                        disabled={isPending || gpsLoading}
                        onClick={() => handleOneClickCheck("in")}
                      >
                        {gpsLoading || isPending ? <Spinner /> : <LogIn />}
                        <span>
                          {gpsLoading
                            ? "Locating Area..."
                            : isPending
                              ? "Saving Check-In..."
                              : "Check In (Auto GPS)"}
                        </span>
                      </Button>
                    )}
                    {canCheckOut && (
                      <Button
                        type="button"
                        className="flex-1"
                        disabled={isPending || gpsLoading}
                        onClick={() => handleOneClickCheck("out")}
                      >
                        {gpsLoading || isPending ? <Spinner /> : <LogOut />}
                        <span>
                          {gpsLoading
                            ? "Locating Area..."
                            : isPending
                              ? "Saving Check-Out..."
                              : "Check Out (Auto GPS)"}
                        </span>
                      </Button>
                    )}
                  </div>
                </FieldGroup>
              )}

              <AlertDialog
                open={pendingConsentAction !== null}
                onOpenChange={(open) => {
                  if (!open) setPendingConsentAction(null)
                }}
              >
                <AlertDialogContent size="sm">
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Allow Cookies &amp; GPS Location
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Accept cookies and location access once so Check-In and
                      Check-Out capture GPS coordinates and your area name
                      automatically in one click.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleAcceptConsentAndContinue}>
                      <LocateFixed />
                      <span>
                        Accept &amp; Check{" "}
                        {pendingConsentAction === "in" ? "In" : "Out"}
                      </span>
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Dialog
                open={fallbackModalType !== null}
                onOpenChange={(open) => {
                  if (!open) setFallbackModalType(null)
                }}
              >
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>
                      {gpsFailureReason === "insecure_origin"
                        ? "Enter Your Work Location"
                        : "GPS Signal Unavailable"}
                    </DialogTitle>
                    <DialogDescription>
                      {gpsFailureReason === "insecure_origin"
                        ? `Automatic browser GPS requires HTTPS (this page is currently opened over HTTP). Enter your current area or work location to record ${fallbackModalType === "in" ? "Check-In" : "Check-Out"}.`
                        : gpsFailureReason === "permission_denied"
                          ? `Location permission is blocked in your browser settings. Allow location access and retry, or enter your work location manually to record ${fallbackModalType === "in" ? "Check-In" : "Check-Out"}.`
                          : `Browser geolocation timed out or could not get a fix. Retry GPS or enter your current area/work location to record ${fallbackModalType === "in" ? "Check-In" : "Check-Out"}.`}
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleManualFallbackSubmit}>
                    <FieldGroup className="gap-4">
                      <Field>
                        <FieldLabel htmlFor="fallback-loc">
                          Current Area / Work Location
                        </FieldLabel>
                        <Input
                          id="fallback-loc"
                          value={manualLocation}
                          onChange={(e) => setManualLocation(e.target.value)}
                          placeholder="Kinondoni, Dar es Salaam / HQ Office"
                          required
                        />
                        <FieldDescription>
                          Recorded with authoritative EAT server timestamp.
                        </FieldDescription>
                      </Field>
                      <DialogFooter>
                        {gpsFailureReason !== "insecure_origin" &&
                          fallbackModalType && (
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={gpsLoading || isPending}
                              onClick={() => {
                                const retryType = fallbackModalType
                                setFallbackModalType(null)
                                void executeAutoGpsCheck(retryType)
                              }}
                            >
                              {gpsLoading ? <Spinner /> : <LocateFixed />}
                              <span>Retry GPS</span>
                            </Button>
                          )}
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setFallbackModalType(null)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={isPending}>
                          {isPending ? <Spinner /> : <MapPin />}
                          <span>
                            {fallbackModalType === "in"
                              ? "Confirm Check-In"
                              : "Confirm Check-Out"}
                          </span>
                        </Button>
                      </DialogFooter>
                    </FieldGroup>
                  </form>
                </DialogContent>
              </Dialog>

              {todayRec?.checkInAt && todayRec?.checkOutAt && (
                <Alert>
                  <CheckCircle2 className="text-primary" />
                  <AlertTitle>Today&apos;s attendance completed</AlertTitle>
                  <AlertDescription>
                    Status: {todayRec.status.toUpperCase()} · Worked{" "}
                    {formatDurationMinutes(todayRec.workedMinutes)}.
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        )}

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Search &amp; Filter Map &amp; Logs
              </CardTitle>
              <CardDescription>
                Search by name, email, DCF ID, or area name and filter across
                both the map and attendance history
              </CardDescription>
            </div>
            {hasFiltersActive && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={resetFilters}
                disabled={isFiltering}
              >
                <RotateCcw />
                <span>Reset</span>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={applyFilters}>
              <FieldGroup className="gap-3.5">
                {role !== "employee" && (
                  <Field>
                    <FieldLabel htmlFor="att-search">
                      Search Staff or Area
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupAddon align="inline-start">
                        <Search />
                      </InputGroupAddon>
                      <InputGroupInput
                        id="att-search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by name, email, DCF ID, or area..."
                      />
                    </InputGroup>
                  </Field>
                )}

                <Field>
                  <FieldLabel htmlFor="att-date">Attendance Date</FieldLabel>
                  <Input
                    id="att-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value)
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel>Attendance Status</FieldLabel>
                  <Select
                    value={statusFilter}
                    onValueChange={(value) => {
                      if (value) setStatusFilter(value)
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(
                          {
                            all: "All Statuses",
                            present: "Present (On Time)",
                            late: "Late Arrivals",
                            checked_out: "Checked Out",
                            active: "Active Shift Only",
                          } as Record<string, string>
                        )[statusFilter] ?? "All Statuses"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="present">Present (On Time)</SelectItem>
                      <SelectItem value="late">Late Arrivals</SelectItem>
                      <SelectItem value="checked_out">Checked Out</SelectItem>
                      <SelectItem value="active">Active Shift Only</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Button type="submit" variant="outline" disabled={isFiltering}>
                  {isFiltering ? <Spinner /> : <Clock />}
                  <span>
                    {isFiltering ? "Applying Filters..." : "Apply Filters"}
                  </span>
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>

      {role !== "employee" && (
        <div ref={mapSectionRef}>
          <AttendanceMap
            records={visibleMapRecords}
            selectedRecordId={selectedMapRecordId}
            onSelectRecord={setSelectedMapRecordId}
          />
        </div>
      )}

      <Card className="shadow-xs">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Attendance History ({totalCount})
            </CardTitle>
            <CardDescription>
              Showing{" "}
              <strong className="text-foreground">
                {rangeStart}–{rangeEnd}
              </strong>{" "}
              of <strong className="text-foreground">{totalCount}</strong> logs
              for {data.startDate} (EAT) · Map shows up to 100 matching GPS
              check-ins
            </CardDescription>
          </div>
          {isFiltering && (
            <span className="inline-flex items-center gap-1.5 text-xs text-primary">
              <Spinner />
              <span>Updating logs...</span>
            </span>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {isFiltering ? (
            <AccordionListSkeleton
              rows={Math.min(pageSize, 10)}
              badgeCount={3}
              label="Loading attendance history"
            />
          ) : data.history.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MapPin />
                </EmptyMedia>
                <EmptyTitle>No Attendance Logs</EmptyTitle>
                <EmptyDescription>
                  No check-ins found matching your current search or filter
                  criteria.
                </EmptyDescription>
              </EmptyHeader>
              {hasFiltersActive && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetFilters}
                >
                  <RotateCcw />
                  <span>Reset Filters</span>
                </Button>
              )}
            </Empty>
          ) : (
            <Accordion
              multiple
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              {data.history.map((row) => {
                const hasGps = Boolean(row.checkInLat && row.checkInLng)
                const areaName =
                  row.checkInManualLocation ||
                  (hasGps
                    ? `GPS ${Number(row.checkInLat).toFixed(4)}, ${Number(row.checkInLng).toFixed(4)}`
                    : "—")
                return (
                  <AccordionItem key={row.id} value={row.id}>
                    <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                      {rowHeaders[row.id]}
                    </AccordionTrigger>

                    <AccordionContent className="pt-0 pb-4">
                      <div className="space-y-3 border-t border-border/70 pt-3.5 text-xs sm:text-sm">
                        <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                          <div className="flex items-start gap-2">
                            <Calendar className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Check-In &amp; Out ({row.attendanceDate})
                              </div>
                              <div className="font-medium text-foreground">
                                In: {formatEatTime(row.checkInAt)} · Out:{" "}
                                {formatEatTime(row.checkOutAt)}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                Worked:{" "}
                                {formatDurationMinutes(row.workedMinutes)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Check-In Area &amp; GPS
                              </div>
                              <div className="font-medium break-words text-foreground">
                                {areaName}
                              </div>
                              {hasGps && (
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {Number(row.checkInLat).toFixed(5)},{" "}
                                  {Number(row.checkInLng).toFixed(5)}
                                  {row.checkInAccuracy != null
                                    ? ` · ±${row.checkInAccuracy}m`
                                    : ""}
                                </div>
                              )}
                              {row.checkOutManualLocation && (
                                <div className="mt-1 truncate text-[11px] text-muted-foreground">
                                  Out: {row.checkOutManualLocation}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <Building2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Team &amp; Shift
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {row.departmentName} ({row.departmentCode})
                              </div>
                              <div className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                                <UserCheck className="size-3 shrink-0" />
                                <span>
                                  {row.supervisorName ?? "No Supervisor"} ·{" "}
                                  {row.shiftName ?? "No Shift"}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {row.notes && (
                          <div className="flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-xs">
                            <FileText className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div>
                              <div className="text-muted-foreground">Notes</div>
                              <div className="mt-0.5 text-foreground">
                                {row.notes}
                              </div>
                            </div>
                          </div>
                        )}

                        {role !== "employee" && hasGps && (
                          <div className="flex justify-end pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={
                                selectedMapRecordId === row.id
                                  ? "default"
                                  : "outline"
                              }
                              onClick={() => focusOnMap(row.id)}
                            >
                              <LocateFixed />
                              <span>Locate on Map</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          )}

          {totalCount > 0 && (
            <BackendPagination
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              isPending={isFiltering}
              buildUrl={(nextPage, nextPageSize) =>
                buildAttendanceUrl({ page: nextPage, pageSize: nextPageSize })
              }
              onPageChange={(nextPage) =>
                navigateWithFilters({ page: nextPage })
              }
              onPageSizeChange={(nextPageSize) =>
                navigateWithFilters({ pageSize: nextPageSize, page: 1 })
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
