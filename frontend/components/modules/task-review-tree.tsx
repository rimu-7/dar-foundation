"use client"

import type { TaskEntryItem, TaskReviewEvent } from "@/lib/types/tasks"
import { EmployeeIdentity } from "@/components/employee-identity"
import { Badge } from "@/components/ui/badge"
import { formatEatDateTime } from "@/lib/timezone"
import {
  CheckCircle2,
  Circle,
  Clock,
  CornerDownRight,
  GitBranch,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from "lucide-react"

export function getTaskStageMeta(status: string): {
  label: string
  tone: string
  dot: string
} {
  switch (status) {
    case "completed":
      return {
        label: "Approved & Done",
        tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        dot: "bg-emerald-500",
      }
    case "under_admin_review":
      return {
        label: "Admin Review",
        tone: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
        dot: "bg-violet-500",
      }
    case "under_supervisor_review":
      return {
        label: "Supervisor Review",
        tone: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
        dot: "bg-blue-500",
      }
    case "revision_requested":
      return {
        label: "Revision Needed",
        tone: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
        dot: "bg-rose-500",
      }
    case "in_progress":
      return {
        label: "In Progress",
        tone: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        dot: "bg-amber-500",
      }
    case "delegated":
      return {
        label: "Delegated",
        tone: "border-border bg-muted/60 text-muted-foreground",
        dot: "bg-muted-foreground",
      }
    case "pending":
    default:
      return {
        label: "Pending",
        tone: "border-border bg-muted/40 text-muted-foreground",
        dot: "bg-muted-foreground/60",
      }
  }
}

function stageEventLabel(stage: TaskReviewEvent["stage"]): string {
  switch (stage) {
    case "employee_submit":
      return "Submitted for review"
    case "supervisor_approve":
      return "Supervisor passed → forwarded to Super Admin"
    case "supervisor_return":
      return "Supervisor returned for revision"
    case "admin_approve":
      return "Super Admin gave final approval"
    case "admin_return":
      return "Super Admin returned for revision"
  }
}

export function TaskReviewTree({ task }: { task: TaskEntryItem }) {
  const needsSupervisorStage =
    task.recipientRole === "employee" && Boolean(task.recipientSupervisorId)

  const employeeDone =
    task.status === "under_supervisor_review" ||
    task.status === "under_admin_review" ||
    task.status === "completed"

  const supervisorDone =
    task.status === "under_admin_review" ||
    task.status === "completed" ||
    Boolean(task.supervisorReviewedAt)

  const adminDone = task.status === "completed"
  const isReturned = task.status === "revision_requested"

  const steps = [
    {
      key: "assigned",
      title: "Task Assigned",
      subtitle: `${task.senderName} → ${task.recipientName}`,
      meta: formatEatDateTime(task.createdAt),
      state: "done" as const,
      icon: GitBranch,
    },
    {
      key: "employee",
      title: "Employee Execution",
      subtitle: employeeDone
        ? "Completed & submitted for review"
        : isReturned
          ? "Returned — awaiting updated submission"
          : task.status === "in_progress"
            ? "Currently in progress"
            : "Waiting for employee to start",
      meta: null,
      state: employeeDone
        ? ("done" as const)
        : isReturned
          ? ("returned" as const)
          : ("active" as const),
      icon: Clock,
    },
    ...(needsSupervisorStage
      ? [
          {
            key: "supervisor",
            title: "Supervisor Review",
            subtitle:
              task.status === "under_supervisor_review"
                ? "Awaiting supervisor review"
                : supervisorDone
                  ? "Passed & escalated to Super Admin"
                  : isReturned && task.lastReturnedByRole === "supervisor"
                    ? "Returned to employee with revision note"
                    : "Pending employee submission",
            meta: task.supervisorReviewedAt
              ? formatEatDateTime(task.supervisorReviewedAt)
              : null,
            state: supervisorDone
              ? ("done" as const)
              : task.status === "under_supervisor_review"
                ? ("active" as const)
                : isReturned && task.lastReturnedByRole === "supervisor"
                  ? ("returned" as const)
                  : ("idle" as const),
            icon: UserCheck,
          },
        ]
      : []),
    {
      key: "admin",
      title: "Super Admin Final Approval",
      subtitle: adminDone
        ? "Final approved & closed"
        : task.status === "under_admin_review"
          ? "Awaiting Super Admin final approval"
          : isReturned && task.lastReturnedByRole === "super_admin"
            ? "Returned for revision by Super Admin"
            : "Waiting for previous stage",
      meta: task.adminReviewedAt
        ? formatEatDateTime(task.adminReviewedAt)
        : task.completedAt
          ? formatEatDateTime(task.completedAt)
          : null,
      state: adminDone
        ? ("done" as const)
        : task.status === "under_admin_review"
          ? ("active" as const)
          : isReturned && task.lastReturnedByRole === "super_admin"
            ? ("returned" as const)
            : ("idle" as const),
      icon: ShieldCheck,
    },
  ]

  const history = task.reviewHistory ?? []

  return (
    <div className="space-y-4">
      {/* Tree Stepper */}
      <div className="rounded-xl border border-border/80 bg-muted/15 p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Approval Pipeline Tree
          </span>
          <span className="text-[11px] text-muted-foreground">
            {needsSupervisorStage ? "3-Tier Flow" : "2-Tier Flow"}
          </span>
        </div>

        <ol className="relative space-y-3 border-l-2 border-border/70 pl-4">
          {steps.map((step) => {
            const dotClass =
              step.state === "done"
                ? "bg-emerald-500 text-white ring-emerald-500/20"
                : step.state === "returned"
                  ? "bg-rose-500 text-white ring-rose-500/20"
                  : step.state === "active"
                    ? "bg-primary text-primary-foreground ring-primary/25"
                    : "bg-muted text-muted-foreground ring-border"
            return (
              <li key={step.key} className="relative">
                <span
                  className={`absolute -left-[23px] top-0.5 flex size-4 items-center justify-center rounded-full ring-4 ${dotClass}`}
                >
                  {step.state === "done" ? (
                    <CheckCircle2 className="size-3" />
                  ) : step.state === "returned" ? (
                    <RotateCcw className="size-2.5" />
                  ) : (
                    <Circle className="size-2 fill-current" />
                  )}
                </span>
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <span className="text-xs font-semibold text-foreground">
                    {step.title}
                  </span>
                  {step.meta && (
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {step.meta}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {step.subtitle}
                </p>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Revision / Review History Log */}
      {history.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-background p-3">
          <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Review Trail ({history.length})
          </div>
          <div className="space-y-2 border-l-2 border-border/60 pl-3">
            {history.map((ev) => {
              const isReturnEv =
                ev.stage === "supervisor_return" || ev.stage === "admin_return"
              return (
                <div
                  key={ev.id}
                  className={`rounded-lg border px-2.5 py-2 text-xs ${
                    isReturnEv
                      ? "border-rose-500/30 bg-rose-500/[0.06]"
                      : "border-border/60 bg-muted/20"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-medium text-foreground">
                      {ev.actorName}{" "}
                      <span className="font-normal text-muted-foreground">
                        · {stageEventLabel(ev.stage)}
                      </span>
                    </span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {formatEatDateTime(ev.at)}
                    </span>
                  </div>
                  {ev.note && (
                    <p className="mt-1 text-[11px] whitespace-pre-wrap text-foreground/90">
                      &ldquo;{ev.note}&rdquo;
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Delegated Sub-Tasks Tree */}
      {task.delegatedChildren.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-background p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Delegated Sub-Tasks ({task.delegatedChildCount})
            </span>
          </div>
          <div className="space-y-2 border-l-2 border-primary/30 pl-3">
            {task.delegatedChildren.map((child) => {
              const meta = getTaskStageMeta(child.status)
              return (
                <div
                  key={child.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/15 px-2.5 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <CornerDownRight className="size-3.5 shrink-0 text-muted-foreground" />
                    <EmployeeIdentity
                      name={child.recipientName}
                      image={child.recipientImage}
                      code={child.recipientCode}
                      href={`/employees/${child.recipientProfileId}`}
                      size="xs"
                    />
                  </div>
                  <Badge variant="outline" className={`text-[10px] ${meta.tone}`}>
                    <span
                      className={`mr-1 inline-block size-1.5 rounded-full ${meta.dot}`}
                    />
                    {meta.label}
                  </Badge>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
