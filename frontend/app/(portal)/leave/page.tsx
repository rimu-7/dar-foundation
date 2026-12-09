import { leaveReadouts } from "@/components/modules/directory-readouts"
import { LeaveView } from "@/components/modules/leave-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadLeave, loadPortalPage } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/leave",
    searchParams,
    loadLeave,
    undefined
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/leave"} />
  const { data } = result
  return <LeaveView rowHeaders={leaveReadouts(data)} data={data} />
}
