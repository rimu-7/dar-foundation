import "server-only"

import { CopyButton } from "@/components/copy-button"
import { ServerPagination } from "@/components/server-pagination"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { formatEatDateTime } from "@/lib/timezone"
import type { AuditActionGroup, AuditPageData } from "@/lib/types/audit"
import { cn } from "@/lib/utils"
import {
  Activity,
  Award,
  CalendarDays,
  ClipboardCheck,
  FileText,
  History,
  KeyRound,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react"
import * as React from "react"

const ACTION_GROUP_OPTIONS: Array<{
  value: AuditActionGroup
  label: string
}> = [
  { value: "all", label: "All Audit Events" },
  { value: "grade", label: "Grading & Overrides" },
  { value: "task", label: "Task Dispatches" },
  { value: "employee", label: "Accounts, Roles & Depts" },
  { value: "attendance", label: "Attendance & Shifts" },
  { value: "report", label: "Daily Reports" },
  { value: "leave", label: "Leave Requests" },
  { value: "ranking", label: "Rankings & Archives" },
  { value: "session", label: "Auth Sessions" },
]

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase()
}

function getActionCategoryMeta(action: string): {
  label: string
  className: string
  icon: React.ComponentType<{ className?: string }>
} {
  if (action.startsWith("grade.")) {
    return {
      label: "Grading",
      className:
        "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
      icon: Award,
    }
  }
  if (action.startsWith("task.")) {
    return {
      label: "Tasks",
      className:
        "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
      icon: Send,
    }
  }
  if (
    action.startsWith("employee.") ||
    action.startsWith("department.") ||
    action.startsWith("user.")
  ) {
    return {
      label: "Accounts",
      className:
        "border-violet-500/35 bg-violet-500/12 text-violet-700 dark:text-violet-300",
      icon: Users,
    }
  }
  if (action.startsWith("attendance.") || action.startsWith("shift.")) {
    return {
      label: "Attendance",
      className:
        "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
      icon: ClipboardCheck,
    }
  }
  if (action.startsWith("report.")) {
    return {
      label: "Reports",
      className:
        "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
      icon: FileText,
    }
  }
  if (action.startsWith("leave.")) {
    return {
      label: "Leave",
      className:
        "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
      icon: CalendarDays,
    }
  }
  if (action.startsWith("ranking")) {
    return {
      label: "Rankings",
      className:
        "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
      icon: ShieldCheck,
    }
  }
  if (action.startsWith("session.")) {
    return {
      label: "Auth",
      className: "border-border bg-muted/70 text-muted-foreground",
      icon: KeyRound,
    }
  }
  return {
    label: "System",
    className: "border-border bg-muted/70 text-muted-foreground",
    icon: Activity,
  }
}

function getRoleBadgeClass(role: string) {
  if (role === "super_admin") {
    return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
  }
  if (role === "supervisor") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
  }
  if (role === "system") {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
  }
  return "border-border bg-muted text-muted-foreground"
}

function formatRoleText(role: string) {
  if (role === "super_admin") return "Super Admin"
  if (role === "supervisor") return "Supervisor"
  if (role === "system") return "System Job"
  if (role === "authenticated") return "Session"
  return "Employee"
}

