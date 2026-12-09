import { notFound, redirect } from "next/navigation"
import "server-only"
import { requirePortalSession } from "../auth-server"
import type { AppRole } from "../permissions"
import type { PageLoader } from "../types/loaders"
import { createLoaders } from "./adapters"
import { projectPortalData } from "./contracts"
import { ApiError } from "./errors"
import { modulePath, pageSearch, type PageSearch } from "./paths"
import { serverApiRequest } from "./server"
export { rankingTab, shiftLabel } from "./presentation"

export const {
  loadDashboard,
  loadEmployees,
  loadShifts,
  loadAttendance,
  loadReports,
  loadGrading,
  loadTasks,
  loadLeave,
  loadAudit,
  loadAnalytics,
  loadRankings,
  loadEmployeeDetail,
} = createLoaders(serverApiRequest)

export async function loadPortalPage<T>(
  pathname: string,
  search: Promise<PageSearch>,
  loader: PageLoader<T>,
  roles?: readonly AppRole[],
  route: Record<string, string> = {}
) {
  const params = pageSearch(await search)
  const session = await requirePortalSession(
    modulePath(pathname, params),
    roles
  )
  try {
    const data = await loader(
      params,
      session,
      AbortSignal.timeout(30_000),
      route
    )
    return {
      data: projectPortalData(pathname, data),
      session,
      params,
      error: null,
    }
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401)
        redirect(
          `/login?next=${encodeURIComponent(modulePath(pathname, params))}`
        )
      if (error.details?.code === "PASSWORD_CHANGE_REQUIRED")
        redirect("/change-password")
      if (error.status === 404) notFound()
      return {
        data: null,
        session,
        params,
        error: {
          status: error.status,
          message: error.message,
          requestId: error.requestId,
          retryAfter: error.retryAfter,
        },
      }
    }
    throw error
  }
}
