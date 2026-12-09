import { AnalyticsView } from "@/components/modules/analytics-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadAnalytics, loadPortalPage } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/analytics",
    searchParams,
    loadAnalytics,
    ["super_admin", "supervisor"]
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/analytics"} />
  const { data, session, params } = result
  return (
    <AnalyticsView
      userId={session.user.id}
      role={session.user.role}
      selectedSupervisorId={params.get("supervisor") ?? "all"}
      selectedEmployeeId={params.get("employee") ?? "all"}
      data={data}
    />
  )
}
