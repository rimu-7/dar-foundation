import { DailyReportsView } from "@/components/modules/daily-reports-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadPortalPage, loadReports } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/reports/daily",
    searchParams,
    loadReports,
    undefined
  )
  if (result.error)
    return (
      <PortalReadFailure error={result.error} pathname={"/reports/daily"} />
    )
  const { data, session } = result
  return (
    <DailyReportsView
      key={session.user.id}
      role={session.user.role}
      draftScopeKey={`${session.user.id}:${data.todayEat}`}
      data={data}
    />
  )
}
