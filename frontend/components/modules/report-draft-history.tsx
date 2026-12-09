"use client"
import { Button } from "@/components/ui/button"
import {
  savedReportHistory,
  subscribeOfflineStorage,
} from "@/lib/offline-draft"
import { useState, useSyncExternalStore } from "react"
export function ReportDraftHistory({
  userId,
  today,
}: {
  userId: string
  today: string
}) {
  const raw = useSyncExternalStore(
    subscribeOfflineStorage,
    () => savedReportHistory(userId, today),
    () => "[]"
  )
  const [notice, setNotice] = useState("")
  const entries = JSON.parse(raw) as Array<{
    date: string
    draft: string | null
    outbox: unknown[]
  }>
  if (!entries.length) return null
  return (
    <section className="space-y-2 rounded-lg border border-border bg-muted/20 p-4">
      <h2 className="text-sm font-semibold">
        Saved work from previous office dates
      </h2>
      <p className="text-xs text-muted-foreground">
        These drafts will not be submitted as today’s work. Review or copy them
        for your supervisor.
      </p>
      {entries.map((entry) => {
        let draft: unknown
        try {
          draft = entry.draft ? JSON.parse(entry.draft) : null
        } catch {
          draft = entry.draft
        }
        const text = JSON.stringify(
          { officeDate: entry.date, draft, queuedReports: entry.outbox },
          null,
          2
        )
        return (
          <details
            key={entry.date}
            className="rounded-lg border border-border p-3"
          >
            <summary className="cursor-pointer text-sm">{entry.date}</summary>
            <pre className="my-3 max-h-72 overflow-auto text-xs break-words whitespace-pre-wrap">
              {text}
            </pre>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text)
                  setNotice("Saved work copied.")
                } catch {
                  setNotice("Copy unavailable. Select and copy the text above.")
                }
              }}
            >
              Copy saved work
            </Button>
          </details>
        )
      })}
      <p role="status" className="text-xs text-muted-foreground">
        {notice}
      </p>
    </section>
  )
}
