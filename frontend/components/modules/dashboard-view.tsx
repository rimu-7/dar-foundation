import "server-only"

import type { DashboardData } from "@/lib/types/portal"

import { EmployeeIdentity } from "@/components/employee-identity"
import {
  DashboardExecutiveCharts,
  EmployeePersonalCharts,
} from "@/components/modules/dashboard-charts"
import { ServerPagination } from "@/components/server-pagination"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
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
import type { AppRole } from "@/lib/permissions"
import { formatDurationMinutes, formatEatTime } from "@/lib/timezone"
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  LogOut,
  MapPin,
  MapPinCheck,
  Pencil,
  Search,
  Trophy,
  Undo2,
  UserCheck,
  Users,
  UserX,
  X,
} from "lucide-react"
import Link from "next/link"
import * as React from "react"

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "primary",
  badge,
}: {
  label: string
  value: number | string
  hint: string
  icon: React.ComponentType<{ className?: string }>
  accent?: "primary" | "emerald" | "amber" | "rose" | "blue" | "violet"
  badge?: string
}) {
  const accentStyles: Record<
    NonNullable<typeof accent>,
    { iconBox: string; bar: string }
  > = {
    primary: {
      iconBox: "bg-primary/10 text-primary",
      bar: "bg-primary/70",
    },
    emerald: {
      iconBox: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      bar: "bg-emerald-500/80",
    },
    amber: {
      iconBox: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
      bar: "bg-amber-500/80",
    },
    rose: {
      iconBox: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
      bar: "bg-rose-500/80",
    },
    blue: {
      iconBox: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
      bar: "bg-blue-500/80",
    },
    violet: {
      iconBox: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
      bar: "bg-violet-500/80",
    },
  }
  const style = accentStyles[accent]

  return (
    <Card className="relative overflow-hidden border-border/80 shadow-xs transition-all hover:border-border hover:shadow-sm">
      <div className={`absolute inset-x-0 top-0 h-0.5 ${style.bar}`} />
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardDescription className="text-[11px] font-semibold tracking-wider uppercase">
          {label}
        </CardDescription>
        <div
          className={`flex size-8 items-center justify-center rounded-lg ${style.iconBox}`}
        >
          <Icon className="size-4" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-bold tracking-tight tabular-nums">
            {value}
          </div>
          {badge && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}

function AttendanceBadge({ status }: { status: string }) {
  if (status === "present") return <Badge variant="default">Present</Badge>
  if (status === "late") return <Badge variant="destructive">Late</Badge>
  return <Badge variant="outline">Absent</Badge>
}

function ReportBadge({ status }: { status: string }) {
  if (status === "graded") return <Badge variant="default">Graded</Badge>
  if (status === "completed")
    return <Badge variant="secondary">Completed</Badge>
  if (status === "morning_submitted")
    return <Badge variant="outline">Morning Submitted</Badge>
  return <Badge variant="outline">Pending</Badge>
}

export function DashboardView({
  role,
  isAdminViewer = role === "super_admin",
  shiftSummary,
  data,
}: {
  role: AppRole
  isAdminViewer?: boolean
  shiftSummary: string
  data: DashboardData
}) {
  const filteredRows = data.dailyBoard
  const boardPag = {
    ...data.pagination,
    pagedItems: data.dailyBoard,
    rangeStart: data.pagination.totalCount
      ? (data.pagination.page - 1) * data.pagination.pageSize + 1
      : 0,
    rangeEnd: Math.min(
      data.pagination.page * data.pagination.pageSize,
      data.pagination.totalCount
    ),
  }

  if (role === "employee") {
    const att = data.personalSummary.todayAttendance
    const rep = data.personalSummary.todayReport
    const grade = data.personalSummary.todayGrade

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiCard
            label="Month Attendance"
            value={`${data.personalSummary.monthDaysPresent} days`}
            hint="Days checked in this month (EAT)"
            icon={MapPinCheck}
            accent="emerald"
          />
          <KpiCard
            label="On-Time Rate"
            value={`${data.personalSummary.monthOnTimeRate}%`}
            hint={`Shift: ${shiftSummary}`}
            icon={Clock}
            accent="blue"
          />
          <KpiCard
            label="Latest Grade"
            value={
              data.personalSummary.latestGrade
                ? `${data.personalSummary.latestGrade} (${data.personalSummary.latestScore}/100)`
                : "—"
            }
            hint={
              data.personalSummary.latestGradeIsProvisional
                ? "Provisional score · awaiting supervisor review"
                : grade?.remarks || "Reviewed by your supervisor"
            }
            icon={Award}
            accent="violet"
          />
          <KpiCard
            label={
              data.personalSummary.latestFinalizedLabel
                ? `Employee of ${data.personalSummary.latestFinalizedLabel}`
                : "Employee of the Month"
            }
            value={
              data.personalSummary.latestChampionName
                ? `${data.personalSummary.latestChampionName}${
                    data.personalSummary.latestChampionGrade
                      ? ` (${data.personalSummary.latestChampionGrade})`
                      : ""
                  }`
                : "Cooking"
            }
            hint="Month-end winner · View Hall of Fame in Rankings"
            icon={Trophy}
            accent="amber"
          />
        </div>

        <EmployeePersonalCharts data={data} />

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Today&apos;s Attendance ({data.todayEat})</span>
                <AttendanceBadge
                  status={att?.checkInAt ? att.status : "absent"}
                />
              </CardTitle>
              <CardDescription>
                Assigned schedule: {shiftSummary}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Morning Check-In
                  </div>
                  <div className="mt-1 font-medium">
                    {att?.checkInAt ? formatEatTime(att.checkInAt) : "Not yet"}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Evening Check-Out
                  </div>
                  <div className="mt-1 font-medium">
                    {att?.checkOutAt
                      ? formatEatTime(att.checkOutAt)
                      : "Not yet"}
                  </div>
                </div>
              </div>
              {att?.workedMinutes ? (
                <p className="text-xs text-muted-foreground">
                  Total worked today: {formatDurationMinutes(att.workedMinutes)}
                </p>
              ) : null}
              <Button
                render={<Link href="/attendance" />}
                nativeButton={false}
                className="w-full"
              >
                <span>
                  {!att?.checkInAt
                    ? "Go to Morning Check-In"
                    : !att.checkOutAt
                      ? "Complete Evening Check-Out"
                      : "View Attendance History"}
                </span>
                <ArrowRight />
              </Button>
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Today&apos;s Daily Report</span>
                <ReportBadge status={rep?.status ?? "pending"} />
              </CardTitle>
              <CardDescription>
                Submit your morning plan and evening completion summary
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Morning Plan
                  </div>
                  <div className="mt-1 font-medium">
                    {rep?.morningSubmittedAt
                      ? formatEatTime(rep.morningSubmittedAt)
                      : "Pending"}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground">
                    Evening Report
                  </div>
                  <div className="mt-1 font-medium">
                    {rep?.eveningSubmittedAt
                      ? formatEatTime(rep.eveningSubmittedAt)
                      : "Pending"}
                  </div>
                </div>
              </div>
              <Button
                render={<Link href="/reports/daily" />}
                nativeButton={false}
                variant="outline"
                className="w-full"
              >
                <FileText />
                <span>Open Daily Reporting</span>
                <ArrowRight />
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  const totalStaff = Math.max(1, data.kpis.totalEmployees)
  const presentPct = Math.round((data.kpis.presentToday / totalStaff) * 100)
  const checkedOutPct =
    data.kpis.presentToday > 0
      ? Math.round((data.kpis.checkedOutToday / data.kpis.presentToday) * 100)
      : 0

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
        <KpiCard
          label="Total Employees"
          value={data.kpis.totalEmployees}
          hint={role === "supervisor" ? "Assigned team" : "Active staff"}
          icon={Users}
          accent="primary"
        />
        <KpiCard
          label="Present Today"
          value={data.kpis.presentToday}
          badge={`${presentPct}%`}
          hint="On-time + late check-ins"
          icon={UserCheck}
          accent="emerald"
        />
        <KpiCard
          label="Absent Today"
          value={data.kpis.absentToday}
          hint="Scheduled without check-in"
          icon={UserX}
          accent="rose"
        />
        <KpiCard
          label="Late Arrivals"
          value={data.kpis.lateArrivals}
          hint="Past grace period"
          icon={Clock}
          accent="amber"
        />
        <KpiCard
          label="Checked-Out"
          value={data.kpis.checkedOutToday}
          badge={`${checkedOutPct}%`}
          hint="Completed evening sign-out"
          icon={LogOut}
          accent="blue"
        />
        <KpiCard
          label="Pending Reports"
          value={data.kpis.pendingReports}
          hint={`${data.kpis.awaitingGrading} awaiting grading`}
          icon={FileText}
          accent="violet"
        />
      </div>

      <DashboardExecutiveCharts data={data} />

      <div className="grid gap-6 xl:grid-cols-[1.45fr_0.55fr]">
        <Card className="overflow-hidden border-border/80 shadow-xs">
          <CardHeader className="gap-4 border-b border-border/60 bg-muted/20 pb-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold">
                  Today&apos;s Attendance &amp; Report Status ({data.todayEat})
                </CardTitle>
                <CardDescription className="text-xs">
                  Live EAT status across{" "}
                  {role === "supervisor" && !isAdminViewer
                    ? "your direct reports"
                    : "all active employees"}
                </CardDescription>
              </div>
              <form
                action="/dashboard"
                className="flex w-full items-center gap-2 sm:w-auto"
              >
                <input
                  type="hidden"
                  name="status"
                  value={data.filters.status || "all"}
                />
                <div className="relative flex-1 sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    name="search"
                    defaultValue={data.filters.search}
                    placeholder="Search name or DCF ID..."
                    className="h-9 w-full rounded-lg border border-input bg-background pr-3 pl-8.5 text-sm text-foreground shadow-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <Button type="submit" size="sm">
                  Search
                </Button>
                {(data.filters.search || data.filters.status !== "all") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    nativeButton={false}
                    render={<Link href="/dashboard" />}
                  >
                    <X className="size-3.5" />
                    <span>Clear</span>
                  </Button>
                )}
              </form>
            </div>

            {/* Instant Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All Staff"],
                  ["present", "Present"],
                  ["late", "Late"],
                  ["absent", "Absent"],
                  ["pending_report", "Pending Reports"],
                ] as const
              ).map(([key, label]) => {
                const isSelected = (data.filters.status || "all") === key
                const params = new URLSearchParams()
                if (data.filters.search) params.set("search", data.filters.search)
                if (key !== "all") params.set("status", key)
                const href = params.toString()
                  ? `/dashboard?${params.toString()}`
                  : "/dashboard"
                return (
                  <Link
                    key={key}
                    href={href}
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    {label}
                  </Link>
                )
              })}
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {filteredRows.length === 0 ? (
              <Empty className="border border-border py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Users />
                  </EmptyMedia>
                  <EmptyTitle>No Matching Employees</EmptyTitle>
                  <EmptyDescription>
                    Adjust your search or status filter, or register staff in
                    Employees.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <div className="text-xs text-muted-foreground">
                  Showing{" "}
                  <strong className="text-foreground">
                    {boardPag.rangeStart}–{boardPag.rangeEnd}
                  </strong>{" "}
                  of{" "}
                  <strong className="text-foreground">
                    {boardPag.totalCount}
                  </strong>{" "}
                  staff member(s)
                </div>

                <Accordion
                  multiple
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  {boardPag.pagedItems.map((row) => (
                    <AccordionItem key={row.profileId} value={row.profileId}>
                      <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                          <EmployeeIdentity
                            name={row.name}
                            image={row.image}
                            code={row.employeeCode}
                            subtitle={row.jobTitle}
                            href={`/employees/${row.profileId}`}
                            insideButton
                            size="sm"
                            className="min-w-0 sm:max-w-xs"
                          />

                          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            <AttendanceBadge status={row.attendanceStatus} />
                            <ReportBadge status={row.reportStatus} />
                            {row.totalScore !== null ? (
                              <Badge variant="default">
                                {row.letterGrade} ({row.totalScore})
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
                        <div className="space-y-3 border-t border-border/70 pt-3 text-xs">
                          <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 sm:grid-cols-3">
                            <div className="flex items-start gap-2">
                              <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div>
                                <div className="text-muted-foreground">
                                  Check-In / Out (EAT)
                                </div>
                                <div className="font-medium text-foreground">
                                  In: {formatEatTime(row.checkInAt)} · Out:{" "}
                                  {formatEatTime(row.checkOutAt)}
                                </div>
                                {row.lateMinutes > 0 && (
                                  <div className="text-[11px] text-destructive">
                                    +{row.lateMinutes}m late
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div className="min-w-0">
                                <div className="text-muted-foreground">
                                  Location
                                </div>
                                <div className="font-medium break-words text-foreground">
                                  {row.morningWorkLocation ||
                                    row.locationLabel ||
                                    "—"}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <UserCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div className="min-w-0">
                                <div className="text-muted-foreground">
                                  Supervisor &amp; Shift
                                </div>
                                <div className="truncate font-medium text-foreground">
                                  {row.supervisorName} · {row.shiftName}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap justify-end gap-2">
                            {isAdminViewer && row.checkInAt && (
                              <Button
                                size="sm"
                                variant="outline"
                                nativeButton={false}
                                render={
                                  <Link
                                    href={`/attendance?date=${data.todayEat}&search=${encodeURIComponent(row.employeeCode)}`}
                                    className="no-underline!"
                                  />
                                }
                              >
                                {row.checkOutAt ? <Undo2 /> : <Pencil />}
                                <span>
                                  {row.checkOutAt
                                    ? "Fix / Reopen Check-Out"
                                    : "Manage Attendance"}
                                </span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/grading?date=${data.todayEat}&employee=${row.profileId}`}
                                  className="no-underline!"
                                />
                              }
                            >
                              <Award />
                              <span>Grade Deliverable</span>
                            </Button>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>

                <ServerPagination
                  pathname="/dashboard"
                  params={new URLSearchParams(data.filters)}
                  pagination={data.pagination}
                />
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>
                  {role === "supervisor"
                    ? "Your Team Top Performers (Month)"
                    : "Top Performers (Month)"}
                </span>
                <Trophy className="size-4 text-primary" />
              </CardTitle>
              <CardDescription>
                {role === "supervisor"
                  ? "Highest monthly rubric scores under your supervision"
                  : "Highest monthly average rubric scores"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.topPerformers.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No evaluations recorded for your scope this month yet.
                </p>
              ) : (
                data.topPerformers.map((item, index) => (
                  <div
                    key={item.employeeId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 font-mono text-xs font-bold text-primary">
                        #{index + 1}
                      </span>
                      <EmployeeIdentity
                        name={item.name}
                        image={item.image}
                        code={item.employeeCode}
                        subtitle={`${item.count} evals`}
                        href={`/employees/${item.employeeId}`}
                        size="xs"
                      />
                    </div>
                    <Badge variant="default" className="shrink-0">
                      {item.avgLetterGrade} ({item.avgScore})
                    </Badge>
                  </div>
                ))
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                nativeButton={false}
                render={<Link href="/rankings" />}
              >
                <span>
                  {role === "super_admin" || role === "supervisor"
                    ? "View Full Leaderboard & 30-Day Shelf"
                    : "View Team Rankings & 30-Day Shelf"}
                </span>
                <ArrowRight />
              </Button>
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Attention Needed</span>
                <CheckCircle2 className="size-4 text-muted-foreground" />
              </CardTitle>
              <CardDescription>
                Employees averaging below 70/100 this month
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.attentionNeeded.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No staff currently below the 70-point threshold.
                </p>
              ) : (
                data.attentionNeeded.map((item) => (
                  <Link
                    key={item.employeeId}
                    href={`/employees/${item.employeeId}`}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted/40"
                  >
                    <div>
                      <div className="text-sm font-medium text-foreground hover:text-primary hover:underline">
                        {item.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.employeeCode}
                      </div>
                    </div>
                    <Badge variant="destructive">
                      {item.avgLetterGrade} ({item.avgScore})
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
