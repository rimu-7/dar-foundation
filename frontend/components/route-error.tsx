"use client"
import Link from "next/link"
import { Button } from "./ui/button"
export function RouteError({ retry }: { error?: unknown; retry: () => void }) {
  return (
    <section
      role="alert"
      className="mx-auto flex min-h-64 max-w-lg flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h2 className="text-xl font-semibold">Unable to load this page</h2>
      <p className="text-sm text-muted-foreground">
        The service could not complete your request. Your changes have not been
        discarded. Please try again.
      </p>
      <div className="flex gap-3">
        <Button onClick={retry}>Try again</Button>
        <Link
          className="self-center text-sm underline underline-offset-4"
          href="/dashboard"
        >
          Dashboard
        </Link>
      </div>
    </section>
  )
}
