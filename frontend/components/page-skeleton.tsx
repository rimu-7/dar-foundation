import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * KPI stat cards skeleton grid used across Dashboard, Attendance, Analytics, Grading, and Rankings.
 */
export function StatsGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, idx) => (
        <Card key={idx} className="shadow-xs">
          <CardHeader className="space-y-2 pb-2">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="size-4 rounded-sm" />
            </div>
            <Skeleton className="h-7 w-16" />
          </CardHeader>
          <CardContent className="pt-0">
            <Skeleton className="h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/**
 * Filter toolbar skeleton matching Employees and Daily Reports filter strips.
 */
export function FilterToolbarSkeleton({
  inputs = 3,
  colsClassName = "grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3",
}: {
  inputs?: number
  colsClassName?: string
}) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
      <div className={colsClassName}>
        {Array.from({ length: inputs }, (_, idx) => (
          <Skeleton key={idx} className="h-9 w-full rounded-lg" />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="h-5 w-20 rounded-md" />
      </div>
    </div>
  )
}

/**
 * Responsive Accordion list skeleton matching collapsed EmployeeIdentity + badge triggers.
 */
export function AccordionListSkeleton({
  rows = 6,
  badgeCount = 3,
  label = "Loading records",
}: {
  rows?: number
  badgeCount?: number
  label?: string
}) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
    >
      {Array.from({ length: rows }, (_, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-2.5 px-3 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-3.5 w-28 sm:w-36" />
                <Skeleton className="h-4 w-16 rounded-md" />
              </div>
              <Skeleton className="h-3 w-36 sm:w-48" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
            {Array.from({ length: badgeCount }, (_, bIdx) => (
              <Skeleton
                key={bIdx}
                className={
                  bIdx === 0
                    ? "h-5 w-24 rounded-md"
                    : bIdx === 1
                      ? "h-5 w-20 rounded-md"
                      : "h-5 w-16 rounded-md"
                }
              />
            ))}
            <Skeleton className="ml-1 size-4 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Footer skeleton matching BackendPagination / ClientPagination.
 */
export function PaginationBarSkeleton() {
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 sm:flex-row">
      <div className="flex items-center gap-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-20 rounded-lg" />
      </div>
      <div className="flex items-center gap-1.5">
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="size-8 rounded-lg" />
        <Skeleton className="size-8 rounded-lg" />
        <Skeleton className="h-8 w-16 rounded-lg" />
      </div>
    </div>
  )
}

/**
 * Standard ledger card skeleton reused by Employees, Grading, Shifts, and Rankings routes.
 */
export function LedgerCardSkeleton({
  filterInputs = 3,
  filterColsClassName,
  rows = 8,
  badgeCount = 3,
}: {
  filterInputs?: number
  filterColsClassName?: string
  rows?: number
  badgeCount?: number
}) {
  return (
    <Card className="shadow-xs">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
        <Skeleton className="h-4 w-80 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-4">
        {filterInputs > 0 && (
          <FilterToolbarSkeleton
            inputs={filterInputs}
            colsClassName={filterColsClassName}
          />
        )}
        <AccordionListSkeleton rows={rows} badgeCount={badgeCount} />
        <PaginationBarSkeleton />
      </CardContent>
    </Card>
  )
}

/**
 * Full-page skeleton for Employee Rankings + Bookshelf Archives.
 */
export function RankingsPageSkeleton() {
  return (
    <div className="w-full space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <Card key={idx} className="shadow-xs">
            <CardHeader className="space-y-2 pb-2">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
              <div className="flex items-center gap-3 pt-1">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className="h-5 w-40" />
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <Skeleton className="h-4 w-full rounded-md" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Skeleton className="h-10 w-full rounded-lg" />
      <Card className="shadow-xs">
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-52" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-56 w-full rounded-xl" />
        </CardContent>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        {[0, 1].map((idx) => (
          <Card key={idx} className="shadow-xs">
            <CardHeader className="space-y-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <AccordionListSkeleton rows={6} badgeCount={2} />
              <PaginationBarSkeleton />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

/**
 * Full-page skeleton for Reports & Analytics Exports.
 */
export function AnalyticsPageSkeleton() {
  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </CardHeader>
        <CardContent>
          <FilterToolbarSkeleton
            inputs={5}
            colsClassName="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          />
        </CardContent>
      </Card>
      <StatsGridSkeleton count={4} />
      <Card className="shadow-xs">
        <CardContent className="space-y-4 pt-6">
          <AccordionListSkeleton rows={8} badgeCount={3} />
          <PaginationBarSkeleton />
        </CardContent>
      </Card>
    </div>
  )
}

/**
 * Full-page skeleton for Organization / Team Dashboard.
 */
export function DashboardPageSkeleton() {
  return (
    <div className="space-y-6">
      <StatsGridSkeleton count={4} />
      <div className="grid gap-6 xl:grid-cols-[1.45fr_0.55fr]">
        <LedgerCardSkeleton
          filterInputs={2}
          filterColsClassName="grid gap-2.5 sm:grid-cols-2"
          rows={8}
          badgeCount={3}
        />
        <div className="space-y-6">
          {[0, 1].map((idx) => (
            <Card key={idx} className="shadow-xs">
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </CardHeader>
              <CardContent className="space-y-3">
                <AccordionListSkeleton rows={3} badgeCount={1} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
