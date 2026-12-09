import { AuditView } from "@/components/modules/audit-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadAudit, loadPortalPage } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage("/audit", searchParams, loadAudit, [
    "super_admin",
  ])
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/audit"} />
  const { data } = result
  return <AuditView data={data} />
}
