import { QueryClient } from "@tanstack/react-query"
import { ApiError } from "./client"

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: (count, error) =>
          count < 1 &&
          (!(error instanceof ApiError) ||
            error.status === 0 ||
            error.status >= 500),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  })
}

let browserClient: QueryClient | undefined
export function getQueryClient() {
  if (typeof window === "undefined") return createQueryClient()
  return (browserClient ??= createQueryClient())
}

export async function refreshPortalData() {
  await getQueryClient().invalidateQueries({
    queryKey: ["portal"],
    refetchType: "active",
  })
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("portal:data-changed"))
}
