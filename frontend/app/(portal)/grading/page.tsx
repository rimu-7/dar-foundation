import { gradingReadouts } from "@/components/modules/directory-readouts"
import { GradingView } from "@/components/modules/grading-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadGrading, loadPortalPage } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage("/grading", searchParams, loadGrading, [
    "super_admin",
    "supervisor",
  ])
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/grading"} />
  const { data, params } = result
  return (
    <GradingView
      initialEmployeeId={params.get("employee") ?? undefined}
      rowHeaders={gradingReadouts(data)}
      data={data}
    />
  )
}
