"use client"

import { useSyncedField } from "@/hooks/use-synced-field"

import type { AnalyticsViewProps } from "@/lib/types/portal"

import { downloadAnalyticsExport } from "@/lib/api/jobs"

import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeIdentity } from "@/components/employee-identity"
import { AccordionListSkeleton } from "@/components/page-skeleton"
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
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { apiRequest } from "@/lib/api/client"
import { useQuery } from "@tanstack/react-query"
import {
  Award,
  BarChart3,
  Calendar,
  Clock,
  FileDown,
  FileSpreadsheet,
  FileText,
  MapPin,
  Users,
} from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import type { AppRole } from "@/lib/permissions"
import { formatDurationMinutes, formatEatTime } from "@/lib/timezone"

function useDirectory(
  userId: string,
  role: AppRole,
  kind: string,
  search: string,
  selected: string,
  supervisor: string
) {
  const [term, setTerm] = React.useState(search)
  React.useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 300)
    return () => clearTimeout(timer)
  }, [search])
  return useQuery({
    queryKey: [
      "analytics-directory",
      userId,
      role,
      kind,
      term,
      selected,
      supervisor,
    ],
    queryFn: ({ signal }) =>
      apiRequest<{
        items: Array<{ profileId: string; employeeCode: string; name: string }>
      }>(
        `/analytics/directory?${new URLSearchParams({ search: term, kind, selected, supervisor })}`,
        { signal }
      ),
    enabled:
      kind === "employees" ||
      role === "super_admin" ||
      role === "supervisor",
    staleTime: 30_000,
  })
}

