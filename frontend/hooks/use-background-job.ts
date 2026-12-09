"use client"
import { ApiError, apiRequest } from "@/lib/api/client"
import type { BackgroundJob } from "@/lib/api/jobs"
import { useQuery } from "@tanstack/react-query"
export function useBackgroundJob(userId: string, id: string) {
  return useQuery({
    queryKey: ["background-job", userId, id],
    queryFn: ({ signal }) =>
      apiRequest<{ job: BackgroundJob }>(`/jobs/${encodeURIComponent(id)}`, {
        signal,
      }),
    retry: (count, error) =>
      count < 2 &&
      error instanceof ApiError &&
      [0, 429, 502, 503, 504].includes(error.status),
    retryDelay: (attempt, error) =>
      error instanceof ApiError && error.retryAfter
        ? error.retryAfter * 1000
        : Math.min(30_000, 2000 * 2 ** attempt),
    refetchInterval: (query) => {
      const error = query.state.error
      if (error instanceof ApiError && [401, 403, 404].includes(error.status))
        return false
      if (["succeeded", "failed"].includes(query.state.data?.job.status ?? ""))
        return false
      return error instanceof ApiError && error.retryAfter
        ? error.retryAfter * 1000
        : 2500
    },
    refetchIntervalInBackground: false,
  })
}
