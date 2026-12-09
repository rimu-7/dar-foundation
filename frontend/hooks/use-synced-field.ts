"use client"
import { useState, type SetStateAction } from "react"
/** Editable filter draft that follows committed URL/data changes, including browser history. */
export function useSyncedField<T>(
  value: T
): [T, (action: SetStateAction<T>) => void] {
  const [state, setState] = useState({ source: value, value })
  if (!Object.is(state.source, value)) setState({ source: value, value })
  return [
    Object.is(state.source, value) ? state.value : value,
    (action) =>
      setState((previous) => ({
        ...previous,
        value:
          typeof action === "function"
            ? (action as (previous: T) => T)(previous.value)
            : action,
      })),
  ]
}
