export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: Record<string, unknown>,
    public readonly requestId?: string,
    public readonly retryAfter?: number
  ) {
    super(message)
    this.name = "ApiError"
  }
}

export async function readApiResponse<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null)
  const details =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined
  if (!response.ok) {
    const retry = response.headers.get("retry-after")
    const seconds = retry
      ? /^\d+$/.test(retry)
        ? Number(retry)
        : Math.max(0, Math.ceil((Date.parse(retry) - Date.now()) / 1000))
      : undefined
    const retryAfter =
      seconds !== undefined && Number.isFinite(seconds) && seconds > 0
        ? seconds
        : undefined
    const message =
      response.status === 429
        ? retryAfter
          ? `Too many requests. Please wait ${retryAfter}s and try again.`
          : "Too many requests. Please wait a moment and try again."
        : response.status === 413
          ? typeof details?.error === "string"
            ? details.error
            : "Upload is too large. Choose a file under 12 MB."
          : response.status >= 500
            ? "The service could not complete your request. Please try again."
            : typeof details?.error === "string"
              ? details.error
              : "Unable to complete this request."
    throw new ApiError(
      message,
      response.status,
      response.status >= 500 ? undefined : details,
      response.headers.get("x-request-id") ?? undefined,
      retryAfter
    )
  }
  if (body === null)
    throw new ApiError("The service returned an invalid response.", 502)
  return body as T
}
