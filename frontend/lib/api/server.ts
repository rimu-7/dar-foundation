import { cookies } from "next/headers"
import "server-only"
import { ApiError, readApiResponse } from "./errors"
import { authCookieHeader } from "./paths"

function internalOrigin() {
  const url = new URL(process.env.HONO_INTERNAL_URL || "http://localhost:4000")
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("HONO_INTERNAL_URL must be an HTTP service origin.")
  return url.origin
}

export async function serverApiRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    /[\r\n]/.test(path)
  )
    throw new Error("Invalid API path")
  if (init.method && init.method !== "GET")
    throw new Error("Server presentation may only read Hono data.")
  const cookie = authCookieHeader((await cookies()).getAll())
  const headers = new Headers({ Accept: "application/json" })
  if (cookie) headers.set("Cookie", cookie)
  try {
    const response = await fetch(`${internalOrigin()}/api/v1${path}`, {
      method: "GET",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(30_000)])
        : AbortSignal.timeout(30_000),
    })
    return await readApiResponse<T>(response)
  } catch (error) {
    if (error instanceof ApiError || init.signal?.aborted) throw error
    throw new ApiError("Unable to reach the service. Please try again.", 0)
  }
}