export function AnalyticsView({
  userId,
  role,
  selectedSupervisorId,
  selectedEmployeeId,
  data,
}: AnalyticsViewProps) {
  const router = useRouter()
  const [isFiltering, startFilterTransition] = React.useTransition()
  const [period, setPeriod] = useSyncedField<"daily" | "weekly" | "monthly">(
    data.period
  )
  const [refDate, setRefDate] = useSyncedField(data.refDate)
  const [supervisorId, setSupervisorId] = useSyncedField(selectedSupervisorId)
  const [employeeId, setEmployeeId] = useSyncedField(selectedEmployeeId)
  const [exportingCsv, setExportingCsv] = React.useState(false)
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [supervisorSearch, setSupervisorSearch] = React.useState("")
  const employees = useDirectory(
    userId,
    role,
    "employees",
    employeeSearch,
    employeeId,
    supervisorId
  )
  const supervisors = useDirectory(
    userId,
    role,
    "supervisors",
    supervisorSearch,
    supervisorId,
    "all"
  )
  const employeeOptions = employees.data?.items ?? data.employees
  const supervisorOptions = supervisors.data?.items ?? data.supervisors

  const searchParams = useSearchParams()
  const [exportError, setExportError] = React.useState<string | null>(null)
  function paginate<T>(
    kind: "attendance" | "reports" | "grades",
    key: string,
    items: T[]
  ) {
    const state = data.pagination[kind]
    const navigate = (page: number, pageSize = state.pageSize) => {
      const params = new URLSearchParams(searchParams.toString())
      params.set(key, String(page))
      params.set("pageSize", String(pageSize))
      params.set("tab", kind)
      startFilterTransition(() =>
        router.push(`/analytics?${params}`, { scroll: false })
      )
    }
    return {
      ...state,
      pagedItems: items,
      setPage: (page: number) => navigate(page),
      setPageSize: (size: number) => navigate(1, size),
    }
  }
  const attPag = paginate("attendance", "attendancePage", data.attendanceLogs)
  const repPag = paginate("reports", "reportPage", data.dailyReports)
  const gradePag = paginate("grades", "gradePage", data.performanceGrades)

  function handleFilterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const params = new URLSearchParams()
    params.set("period", period)
    if (refDate) params.set("date", refDate)
    if (
      (role === "super_admin" || role === "supervisor") &&
      supervisorId !== "all"
    ) {
      params.set("supervisor", supervisorId)
    }
    if (employeeId !== "all") {
      params.set("employee", employeeId)
    }
    startFilterTransition(() => {
      router.push(`/analytics?${params.toString()}`)
    })
  }

  async function handleExportCsv() {
    setExportingCsv(true)
    try {
      setExportError(null)
      await downloadAnalyticsExport({
        period: data.period,
        date: data.refDate,
        supervisorId: selectedSupervisorId,
        employeeId: selectedEmployeeId,
      })
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Export failed. Please try again."
      )
    } finally {
      setExportingCsv(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Report Period &amp; Scope
            </CardTitle>
            <CardDescription>
              Range: {data.range.start} to {data.range.end} (EAT)
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void import("@/lib/exports/pdf")
                  .then(({ exportAnalyticsToPdf }) =>
                    exportAnalyticsToPdf(data)
                  )
                  .catch(() =>
                    setExportError(
                      "Unable to create the PDF. Please try again."
                    )
                  )
              }
            >
              <FileDown />
              <span>PDF (current pages)</span>
            </Button>
            <Button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
            >
              {exportingCsv ? <Spinner /> : <FileSpreadsheet />}
              <span>
                {exportingCsv ? "Preparing export…" : "Export full CSV"}
              </span>
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {exportError && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {exportError}
            </p>
          )}
          <form
            onSubmit={handleFilterSubmit}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <Field>
              <FieldLabel>Period</FieldLabel>
              <Select
                value={period}
                onValueChange={(v) => {
                  if (v === "daily" || v === "weekly" || v === "monthly")
                    setPeriod(v)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {period === "daily"
                      ? "Daily"
                      : period === "weekly"
                        ? "Weekly"
                        : "Monthly"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="ana-date">Reference Date</FieldLabel>
              <Input
                id="ana-date"
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
              />
            </Field>

            {(role === "super_admin" || role === "supervisor") && (
              <Field>
                <FieldLabel>Supervisor</FieldLabel>
                <Input
                  aria-label="Search supervisors"
                  placeholder="Find by name or code"
                  value={supervisorSearch}
                  onChange={(e) => setSupervisorSearch(e.target.value)}
                />
                <Select
                  value={supervisorId}
                  onValueChange={(v) => {
                    if (v) {
                      setSupervisorId(v)
                      setEmployeeId("all")
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {supervisorId === "all"
                        ? "All Supervisors"
                        : (supervisorOptions.find(
                            (s) => s.profileId === supervisorId
                          )?.name ?? "All Supervisors")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Supervisors</SelectItem>
                    {supervisorOptions.map((s) => (
                      <SelectItem key={s.profileId} value={s.profileId}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}

            <Field>
              <FieldLabel>Employee</FieldLabel>
              <Input
                aria-label="Search employees"
                placeholder="Find by name or code"
                value={employeeSearch}
                onChange={(e) => setEmployeeSearch(e.target.value)}
              />
              <Select
                value={employeeId}
                onValueChange={(v) => {
                  if (v) setEmployeeId(v)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {employeeId === "all"
                      ? "All Scoped Employees"
                      : (employeeOptions.find((e) => e.profileId === employeeId)
                          ?.name ?? "All Scoped Employees")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Scoped Employees</SelectItem>
                  {employeeOptions.map((e) => (
                    <SelectItem key={e.profileId} value={e.profileId}>
                      {e.name} ({e.employeeCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="flex items-end">
              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                disabled={isFiltering}
              >
                {isFiltering ? <Spinner /> : <BarChart3 />}
                <span>{isFiltering ? "Generating..." : "Generate Report"}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs uppercase">
              Attendance Logs
            </CardDescription>
            <Users className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">
              {data.summary.attendanceCount}
            </div>
            <p className="text-xs text-muted-foreground">
              {data.summary.lateCount} late arrivals across{" "}
              {data.summary.employeeCount} staff
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs uppercase">
              Hours Worked
            </CardDescription>
            <Clock className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">
              {formatDurationMinutes(data.summary.totalWorkedMinutes)}
            </div>
            <p className="text-xs text-muted-foreground">
              Verified check-in to check-out
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs uppercase">
              Daily Reports
            </CardDescription>
            <FileText className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">
              {data.summary.reportsCount}
            </div>
            <p className="text-xs text-muted-foreground">
              Submitted within selected range
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription className="text-xs uppercase">
              Avg Performance
            </CardDescription>
            <Award className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">
              {data.summary.avgScore} / 100
            </div>
            <p className="text-xs text-muted-foreground">
              Across {data.summary.gradesCount} evaluation(s)
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs
        defaultValue={searchParams.get("tab") || "attendance"}
        className="w-full space-y-4"
      >
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:grid-cols-3">
          <TabsTrigger value="attendance">
            Attendance ({data.summary.attendanceCount})
          </TabsTrigger>
          <TabsTrigger value="reports">
            Daily Reports ({data.summary.reportsCount})
          </TabsTrigger>
          <TabsTrigger value="grades">
            Performance Grades ({data.summary.gradesCount})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance">
          <Card className="shadow-xs">
            <CardContent className="space-y-4 pt-6">
              {isFiltering ? (
                <AccordionListSkeleton
                  rows={Math.min(attPag.pageSize, 10)}
                  badgeCount={3}
                  label="Loading attendance analytics"
                />
              ) : data.attendanceLogs.length === 0 ? (
                <Empty className="border border-border py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Clock />
                    </EmptyMedia>
                    <EmptyTitle>No Attendance Data</EmptyTitle>
                    <EmptyDescription>
                      No attendance logs recorded for this period.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <>
                  <Accordion
                    multiple
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    {attPag.pagedItems.map((row) => (
                      <AccordionItem key={row.id} value={row.id}>
                        <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                            <EmployeeIdentity
                              name={row.employeeName}
                              code={row.employeeCode}
                              subtitle={`${row.attendanceDate} · ${row.locationLabel}`}
                              href={
                                row.employeeId
                                  ? `/employees/${row.employeeId}`
                                  : undefined
                              }
                              insideButton
                              size="sm"
                              className="min-w-0 sm:max-w-md"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                              <Badge
                                variant={
                                  row.status === "present"
                                    ? "default"
                                    : "destructive"
                                }
                                className="capitalize"
                              >
                                {row.status}
                              </Badge>
                              <Badge variant="outline">
                                {formatDurationMinutes(row.workedMinutes)}
                              </Badge>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="pt-0 pb-3.5">
                          <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                            <div className="flex items-start gap-2">
                              <Calendar className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div>
                                <div className="text-muted-foreground">
                                  Date
                                </div>
                                <div className="font-mono font-medium text-foreground">
                                  {row.attendanceDate}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-start gap-2">
                              <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div>
                                <div className="text-muted-foreground">
                                  Check-In / Out (EAT)
                                </div>
                                <div className="font-medium text-foreground">
                                  {formatEatTime(row.checkInAt)} –{" "}
                                  {formatEatTime(row.checkOutAt)}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-start gap-2">
                              <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                              <div className="min-w-0">
                                <div className="text-muted-foreground">
                                  Location
                                </div>
                                <div className="font-medium break-words text-foreground">
                                  {row.locationLabel}
                                </div>
                              </div>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>

                  <BackendPagination
                    page={attPag.page}
                    pageSize={attPag.pageSize}
                    totalPages={attPag.totalPages}
                    isPending={isFiltering}
                    onPageChange={attPag.setPage}
                    onPageSizeChange={attPag.setPageSize}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reports">
          <Card className="shadow-xs">
            <CardContent className="space-y-4 pt-6">
              {isFiltering ? (
                <AccordionListSkeleton
                  rows={Math.min(repPag.pageSize, 10)}
                  badgeCount={2}
                  label="Loading daily reports analytics"
                />
              ) : data.dailyReports.length === 0 ? (
                <Empty className="border border-border py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <FileText />
                    </EmptyMedia>
                    <EmptyTitle>No Daily Reports</EmptyTitle>
                    <EmptyDescription>
                      No daily reports found for this period.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <>
                  <Accordion
                    multiple
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    {repPag.pagedItems.map((rep) => (
                      <AccordionItem key={rep.id} value={rep.id}>
                        <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                            <EmployeeIdentity
                              name={rep.employeeName}
                              code={rep.employeeCode}
                              subtitle={`${rep.reportDate} · ${rep.morningWorkLocation ?? "No location"}`}
                              href={
                                rep.employeeId
                                  ? `/employees/${rep.employeeId}`
                                  : undefined
                              }
                              insideButton
                              size="sm"
                              className="min-w-0 sm:max-w-md"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                              <Badge variant="outline">{rep.status}</Badge>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="pt-0 pb-3.5">
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="rounded-lg border border-border bg-background p-3 text-xs">
                              <div className="font-semibold tracking-wider text-muted-foreground uppercase">
                                Planned Activities
                              </div>
                              <p className="mt-1.5 whitespace-pre-wrap text-foreground">
                                {rep.plannedActivities ?? "—"}
                              </p>
                            </div>
                            <div className="rounded-lg border border-border bg-background p-3 text-xs">
                              <div className="font-semibold tracking-wider text-muted-foreground uppercase">
                                Completed Activities
                              </div>
                              <p className="mt-1.5 whitespace-pre-wrap text-foreground">
                                {rep.completedActivities ?? "—"}
                              </p>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>

                  <BackendPagination
                    page={repPag.page}
                    pageSize={repPag.pageSize}
                    totalPages={repPag.totalPages}
                    isPending={isFiltering}
                    onPageChange={repPag.setPage}
                    onPageSizeChange={repPag.setPageSize}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="grades">
          <Card className="shadow-xs">
            <CardContent className="space-y-4 pt-6">
              {isFiltering ? (
                <AccordionListSkeleton
                  rows={Math.min(gradePag.pageSize, 10)}
                  badgeCount={3}
                  label="Loading performance grade analytics"
                />
              ) : data.performanceGrades.length === 0 ? (
                <Empty className="border border-border py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Award />
                    </EmptyMedia>
                    <EmptyTitle>No Evaluations</EmptyTitle>
                    <EmptyDescription>
                      No performance grades submitted for this period.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <>
                  <Accordion
                    multiple
                    className="overflow-hidden rounded-xl border border-border bg-card"
                  >
                    {gradePag.pagedItems.map((g) => (
                      <AccordionItem key={g.id} value={g.id}>
                        <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                            <EmployeeIdentity
                              name={g.employeeName}
                              code={g.employeeCode}
                              subtitle={`${g.evaluationDate} · ${g.taskCompletionScore}/${g.workQualityScore}/${g.timelyReportingScore}/${g.productivityScore}/${g.disciplineTeamworkScore}`}
                              href={
                                g.employeeId
                                  ? `/employees/${g.employeeId}`
                                  : undefined
                              }
                              insideButton
                              size="sm"
                              className="min-w-0 sm:max-w-md"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                              <Badge variant="outline">
                                {g.totalScore}/100
                              </Badge>
                              <Badge
                                variant={
                                  g.letterGrade === "F"
                                    ? "destructive"
                                    : "default"
                                }
                              >
                                {g.isAutoCalculated
                                  ? "Provisional · "
                                  : "Reviewed · "}
                                {g.letterGrade}
                              </Badge>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="pt-0 pb-3.5">
                          <div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                              <div>
                                <div className="text-muted-foreground">
                                  Tasks (/40)
                                </div>
                                <div className="font-mono font-medium">
                                  {g.taskCompletionScore}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted-foreground">
                                  Quality (/25)
                                </div>
                                <div className="font-mono font-medium">
                                  {g.workQualityScore}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted-foreground">
                                  Timely (/15)
                                </div>
                                <div className="font-mono font-medium">
                                  {g.timelyReportingScore}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted-foreground">
                                  Productive (/10)
                                </div>
                                <div className="font-mono font-medium">
                                  {g.productivityScore}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted-foreground">
                                  Discipline (/10)
                                </div>
                                <div className="font-mono font-medium">
                                  {g.disciplineTeamworkScore}
                                </div>
                              </div>
                            </div>
                            {g.remarks && (
                              <div className="border-t border-border/60 pt-2 text-muted-foreground">
                                Remarks: {g.remarks}
                              </div>
                            )}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>

                  <BackendPagination
                    page={gradePag.page}
                    pageSize={gradePag.pageSize}
                    totalPages={gradePag.totalPages}
                    isPending={isFiltering}
                    onPageChange={gradePag.setPage}
                    onPageSizeChange={gradePag.setPageSize}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
