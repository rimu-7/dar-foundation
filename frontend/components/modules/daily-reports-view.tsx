"use client"

import { useSyncedField } from "@/hooks/use-synced-field"

import type { DailyReportsData } from "@/lib/types/portal"

import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeIdentity } from "@/components/employee-identity"
import {
  AttachmentGallery,
  FieldAttachmentsInput,
} from "@/components/field-attachments"
import { DailyReportsLedgerSkeleton } from "@/components/modules/daily-reports-skeleton"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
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
import { getQueryClient } from "@/lib/api/query-client"
import { submitEveningReport, submitMorningReport } from "@/lib/api/reports"
import {
  clearLocalReportDraft,
  pushOutboxItem,
  readOutboxItems,
  removeOutboxItem,
  updateOutboxItemError,
  useLocalReportDraft,
  useOnlineStatus,
  useReportOutbox,
  withReportSyncLock,
  writeLocalReportDraft,
  type DailyReportOutboxItem,
} from "@/lib/offline-draft"
import { isStaffRole, type AppRole } from "@/lib/permissions"
import { formatEatTime } from "@/lib/timezone"
import type { PortalSession } from "@/lib/types/session"
import { cn } from "@/lib/utils"
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  CloudOff,
  FileText,
  HardDriveDownload,
  MapPin,
  MapPinCheck,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Sun,
  UserCheck,
  Wifi,
  WifiOff,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { generateUuid } from "@/lib/utils"
import * as React from "react"

type ReportStatusKey =
  "graded" | "completed" | "morning_submitted" | "on_leave" | "missing"

const STATUS_META: Record<
  ReportStatusKey,
  {
    label: string
    shortHint: string
    icon: React.ComponentType<{ className?: string }>
    badgeClass: string
    accentBorder: string
    cardActiveClass: string
    iconPillClass: string
    barClass: string
    countTextClass: string
  }
> = {
  graded: {
    label: "Graded",
    shortHint: "Reviewed & scored",
    icon: Award,
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    accentBorder: "border-l-4 border-l-emerald-500",
    cardActiveClass:
      "border-emerald-500 bg-emerald-500/[0.07] ring-2 ring-emerald-500/25",
    iconPillClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    barClass: "bg-emerald-500",
    countTextClass: "text-emerald-700 dark:text-emerald-300",
  },
  completed: {
    label: "Completed",
    shortHint: "Ready for grading",
    icon: CheckCircle2,
    badgeClass:
      "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300",
    accentBorder: "border-l-4 border-l-sky-500",
    cardActiveClass: "border-sky-500 bg-sky-500/[0.07] ring-2 ring-sky-500/25",
    iconPillClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    barClass: "bg-sky-500",
    countTextClass: "text-sky-700 dark:text-sky-300",
  },
  morning_submitted: {
    label: "Morning Only",
    shortHint: "Awaiting evening wrap",
    icon: Sun,
    badgeClass:
      "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300",
    accentBorder: "border-l-4 border-l-amber-500",
    cardActiveClass:
      "border-amber-500 bg-amber-500/[0.07] ring-2 ring-amber-500/25",
    iconPillClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    barClass: "bg-amber-500",
    countTextClass: "text-amber-700 dark:text-amber-300",
  },
  on_leave: {
    label: "Approved Leave",
    shortHint: "Excused & shielded",
    icon: CalendarOff,
    badgeClass:
      "border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300",
    accentBorder: "border-l-4 border-l-violet-500",
    cardActiveClass:
      "border-violet-500 bg-violet-500/[0.07] ring-2 ring-violet-500/25",
    iconPillClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    barClass: "bg-violet-500",
    countTextClass: "text-violet-700 dark:text-violet-300",
  },
  missing: {
    label: "Missing",
    shortHint: "No submission yet",
    icon: AlertCircle,
    badgeClass:
      "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300",
    accentBorder: "border-l-4 border-l-rose-500",
    cardActiveClass:
      "border-rose-500 bg-rose-500/[0.07] ring-2 ring-rose-500/25",
    iconPillClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    barClass: "bg-rose-500",
    countTextClass: "text-rose-700 dark:text-rose-300",
  },
}

function getStatusMeta(status: string) {
  if (
    status === "graded" ||
    status === "completed" ||
    status === "morning_submitted" ||
    status === "on_leave" ||
    status === "missing"
  ) {
    return STATUS_META[status]
  }
  return STATUS_META.missing
}

function getScoreBadgeClass(totalScore: number) {
  if (totalScore >= 85) {
    return "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
  }
  if (totalScore >= 70) {
    return "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300"
  }
  if (totalScore >= 55) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
  }
  return "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) return dateStr
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

function ReportStatusBadge({ status }: { status: string }) {
  const meta = getStatusMeta(status)
  const Icon = meta.icon
  return (
    <Badge
      variant="outline"
      className={cn("gap-1 font-medium", meta.badgeClass)}
    >
      <Icon className="size-3" />
      <span>{meta.label}</span>
    </Badge>
  )
}

function WorkflowStepPill({
  stepNumber,
  label,
  state,
  detail,
}: {
  stepNumber: number
  label: string
  state: "done" | "active" | "pending" | "warning"
  detail: string
}) {
  const pillStyle =
    state === "done"
      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
      : state === "active"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
        : state === "warning"
          ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          : "border-border bg-muted/35 text-muted-foreground"

  const numStyle =
    state === "done"
      ? "bg-emerald-500 text-white"
      : state === "active"
        ? "bg-amber-500 text-white"
        : state === "warning"
          ? "bg-rose-500 text-white"
          : "bg-muted-foreground/25 text-muted-foreground"

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2.5 overflow-hidden rounded-lg border px-3 py-2 text-xs transition-colors",
        pillStyle
      )}
    >
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
          numStyle
        )}
      >
        {state === "done" ? <CheckCircle2 className="size-3.5" /> : stepNumber}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{label}</div>
        <div className="truncate text-[11px] opacity-80" title={detail}>
          {detail}
        </div>
      </div>
    </div>
  )
}

