import type { Pagination } from "@/lib/types/pagination"
import Link from "next/link"

export function ServerPagination({
  pathname,
  params,
  pagination,
}: {
  pathname: string
  params: URLSearchParams
  pagination: Pagination
}) {
  const href = (page: number) => {
    const next = new URLSearchParams(params)
    next.set("page", String(page))
    next.set("pageSize", String(pagination.pageSize))
    return pathname + "?" + next
  }
  const style =
    "rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
    >
      <span className="text-xs text-muted-foreground">
        Page {pagination.page} of {pagination.totalPages} ·{" "}
        {pagination.totalCount} results
      </span>
      <div className="flex gap-2">
        {pagination.page > 1 ? (
          <Link
            className={style}
            aria-label="Go to previous page"
            href={href(pagination.page - 1)}
          >
            Previous
          </Link>
        ) : (
          <span
            className="px-3 py-2 text-sm text-muted-foreground"
            aria-disabled="true"
          >
            Previous
          </span>
        )}
        {pagination.page < pagination.totalPages ? (
          <Link
            className={style}
            aria-label="Go to next page"
            href={href(pagination.page + 1)}
          >
            Next
          </Link>
        ) : (
          <span
            className="px-3 py-2 text-sm text-muted-foreground"
            aria-disabled="true"
          >
            Next
          </span>
        )}
      </div>
    </nav>
  )
}
