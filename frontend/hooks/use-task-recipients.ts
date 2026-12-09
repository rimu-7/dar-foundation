"use client"
import { apiRequest } from "@/lib/api/client"
import type { TaskRecipientOption } from "@/lib/types/tasks"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
export function useTaskRecipients(
  userId: string | null,
  search: string,
  page: number,
  enabled: boolean,
  initial: {
    items: TaskRecipientOption[]
    pagination: { page: number; pageSize: number; hasMore: boolean }
  }
) {
  const [term, setTerm] = useState(search)
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 250)
    return () => clearTimeout(timer)
  }, [search])
  return useQuery({
    queryKey: ["task-recipients", userId, term, page],
    queryFn: async ({ signal }) => {
      const result = await apiRequest<{
        items: Array<Omit<TaskRecipientOption, "profileId"> & { id: string }>
        pagination: typeof initial.pagination
      }>(
        "/tasks/recipients?" +
          new URLSearchParams({ search: term, page: String(page) }),
        { signal }
      )
      return {
        ...result,
        items: result.items.map((row) => ({ ...row, profileId: row.id })),
      }
    },
    enabled,
    initialData:
      !term && page === initial.pagination.page ? initial : undefined,
    staleTime: 30_000,
  })
}
