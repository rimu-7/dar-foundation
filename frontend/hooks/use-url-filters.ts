"use client"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState, type SetStateAction } from "react"

/** Batch simultaneous filter edits; the URL is the authoritative committed state. */
export function useUrlFilters<T extends Record<string, string>>(defaults: T) {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams()
  const source = params.toString()
  const read = () =>
    Object.fromEntries(
      Object.entries(defaults).map(([key, fallback]) => [
        key,
        params.get(key) ?? fallback,
      ])
    ) as T
  const [draft, setDraft] = useState({ source, values: read() })
  if (draft.source !== source) setDraft({ source, values: read() })
  const values = draft.source === source ? draft.values : read()
  const encoded = JSON.stringify(values)
  useEffect(() => {
    const next = new URLSearchParams(source)
    let changed = false
    for (const [key, value] of Object.entries(JSON.parse(encoded) as T)) {
      if ((next.get(key) ?? defaults[key]) !== value) {
        changed = true
        next.set(key, value)
      }
    }
    if (!changed) return
    next.delete("page")
    const timer = setTimeout(
      () => router.replace(`${pathname}?${next}`, { scroll: false }),
      250
    )
    return () => clearTimeout(timer)
    // Defaults are fixed field definitions; source and encoded capture current values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, encoded, pathname, router])
  function setFilter<K extends keyof T>(key: K, action: SetStateAction<T[K]>) {
    setDraft((previous) => ({
      ...previous,
      values: {
        ...previous.values,
        [key]:
          typeof action === "function" ? action(previous.values[key]) : action,
      },
    }))
  }
  return { values, setFilter }
}
