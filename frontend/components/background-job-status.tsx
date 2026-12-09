"use client"
import { useBackgroundJob } from "@/hooks/use-background-job"
import { API_ORIGIN } from "@/lib/api/client"
import {
  forgetJob,
  jobSnapshot,
  subscribeJobs,
  trackedJobs,
  type TrackedJob,
} from "@/lib/api/job-registry"
import { refreshPortalData } from "@/lib/api/query-client"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { Button } from "./ui/button"
function JobStatus({ userId, job }: { userId: string; job: TrackedJob }) {
  const query = useBackgroundJob(userId, job.id)
  const completed = query.data?.job.status === "succeeded"
  const refreshed = useRef(false)
  useEffect(() => {
    if (completed && !refreshed.current) {
      refreshed.current = true
      void refreshPortalData()
    }
  }, [completed])
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
      <p className="min-w-0 flex-1" role="status">
        {query.error
          ? "Status unavailable; the job may still be running."
          : completed
            ? "Background job completed."
            : query.data?.job.status === "failed"
              ? "Job failed. Contact an administrator with its ID."
              : "Processing in the background…"}{" "}
        <span className="font-mono text-xs break-all">{job.id}</span>
      </p>
      {completed && job.download && (
        <a
          className="text-primary underline underline-offset-4"
          href={`${API_ORIGIN}/api/v1/jobs/${encodeURIComponent(job.id)}/download`}
        >
          Download CSV
        </a>
      )}
      {query.error && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          Check again
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => forgetJob(userId, job.id)}
      >
        Dismiss
      </Button>
    </div>
  )
}
export function BackgroundJobStatus({ userId }: { userId: string }) {
  const raw = useSyncExternalStore(
    subscribeJobs,
    () => jobSnapshot(userId),
    () => "[]"
  )
  const jobs = trackedJobs(raw)
  return jobs.length ? (
    <aside aria-label="Background jobs" className="space-y-2">
      {jobs.map((job) => (
        <JobStatus key={job.id} userId={userId} job={job} />
      ))}
    </aside>
  ) : null
}
