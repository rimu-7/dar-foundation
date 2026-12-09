import type { BackgroundJob } from "../api/jobs"
export type ActionResult<T = undefined> =
  | ((T extends undefined ? { success: true } : { success: true; data: T }) & {
      job?: BackgroundJob<unknown>
    })
  | {
      success: false
      error: string
      suggestedPrefix?: string
      status?: number
      code?: string
      requestId?: string
      retryAfter?: number
    }
