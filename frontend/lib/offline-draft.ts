"use client"

import * as React from "react"
import { isSafeHttpsUrl } from "@/lib/validation"

export interface DailyReportLocalDraft {
  plannedActivities?: string
  completedActivities?: string
  pendingActivities?: string
  challengesAndComments?: string
  attachmentUrls?: string[]
  updatedAt: string
}

export interface MorningOutboxPayload {
  expectedReportDate: string
  plannedActivities: string
  morningWorkLocation: string
}

export interface EveningOutboxPayload {
  expectedReportDate: string
  completedActivities: string
  pendingActivities: string
  challengesAndComments: string
  attachmentUrls: string[]
}

export type DailyReportOutboxItem =
  | {
      id: string
      kind: "morning"
      payload: MorningOutboxPayload
      queuedAt: string
      lastError?: string
    }
  | {
      id: string
      kind: "evening"
      payload: EveningOutboxPayload
      queuedAt: string
      lastError?: string
    }

const DRAFT_PREFIX = "dcf:report-draft:v1:"
const OUTBOX_PREFIX = "dcf:report-outbox:v1:"
const SYNC_EVENT = "dcf-offline-storage-updated"

function subscribeOnlineStatus(callback: () => void) {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("online", callback)
  window.addEventListener("offline", callback)
  return () => {
    window.removeEventListener("online", callback)
    window.removeEventListener("offline", callback)
  }
}

function getOnlineSnapshot() {
  if (typeof navigator === "undefined") return true
  return navigator.onLine
}

export function useOnlineStatus(): boolean {
  return React.useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    () => true
  )
}

export function subscribeOfflineStorage(callback: () => void) {
  if (typeof window === "undefined") return () => {}
  const onStorage = () => callback()
  window.addEventListener("storage", onStorage)
  window.addEventListener(SYNC_EVENT, onStorage)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(SYNC_EVENT, onStorage)
  }
}

function emitOfflineStorageChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SYNC_EVENT))
  }
}

function readRawStorage(key: string): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeLocalReportDraft(
  scopeKey: string,
  patch: Omit<DailyReportLocalDraft, "updatedAt">
) {
  if (typeof window === "undefined" || !scopeKey) return false
  try {
    const key = `${DRAFT_PREFIX}${scopeKey}`
    const currentRaw = window.localStorage.getItem(key)
    const current: Partial<DailyReportLocalDraft> = currentRaw
      ? (JSON.parse(currentRaw) as Partial<DailyReportLocalDraft>)
      : {}
    const sanitizedPatch = patch.attachmentUrls
      ? {
          ...patch,
          attachmentUrls: patch.attachmentUrls.filter(isSafeHttpsUrl).slice(0, 3),
        }
      : patch
    const next: DailyReportLocalDraft = {
      ...current,
      ...sanitizedPatch,
      updatedAt: new Date().toISOString(),
    }
    window.localStorage.setItem(key, JSON.stringify(next))
    emitOfflineStorageChange()
    return true
  } catch {
    return false
  }
}

export function clearLocalReportDraft(
  scopeKey: string,
  part?: "morning" | "evening",
  expected?: Partial<DailyReportLocalDraft>
) {
  if (typeof window === "undefined" || !scopeKey) return
  try {
    const key = `${DRAFT_PREFIX}${scopeKey}`
    if (!part) {
      window.localStorage.removeItem(key)
      emitOfflineStorageChange()
      return
    }
    const raw = window.localStorage.getItem(key)
    if (!raw) return
    const current = JSON.parse(raw) as DailyReportLocalDraft
    if (
      expected &&
      Object.entries(expected).some(
        ([key, value]) =>
          JSON.stringify(current[key as keyof DailyReportLocalDraft]) !==
          JSON.stringify(value)
      )
    )
      return
    if (part === "morning") {
      delete current.plannedActivities
    } else {
      delete current.completedActivities
      delete current.pendingActivities
      delete current.challengesAndComments
      delete current.attachmentUrls
    }
    const hasRemaining =
      Boolean(current.plannedActivities?.trim()) ||
      Boolean(current.completedActivities?.trim()) ||
      Boolean(current.pendingActivities?.trim()) ||
      Boolean(current.challengesAndComments?.trim()) ||
      (current.attachmentUrls?.length ?? 0) > 0

    if (!hasRemaining) {
      window.localStorage.removeItem(key)
    } else {
      current.updatedAt = new Date().toISOString()
      window.localStorage.setItem(key, JSON.stringify(current))
    }
    emitOfflineStorageChange()
  } catch {
    // ignore
  }
}

