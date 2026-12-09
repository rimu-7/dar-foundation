"use client"
import type { Pagination } from "@/lib/types/pagination"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

export function useServerPagination<T>(items: T[], pagination: Pagination) {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams()
  const navigate = (page: number, pageSize = pagination.pageSize) => {
    const query = new URLSearchParams(params.toString())
    query.set("page", String(page))
    query.set("pageSize", String(pageSize))
    router.push(`${pathname}?${query}`, { scroll: false })
  }
  return {
    ...pagination,
    pagedItems: items,
    rangeStart: pagination.totalCount
      ? (pagination.page - 1) * pagination.pageSize + 1
      : 0,
    rangeEnd: Math.min(
      (pagination.page - 1) * pagination.pageSize + items.length,
      pagination.totalCount
    ),
    setPage: (page: number) => navigate(page),
    setPageSize: (size: number) => navigate(1, size),
  }
}
