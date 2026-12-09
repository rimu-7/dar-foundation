"use client"

import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeIdentity } from "@/components/employee-identity"
import {
  AttachmentGallery,
  FieldAttachmentsInput,
} from "@/components/field-attachments"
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
import { useServerPagination } from "@/hooks/use-server-pagination"
import { useTaskRecipients } from "@/hooks/use-task-recipients"
import { useUrlFilters } from "@/hooks/use-url-filters"
import {
  deleteTask,
  dispatchTask,
  sendTaskReminder,
  updateTaskStatus,
} from "@/lib/api/tasks"
import { formatEatDateTime } from "@/lib/timezone"
import type { TaskEntryItem, TasksPagePayload } from "@/lib/types/tasks"
import { cn, toSmsHref } from "@/lib/utils"
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Forward,
  GitBranch,
  Inbox,
  Mail,
  MessageSquare,
  PenSquare,
  Phone,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react"
import * as React from "react"
import { TaskChildren } from "./task-children"

type WorkspaceSection = "inbox" | "sent" | "compose" | "all"
type TaskStatusKey = "pending" | "in_progress" | "delegated" | "completed"
type TaskPriorityKey = "low" | "normal" | "high" | "urgent"

function CompactPersonContact({
  prefix,
  name,
  email,
  phone,
}: {
  prefix: string
  name: string
  email: string
  phone: string
}) {
  const smsHref = toSmsHref(phone)
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
      <span className="font-semibold text-foreground/80">{prefix}:</span>
      <span className="font-medium text-foreground">{name}</span>
      <span className="inline-flex min-w-0 items-center gap-1">
        <Mail className="size-3 shrink-0 text-primary" />
        <span className="truncate">{email}</span>
      </span>
      {smsHref && phone ? (
        <a
          href={smsHref}
          title={`Message ${name} via SMS / iMessage (${phone})`}
          className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary no-underline! transition-colors hover:bg-primary/15 hover:underline!"
        >
          <MessageSquare className="size-3 shrink-0" />
          <span>{phone}</span>
        </a>
      ) : (
        <span className="inline-flex items-center gap-1 opacity-75">
          <Phone className="size-3 shrink-0" />
          <span>No phone</span>
        </span>
      )}
    </div>
  )
}

const STATUS_META: Record<
  TaskStatusKey,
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
    label: "Pending",
    hint: "Awaiting action",
    icon: Clock,
    badgeClass:
      "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300",
    borderLeft: "border-l-4 border-l-amber-500",
    iconPillClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    countTextClass: "text-amber-700 dark:text-amber-300",
    cardActiveClass:
      "border-amber-500 bg-amber-500/[0.07] ring-2 ring-amber-500/25",
  },
  in_progress: {
    label: "In Progress",
    hint: "Currently underway",
    icon: ClipboardList,
    badgeClass:
      "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300",
    borderLeft: "border-l-4 border-l-sky-500",
    iconPillClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    countTextClass: "text-sky-700 dark:text-sky-300",
    cardActiveClass: "border-sky-500 bg-sky-500/[0.07] ring-2 ring-sky-500/25",
  },
  delegated: {
    label: "Delegated",
    hint: "Forwarded to team",
    icon: GitBranch,
    badgeClass: "border-primary/35 bg-primary/15 text-primary",
    borderLeft: "border-l-4 border-l-primary",
    iconPillClass: "bg-primary/15 text-primary",
    countTextClass: "text-primary",
    cardActiveClass: "border-primary bg-primary/[0.07] ring-2 ring-primary/25",
  },
  completed: {
    label: "Completed",
    hint: "Finished & logged",
    icon: CheckCircle2,
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    borderLeft: "border-l-4 border-l-emerald-500",
    iconPillClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    countTextClass: "text-emerald-700 dark:text-emerald-300",
    cardActiveClass:
      "border-emerald-500 bg-emerald-500/[0.07] ring-2 ring-emerald-500/25",
  },
}

const PRIORITY_META: Record<
  TaskPriorityKey,
  { label: string; badgeClass: string }