export function useLocalReportDraft(
  scopeKey: string
): DailyReportLocalDraft | null {
  const raw = React.useSyncExternalStore(
    subscribeOfflineStorage,
    () => readRawStorage(`${DRAFT_PREFIX}${scopeKey}`),
    () => null
  )

  return React.useMemo(() => {
    if (!raw) return null
    try {
      return JSON.parse(raw) as DailyReportLocalDraft
    } catch {
      return null
    }
  }, [raw])
}

export function readOutboxItems(scopeKey: string): DailyReportOutboxItem[] {
  const raw = readRawStorage(`${OUTBOX_PREFIX}${scopeKey}`)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as DailyReportOutboxItem[]) : []
  } catch {
    return []
  }
}

export function pushOutboxItem(scopeKey: string, item: DailyReportOutboxItem) {
  if (typeof window === "undefined" || !scopeKey) return false
  try {
    const existing = readOutboxItems(scopeKey).filter(
      (entry) => entry.kind !== item.kind
    )
    const next = [...existing, item]
    window.localStorage.setItem(
      `${OUTBOX_PREFIX}${scopeKey}`,
      JSON.stringify(next)
    )
    emitOfflineStorageChange()
    return true
  } catch {
    return false
  }
}

export function removeOutboxItem(scopeKey: string, id: string) {
  if (typeof window === "undefined" || !scopeKey) return
  try {
    const next = readOutboxItems(scopeKey).filter((entry) => entry.id !== id)
    if (next.length === 0) {
      window.localStorage.removeItem(`${OUTBOX_PREFIX}${scopeKey}`)
    } else {
      window.localStorage.setItem(
        `${OUTBOX_PREFIX}${scopeKey}`,
        JSON.stringify(next)
      )
    }
    emitOfflineStorageChange()
  } catch {
    // ignore
  }
}

export function updateOutboxItemError(
  scopeKey: string,
  id: string,
  lastError: string
) {
  if (typeof window === "undefined" || !scopeKey) return
  try {
    const next = readOutboxItems(scopeKey).map((entry) =>
      entry.id === id ? { ...entry, lastError } : entry
    )
    window.localStorage.setItem(
      `${OUTBOX_PREFIX}${scopeKey}`,
      JSON.stringify(next)
    )
    emitOfflineStorageChange()
  } catch {
    // ignore
  }
}

export function useReportOutbox(scopeKey: string): DailyReportOutboxItem[] {
  const raw = React.useSyncExternalStore(
    subscribeOfflineStorage,
    () => readRawStorage(`${OUTBOX_PREFIX}${scopeKey}`),
    () => "[]"
  )

  return React.useMemo(() => {
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as DailyReportOutboxItem[]) : []
    } catch {
      return []
    }
  }, [raw])
}

const activeSyncs = new Map<string, Promise<void>>()
export function withReportSyncLock(
  scopeKey: string,
  sync: () => Promise<void>,
  coalesce = true
): Promise<void> {
  const current = activeSyncs.get(scopeKey)
  if (coalesce && current) return current
  if (typeof navigator === "undefined" || !navigator.locks)
    return Promise.reject(
      new Error(
        "Automatic sync is unavailable in this browser. Keep the draft and submit it manually."
      )
    )
  const work = navigator.locks
    .request("dcf:report-sync:" + scopeKey, async () => {
      await sync()
    })
    .then(() => {})
    .finally(() => {
      if (coalesce && activeSyncs.get(scopeKey) === work)
        activeSyncs.delete(scopeKey)
    })
  if (coalesce) activeSyncs.set(scopeKey, work)
  return work
}

export function savedReportHistory(userId: string, today: string): string {
  if (typeof window === "undefined") return "[]"
  try {
    const dates = new Set<string>()
    for (
      let index = 0;
      index < Math.min(window.localStorage.length, 2000);
      index++
    ) {
      const key = window.localStorage.key(index) ?? ""
      for (const prefix of [
        DRAFT_PREFIX + userId + ":",
        OUTBOX_PREFIX + userId + ":",
      ]) {
        if (key.startsWith(prefix)) {
          const date = key.slice(prefix.length)
          if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date !== today)
            dates.add(date)
        }
      }
    }
    return JSON.stringify(
      [...dates]
        .sort()
        .reverse()
        .slice(0, 60)
        .map((date) => ({
          date,
          draft: readRawStorage(DRAFT_PREFIX + userId + ":" + date),
          outbox: readOutboxItems(userId + ":" + date),
        }))
    )
  } catch {
    return "[]"
  }
}
