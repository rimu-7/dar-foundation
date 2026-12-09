"use client"
import { useState } from "react"
import { Button } from "./ui/button"
export function CopyButton({ value }: { value: string }) {
  const [status, setStatus] = useState("")
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setStatus("Copied")
          } catch {
            setStatus("Copy unavailable. Select the ID to copy it.")
          }
        }}
      >
        Copy ID
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {status}
      </span>
    </span>
  )
}
