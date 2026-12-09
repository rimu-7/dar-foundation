import {
  AccordionListSkeleton,
  FilterToolbarSkeleton,
  PaginationBarSkeleton,
} from "@/components/page-skeleton"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Accordion-shaped skeleton rows rendered during filter/page transitions on Daily Reports.
 */
export function DailyReportsLedgerSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <AccordionListSkeleton
      rows={rows}
      badgeCount={4}
      label="Loading daily reports"
    />
  )
}

/**
 * Full-page content skeleton matching the 4-step workflow strip,
 * Morning/Evening cards, status summary KPIs, and paginated Daily Reports Ledger.
 */
export function DailyReportsPageSkeleton() {
  return (
    <div className="w-full space-y-6">
      <Card className="w-full shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-14 w-full rounded-lg" />
          ))}
        </CardContent>
      </Card>

      <div className="grid w-full gap-6 lg:grid-cols-2">
        {[0, 1].map((cardIdx) => (
          <Card key={cardIdx} className="shadow-xs">
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-5 w-20 rounded-md" />
              </div>
              <Skeleton className="h-4 w-64 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-24 w-full rounded-lg" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
              <Skeleton className="h-9 w-44 rounded-lg" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="w-full shadow-xs">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1.5">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </div>
            <Skeleton className="h-5 w-36 rounded-md" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((idx) => (
              <Skeleton key={idx} className="h-18 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-2.5 w-full rounded-full" />
        </CardHeader>

        <CardContent className="space-y-4">
          <FilterToolbarSkeleton inputs={3} />
          <DailyReportsLedgerSkeleton rows={6} />
          <PaginationBarSkeleton />
        </CardContent>
      </Card>
    </div>
  )
}
