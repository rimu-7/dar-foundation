import Link from "next/link"
export default function NotFound() {
  return (
    <section className="mx-auto max-w-lg space-y-4 p-8 text-center">
      <h1 className="text-xl font-semibold">Record not found</h1>
      <p className="text-muted-foreground">
        This page is unavailable or the record could not be found.
      </p>
      <Link
        className="text-primary underline underline-offset-4"
        href="/dashboard"
      >
        Return to dashboard
      </Link>
    </section>
  )
}
