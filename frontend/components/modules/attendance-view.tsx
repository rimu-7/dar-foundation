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
import {
  adminAdjustAttendance,
  adminReopenAttendance,
  checkIn,
  checkOut,
  editTodayAttendanceNote,
  undoCheckOut,
} from "@/lib/api/attendance"
import { API_ORIGIN } from "@/lib/api/client"
import {
  getLocationConsent,
  getLocationConsentServerSnapshot,
  setLocationConsent,
  subscribeLocationConsent,
} from "@/lib/consent"
import { isStaffRole } from "@/lib/permissions"
import {
  addDaysToDateString,
  formatDurationMinutes,
  formatEatDateTime,
  formatEatTime,
  getEatMonthRange,
  getEatWeekRange,
} from "@/lib/timezone"
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
  UserCheck,
  Users,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

function extractEatHHmm(value: Date | string | null | undefined): string {
  if (!value) return ""
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Dar_es_Salaam",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d)
}

export function AttendanceView({
  role,
  viewerId,
  hasAdminAccess = false,
  isOwnerSuperAdmin = false,
  shiftLabel,
  data,
  rowHeaders,
}: AttendanceViewProps & { rowHeaders: Record<string, React.ReactNode> }) {
  const canParticipate = isStaffRole(role)
  const isAdminViewer = role === "super_admin" || Boolean(hasAdminAccess)
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [isFiltering, startFilterTransition] = React.useTransition()
  const [isExporting, setIsExporting] = React.useState(false)
  const consent = React.useSyncExternalStore(
    subscribeLocationConsent,
    getLocationConsent,
    getLocationConsentServerSnapshot
  )

  const [feedback, setFeedback] = React.useState<{
    type: "success" | "warning" | "error"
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

  // Undo check-out dialog state
  const [undoOpen, setUndoOpen] = React.useState(false)
  const [undoReason, setUndoReason] = React.useState("")
  const [undoError, setUndoError] = React.useState<string | null>(null)

  // Staff edit today's note dialog state
  const [editNoteOpen, setEditNoteOpen] = React.useState(false)
  const [editNoteValue, setEditNoteValue] = React.useState("")
  const [editNoteError, setEditNoteError] = React.useState<string | null>(null)

  // Required note dialog for early (>5m before shift end) or late (>30m after shift end) check-out
  const [checkoutNotePrompt, setCheckoutNotePrompt] = React.useState<{
    timing: "early" | "late"
    message: string
    payload: {
      mode: "gps" | "manual"
      lat: number | null
      lng: number | null
      accuracy: number | null
      manualLocation: string | null
      notes: string | null
    }
  } | null>(null)
  const [checkoutNoteValue, setCheckoutNoteValue] = React.useState("")
  const [checkoutNoteError, setCheckoutNoteError] = React.useState<
    string | null
  >(null)

  // Admin reopen / adjust dialogs state
  const [adminReopenTarget, setAdminReopenTarget] = React.useState<
    AttendanceViewProps["data"]["history"][number] | null
  >(null)
  const [adminReopenReason, setAdminReopenReason] = React.useState("")
  const [adminReopenError, setAdminReopenError] = React.useState<string | null>(
    null
  )

  const [adminAdjustTarget, setAdminAdjustTarget] = React.useState<
    AttendanceViewProps["data"]["history"][number] | null
  >(null)
  const [adjCheckInTime, setAdjCheckInTime] = React.useState("")
  const [adjCheckOutTime, setAdjCheckOutTime] = React.useState("")
  const [adjCheckInLoc, setAdjCheckInLoc] = React.useState("")
  const [adjCheckOutLoc, setAdjCheckOutLoc] = React.useState("")
  const [adjNotes, setAdjNotes] = React.useState("")
  const [adjReason, setAdjReason] = React.useState("")
  const [adjError, setAdjError] = React.useState<string | null>(null)

  // Filters & Map selection
  const [startDate, setStartDate] = useSyncedField(data.startDate)
  const [endDate, setEndDate] = useSyncedField(data.endDate ?? data.startDate)
  const [searchQuery, setSearchQuery] = useSyncedField(data.filters.search)
  const [statusFilter, setStatusFilter] = useSyncedField(data.filters.status)
  const [deptFilter, setDeptFilter] = useSyncedField(
    data.filters.departmentId ?? "all"
  )
  const [supFilter, setSupFilter] = useSyncedField(
    data.filters.supervisorId ?? "all"
  )
  const [shiftFilter, setShiftFilter] = useSyncedField(
    data.filters.shiftId ?? "all"
  )
  const [locModeFilter, setLocModeFilter] = useSyncedField(
    data.filters.locationMode ?? "all"
  )
  const [sortFilter, setSortFilter] = useSyncedField(
    data.filters.sort ?? "newest"
  )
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
          if (
            res.code === "EARLY_CHECKOUT_NOTE_REQUIRED" ||
            res.code === "LATE_CHECKOUT_NOTE_REQUIRED"
          ) {
            setFallbackModalType(null)
            setCheckoutNotePrompt({
              timing:
                res.code === "EARLY_CHECKOUT_NOTE_REQUIRED" ? "early" : "late",
              message: res.error,
              payload,
            })
            setCheckoutNoteValue(payload.notes ?? "")
            setCheckoutNoteError(null)
            return
          }
          setFeedback({
            type: "error",
            title: "Check-out failed",
            text: res.error,
          })
          return
        }
        setCheckoutNotePrompt(null)
        setCheckoutNoteValue("")
        setCheckoutNoteError(null)
        const isEarly = Boolean(res.data.isEarlyCheckout)
        const earlyMins = Number(res.data.earlyCheckoutMinutes ?? 0)
        const isLate = Boolean(res.data.isLateCheckout)
        const lateMins = Number(res.data.lateCheckoutMinutes ?? 0)
        setFeedback({
          type: isEarly ? "warning" : "success",
          title: isEarly
            ? `Early Check-Out recorded (${formatDurationMinutes(earlyMins)} early)`
            : isLate
              ? `Late Check-Out recorded (${formatDurationMinutes(lateMins)} after shift)`
              : "Evening Check-Out completed",
          text: isEarly
            ? `Checked out before your shift ended (worked ${formatDurationMinutes(res.data.workedMinutes)}). If this was accidental, you can click "Undo Check-Out" below to reopen your shift.`
            : isLate
              ? `Your overtime/late check-out note has been saved. Total worked today: ${formatDurationMinutes(res.data.workedMinutes)}.`
              : res.data.areaName
                ? `Checked out at ${res.data.areaName}. Worked ${formatDurationMinutes(res.data.workedMinutes)}.`
                : `Fresh check-out GPS saved. Total worked today: ${formatDurationMinutes(res.data.workedMinutes)}.`,
        })
      }

      setManualLocation("")
      setNotes("")
      setFallbackModalType(null)
      router.refresh()
    })
  }

  function handleCheckoutNoteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!checkoutNotePrompt) return
    const trimmed = checkoutNoteValue.trim()
    if (trimmed.length < 5) {
      setCheckoutNoteError(
        "Please enter a brief note (at least 5 characters) before checking out."
      )
      return
    }
    setCheckoutNoteError(null)
    submitAttendance("out", {
      ...checkoutNotePrompt.payload,
      notes: trimmed,
    })
  }

  function handleUndoCheckOutSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setUndoError(null)
    if (undoReason.trim().length < 5) {
      setUndoError("Please enter a brief reason (at least 5 characters).")
      return
    }
    startTransition(async () => {
      const res = await undoCheckOut({ reason: undoReason.trim() })
      if (!res.success) {
        setUndoError(res.error)
        return
      }
      setUndoOpen(false)
      setUndoReason("")
      setUndoError(null)
      setFeedback({
        type: "success",
        title: "Check-Out undone — shift reopened",
        text: `Your shift is active again. You can check out properly when your shift finishes (${res.data.remainingUndos} undo${res.data.remainingUndos === 1 ? "" : "s"} remaining today).`,
      })
      router.refresh()
    })
  }

  function handleEditNoteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEditNoteError(null)
    startTransition(async () => {
      const res = await editTodayAttendanceNote({ notes: editNoteValue })
      if (!res.success) {
        setEditNoteError(res.error)
        return
      }
      setEditNoteOpen(false)
      setFeedback({
        type: "success",
        title: "Attendance note updated",
        text: "Your updated note for today has been saved.",
      })
      router.refresh()
    })
  }

  function openAdminAdjustDialog(
    row: AttendanceViewProps["data"]["history"][number]
  ) {
    setAdminAdjustTarget(row)
    setAdjCheckInTime(extractEatHHmm(row.checkInAt))
    setAdjCheckOutTime(extractEatHHmm(row.checkOutAt))
    setAdjCheckInLoc(row.checkInManualLocation ?? "")
    setAdjCheckOutLoc(row.checkOutManualLocation ?? "")
    setAdjNotes(row.notes ?? "")
    setAdjReason("")
    setAdjError(null)
  }

  function handleAdminReopenSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!adminReopenTarget) return
    setAdminReopenError(null)
    if (adminReopenReason.trim().length < 5) {
      setAdminReopenError("Please provide an admin reason (min 5 characters).")
      return
    }
    startTransition(async () => {
      const res = await adminReopenAttendance(adminReopenTarget.id, {
        reason: adminReopenReason.trim(),
      })
      if (!res.success) {
        setAdminReopenError(res.error)
        return
      }
      const name = adminReopenTarget.employeeName
      setAdminReopenTarget(null)
      setAdminReopenReason("")
      setFeedback({
        type: "success",
        title: `Shift reopened for ${name}`,
        text: "The mistaken check-out was cleared and logged in the Audit Trail.",
      })
      router.refresh()
    })
  }

  function handleAdminAdjustSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!adminAdjustTarget) return
    setAdjError(null)
    if (adjReason.trim().length < 5) {
      setAdjError("Please provide an admin reason (min 5 characters).")
      return
    }
    startTransition(async () => {
      const res = await adminAdjustAttendance(adminAdjustTarget.id, {
        checkInTime: adjCheckInTime.trim() || undefined,
        checkOutTime: adjCheckOutTime.trim() ? adjCheckOutTime.trim() : null,
        checkInManualLocation: adjCheckInLoc.trim() || null,
        checkOutManualLocation: adjCheckOutLoc.trim() || null,
        notes: adjNotes.trim() || null,
        reason: adjReason.trim(),
      })
      if (!res.success) {
        setAdjError(res.error)
        return
      }
      const name = adminAdjustTarget.employeeName
      setAdminAdjustTarget(null)
      setFeedback({
        type: "success",
        title: `Attendance updated for ${name}`,
        text: "Times, worked hours, and audit log have been recalculated.",
      })
      router.refresh()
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

  const buildAttendanceParams = React.useCallback(
    (overrides?: {
      page?: number
      pageSize?: number
      startDate?: string
      endDate?: string
      status?: string
      departmentId?: string
      supervisorId?: string
      shiftId?: string
      locationMode?: string
      sort?: string
      search?: string
    }) => {
      const params = new URLSearchParams()
      const nextStart = overrides?.startDate ?? startDate
      const nextEnd = isAdminViewer ? (overrides?.endDate ?? endDate) : nextStart
      params.set("date", nextStart)
      if (isAdminViewer && nextEnd && nextEnd !== nextStart) {
        params.set("startDate", nextStart)
        params.set("endDate", nextEnd)
      }
      const nextSearch = (overrides?.search ?? searchQuery).trim()
      if (nextSearch) params.set("q", nextSearch)
      const nextStatus = overrides?.status ?? statusFilter
      if (nextStatus !== "all") params.set("status", nextStatus)

      if (isAdminViewer) {
        const nextDept = overrides?.departmentId ?? deptFilter
        const nextSup = overrides?.supervisorId ?? supFilter
        const nextShift = overrides?.shiftId ?? shiftFilter
        const nextLoc = overrides?.locationMode ?? locModeFilter
        const nextSort = overrides?.sort ?? sortFilter
        if (nextDept !== "all") params.set("dept", nextDept)
        if (nextSup !== "all") params.set("sup", nextSup)
        if (nextShift !== "all") params.set("shift", nextShift)
        if (nextLoc !== "all") params.set("loc", nextLoc)
        if (nextSort !== "newest") params.set("sort", nextSort)
      }

      params.set("page", String(overrides?.page ?? data.pagination.page))
      params.set(
        "pageSize",
        String(overrides?.pageSize ?? data.pagination.pageSize)
      )
      return params
    },
    [
      isAdminViewer,
      startDate,
      endDate,
      searchQuery,
      statusFilter,
      deptFilter,
      supFilter,
      shiftFilter,
      locModeFilter,
      sortFilter,
      data.pagination.page,
      data.pagination.pageSize,
    ]
  )

  const buildAttendanceUrl = React.useCallback(
    (
      overrides?: Parameters<typeof buildAttendanceParams>[0]
    ) => `/attendance?${buildAttendanceParams(overrides).toString()}`,
    [buildAttendanceParams]
  )

  const navigateWithFilters = React.useCallback(
    (overrides?: Parameters<typeof buildAttendanceParams>[0]) => {
      startFilterTransition(() => router.push(buildAttendanceUrl(overrides)))
    },
    [buildAttendanceUrl, router]
  )

  function applyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    navigateWithFilters({ page: 1 })
  }

  function applyDatePreset(preset: "today" | "yesterday" | "week" | "month") {
    let nextStart = data.todayEat
    let nextEnd = data.todayEat
    if (preset === "yesterday") {
      nextStart = addDaysToDateString(data.todayEat, -1)
      nextEnd = nextStart
    } else if (preset === "week") {
      const range = getEatWeekRange(data.todayEat)
      nextStart = range.start
      nextEnd = range.end
    } else if (preset === "month") {
      const range = getEatMonthRange(data.todayEat)
      nextStart = range.start
      nextEnd = range.end
    }
    setStartDate(nextStart)
    setEndDate(nextEnd)
    navigateWithFilters({ startDate: nextStart, endDate: nextEnd, page: 1 })
  }

  async function handleExportCsv() {
    if (!isAdminViewer || isExporting) return
    setIsExporting(true)
    try {
      const params = buildAttendanceParams({ page: 1 })
      params.delete("page")
      params.delete("pageSize")
      const searchVal = params.get("q")
      if (searchVal) {
        params.set("search", searchVal)
        params.delete("q")
      }
      const deptVal = params.get("dept")
      if (deptVal) {
        params.set("departmentId", deptVal)
        params.delete("dept")
      }
      const supVal = params.get("sup")
      if (supVal) {
        params.set("supervisorId", supVal)
        params.delete("sup")
      }
      const shiftVal = params.get("shift")
      if (shiftVal) {
        params.set("shiftId", shiftVal)
        params.delete("shift")
      }
      const locVal = params.get("loc")
      if (locVal) {
        params.set("locationMode", locVal)
        params.delete("loc")
      }

      const res = await fetch(
        `${API_ORIGIN}/api/v1/attendance/export?${params.toString()}`,
        { credentials: "include" }
      )
      if (!res.ok) {
        setFeedback({
          type: "error",
          title: "Export failed",
          text: "Unable to export attendance CSV right now. Please try again.",
        })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download =
        startDate === endDate
          ? `attendance-${startDate}.csv`
          : `attendance-${startDate}-to-${endDate}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setFeedback({
        type: "error",
        title: "Export failed",
        text: "Network error while exporting attendance CSV.",
      })
    } finally {
      setIsExporting(false)
    }
  }

  function resetFilters() {
    setStartDate(data.todayEat)
    setEndDate(data.todayEat)
    setSearchQuery("")
    setStatusFilter("all")
    setDeptFilter("all")
    setSupFilter("all")
    setShiftFilter("all")
    setLocModeFilter("all")
    setSortFilter("newest")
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
    if (!isAdminViewer) return []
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
      if (statusFilter === "early_checkout" && !row.isEarlyCheckout)
        return false
      if (statusFilter === "has_undo" && !(row.checkoutUndoCount ?? 0))
        return false
      return true
    })
  }, [isAdminViewer, data.mapRecords, searchQuery, statusFilter])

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
  const hasFiltersActive =
    Boolean(searchQuery.trim()) ||
    statusFilter !== "all" ||
    startDate !== data.todayEat ||
    (isAdminViewer &&
      (endDate !== startDate ||
        deptFilter !== "all" ||
        supFilter !== "all" ||
        shiftFilter !== "all" ||
        locModeFilter !== "all" ||
        sortFilter !== "newest"))
  const filterOptions = data.filterOptions ?? {
    departments: [],
    supervisors: [],
    shifts: [],
  }
  const summary = data.summary

  return (
    <div className="space-y-6">
      {isAdminViewer && data.mapSummary.mayBeTruncated && (
        <p role="status" className="text-sm text-muted-foreground">
          Showing the first {data.mapSummary.limit} matching GPS check-ins.
          Narrow the filters to see other locations.
        </p>
      )}
      {feedback && (
        <Alert
          variant={feedback.type === "error" ? "destructive" : "default"}
          className={
            feedback.type === "warning"
              ? "border-amber-500/50 bg-amber-500/10 text-amber-950 dark:text-amber-100"
              : undefined
          }
        >
          {feedback.type === "error" ? (
            <AlertCircle />
          ) : feedback.type === "warning" ? (
            <AlertTriangle className="text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="text-primary" />
          )}
          <AlertTitle>{feedback.title}</AlertTitle>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      {isAdminViewer && summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              key: "all",
              label: "Total Logs",
              value: summary.totalCount,
              icon: Users,
              bar: "bg-primary/70",
              iconBox: "bg-primary/10 text-primary",
              tone: "border-border/80 bg-card",
            },
            {
              key: "present",
              label: "On Time",
              value: summary.presentCount,
              icon: CheckCircle2,
              bar: "bg-emerald-500/80",
              iconBox:
                "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
              tone: "border-emerald-500/25 bg-emerald-500/[0.04]",
            },
            {
              key: "late",
              label: "Late Arrivals",
              value: summary.lateCount,
              icon: Clock,
              bar: "bg-rose-500/80",
              iconBox: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
              tone: "border-rose-500/25 bg-rose-500/[0.04]",
            },
            {
              key: "active",
              label: "Active Shift",
              value: summary.activeCount,
              icon: LocateFixed,
              bar: "bg-blue-500/80",
              iconBox: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
              tone: "border-blue-500/25 bg-blue-500/[0.04]",
            },
            {
              key: "early_checkout",
              label: "Early Out",
              value: summary.earlyCheckoutCount,
              icon: AlertTriangle,
              bar: "bg-amber-500/85",
              iconBox: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
              tone: "border-amber-500/35 bg-amber-500/[0.06]",
            },
            {
              key: "has_undo",
              label: "Undone",
              value: summary.undoCount,
              icon: Undo2,
              bar: "bg-orange-500/80",
              iconBox: "bg-orange-500/12 text-orange-600 dark:text-orange-400",
              tone: "border-orange-500/30 bg-orange-500/[0.05]",
            },
          ].map((stat) => {
            const active = statusFilter === stat.key
            const Icon = stat.icon
            const pct =
              stat.key !== "all" && summary.totalCount > 0
                ? Math.round((stat.value / summary.totalCount) * 100)
                : null
            return (
              <button
                key={stat.key}
                type="button"
                disabled={isFiltering}
                onClick={() => {
                  setStatusFilter(stat.key)
                  navigateWithFilters({ status: stat.key, page: 1 })
                }}
                className={`group relative overflow-hidden rounded-xl border p-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${stat.tone} ${
                  active ? "ring-2 ring-primary ring-offset-1" : ""
                }`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-0.5 ${stat.bar}`}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {stat.label}
                  </span>
                  <span
                    className={`flex size-7 items-center justify-center rounded-lg ${stat.iconBox}`}
                  >
                    <Icon className="size-3.5" />
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-1.5">
                  <span className="text-2xl font-bold tracking-tight tabular-nums">
                    {stat.value}
                  </span>
                  {pct !== null && (
                    <span className="rounded-full bg-background/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                      {pct}%
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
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
                <Alert
                  className={
                    todayRec.isEarlyCheckout
                      ? "border-amber-500/60 bg-amber-500/10"
                      : undefined
                  }
                >
                  {todayRec.isEarlyCheckout ? (
                    <AlertTriangle className="text-amber-600 dark:text-amber-400" />
                  ) : (
                    <CheckCircle2 className="text-primary" />
                  )}
                  <AlertTitle>
                    {todayRec.isEarlyCheckout
                      ? `Early Check-Out (${formatDurationMinutes(todayRec.earlyCheckoutMinutes ?? 0)} before shift end)`
                      : "Today's attendance completed"}
                  </AlertTitle>
                  <AlertDescription className="space-y-2.5">
                    <div>
                      Status: {todayRec.status.toUpperCase()} · Worked{" "}
                      {formatDurationMinutes(todayRec.workedMinutes)}
                      {todayRec.checkoutUndoCount
                        ? ` · Undone ${todayRec.checkoutUndoCount}× today`
                        : ""}
                      .
                    </div>
                    {(todayRec.canUndoCheckOut ??
                      (todayRec.checkoutUndoCount ?? 0) < 2) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => {
                            setUndoError(null)
                            setUndoReason("")
                            setUndoOpen(true)
                          }}
                          className="border-amber-500/60 bg-background hover:bg-amber-500/15"
                        >
                          <Undo2 />
                          <span>Undo Check-Out &amp; Reopen Shift</span>
                        </Button>
                        <span className="text-xs text-muted-foreground">
                          Checked out by mistake? Reopen your shift ({Math.max(0, 2 - (todayRec.checkoutUndoCount ?? 0))} left today).
                        </span>
                      </div>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              {todayRec?.checkInAt && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1 text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Today&apos;s Note:{" "}
                    </span>
                    <span className="break-words">
                      {todayRec.notes?.trim() || "No note added yet."}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      setEditNoteValue(todayRec.notes ?? "")
                      setEditNoteError(null)
                      setEditNoteOpen(true)
                    }}
                  >
                    <Pencil />
                    <span>Edit Note</span>
                  </Button>
                </div>
              )}

              <Dialog
                open={editNoteOpen}
                onOpenChange={(open) => {
                  if (!open && !isPending) setEditNoteOpen(false)
                }}
              >
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>Edit Today&apos;s Attendance Note</DialogTitle>
                    <DialogDescription>
                      Fix a typo or add context to your check-in / check-out
                      note for {data.todayEat}.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleEditNoteSubmit}>
                    <FieldGroup className="gap-4">
                      {editNoteError && (
                        <Alert variant="destructive">
                          <AlertCircle />
                          <AlertDescription>{editNoteError}</AlertDescription>
                        </Alert>
                      )}
                      <Field>
                        <FieldLabel htmlFor="edit-today-note">Note</FieldLabel>
                        <Textarea
                          id="edit-today-note"
                          rows={3}
                          value={editNoteValue}
                          onChange={(e) => setEditNoteValue(e.target.value)}
                          placeholder="Enter attendance note..."
                          maxLength={500}
                        />
                      </Field>
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => setEditNoteOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={isPending}>
                          {isPending ? <Spinner /> : <Pencil />}
                          <span>{isPending ? "Saving..." : "Save Note"}</span>
                        </Button>
                      </DialogFooter>
                    </FieldGroup>
                  </form>
                </DialogContent>
              </Dialog>

              <Dialog
                open={undoOpen}
                onOpenChange={(open) => {
                  if (!open && !isPending) setUndoOpen(false)
                }}
              >
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      <Undo2 className="size-4 text-amber-600 dark:text-amber-400" />
                      <span>Undo Check-Out &amp; Reopen Shift?</span>
                    </DialogTitle>
                    <DialogDescription>
                      This reopens your active shift so you can check out again
                      later. Your original check-out and this undo reason will
                      stay saved in the admin attendance log.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleUndoCheckOutSubmit}>
                    <FieldGroup className="gap-4">
                      {undoError && (
                        <Alert variant="destructive">
                          <AlertCircle />
                          <AlertDescription>{undoError}</AlertDescription>
                        </Alert>
                      )}
                      <Field>
                        <FieldLabel htmlFor="undo-checkout-reason">
                          Reason for Undoing Check-Out
                        </FieldLabel>
                        <Textarea
                          id="undo-checkout-reason"
                          rows={3}
                          value={undoReason}
                          onChange={(e) => setUndoReason(e.target.value)}
                          placeholder="e.g. Tapped check-out accidentally while wrapping up morning visit..."
                          required
                        />
                        <FieldDescription>
                          Required for admin transparency (at least 5
                          characters).
                        </FieldDescription>
                      </Field>
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => setUndoOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          disabled={isPending || undoReason.trim().length < 5}
                        >
                          {isPending ? <Spinner /> : <Undo2 />}
                          <span>
                            {isPending ? "Reopening Shift..." : "Confirm Undo"}
                          </span>
                        </Button>
                      </DialogFooter>
                    </FieldGroup>
                  </form>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        )}

        <Card className="overflow-hidden border-border/80 shadow-xs">
          <CardHeader className="flex flex-col gap-3 border-b border-border/60 bg-muted/20 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <SlidersHorizontal className="size-4" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold">
                  {isAdminViewer
                    ? "Attendance Filter & Export Command Bar"
                    : "Filter Attendance Logs"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {isAdminViewer
                    ? "Instant filters sync across KPIs, live map pins, and attendance logs."
                    : "Filter attendance logs by date, status, or staff details."}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdminViewer && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isExporting || isFiltering}
                  onClick={() => void handleExportCsv()}
                  className="bg-background"
                >
                  {isExporting ? <Spinner /> : <Download />}
                  <span>{isExporting ? "Exporting..." : "Export CSV"}</span>
                </Button>
              )}
              {hasFiltersActive && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  disabled={isFiltering}
                >
                  <RotateCcw />
                  <span>Reset All</span>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {/* Quick Status Filter Pills — 1-click instant filtering */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["present", "On Time"],
                  ["late", "Late"],
                  ["active", "Active Shift"],
                  ["checked_out", "Checked Out"],
                  ["early_checkout", "Early Out"],
                  ["has_undo", "Has Undo"],
                ] as const
              ).map(([key, label]) => {
                const isSelected = statusFilter === key
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isFiltering}
                    onClick={() => {
                      setStatusFilter(key)
                      navigateWithFilters({ status: key, page: 1 })
                    }}
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {isAdminViewer && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Calendar className="size-3.5 text-muted-foreground" />
                  <span className="mr-1 text-xs font-medium text-muted-foreground">
                    Quick range:
                  </span>
                  {(
                    [
                      ["today", "Today"],
                      ["yesterday", "Yesterday"],
                      ["week", "This Week"],
                      ["month", "This Month"],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isFiltering}
                      onClick={() => applyDatePreset(key)}
                      className="bg-background"
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {startDate === endDate
                    ? `Viewing ${startDate}`
                    : `${startDate} → ${endDate}`}
                </span>
              </div>
            )}

            <form onSubmit={applyFilters}>
              <FieldGroup className="gap-3.5">
                {role !== "employee" && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <Field className="flex-1">
                      <FieldLabel htmlFor="att-search">
                        Search Staff, Department, or Area
                      </FieldLabel>
                      <InputGroup>
                        <InputGroupAddon align="inline-start">
                          <Search />
                        </InputGroupAddon>
                        <InputGroupInput
                          id="att-search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search by name, email, DCF ID, department, or area..."
                        />
                      </InputGroup>
                    </Field>
                    <Button
                      type="submit"
                      disabled={isFiltering}
                      className="sm:w-auto"
                    >
                      {isFiltering ? <Spinner /> : <Search />}
                      <span>{isFiltering ? "Filtering..." : "Search"}</span>
                    </Button>
                  </div>
                )}

                <div
                  className={
                    isAdminViewer
                      ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                      : "grid gap-3 sm:grid-cols-2"
                  }
                >
                  <Field>
                    <FieldLabel htmlFor="att-date">
                      {isAdminViewer ? "From Date" : "Attendance Date"}
                    </FieldLabel>
                    <Input
                      id="att-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        const val = e.target.value
                        setStartDate(val)
                        const nextEnd =
                          !isAdminViewer || val > endDate ? val : endDate
                        if (nextEnd !== endDate) setEndDate(nextEnd)
                        if (val) {
                          navigateWithFilters({
                            startDate: val,
                            endDate: nextEnd,
                            page: 1,
                          })
                        }
                      }}
                    />
                  </Field>
                  {isAdminViewer && (
                    <Field>
                      <FieldLabel htmlFor="att-end-date">To Date</FieldLabel>
                      <Input
                        id="att-end-date"
                        type="date"
                        value={endDate}
                        min={startDate}
                        onChange={(e) => {
                          const val = e.target.value
                          setEndDate(val)
                          if (val) {
                            navigateWithFilters({
                              startDate,
                              endDate: val,
                              page: 1,
                            })
                          }
                        }}
                      />
                    </Field>
                  )}
                  {isAdminViewer && (
                    <Field>
                      <FieldLabel>Location Mode</FieldLabel>
                      <Select
                        value={locModeFilter}
                        onValueChange={(value) => {
                          if (!value) return
                          setLocModeFilter(value)
                          navigateWithFilters({ locationMode: value, page: 1 })
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {(
                              {
                                all: "All Modes",
                                gps: "GPS Verified",
                                manual: "Manual Location",
                              } as Record<string, string>
                            )[locModeFilter] ?? "All Modes"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Modes</SelectItem>
                          <SelectItem value="gps">GPS Verified</SelectItem>
                          <SelectItem value="manual">
                            Manual Location
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </div>

                {isAdminViewer && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Field>
                      <FieldLabel>Department</FieldLabel>
                      <Select
                        value={deptFilter}
                        onValueChange={(value) => {
                          if (!value) return
                          setDeptFilter(value)
                          navigateWithFilters({ departmentId: value, page: 1 })
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {deptFilter === "all"
                              ? "All Departments"
                              : (filterOptions.departments.find(
                                  (d) => d.id === deptFilter
                                )?.name ?? "Department")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Departments</SelectItem>
                          {filterOptions.departments.map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.name} ({d.code})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field>
                      <FieldLabel>Supervisor</FieldLabel>
                      <Select
                        value={supFilter}
                        onValueChange={(value) => {
                          if (!value) return
                          setSupFilter(value)
                          navigateWithFilters({ supervisorId: value, page: 1 })
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {supFilter === "all"
                              ? "All Supervisors"
                              : (filterOptions.supervisors.find(
                                  (s) => s.id === supFilter
                                )?.name ?? "Supervisor")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Supervisors</SelectItem>
                          {filterOptions.supervisors.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name} ({s.employeeCode})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field>
                      <FieldLabel>Shift</FieldLabel>
                      <Select
                        value={shiftFilter}
                        onValueChange={(value) => {
                          if (!value) return
                          setShiftFilter(value)
                          navigateWithFilters({ shiftId: value, page: 1 })
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {shiftFilter === "all"
                              ? "All Shifts"
                              : (filterOptions.shifts.find(
                                  (s) => s.id === shiftFilter
                                )?.name ?? "Shift")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Shifts</SelectItem>
                          {filterOptions.shifts.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>

                    <Field>
                      <FieldLabel>Sort By</FieldLabel>
                      <Select
                        value={sortFilter}
                        onValueChange={(value) => {
                          if (!value) return
                          setSortFilter(value)
                          navigateWithFilters({ sort: value, page: 1 })
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {(
                              {
                                newest: "Newest Check-In",
                                earliest: "Earliest Check-In",
                                most_late: "Most Late Minutes",
                                most_worked: "Most Worked Time",
                                code_asc: "Employee Code (A–Z)",
                              } as Record<string, string>
                            )[sortFilter] ?? "Newest Check-In"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="newest">
                            Newest Check-In
                          </SelectItem>
                          <SelectItem value="earliest">
                            Earliest Check-In
                          </SelectItem>
                          <SelectItem value="most_late">
                            Most Late Minutes
                          </SelectItem>
                          <SelectItem value="most_worked">
                            Most Worked Time
                          </SelectItem>
                          <SelectItem value="code_asc">
                            Employee Code (A–Z)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                )}

                {/* Active Filter Chips */}
                {hasFiltersActive && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Active filters:
                    </span>
                    {statusFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("all")
                          navigateWithFilters({ status: "all", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>Status: {statusFilter.replace("_", " ")}</span>
                        <X className="size-3" />
                      </button>
                    )}
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("")
                          navigateWithFilters({ search: "", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>Query: &ldquo;{searchQuery.trim()}&rdquo;</span>
                        <X className="size-3" />
                      </button>
                    )}
                    {deptFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeptFilter("all")
                          navigateWithFilters({ departmentId: "all", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>
                          Dept:{" "}
                          {filterOptions.departments.find(
                            (d) => d.id === deptFilter
                          )?.name ?? deptFilter}
                        </span>
                        <X className="size-3" />
                      </button>
                    )}
                    {supFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSupFilter("all")
                          navigateWithFilters({ supervisorId: "all", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>
                          Supervisor:{" "}
                          {filterOptions.supervisors.find(
                            (s) => s.id === supFilter
                          )?.name ?? supFilter}
                        </span>
                        <X className="size-3" />
                      </button>
                    )}
                    {shiftFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => {
                          setShiftFilter("all")
                          navigateWithFilters({ shiftId: "all", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>
                          Shift:{" "}
                          {filterOptions.shifts.find(
                            (s) => s.id === shiftFilter
                          )?.name ?? shiftFilter}
                        </span>
                        <X className="size-3" />
                      </button>
                    )}
                    {locModeFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => {
                          setLocModeFilter("all")
                          navigateWithFilters({ locationMode: "all", page: 1 })
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <span>Mode: {locModeFilter.toUpperCase()}</span>
                        <X className="size-3" />
                      </button>
                    )}
                  </div>
                )}
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>

      {isAdminViewer && (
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
              for{" "}
              {data.endDate && data.endDate !== data.startDate
                ? `${data.startDate} to ${data.endDate}`
                : data.startDate}{" "}
              (EAT)
              {isAdminViewer
                ? " · Map shows up to 100 matching GPS check-ins"
                : ""}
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
                  <AccordionItem
                    key={row.id}
                    value={row.id}
                    className={
                      row.isEarlyCheckout
                        ? "border-l-4 border-l-amber-500 bg-amber-500/5"
                        : row.checkoutUndoCount
                          ? "border-l-4 border-l-orange-400/80 bg-orange-500/5"
                          : undefined
                    }
                  >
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

                        {row.checkoutEvents &&
                          row.checkoutEvents.length > 0 && (
                            <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 text-xs">
                              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                <History className="size-3.5 text-amber-600 dark:text-amber-400" />
                                <span>
                                  Check-Out &amp; Undo History (
                                  {row.checkoutEvents.length})
                                </span>
                              </div>
                              <ol className="space-y-1.5">
                                {row.checkoutEvents.map((ev) => (
                                  <li
                                    key={ev.id}
                                    className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border/60 bg-background/80 px-2.5 py-1.5"
                                  >
                                    <div className="space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                                        {ev.type === "admin_reopen" ? (
                                          <Badge
                                            variant="outline"
                                            className="border-primary/50 bg-primary/10 text-primary"
                                          >
                                            Admin Reopened
                                            {ev.actorName
                                              ? ` · ${ev.actorName}`
                                              : ""}
                                          </Badge>
                                        ) : ev.type === "admin_adjust" ? (
                                          <Badge
                                            variant="outline"
                                            className="border-primary/50 bg-primary/10 text-primary"
                                          >
                                            Admin Adjusted
                                            {ev.actorName
                                              ? ` · ${ev.actorName}`
                                              : ""}
                                          </Badge>
                                        ) : ev.type === "undo_check_out" ? (
                                          <Badge
                                            variant="outline"
                                            className="border-orange-500/50 bg-orange-500/10 text-orange-800 dark:text-orange-300"
                                          >
                                            Undo Check-Out
                                          </Badge>
                                        ) : ev.isEarly ? (
                                          <Badge
                                            variant="outline"
                                            className="border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                          >
                                            Early Check-Out (-
                                            {formatDurationMinutes(
                                              ev.earlyMinutes ?? 0
                                            )}
                                            )
                                          </Badge>
                                        ) : (
                                          <Badge variant="secondary">
                                            Check-Out
                                          </Badge>
                                        )}
                                        {ev.locationLabel && (
                                          <span className="text-muted-foreground">
                                            · {ev.locationLabel}
                                          </span>
                                        )}
                                      </div>
                                      {ev.reason && (
                                        <p className="text-muted-foreground">
                                          Reason: {ev.reason}
                                        </p>
                                      )}
                                    </div>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {formatEatDateTime(ev.at)}
                                    </span>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}

                        {isAdminViewer && (
                          <div className="flex flex-wrap justify-end gap-2 pt-1">
                            {(isOwnerSuperAdmin ||
                              row.employeeId !== viewerId) &&
                              row.checkOutAt && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isPending}
                                  onClick={() => {
                                    setAdminReopenTarget(row)
                                    setAdminReopenReason("")
                                    setAdminReopenError(null)
                                  }}
                                >
                                  <Undo2 />
                                  <span>Reopen Shift</span>
                                </Button>
                              )}
                            {(isOwnerSuperAdmin ||
                              row.employeeId !== viewerId) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => openAdminAdjustDialog(row)}
                              >
                                <Pencil />
                                <span>Edit Times / Notes</span>
                              </Button>
                            )}
                            {hasGps && (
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
                            )}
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

      {/* Admin Reopen Shift Dialog */}
      {/* Early / Late Check-Out Note Required Dialog */}
      <Dialog
        open={Boolean(checkoutNotePrompt)}
        onOpenChange={(open) => {
          if (!open && !isPending) {
            setCheckoutNotePrompt(null)
            setCheckoutNoteError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle
                className={
                  checkoutNotePrompt?.timing === "early"
                    ? "size-4 text-amber-600 dark:text-amber-400"
                    : "size-4 text-primary"
                }
              />
              <span>
                {checkoutNotePrompt?.timing === "early"
                  ? "Early Check-Out Note Required"
                  : "Late / Overtime Check-Out Note Required"}
              </span>
            </DialogTitle>
            <DialogDescription>
              {checkoutNotePrompt?.timing === "early"
                ? "You are checking out more than 5 minutes before your shift ends. Please add a brief note explaining why before completing check-out."
                : "You are checking out more than 30 minutes after your shift ended. Please add a brief note explaining the late/overtime check-out before completing check-out."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCheckoutNoteSubmit}>
            <FieldGroup className="gap-4">
              {checkoutNoteError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{checkoutNoteError}</AlertDescription>
                </Alert>
              )}
              <Field>
                <FieldLabel htmlFor="checkout-required-note">
                  {checkoutNotePrompt?.timing === "early"
                    ? "Reason for Early Check-Out"
                    : "Reason for Late / Overtime Check-Out"}
                </FieldLabel>
                <Textarea
                  id="checkout-required-note"
                  rows={3}
                  value={checkoutNoteValue}
                  onChange={(e) => setCheckoutNoteValue(e.target.value)}
                  placeholder={
                    checkoutNotePrompt?.timing === "early"
                      ? "e.g. Approved medical appointment, field assignment wrapped early..."
                      : "e.g. Stayed late to finish beneficiary distribution log..."
                  }
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Minimum 5 characters. Grace window: 5 min before to 30 min
                  after shift end.
                </p>
              </Field>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => {
                    setCheckoutNotePrompt(null)
                    setCheckoutNoteError(null)
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || checkoutNoteValue.trim().length < 5}
                >
                  {isPending ? <Spinner /> : <LogOut />}
                  <span>
                    {isPending
                      ? "Checking Out..."
                      : "Submit Note & Check Out"}
                  </span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(adminReopenTarget)}
        onOpenChange={(open) => {
          if (!open && !isPending) setAdminReopenTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>Reopen Shift for {adminReopenTarget?.employeeName}</span>
            </DialogTitle>
            <DialogDescription>
              Clears the mistaken check-out on {adminReopenTarget?.attendanceDate}{" "}
              so the employee can check out again properly. Recorded permanently
              in the Audit Log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdminReopenSubmit}>
            <FieldGroup className="gap-4">
              {adminReopenError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{adminReopenError}</AlertDescription>
                </Alert>
              )}
              <Field>
                <FieldLabel htmlFor="admin-reopen-reason">
                  Admin Reason
                </FieldLabel>
                <Textarea
                  id="admin-reopen-reason"
                  rows={3}
                  value={adminReopenReason}
                  onChange={(e) => setAdminReopenReason(e.target.value)}
                  placeholder="e.g. Employee tapped check-out by mistake and asked admin to reopen shift..."
                  required
                />
              </Field>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setAdminReopenTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || adminReopenReason.trim().length < 5}
                >
                  {isPending ? <Spinner /> : <Undo2 />}
                  <span>{isPending ? "Reopening..." : "Confirm Reopen"}</span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin Adjust Attendance Dialog */}
      <Dialog
        open={Boolean(adminAdjustTarget)}
        onOpenChange={(open) => {
          if (!open && !isPending) setAdminAdjustTarget(null)
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-primary" />
              <span>
                Edit Attendance — {adminAdjustTarget?.employeeName} (
                {adminAdjustTarget?.attendanceDate})
              </span>
            </DialogTitle>
            <DialogDescription>
              Correct mistaken check-in/check-out times (EAT), location labels,
              or notes. Worked hours, early check-out status, and auto-grade
              recalculate automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdminAdjustSubmit}>
            <FieldGroup className="gap-3.5">
              {adjError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{adjError}</AlertDescription>
                </Alert>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="adj-checkin-time">
                    Check-In Time (EAT)
                  </FieldLabel>
                  <Input
                    id="adj-checkin-time"
                    type="time"
                    value={adjCheckInTime}
                    onChange={(e) => setAdjCheckInTime(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="adj-checkout-time">
                    Check-Out Time (EAT)
                  </FieldLabel>
                  <Input
                    id="adj-checkout-time"
                    type="time"
                    value={adjCheckOutTime}
                    onChange={(e) => setAdjCheckOutTime(e.target.value)}
                  />
                  <FieldDescription>
                    Leave empty to clear check-out (reopen shift).
                  </FieldDescription>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="adj-checkin-loc">
                    Check-In Location
                  </FieldLabel>
                  <Input
                    id="adj-checkin-loc"
                    value={adjCheckInLoc}
                    onChange={(e) => setAdjCheckInLoc(e.target.value)}
                    placeholder="Area / work site"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="adj-checkout-loc">
                    Check-Out Location
                  </FieldLabel>
                  <Input
                    id="adj-checkout-loc"
                    value={adjCheckOutLoc}
                    onChange={(e) => setAdjCheckOutLoc(e.target.value)}
                    placeholder="Area / work site"
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="adj-notes">Notes</FieldLabel>
                <Textarea
                  id="adj-notes"
                  rows={2}
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder="Optional attendance notes..."
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="adj-reason">
                  Admin Adjustment Reason (Required)
                </FieldLabel>
                <Textarea
                  id="adj-reason"
                  rows={2}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Corrected mistaken check-out time verified with supervisor..."
                  required
                />
              </Field>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setAdminAdjustTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || adjReason.trim().length < 5}
                >
                  {isPending ? <Spinner /> : <ShieldCheck />}
                  <span>{isPending ? "Saving..." : "Save Adjustment"}</span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
