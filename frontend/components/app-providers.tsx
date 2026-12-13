"use client"

import { getQueryClient } from "@/lib/api/query-client"
import { QueryClientProvider } from "@tanstack/react-query"
import { NextToast } from "next-toast"

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      {children}
      <NextToast position="bottom-right" richColors closeButton maxVisible={4} />
    </QueryClientProvider>
  )
}