export function DailyReportsView({
  role,
  draftScopeKey,
  data,
}: {
  role: AppRole
  draftScopeKey?: string
  data: DailyReportsData
}) {
  const router = useRouter()
  const canSubmitReports = isStaffRole(role)
  const [scopeKey] = React.useState(draftScopeKey || `anon:${data.todayEat}`)
  const [editorDate] = React.useState(data.todayEat)
  const staleOfficeDate = editorDate !== data.todayEat
  const isOnline = useOnlineStatus()
  const localDraft = useLocalReportDraft(scopeKey)
  const outboxItems = useReportOutbox(scopeKey)
  const [isPending, startTransition] = React.useTransition()
  const [isNavPending, startNavTransition] = React.useTransition()
  const [isSyncingOutbox, setIsSyncingOutbox] = React.useState(false)
  const [storageUnavailable, setStorageUnavailable] = React.useState(false)
  const [draftBannerDismissed, setDraftBannerDismissed] = React.useState(false)
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)

  const [plannedActivities, setPlannedActivities] = React.useState(
    data.myTodayReport?.plannedActivities ?? ""
  )
  const resolvedAutoLocation =
    data.myTodayReport?.morningWorkLocation ??
    data.autoGpsLocation ??
    data.suggestedLocation ??
    ""
  const [completedActivities, setCompletedActivities] = React.useState(
    data.myTodayReport?.completedActivities ?? ""
  )
  const [pendingActivities, setPendingActivities] = React.useState(
    data.myTodayReport?.pendingActivities ?? ""
  )
  const [challengesAndComments, setChallengesAndComments] = React.useState(
    data.myTodayReport?.challengesAndComments ?? ""
  )
  const [attachmentUrls, setAttachmentUrls] = React.useState<string[]>(
    data.myTodayReport?.attachmentUrls ?? []
  )

  const [search, setSearch] = useSyncedField(data.filters.search)
  const [filterDate, setFilterDate] = useSyncedField(data.filters.reportDate)
  const [filterStatus, setFilterStatus] = useSyncedField(data.filters.status)

  const isLocked = data.myTodayReport?.status === "graded"
  const formsDisabled = isLocked || staleOfficeDate || !data.hasCheckedInToday
  const hasMorningSubmitted = Boolean(data.myTodayReport?.morningSubmittedAt)
  const hasEveningSubmitted = Boolean(data.myTodayReport?.eveningSubmittedAt)
  const activeTasks = data.activeTasks ?? []

  function updatePlannedActivities(next: string) {
    setPlannedActivities(next)
    setStorageUnavailable(
      !writeLocalReportDraft(scopeKey, { plannedActivities: next })
    )
  }

  function updateCompletedActivities(next: string) {
    setCompletedActivities(next)
    setStorageUnavailable(
      !writeLocalReportDraft(scopeKey, { completedActivities: next })
    )
  }

  function updatePendingActivities(next: string) {
    setPendingActivities(next)
    setStorageUnavailable(
      !writeLocalReportDraft(scopeKey, { pendingActivities: next })
    )
  }

  function updateChallengesAndComments(next: string) {
    setChallengesAndComments(next)
    setStorageUnavailable(
      !writeLocalReportDraft(scopeKey, { challengesAndComments: next })
    )
  }

  function updateAttachmentUrls(next: string[]) {
    setAttachmentUrls(next)
    setStorageUnavailable(
      !writeLocalReportDraft(scopeKey, { attachmentUrls: next })
    )
  }

  const hasRestorableDraft = Boolean(
    localDraft &&
    !draftBannerDismissed &&
    !isLocked &&
    ((localDraft.plannedActivities &&
      localDraft.plannedActivities !== plannedActivities) ||
      (localDraft.completedActivities &&
        localDraft.completedActivities !== completedActivities) ||
      (localDraft.pendingActivities &&
        localDraft.pendingActivities !== pendingActivities) ||
      (localDraft.challengesAndComments &&
        localDraft.challengesAndComments !== challengesAndComments) ||
      (localDraft.attachmentUrls &&
        localDraft.attachmentUrls.length > 0 &&
        JSON.stringify(localDraft.attachmentUrls) !==
          JSON.stringify(attachmentUrls)))
  )

  function handleRestoreLocalDraft() {
    if (!localDraft) return
    if (localDraft.plannedActivities) {
      setPlannedActivities(localDraft.plannedActivities)
    }
    if (localDraft.completedActivities) {
      setCompletedActivities(localDraft.completedActivities)
    }
    if (localDraft.pendingActivities) {
      setPendingActivities(localDraft.pendingActivities)
    }
    if (localDraft.challengesAndComments) {
      setChallengesAndComments(localDraft.challengesAndComments)
    }
    if (localDraft.attachmentUrls?.length) {
      setAttachmentUrls(localDraft.attachmentUrls)
    }
    setDraftBannerDismissed(true)
    setFeedback({
      type: "success",
      title: "Local offline draft restored",
      text: "Your cached text was restored into the report fields. Submit when ready.",
    })
  }

  function handleDiscardLocalDraft() {
    clearLocalReportDraft(scopeKey)
    setDraftBannerDismissed(true)
  }

  const syncOutboxQueue = React.useCallback(async () => {
    if (!canSubmitReports) return
    setIsSyncingOutbox(true)
    try {
      await withReportSyncLock(scopeKey, async () => {
        const queued = readOutboxItems(scopeKey).sort(
          (a, b) =>
            Number(a.kind === "evening") - Number(b.kind === "evening") ||
            a.queuedAt.localeCompare(b.queuedAt)
        )
        let synced = 0
        for (const item of queued) {
          const session = getQueryClient().getQueryData<PortalSession | null>([
            "session",
          ])
          if (!session || !scopeKey.startsWith(session.user.id + ":")) break
          // Old stored items retain the date from their account/date storage scope.
          const payload = {
            ...item.payload,
            expectedReportDate:
              item.payload.expectedReportDate ?? scopeKey.slice(-10),
          }
          const res =
            item.kind === "morning"
              ? await submitMorningReport(
                  payload as Parameters<typeof submitMorningReport>[0]
                )
              : await submitEveningReport(
                  payload as Parameters<typeof submitEveningReport>[0]
                )
          if (!res.success) {
            updateOutboxItemError(scopeKey, item.id, res.error)
            break
          }
          removeOutboxItem(scopeKey, item.id)
          const { expectedReportDate: _date, ...fields } = item.payload
          void _date
          const draftFields =
            item.kind === "morning"
              ? {
                  plannedActivities: (fields as { plannedActivities: string })
                    .plannedActivities,
                }
              : fields
          clearLocalReportDraft(scopeKey, item.kind, draftFields)
          synced++
        }
        if (synced)
          setFeedback({
            type: "success",
            title: "Offline outbox synced",
            text: "Queued reports were saved for their original office date.",
          })
      })
    } catch (error) {
      setFeedback({
        type: "error",
        title: "Outbox kept on this device",
        text:
          error instanceof Error
            ? error.message
            : "Sync was interrupted. Try again when connected.",
      })
    } finally {
      setIsSyncingOutbox(false)
    }
  }, [scopeKey, canSubmitReports])

  React.useEffect(() => {
    const handleOnline = () => {
      if (readOutboxItems(scopeKey).length > 0) {
        void syncOutboxQueue()
      }
    }
    window.addEventListener("online", handleOnline)
    return () => window.removeEventListener("online", handleOnline)
  }, [scopeKey, syncOutboxQueue])

  function appendTasksToField(
    target: "morning" | "evening",
    specificTaskTitle?: string
  ) {
    const titlesToAdd = specificTaskTitle
      ? [specificTaskTitle]
      : activeTasks.map((t) => t.title)
    if (titlesToAdd.length === 0) return

    const prev = target === "morning" ? plannedActivities : completedActivities
    const existingLower = prev.toLowerCase()
    const freshLines = titlesToAdd
      .filter((title) => !existingLower.includes(title.toLowerCase()))
      .map((title) => `- ${title}`)
    if (freshLines.length === 0) return
    const trimmed = prev.trimEnd()
    const next = trimmed
      ? `${trimmed}\n${freshLines.join("\n")}`
      : freshLines.join("\n")
    if (target === "morning") {
      updatePlannedActivities(next)
    } else {
      updateCompletedActivities(next)
    }
  }

  function saveToOutbox(item: DailyReportOutboxItem) {
    const saved = pushOutboxItem(scopeKey, item)
    setFeedback(
      saved
        ? {
            type: "success",
            title: "Saved to Offline Outbox",
            text:
              "Saved on this device for " +
              item.payload.expectedReportDate +
              ". It will retry when connected; old dates require supervisor resolution.",
          }
        : {
            type: "error",
            title: "Unable to save offline",
            text: "This browser denied storage or it is full. Keep this page open and copy your text before leaving.",
          }
    )
  }

  function submitReport(item: DailyReportOutboxItem) {
    if (
      !canSubmitReports ||
      !data.hasCheckedInToday ||
      isLocked ||
      staleOfficeDate
    )
      return
    setFeedback(null)
    if (!isOnline) {
      saveToOutbox(item)
      return
    }
    startTransition(async () => {
      const send = async () => {
        const session = getQueryClient().getQueryData<PortalSession | null>([
          "session",
        ])
        if (!session || !scopeKey.startsWith(session.user.id + ":")) return
        const result =
          item.kind === "morning"
            ? await submitMorningReport(item.payload)
            : await submitEveningReport(item.payload)
        if (!result.success) {
          if (result.status === 0) saveToOutbox(item)
          else
            setFeedback({
              type: "error",
              title: "Report could not be submitted",
              text: result.error,
            })
          return
        }
        const { expectedReportDate: _date, ...fields } = item.payload
        void _date
        const draftFields =
          item.kind === "morning"
            ? {
                plannedActivities: (fields as { plannedActivities: string })
                  .plannedActivities,
              }
            : fields
        clearLocalReportDraft(scopeKey, item.kind, draftFields)
        setFeedback({
          type: "success",
          title:
            item.kind === "morning"
              ? "Morning plan submitted"
              : "Evening report submitted",
          text: "Saved for " + item.payload.expectedReportDate + " (EAT).",
        })
      }
      try {
        if (navigator.locks) await withReportSyncLock(scopeKey, send, false)
        else await send()
      } catch {
        setFeedback({
          type: "error",
          title: "Submission interrupted",
          text: "Your text remains in the form. Please try again.",
        })
      }
    })
  }
  function handleMorningSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submitReport({
      id: generateUuid(),
      kind: "morning",
      queuedAt: new Date().toISOString(),
      payload: {
        plannedActivities,
        morningWorkLocation: resolvedAutoLocation,
        expectedReportDate: editorDate,
      },
    })
  }
  function handleEveningSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submitReport({
      id: generateUuid(),
      kind: "evening",
      queuedAt: new Date().toISOString(),
      payload: {
        completedActivities,
        pendingActivities,
        challengesAndComments,
        attachmentUrls,
        expectedReportDate: editorDate,
      },
    })
  }

  const buildReportsUrl = React.useCallback(
    (overrides?: {
      page?: number
      pageSize?: number
      date?: string
      status?: string
      q?: string
    }) => {
      const nextPage = overrides?.page ?? data.pagination.page
      const nextPageSize = overrides?.pageSize ?? data.pagination.pageSize
      const nextDate = overrides?.date ?? filterDate
      const nextStatus = overrides?.status ?? filterStatus
      const nextQ = (overrides?.q ?? search).trim()

      const params = new URLSearchParams()
      if (nextPage > 1) params.set("page", String(nextPage))
      if (nextPageSize !== 10) params.set("pageSize", String(nextPageSize))
      if (nextDate && nextDate !== data.todayEat) params.set("date", nextDate)
      if (nextStatus !== "all") params.set("status", nextStatus)
      if (nextQ) params.set("q", nextQ)

      const qs = params.toString()
      return qs ? `/reports/daily?${qs}` : "/reports/daily"
    },
    [
      data.pagination.page,
      data.pagination.pageSize,
      data.todayEat,
      filterDate,
      filterStatus,
      search,
    ]
  )

  const navigateWithFilters = React.useCallback(
    (overrides?: {
      page?: number
      pageSize?: number
      date?: string
      status?: string
      q?: string
    }) => {
      const targetUrl = buildReportsUrl(overrides)
      startNavTransition(() => {
        router.push(targetUrl)
      })
    },
    [buildReportsUrl, router]
  )

  React.useEffect(() => {
    const trimmed = search.trim()
    if (trimmed === data.filters.search) return
    const timer = setTimeout(() => {
      navigateWithFilters({ q: trimmed, page: 1 })
    }, 350)
    return () => clearTimeout(timer)
  }, [data.filters.search, navigateWithFilters, search])

  const hasActiveFilters =
    search.trim().length > 0 ||
    filterStatus !== "all" ||
    filterDate !== data.todayEat

  function resetAllFilters() {
    setSearch("")
    setFilterStatus("all")
    setFilterDate(data.todayEat)
    startNavTransition(() => {
      router.push(
        data.pagination.pageSize !== 10
          ? `/reports/daily?pageSize=${data.pagination.pageSize}`
          : "/reports/daily"
      )
    })
  }

  function handleDateStep(deltaDays: number) {
    const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(filterDate)
      ? filterDate
      : data.todayEat
    const targetDate = shiftIsoDate(baseDate, deltaDays)
    if (targetDate > data.todayEat) return
    setFilterDate(targetDate)
    navigateWithFilters({ date: targetDate, page: 1 })
  }

  function handleQuickStatusToggle(statusKey: ReportStatusKey) {
    const nextStatus = filterStatus === statusKey ? "all" : statusKey
    setFilterStatus(nextStatus)
    navigateWithFilters({ status: nextStatus, page: 1 })
  }

  const { page, pageSize, totalCount, totalPages, totalDirectoryCount } =
    data.pagination
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, totalCount)
  const summaryTotal = Math.max(1, data.summary.totalDirectoryCount)

  const kpiBuckets: {
    key: ReportStatusKey
    count: number
  }[] = [
    { key: "graded", count: data.summary.gradedCount },
    { key: "completed", count: data.summary.completedCount },
    { key: "morning_submitted", count: data.summary.morningCount },
    { key: "on_leave", count: data.summary.onLeaveCount ?? 0 },
    { key: "missing", count: data.summary.missingCount },
  ]

  const submittedTotalCount =
    data.summary.gradedCount +
    data.summary.completedCount +
    data.summary.morningCount
  const compliancePct =
    data.summary.totalDirectoryCount > 0
      ? Math.round(
          (submittedTotalCount / data.summary.totalDirectoryCount) * 100
        )
      : 0

  return (
    <div className="w-full space-y-6 pb-16 sm:pb-6">
      {feedback && (
        <Alert
          variant={feedback.type === "error" ? "destructive" : "default"}
          className={
            feedback.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10"
              : undefined
          }
        >
          {feedback.type === "error" ? (
            <AlertCircle />
          ) : (
            <CheckCircle2 className="text-emerald-600 dark:text-emerald-400" />
          )}
          <AlertTitle>{feedback.title}</AlertTitle>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      {canSubmitReports && (
        <>
          {data.isOnApprovedLeaveToday && (
            <Alert className="border-violet-500/40 bg-violet-500/10">
              <CalendarOff className="text-violet-600 dark:text-violet-400" />
              <AlertTitle>
                You Are On Approved Leave Today ({data.todayEat})
              </AlertTitle>
              <AlertDescription>
                Your approved leave covers today&apos;s shift—automated
                attendance and missing-report penalties are automatically
                exempted.
              </AlertDescription>
            </Alert>
          )}

          {!data.hasCheckedInToday &&
            !isLocked &&
            !data.isOnApprovedLeaveToday && (
              <Alert className="border-amber-500/40 bg-amber-500/10">
                <MapPinCheck className="text-amber-600 dark:text-amber-400" />
                <AlertTitle>Morning Check-In Required First</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Complete your 1-click GPS Morning Check-In before submitting
                    today&apos;s daily report. Check-In GPS attaches
                    automatically.
                  </span>
                  <Button
                    size="sm"
                    render={<Link href="/attendance" />}
                    nativeButton={false}
                  >
                    <span>Go to Check-In</span>
                    <ArrowRight />
                  </Button>
                </AlertDescription>
              </Alert>
            )}

          {isLocked && (
            <Alert className="border-emerald-500/40 bg-emerald-500/10">
              <Award className="text-emerald-600 dark:text-emerald-400" />
              <AlertTitle>
                Today&apos;s Report is Graded &amp; Locked
              </AlertTitle>
              <AlertDescription>
                Your supervisor has already evaluated today&apos;s submission.
              </AlertDescription>
            </Alert>
          )}

          {/* Visual 4-Step Daily Pipeline Strip for Current User */}
          <Card className="w-full overflow-hidden shadow-xs">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="size-4 text-primary" />
                  <span>Today&apos;s Submission Flow ({data.todayEat})</span>
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      isOnline
                        ? "gap-1 border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "gap-1 border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    }
                  >
                    {isOnline ? (
                      <>
                        <Wifi className="size-3" />
                        <span>
                          {storageUnavailable
                            ? "Draft storage unavailable"
                            : "Online · Local draft enabled"}
                        </span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="size-3" />
                        <span>Offline · Local Drafts Active</span>
                      </>
                    )}
                  </Badge>
                  {localDraft?.updatedAt ? (
                    <Badge
                      variant="outline"
                      className="border-sky-500/30 bg-sky-500/10 text-[11px] text-sky-700 dark:text-sky-300"
                    >
                      Draft cached {formatEatTime(localDraft.updatedAt)}
                    </Badge>
                  ) : null}
                  {data.myTodayReport?.status ? (
                    <ReportStatusBadge status={data.myTodayReport.status} />
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    >
                      {data.hasCheckedInToday
                        ? "Ready for Morning Plan"
                        : "Check-In Needed"}
                    </Badge>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              <WorkflowStepPill
                stepNumber={1}
                label="Morning Check-In"
                state={data.hasCheckedInToday ? "done" : "warning"}
                detail={
                  data.hasCheckedInToday
                    ? resolvedAutoLocation || "GPS Captured"
                    : "Required before reporting"
                }
              />
              <WorkflowStepPill
                stepNumber={2}
                label="Morning Activity Plan"
                state={
                  hasMorningSubmitted
                    ? "done"
                    : data.hasCheckedInToday
                      ? "active"
                      : "pending"
                }
                detail={
                  hasMorningSubmitted
                    ? `Submitted ${formatEatTime(data.myTodayReport?.morningSubmittedAt ?? null)}`
                    : "Set intended deliverables"
                }
              />
              <WorkflowStepPill
                stepNumber={3}
                label="Evening Wrap-Up"
                state={
                  hasEveningSubmitted
                    ? "done"
                    : hasMorningSubmitted
                      ? "active"
                      : "pending"
                }
                detail={
                  hasEveningSubmitted
                    ? `Submitted ${formatEatTime(data.myTodayReport?.eveningSubmittedAt ?? null)}`
                    : "Log completed work & blockers"
                }
              />
              <WorkflowStepPill
                stepNumber={4}
                label="Supervisor Evaluation"
                state={
                  isLocked ? "done" : hasEveningSubmitted ? "active" : "pending"
                }
                detail={
                  isLocked
                    ? "Graded & finalized"
                    : hasEveningSubmitted
                      ? "Queued for review"
                      : "Unlocks after evening report"
                }
              />
            </CardContent>
          </Card>

          {hasRestorableDraft && (
            <Alert className="border-sky-500/40 bg-sky-500/10">
              <HardDriveDownload className="text-sky-600 dark:text-sky-400" />
              <AlertTitle>Unsaved Offline Draft Found</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  We preserved your typed report text locally on this device
                  (last edited{" "}
                  {localDraft
                    ? formatEatTime(localDraft.updatedAt)
                    : "recently"}
                  ).
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleDiscardLocalDraft}
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    onClick={handleRestoreLocalDraft}
                  >
                    Restore Draft
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {outboxItems.length > 0 && (
            <Alert className="border-amber-500/45 bg-amber-500/10">
              <CloudOff className="text-amber-600 dark:text-amber-400" />
              <AlertTitle>
                Offline Outbox ({outboxItems.length} pending{" "}
                {outboxItems.length === 1 ? "submission" : "submissions"})
              </AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <p>
                    {isOnline
                      ? "Connection restored — click Sync Now if automatic retry hasn't completed yet."
                      : "Waiting for mobile data or Wi-Fi to auto-sync queued field reports."}
                  </p>
                  {outboxItems.map((item) => (
                    <p
                      key={item.id}
                      className="font-mono text-[11px] opacity-85"
                    >
                      •{" "}
                      {item.kind === "morning"
                        ? "Morning Plan"
                        : "Evening Report"}{" "}
                      queued at {formatEatTime(item.queuedAt)}
                      {item.lastError ? ` (${item.lastError})` : ""}
                    </p>
                  ))}
                </div>
                <Button
                  type="button"
                  size="xs"
                  disabled={!isOnline || isSyncingOutbox}
                  onClick={() => void syncOutboxQueue()}
                >
                  {isSyncingOutbox ? (
                    <Spinner />
                  ) : (
                    <RefreshCw className="mr-1 h-3 w-3" />
                  )}
                  <span>{isSyncingOutbox ? "Syncing..." : "Sync Now"}</span>
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Morning & Evening Color-Coded Forms */}
          <div className="grid w-full gap-6 lg:grid-cols-2">
            <Card className="overflow-hidden border-t-4 border-t-amber-500 shadow-xs">
              <CardHeader className="bg-amber-500/[0.04] pb-4">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                  <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      <Sun className="size-4" />
                    </span>
                    <span>1. Morning Activity Plan</span>
                  </span>
                  {hasMorningSubmitted ? (
                    <Badge
                      variant="outline"
                      className="gap-1 border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="size-3" />
                      <span>
                        {formatEatTime(
                          data.myTodayReport?.morningSubmittedAt ?? null
                        )}
                      </span>
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    >
                      Pending
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Log your intended tasks and primary GPS work location for{" "}
                  {data.todayEat}.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-5">
                <form onSubmit={handleMorningSubmit}>
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel htmlFor="morning-loc">
                        Auto-Attached Check-In GPS Location
                      </FieldLabel>
                      <Input
                        id="morning-loc"
                        value={
                          resolvedAutoLocation ||
                          "Pending — complete Morning Check-In first"
                        }
                        readOnly
                        disabled
                        className="bg-muted/35"
                      />
                    </Field>
                    <Field>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <FieldLabel htmlFor="morning-plan">
                          Morning Planned Activities
                        </FieldLabel>
                        {activeTasks.length > 0 && !formsDisabled && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => appendTasksToField("morning")}
                            className="gap-1 bg-background text-[11px]"
                          >
                            <ClipboardList className="size-3 text-primary" />
                            <span>
                              Import Active Tasks ({activeTasks.length})
                            </span>
                          </Button>
                        )}
                      </div>
                      {activeTasks.length > 0 && !formsDisabled && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {activeTasks.slice(0, 5).map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() =>
                                appendTasksToField("morning", t.title)
                              }
                              className={cn(
                                "inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors hover:bg-muted",
                                t.isOverdue
                                  ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                  : "border-border bg-muted/30 text-foreground"
                              )}
                            >
                              <span className="truncate">+ {t.title}</span>
                              {t.isOverdue && (
                                <span className="font-semibold uppercase">
                                  · Overdue
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      <Textarea
                        id="morning-plan"
                        value={plannedActivities}
                        onChange={(e) =>
                          updatePlannedActivities(e.target.value)
                        }
                        placeholder="List the key deliverables and site visits planned for today..."
                        rows={4}
                        disabled={formsDisabled}
                        required
                      />
                    </Field>
                    <Button type="submit" disabled={isPending || formsDisabled}>
                      {isPending ? <Spinner /> : <Send />}
                      <span>
                        {isPending
                          ? "Saving Morning Plan..."
                          : hasMorningSubmitted
                            ? "Update Morning Plan"
                            : "Submit Morning Plan"}
                      </span>
                    </Button>
                  </FieldGroup>
                </form>
              </CardContent>
            </Card>

            <Card className="overflow-hidden border-t-4 border-t-sky-500 shadow-xs">
              <CardHeader className="bg-sky-500/[0.04] pb-4">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                  <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <Moon className="size-4" />
                    </span>
                    <span>2. Evening Completion Report</span>
                  </span>
                  {hasEveningSubmitted ? (
                    <Badge
                      variant="outline"
                      className="gap-1 border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="size-3" />
                      <span>
                        {formatEatTime(
                          data.myTodayReport?.eveningSubmittedAt ?? null
                        )}
                      </span>
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                    >
                      End of Shift
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Summarize completed tasks, carry-over items, and any field
                  blockers.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-5">
                <form onSubmit={handleEveningSubmit}>
                  <FieldGroup className="gap-4">
                    <Field>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <FieldLabel htmlFor="eve-completed">
                          Evening Completed Activities
                        </FieldLabel>
                        {activeTasks.length > 0 && !formsDisabled && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => appendTasksToField("evening")}
                            className="gap-1 bg-background text-[11px]"
                          >
                            <ClipboardList className="size-3 text-primary" />
                            <span>
                              Import Active Tasks ({activeTasks.length})
                            </span>
                          </Button>
                        )}
                      </div>
                      <Textarea
                        id="eve-completed"
                        value={completedActivities}
                        onChange={(e) =>
                          updateCompletedActivities(e.target.value)
                        }
                        placeholder="Describe tasks completed today..."
                        rows={3}
                        disabled={formsDisabled}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="eve-pending">
                        Pending Activities
                      </FieldLabel>
                      <Textarea
                        id="eve-pending"
                        value={pendingActivities}
                        onChange={(e) =>
                          updatePendingActivities(e.target.value)
                        }
                        placeholder="Items carrying forward to tomorrow (or 'None')..."
                        rows={2}
                        disabled={formsDisabled}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="eve-challenges">
                        Challenges &amp; Comments (Optional)
                      </FieldLabel>
                      <Textarea
                        id="eve-challenges"
                        value={challengesAndComments}
                        onChange={(e) =>
                          updateChallengesAndComments(e.target.value)
                        }
                        placeholder="Field logistics, blockers, or support requests..."
                        rows={2}
                        disabled={formsDisabled}
                      />
                    </Field>
                    <FieldAttachmentsInput
                      urls={attachmentUrls}
                      onChange={updateAttachmentUrls}
                      maxFiles={3}
                      disabled={isPending || formsDisabled}
                      label="Field Proof Photos (Optional)"
                      hint="Attach up to 3 site, distribution, or receipt photos for your supervisor."
                      namePrefix="daily-report"
                    />
                    <Button type="submit" disabled={isPending || formsDisabled}>
                      {isPending ? <Spinner /> : <Send />}
                      <span>
                        {isPending
                          ? "Saving Evening Report..."
                          : hasEveningSubmitted
                            ? "Update Evening Report"
                            : "Submit Evening Report"}
                      </span>
                    </Button>
                  </FieldGroup>
                </form>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Color-Coded Status Summary Strip + Visual Compliance Bar */}
      <Card className="w-full shadow-xs">
        <CardHeader className="gap-2 pb-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4 text-primary" />
                <span>
                  Daily Reports Ledger ({data.reportDate}) ·{" "}
                  {totalDirectoryCount} Staff
                </span>
              </CardTitle>
              <CardDescription>
                {role === "employee"
                  ? `Your daily report breakdown and evaluation status for ${data.reportDate}.`
                  : `Click any color card below to filter submissions by state, or expand a staff card to read full details.`}
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className="w-fit border-primary/30 bg-primary/10 text-primary"
            >
              {compliancePct}% Submitted ({submittedTotalCount}/
              {data.summary.totalDirectoryCount})
            </Badge>
          </div>

          {/* Interactive Color-Coded Status Cards */}
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {kpiBuckets.map((bucket) => {
              const meta = STATUS_META[bucket.key]
              const Icon = meta.icon
              const isSelected = filterStatus === bucket.key
              const pct = Math.round((bucket.count / summaryTotal) * 100)
              return (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() => handleQuickStatusToggle(bucket.key)}
                  aria-pressed={isSelected}
                  className={cn(
                    "group flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5 text-left transition-all hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-ring",
                    isSelected && meta.cardActiveClass
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-lg",
                        meta.iconPillClass
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <span>{meta.label}</span>
                        {isSelected && (
                          <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {meta.shortHint}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={cn(
                        "text-xl font-bold tabular-nums",
                        meta.countTextClass
                      )}
                    >
                      {bucket.count}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {pct}%
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Visual Stacked Color Breakdown Bar */}
          {data.summary.totalDirectoryCount > 0 && (
            <div className="space-y-1.5 pt-1">
              <div
                className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
                aria-label="Daily submission distribution bar"
              >
                {kpiBuckets.map((bucket) => {
                  if (bucket.count <= 0) return null
                  const meta = STATUS_META[bucket.key]
                  const widthPct = (bucket.count / summaryTotal) * 100
                  return (
                    <div
                      key={bucket.key}
                      style={{ width: `${widthPct}%` }}
                      className={cn(
                        "h-full transition-all duration-300",
                        meta.barClass
                      )}
                      title={`${meta.label}: ${bucket.count}`}
                    />
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                {kpiBuckets.map((bucket) => {
                  const meta = STATUS_META[bucket.key]
                  return (
                    <span
                      key={bucket.key}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className={cn("size-2 rounded-full", meta.barClass)}
                      />
                      <span>
                        {meta.label}:{" "}
                        <strong className="text-foreground">
                          {bucket.count}
                        </strong>
                      </span>
                    </span>
                  )
                })}
              </div>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Responsive Multi-Facet Filter + Quick Date Stepping Toolbar */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
            <div className="grid gap-2.5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <InputGroup className="w-full bg-background">
                  <InputGroupAddon align="inline-start">
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput
                    placeholder="Search name, ID, title, location..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        navigateWithFilters({ q: search.trim(), page: 1 })
                      }
                    }}
                  />
                </InputGroup>
              </div>

              <div className="flex items-center gap-1.5 lg:col-span-4">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Previous day"
                  disabled={isNavPending}
                  onClick={() => handleDateStep(-1)}
                  className="shrink-0 bg-background"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Input
                  type="date"
                  aria-label="Filter report date"
                  max={data.todayEat}
                  value={filterDate}
                  onChange={(e) => {
                    const nextDate = e.target.value
                    setFilterDate(nextDate)
                    if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
                      navigateWithFilters({ date: nextDate, page: 1 })
                    }
                  }}
                  className="min-w-0 flex-1 bg-background"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Next day"
                  disabled={isNavPending || filterDate >= data.todayEat}
                  onClick={() => handleDateStep(1)}
                  className="shrink-0 bg-background"
                >
                  <ChevronRight className="size-4" />
                </Button>
                {filterDate !== data.todayEat && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isNavPending}
                    onClick={() => {
                      setFilterDate(data.todayEat)
                      navigateWithFilters({ date: data.todayEat, page: 1 })
                    }}
                    className="shrink-0"
                  >
                    Today
                  </Button>
                )}
              </div>

              <div className="lg:col-span-3">
                <Select
                  value={filterStatus}
                  onValueChange={(v) => {
                    if (!v) return
                    setFilterStatus(v)
                    navigateWithFilters({ status: v, page: 1 })
                  }}
                >
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue>
                      {filterStatus === "all"
                        ? "All Statuses"
                        : getStatusMeta(filterStatus).label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="graded">Graded</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="morning_submitted">
                      Morning Only
                    </SelectItem>
                    <SelectItem value="on_leave">Approved Leave</SelectItem>
                    <SelectItem value="missing">Missing</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>
                  Showing{" "}
                  <strong className="text-foreground">
                    {rangeStart}–{rangeEnd}
                  </strong>{" "}
                  of <strong className="text-foreground">{totalCount}</strong>{" "}
                  matching reports
                  {totalCount !== totalDirectoryCount
                    ? ` (${totalDirectoryCount} staff total)`
                    : ""}
                </span>
                {isNavPending && (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Spinner />
                    <span>Updating...</span>
                  </span>
                )}
              </div>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={isNavPending}
                  onClick={resetAllFilters}
                >
                  <RotateCcw />
                  <span>Clear Filters</span>
                </Button>
              )}
            </div>
          </div>

          {isNavPending ? (
            <DailyReportsLedgerSkeleton rows={Math.min(pageSize, 10)} />
          ) : data.entries.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileText />
                </EmptyMedia>
                <EmptyTitle>No Reports Match Filter</EmptyTitle>
                <EmptyDescription>
                  Try selecting a different date, search term, or status filter.
                </EmptyDescription>
              </EmptyHeader>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetAllFilters}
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
              {data.entries.map((entry) => {
                const statusMeta = getStatusMeta(entry.status)
                const morningTime = entry.morningSubmittedAt
                  ? formatEatTime(entry.morningSubmittedAt)
                  : null
                const eveningTime = entry.eveningSubmittedAt
                  ? formatEatTime(entry.eveningSubmittedAt)
                  : null

                return (
                  <AccordionItem
                    key={entry.employeeId}
                    value={entry.employeeId}
                    className={statusMeta.accentBorder}
                  >
                    <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                      <div className="flex min-w-0 flex-1 flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between xl:gap-4">
                        <EmployeeIdentity
                          name={entry.employeeName}
                          image={entry.employeeImage}
                          code={entry.employeeCode}
                          subtitle={entry.jobTitle}
                          href={
                            role !== "employee"
                              ? `/employees/${entry.employeeId}`
                              : undefined
                          }
                          insideButton
                          size="sm"
                          className="min-w-0 xl:max-w-xs"
                        />

                        <div className="flex flex-wrap items-center gap-1.5 xl:justify-end">
                          <Badge
                            variant="outline"
                            className={cn(
                              "gap-1 text-[11px] font-medium",
                              morningTime
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                : "text-muted-foreground opacity-70"
                            )}
                          >
                            <Sun className="size-3" />
                            <span>{morningTime ?? "No Morning"}</span>
                          </Badge>

                          <Badge
                            variant="outline"
                            className={cn(
                              "gap-1 text-[11px] font-medium",
                              eveningTime
                                ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                : "text-muted-foreground opacity-70"
                            )}
                          >
                            <Moon className="size-3" />
                            <span>{eveningTime ?? "No Evening"}</span>
                          </Badge>

                          {entry.morningWorkLocation ? (
                            <Badge
                              variant="outline"
                              className="max-w-40 truncate text-[11px] font-normal text-muted-foreground"
                            >
                              <MapPin className="size-3 shrink-0 text-primary" />
                              <span className="truncate">
                                {entry.morningWorkLocation}
                              </span>
                            </Badge>
                          ) : null}

                          <ReportStatusBadge status={entry.status} />
                          {entry.isEdited && (
                            <Badge variant="secondary">Edited</Badge>
                          )}

                          {entry.totalScore !== null ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-semibold",
                                getScoreBadgeClass(entry.totalScore)
                              )}
                            >
                              {entry.isAutoCalculated
                                ? "Provisional · "
                                : "Reviewed · "}
                              {entry.letterGrade} ({entry.totalScore}/100)
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-muted-foreground"
                            >
                              Ungraded
                            </Badge>
                          )}
                        </div>
                      </div>
                    </AccordionTrigger>

                    <AccordionContent className="pt-0 pb-4">
                      <div className="space-y-4 border-t border-border/70 px-1 pt-3.5 text-xs sm:text-sm">
                        <div className="grid gap-2.5 rounded-xl border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                              <UserCheck className="size-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Supervisor
                              </div>
                              <div className="truncate font-semibold text-foreground">
                                {entry.supervisorName}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              <MapPin className="size-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Work Location
                              </div>
                              <div className="font-semibold break-words text-foreground">
                                {entry.morningWorkLocation ?? "Not recorded"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
                              <Clock className="size-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Submitted Timeline (EAT)
                              </div>
                              <div className="font-semibold text-foreground">
                                Morning: {morningTime ?? "—"} · Evening:{" "}
                                {eveningTime ?? "—"}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-amber-800 uppercase dark:text-amber-300">
                                <Sun className="size-3.5" />
                                Morning Planned Activities
                              </span>
                              {morningTime && (
                                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                  {morningTime}
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-xs leading-relaxed whitespace-pre-wrap text-foreground sm:text-sm">
                              {entry.plannedActivities ?? "Not submitted yet."}
                            </p>
                          </div>

                          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-300">
                                <CheckCircle2 className="size-3.5" />
                                Evening Completed Activities
                              </span>
                              {eveningTime && (
                                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                  {eveningTime}
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-xs leading-relaxed whitespace-pre-wrap text-foreground sm:text-sm">
                              {entry.completedActivities ??
                                "Not submitted yet."}
                            </p>
                          </div>

                          {entry.pendingActivities ? (
                            <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.04] p-3.5">
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sky-700 uppercase dark:text-sky-300">
                                <Clock className="size-3.5" />
                                Pending Follow-Ups
                              </div>
                              <p className="mt-2 text-xs leading-relaxed whitespace-pre-wrap text-foreground sm:text-sm">
                                {entry.pendingActivities}
                              </p>
                            </div>
                          ) : null}

                          {entry.challengesAndComments ? (
                            <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.04] p-3.5">
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-rose-700 uppercase dark:text-rose-300">
                                <AlertTriangle className="size-3.5" />
                                Challenges &amp; Blockers
                              </div>
                              <p className="mt-2 text-xs leading-relaxed whitespace-pre-wrap text-foreground sm:text-sm">
                                {entry.challengesAndComments}
                              </p>
                            </div>
                          ) : null}
                        </div>

                        {entry.attachmentUrls &&
                          entry.attachmentUrls.length > 0 && (
                            <AttachmentGallery
                              urls={entry.attachmentUrls}
                              title="Field Proof Photos"
                            />
                          )}

                        {role !== "employee" && (
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/employees/${entry.employeeId}`}
                                  className="no-underline!"
                                />
                              }
                            >
                              <UserCheck />
                              <span>Full Profile</span>
                            </Button>
                            <Button
                              size="sm"
                              variant={
                                entry.totalScore !== null
                                  ? "outline"
                                  : "default"
                              }
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/grading?date=${entry.reportDate}&employee=${entry.employeeId}`}
                                  className="no-underline!"
                                />
                              }
                            >
                              <Award />
                              <span>
                                {entry.totalScore !== null
                                  ? "Inspect / Override Grade"
                                  : "Grade Deliverable"}
                              </span>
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

          {totalDirectoryCount > 0 && (
            <BackendPagination
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              isPending={isNavPending}
              buildUrl={(nextPage, nextPageSize) =>
                buildReportsUrl({ page: nextPage, pageSize: nextPageSize })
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