> = {
  low: {
    label: "Low",
    badgeClass: "border-border bg-muted/60 text-muted-foreground",
  },
  normal: {
    label: "Normal",
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  high: {
    label: "High",
    badgeClass:
      "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  urgent: {
    label: "Urgent",
    badgeClass:
      "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
}

function getStatusMeta(status: string) {
  if (
    status === "pending" ||
    status === "in_progress" ||
    status === "delegated" ||
    status === "completed"
  ) {
    return STATUS_META[status]
  }
  return STATUS_META.pending
}

function getPriorityMeta(priority: string) {
  if (
    priority === "low" ||
    priority === "normal" ||
    priority === "high" ||
    priority === "urgent"
  ) {
    return PRIORITY_META[priority]
  }
  return PRIORITY_META.normal
}

export function TasksView({
  data,
  rowHeaders,
  briefs,
}: {
  data: TasksPagePayload
  rowHeaders: Record<string, React.ReactNode>
  briefs: Record<string, React.ReactNode>
}) {
  const isAdmin = data.viewerRole === "super_admin"
  const isSupervisor = data.viewerRole === "supervisor"
  const canSend = data.canSendTasks

  const { values: filters, setFilter } = useUrlFilters({
    section: data.filters.section,
    search: data.filters.search,
    status: data.filters.status,
    priority: data.filters.priority,
  })
  const [composing, setComposing] = React.useState(false)
  const section = composing ? "compose" : (filters.section as WorkspaceSection)
  function setSection(value: WorkspaceSection) {
    setComposing(value === "compose")
    if (value !== "compose") setFilter("section", value)
  }
  const search = filters.search,
    statusFilter = filters.status,
    priorityFilter = filters.priority
  const setSearch = (value: string) => setFilter("search", value)
  const setStatusFilter = (value: React.SetStateAction<string>) =>
    setFilter("status", value)
  const setPriorityFilter = (value: string) => setFilter("priority", value)
  const [isPending, startTransition] = React.useTransition()
  const [busyTaskId, setBusyTaskId] = React.useState<string | null>(null)
  const [noteDrafts, setNoteDrafts] = React.useState<Record<string, string>>({})
  const [attachmentDrafts, setAttachmentDrafts] = React.useState<
    Record<string, string[]>
  >({})
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)

  // Composer state
  const [title, setTitle] = React.useState("")
  const [priority, setPriority] = React.useState<TaskPriorityKey>("normal")
  const [dueDate, setDueDate] = React.useState("")
  const [selectedRecipients, setSelectedRecipients] = React.useState<string[]>(
    []
  )
  const [recipientSearch, setRecipientSearch] = React.useState("")
  const [parentTask, setParentTask] = React.useState<{
    id: string
    title: string
    senderName: string
  } | null>(null)
  const [editorSyncKey, setEditorSyncKey] = React.useState(0)
  const [editorSeedMarkdown, setEditorSeedMarkdown] = React.useState("")
  const [contentMarkdown, setContentMarkdown] = React.useState("")

  const [recipientPage, setRecipientPage] = React.useState(1)
  const recipients = useTaskRecipients(
    data.viewerProfileId,
    recipientSearch,
    recipientPage,
    section === "compose" && canSend,
    { items: data.recipients, pagination: data.recipientPagination }
  )
  const filteredRecipients = recipients.data?.items ?? []

  function toggleRecipient(profileId: string) {
    setSelectedRecipients((prev) =>
      prev.includes(profileId)
        ? prev.filter((id) => id !== profileId)
        : [...prev, profileId]
    )
  }

  function selectAllVisibleRecipients() {
    const visibleIds = filteredRecipients.map((r) => r.profileId)
    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedRecipients.includes(id))
    if (allSelected) {
      setSelectedRecipients((prev) =>
        prev.filter((id) => !visibleIds.includes(id))
      )
    } else {
      setSelectedRecipients((prev) =>
        Array.from(new Set([...prev, ...visibleIds]))
      )
    }
  }

  function startDelegatingTask(task: TaskEntryItem) {
    setFeedback(null)
    setParentTask({
      id: task.id,
      title: task.title,
      senderName: task.senderName,
    })
    setTitle(task.title)
    const validPriority: TaskPriorityKey =
      task.priority === "low" ||
      task.priority === "normal" ||
      task.priority === "high" ||
      task.priority === "urgent"
        ? task.priority
        : "normal"
    setPriority(validPriority)
    setDueDate(task.dueDate ?? "")
    setEditorSeedMarkdown(task.contentMarkdown)
    setContentMarkdown(task.contentMarkdown)
    setEditorSyncKey((k) => k + 1)
    setSelectedRecipients([])
    setSection("compose")
  }

  function clearComposer() {
    setParentTask(null)
    setTitle("")
    setPriority("normal")
    setDueDate("")
    setSelectedRecipients([])
    setEditorSeedMarkdown("")
    setContentMarkdown("")
    setEditorSyncKey((k) => k + 1)
  }

  function handleDispatchSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFeedback(null)

    if (selectedRecipients.length === 0) {
      setFeedback({
        type: "error",
        title: "Select Recipient(s)",
        text: isAdmin
          ? "Choose at least one Supervisor to receive this directive."
          : "Choose at least one Employee under your supervision.",
      })
      return
    }

    if (contentMarkdown.trim().length < 5) {
      setFeedback({
        type: "error",
        title: "Task Brief Required",
        text: "Write your official task brief inside the visual editor before sending.",
      })
      return
    }

    startTransition(async () => {
      const res = await dispatchTask({
        title,
        contentMarkdown,
        priority,
        dueDate,
        recipientProfileIds: selectedRecipients,
        parentTaskId: parentTask?.id,
      })

      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Could Not Send Task",
          text: res.error,
        })
        return
      }

      const recipientRoleLabel = isAdmin ? "supervisor(s)" : "employee(s)"
      setFeedback({
        type: "success",
        title: parentTask
          ? "Task Delegated to Team"
          : "Official Task Dispatched",
        text: `Sent "${title}" to ${res.data.createdCount} ${recipientRoleLabel} with live notification.`,
      })
      clearComposer()
      setSection("sent")
    })
  }

  function handleStatusChange(
    taskId: string,
    nextStatus: "pending" | "in_progress" | "completed"
  ) {
    setFeedback(null)
    setBusyTaskId(taskId)
    startTransition(async () => {
      const targetTask =
        data.inboxTasks.find((t) => t.id === taskId) ??
        data.allOrgTasks.find((t) => t.id === taskId)
      const res = await updateTaskStatus({
        taskId,
        status: nextStatus,
        completionNote: noteDrafts[taskId] ?? "",
        completionAttachments:
          attachmentDrafts[taskId] ?? targetTask?.completionAttachments ?? [],
      })
      setBusyTaskId(null)
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Status Update Failed",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Task Status Updated",
        text: `Marked task as ${getStatusMeta(nextStatus).label}.`,
      })
    })
  }

  function handleSendReminder(taskId: string) {
    setFeedback(null)
    setBusyTaskId(taskId)
    startTransition(async () => {
      const res = await sendTaskReminder(taskId)
      setBusyTaskId(null)
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Reminder Failed",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Reminder Sent",
        text: "A priority nudge notification has been sent to the assignee.",
      })
    })
  }

  function handleDeleteTask(taskId: string) {
    setFeedback(null)
    setBusyTaskId(taskId)
    startTransition(async () => {
      const res = await deleteTask(taskId)
      setBusyTaskId(null)
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Could Not Recall Task",
          text: res.error,
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Task Recalled",
        text: "The task directive has been removed.",
      })
    })
  }

  const baseList = React.useMemo(() => {
    if (section === "all" && isAdmin) return data.allOrgTasks
    if (section === "sent" && canSend) return data.sentTasks
    return data.inboxTasks
  }, [
    canSend,
    data.allOrgTasks,
    data.inboxTasks,
    data.sentTasks,
    isAdmin,
    section,
  ])

  const taskPag = useServerPagination(baseList, data.pagination)
  const hasFilters =
    search.trim().length > 0 ||
    statusFilter !== "all" ||
    priorityFilter !== "all"

  const kpiCards: Array<{ key: TaskStatusKey; count: number }> = [
    { key: "pending", count: data.summary.pendingCount },
    { key: "in_progress", count: data.summary.inProgressCount },
    { key: "delegated", count: data.summary.delegatedCount },
    { key: "completed", count: data.summary.completedCount },
  ]

  const navTabs: Array<{
    key: WorkspaceSection
    label: string
    badge?: number
    icon: React.ComponentType<{ className?: string }>
  }> = isAdmin
    ? [
        {
          key: "compose",
          label: "Send Task to Supervisors",
          icon: PenSquare,
        },
        {
          key: "sent",
          label: "Dispatched Directives",
          badge: data.summary.sentTotal,
          icon: Send,
        },
        {
          key: "all",
          label: "All Cascade Tracker",
          badge: data.summary.totalCount,
          icon: GitBranch,
        },
      ]
    : isSupervisor
      ? [
          {
            key: "inbox",
            label: "Admin Directives (Inbox)",
            badge: data.summary.inboxTotal,
            icon: Inbox,
          },
          {
            key: "compose",
            label: "Send / Delegate to Employees",
            icon: PenSquare,
          },
          {
            key: "sent",
            label: "Sent to My Team",
            badge: data.summary.sentTotal,
            icon: Send,
          },
        ]
      : [
          {
            key: "inbox",
            label: "My Assigned Tasks",
            badge: data.summary.inboxTotal,
            icon: Inbox,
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

      {data.summary.overdueCount > 0 && (
        <Alert className="border-rose-500/40 bg-rose-500/10">
          <AlertTriangle className="text-rose-600 dark:text-rose-400" />
          <AlertTitle className="text-rose-700 dark:text-rose-300">
            {data.summary.overdueCount} Overdue Task
            {data.summary.overdueCount === 1 ? "" : "s"} Require Attention
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {isAdmin
                ? "Review overdue staff tasks below and follow up with the assigned supervisor."
                : "Past-due tasks are highlighted below so you can follow up or submit completion proof."}
            </span>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              onClick={() => {
                if (section === "compose") {
                  setSection(isAdmin ? "sent" : "inbox")
                }
                setStatusFilter("overdue")
              }}
            >
              Show Overdue ({data.summary.overdueCount})
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Tasks Workspace Navigation Bar */}
      <Card className="w-full shadow-xs">
        <CardHeader className="gap-4 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardList className="size-4 text-primary" />
                  <span>Official Task Dispatch &amp; Delegation</span>
                </CardTitle>
                <Badge variant="outline" className="gap-1">
                  <ShieldCheck className="size-3 text-primary" />
                  <span>
                    {isAdmin
                      ? "Admin -> Supervisors"
                      : isSupervisor
                        ? "Admin -> You -> Employees"
                        : "Assigned by Supervisor"}
                  </span>
                </Badge>
              </div>
              <CardDescription>
                {isAdmin
                  ? "Compose structured directives for Supervisors using the rich formatting bar and track team delegation."
                  : isSupervisor
                    ? "Review Admin tasks and forward or assign official briefs directly to your supervised employees."
                    : "Read official task briefs assigned to you and report progress or completion notes."}
              </CardDescription>
            </div>

            {/* Dedicated Task Navigation Bar */}
            <nav
              aria-label="Task workspace sections"
              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/35 p-1"
            >
              {navTabs.map((tab) => {
                const Icon = tab.icon
                const active = section === tab.key
                return (
                  <Button
                    key={tab.key}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "ghost"}
                    onClick={() => setSection(tab.key)}
                    className={cn(
                      "gap-1.5",
                      !active && "text-muted-foreground"
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <Badge
                        variant={active ? "secondary" : "outline"}
                        className="ml-0.5 px-1.5 py-0 text-[10px]"
                      >
                        {tab.badge}
                      </Badge>
                    )}
                  </Button>
                )
              })}
            </nav>
          </div>

          {/* Interactive Color-Coded Status KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpiCards.map((kpi) => {
              const meta = STATUS_META[kpi.key]
              const Icon = meta.icon
              const isSelected =
                statusFilter === kpi.key && section !== "compose"
              return (
                <button
                  key={kpi.key}
                  type="button"
                  onClick={() => {
                    if (section === "compose") {
                      setSection(isAdmin ? "sent" : "inbox")
                    }
                    setStatusFilter((prev) =>
                      prev === kpi.key ? "all" : kpi.key
                    )
                  }}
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

      {/* Visual Rich Composer (Admin -> Supervisors, Supervisor -> Employees) */}
      {canSend && section === "compose" && (
        <Card className="w-full overflow-hidden border-t-4 border-t-primary shadow-xs">
          <CardHeader className="bg-muted/20 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <PenSquare className="size-4 text-primary" />
                  <span>
                    {parentTask
                      ? "Delegate Admin Task to Your Employees"
                      : isAdmin
                        ? "Compose Official Task for Supervisors"
                        : "Compose Task for Your Supervised Team"}
                  </span>
                </CardTitle>
                <CardDescription>
                  Format headings, bold, italic, and bullet lists visually using
                  the editor bar—no markdown code required.
                </CardDescription>
              </div>
              {parentTask && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={clearComposer}
                >
                  <RotateCcw />
                  <span>Clear Draft</span>
                </Button>
              )}
            </div>

            {parentTask && (
              <Alert className="mt-2 border-primary/35 bg-primary/[0.06]">
                <GitBranch className="text-primary" />
                <AlertTitle>
                  Delegating Directive from {parentTask.senderName}
                </AlertTitle>
                <AlertDescription>
                  Parent task &ldquo;{parentTask.title}&rdquo; has been loaded
                  into the preview editor. Tailor any instructions below and
                  choose your team recipients.
                </AlertDescription>
              </Alert>
            )}
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={handleDispatchSubmit} className="space-y-5">
              <FieldGroup className="grid gap-4 md:grid-cols-12">
                <Field className="md:col-span-6">
                  <FieldLabel htmlFor="task-title">
                    Official Directive Subject
                  </FieldLabel>
                  <Input
                    id="task-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      isAdmin
                        ? "e.g., Monthly Field Verification & Supply Audit"
                        : "e.g., Complete Beneficiary Follow-Up Visits"
                    }
                    disabled={isPending}
                    required
                  />
                </Field>

                <Field className="md:col-span-3">
                  <FieldLabel>Priority Level</FieldLabel>
                  <Select
                    value={priority}
                    onValueChange={(v) => {
                      if (
                        v === "low" ||
                        v === "normal" ||
                        v === "high" ||
                        v === "urgent"
                      ) {
                        setPriority(v)
                      }
                    }}
                  >
                    <SelectTrigger className="w-full bg-background">
                      <SelectValue>
                        {getPriorityMeta(priority).label}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low Priority</SelectItem>
                      <SelectItem value="normal">Normal Priority</SelectItem>
                      <SelectItem value="high">High Priority</SelectItem>
                      <SelectItem value="urgent">Urgent Action</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field className="md:col-span-3">
                  <FieldLabel htmlFor="task-due">
                    Due Date (Optional)
                  </FieldLabel>
                  <Input
                    id="task-due"
                    type="date"
                    min={data.todayEat}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    disabled={isPending}
                  />
                </Field>
              </FieldGroup>

              {/* Multi-Select Recipient Directory */}
              <div className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Users className="size-4 text-primary" />
                    <span>
                      {isAdmin
                        ? "Select Recipient Supervisor(s)"
                        : "Select Employee(s) Under Your Supervision"}
                    </span>
                    <Badge variant="secondary">
                      {selectedRecipients.length} selected
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={recipientSearch}
                      onChange={(e) => {
                        setRecipientSearch(e.target.value)
                        setRecipientPage(1)
                      }}
                      placeholder="Filter recipients..."
                      className="h-7 w-40 bg-background text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={selectAllVisibleRecipients}
                    >
                      <CheckCheck />
                      <span>Toggle All</span>
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 py-2 text-xs text-muted-foreground">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={recipientPage <= 1 || recipients.isFetching}
                    onClick={() => setRecipientPage((page) => page - 1)}
                  >
                    Previous recipients
                  </Button>
                  <span>
                    Page {recipientPage}
                    {recipients.isFetching ? " · Loading…" : ""}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={
                      !recipients.data?.pagination.hasMore ||
                      recipients.isFetching
                    }
                    onClick={() => setRecipientPage((page) => page + 1)}
                  >
                    Next recipients
                  </Button>
                  {recipients.error && (
                    <button
                      type="button"
                      className="text-destructive underline"
                      onClick={() => void recipients.refetch()}
                    >
                      Unable to load recipients. Try again
                    </button>
                  )}
                </div>
                {filteredRecipients.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    {isAdmin
                      ? "No active supervisors found."
                      : "No employees are currently assigned under your supervision."}
                  </p>
                ) : (
                  <div className="grid max-h-64 gap-2.5 overflow-y-auto pt-1 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredRecipients.map((recip) => {
                      const checked = selectedRecipients.includes(
                        recip.profileId
                      )
                      const recipSms = toSmsHref(recip.phone)
                      return (
                        <div
                          key={recip.profileId}
                          className={cn(
                            "flex flex-col justify-between gap-2 rounded-lg border p-2.5 transition-all",
                            checked
                              ? "border-primary bg-primary/[0.08] ring-1 ring-primary/30"
                              : "border-border bg-background hover:bg-muted/35"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => toggleRecipient(recip.profileId)}
                            aria-pressed={checked}
                            className="flex w-full items-center justify-between gap-2 text-left"
                          >
                            <EmployeeIdentity
                              name={recip.name}
                              image={recip.image}
                              code={recip.employeeCode}
                              subtitle={`${recip.jobTitle} · ${recip.departmentCode}`}
                              size="xs"
                              className="min-w-0 flex-1"
                            />
                            <span
                              className={cn(
                                "flex size-4 shrink-0 items-center justify-center rounded border text-[10px]",
                                checked
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-muted-foreground/40 bg-background"
                              )}
                            >
                              {checked && <CheckCircle2 className="size-3" />}
                            </span>
                          </button>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex min-w-0 items-center gap-1 truncate">
                              <Mail className="size-3 shrink-0 text-primary" />
                              <span className="truncate">{recip.email}</span>
                            </span>
                            {recipSms && recip.phone ? (
                              <a
                                href={recipSms}
                                title={`Message ${recip.name} via SMS / iMessage (${recip.phone})`}
                                className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:bg-primary/15 hover:underline"
                              >
                                <MessageSquare className="size-3 shrink-0" />
                                <span>{recip.phone}</span>
                              </a>
                            ) : (
                              <span className="text-[10px] opacity-75">
                                No phone
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Visual Rich Preview Editor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <FieldLabel>Official Task Brief (Visual Editor)</FieldLabel>
                  <span className="text-[11px] text-muted-foreground">
                    Formatted live · stored cleanly as official document
                  </span>
                </div>
                <OfficialTaskEditor
                  syncKey={editorSyncKey}
                  initialMarkdown={editorSeedMarkdown}
                  onMarkdownChange={setContentMarkdown}
                  disabled={isPending}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="submit" disabled={isPending}>
                  {isPending ? <Spinner /> : <Send />}
                  <span>
                    {isPending
                      ? "Sending Official Task..."
                      : isAdmin
                        ? "Dispatch Task to Supervisor(s)"
                        : "Send Task to Employee(s)"}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Task Inbox / Dispatched List / Organization Cascade */}
      {section !== "compose" && (
        <Card className="w-full shadow-xs">
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  {section === "all"
                    ? "All Organization Directives & Delegations"
                    : section === "sent"
                      ? isAdmin
                        ? "Dispatched Directives to Supervisors"
                        : "Tasks Sent to Your Employees"
                      : isSupervisor
                        ? "Incoming Directives from Admin"
                        : "Assigned Official Tasks"}
                </CardTitle>
                <CardDescription>
                  Newest tasks appear first. Click any row to read the full
                  formatted brief and update progress.
                </CardDescription>
              </div>
              {canSend && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    clearComposer()
                    setSection("compose")
                  }}
                >
                  <PenSquare />
                  <span>
                    {isAdmin ? "New Supervisor Task" : "New Employee Task"}
                  </span>
                </Button>
              )}
            </div>

            {/* Filter Toolbar */}
            <div className="grid gap-2.5 rounded-xl border border-border bg-muted/25 p-3 sm:grid-cols-3">
              <InputGroup className="w-full bg-background">
                <InputGroupAddon align="inline-start">
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title, staff name, content..."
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
                      : statusFilter === "overdue"
                        ? "Overdue Only"
                        : statusFilter === "due_today"
                          ? "Due Today"
                          : getStatusMeta(statusFilter).label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="overdue">Overdue Only</SelectItem>
                  <SelectItem value="due_today">Due Today</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="delegated">Delegated</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={priorityFilter}
                onValueChange={(v) => v && setPriorityFilter(v)}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {priorityFilter === "all"
                      ? "All Priorities"
                      : getPriorityMeta(priorityFilter).label}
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
            </div>

            {hasFilters && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Showing{" "}
                  <strong className="text-foreground">{baseList.length}</strong>{" "}
                  of {data.pagination.totalCount} matching task(s)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setSearch("")
                    setStatusFilter("all")
                    setPriorityFilter("all")
                  }}
                >
                  <RotateCcw />
                  <span>Clear Filters</span>
                </Button>
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-4">
            {taskPag.pagedItems.length === 0 ? (
              <Empty className="border border-border py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ClipboardList />
                  </EmptyMedia>
                  <EmptyTitle>No Tasks Found</EmptyTitle>
                  <EmptyDescription>
                    {hasFilters
                      ? "Try clearing your status, priority, or text filters."
                      : section === "sent"
                        ? "You have not dispatched any official tasks yet."
                        : "No tasks are currently assigned here."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <Accordion
                  multiple
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {taskPag.pagedItems.map((task) => {
                    const stMeta = getStatusMeta(task.status)
                    const isRecipient =
                      !isAdmin &&
                      data.viewerProfileId === task.recipientProfileId
                    const isSender =
                      data.viewerProfileId === task.senderProfileId
                    const isRowBusy = busyTaskId === task.id

                    return (
                      <AccordionItem
                        key={task.id}
                        value={task.id}
                        className={
                          task.isOverdue
                            ? "border-l-4 border-l-rose-500"
                            : stMeta.borderLeft
                        }
                      >
                        <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                          {rowHeaders[task.id]}
                        </AccordionTrigger>

                        {/* Always-visible Contact Bar (Email + 1-tap SMS Link outside the Accordion button) */}
                        <div className="flex flex-col gap-1.5 border-t border-border/50 bg-muted/15 px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
                          <CompactPersonContact
                            prefix="From"
                            name={task.senderName}
                            email={task.senderEmail}
                            phone={task.senderPhone}
                          />
                          <CompactPersonContact
                            prefix="To"
                            name={task.recipientName}
                            email={task.recipientEmail}
                            phone={task.recipientPhone}
                          />
                        </div>

                        <AccordionContent className="pt-0 pb-4">
                          <div className="space-y-4 border-t border-border/70 pt-4">
                            {/* Official Memo Document Preview */}
                            <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2 text-[11px] text-muted-foreground">
                                <span className="font-semibold tracking-wider text-primary uppercase">
                                  Dar Charity Foundation · Official Task Brief
                                </span>
                                <span>
                                  Issued {formatEatDateTime(task.createdAt)}
                                </span>
                              </div>
                              {briefs[task.id]}
                            </div>

                            {task.delegatedChildrenMayBeTruncated && (
                              <TaskChildren
                                taskId={task.id}
                                userId={data.viewerProfileId}
                                count={task.delegatedChildCount}
                              />
                            )}
                            {/* Delegated Team Cascade Children (if Supervisor forwarded to Employees) */}
                            {task.delegatedChildren.length > 0 && (
                              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
                                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                                  <GitBranch className="size-3.5 text-primary" />
                                  <span>
                                    Delegated to Team Employees (
                                    {
                                      task.delegatedChildren.filter(
                                        (c) => c.status === "completed"
                                      ).length
                                    }
                                    /{task.delegatedChildren.length} Completed)
                                  </span>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  {task.delegatedChildren.map((child) => {
                                    const cMeta = getStatusMeta(child.status)
                                    const childSms = toSmsHref(
                                      child.recipientPhone
                                    )
                                    return (
                                      <div
                                        key={child.id}
                                        className="flex flex-col gap-2 rounded-lg border border-border bg-background p-2.5 text-xs"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <EmployeeIdentity
                                            name={child.recipientName}
                                            image={child.recipientImage}
                                            code={child.recipientCode}
                                            href={
                                              isAdmin || isSupervisor
                                                ? `/employees/${child.recipientProfileId}`
                                                : undefined
                                            }
                                            size="xs"
                                            className="min-w-0 flex-1"
                                          />
                                          <Badge
                                            variant="outline"
                                            className={cn(
                                              "shrink-0 text-[10px]",
                                              cMeta.badgeClass
                                            )}
                                          >
                                            {cMeta.label}
                                          </Badge>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                                          <span className="inline-flex min-w-0 items-center gap-1 truncate">
                                            <Mail className="size-3 shrink-0 text-primary" />
                                            <span className="truncate">
                                              {child.recipientEmail}
                                            </span>
                                          </span>
                                          {childSms && child.recipientPhone ? (
                                            <a
                                              href={childSms}
                                              title={`Message ${child.recipientName} via SMS / iMessage (${child.recipientPhone})`}
                                              className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary no-underline! hover:bg-primary/15 hover:underline!"
                                            >
                                              <MessageSquare className="size-3 shrink-0" />
                                              <span>
                                                {child.recipientPhone}
                                              </span>
                                            </a>
                                          ) : null}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Existing Completion Note */}
                            {task.completionNote && (
                              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs">
                                <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                                  Progress / Completion Note
                                </div>
                                <p className="mt-1 whitespace-pre-wrap text-foreground">
                                  {task.completionNote}
                                </p>
                              </div>
                            )}

                            {task.completionAttachments.length > 0 && (
                              <AttachmentGallery
                                urls={task.completionAttachments}
                                title="Task Proof Photos"
                                compact
                              />
                            )}

                            {/* Actions Bar */}
                            <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3">
                              {isRecipient ? (
                                <div className="grid gap-3 md:grid-cols-2">
                                  <div className="space-y-2">
                                    <FieldLabel className="text-xs">
                                      Progress / Completion Note (Optional)
                                    </FieldLabel>
                                    <Textarea
                                      rows={3}
                                      value={
                                        noteDrafts[task.id] ??
                                        task.completionNote ??
                                        ""
                                      }
                                      onChange={(e) =>
                                        setNoteDrafts((prev) => ({
                                          ...prev,
                                          [task.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Share summary of actions taken or blockers..."
                                      className="bg-background text-xs"
                                    />
                                  </div>
                                  <FieldAttachmentsInput
                                    urls={
                                      attachmentDrafts[task.id] ??
                                      task.completionAttachments
                                    }
                                    onChange={(nextUrls) =>
                                      setAttachmentDrafts((prev) => ({
                                        ...prev,
                                        [task.id]: nextUrls,
                                      }))
                                    }
                                    maxFiles={3}
                                    disabled={isPending && isRowBusy}
                                    label="Completion Proof Photos (Optional)"
                                    hint="Attach up to 3 photos proving task completion."
                                    namePrefix="task-proof"
                                  />
                                </div>
                              ) : (
                                <div className="text-xs text-muted-foreground">
                                  {task.completedAt
                                    ? `Completed ${formatEatDateTime(task.completedAt)}`
                                    : `Current state: ${stMeta.label}`}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {(isSender || isAdmin) &&
                                  task.status !== "completed" && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={isPending && isRowBusy}
                                      onClick={() =>
                                        handleSendReminder(task.id)
                                      }
                                    >
                                      {isRowBusy ? <Spinner /> : <BellRing />}
                                      <span>Send Nudge</span>
                                    </Button>
                                  )}
                                {isSupervisor &&
                                  isRecipient &&
                                  task.senderRole === "super_admin" && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="default"
                                      onClick={() => startDelegatingTask(task)}
                                    >
                                      <Forward />
                                      <span>Delegate to My Team</span>
                                    </Button>
                                  )}

                                {isRecipient &&
                                  task.status !== "in_progress" &&
                                  task.status !== "completed" && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={isPending && isRowBusy}
                                      onClick={() =>
                                        handleStatusChange(
                                          task.id,
                                          "in_progress"
                                        )
                                      }
                                    >
                                      {isRowBusy && <Spinner />}
                                      <Clock />
                                      <span>Mark In Progress</span>
                                    </Button>
                                  )}

                                {isRecipient && task.status !== "completed" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      isSupervisor ? "outline" : "default"
                                    }
                                    disabled={isPending && isRowBusy}
                                    onClick={() =>
                                      handleStatusChange(task.id, "completed")
                                    }
                                  >
                                    {isRowBusy && <Spinner />}
                                    <CheckCircle2 />
                                    <span>Mark Completed</span>
                                  </Button>
                                )}

                                {(isSender || isAdmin) && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={isPending && isRowBusy}
                                    onClick={() => handleDeleteTask(task.id)}
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  >
                                    {isRowBusy ? <Spinner /> : <Trash2 />}
                                    <span>Recall</span>
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    )
                  })}
                </Accordion>

                <BackendPagination
                  page={taskPag.page}
                  pageSize={taskPag.pageSize}
                  totalPages={taskPag.totalPages}
                  isPending={isPending}
                  onPageChange={taskPag.setPage}
                  onPageSizeChange={taskPag.setPageSize}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
