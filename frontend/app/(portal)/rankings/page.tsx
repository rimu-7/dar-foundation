import { RankingsView } from "@/components/modules/rankings-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import {
  loadPortalPage,
  loadRankings,
  rankingTab,
} from "@/lib/api/server-loaders"
import { hasAdminAccess } from "@/lib/permissions"
export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage("/rankings", searchParams, loadRankings)
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/rankings"} />
  const { data, session, params } = result
  return (
    <RankingsView
      key={session.user.id + ":" + session.user.role}
      role={session.user.role}
      hasAdminAccess={hasAdminAccess(session.user, session.profile)}
      data={data}
      initialTab={rankingTab(params.get("tab"))}
      selection={{
        day: params.get("day") ?? data.selectedDay,
        period: params.get("period") ?? data.selectedPeriodKey,
        dailyWindow: params.get("dailyMonth") ?? "last30",
      }}
    />
  )
}
