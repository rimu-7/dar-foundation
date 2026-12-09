"use client"

import { ApiError, apiRequest } from "@/lib/api/client"
import type { PortalSession } from "@/lib/types/session"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createContext, useContext, useEffect, type ReactNode } from "react"

function useSessionQuery(initialSession?: PortalSession) {
  return useQuery({
    queryKey: ["session"],
    queryFn: async ({ signal }): Promise<PortalSession | null> => {
      try {
        return await apiRequest<PortalSession>("/me", { signal })
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.details?.code === "ACCOUNT_INACTIVE")
        )
          return null
        throw error
      }
    },
    initialData: initialSession,
    staleTime: 30_000,
  })
}

const AuthContext = createContext<ReturnType<typeof useSessionQuery> | null>(
  null
)
export function AuthProvider({
  children,
  initialSession,
}: {
  children: ReactNode
  initialSession?: PortalSession
}) {
  const session = useSessionQuery(initialSession)
  const queryClient = useQueryClient()
  useEffect(() => {
    if (initialSession) queryClient.setQueryData(["session"], initialSession)
  }, [initialSession, queryClient])
  return <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
}
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error("AuthProvider is required")
  return context
}
