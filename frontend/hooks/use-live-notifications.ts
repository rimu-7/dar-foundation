"use client"

import { API_ORIGIN, ApiError, apiRequest } from "@/lib/api/client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { startTransition, useEffect, useRef, useState } from "react"

export interface LiveNotificationEntry {
  id: string
  title: string
  message: string
  type?: string
  href: string | null
  isRead: boolean
  createdAt?: string
}

export interface LiveNotificationsPayload {
  notifications: LiveNotificationEntry[]
  unreadCount: number
  byType?: Record<string, number>
  rankingsPublished?: boolean
}

interface StreamRegistryEntry {
  source: EventSource
  refCount: number
  connected: boolean
  listeners: Set<(connected: boolean) => void>
  domainListeners: Set<(tags: string[]) => void>
}

const activeStreams = new Map<string, StreamRegistryEntry>()

function acquireLiveStream(
  userId: string,
  client: ReturnType<typeof useQueryClient>
): StreamRegistryEntry {
  let entry = activeStreams.get(userId)
  if (!entry) {
    const source = new EventSource(
      `${API_ORIGIN}/api/v1/notifications/stream`,
      { withCredentials: true }
    )
    entry = {
      source,
      refCount: 0,
      connected: false,
      listeners: new Set(),
      domainListeners: new Set(),
    }
    const currentEntry = entry
    source.onopen = () => {
      currentEntry.connected = true
      for (const cb of currentEntry.listeners) cb(true)
    }
    source.onerror = () => {
      currentEntry.connected = false
      for (const cb of currentEntry.listeners) cb(false)
    }
    source.addEventListener("notifications", (event) => {
      try {
        const payload = JSON.parse(
          (event as MessageEvent<string>).data
        ) as LiveNotificationsPayload
        const prev = client.getQueryData<LiveNotificationsPayload>([
          "notifications",
          userId,
        ])
        client.setQueryData(["notifications", userId], payload)
        // If unreadCount or latest notification changed, also notify domain listeners
        if (
          prev &&
          (prev.unreadCount !== payload.unreadCount ||
            prev.notifications[0]?.id !== payload.notifications[0]?.id)
        ) {
          for (const cb of currentEntry.domainListeners) cb(["notifications"])
        }
      } catch {
        /* Ignore malformed SSE frames. */
      }
    })
    source.addEventListener("invalidate", (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          tags?: string[]
        }
        if (Array.isArray(payload.tags) && payload.tags.length > 0) {
          for (const cb of currentEntry.domainListeners) cb(payload.tags)
        }
      } catch {
        /* Ignore malformed SSE frames. */
      }
    })
    activeStreams.set(userId, entry)
  }
  entry.refCount++
  return entry
}

function releaseLiveStream(userId: string) {
  const current = activeStreams.get(userId)
  if (!current) return
  current.refCount--
  if (current.refCount <= 0) {
    current.source.close()
    activeStreams.delete(userId)
  }
}

function getRelevantTagsForPath(pathname: string): readonly string[] {
  if (pathname.startsWith("/tasks")) return ["tasks", "employees"]
  if (pathname.startsWith("/attendance"))
    return ["attendance", "employees", "shifts", "departments"]
  if (pathname.startsWith("/reports/daily"))
    return ["reports", "attendance", "grades"]
  if (pathname.startsWith("/leave")) return ["leave", "attendance"]
  if (pathname.startsWith("/grading"))
    return ["grades", "reports", "attendance", "leave", "rankings"]
  if (pathname.startsWith("/rankings"))
    return ["rankings", "grades", "settings", "employees"]
  if (pathname.startsWith("/employees"))
    return ["employees", "departments", "shifts"]
  if (pathname.startsWith("/shifts")) return ["shifts", "departments"]
  if (pathname.startsWith("/audit")) return ["audit"]
  if (pathname.startsWith("/analytics"))
    return ["attendance", "reports", "grades", "leave", "employees"]
  // Dashboard & default fallback listen to all operational tags
  return [
    "attendance",
    "reports",
    "grades",
    "employees",
    "tasks",
    "leave",
    "rankings",
    "settings",
  ]
}

/**
 * Automatically refreshes the active Next.js App Router page + React Query cache
 * whenever the backend broadcasts a relevant domain invalidation over SSE.
 */
export function useLiveRouteSync(userId: string, pathname: string) {
  const router = useRouter()
  const client = useQueryClient()
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return
    }

    const entry = acquireLiveStream(userId, client)
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    let staleWhileHidden = false

    const triggerRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        void client.invalidateQueries({
          queryKey: ["portal"],
          refetchType: "active",
        })
        startTransition(() => {
          router.refresh()
        })
      }, 250)
    }

    const onInvalidate = (tags: string[]) => {
      const relevant = getRelevantTagsForPath(pathnameRef.current)
      const matchesRoute =
        tags.includes("notifications") ||
        tags.some((t) => relevant.includes(t))
      if (!matchesRoute) return

      if (tags.includes("employees") || tags.includes("settings")) {
        void client.invalidateQueries({ queryKey: ["session"] })
      }

      if (document.visibilityState === "hidden") {
        staleWhileHidden = true
        return
      }
      triggerRefresh()
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && staleWhileHidden) {
        staleWhileHidden = false
        triggerRefresh()
      }
    }

    entry.domainListeners.add(onInvalidate)
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      entry.domainListeners.delete(onInvalidate)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      releaseLiveStream(userId)
    }
  }, [userId, client, router])
}

export function useLiveNotifications(userId: string) {
  const client = useQueryClient()
  const [isLive, setIsLive] = useState(false)
  const [incomingToast, setIncomingToast] =
    useState<LiveNotificationEntry | null>(null)
  const knownIdsRef = useRef<Set<string> | null>(null)

  const query = useQuery<LiveNotificationsPayload>({
    queryKey: ["notifications", userId],
    queryFn: ({ signal }) =>
      apiRequest<LiveNotificationsPayload>("/notifications", { signal }),
    staleTime: 10_000,
    refetchInterval: isLive ? 60_000 : 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (query.error instanceof ApiError && query.error.status === 401) {
      client.setQueryData(["session"], null)
    }
  }, [query.error, client])

  // Detect brand-new unread notifications for instant toast banner
  useEffect(() => {
    const items = query.data?.notifications
    if (!items) return
    if (knownIdsRef.current === null) {
      knownIdsRef.current = new Set(items.map((item) => item.id))
      return
    }
    const freshUnread = items.find(
      (item) => !item.isRead && !knownIdsRef.current!.has(item.id)
    )
    for (const item of items) knownIdsRef.current.add(item.id)
    if (freshUnread) {
      setIncomingToast(freshUnread)
    }
  }, [query.data])

  // Single shared EventSource per userId across Sidebar + Topbar Bell + Route Sync
  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return
    }

    const entry = acquireLiveStream(userId, client)
    const onStatus = (connected: boolean) => setIsLive(connected)
    entry.listeners.add(onStatus)
    setIsLive(entry.connected)

    return () => {
      entry.listeners.delete(onStatus)
      releaseLiveStream(userId)
    }
  }, [userId, client])

  return {
    ...query,
    isLive,
    unreadCount: query.data?.unreadCount ?? 0,
    byType: query.data?.byType ?? {},
    notifications: query.data?.notifications ?? [],
    incomingToast,
    dismissToast: () => setIncomingToast(null),
  }
}
