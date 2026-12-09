"use client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { apiRequest } from "@/lib/api/client"
import type { Pagination } from "@/lib/types/pagination"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
export function TaskChildren({
  taskId,
  userId,
  count,
}: {
  taskId: string
  userId: string | null
  count: number
}) {
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ["portal", userId, "task-children", taskId, page],
    queryFn: ({ signal }) =>
      apiRequest<{
        items: Array<{
          id: string
          recipientName: string
          status: string
          completionNote: string | null
        }>
        pagination: Pagination
      }>(
        "/tasks/" +
          encodeURIComponent(taskId) +
          "/children?" +
          new URLSearchParams({ page: String(page), pageSize: "20" }),
        { signal }
      ),
    enabled: open,
  })
  return (
    <div className="space-y-3">
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide full list" : "View all " + count + " sub-tasks"}
      </Button>
      {open && (
        <div className="space-y-2">
          {query.isPending && (
            <p role="status" className="text-xs text-muted-foreground">
              Loading sub-tasks…
            </p>
          )}
          {query.error && (
            <p role="alert" className="text-sm text-destructive">
              Unable to load sub-tasks.{" "}
              <button
                className="underline"
                onClick={() => void query.refetch()}
              >
                Try again
              </button>
            </p>
          )}
          {query.data?.items.map((child) => (
            <div
              key={child.id}
              className="rounded-lg border border-border p-3 text-sm"
            >
              <span>{child.recipientName}</span>
              <Badge variant="outline" className="ml-2">
                {child.status.replaceAll("_", " ")}
              </Badge>
              {child.completionNote && (
                <p className="mt-2 text-xs whitespace-pre-wrap text-muted-foreground">
                  {child.completionNote}
                </p>
              )}
            </div>
          ))}
          {query.data && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1 || query.isFetching}
                onClick={() => setPage((value) => value - 1)}
              >
                Previous sub-tasks
              </Button>
              <span className="text-xs">
                {page} / {query.data.pagination.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  page >= query.data.pagination.totalPages || query.isFetching
                }
                onClick={() => setPage((value) => value + 1)}
              >
                Next sub-tasks
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
