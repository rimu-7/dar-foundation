"use client"

import * as React from "react"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

/**
 * Computes compact page numbers + ellipsis markers for paginated tables and lists.
 */
export function getPageItems(
  current: number,
  total: number
): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1)
  }

  const items: Array<number | "ellipsis-left" | "ellipsis-right"> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)

  if (start > 2) items.push("ellipsis-left")
  for (let p = start; p <= end; p++) items.push(p)
  if (end < total - 1) items.push("ellipsis-right")
  items.push(total)

  return items
}

interface BackendPaginationProps {
  page: number
  pageSize: number
  totalPages: number
  isPending?: boolean
  buildUrl?: (page: number, pageSize?: number) => string
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
  rowOptions?: number[]
}

/**
 * Shared responsive pagination footer supporting both URL-driven server pagination
 * and in-memory client pagination.
 */
export function BackendPagination({
  page,
  pageSize,
  totalPages,
  isPending = false,
  buildUrl,
  onPageChange,
  onPageSizeChange,
  rowOptions = [10, 20, 50],
}: BackendPaginationProps) {
  const safeTotalPages = Math.max(1, totalPages)
  const safePage = Math.min(Math.max(1, page), safeTotalPages)
  const pageItems = getPageItems(safePage, safeTotalPages)

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 sm:flex-row">
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground sm:justify-start">
        <span>
          Page <strong className="text-foreground">{safePage}</strong> of{" "}
          <strong className="text-foreground">{safeTotalPages}</strong>
        </span>
        <div className="flex items-center gap-2">
          <span>Rows</span>
          <Select
            value={String(pageSize)}
            disabled={isPending}
            onValueChange={(v) => {
              if (!v) return
              onPageSizeChange(Number(v))
            }}
          >
            <SelectTrigger className="h-8 w-20 bg-background">
              <SelectValue>{pageSize}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {rowOptions.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {safeTotalPages > 1 && (
        <Pagination className="mx-0 w-auto">
          <PaginationContent className="flex-wrap justify-center">
            <PaginationItem>
              <PaginationPrevious
                href={buildUrl ? buildUrl(Math.max(1, safePage - 1)) : "#"}
                aria-disabled={safePage <= 1}
                className={
                  safePage <= 1 || isPending
                    ? "pointer-events-none opacity-50"
                    : ""
                }
                onClick={(e) => {
                  e.preventDefault()
                  if (safePage > 1 && !isPending) {
                    onPageChange(safePage - 1)
                  }
                }}
              />
            </PaginationItem>

            {pageItems.map((item) =>
              typeof item === "number" ? (
                <PaginationItem key={item}>
                  <PaginationLink
                    href={buildUrl ? buildUrl(item) : "#"}
                    isActive={item === safePage}
                    className={isPending ? "pointer-events-none" : ""}
                    onClick={(e) => {
                      e.preventDefault()
                      if (item !== safePage && !isPending) {
                        onPageChange(item)
                      }
                    }}
                  >
                    {item}
                  </PaginationLink>
                </PaginationItem>
              ) : (
                <PaginationItem key={item}>
                  <PaginationEllipsis />
                </PaginationItem>
              )
            )}

            <PaginationItem>
              <PaginationNext
                href={
                  buildUrl
                    ? buildUrl(Math.min(safeTotalPages, safePage + 1))
                    : "#"
                }
                aria-disabled={safePage >= safeTotalPages}
                className={
                  safePage >= safeTotalPages || isPending
                    ? "pointer-events-none opacity-50"
                    : ""
                }
                onClick={(e) => {
                  e.preventDefault()
                  if (safePage < safeTotalPages && !isPending) {
                    onPageChange(safePage + 1)
                  }
                }}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  )
}

/**
 * Reusable client-side pagination state + sliced items + range bounds.
 */
export function useClientPagination<T>(items: T[], initialPageSize = 10) {
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(initialPageSize)

  const totalCount = items.length
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const effectivePage = Math.min(page, totalPages)

  const pagedItems = React.useMemo(() => {
    const start = (effectivePage - 1) * pageSize
    return items.slice(start, start + pageSize)
  }, [effectivePage, items, pageSize])

  const rangeStart = totalCount === 0 ? 0 : (effectivePage - 1) * pageSize + 1
  const rangeEnd = Math.min(effectivePage * pageSize, totalCount)

  return {
    page: effectivePage,
    pageSize,
    totalCount,
    totalPages,
    pagedItems,
    rangeStart,
    rangeEnd,
    setPage,
    setPageSize: (nextSize: number) => {
      setPageSize(nextSize)
      setPage(1)
    },
    resetPage: () => setPage(1),
  }
}
