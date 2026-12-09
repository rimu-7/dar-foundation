import type { PortalSession } from "../types/session"
import { getQueryClient } from "./query-client"
export interface TrackedJob {
  id: string
  download: boolean
}
const fallback = new Map<string, string>()
const event = "portal:jobs-changed"
const key = (userId: string) => "dcf:jobs:v1:" + userId
export function jobSnapshot(userId: string) {
  if (fallback.has(userId)) return fallback.get(userId)!
  try {
    return localStorage.getItem(key(userId)) ?? "[]"
  } catch {
    return "[]"
  }
}
export function trackedJobs(raw: string): TrackedJob[] {
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value)
      ? value
          .filter(
            (item): item is TrackedJob =>
              !!item &&
              typeof item.id === "string" &&
              /^[a-zA-Z0-9-]{1,100}$/.test(item.id) &&
              typeof item.download === "boolean"
          )
          .slice(-10)
      : []
  } catch {
    return []
  }
}
export function subscribeJobs(callback: () => void) {
  window.addEventListener(event, callback)
  window.addEventListener("storage", callback)
  return () => {
    window.removeEventListener(event, callback)
    window.removeEventListener("storage", callback)
  }
}
function saveJobs(userId: string, jobs: TrackedJob[]) {
  const snapshot = JSON.stringify(jobs.slice(-10))
  try {
    localStorage.setItem(key(userId), snapshot)
    fallback.delete(userId)
  } catch {
    // Storage can be unavailable or full; retain all handles for this session.
    fallback.set(userId, snapshot)
  }
  window.dispatchEvent(new Event(event))
}
export function trackJob(id: string, download = false, scopeUserId?: string) {
  const session = getQueryClient().getQueryData<PortalSession | null>([
    "session",
  ])
  const userId = scopeUserId ?? session?.user.id
  if (!userId) return
  const jobs = trackedJobs(jobSnapshot(userId))
  saveJobs(userId, [...jobs.filter((job) => job.id !== id), { id, download }])
}
export function forgetJob(userId: string, id: string) {
  saveJobs(
    userId,
    trackedJobs(jobSnapshot(userId)).filter((job) => job.id !== id)
  )
}
