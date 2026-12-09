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
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { formatDurationMinutes } from "@/lib/timezone"
import type { DailyWinnerBookItem } from "@/lib/types/domain"
import { cn } from "@/lib/utils"
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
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

function getDailyBookHeight(book: DailyWinnerBookItem): number {
  const score = book.winnerTotalScore ?? 75
  if (score >= 93) return 274
  if (score >= 88) return 266
  if (score >= 82) return 258
  return 250
}

/**
 * Admin-only interactive 30-day / full-month "Employee of the Day" bookshelf.
 */
export function DailyRankingBookshelf({
  books,
  dailyRange,
  selectedDailyWindow,
  selectedDay,
  onSelectDay,
  onSelectDailyWindow,
  isPending,
  scopeLabel = "Admin Only",
  title = "Best Employee of the Day · 30-Day Admin Shelf",
}: {
  books: DailyWinnerBookItem[]
  dailyRange: { start: string; end: string }
  selectedDailyWindow: string
  selectedDay: string
  onSelectDay: (day: string) => void
  onSelectDailyWindow: (windowKey: string) => void
  isPending?: boolean
  scopeLabel?: string
  title?: string
}) {
  const [searchQuery, setSearchQuery] = React.useState("")
  const defaultMonth =
    selectedDailyWindow !== "last30"
      ? selectedDailyWindow
      : dailyRange.end.slice(0, 7)
  const [monthDraft, setMonthDraft] = React.useState({
    window: selectedDailyWindow,
    value: defaultMonth,
  })
  if (monthDraft.window !== selectedDailyWindow)
    setMonthDraft({ window: selectedDailyWindow, value: defaultMonth })
  const monthValue = monthDraft.value
  const setMonthValue = (value: string) =>
    setMonthDraft({ window: selectedDailyWindow, value })
  const [bookState, setBookState] = React.useState<{
    selected: string
    requested: string | null
    open: string | null
  }>({ selected: selectedDay, requested: null, open: selectedDay })
  if (bookState.selected !== selectedDay) {
    setBookState({
      selected: selectedDay,
      requested: null,
      open: bookState.requested === selectedDay ? bookState.open : selectedDay,
    })
  }
  const filteredBooks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return books
    return books.filter((book) => {
      const haystack = [
        book.date,
        book.monthShort,
        book.weekdayShort,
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
  }, [books, searchQuery])

  function handleBookToggle(nextDay: string | null) {
    setBookState({
      selected: selectedDay,
      requested: nextDay ?? bookState.requested,
      open: nextDay,
    })
    if (nextDay) {
      if (nextDay !== selectedDay) {
        onSelectDay(nextDay)
      }
    }
  }

  const gradedDaysCount = books.filter((b) => b.evaluatedStaffCount > 0).length

  return (
    <Card className="w-full shadow-xs">
      <CardHeader className="gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="size-4 text-primary" />
                <span>{title}</span>
              </CardTitle>
              <Badge variant="outline">{scopeLabel}</Badge>
              <Badge variant="secondary">
                {gradedDaysCount} / {books.length} Day(s) Evaluated
              </Badge>
            </div>
            <CardDescription>
              Daily automated performance winners from {dailyRange.start} to{" "}
              {dailyRange.end} (newest day first). Click any day spine to reveal
              the daily champion and scoped leaderboard below.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={selectedDailyWindow === "last30" ? "default" : "outline"}
              disabled={isPending}
              onClick={() => onSelectDailyWindow("last30")}
            >
              <CalendarDays className="size-3.5" />
              <span>Last 30 Days</span>
            </Button>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (monthValue) onSelectDailyWindow(monthValue)
              }}
              className="flex items-center gap-1.5"
            >
              <Input
                type="month"
                value={monthValue}
                onChange={(e) => {
                  const v = e.target.value
                  setMonthValue(v)
                  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
                    onSelectDailyWindow(v)
                  }
                }}
                className="h-8 w-40 bg-background"
                aria-label="Select full month for daily bookshelf"
              />
            </form>

            <InputGroup className="w-full bg-background sm:w-64">
              <InputGroupAddon align="inline-start">
                <Search className="size-4" />
              </InputGroupAddon>
              <InputGroupInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search day, winner, DCF ID..."
                aria-label="Search daily winners"
              />
            </InputGroup>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {filteredBooks.length === 0 ? (
          <Empty className="border border-border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Award />
              </EmptyMedia>
              <EmptyTitle>No Daily Books Match Filter</EmptyTitle>
              <EmptyDescription>
                Clear the search query or select another month window.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div
            className={cn(shelfStyles.shelf, "rounded-xl border p-3 sm:p-4")}
          >
            <div data-bookshelf-viewport className="overflow-x-auto pt-4 pb-3">
              <Bookshelf
                value={bookState.open}
                onValueChange={handleBookToggle}
                className={cn(
                  shelfStyles.rail,
                  "w-max min-w-full justify-start px-3 pr-10 sm:px-5"
                )}
              >
                {filteredBooks.map((book) => {
                  const bookHeight = getDailyBookHeight(book)
                  const coverWidth = Math.round(bookHeight * COVER_RATIO)
                  const hasWinner = Boolean(book.winnerName)
                  const tone = hasWinner
                    ? BOOK_TONES[book.dayNumber % BOOK_TONES.length]
                    : "empty"
                  const isSelected = book.date === selectedDay
                  const dayCode = String(book.dayNumber).padStart(2, "0")

                  return (
                    <BookshelfItem
                      key={book.date}
                      value={book.date}
                      data-tone={tone}
                      data-selected={isSelected}
                      spineWidth={SPINE_WIDTH}
                      coverWidth={coverWidth}
                      style={{ height: bookHeight }}
                    >
                      <BookshelfTrigger
                        aria-busy={isPending && isSelected ? true : undefined}
                      >
                        <BookshelfSpine className="flex flex-col items-center justify-between border px-1 py-2.5">
                          <span
                            className={cn(
                              shelfStyles.date,
                              "font-mono text-[11px] font-semibold tracking-wide uppercase"
                            )}
                          >
                            {book.monthShort} {dayCode}
                          </span>

                          <span className="max-h-[145px] truncate text-center text-xs font-medium tracking-tight [writing-mode:vertical-rl]">
                            {book.winnerName ?? `${book.weekdayShort} · Off`}
                          </span>

                          <span
                            className={cn(
                              shelfStyles.chip,
                              "rounded-sm px-1 py-0.5 font-mono text-[10px] font-semibold"
                            )}
                          >
                            {book.winnerLetterGrade ?? "—"}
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
                                {book.date} · {book.weekdayShort}
                              </span>
                              <span
                                className={cn(
                                  shelfStyles.chip,
                                  "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium"
                                )}
                              >
                                <Sparkles className="size-2.5" />
                                <span>Daily</span>
                              </span>
                            </div>

                            <div className="flex items-center gap-1 text-[11px] font-medium">
                              <Crown className="size-3.5 shrink-0" />
                              <span>#1 Employee of the Day</span>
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
                                    {book.winnerDepartment ?? "Staff"}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="text-sm leading-tight font-bold">
                                No Evaluations Recorded
                              </div>
                            )}
                          </div>

                          <div
                            className={cn(
                              shelfStyles.divider,
                              "space-y-1.5 border-t pt-2 text-[11px]"
                            )}
                          >
                            {book.winnerTotalScore != null ? (
                              <>
                                <div className="flex items-center justify-between">
                                  <span className={shelfStyles.secondary}>
                                    Day Score
                                  </span>
                                  <span className="font-mono font-bold">
                                    {book.winnerTotalScore}/100 (
                                    {book.winnerLetterGrade})
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={shelfStyles.secondary}>
                                    Check-In
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-medium capitalize">
                                    {book.winnerAttendanceStatus ===
                                      "present" && (
                                      <CheckCircle2 className="size-3" />
                                    )}
                                    {book.winnerAttendanceStatus ?? "—"} ·{" "}
                                    {formatDurationMinutes(
                                      book.winnerWorkedMinutes
                                    )}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div
                                className={cn(
                                  shelfStyles.secondary,
                                  "flex items-center gap-1"
                                )}
                              >
                                <Clock className="size-3" />
                                <span>No auto-grades on this date.</span>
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
                                {book.evaluatedStaffCount} graded ·{" "}
                                {book.presentStaffCount} in
                              </span>
                              <span>
                                {book.winnerSupervisor
                                  ? `Sup: ${book.winnerSupervisor.split(" ")[0]}`
                                  : book.weekdayShort}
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
          </div>
        )}
      </CardContent>
    </Card>
  )
}
