export const API_ORIGIN = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/+$/, "")

export { ApiError } from "./errors"
export { apiPath } from "./paths"
import { ApiError, readApiResponse } from "./errors"

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set("Accept", "application/json")
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json")
  }

  let response: Response
  try {
    response = await fetch(`${API_ORIGIN}/api/v1${path}`, {
      ...init,
      headers,
      credentials: "include",
      cache: "no-store",
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(30_000)])
        : AbortSignal.timeout(30_000),
    })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError(
      "Unable to reach the service. Check your connection and try again.",
      0
    )
  }

  return readApiResponse<T>(response)
}
