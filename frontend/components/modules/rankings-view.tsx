"use client"

import type { RankingsData, RunningMonthInfo } from "@/lib/types/portal"

import {
  BackendPagination,
  useClientPagination,
} from "@/components/backend-pagination"
import {
  EmployeeAvatar,
  EmployeeIdentity,
} from "@/components/employee-identity"
import { DailyRankingBookshelf } from "@/components/modules/daily-ranking-bookshelf"
import { RankingArchiveBookshelf } from "@/components/modules/ranking-archive-bookshelf"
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
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { generateMonthlyRankingArchive } from "@/lib/api/rankings"
import type { AppRole } from "@/lib/permissions"
import { formatDurationMinutes, formatEatDateTime } from "@/lib/timezone"
import type {
  MonthlyArchiveBookItem,
  RankingPeriodData,
} from "@/lib/types/domain"
import {
  Archive,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock,
  Crown,
  Database,
  Globe,
  Hourglass,
  Medal,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

function PeriodTables({
  period,
  currentProfileId,
}: {
  period: RankingPeriodData
  currentProfileId: string | null
}) {
  const perfPag = useClientPagination(period.performance, 10)
  const attPag = useClientPagination(period.attendance, 10)

  return (
    <div className="grid w-full gap-6 xl:grid-cols-2">
      <Card className="w-full shadow-xs">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Award className="size-4 text-primary" />
            <span>Performance Ranking ({period.performance.length})</span>
          </CardTitle>
          <CardDescription>
            Ordered highest to lowest by average 100-point automated rubric
            score
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {period.performance.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Trophy />
                </EmptyMedia>
                <EmptyTitle>No Performance Evaluations</EmptyTitle>
                <EmptyDescription>
                  Rankings appear automatically once rubric grades are recorded
                  for this period.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <Accordion
                multiple
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                {perfPag.pagedItems.map((row, idx) => {
                  const globalRank =
                    (perfPag.page - 1) * perfPag.pageSize + idx + 1
                  const isSelf = row.employeeId === currentProfileId
                  return (
                    <AccordionItem
                      key={row.employeeId}
                      value={row.employeeId}
                      className={isSelf ? "bg-accent/40" : undefined}
                    >
                      <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="w-7 shrink-0 font-mono text-xs font-bold text-primary">
                              #{globalRank}
                            </span>
                            <EmployeeIdentity
                              name={row.name}
                              image={row.image}
                              code={row.employeeCode}
                              subtitle={row.departmentName}
                              isCurrentUser={isSelf}
                              href={`/employees/${row.employeeId}`}
                              insideButton
                              size="sm"
                              className="min-w-0"
                            />
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge variant="outline">{row.avgScore}/100</Badge>
                            <Badge
                              variant={
                                row.letterGrade === "F"
                                  ? "destructive"
                                  : "default"
                              }
                            >
                              {row.letterGrade}
                            </Badge>
                          </div>
                        </div>
                      </AccordionTrigger>

                      <AccordionContent className="pt-0 pb-3.5">
                        <div className="grid gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                          <div className="flex items-start gap-1.5">
                            <UserCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Supervisor
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {row.supervisorName}
                              </div>
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">
                              Department
                            </div>
                            <div className="truncate font-medium text-foreground">
                              {row.departmentName}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">
                              Evaluations
                            </div>
                            <div className="font-medium text-foreground">
                              {row.evaluationsCount} rubric evaluation(s)
                            </div>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
              </Accordion>

              <BackendPagination
                page={perfPag.page}
                pageSize={perfPag.pageSize}
                totalPages={perfPag.totalPages}
                onPageChange={perfPag.setPage}
                onPageSizeChange={perfPag.setPageSize}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Card className="w-full shadow-xs">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Medal className="size-4 text-primary" />
            <span>Attendance Ranking ({period.attendance.length})</span>
          </CardTitle>
          <CardDescription>
            Ordered by days present, on-time rate %, and lowest late minutes
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {period.attendance.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Medal />
                </EmptyMedia>
                <EmptyTitle>No Attendance Records</EmptyTitle>
                <EmptyDescription>
                  Attendance rankings populate as staff check in during this
                  period.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <Accordion
                multiple
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                {attPag.pagedItems.map((row, idx) => {
                  const globalRank =
                    (attPag.page - 1) * attPag.pageSize + idx + 1
                  const isSelf = row.employeeId === currentProfileId
                  return (
                    <AccordionItem
                      key={row.employeeId}
                      value={row.employeeId}
                      className={isSelf ? "bg-accent/40" : undefined}
                    >
                      <AccordionTrigger className="items-center gap-3 px-3 py-3 hover:bg-muted/30 hover:no-underline sm:px-4">
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="w-7 shrink-0 font-mono text-xs font-bold text-primary">
                              #{globalRank}
                            </span>
                            <EmployeeIdentity
                              name={row.name}
                              image={row.image}
                              code={row.employeeCode}
                              subtitle={`${row.daysPresent} day(s) present`}
                              isCurrentUser={isSelf}
                              href={`/employees/${row.employeeId}`}
                              insideButton
                              size="sm"
                              className="min-w-0"
                            />
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge variant="outline">{row.daysPresent}d</Badge>
                            <Badge variant="default">{row.onTimeRate}%</Badge>
                          </div>
                        </div>
                      </AccordionTrigger>

                      <AccordionContent className="pt-0 pb-3.5">
                        <div className="grid gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                          <div>
                            <div className="text-muted-foreground">
                              On-Time Rate
                            </div>
                            <div className="font-medium text-foreground">
                              {row.onTimeRate}% ({row.daysPresent} day(s))
                            </div>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div>
                              <div className="text-muted-foreground">
                                Late Minutes
                              </div>
                              <div className="font-medium text-foreground">
                                {row.totalLateMinutes}m
                              </div>
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">
                              Hours Worked
                            </div>
                            <div className="font-medium text-foreground">
                              {formatDurationMinutes(row.totalWorkedMinutes)}
                            </div>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
              </Accordion>

              <BackendPagination
                page={attPag.page}
                pageSize={attPag.pageSize}
                totalPages={attPag.totalPages}
                onPageChange={attPag.setPage}
                onPageSizeChange={attPag.setPageSize}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function RunningMonthCookingCard({
  info,
  latestFinalizedBook,
  onViewLatestFinalized,
}: {
  info: RunningMonthInfo
  latestFinalizedBook: MonthlyArchiveBookItem | null
  onViewLatestFinalized?: () => void
}) {
  return (
    <Card className="w-full border-dashed border-primary/40 bg-muted/20 shadow-xs">
      <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Hourglass className="size-4 text-primary" />
              <span>{info.periodLabel} · Compiling Monthly Grades</span>
            </CardTitle>
            <Badge variant="secondary" className="gap-1">
              <Sparkles className="size-3 text-primary" />
              <span>Cooking · Waiting for Month End</span>
            </Badge>
          </div>
          <CardDescription>
            Automated daily attendance and rubric scores are actively
            accumulating. Official monthly rankings and Employee of the Month
            lock and become permanently public at month end ({info.releaseDate}
            ).
          </CardDescription>
        </div>

        {latestFinalizedBook && onViewLatestFinalized && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onViewLatestFinalized}
            className="shrink-0"
          >
            <Archive />
            <span>View {latestFinalizedBook.periodLabel} Archive</span>
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              Month Progress: Day {info.currentDay} of {info.totalDays}
            </span>
            <span className="text-muted-foreground">
              {info.daysRemaining} day(s) left until {info.releaseDate} release
            </span>
          </div>
          <Progress value={info.progressPct} className="h-2" />
        </div>
      </CardContent>
    </Card>
  )
}

export function RankingsView({
  role,
  hasAdminAccess = false,
  initialTab = "archive",
  data,
  isLoading = false,
  selection,
}: {
  role: AppRole
  hasAdminAccess?: boolean
  initialTab?: "archive" | "daily" | "month" | "week"
  isLoading?: boolean
  selection?: { day: string; period: string; dailyWindow: string }
  data: RankingsData
}) {
  const router = useRouter()
  const isAdmin = role === "super_admin" || Boolean(hasAdminAccess)
  const isSupervisor = role === "supervisor"
  const canViewTeamRankings = isAdmin || isSupervisor
  const activeTab = canViewTeamRankings ? initialTab : "archive"
  const [isArchiving, startArchiveTransition] = React.useTransition()
  const [isNavigating, startPeriodTransition] = React.useTransition()
  const isSwitchingPeriod = isNavigating || isLoading
  const [archiveFeedback, setArchiveFeedback] = React.useState<{
    type: "success" | "error"
    message: string
  } | null>(null)
  const [monthDraft, setMonthDraft] = React.useState({
    period: data.selectedPeriodKey,
    value: data.selectedPeriodKey,
  })
  if (monthDraft.period !== data.selectedPeriodKey)
    setMonthDraft({
      period: data.selectedPeriodKey,
      value: data.selectedPeriodKey,
    })
  const monthInput =
    monthDraft.period === data.selectedPeriodKey
      ? monthDraft.value
      : data.selectedPeriodKey
  function setMonthInput(value: string) {
    setMonthDraft({ period: data.selectedPeriodKey, value })
  }
  const [noteDraft, setNoteDraft] = React.useState({
    period: data.selectedPeriodKey,
    value: data.selectedArchive.notes ?? "",
  })
  if (noteDraft.period !== data.selectedPeriodKey)
    setNoteDraft({
      period: data.selectedPeriodKey,
      value: data.selectedArchive.notes ?? "",
    })
  const archiveNote =
    noteDraft.period === data.selectedPeriodKey
      ? noteDraft.value
      : (data.selectedArchive.notes ?? "")
  function setArchiveNote(value: string) {
    setNoteDraft({ period: data.selectedPeriodKey, value })
  }

  function pushRankingsUrl(updates: {
    tab?: string
    period?: string
    day?: string
    dailyMonth?: string
  }) {
    const params = new URLSearchParams(window.location.search)
    const nextTab = updates.tab ?? activeTab
    const nextPeriod =
      updates.period ?? params.get("period") ?? data.selectedPeriodKey
    const nextDailyMonth =
      updates.dailyMonth ?? params.get("dailyMonth") ?? data.selectedDailyWindow
    const nextDay = updates.day ?? params.get("day") ?? data.selectedDay

    if (nextTab && nextTab !== "archive") params.set("tab", nextTab)
    else params.delete("tab")
    if (nextPeriod) params.set("period", nextPeriod)
    if (canViewTeamRankings && nextDailyMonth && nextDailyMonth !== "last30") {
      params.set("dailyMonth", nextDailyMonth)
    } else params.delete("dailyMonth")
    if (canViewTeamRankings && nextDay && !updates.dailyMonth) {
      params.set("day", nextDay)
    } else params.delete("day")

    startPeriodTransition(() => {
      router.push(`/rankings?${params.toString()}`, { scroll: false })
    })
  }

  function handleSelectPeriod(periodKey: string) {
    setMonthInput(periodKey)
    setArchiveFeedback(null)
    pushRankingsUrl({ tab: "archive", period: periodKey })
  }

  function handleSelectDay(day: string) {
    pushRankingsUrl({ tab: "daily", day })
  }

  function handleSelectDailyWindow(windowKey: string) {
    pushRankingsUrl({ tab: "daily", dailyMonth: windowKey })
  }

  function handleMonthJump(e: React.FormEvent) {
    e.preventDefault()
    if (!monthInput) return
    handleSelectPeriod(monthInput)
  }

  function handleGenerateArchive(periodKey = data.selectedPeriodKey) {
    setArchiveFeedback(null)
    startArchiveTransition(async () => {
      const res = await generateMonthlyRankingArchive({
        periodKey,
        notes: archiveNote.trim() || undefined,
      })
      if (!res.success) {
        setArchiveFeedback({ type: "error", message: res.error })
        return
      }
      if (res.job) {
        setArchiveFeedback({
          type: "success",
          message:
            "Archive queued. Follow its progress above while continuing to work.",
        })
        return
      }
      setArchiveFeedback({
        type: "success",
        message: `Saved ${periodKey} ranking snapshot (${res.data.totalRankedStaff} staff entries) permanently in the database.`,
      })
    })
  }

  const champion = data.latestFinalizedBook
  const latestDayWinner = data.latestDailyWinnerBook
  const scopeBadgeLabel = isSupervisor ? "Your Team Only" : "Admin Only"
  const scopeSectionLabel = isSupervisor
    ? "Supervisor Team Scope (Assigned Employees Only)"
    : "Admin Full Organization Scope"

  const archiveHallOfFameBody = (
    <div className="w-full space-y-6">
      <RankingArchiveBookshelf
        books={data.archiveBooks}
        availableYears={data.availableYears}
        selectedPeriodKey={selection?.period ?? data.selectedPeriodKey}
        onSelectPeriod={handleSelectPeriod}
        isPendingPeriod={isSwitchingPeriod}
      />

      <Card className="w-full shadow-xs">
        <CardHeader className="gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="size-4 text-primary" />
                  <span>
                    {canViewTeamRankings
                      ? `${data.selectedPeriodLabel} Ranking Record`
                      : `${data.selectedPeriodLabel} · Employee of the Month`}
                  </span>
                </CardTitle>
                {data.selectedArchive.isArchived ? (
                  <Badge variant="default" className="gap-1">
                    <Database className="size-3" />
                    <span>Finalized · Public Forever</span>
                  </Badge>
                ) : data.selectedArchive.isRunningMonth ? (
                  <Badge variant="secondary" className="gap-1">
                    <Hourglass className="size-3 text-primary" />
                    <span>Cooking · Releases at Month End</span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="gap-1">
                    <Sparkles className="size-3" />
                    <span>Month-End Record</span>
                  </Badge>
                )}
                {isSwitchingPeriod && <Spinner />}
              </div>
              <CardDescription>
                {data.selectedArchive.isArchived
                  ? `Official archive locked ${formatEatDateTime(data.selectedArchive.generatedAt)}${
                      data.selectedArchive.generatedByName
                        ? ` (${data.selectedArchive.generatedByName})`
                        : ""
                    }. Permanent Employee of the Month record.`
                  : data.selectedArchive.isRunningMonth
                    ? `${data.selectedPeriodLabel} is currently running. Automated daily grades keep accumulating until ${data.runningMonthInfo.releaseDate}.`
                    : "Month-end Employee of the Month showcase."}
              </CardDescription>
            </div>

            <form
              onSubmit={handleMonthJump}
              className="flex w-full flex-wrap items-center gap-2 lg:w-auto"
            >
              <Input
                type="month"
                value={monthInput}
                onChange={(e) => setMonthInput(e.target.value)}
                className="w-full flex-1 sm:w-44 sm:flex-none"
                aria-label="Jump to any year and month"
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                disabled={isSwitchingPeriod}
              >
                {isSwitchingPeriod && <Spinner />}
                <span>Load Month</span>
              </Button>
            </form>
          </div>

          {isAdmin && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/25 p-3 sm:flex-row sm:items-center">
              <Input
                value={archiveNote}
                onChange={(e) => setArchiveNote(e.target.value)}
                placeholder={`Optional archive note for ${data.selectedPeriodLabel}...`}
                className="flex-1 bg-background"
              />
              <Button
                type="button"
                size="sm"
                disabled={isArchiving || isSwitchingPeriod}
                onClick={() => handleGenerateArchive()}
                className="shrink-0"
              >
                {isArchiving ? <Spinner /> : <Database />}
                <span>
                  {isArchiving
                    ? "Saving Snapshot..."
                    : data.selectedArchive.isArchived
                      ? "Refresh Archive Snapshot"
                      : "Save Month Snapshot"}
                </span>
              </Button>
            </div>
          )}

          {archiveFeedback && (
            <Alert
              variant={
                archiveFeedback.type === "error" ? "destructive" : "default"
              }
            >
              <CheckCircle2 className="size-4" />
              <AlertTitle>
                {archiveFeedback.type === "error"
                  ? "Archive Not Saved"
                  : "Archive Saved"}
              </AlertTitle>
              <AlertDescription>{archiveFeedback.message}</AlertDescription>
            </Alert>
          )}
        </CardHeader>
      </Card>

      {data.selectedArchive.isRunningMonth ? (
        <div className="space-y-6">
          <RunningMonthCookingCard
            info={data.runningMonthInfo}
            latestFinalizedBook={data.latestFinalizedBook}
            onViewLatestFinalized={
              data.latestFinalizedBook
                ? () => handleSelectPeriod(data.latestFinalizedBook!.periodKey)
                : undefined
            }
          />
          {canViewTeamRankings && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" />
                <span>
                  {isSupervisor
                    ? `Your Team In-Progress Preview (Assigned Employees Only · staff wait until ${data.runningMonthInfo.releaseDate})`
                    : `Admin In-Progress Preview (kept cooking for staff until ${data.runningMonthInfo.releaseDate})`}
                </span>
              </div>
              <PeriodTables
                period={data.selectedArchive.period}
                currentProfileId={data.currentProfileId}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {(() => {
            const winner = data.selectedArchive.period.bestEmployee
            const bookMeta = data.archiveBooks.find(
              (b) => b.periodKey === data.selectedPeriodKey
            )
            return (
              <Card className="w-full shadow-xs">
                <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    {winner ? (
                      <EmployeeAvatar
                        name={winner.name}
                        image={winner.image}
                        size="lg"
                        shape="circle"
                      />
                    ) : (
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
                        <Crown className="size-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default" className="gap-1">
                          <Crown className="size-3" />
                          <span>
                            {data.selectedPeriodLabel} · Employee of the Month
                          </span>
                        </Badge>
                        {data.selectedArchive.isArchived && (
                          <Badge variant="outline" className="gap-1">
                            <Globe className="size-3 text-primary" />
                            <span>Public Forever</span>
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="mt-1.5 text-xl">
                        {winner && isAdmin ? (
                          <Link
                            href={`/employees/${winner.employeeId}`}
                            className="underline-offset-2 hover:text-primary hover:underline"
                          >
                            {winner.name}
                          </Link>
                        ) : (
                          (winner?.name ?? "No Winner Recorded")
                        )}
                      </CardTitle>
                      <CardDescription>
                        {winner
                          ? `${winner.employeeCode} · ${winner.departmentName} · Supervisor: ${winner.supervisorName}`
                          : `No evaluations were finalized for ${data.selectedPeriodLabel}.`}
                      </CardDescription>
                    </div>
                  </div>

                  {winner && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-sm">
                        {winner.avgScore}/100 Avg
                      </Badge>
                      <Badge
                        variant={
                          winner.letterGrade === "F" ? "destructive" : "default"
                        }
                        className="text-sm"
                      >
                        Grade {winner.letterGrade}
                      </Badge>
                    </div>
                  )}
                </CardHeader>

                {winner && (
                  <CardContent className="grid gap-3 border-t border-border/60 pt-4 text-xs sm:grid-cols-4">
                    <div className="rounded-lg border border-border bg-muted/25 p-3">
                      <div className="text-muted-foreground">
                        Evaluations Completed
                      </div>
                      <div className="mt-0.5 text-base font-semibold text-foreground">
                        {winner.evaluationsCount}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/25 p-3">
                      <div className="text-muted-foreground">
                        On-Time Attendance
                      </div>
                      <div className="mt-0.5 text-base font-semibold text-foreground">
                        {bookMeta?.winnerOnTimeRate ?? 0}% (
                        {bookMeta?.winnerDaysPresent ?? 0}d)
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/25 p-3">
                      <div className="text-muted-foreground">Department</div>
                      <div className="mt-0.5 truncate text-base font-semibold text-foreground">
                        {winner.departmentName}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/25 p-3">
                      <div className="text-muted-foreground">Archive Note</div>
                      <div className="mt-0.5 truncate text-sm font-medium text-foreground">
                        {data.selectedArchive.notes ||
                          "Verified Month-End Award"}
                      </div>
                    </div>
                  </CardContent>
                )}
              </Card>
            )
          })()}

          {canViewTeamRankings && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5 text-primary" />
                <span>
                  {scopeSectionLabel} · Performance Ranking &amp; Attendance
                  Ranking
                </span>
              </div>
              <PeriodTables
                period={data.selectedArchive.period}
                currentProfileId={data.currentProfileId}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="w-full space-y-6">
      {/* Top Spotlight Strip — Employee sees Month-End History + Cooking status; Supervisor sees team Daily Champion; Admin sees org Daily Champion */}
      <div
        className={
          canViewTeamRankings
            ? "grid w-full gap-4 md:grid-cols-3"
            : "grid w-full gap-4 md:grid-cols-2"
        }
      >
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="text-xs font-medium tracking-wider uppercase">
                Employee of the Month
              </CardDescription>
              <Badge variant="default" className="gap-1 text-[11px]">
                <Globe className="size-3" />
                <span>Public Forever</span>
              </Badge>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              {champion?.winnerName ? (
                <EmployeeAvatar
                  name={champion.winnerName}
                  image={champion.winnerImage}
                  size="lg"
                  shape="circle"
                />
              ) : (
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
                  <Crown className="size-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <CardTitle className="truncate text-lg">
                  {champion?.winnerName ?? "Awaiting First Month End"}
                </CardTitle>
                <div className="truncate text-xs text-muted-foreground">
                  {champion
                    ? `${champion.periodLabel} · ${champion.winnerEmployeeCode ?? ""}`
                    : "Finalizes automatically at month completion"}
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {champion?.winnerAvgScore != null ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <span>
                  {champion.winnerDepartment ?? "Team"} ·{" "}
                  {champion.winnerEvaluationsCount} eval(s)
                </span>
                <Badge variant="default">
                  {champion.winnerLetterGrade} ({champion.winnerAvgScore}/100)
                </Badge>
              </div>
            ) : (
              <span>Archive populates when a month finishes.</span>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="text-xs font-medium tracking-wider uppercase">
                Running Month ({data.runningMonthInfo.periodLabel})
              </CardDescription>
              <Badge variant="secondary" className="gap-1 text-[11px]">
                <Hourglass className="size-3 text-primary" />
                <span>
                  {data.runningMonthInfo.isArchived ? "Finalized" : "Cooking"}
                </span>
              </Badge>
            </div>
            <CardTitle className="mt-1.5 text-lg">
              {data.runningMonthInfo.isArchived
                ? "Month Archive Saved"
                : "Waiting for End of Month"}
            </CardTitle>
            <CardDescription className="text-xs">
              Day {data.runningMonthInfo.currentDay} of{" "}
              {data.runningMonthInfo.totalDays} · Releases{" "}
              {data.runningMonthInfo.releaseDate}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <Progress
              value={data.runningMonthInfo.progressPct}
              className="h-1.5"
            />
            <div className="flex items-center justify-between">
              <span>Monthly evaluation period</span>
              <span>{data.runningMonthInfo.daysRemaining}d remaining</span>
            </div>
          </CardContent>
        </Card>

        {canViewTeamRankings && (
          <Card className="shadow-xs">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardDescription className="text-xs font-medium tracking-wider uppercase">
                  {isSupervisor
                    ? "Team Best Employee of Day"
                    : "Best Employee of the Day"}
                </CardDescription>
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <ShieldCheck className="size-3 text-primary" />
                  <span>{scopeBadgeLabel}</span>
                </Badge>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                {latestDayWinner?.winnerName ? (
                  <EmployeeAvatar
                    name={latestDayWinner.winnerName}
                    image={latestDayWinner.winnerImage}
                    size="lg"
                    shape="circle"
                  />
                ) : (
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
                    <Trophy className="size-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <CardTitle className="truncate text-lg">
                    {latestDayWinner?.winnerName ?? "No Daily Grades Yet"}
                  </CardTitle>
                  <div className="truncate text-xs text-muted-foreground">
                    {latestDayWinner
                      ? `${latestDayWinner.date} · ${latestDayWinner.winnerEmployeeCode ?? ""}`
                      : data.todayEat}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {latestDayWinner?.winnerTotalScore != null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <span>
                    {latestDayWinner.evaluatedStaffCount} staff graded
                  </span>
                  <Badge variant="default">
                    {latestDayWinner.winnerLetterGrade} (
                    {latestDayWinner.winnerTotalScore}/100)
                  </Badge>
                </div>
              ) : (
                <span>
                  {isSupervisor
                    ? "Daily shelf tracks up to 30+ days for your team."
                    : "Daily shelf tracks up to 30+ days for Admin."}
                </span>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Employees see ONLY Multi-Year Hall of Fame Bookshelf & Month-End Champion; Supervisor/Admin also get full scoped ranking tabs */}
      {!canViewTeamRankings ? (
        archiveHallOfFameBody
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(tab) => {
            pushRankingsUrl({ tab })
          }}
          className="w-full space-y-6"
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 group-data-horizontal/tabs:h-auto sm:grid-cols-4">
            <TabsTrigger
              value="archive"
              className="h-auto min-w-0 gap-1.5 py-2 text-center whitespace-normal"
            >
              <Archive className="size-3.5" />
              <span>
                {isSupervisor
                  ? "Hall of Fame & Team Rankings"
                  : "Hall of Fame (Month End)"}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="daily"
              className="h-auto min-w-0 gap-1.5 py-2 text-center whitespace-normal"
            >
              <Crown className="size-3.5" />
              <span>
                {isSupervisor
                  ? "Team Best of Day (30 Days)"
                  : "Employee of the Day (30 Days)"}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="month"
              className="h-auto min-w-0 gap-1.5 py-2 text-center whitespace-normal"
            >
              <Hourglass className="size-3.5" />
              <span>Running Month ({data.currentMonthKey})</span>
            </TabsTrigger>
            <TabsTrigger
              value="week"
              className="h-auto min-w-0 py-2 text-center whitespace-normal"
            >
              {isSupervisor
                ? `Team Week (${data.weekRange.start.slice(5)})`
                : `This Week (${data.weekRange.start.slice(5)})`}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="archive" className="w-full">
            {archiveHallOfFameBody}
          </TabsContent>

          <TabsContent value="daily" className="w-full space-y-6">
            <DailyRankingBookshelf
              books={data.dailyBooks}
              dailyRange={data.dailyRange}
              selectedDailyWindow={
                selection?.dailyWindow ?? data.selectedDailyWindow
              }
              selectedDay={selection?.day ?? data.selectedDay}
              onSelectDay={handleSelectDay}
              onSelectDailyWindow={handleSelectDailyWindow}
              isPending={isSwitchingPeriod}
              scopeLabel={scopeBadgeLabel}
              title={
                isSupervisor
                  ? "Team Best Employee of the Day · 30-Day Shelf"
                  : "Best Employee of the Day · 30-Day Admin Shelf"
              }
            />

            <Card className="w-full shadow-xs">
              <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarDays className="size-4 text-primary" />
                    <span>Daily Breakdown · {data.selectedDay}</span>
                    {isSwitchingPeriod && <Spinner />}
                  </CardTitle>
                  <CardDescription>
                    Automated rubric &amp; attendance rankings for{" "}
                    {data.selectedDay} ({scopeSectionLabel})
                  </CardDescription>
                </div>
                <Badge variant="outline" className="w-fit gap-1">
                  <ShieldCheck className="size-3 text-primary" />
                  <span>{scopeBadgeLabel}</span>
                </Badge>
              </CardHeader>
            </Card>

            <PeriodTables
              period={data.selectedDayRankings}
              currentProfileId={data.currentProfileId}
            />
          </TabsContent>

          <TabsContent value="month" className="w-full space-y-6">
            <RunningMonthCookingCard
              info={data.runningMonthInfo}
              latestFinalizedBook={data.latestFinalizedBook}
              onViewLatestFinalized={
                data.latestFinalizedBook
                  ? () =>
                      handleSelectPeriod(data.latestFinalizedBook!.periodKey)
                  : undefined
              }
            />
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" />
                <span>
                  {isSupervisor
                    ? `Your Team In-Progress Preview (Assigned Employees Only · staff wait until ${data.runningMonthInfo.releaseDate})`
                    : `Admin In-Progress Preview (staff see finalized results at month end: ${data.runningMonthInfo.releaseDate})`}
                </span>
              </div>
              <PeriodTables
                period={data.monthly}
                currentProfileId={data.currentProfileId}
              />
            </div>
          </TabsContent>

          <TabsContent value="week" className="w-full space-y-3">
            {isSupervisor && (
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5 text-primary" />
                <span>{scopeSectionLabel}</span>
              </div>
            )}
            <PeriodTables
              period={data.weekly}
              currentProfileId={data.currentProfileId}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
