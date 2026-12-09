import { employeeReadouts } from "@/components/modules/directory-readouts"
import { EmployeesView } from "@/components/modules/employees-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadEmployees, loadPortalPage } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/employees",
    searchParams,
    loadEmployees,
    ["super_admin"]
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/employees"} />
  const { data, session } = result
  return (
    <EmployeesView
      currentUserId={session.user.id}
      todayEat={session.eatDate}
      rowHeaders={employeeReadouts(data, session.user.id)}
      data={data}
    />
  )
}
