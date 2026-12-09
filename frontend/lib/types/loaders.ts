import type { PortalSession } from "./session"
export type ApiRequest = <T>(path: string, init?: RequestInit) => Promise<T>
export type PageLoader<T> = (
  params: URLSearchParams,
  session: PortalSession,
  signal: AbortSignal,
  route: Record<string, string | string[] | undefined>
) => Promise<T>
