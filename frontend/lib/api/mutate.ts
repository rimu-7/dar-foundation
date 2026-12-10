import type { ActionResult } from "@/lib/types/action-result"
import { generateUuid } from "@/lib/utils"
import type { PortalSession } from "../types/session"
import { ApiError, apiRequest } from "./client"
import { trackJob } from "./job-registry"
import { type BackgroundJob } from "./jobs"
import { getQueryClient, refreshPortalData } from "./query-client"

export async function mutate<T = undefined>(
  path: string,
  method: string,
  payload?: unknown
): Promise<ActionResult<T>> {
  const scopeUserId = getQueryClient().getQueryData<PortalSession | null>([
    "session",
  ])?.user.id
  try {
    const request = {
      method,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      headers:
        method === "POST" &&
        ["/employees", "/departments", "/leave", "/tasks", "/grading"].includes(
          path
        )
          ? { "Idempotency-Key": generateUuid() }
          : undefined,
    }
    let result: ActionResult<T>
    try {
      result = await apiRequest<ActionResult<T>>(path, request)
    } catch (error) {
      if (
        !request.headers ||
        !(error instanceof ApiError) ||
        error.status !== 0
      )
        throw error
      result = await apiRequest<ActionResult<T>>(path, request)
    }
    if (
      result.success &&
      "data" in result &&
      result.data &&
      typeof result.data === "object" &&
      "job" in result.data
    ) {
      const job = (result.data as { job: BackgroundJob<T> }).job
      trackJob(job.id, false, scopeUserId)
      return { ...result, job } as ActionResult<T>
    }
    if (result.success) {
      await refreshPortalData()
      if (/^\/(employees|shifts|auth|rankings\/publish)(\/|$)/.test(path)) {
        await getQueryClient().invalidateQueries({ queryKey: ["session"] })
      }
    }
    return result
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      getQueryClient().setQueryData(["session"], null)
    }
    if (
      error instanceof ApiError &&
      error.details?.code === "PASSWORD_CHANGE_REQUIRED"
    ) {
      await getQueryClient().invalidateQueries({ queryKey: ["session"] })
    }
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to complete this request.",
      status: error instanceof ApiError ? error.status : undefined,
      code:
        error instanceof ApiError && typeof error.details?.code === "string"
          ? error.details.code
          : undefined,
      requestId: error instanceof ApiError ? error.requestId : undefined,
      retryAfter: error instanceof ApiError ? error.retryAfter : undefined,
      suggestedPrefix:
        error instanceof ApiError &&
        typeof error.details?.suggestedPrefix === "string"
          ? error.details.suggestedPrefix
          : undefined,
    }
  }
}
