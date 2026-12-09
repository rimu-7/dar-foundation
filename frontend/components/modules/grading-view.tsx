"use client"

import { useSyncedField } from "@/hooks/use-synced-field"

import type { GradingData, GradingItem } from "@/lib/types/portal"

import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeIdentity } from "@/components/employee-identity"
import { AttachmentGallery } from "@/components/field-attachments"
import { AccordionListSkeleton } from "@/components/page-skeleton"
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
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useServerPagination } from "@/hooks/use-server-pagination"
import { useUrlFilters } from "@/hooks/use-url-filters"
import {
  recalculateDayAutoGrades,
  resetToAutoGrade,
  submitPerformanceGrade,
} from "@/lib/api/grading"
import {
  computeLetterGrade,
  formatDurationMinutes,
  formatEatTime,
} from "@/lib/timezone"
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

export function GradingView({
  initialEmployeeId,
  data,
  rowHeaders,
}: {
  initialEmployeeId?: string
  rowHeaders: Record<string, React.ReactNode>
  data: GradingData
}) {
  const router = useRouter()
  const [isPending, startTransition] = React.useTransition()
  const [isAutoCalculating, startAutoTransition] = React.useTransition()
  const [isNavigating, startNavTransition] = React.useTransition()
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)
  const [selectedDate, setSelectedDate] = useSyncedField(data.evaluationDate)
  const { values: filters, setFilter } = useUrlFilters({
    search: data.filters.search,
    mode: data.filters.mode,
  })
  const search = filters.search,
    modeFilter = filters.mode
  const setSearch = (value: string) => setFilter("search", value)
  const setModeFilter = (value: string) => setFilter("mode", value)
  const {
    page,
    pageSize,
    totalCount,
    totalPages,
    pagedItems,
    rangeStart,
    rangeEnd,
    setPage,
    setPageSize,
  } = useServerPagination(data.items, data.pagination)

  const initialTarget = initialEmployeeId
    ? (data.items.find((i) => i.employeeId === initialEmployeeId) ?? null)
    : null

  const [activeItem, setActiveItem] = React.useState<GradingItem | null>(
    initialTarget
  )
  const [taskCompletion, setTaskCompletion] = React.useState(
    initialTarget?.grade?.taskCompletionScore ??
      initialTarget?.autoSuggested.taskCompletionScore ??
      32
  )
  const [workQuality, setWorkQuality] = React.useState(
    initialTarget?.grade?.workQualityScore ??
      initialTarget?.autoSuggested.workQualityScore ??
      20
  )
  const [timelyReporting, setTimelyReporting] = React.useState(
    initialTarget?.grade?.timelyReportingScore ??
      initialTarget?.autoSuggested.timelyReportingScore ??
      12
  )
  const [productivity, setProductivity] = React.useState(
    initialTarget?.grade?.productivityScore ??
      initialTarget?.autoSuggested.productivityScore ??
      8
  )
  const [disciplineTeamwork, setDisciplineTeamwork] = React.useState(
    initialTarget?.grade?.disciplineTeamworkScore ??
      initialTarget?.autoSuggested.disciplineTeamworkScore ??
      8
  )
  const [remarks, setRemarks] = React.useState(
    initialTarget?.grade?.remarks ?? ""
  )

  function openGradingModal(item: GradingItem) {
    const source = item.grade ?? item.autoSuggested
    setActiveItem(item)
    setTaskCompletion(source.taskCompletionScore)
    setWorkQuality(source.workQualityScore)
    setTimelyReporting(source.timelyReportingScore)
    setProductivity(source.productivityScore)
    setDisciplineTeamwork(source.disciplineTeamworkScore)
    setRemarks(
      item.grade?.remarks ?? `Auto-calculated: ${item.autoSuggested.summary}`
    )
  }

  function handleAutoRecalculateAll() {
    setFeedback(null)
    startAutoTransition(async () => {
      const res = await recalculateDayAutoGrades({
        evaluationDate: data.evaluationDate,
      })
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Auto-calculation failed",
          text: res.error,
        })
        return
      }
      if (res.job) {
        setFeedback({
          type: "success",
          title: "Automatic grading queued",
          text: "Processing in the background. You can continue working and check progress above.",
        })
        return
      }
      setFeedback({
        type: "success",
        title: "Automatic grades synchronized",
        text: `Updated ${res.data.updatedCount} automatic grade(s) from attendance & report activity (${res.data.skippedManualCount} manual admin/supervisor override(s) preserved).`,
      })
    })
  }

  function handleResetSingleToAuto() {
    if (!activeItem) return
    setFeedback(null)
    startTransition(async () => {
      const res = await resetToAutoGrade({
        employeeId: activeItem.employeeId,
        evaluationDate: data.evaluationDate,
      })
      if (!res.success) {
        setFeedback({ type: "error", title: "Reset failed", text: res.error })
        return
      }
      setActiveItem(null)
      setFeedback({
        type: "success",
        title: `Reverted to automatic grade (${res.data.letterGrade} · ${res.data.totalScore}/100)`,
        text: `${activeItem.name}'s score on ${data.evaluationDate} is now managed automatically again.`,
      })
    })
  }

  const liveTotal =
    Number(taskCompletion || 0) +
    Number(workQuality || 0) +
    Number(timelyReporting || 0) +
    Number(productivity || 0) +
    Number(disciplineTeamwork || 0)
  const liveGrade = computeLetterGrade(liveTotal)

  function handleDateChange(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    startNavTransition(() => {
      router.push(`/grading?date=${selectedDate}`)
    })
  }

  function handleSubmitGrade(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!activeItem) return
    setFeedback(null)

    startTransition(async () => {
      const res = await submitPerformanceGrade({
        employeeId: activeItem.employeeId,
        evaluationDate: data.evaluationDate,
        taskCompletionScore: Number(taskCompletion),
        workQualityScore: Number(workQuality),
        timelyReportingScore: Number(timelyReporting),
        productivityScore: Number(productivity),
        disciplineTeamworkScore: Number(disciplineTeamwork),
        remarks,
      })

      if (!res.success) {
        setFeedback({ type: "error", title: "Grading error", text: res.error })
        return
      }

      setActiveItem(null)
      setFeedback({
        type: "success",
        title: `Evaluation saved (${res.data.letterGrade} · ${res.data.totalScore}/100)`,
        text: `Performance score for ${activeItem.name} on ${data.evaluationDate} has been recorded.`,
      })
    })
  }

  return (
    <div className="space-y-6">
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

      <Card className="shadow-xs">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              100-Point Performance Evaluation ({data.evaluationDate})
            </CardTitle>
            <CardDescription>
              Automatic scores are provisional. Supervisors assess work quality
              and review scores before they count toward finalized rankings.
            </CardDescription>
          </div>
          <form
            onSubmit={handleDateChange}
            className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          >
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full flex-1 sm:w-40 sm:flex-none"
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={isNavigating}
            >
              {isNavigating && <Spinner />}
              <span>{isNavigating ? "Loading..." : "Load Date"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isAutoCalculating || isNavigating}
              onClick={handleAutoRecalculateAll}
            >
              {isAutoCalculating ? <Spinner /> : <Sparkles />}
              <span>
                {isAutoCalculating ? "Calculating..." : "Auto-Calculate All"}
              </span>
            </Button>
          </form>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <InputGroup className="w-full bg-background">
                <InputGroupAddon align="inline-start">
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search staff name, DCF ID, title..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                  }}
                />
              </InputGroup>

              <Select
                value={modeFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setModeFilter(v as typeof modeFilter)
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {modeFilter === "all"
                      ? "All Score Modes"
                      : modeFilter === "auto"
                        ? "Provisional Only"
                        : modeFilter === "override"
                          ? "Supervisor Reviewed Only"
                          : "Pending / Ungraded"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Score Modes</SelectItem>
                  <SelectItem value="auto">Provisional Only</SelectItem>
                  <SelectItem value="override">
                    Supervisor Reviewed Only
                  </SelectItem>
                  <SelectItem value="ungraded">Pending / Ungraded</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Showing{" "}
                <strong className="text-foreground">
                  {rangeStart}–{rangeEnd}
                </strong>{" "}
                of <strong className="text-foreground">{totalCount}</strong>{" "}
                evaluable staff
                {totalCount !== data.items.length
                  ? ` (${data.items.length} total)`
                  : ""}
              </span>
              {(search.trim().length > 0 || modeFilter !== "all") && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setSearch("")
                    setModeFilter("all")
                  }}
                >
                  <RotateCcw />
                  <span>Clear Filters</span>
                </Button>
              )}
            </div>
          </div>

          {isNavigating || isAutoCalculating ? (
            <AccordionListSkeleton
              rows={Math.min(pageSize, 10)}
              badgeCount={4}
              label="Loading evaluation queue"
            />
          ) : pagedItems.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Users />
                </EmptyMedia>
                <EmptyTitle>No Evaluable Employees</EmptyTitle>
                <EmptyDescription>
                  No active staff members matched your evaluation filter.
                </EmptyDescription>
              </EmptyHeader>
              {(search.trim().length > 0 || modeFilter !== "all") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("")
                    setModeFilter("all")
                  }}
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
              {pagedItems.map((item) => {
                const displayGrade = item.grade ?? {
                  ...item.autoSuggested,
                  isAutoCalculated: true,
                  remarks: item.autoSuggested.summary,
                }
                return (
                  <AccordionItem key={item.employeeId} value={item.employeeId}>
                    <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                      {rowHeaders[item.employeeId]}
                    </AccordionTrigger>

                    <AccordionContent className="pt-0 pb-4">
                      <div className="space-y-4 border-t border-border/70 pt-3.5 text-xs sm:text-sm">
                        <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                          <div className="flex items-start gap-2">
                            <UserCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Supervisor
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {item.supervisorName}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Attendance ({data.evaluationDate})
                              </div>
                              <div className="font-medium text-foreground">
                                {item.attendance
                                  ? `In ${formatEatTime(item.attendance.checkInAt)} · ${formatDurationMinutes(item.attendance.workedMinutes)}`
                                  : "No check-in recorded"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Work Location
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {item.report?.morningWorkLocation ??
                                  item.attendance?.location ??
                                  "—"}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="rounded-lg border border-border bg-background p-3">
                            <div className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                              Rubric Breakdown ({displayGrade.totalScore}/100 ·{" "}
                              {displayGrade.letterGrade})
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                  Tasks
                                </span>
                                <span className="font-mono font-medium">
                                  {displayGrade.taskCompletionScore}/40
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                  Quality
                                </span>
                                <span className="font-mono font-medium">
                                  {displayGrade.workQualityScore}/25
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                  Timeliness
                                </span>
                                <span className="font-mono font-medium">
                                  {displayGrade.timelyReportingScore}/15
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                  Productivity
                                </span>
                                <span className="font-mono font-medium">
                                  {displayGrade.productivityScore}/10
                                </span>
                              </div>
                              <div className="col-span-2 flex justify-between border-t border-border/60 pt-1">
                                <span className="text-muted-foreground">
                                  Discipline &amp; Teamwork
                                </span>
                                <span className="font-mono font-medium">
                                  {displayGrade.disciplineTeamworkScore}/10
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-lg border border-border bg-background p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                              <FileText className="size-3.5 text-primary" />
                              <span>Daily Report Summary</span>
                            </div>
                            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-foreground">
                              {item.report?.completedActivities ??
                                item.report?.plannedActivities ??
                                "No morning or evening report submitted for this date."}
                            </p>
                            {displayGrade.remarks && (
                              <p className="mt-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                                Remarks: {displayGrade.remarks}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex justify-end pt-1">
                          <Button
                            size="sm"
                            variant={item.grade ? "outline" : "default"}
                            onClick={() => openGradingModal(item)}
                          >
                            <Award />
                            <span>
                              {item.grade
                                ? "Inspect / Override Grade"
                                : "Grade / Override"}
                            </span>
                          </Button>
                        </div>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          )}

          {data.items.length > 0 && (
            <BackendPagination
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              isPending={isNavigating || isAutoCalculating}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(activeItem)}
        onOpenChange={(open) => {
          if (!open) setActiveItem(null)
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {activeItem && (
            <DialogHeader>
              <EmployeeIdentity
                name={activeItem.name}
                image={activeItem.image}
                code={activeItem.employeeCode}
                subtitle={activeItem.jobTitle}
                href={`/employees/${activeItem.employeeId}`}
                size="md"
              />
              <DialogTitle className="sr-only">
                Evaluate {activeItem.name} ({activeItem.employeeCode})
              </DialogTitle>
              <DialogDescription>
                Date: {data.evaluationDate} (EAT) · Auto Estimate:{" "}
                {activeItem.autoSuggested.totalScore}/100 (
                {activeItem.autoSuggested.letterGrade}). Saving manually marks
                this score as an Admin/Supervisor override.
              </DialogDescription>
            </DialogHeader>
          )}

          {activeItem && (
            <div className="grid gap-6 md:grid-cols-2">
              {/* Context panel */}
              <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4 text-sm">
                <div>
                  <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Attendance Context
                  </div>
                  {activeItem.attendance ? (
                    <div className="mt-2 space-y-1 text-xs">
                      <div>
                        Status:{" "}
                        <strong className="uppercase">
                          {activeItem.attendance.status}
                        </strong>{" "}
                        {activeItem.attendance.lateMinutes > 0
                          ? `(+${activeItem.attendance.lateMinutes}m late)`
                          : ""}
                      </div>
                      <div>
                        Check-In:{" "}
                        {formatEatTime(activeItem.attendance.checkInAt)} ·
                        Check-Out:{" "}
                        {formatEatTime(activeItem.attendance.checkOutAt)}
                      </div>
                      <div>
                        Duration:{" "}
                        {formatDurationMinutes(
                          activeItem.attendance.workedMinutes
                        )}
                      </div>
                      <div className="text-muted-foreground">
                        Location: {activeItem.attendance.location}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">
                      No attendance check-in recorded for this date.
                    </p>
                  )}
                </div>

                <Separator />

                <div>
                  <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Morning Plan
                  </div>
                  <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">
                    {activeItem.report?.plannedActivities ??
                      "No morning plan submitted."}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Evening Completed Activities
                  </div>
                  <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">
                    {activeItem.report?.completedActivities ??
                      "No evening completion report submitted."}
                  </p>
                </div>

                {activeItem.report?.pendingActivities && (
                  <div>
                    <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Pending &amp; Challenges
                    </div>
                    <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">
                      {activeItem.report.pendingActivities}
                      {activeItem.report.challengesAndComments
                        ? `\n\nChallenges: ${activeItem.report.challengesAndComments}`
                        : ""}
                    </p>
                  </div>
                )}

                {activeItem.report?.attachmentUrls &&
                  activeItem.report.attachmentUrls.length > 0 && (
                    <AttachmentGallery
                      urls={activeItem.report.attachmentUrls}
                      title="Field Proof Photos"
                      compact
                    />
                  )}
              </div>

              {/* 100-Point Rubric Form */}
              <form onSubmit={handleSubmitGrade}>
                <FieldGroup className="gap-3.5">
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground uppercase">
                        Live Total Score
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold">
                          {liveTotal} / 100
                        </span>
                        <Badge
                          variant={
                            liveGrade === "F" ? "destructive" : "default"
                          }
                        >
                          Grade {liveGrade}
                        </Badge>
                      </div>
                    </div>
                    <Progress value={liveTotal} className="mt-2" />
                  </div>

                  <Field>
                    <FieldLabel htmlFor="sc-tasks">
                      Task Completion (0 – 40)
                    </FieldLabel>
                    <Input
                      id="sc-tasks"
                      type="number"
                      min={0}
                      max={40}
                      value={taskCompletion}
                      onChange={(e) =>
                        setTaskCompletion(Number(e.target.value))
                      }
                      required
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="sc-quality">
                      Work Quality (0 – 25)
                    </FieldLabel>
                    <Input
                      id="sc-quality"
                      type="number"
                      min={0}
                      max={25}
                      value={workQuality}
                      onChange={(e) => setWorkQuality(Number(e.target.value))}
                      required
                    />
                  </Field>

                  <div className="grid grid-cols-3 gap-2">
                    <Field>
                      <FieldLabel htmlFor="sc-timely">
                        Reporting (0–15)
                      </FieldLabel>
                      <Input
                        id="sc-timely"
                        type="number"
                        min={0}
                        max={15}
                        value={timelyReporting}
                        onChange={(e) =>
                          setTimelyReporting(Number(e.target.value))
                        }
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="sc-prod">
                        Productiv. (0–10)
                      </FieldLabel>
                      <Input
                        id="sc-prod"
                        type="number"
                        min={0}
                        max={10}
                        value={productivity}
                        onChange={(e) =>
                          setProductivity(Number(e.target.value))
                        }
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="sc-disc">
                        Discipline (0–10)
                      </FieldLabel>
                      <Input
                        id="sc-disc"
                        type="number"
                        min={0}
                        max={10}
                        value={disciplineTeamwork}
                        onChange={(e) =>
                          setDisciplineTeamwork(Number(e.target.value))
                        }
                        required
                      />
                    </Field>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="sc-remarks">
                      Evaluator Remarks
                    </FieldLabel>
                    <Textarea
                      id="sc-remarks"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Constructive feedback for this evaluation..."
                      rows={3}
                    />
                  </Field>

                  <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
                    {activeItem.grade && !activeItem.grade.isAutoCalculated ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isPending}
                        onClick={handleResetSingleToAuto}
                      >
                        <RotateCcw />
                        <span>Reset to Auto</span>
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button type="submit" disabled={isPending}>
                      {isPending && <Spinner />}
                      <span>
                        {isPending
                          ? "Saving Override..."
                          : "Save Supervisor Reviewed"}
                      </span>
                    </Button>
                  </DialogFooter>
                </FieldGroup>
              </form>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
