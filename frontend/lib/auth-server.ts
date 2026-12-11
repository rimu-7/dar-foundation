import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"
import "server-only"
import { projectPortalData } from "./api/contracts"
import { ApiError } from "./api/errors"
import { authCookieHeader } from "./api/paths"
import { serverApiRequest } from "./api/server"
import { safeReturnPath } from "./navigation"
import { hasAdminAccess, type AppRole } from "./permissions"
import type { PortalSession } from "./types/session"

export const getPortalSession = cache(
  async (): Promise<PortalSession | null> => {
    if (!authCookieHeader((await cookies()).getAll())) return null
    try {
      return projectPortalData(
        "/session",
        await serverApiRequest<PortalSession>("/me")
      )
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.details?.code === "ACCOUNT_INACTIVE")
      )
        return null
      throw error
    }
  }
)

export async function requirePortalSession(
  returnPath: string,
  roles?: readonly AppRole[],
  passwordPage = false
) {
  const session = await getPortalSession()
  if (!session)
    redirect(`/login?next=${encodeURIComponent(safeReturnPath(returnPath))}`)
  if (session.user.banned || (session.profile && !session.profile.isActive))
    redirect("/login?error=inactive")
  if (session.user.mustChangePassword && !passwordPage)
    redirect("/change-password")
  if (!session.user.mustChangePassword && passwordPage) redirect("/dashboard")
  if (
    roles &&
    !roles.includes(session.user.role) &&
    !(roles.includes("super_admin") && hasAdminAccess(session.user, session.profile))
  )
    redirect("/dashboard")
  return session
}
