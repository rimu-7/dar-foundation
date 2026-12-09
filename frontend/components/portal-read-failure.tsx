import Link from "next/link"
import { RetryPageButton } from "./retry-page-button"
export interface ReadFailure {
  status: number
  message: string
  requestId?: string
  retryAfter?: number
}
export function PortalReadFailure({
  error,
  pathname,
}: {
  error: ReadFailure
  pathname: string
}) {
  return (
    <section
      role="alert"
      className="mx-auto flex min-h-64 max-w-lg flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h2 className="text-xl font-semibold">
        {error.status === 400
          ? "Invalid filters"
          : error.status === 403
            ? "Access restricted"
            : "Unable to load this page"}
      </h2>
      <p className="text-sm text-muted-foreground">{error.message}</p>
      {error.requestId && (
        <p className="text-xs break-all text-muted-foreground">
          Request ID: {error.requestId}
        </p>
      )}
      {error.retryAfter !== undefined && (
        <p className="text-xs text-muted-foreground">
          Please wait {error.retryAfter} seconds before retrying.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        {error.status !== 403 && <RetryPageButton />}
        <Link
          className="text-sm text-primary underline underline-offset-4"
          href={error.status === 400 ? pathname : "/dashboard"}
        >
          {error.status === 400 ? "Clear filters" : "Dashboard"}
        </Link>
      </div>
    </section>
  )
}
