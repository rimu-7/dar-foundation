"use client"

import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeIdentity } from "@/components/employee-identity"
import {
  AttachmentGallery,
  FieldAttachmentsInput,
} from "@/components/field-attachments"
import {
  getTaskStageMeta,
  TaskReviewTree,
} from "@/components/modules/task-review-tree"
import { OfficialTaskEditor } from "@/components/official-task-editor"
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
import { useTaskRecipients } from "@/hooks/use-task-recipients"
import {
  deleteTask,
  dispatchTask,
  reviewTask,
  sendTaskReminder,
  updateTask,
  updateTaskStatus,
} from "@/lib/api/tasks"
import type { TaskEntryItem, TasksPagePayload } from "@/lib/types/tasks"
import {
  AlertCircle,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  GitBranch,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

function priorityDotClass(priority: string): string {
  switch (priority) {
    case "urgent":
      return "bg-rose-500"
    case "high":
      return "bg-amber-500"
    case "normal":
      return "bg-emerald-500"
    default:
      return "bg-muted-foreground/50"
  }
}

export function TasksView({
  data,
  briefs,
}: {
  data: TasksPagePayload
  rowHeaders?: Record<string, React.ReactNode>
  briefs: Record<string, React.ReactNode>
}) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    text: string
  } | null>(null)

  const viewerIsAdmin = Boolean(
    data.viewerIsAdmin || data.viewerRole === "super_admin"
  )
  const isSupervisor = data.viewerRole === "supervisor"
  const isEmployee = data.viewerRole === "employee"

  // URL Filters & Pagination
  const [isFiltering, startFilterTransition] = React.useTransition()
  const [searchInput, setSearchInput] = React.useState(data.filters.search)
  React.useEffect(() => {
    setSearchInput(data.filters.search)
  }, [data.filters.search])

  function updateParams(patch: Record<string, string>) {
    const next = new URLSearchParams({
      section: data.filters.section,
      search: data.filters.search,
      status: data.filters.status,
      priority: data.filters.priority,
      page: String(data.pagination.page),
      pageSize: String(data.pagination.pageSize),
    })
    for (const [key, val] of Object.entries(patch)) {
      if (!val || (key !== "section" && val === "all")) next.delete(key)
      else next.set(key, val)
    }
    startFilterTransition(() => {
      router.push(`/tasks?${next.toString()}`)
    })
  }

  function applyStatusFilter(nextStatus: string) {
    // For Admin/Supervisor, switching to a specific status should view across all scoped tasks
    // so it never conflicts with section="review" or section="inbox".
    const nextSection =
      (viewerIsAdmin || isSupervisor) && nextStatus !== "all"
        ? "all"
        : data.filters.section
    updateParams({ section: nextSection, status: nextStatus, page: "1" })
  }

  // Compose / Delegate Dialog state
  const [composeOpen, setComposeOpen] = React.useState(false)
  const [title, setTitle] = React.useState("")
  const [contentMarkdown, setContentMarkdown] = React.useState("")
  const [priority, setPriority] = React.useState<
    "low" | "normal" | "high" | "urgent"
  >("normal")
  const [dueDate, setDueDate] = React.useState("")
  const [selectedRecipients, setSelectedRecipients] = React.useState<string[]>(
    []
  )
  const [delegatingParent, setDelegatingParent] =
    React.useState<TaskEntryItem | null>(null)
  const [editorSyncKey, setEditorSyncKey] = React.useState(0)
  const [editorSeedMarkdown, setEditorSeedMarkdown] = React.useState("")
  const [composeError, setComposeError] = React.useState<string | null>(null)

  const [recipientSearch, setRecipientSearch] = React.useState("")
  const [recipientPage, setRecipientPage] = React.useState(1)
  const recipientQuery = useTaskRecipients(
    data.viewerProfileId,
    recipientSearch,
    recipientPage,
    composeOpen && data.canSendTasks,
    {
      items: data.recipients,
      pagination: data.recipientPagination,
    }
  )
  const recipients = recipientQuery.data?.items ?? data.recipients
  const hasMoreRecipients = Boolean(recipientQuery.data?.pagination.hasMore)
  const loadingRecipients = recipientQuery.isFetching

  // Employee submission note & attachment drafts per task
  const [noteDrafts, setNoteDrafts] = React.useState<Record<string, string>>({})
  const [attachmentDrafts, setAttachmentDrafts] = React.useState<
    Record<string, string[]>
  >({})

  // Return-for-revision modal state
  const [returnTarget, setReturnTarget] = React.useState<TaskEntryItem | null>(
    null
  )
  const [returnNote, setReturnNote] = React.useState("")
  const [returnError, setReturnError] = React.useState<string | null>(null)

  // Edit task modal state
  const [editingTask, setEditingTask] = React.useState<TaskEntryItem | null>(
    null
  )
  const [editTitle, setEditTitle] = React.useState("")
  const [editContent, setEditContent] = React.useState("")
  const [editPriority, setEditPriority] = React.useState<
    "low" | "normal" | "high" | "urgent"
  >("normal")
  const [editDueDate, setEditDueDate] = React.useState("")
  const [editError, setEditError] = React.useState<string | null>(null)

  function openNewTask(parent?: TaskEntryItem) {
    setComposeError(null)
    if (parent) {
      setDelegatingParent(parent)
      setTitle(parent.title)
      setContentMarkdown(parent.contentMarkdown)
      setEditorSeedMarkdown(parent.contentMarkdown)
      setPriority(
        (parent.priority as "low" | "normal" | "high" | "urgent") || "normal"
      )
      setDueDate(parent.dueDate ?? "")
      setSelectedRecipients([])
    } else {
      setDelegatingParent(null)
      setTitle("")
      setContentMarkdown("")
      setEditorSeedMarkdown("")
      setPriority("normal")
      setDueDate("")
      setSelectedRecipients([])
    }
    setEditorSyncKey((k) => k + 1)
    setComposeOpen(true)
  }

  function handleDispatch(e: React.FormEvent) {
    e.preventDefault()
    setComposeError(null)
    startTransition(async () => {
      const res = await dispatchTask({
        title,
        contentMarkdown,
        priority,
        dueDate,
        recipientProfileIds: selectedRecipients,
        parentTaskId: delegatingParent?.id,
      })
      if (!res.success) {
        setComposeError(res.error)
        return
      }
      setComposeOpen(false)
      setFeedback({
        type: "success",
        text: `Dispatched task to ${res.data.createdCount} staff member${res.data.createdCount === 1 ? "" : "s"}.`,
      })
      router.refresh()
    })
  }

  function handleStatusChange(
    task: TaskEntryItem,
    nextStatus: "pending" | "in_progress" | "completed"
  ) {
    setFeedback(null)
    startTransition(async () => {
      const res = await updateTaskStatus({
        taskId: task.id,
        status: nextStatus,
        completionNote: noteDrafts[task.id] ?? task.completionNote ?? "",
        completionAttachments:
          attachmentDrafts[task.id] ?? task.completionAttachments ?? [],
      })
      if (!res.success) {
        setFeedback({ type: "error", text: res.error })
        return
      }
      const resulting = res.data?.status ?? nextStatus
      setFeedback({
        type: "success",
        text:
          resulting === "under_supervisor_review"
            ? "Submitted! Your task is now under Supervisor review."
            : resulting === "under_admin_review"
              ? "Submitted! Your task is now awaiting Super Admin final approval."
              : resulting === "in_progress"
                ? "Task marked as In Progress."
                : "Task updated.",
      })
      router.refresh()
    })
  }

  function handleApproveReview(task: TaskEntryItem) {
    setFeedback(null)
    startTransition(async () => {
      const res = await reviewTask(task.id, { decision: "approve", note: "" })
      if (!res.success) {
        setFeedback({ type: "error", text: res.error })
        return
      }
      const resulting = res.data?.status
      setFeedback({
        type: "success",
        text:
          resulting === "completed"
            ? `"${task.title}" final approved and marked complete.`
            : `"${task.title}" passed supervisor review and escalated to Super Admin.`,
      })
      router.refresh()
    })
  }

  function handleReturnSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!returnTarget) return
    setReturnError(null)
    if (returnNote.trim().length < 5) {
      setReturnError("Please enter a revision note (at least 5 characters).")
      return
    }
    startTransition(async () => {
      const res = await reviewTask(returnTarget.id, {
        decision: "return",
        note: returnNote.trim(),
      })
      if (!res.success) {
        setReturnError(res.error)
        return
      }
      setReturnTarget(null)
      setReturnNote("")
      setFeedback({
        type: "success",
        text: `Returned "${returnTarget.title}" to ${returnTarget.recipientName} with your revision note.`,
      })
      router.refresh()
    })
  }

  function openEditTask(task: TaskEntryItem) {
    setEditingTask(task)
    setEditTitle(task.title)
    setEditContent(task.contentMarkdown)
    setEditPriority(
      (task.priority as "low" | "normal" | "high" | "urgent") || "normal"
    )
    setEditDueDate(task.dueDate ?? "")
    setEditError(null)
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editingTask) return
    setEditError(null)
    startTransition(async () => {
      const res = await updateTask(editingTask.id, {
        title: editTitle,
        contentMarkdown: editContent,
        priority: editPriority,
        dueDate: editDueDate,
      })
      if (!res.success) {
        setEditError(res.error)
        return
      }
      setEditingTask(null)
      setFeedback({ type: "success", text: "Task updated." })
      router.refresh()
    })
  }

  function handleRemind(task: TaskEntryItem) {
    startTransition(async () => {
      const res = await sendTaskReminder(task.id)
      setFeedback(
        res.success
          ? { type: "success", text: `Reminder sent to ${task.recipientName}.` }
          : { type: "error", text: res.error }
      )
    })
  }

  function handleDelete(task: TaskEntryItem) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return
    startTransition(async () => {
      const res = await deleteTask(task.id)
      if (!res.success) {
        setFeedback({ type: "error", text: res.error })
        return
      }
      setFeedback({ type: "success", text: "Task deleted." })
      router.refresh()
    })
  }

  // Visible list for the active section
  const activeSection = data.filters.section
  const displayedTasks: TaskEntryItem[] =
    activeSection === "review"
      ? (data.reviewTasks ?? [])
      : activeSection === "inbox"
        ? data.inboxTasks
        : activeSection === "sent"
          ? data.sentTasks
          : data.allOrgTasks

  const activeCount =
    (data.summary.pendingCount ?? 0) + (data.summary.inProgressCount ?? 0)
  const supReviewCount = data.summary.supervisorReviewCount ?? 0
  const adminReviewCount = data.summary.adminReviewCount ?? 0
  const revisionCount = data.summary.revisionRequestedCount ?? 0
  const reviewQueueBadge = viewerIsAdmin
    ? adminReviewCount
    : isSupervisor
      ? supReviewCount
      : revisionCount

  const hasFilters =
    Boolean(data.filters.search) ||
    data.filters.status !== "all" ||
    data.filters.priority !== "all"

  const tabs: Array<{ key: string; label: string; count?: number }> = [
    ...(viewerIsAdmin || isSupervisor
      ? [
          {
            key: "all",
            label: viewerIsAdmin ? "All Tasks" : "All Team",
            count: data.summary.totalCount,
          },
        ]
      : []),
    {
      key: "review",
      label: viewerIsAdmin
        ? "Admin Approval"
        : isSupervisor
          ? "Supervisor Review"
          : "Needs Revision",
      count: reviewQueueBadge,
    },
    ...(!viewerIsAdmin || isSupervisor
      ? [{ key: "inbox", label: "My Inbox", count: data.summary.inboxTotal }]
      : []),
    ...(data.canSendTasks
      ? [{ key: "sent", label: "Sent", count: data.summary.sentTotal }]
      : []),
  ]

  const STATUS_LABELS: Record<string, string> = {
    all: "All Statuses",
    active: "Active (Pending + In Progress)",
    pending: "Pending",
    in_progress: "In Progress",
    under_supervisor_review: "Supervisor Review",
    under_admin_review: "Admin Approval",
    revision_requested: "Revision Needed",
    completed: "Approved & Done",
    overdue: "Overdue",
    due_today: "Due Today",
  }

  const PRIORITY_LABELS: Record<string, string> = {
    all: "All Priorities",
    urgent: "Urgent",
    high: "High",
    normal: "Normal",
    low: "Low",
  }

  return (
    <div className="space-y-5">
      {/* Minimal Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Official Tasks
          </h1>
          <p className="text-xs text-muted-foreground">
            Employee execution → Supervisor review → Super Admin final approval
          </p>
        </div>
        {data.canSendTasks && (
          <Button size="sm" onClick={() => openNewTask()}>
            <Plus className="size-4" />
            <span>New Task</span>
          </Button>
        )}
      </div>

      {feedback && (
        <Alert variant={feedback.type === "error" ? "destructive" : "default"}>
          {feedback.type === "error" ? (
            <AlertCircle className="size-4" />
          ) : (
            <CheckCircle2 className="size-4 text-primary" />
          )}
          <AlertTitle>
            {feedback.type === "error" ? "Action failed" : "Updated"}
          </AlertTitle>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      {/* Minimal 4-Card Pipeline Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Active / Open",
            value: activeCount,
            status: "active",
            icon: Clock,
            accent: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
          },
          {
            label: "Supervisor Review",
            value: supReviewCount,
            status: "under_supervisor_review",
            icon: UserCheck,
            accent: "text-blue-600 dark:text-blue-400 bg-blue-500/10",
          },
          {
            label: "Admin Approval",
            value: adminReviewCount,
            status: "under_admin_review",
            icon: ShieldCheck,
            accent: "text-violet-600 dark:text-violet-400 bg-violet-500/10",
          },
          {
            label: "Approved & Done",
            value: data.summary.completedCount ?? 0,
            status: "completed",
            icon: CheckCircle2,
            accent: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
          },
        ].map((card) => {
          const Icon = card.icon
          const selected = data.filters.status === card.status
          return (
            <button
              key={card.label}
              type="button"
              disabled={isFiltering}
              onClick={() =>
                applyStatusFilter(selected ? "all" : card.status)
              }
              className={`flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xs ${
                selected
                  ? "border-primary ring-2 ring-primary/20"
                  : "border-border/80"
              }`}
            >
              <div>
                <div className="text-[11px] font-medium text-muted-foreground">
                  {card.label}
                </div>
                <div className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">
                  {card.value}
                </div>
              </div>
              <div
                className={`flex size-9 items-center justify-center rounded-lg ${card.accent}`}
              >
                <Icon className="size-4" />
              </div>
            </button>
          )
        })}
      </div>

      {/* Unified Minimal Tabs + Filter Bar */}
      <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Section Tabs */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/50 p-1">
            {tabs.map((tab) => {
              const active = activeSection === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  disabled={isFiltering}
                  onClick={() =>
                    updateParams({ section: tab.key, status: "all", page: "1" })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && tab.count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        tab.key === "review"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {revisionCount > 0 && (
            <button
              type="button"
              onClick={() => applyStatusFilter("revision_requested")}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/15 dark:text-rose-300"
            >
              <RotateCcw className="size-3" />
              <span>{revisionCount} Revision Requested</span>
            </button>
          )}
        </div>

        {/* 1-Click Quick Status Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["under_supervisor_review", "Supervisor Review"],
              ["under_admin_review", "Admin Approval"],
              ["revision_requested", "Revision Needed"],
              ["completed", "Approved & Done"],
              ["overdue", "Overdue"],
            ] as const
          ).map(([key, label]) => {
            const isSelected = data.filters.status === key
            return (
              <button
                key={key}
                type="button"
                disabled={isFiltering}
                onClick={() => applyStatusFilter(key)}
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

        {/* Clean 1-row Search + Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            updateParams({ search: searchInput.trim(), page: "1" })
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="min-w-[200px] flex-1">
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <Search className="size-3.5" />
              </InputGroupAddon>
              <InputGroupInput
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, instructions, or staff name..."
              />
            </InputGroup>
          </div>

          <Select
            value={data.filters.status}
            onValueChange={(v) => {
              if (v) applyStatusFilter(v)
            }}
          >
            <SelectTrigger className="w-[185px]">
              <SelectValue>
                {STATUS_LABELS[data.filters.status] ?? "All Statuses"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active (Pending + In Progress)</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="under_supervisor_review">
                Supervisor Review
              </SelectItem>
              <SelectItem value="under_admin_review">Admin Approval</SelectItem>
              <SelectItem value="revision_requested">
                Revision Needed
              </SelectItem>
              <SelectItem value="completed">Approved &amp; Done</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
              <SelectItem value="due_today">Due Today</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={data.filters.priority}
            onValueChange={(v) => {
              if (v) updateParams({ priority: v, page: "1" })
            }}
          >
            <SelectTrigger className="w-[145px]">
              <SelectValue>
                {PRIORITY_LABELS[data.filters.priority] ?? "All Priorities"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>

          <Button type="submit" size="sm" variant="secondary" disabled={isFiltering}>
            {isFiltering ? <Spinner /> : "Search"}
          </Button>

          {hasFilters && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearchInput("")
                updateParams({
                  search: "",
                  status: "all",
                  priority: "all",
                  page: "1",
                })
              }}
            >
              <X className="size-3.5" />
              <span>Reset</span>
            </Button>
          )}
        </form>

        {/* Active Filter Chips */}
        {hasFilters && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
            <span className="text-[11px] font-medium text-muted-foreground">
              Active filters:
            </span>
            {data.filters.status !== "all" && (
              <button
                type="button"
                onClick={() => updateParams({ status: "all", page: "1" })}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
              >
                <span>
                  Status: {STATUS_LABELS[data.filters.status] ?? data.filters.status}
                </span>
                <X className="size-3" />
              </button>
            )}
            {data.filters.priority !== "all" && (
              <button
                type="button"
                onClick={() => updateParams({ priority: "all", page: "1" })}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
              >
                <span>
                  Priority:{" "}
                  {PRIORITY_LABELS[data.filters.priority] ?? data.filters.priority}
                </span>
                <X className="size-3" />
              </button>
            )}
            {data.filters.search && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("")
                  updateParams({ search: "", page: "1" })
                }}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
              >
                <span>Search: &ldquo;{data.filters.search}&rdquo;</span>
                <X className="size-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Minimal Scannable Task List */}
      {displayedTasks.length === 0 ? (
        <Empty className="rounded-xl border border-border/80 bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardList />
            </EmptyMedia>
            <EmptyTitle>No tasks in this view</EmptyTitle>
            <EmptyDescription>
              {activeSection === "review"
                ? "You are all caught up — no tasks are waiting for your review right now."
                : "Adjust your filters or create a new task to get started."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Accordion
          multiple
          className="overflow-hidden rounded-xl border border-border/80 bg-card"
        >
          {displayedTasks.map((task) => {
            const stage = getTaskStageMeta(task.status)
            const isRecipient = task.recipientProfileId === data.viewerProfileId
            const isSender = task.senderProfileId === data.viewerProfileId

            const canEmployeeAct =
              isRecipient &&
              (task.status === "pending" ||
                task.status === "in_progress" ||
                task.status === "revision_requested")

            const canSupervisorReview =
              task.status === "under_supervisor_review" &&
              (isSupervisor || viewerIsAdmin) &&
              (task.recipientSupervisorId === data.viewerProfileId ||
                isSender ||
                viewerIsAdmin)

            const canAdminReview =
              task.status === "under_admin_review" && viewerIsAdmin

            const canManage = isSender || viewerIsAdmin

            return (
              <AccordionItem key={task.id} value={task.id}>
                <AccordionTrigger className="px-4 py-3.5 hover:bg-muted/25 hover:no-underline">
                  <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        title={`Priority: ${task.priority}`}
                        className={`size-2 shrink-0 rounded-full ${priorityDotClass(task.priority)}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {task.title}
                          </span>
                          {task.parentTaskId && (
                            <Badge
                              variant="outline"
                              className="h-5 gap-1 px-1.5 text-[10px] text-muted-foreground"
                            >
                              <GitBranch className="size-2.5" />
                              Sub-task
                            </Badge>
                          )}
                          {task.isEdited && (
                            <Badge
                              variant="secondary"
                              className="h-5 px-1.5 text-[10px]"
                            >
                              Edited
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <EmployeeIdentity
                            name={task.recipientName}
                            image={task.recipientImage}
                            code={task.recipientCode}
                            size="xs"
                            insideButton
                          />
                          <span className="opacity-50">·</span>
                          <span>by {task.senderName}</span>
                          {task.delegatedChildCount > 0 && (
                            <>
                              <span className="opacity-50">·</span>
                              <span className="inline-flex items-center gap-1 text-primary">
                                <GitBranch className="size-3" />
                                {task.delegatedChildCount} sub-task
                                {task.delegatedChildCount === 1 ? "" : "s"}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                      {task.isOverdue && (
                        <Badge variant="destructive" className="text-[10px]">
                          Overdue {task.daysOverdue}d
                        </Badge>
                      )}
                      {task.dueDate && !task.isOverdue && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
                          <Calendar className="size-3" />
                          {task.dueDate}
                        </span>
                      )}
                      <Badge
                        variant="outline"
                        className={`text-[11px] font-medium ${stage.tone}`}
                      >
                        <span
                          className={`mr-1.5 inline-block size-1.5 rounded-full ${stage.dot}`}
                        />
                        {stage.label}
                      </Badge>
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="border-t border-border/60 bg-muted/10 px-4 pt-4 pb-5">
                  <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
                    {/* Left: Brief + Revision Alert + Employee Submission */}
                    <div className="space-y-4">
                      {task.status === "revision_requested" &&
                        task.lastReturnNote && (
                          <div className="rounded-xl border border-rose-500/40 bg-rose-500/[0.07] p-3.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                              <RotateCcw className="size-3.5" />
                              <span>
                                Returned for Revision (
                                {task.lastReturnedByRole === "super_admin"
                                  ? "Super Admin"
                                  : "Supervisor"}
                                )
                              </span>
                            </div>
                            <p className="mt-1 text-xs whitespace-pre-wrap text-foreground">
                              {task.lastReturnNote}
                            </p>
                          </div>
                        )}

                      <div className="rounded-xl border border-border/70 bg-background p-4">
                        <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                          Task Brief
                        </div>
                        <div className="prose prose-sm max-w-none dark:prose-invert">
                          {briefs[task.id] ?? (
                            <p className="text-xs whitespace-pre-wrap text-foreground">
                              {task.contentMarkdown}
                            </p>
                          )}
                        </div>
                      </div>

                      {(task.completionNote ||
                        task.completionAttachments.length > 0) && (
                        <div className="space-y-3 rounded-xl border border-border/70 bg-background p-4">
                          <div className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Employee Submission
                          </div>
                          {task.completionNote && (
                            <p className="text-xs whitespace-pre-wrap text-foreground">
                              {task.completionNote}
                            </p>
                          )}
                          {task.completionAttachments.length > 0 && (
                            <AttachmentGallery
                              urls={task.completionAttachments}
                              compact
                            />
                          )}
                        </div>
                      )}

                      {/* Employee Execution & Submission Controls */}
                      {canEmployeeAct && (
                        <div className="space-y-3 rounded-xl border border-primary/25 bg-background p-4">
                          <div className="text-xs font-semibold text-foreground">
                            {task.status === "revision_requested"
                              ? "Update & Resubmit for Review"
                              : "Submit Your Work"}
                          </div>
                          <Textarea
                            rows={3}
                            value={
                              noteDrafts[task.id] ?? task.completionNote ?? ""
                            }
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [task.id]: e.target.value,
                              }))
                            }
                            placeholder="Write your completion summary or revision notes..."
                          />
                          <FieldAttachmentsInput
                            urls={
                              attachmentDrafts[task.id] ??
                              task.completionAttachments
                            }
                            onChange={(next) =>
                              setAttachmentDrafts((prev) => ({
                                ...prev,
                                [task.id]: next,
                              }))
                            }
                            namePrefix={`task-${task.id.slice(0, 6)}`}
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {task.status === "pending" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() =>
                                  handleStatusChange(task, "in_progress")
                                }
                              >
                                <Play className="size-3.5" />
                                <span>Start Working</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                handleStatusChange(task, "completed")
                              }
                            >
                              {isPending ? (
                                <Spinner />
                              ) : (
                                <Send className="size-3.5" />
                              )}
                              <span>
                                {task.status === "revision_requested"
                                  ? "Resubmit for Review"
                                  : "Submit for Review"}
                              </span>
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right: Visual Tree Pipeline + Review & Admin Actions */}
                    <div className="space-y-4">
                      <TaskReviewTree task={task} />

                      {/* Supervisor Review Action Box */}
                      {canSupervisorReview && (
                        <div className="space-y-2.5 rounded-xl border border-blue-500/35 bg-blue-500/[0.05] p-3.5">
                          <div className="text-xs font-semibold text-foreground">
                            Supervisor Review Decision
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Pass this task to escalate it to Super Admin for
                            final approval, or return it to{" "}
                            {task.recipientName} with a revision note.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() => handleApproveReview(task)}
                            >
                              <Check className="size-3.5" />
                              <span>Pass to Super Admin</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isPending}
                              onClick={() => {
                                setReturnTarget(task)
                                setReturnNote("")
                                setReturnError(null)
                              }}
                              className="border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                            >
                              <RotateCcw className="size-3.5" />
                              <span>Return with Note</span>
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Super Admin Final Approval Box */}
                      {canAdminReview && (
                        <div className="space-y-2.5 rounded-xl border border-violet-500/35 bg-violet-500/[0.05] p-3.5">
                          <div className="text-xs font-semibold text-foreground">
                            Super Admin Final Approval
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Approve to finalize and close this task, or return
                            it for revisions with a note.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() => handleApproveReview(task)}
                            >
                              <ShieldCheck className="size-3.5" />
                              <span>Final Approve</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isPending}
                              onClick={() => {
                                setReturnTarget(task)
                                setReturnNote("")
                                setReturnError(null)
                              }}
                              className="border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                            >
                              <RotateCcw className="size-3.5" />
                              <span>Return with Note</span>
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Compact Secondary Management Actions */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isSupervisor &&
                          isRecipient &&
                          task.status !== "completed" && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => openNewTask(task)}
                            >
                              <GitBranch className="size-3" />
                              <span>Delegate to Team</span>
                            </Button>
                          )}
                        {canManage && (
                          <>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => openEditTask(task)}
                            >
                              <Pencil className="size-3" />
                              <span>Edit</span>
                            </Button>
                            {task.status !== "completed" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => handleRemind(task)}
                              >
                                <BellRing className="size-3" />
                                <span>Remind</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              disabled={isPending}
                              onClick={() => handleDelete(task)}
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-3" />
                              <span>Delete</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            )
          })}
        </Accordion>
      )}

      <BackendPagination
        page={data.pagination.page}
        pageSize={data.pagination.pageSize}
        totalPages={data.pagination.totalPages}
        isPending={isFiltering}
        onPageChange={(p) => updateParams({ page: String(p) })}
        onPageSizeChange={(size) =>
          updateParams({ pageSize: String(size), page: "1" })
        }
      />

      {/* Compose / Delegate Task Dialog */}
      <Dialog
        open={composeOpen}
        onOpenChange={(open) => {
          if (!open && !isPending) setComposeOpen(false)
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {delegatingParent ? (
                <GitBranch className="size-4 text-primary" />
              ) : (
                <Send className="size-4 text-primary" />
              )}
              <span>
                {delegatingParent
                  ? `Delegate Sub-Task: ${delegatingParent.title}`
                  : "Create Official Task"}
              </span>
            </DialogTitle>
            <DialogDescription>
              Assigned tasks follow the tree workflow: Employee → Supervisor
              Review → Super Admin Approval.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleDispatch} className="space-y-4">
            {composeError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{composeError}</AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="task-title">Task Title</FieldLabel>
                <Input
                  id="task-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Monthly Food Relief Distribution Audit"
                  required
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Priority</FieldLabel>
                  <Select
                    value={priority}
                    onValueChange={(v) => {
                      if (v)
                        setPriority(v as "low" | "normal" | "high" | "urgent")
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="task-due">Due Date (Optional)</FieldLabel>
                  <Input
                    id="task-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel>
                  Recipients ({selectedRecipients.length} selected)
                </FieldLabel>
                <Input
                  value={recipientSearch}
                  onChange={(e) => {
                    setRecipientSearch(e.target.value)
                    setRecipientPage(1)
                  }}
                  placeholder="Filter recipients by name or code..."
                  className="mb-2"
                />
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                  {recipients.map((rec) => {
                    const checked = selectedRecipients.includes(rec.profileId)
                    return (
                      <label
                        key={rec.profileId}
                        className={`flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                          checked ? "bg-primary/10" : "hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedRecipients((prev) =>
                                prev.includes(rec.profileId)
                                  ? prev.filter((id) => id !== rec.profileId)
                                  : [...prev, rec.profileId]
                              )
                            }
                            className="accent-primary"
                          />
                          <span className="font-medium">{rec.name}</span>
                          <span className="text-muted-foreground">
                            ({rec.employeeCode})
                          </span>
                        </div>
                        <span className="text-[10px] text-muted-foreground">
                          {rec.departmentCode}
                        </span>
                      </label>
                    )
                  })}
                  {hasMoreRecipients && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      className="w-full"
                      disabled={loadingRecipients}
                      onClick={() => setRecipientPage((p) => p + 1)}
                    >
                      {loadingRecipients ? "Loading..." : "Next page"}
                    </Button>
                  )}
                </div>
              </Field>

              <Field>
                <FieldLabel>Task Instructions</FieldLabel>
                <OfficialTaskEditor
                  syncKey={editorSyncKey}
                  initialMarkdown={editorSeedMarkdown}
                  onMarkdownChange={setContentMarkdown}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setComposeOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || selectedRecipients.length === 0}
              >
                {isPending ? <Spinner /> : <Send className="size-3.5" />}
                <span>{isPending ? "Dispatching..." : "Dispatch Task"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Return for Revision Dialog */}
      <Dialog
        open={Boolean(returnTarget)}
        onOpenChange={(open) => {
          if (!open && !isPending) setReturnTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="size-4 text-rose-600 dark:text-rose-400" />
              <span>Return Task for Revision</span>
            </DialogTitle>
            <DialogDescription>
              Return &ldquo;{returnTarget?.title}&rdquo; to{" "}
              {returnTarget?.recipientName} with clear feedback so they can fix
              and resubmit it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReturnSubmit}>
            <FieldGroup className="gap-4">
              {returnError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{returnError}</AlertDescription>
                </Alert>
              )}
              <Field>
                <FieldLabel htmlFor="return-revision-note">
                  Revision Note (Required)
                </FieldLabel>
                <Textarea
                  id="return-revision-note"
                  rows={4}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Explain what needs to be fixed or added before approval..."
                  required
                />
              </Field>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setReturnTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={isPending || returnNote.trim().length < 5}
                >
                  {isPending ? <Spinner /> : <RotateCcw className="size-3.5" />}
                  <span>
                    {isPending ? "Returning..." : "Return to Employee"}
                  </span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Task Dialog */}
      <Dialog
        open={Boolean(editingTask)}
        onOpenChange={(open) => {
          if (!open && !isPending) setEditingTask(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Task</DialogTitle>
            <DialogDescription>
              Update task details or instructions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit}>
            <FieldGroup className="gap-4">
              {editError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{editError}</AlertDescription>
                </Alert>
              )}
              <Field>
                <FieldLabel htmlFor="edit-task-title">Title</FieldLabel>
                <Input
                  id="edit-task-title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Priority</FieldLabel>
                  <Select
                    value={editPriority}
                    onValueChange={(v) => {
                      if (v)
                        setEditPriority(
                          v as "low" | "normal" | "high" | "urgent"
                        )
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-task-due">Due Date</FieldLabel>
                  <Input
                    id="edit-task-due"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="edit-task-content">
                  Instructions
                </FieldLabel>
                <Textarea
                  id="edit-task-content"
                  rows={5}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  required
                />
              </Field>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setEditingTask(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending ? <Spinner /> : <Pencil className="size-3.5" />}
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
