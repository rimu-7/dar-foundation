"use client"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { Button } from "./ui/button"
export function RetryPageButton() {
  const router = useRouter(),
    [pending, startTransition] = useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Retrying…" : "Try again"}
    </Button>
  )
}
