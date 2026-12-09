"use client"

import { createAuthClient } from "better-auth/react"
import { API_ORIGIN } from "@/lib/api/client"
import { getQueryClient } from "@/lib/api/query-client"

export const authClient = createAuthClient({
  baseURL: API_ORIGIN,
  fetchOptions: { credentials: "include" },
})

export const { signIn, useSession } = authClient
export async function signOut(
  options?: Parameters<typeof authClient.signOut>[0]
) {
  const result = await authClient.signOut(options)
  if (result.error)
    throw new Error(
      result.error.message || "Unable to sign out. Please try again."
    )
  const client = getQueryClient()
  await client.cancelQueries()
  client.clear()
  client.setQueryData(["session"], null)
  return result
}
