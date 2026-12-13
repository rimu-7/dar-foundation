import { DashboardView } from "@/components/modules/dashboard-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import {
  loadDashboard,
  loadPortalPage,
  shiftLabel,
} from "@/lib/api/server-loaders"
import { hasAdminAccess } from "@/lib/permissions"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/dashboard",
    searchParams,
    loadDashboard,
    undefined
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/dashboard"} />
  const { data, session } = result
  return (
    <DashboardView
      role={session.user.role}
      isAdminViewer={hasAdminAccess(session.user, session.profile)}
      shiftSummary={shiftLabel(session)}
      data={data}
    />
  )
}
