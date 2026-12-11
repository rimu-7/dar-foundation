import { ShiftsView } from "@/components/modules/shifts-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadPortalPage, loadShifts } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage("/shifts", searchParams, loadShifts, [
    "super_admin",
  ])
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/shifts"} />
  const { data, session } = result
  return (
    <ShiftsView
      data={data}
      viewerId={session.user.id}
      isOwnerSuperAdmin={session.user.role === "super_admin"}
    />
  )
}
