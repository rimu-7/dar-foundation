"use client"

import {
  Bookshelf,
  BookshelfCover,
  BookshelfItem,
  BookshelfSpine,
  BookshelfTrigger,
} from "@/components/bookshelf"
import { EmployeeAvatar } from "@/components/employee-identity"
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { formatPeriodMonthShort } from "@/lib/timezone"
import type { MonthlyArchiveBookItem } from "@/lib/types/domain"
import { cn } from "@/lib/utils"
import {
  Archive,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Crown,
  Search,
  Sparkles,
  Users,
} from "lucide-react"
import * as React from "react"
import shelfStyles from "./ranking-bookshelf.module.css"

const SPINE_WIDTH = 44
const COVER_RATIO = 0.78

const BOOK_TONES = ["forest", "sage", "linen", "teal"] as const

function getBookHeight(book: MonthlyArchiveBookItem): number {
  const score = book.winnerAvgScore ?? 78
  if (score >= 93) return 274
  if (score >= 88) return 266
  if (score >= 82) return 258
  return 250
}

export function RankingArchiveBookshelf({
  books,
  availableYears,
  selectedPeriodKey,
  onSelectPeriod,
  isPendingPeriod,
}: {
  books: MonthlyArchiveBookItem[]
  availableYears: number[]
  selectedPeriodKey: string
  onSelectPeriod: (periodKey: string) => void
  isPendingPeriod?: boolean
}) {
  const [selectedYear, setSelectedYear] = React.useState<number | "all">("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [bookState, setBookState] = React.useState<{
    selected: string
    requested: string | null
    open: string | null
  }>({ selected: selectedPeriodKey, requested: null, open: selectedPeriodKey })
  if (bookState.selected !== selectedPeriodKey) {
    setBookState({
      selected: selectedPeriodKey,
      requested: null,
      open:
        bookState.requested === selectedPeriodKey
          ? bookState.open
          : selectedPeriodKey,
    })
  }
  const [collapsedYears, setCollapsedYears] = React.useState<
    Record<number, boolean>
  >({})

  const filteredBooks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return books.filter((book) => {
      if (selectedYear !== "all" && book.periodYear !== selectedYear) {
        return false
      }
      if (!q) return true
      const haystack = [
        book.periodKey,
        book.periodLabel,
        String(book.periodYear),
        book.winnerName ?? "",
        book.winnerEmployeeCode ?? "",
        book.winnerDepartment ?? "",
        book.winnerSupervisor ?? "",
        book.winnerLetterGrade ?? "",
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [books, selectedYear, searchQuery])

  const yearBranches = React.useMemo(() => {
    const map: Record<number, MonthlyArchiveBookItem[]> = {}
    for (const book of filteredBooks) {
      const list = map[book.periodYear] ?? []
      list.push(book)
      map[book.periodYear] = list
    }
    return Object.entries(map)
      .map(([yearStr, items]) => ({
        year: Number(yearStr),
        items: [...items].sort((a, b) => b.periodMonth - a.periodMonth),
      }))
      .sort((a, b) => b.year - a.year)
  }, [filteredBooks])

  function handleBookToggle(nextKey: string | null) {
    setBookState({
      selected: selectedPeriodKey,
      requested: nextKey ?? bookState.requested,
      open: nextKey,
    })
    if (nextKey) {
      if (nextKey !== selectedPeriodKey) {
        onSelectPeriod(nextKey)
      }
    }
  }

  function toggleYearCollapse(year: number) {
    setCollapsedYears((prev) => ({
      ...prev,
      [year]: !prev[year],
    }))
  }

  const archivedCount = books.filter((b) => b.isArchived).length

  return (
    <Card className="shadow-xs">
      <CardHeader className="gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="size-4 text-primary" />
                <span>Multi-Year Shelf</span>
              </CardTitle>
              <Badge variant="secondary">
                {archivedCount} Archived · {availableYears.length} Year(s)
              </Badge>
            </div>
            <CardDescription>
              Organized by year and month. Click any book spine to open its
              cover with the champion&apos;s snapshot and load the full monthly
              leaderboard below.
            </CardDescription>
          </div>

          <InputGroup className="w-full lg:w-72">
            <InputGroupAddon>
              <Search className="size-4" />
            </InputGroupAddon>
            <InputGroupInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search year, month, name, or DCF ID..."
              aria-label="Search ranking archives"
            />
          </InputGroup>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={selectedYear === "all" ? "default" : "outline"}
            onClick={() => setSelectedYear("all")}
          >
            All Years ({books.length})
          </Button>
          {availableYears.map((year) => {
            const count = books.filter((b) => b.periodYear === year).length
            return (
              <Button
                key={year}
                type="button"
                size="xs"
                variant={selectedYear === year ? "default" : "outline"}
                onClick={() => setSelectedYear(year)}
              >
                <Calendar className="size-3" />
                <span>
                  {year} ({count})
                </span>
              </Button>
            )
          })}
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {yearBranches.length === 0 ? (
          <Empty className="border border-border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpen />
              </EmptyMedia>
              <EmptyTitle>No Ranking Books Match</EmptyTitle>
              <EmptyDescription>
                Clear the year or search filter, or run &amp; save a monthly
                ranking below to create your first archived volume.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="space-y-6">
            {yearBranches.map((branch) => {
              const isCollapsed = Boolean(collapsedYears[branch.year])
              const savedInYear = branch.items.filter(
                (item) => item.isArchived
              ).length

              return (
                <div
                  key={branch.year}
                  className={cn(
                    shelfStyles.shelf,
                    "rounded-xl border p-3 sm:p-4"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleYearCollapse(branch.year)}
                      className="flex items-center gap-2 text-left text-sm font-semibold text-foreground hover:text-primary"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="size-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-4 text-muted-foreground" />
                      )}
                      <span>{branch.year} Annual Shelf</span>
                      <Badge variant="outline" className="text-[11px]">
                        {branch.items.length} month(s)
                      </Badge>
                    </button>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Archive className="size-3.5" />
                      <span>
                        {savedInYear} finalized archive(s)
                        {branch.items.some((i) => i.isRunningMonth)
                          ? " · 1 compiling"
                          : ""}
                      </span>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div
                      data-bookshelf-viewport
                      className="mt-4 overflow-x-auto pt-4 pb-3"
                    >
                      <Bookshelf
                        value={bookState.open}
                        onValueChange={handleBookToggle}
                        className={cn(
                          shelfStyles.rail,
                          "w-max min-w-full justify-start px-3 pr-10 sm:px-5"
                        )}
                      >
                        {branch.items.map((book) => {
                          const bookHeight = getBookHeight(book)
                          const coverWidth = Math.round(
                            bookHeight * COVER_RATIO
                          )
                          const tone = book.isRunningMonth
                            ? "empty"
                            : BOOK_TONES[
                                (book.periodMonth - 1) % BOOK_TONES.length
                              ]
                          const isSelectedPeriod =
                            book.periodKey === selectedPeriodKey
                          const monthShort = formatPeriodMonthShort(
                            book.periodKey
                          )

                          return (
                            <BookshelfItem
                              key={book.periodKey}
                              value={book.periodKey}
                              data-tone={tone}
                              data-selected={isSelectedPeriod}
                              spineWidth={SPINE_WIDTH}
                              coverWidth={coverWidth}
                              style={{ height: bookHeight }}
                            >
                              <BookshelfTrigger
                                aria-busy={
                                  isPendingPeriod && isSelectedPeriod
                                    ? true
                                    : undefined
                                }
                              >
                                <BookshelfSpine className="flex flex-col items-center justify-between border px-1 py-2.5">
                                  <span
                                    className={cn(
                                      shelfStyles.date,
                                      "font-mono text-[11px] font-semibold tracking-wide uppercase"
                                    )}
                                  >
                                    {monthShort}
                                  </span>

                                  <span className="max-h-[145px] truncate text-center text-xs font-medium tracking-tight [writing-mode:vertical-rl]">
                                    {book.isRunningMonth
                                      ? "Compiling · Month End"
                                      : book.winnerName
                                        ? book.winnerName
                                        : "Awaiting Grades"}
                                  </span>

                                  <span
                                    className={cn(
                                      shelfStyles.chip,
                                      "rounded-sm px-1 py-0.5 font-mono text-[10px] font-semibold"
                                    )}
                                  >
                                    {book.isRunningMonth
                                      ? "LIVE"
                                      : (book.winnerLetterGrade ?? "—")}
                                  </span>
                                </BookshelfSpine>

                                <BookshelfCover className="flex flex-col justify-between border p-3.5 text-left">
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        className={cn(
                                          shelfStyles.date,
                                          "font-mono text-[10px] font-semibold tracking-wide uppercase"
                                        )}
                                      >
                                        {book.periodLabel}
                                      </span>
                                      <span
                                        className={cn(
                                          shelfStyles.chip,
                                          "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium"
                                        )}
                                      >
                                        {book.isArchived ? (
                                          <>
                                            <Archive className="size-2.5" />
                                            <span>Saved</span>
                                          </>
                                        ) : book.isRunningMonth ? (
                                          <>
                                            <Clock className="size-2.5" />
                                            <span>Cooking</span>
                                          </>
                                        ) : (
                                          <>
                                            <Sparkles className="size-2.5" />
                                            <span>Live</span>
                                          </>
                                        )}
                                      </span>
                                    </div>

                                    {book.isRunningMonth ? (
                                      <>
                                        <div className="flex items-center gap-1 text-[11px] font-medium text-current">
                                          <Clock className="size-3.5 shrink-0" />
                                          <span>Month in Progress</span>
                                        </div>
                                        <div className="text-sm leading-snug font-bold text-current">
                                          Compiling Until End of Month
                                        </div>
                                        <p className="text-[11px] leading-relaxed text-[color:var(--book-muted)]">
                                          Automated daily scores are running.
                                          Official winner locks automatically at
                                          month end.
                                        </p>
                                      </>
                                    ) : (
                                      <>
                                        <div className="flex items-center gap-1 text-[11px] font-medium">
                                          <Crown className="size-3.5 shrink-0" />
                                          <span>#1 Employee of Month</span>
                                        </div>

                                        {book.winnerName ? (
                                          <div className="flex items-center gap-2 pt-0.5">
                                            <EmployeeAvatar
                                              name={book.winnerName}
                                              image={book.winnerImage}
                                              size="md"
                                              shape="circle"
                                              className="border-current/25"
                                            />
                                            <div className="min-w-0 flex-1">
                                              <div className="truncate text-sm leading-tight font-bold">
                                                {book.winnerName}
                                              </div>
                                              <div
                                                className={cn(
                                                  shelfStyles.secondary,
                                                  "truncate text-[11px]"
                                                )}
                                              >
                                                {book.winnerEmployeeCode} ·{" "}
                                                {book.winnerDepartment ??
                                                  "Staff"}
                                              </div>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="text-sm leading-tight font-bold text-balance">
                                            No Evaluations Yet
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>

                                  <div
                                    className={cn(
                                      shelfStyles.divider,
                                      "space-y-1.5 border-t pt-2 text-[11px]"
                                    )}
                                  >
                                    {book.isRunningMonth ? (
                                      <div className="flex items-center justify-between text-[color:var(--book-muted)]">
                                        <span>Auto Grades Logged</span>
                                        <span className="font-mono font-semibold text-current">
                                          {book.winnerEvaluationsCount}
                                        </span>
                                      </div>
                                    ) : book.winnerAvgScore != null ? (
                                      <>
                                        <div className="flex items-center justify-between">
                                          <span
                                            className={shelfStyles.secondary}
                                          >
                                            Avg Score
                                          </span>
                                          <span className="font-mono font-bold">
                                            {book.winnerAvgScore}/100 (
                                            {book.winnerLetterGrade})
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between">
                                          <span
                                            className={shelfStyles.secondary}
                                          >
                                            Attendance
                                          </span>
                                          <span className="font-medium">
                                            {book.winnerOnTimeRate}% on-time ·{" "}
                                            {book.winnerDaysPresent}d
                                          </span>
                                        </div>
                                      </>
                                    ) : (
                                      <div className={shelfStyles.secondary}>
                                        Submit daily grades to rank this month.
                                      </div>
                                    )}

                                    <div
                                      className={cn(
                                        shelfStyles.secondary,
                                        "flex items-center justify-between pt-0.5 text-[10px]"
                                      )}
                                    >
                                      <span className="inline-flex items-center gap-1">
                                        <Users className="size-3" />
                                        {book.totalRankedStaff} active
                                      </span>
                                      <span>
                                        {book.isRunningMonth
                                          ? "Month-End Lock"
                                          : book.winnerSupervisor
                                            ? `Sup: ${book.winnerSupervisor.split(" ")[0]}`
                                            : book.periodKey}
                                      </span>
                                    </div>
                                  </div>
                                </BookshelfCover>
                              </BookshelfTrigger>
                            </BookshelfItem>
                          )
                        })}
                      </Bookshelf>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