export function AuditView({ data }: { data: AuditPageData }) {
  return (
    <div className="w-full space-y-6">
      <Card className="w-full shadow-xs">
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-primary" />
                <CardTitle className="text-xl">
                  Super Admin Audit Trail
                </CardTitle>
                <Badge
                  variant="outline"
                  className="border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                >
                  <ShieldAlert className="mr-1 h-3 w-3" />
                  Restricted · Super Admin Only
                </Badge>
              </div>
              <CardDescription>
                Immutable security and operations ledger covering role updates,
                manual grade overrides, shift edits, leave approvals, and task
                dispatches across the foundation.
              </CardDescription>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-border bg-muted/35 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                Total Logged Events
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">
                {data.summary.totalEvents.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3.5">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                Events Today (EAT)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                {data.summary.todayEvents.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3.5">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                Grade Evaluations &amp; Overrides
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-300">
                {data.summary.gradeEvents.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-violet-500/25 bg-violet-500/8 p-3.5">
              <p className="text-xs font-medium text-violet-700 dark:text-violet-300">
                Account &amp; Dept Changes
              </p>
              <p className="mt-1 text-2xl font-bold text-violet-700 tabular-nums dark:text-violet-300">
                {data.summary.accountEvents.toLocaleString()}
              </p>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Card className="w-full shadow-xs">
        <CardHeader className="border-b border-border/70 pb-4">
          <form action="/audit" className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 text-xs text-muted-foreground">
              Search audit events
              <input
                className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                name="search"
                defaultValue={data.filters.search}
                placeholder="Search actor, entity or action"
              />
            </label>
            <label className="text-xs text-muted-foreground">
              Event group
              <select
                className="mt-1 block h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground"
                name="group"
                defaultValue={data.filters.actionGroup}
              >
                {ACTION_GROUP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">
              Date (EAT)
              <input
                className="mt-1 block h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground"
                name="date"
                type="date"
                defaultValue={data.filters.date}
              />
            </label>
            <button className="h-9 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">
              Apply filters
            </button>
            <a href="/audit" className="py-2 text-sm text-primary underline">
              Clear
            </a>
          </form>
        </CardHeader>

        <CardContent className="pt-4">
          {data.rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 py-14 text-center">
              <History className="h-9 w-9 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium text-foreground">
                No audit events match your current filters
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Try clearing the date filter or switching back to All Audit
                Events.
              </p>
            </div>
          ) : (
            <Accordion multiple className="w-full space-y-2.5">
              {data.rows.map((row) => {
                const cat = getActionCategoryMeta(row.action)
                const CatIcon = cat.icon
                const actorDisplay =
                  row.actorName ||
                  (row.actorRole === "system"
                    ? "System Automation"
                    : "Unauthenticated / System")

                return (
                  <AccordionItem
                    key={row.id}
                    value={row.id}
                    className="rounded-xl border border-border bg-card px-4 transition-colors hover:border-primary/30"
                  >
                    <AccordionTrigger className="py-3.5 hover:no-underline">
                      <div className="flex w-full flex-col gap-2 pr-3 text-left sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="h-8 w-8 shrink-0 border border-border">
                            {row.actorImage ? (
                              <AvatarImage
                                src={row.actorImage}
                                alt={actorDisplay}
                              />
                            ) : null}
                            <AvatarFallback className="text-[11px] font-semibold">
                              {getInitials(actorDisplay)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-foreground">
                                {actorDisplay}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px]",
                                  getRoleBadgeClass(row.actorRole)
                                )}
                              >
                                {formatRoleText(row.actorRole)}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "gap-1 text-[10px]",
                                  cat.className
                                )}
                              >
                                <CatIcon className="h-2.5 w-2.5" />
                                {cat.label}
                              </Badge>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                              {row.action} ·{" "}
                              <span className="text-foreground/80">
                                {row.entityType}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:gap-0.5">
                          <span className="text-xs font-medium text-foreground tabular-nums">
                            {formatEatDateTime(row.createdAt)}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {row.ipAddress || "IP unavailable"}
                          </span>
                        </div>
                      </div>
                    </AccordionTrigger>

                    <AccordionContent className="border-t border-border/60 pt-3 pb-4">
                      <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg border border-border/70 bg-muted/25 p-2.5">
                          <p className="text-[11px] text-muted-foreground">
                            Actor Email
                          </p>
                          <p className="mt-0.5 truncate font-medium text-foreground">
                            {row.actorEmail || "Automated Job / No User"}
                          </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-muted/25 p-2.5">
                          <p className="text-[11px] text-muted-foreground">
                            Entity Type &amp; Target ID
                          </p>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-foreground">
                              {row.entityType}: {row.entityId}
                            </span>
                            <CopyButton value={row.entityId} />
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-muted/25 p-2.5">
                          <p className="text-[11px] text-muted-foreground">
                            IP Address
                          </p>
                          <p className="mt-0.5 font-mono text-foreground">
                            {row.ipAddress || "—"}
                          </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-muted/25 p-2.5">
                          <p className="text-[11px] text-muted-foreground">
                            Audit Event ID
                          </p>
                          <p className="mt-0.5 truncate font-mono text-foreground">
                            {row.id}
                          </p>
                        </div>
                      </div>

                      {row.metadata && Object.keys(row.metadata).length > 0 ? (
                        <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
                          <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Captured Metadata Payload
                          </p>
                          <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap text-foreground">
                            {JSON.stringify(row.metadata, null, 2)}
                          </pre>
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-muted-foreground italic">
                          No additional metadata payload recorded for this
                          event.
                        </p>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          )}

          <div className="mt-4">
            <ServerPagination
              pathname="/audit"
              params={
                new URLSearchParams({
                  search: data.filters.search,
                  group: data.filters.actionGroup,
                  date: data.filters.date,
                })
              }
              pagination={{
                ...data.pagination,
                totalCount: data.pagination.total,
              }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
