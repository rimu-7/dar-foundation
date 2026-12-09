import type { PortalSession } from "../types/session"
import { apiRequest } from "./client"
import { trackJob } from "./job-registry"
import { getQueryClient } from "./query-client"

export interface BackgroundJob<T = Record<string, unknown>> {
  id: string
  status: "pending" | "running" | "succeeded" | "failed"
  result: T | null
  error: string | null
}

export async function downloadAnalyticsExport(input: {
  period: string
  date: string
  supervisorId: string
  employeeId: string
}) {
  const scope = getQueryClient().getQueryData<PortalSession | null>(["session"])
    ?.user.id
  const response = await apiRequest<{ data: { job: BackgroundJob } }>(
    "/analytics/exports",
    { method: "POST", body: JSON.stringify(input) }
  )
  trackJob(response.data.job.id, true, scope)
}
