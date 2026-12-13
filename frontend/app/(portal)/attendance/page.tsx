import { AttendanceView } from "@/components/modules/attendance-view"
import { attendanceReadouts } from "@/components/modules/directory-readouts"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import {
  loadAttendance,
  loadPortalPage,
  shiftLabel,
} from "@/lib/api/server-loaders"
import { hasAdminAccess } from "@/lib/permissions"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/attendance",
    searchParams,
    loadAttendance,
    undefined
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/attendance"} />
  const { data, session } = result
  return (
    <AttendanceView
      role={session.user.role}
      viewerId={session.user.id}
      hasAdminAccess={hasAdminAccess(session.user, session.profile)}
      isOwnerSuperAdmin={session.user.role === "super_admin"}
      shiftLabel={shiftLabel(session)}
      rowHeaders={attendanceReadouts(data, session.user.role)}
      data={data}
    />
  )
}
