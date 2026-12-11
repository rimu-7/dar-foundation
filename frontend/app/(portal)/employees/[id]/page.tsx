import { EmployeeProfileView } from "@/components/modules/employee-profile-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadEmployeeDetail, loadPortalPage } from "@/lib/api/server-loaders"
import { hasAdminAccess } from "@/lib/permissions"
export default async function Page({
  params,
  searchParams,
}: PageProps & { params: Promise<{ id: string }> }) {
  const { id } = await params
  const result = await loadPortalPage(
    `/employees/${encodeURIComponent(id)}`,
    searchParams,
    loadEmployeeDetail,
    undefined,
    { id }
  )
  if (result.error)
    return (
      <PortalReadFailure
        error={result.error}
        pathname={`/employees/${encodeURIComponent(id)}`}
      />
    )
  const { data, session } = result
  return (
    <EmployeeProfileView
      data={data}
      viewerId={session.user.id}
      viewerRole={session.user.role}
      viewerHasAdminAccess={hasAdminAccess(session.user, session.profile)}
    />
  )
}
