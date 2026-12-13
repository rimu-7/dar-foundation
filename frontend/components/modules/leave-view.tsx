"use client"

import { BackendPagination } from "@/components/backend-pagination"
import {
  AttachmentGallery,
  FieldAttachmentsInput,
} from "@/components/field-attachments"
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
import { useServerPagination } from "@/hooks/use-server-pagination"
import { useUrlFilters } from "@/hooks/use-url-filters"
import {
  cancelLeaveRequest,
  reviewLeaveRequest,
  submitLeaveRequest,
  updateLeaveRequest,
} from "@/lib/api/leave"
import { formatEatDateTime } from "@/lib/timezone"
import type { LeavePagePayload, LeaveRequestItem } from "@/lib/types/leave"
import { cn } from "@/lib/utils"
import {
  AlertCircle,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Clock,
  Pencil,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

type LeaveTypeKey =
  "sick" | "annual" | "field_transit" | "emergency" | "excused"
type LeaveStatusKey = "pending" | "approved" | "rejected" | "cancelled"

const LEAVE_TYPE_LABELS: Record<LeaveTypeKey, string> = {
  sick: "Sick / Medical Leave",
  annual: "Annual Leave",
  field_transit: "Field Transit / Travel",
  emergency: "Family Emergency",
  excused: "Excused Absence",
}

const LEAVE_STATUS_META: Record<
  LeaveStatusKey,
  {
    label: string
    hint: string
    icon: React.ComponentType<{ className?: string }>
    badgeClass: string
    borderLeft: string
    iconPillClass: string
    countTextClass: string
    cardActiveClass: string
  }
> = {
  pending: {
    label: "Pending Approval",
    hint: "Awaiting reviewer",
    icon: Clock,
    badgeClass:
      "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300",
    borderLeft: "border-l-4 border-l-amber-500",
    iconPillClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    countTextClass: "text-amber-700 dark:text-amber-300",
    cardActiveClass:
      "border-amber-500 bg-amber-500/[0.07] ring-2 ring-amber-500/25",
  },
  approved: {
    label: "Approved",
    hint: "Exempts grade penalties",
    icon: CheckCircle2,
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    borderLeft: "border-l-4 border-l-emerald-500",
    iconPillClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    countTextClass: "text-emerald-700 dark:text-emerald-300",
    cardActiveClass:
      "border-emerald-500 bg-emerald-500/[0.07] ring-2 ring-emerald-500/25",
  },
  rejected: {
    label: "Declined",
    hint: "Not excused",
    icon: XCircle,
    badgeClass:
      "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300",
    borderLeft: "border-l-4 border-l-rose-500",
    iconPillClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    countTextClass: "text-rose-700 dark:text-rose-300",
    cardActiveClass:
      "border-rose-500 bg-rose-500/[0.07] ring-2 ring-rose-500/25",
  },
  cancelled: {
    label: "Cancelled",
    hint: "Withdrawn by staff",
    icon: RotateCcw,
    badgeClass: "border-border bg-muted/60 text-muted-foreground",
    borderLeft: "border-l-4 border-l-muted-foreground/40",
    iconPillClass: "bg-muted text-muted-foreground",
    countTextClass: "text-muted-foreground",
    cardActiveClass: "border-border bg-muted/40 ring-2 ring-ring/25",
  },
}

function getStatusMeta(status: string) {
  if (
    status === "pending" ||
    status === "approved" ||
    status === "rejected" ||
    status === "cancelled"
  ) {
    return LEAVE_STATUS_META[status]
  }
  return LEAVE_STATUS_META.pending
}

export function LeaveView({
  data,
  rowHeaders,
}: {
  data: LeavePagePayload
  rowHeaders: Record<string, React.ReactNode>
}) {
  const isAdmin = data.viewerRole === "super_admin"
  const isSupervisor = data.viewerRole === "supervisor"
  const canReview = data.canReviewTeam

  const { values: filters, setFilter } = useUrlFilters({
    tab: data.filters.tab === "mine" ? "my" : data.filters.tab,
    status: data.filters.status,
    search: data.filters.search,
  })
  const activeTab = filters.tab
  const setActiveTab = (value: string) => setFilter("tab", value)
  const statusFilter = filters.status,
    search = filters.search
  const setSearch = (value: string) => setFilter("search", value)
  const setStatusFilter = (value: React.SetStateAction<string>) =>
    setFilter("status", value)
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [reviewerNotes, setReviewerNotes] = React.useState<
    Record<string, string>
  >({})
  const [editingLeave, setEditingLeave] =
    React.useState<LeaveRequestItem | null>(null)
  const [confirmOverride, setConfirmOverride] = React.useState<{
    req: LeaveRequestItem
    decision: "approved" | "rejected"
  } | null>(null)
  const [editLeaveType, setEditLeaveType] =
    React.useState<LeaveTypeKey>("sick")
  const [editStartDate, setEditStartDate] = React.useState("")
  const [editEndDate, setEditEndDate] = React.useState("")
  const [editReason, setEditReason] = React.useState("")
  const [editAttachments, setEditAttachments] = React.useState<string[]>([])
  const [editError, setEditError] = React.useState<string | null>(null)
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)

  // Request Form State
  const [leaveType, setLeaveType] = React.useState<LeaveTypeKey>("sick")
  const [startDate, setStartDate] = React.useState(data.todayEat)
  const [endDate, setEndDate] = React.useState(data.todayEat)
  const [reason, setReason] = React.useState("")
  const [attachmentUrls, setAttachmentUrls] = React.useState<string[]>([])

  function openEditLeave(req: LeaveRequestItem) {
    setEditingLeave(req)
    setEditLeaveType(
      (req.leaveType in LEAVE_TYPE_LABELS
        ? req.leaveType
        : "excused") as LeaveTypeKey
    )
    setEditStartDate(req.startDate)
    setEditEndDate(req.endDate)
    setEditReason(req.reason)
    setEditAttachments(req.attachmentUrls ?? [])
    setEditError(null)
  }

  function handleSaveLeaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editingLeave) return
    setEditError(null)
    startTransition(async () => {
      const res = await updateLeaveRequest(editingLeave.id, {
        leaveType: editLeaveType,
        startDate: editStartDate,
        endDate: editEndDate,
        reason: editReason,
        attachmentUrls: editAttachments,
      })
      if (!res.success) {
        setEditError(res.error)
        return
      }
      setEditingLeave(null)
      setFeedback({
        type: "success",
        title: "Leave request updated",
        text: "Your pending leave request changes have been saved.",
      })
      router.refresh()
    })
  }

  function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault()
    setFeedback(null)
    startTransition(async () => {
      const res = await submitLeaveRequest({
        leaveType,
        startDate,
        endDate,
        reason,
        attachmentUrls,
      })
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Leave Request Error",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Leave Request Submitted",
        text: "Your supervisor/admin has been notified. Once approved, grading penalties are automatically exempted for those dates.",
      })
      setReason("")
      setAttachmentUrls([])
    })
  }

  function handleReview(requestId: string, decision: "approved" | "rejected") {
    setFeedback(null)
    setBusyId(requestId)
    startTransition(async () => {
      const res = await reviewLeaveRequest({
        requestId,
        decision,
        reviewerNote: reviewerNotes[requestId] ?? "",
      })
      setBusyId(null)
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Review Failed",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: `Request ${decision === "approved" ? "Approved" : "Declined"}`,
        text: "The employee has been notified and daily grade fairness rules are updated.",
      })
    })
  }

  function handleCancel(requestId: string) {
    setFeedback(null)
    setBusyId(requestId)
    startTransition(async () => {
      const res = await cancelLeaveRequest(requestId)
      setBusyId(null)
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Could Not Cancel",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Request Cancelled",
        text: "Your pending request was withdrawn.",
      })
    })
  }

  const activeSource: LeaveRequestItem[] =
    isAdmin || (activeTab === "team" && canReview)
      ? data.teamRequests
      : data.myRequests

  const reqPag = useServerPagination(activeSource, data.pagination)

  const kpis: Array<{ key: LeaveStatusKey; count: number }> = [
    {
      key: "pending",
      count: data.summary.pendingCount,
    },
    {
      key: "approved",
      count: data.summary.approvedCount,
    },
    {
      key: "rejected",
      count: data.summary.rejectedCount,
    },
    {
      key: "cancelled",
      count: data.summary.cancelledCount,
    },
  ]

  return (
    <div className="w-full space-y-6">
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

      {/* Header + Workspace Navigation Bar + Colorful KPIs */}
      <Card className="w-full shadow-xs">
        <CardHeader className="gap-4 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarOff className="size-4 text-primary" />
                  <span>Leave, Sick Day &amp; Excuse Management</span>
                </CardTitle>
                <Badge variant="outline" className="gap-1">
                  <ShieldCheck className="size-3 text-primary" />
                  <span>Approved Days Protect Rankings</span>
                </Badge>
              </div>
              <CardDescription>
                {isAdmin
                  ? "Review employee leave and excuse requests, inspect supporting documents, and approve or decline requests."
                  : "Submit medical, travel, annual leave, or excused absence notices. Approved leave dates are shielded from missing-day penalties."}
              </CardDescription>
            </div>

            <nav
              aria-label="Leave workspace tabs"
              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/35 p-1"
            >
              {!isAdmin && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTab === "my" ? "default" : "ghost"}
                    onClick={() => setActiveTab("my")}
                    className="gap-1.5"
                  >
                    <Send className="size-3.5" />
                    <span>My Leave Requests</span>
                    <Badge
                      variant={activeTab === "my" ? "secondary" : "outline"}
                      className="px-1.5 py-0 text-[10px]"
                    >
                      {data.summary.mineTotalCount}
                    </Badge>
                  </Button>
                </>
              )}
              {canReview && (
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === "team" ? "default" : "ghost"}
                  onClick={() => setActiveTab("team")}
                  className="gap-1.5"
                >
                  <ShieldCheck className="size-3.5" />
                  <span>
                    {isAdmin ? "Organization Approvals" : "Team Approvals"}
                  </span>
                  <Badge
                    variant={
                      data.summary.pendingReviewCount > 0
                        ? "destructive"
                        : activeTab === "team"
                          ? "secondary"
                          : "outline"
                    }
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {data.summary.pendingReviewCount > 0
                      ? `${data.summary.pendingReviewCount} pending`
                      : data.summary.teamTotalCount}
                  </Badge>
                </Button>
              )}
            </nav>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((kpi) => {
              const meta = LEAVE_STATUS_META[kpi.key]
              const Icon = meta.icon
              const isSelected = statusFilter === kpi.key
              return (
                <button
                  key={kpi.key}
                  type="button"
                  onClick={() =>
                    setStatusFilter((prev) =>
                      prev === kpi.key ? "all" : kpi.key
                    )
                  }
                  aria-pressed={isSelected}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5 text-left transition-all hover:bg-muted/35",
                    isSelected && meta.cardActiveClass
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg",
                        meta.iconPillClass
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground">
                        {meta.label}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {meta.hint}
                      </div>
                    </div>
                  </div>
                  <div
                    className={cn(
                      "text-xl font-bold tabular-nums",
                      meta.countTextClass
                    )}
                  >
                    {kpi.count}
                  </div>
                </button>
              )
            })}
          </div>
        </CardHeader>
      </Card>

      {/* Submit Leave Form (shown on "My Leave Requests" when user has an employee profile) */}
      {!isAdmin && activeTab === "my" && data.viewerProfileId && (
        <Card className="w-full overflow-hidden border-t-4 border-t-amber-500 shadow-xs">
          <CardHeader className="bg-amber-500/[0.04] pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-4 text-amber-600 dark:text-amber-400" />
              <span>Request Leave or Excused Absence</span>
            </CardTitle>
            <CardDescription>
              Pick dates, select category, and attach a clinic slip or travel
              note if available.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleSubmitRequest} className="space-y-4">
              <FieldGroup className="grid gap-4 md:grid-cols-3">
                <Field>
                  <FieldLabel>Leave / Excuse Category</FieldLabel>
                  <Select
                    value={leaveType}
                    onValueChange={(v) => {
                      if (
                        v === "sick" ||
                        v === "annual" ||
                        v === "field_transit" ||
                        v === "emergency" ||
                        v === "excused"
                      ) {
                        setLeaveType(v)
                      }
                    }}
                  >
                    <SelectTrigger className="w-full bg-background">
                      <SelectValue>{LEAVE_TYPE_LABELS[leaveType]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sick">Sick / Medical Leave</SelectItem>
                      <SelectItem value="annual">Annual Leave</SelectItem>
                      <SelectItem value="field_transit">
                        Field Transit / Travel
                      </SelectItem>
                      <SelectItem value="emergency">
                        Family Emergency
                      </SelectItem>
                      <SelectItem value="excused">Excused Absence</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="lv-start">Start Date (EAT)</FieldLabel>
                  <Input
                    id="lv-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value)
                      if (endDate < e.target.value) setEndDate(e.target.value)
                    }}
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="lv-end">End Date (EAT)</FieldLabel>
                  <Input
                    id="lv-end"
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </Field>
              </FieldGroup>

              <Field>
                <FieldLabel htmlFor="lv-reason">
                  Reason &amp; Handover Notes
                </FieldLabel>
                <Textarea
                  id="lv-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe why you will be unavailable and who is covering urgent field work..."
                  disabled={isPending}
                  required
                />
              </Field>

              <FieldAttachmentsInput
                urls={attachmentUrls}
                onChange={setAttachmentUrls}
                maxFiles={3}
                disabled={isPending}
                label="Supporting Document / Clinic Slip (Optional)"
                hint="Upload medical certificate or travel authorization image if applicable."
                namePrefix="leave"
              />

              <div className="flex justify-end">
                <Button type="submit" disabled={isPending}>
                  {isPending ? <Spinner /> : <Send />}
                  <span>
                    {isPending ? "Submitting Request..." : "Submit Request"}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Requests Ledger */}
      <Card className="w-full shadow-xs">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                {activeTab === "team" && canReview
                  ? isAdmin
                    ? "All Staff Leave Requests"
                    : "Direct Reports Leave Approval Queue"
                  : "Your Submitted Leave History"}
              </CardTitle>
              <CardDescription>
                Ordered newest first. Expand any request to inspect attachments
                and reviewer notes.
              </CardDescription>
            </div>
          </div>

          <div className="grid gap-2.5 rounded-xl border border-border bg-muted/25 p-3 sm:grid-cols-2">
            <InputGroup className="w-full bg-background">
              <InputGroupAddon align="inline-start">
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee name, ID, category, or reason..."
              />
            </InputGroup>

            <Select
              value={statusFilter}
              onValueChange={(v) => v && setStatusFilter(v)}
            >
              <SelectTrigger className="w-full bg-background">
                <SelectValue>
                  {statusFilter === "all"
                    ? "All Statuses"
                    : getStatusMeta(statusFilter).label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="pending">Pending Approval</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Declined</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {reqPag.pagedItems.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CalendarOff />
                </EmptyMedia>
                <EmptyTitle>No Leave Requests</EmptyTitle>
                <EmptyDescription>
                  No leave or excuse requests match your current filter.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <Accordion
                multiple
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                {reqPag.pagedItems.map((req) => {
                  const stMeta = getStatusMeta(req.status)
                  const isOwn = req.employeeId === data.viewerProfileId
                  const canApproveThis =
                    canReview &&
                    !isOwn &&
                    req.status !== "cancelled" &&
                    (req.status === "pending" || isAdmin)
                  const isOverrideAction = req.status !== "pending"
                  const isRowBusy = busyId === req.id

                  return (
                    <AccordionItem
                      key={req.id}
                      value={req.id}
                      className={stMeta.borderLeft}
                    >
                      <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                        {rowHeaders[req.id]}
                      </AccordionTrigger>

                      <AccordionContent className="space-y-4 border-t border-border/70 pt-3.5 pb-4 text-xs sm:text-sm">
                        <div className="rounded-xl border border-border bg-background p-3.5">
                          <div className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Reason &amp; Handover Details
                          </div>
                          <p className="mt-1.5 leading-relaxed whitespace-pre-wrap text-foreground">
                            {req.reason}
                          </p>
                          <div className="mt-2 text-[11px] text-muted-foreground">
                            Requested {formatEatDateTime(req.createdAt)}
                            {req.supervisorName
                              ? ` · Supervisor: ${req.supervisorName}`
                              : ""}
                          </div>
                        </div>

                        {req.attachmentUrls.length > 0 && (
                          <AttachmentGallery
                            urls={req.attachmentUrls}
                            title="Supporting Clinic / Travel Attachment"
                          />
                        )}

                        {req.reviewerNote && (
                          <div className="rounded-xl border border-border bg-muted/25 p-3 text-xs">
                            <div className="font-semibold text-foreground">
                              Reviewer Decision Note (
                              {req.reviewerName ?? "Reviewer"})
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                              {req.reviewerNote}
                            </p>
                          </div>
                        )}

                        {(canApproveThis ||
                          (isOwn && req.status === "pending")) && (
                          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:flex-row sm:items-end sm:justify-between">
                            {canApproveThis ? (
                              <div className="flex-1 space-y-1.5">
                                <FieldLabel className="text-xs">
                                  Reviewer Note (Optional)
                                </FieldLabel>
                                <Input
                                  value={
                                    reviewerNotes[req.id] ??
                                    req.reviewerNote ??
                                    ""
                                  }
                                  onChange={(e) =>
                                    setReviewerNotes((prev) => ({
                                      ...prev,
                                      [req.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional approval note or conditions..."
                                  className="bg-background text-xs"
                                />
                              </div>
                            ) : (
                              <div className="text-xs text-muted-foreground">
                                Pending supervisor/admin decision.
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              {canApproveThis && req.status !== "approved" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isPending && isRowBusy}
                                  onClick={() =>
                                    isOverrideAction
                                      ? setConfirmOverride({
                                          req,
                                          decision: "approved",
                                        })
                                      : handleReview(req.id, "approved")
                                  }
                                >
                                  {isRowBusy && <Spinner />}
                                  <ThumbsUp />
                                  <span>
                                    {isOverrideAction
                                      ? "Change to Approved"
                                      : "Approve Leave"}
                                  </span>
                                </Button>
                              )}
                              {canApproveThis && req.status !== "rejected" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={isPending && isRowBusy}
                                  onClick={() =>
                                    isOverrideAction
                                      ? setConfirmOverride({
                                          req,
                                          decision: "rejected",
                                        })
                                      : handleReview(req.id, "rejected")
                                  }
                                >
                                  {isRowBusy && <Spinner />}
                                  <ThumbsDown />
                                  <span>
                                    {isOverrideAction
                                      ? "Change to Declined"
                                      : "Decline"}
                                  </span>
                                </Button>
                              )}
                              {isOwn && req.status === "pending" && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isPending && isRowBusy}
                                    onClick={() => openEditLeave(req)}
                                  >
                                    <Pencil />
                                    <span>Edit Request</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isPending && isRowBusy}
                                    onClick={() => handleCancel(req.id)}
                                  >
                                    {isRowBusy && <Spinner />}
                                    <span>Withdraw</span>
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
              </Accordion>

              <BackendPagination
                page={reqPag.page}
                pageSize={reqPag.pageSize}
                totalPages={reqPag.totalPages}
                isPending={isPending}
                onPageChange={reqPag.setPage}
                onPageSizeChange={reqPag.setPageSize}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Admin Leave Decision Override Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(confirmOverride)}
        onOpenChange={(open) => {
          if (!open && !isPending) setConfirmOverride(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmOverride?.decision === "approved"
                ? "Change Leave Decision to Approved?"
                : "Change Leave Decision to Declined?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmOverride
                ? `This leave request for ${confirmOverride.req.employeeName} (${confirmOverride.req.startDate} → ${confirmOverride.req.endDate}) is currently ${confirmOverride.req.status}. Are you sure you want to override it to ${confirmOverride.decision === "approved" ? "Approved" : "Declined"}? This change will notify the employee and be recorded in the Audit Log.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>
              No, Keep Current
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              variant={
                confirmOverride?.decision === "rejected"
                  ? "destructive"
                  : "default"
              }
              onClick={() => {
                if (!confirmOverride) return
                const target = confirmOverride
                setConfirmOverride(null)
                handleReview(target.req.id, target.decision)
              }}
            >
              {confirmOverride?.decision === "approved"
                ? "Yes, Approve Leave"
                : "Yes, Decline Leave"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={Boolean(editingLeave)}
        onOpenChange={(open) => {
          if (!open && !isPending) setEditingLeave(null)
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-primary" />
              <span>Edit Pending Leave Request</span>
            </DialogTitle>
            <DialogDescription>
              Update the leave type, dates, reason, or proof photos before your
              supervisor or admin reviews it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveLeaveEdit}>
            <FieldGroup className="gap-3.5">
              {editError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{editError}</AlertDescription>
                </Alert>
              )}
              <Field>
                <FieldLabel>Leave Type</FieldLabel>
                <Select
                  value={editLeaveType}
                  onValueChange={(v) => {
                    if (v && v in LEAVE_TYPE_LABELS) {
                      setEditLeaveType(v as LeaveTypeKey)
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{LEAVE_TYPE_LABELS[editLeaveType]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(LEAVE_TYPE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="edit-leave-start">Start Date</FieldLabel>
                  <Input
                    id="edit-leave-start"
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-leave-end">End Date</FieldLabel>
                  <Input
                    id="edit-leave-end"
                    type="date"
                    value={editEndDate}
                    min={editStartDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="edit-leave-reason">Reason</FieldLabel>
                <Textarea
                  id="edit-leave-reason"
                  rows={4}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  required
                />
              </Field>
              <FieldAttachmentsInput
                urls={editAttachments}
                onChange={setEditAttachments}
                maxFiles={3}
                disabled={isPending}
                label="Supporting Photos (Optional)"
                hint="Attach up to 3 photos."
                namePrefix="leave-edit-proof"
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setEditingLeave(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isPending || editReason.trim().length < 5}
                >
                  {isPending ? <Spinner /> : <Pencil />}
                  <span>{isPending ? "Saving..." : "Save Changes"}</span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
