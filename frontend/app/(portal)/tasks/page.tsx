import {
  taskBriefs,
  taskReadouts,
} from "@/components/modules/directory-readouts"
import { TasksView } from "@/components/modules/tasks-view"
import { PortalReadFailure } from "@/components/portal-read-failure"
import type { PageProps } from "@/lib/api/paths"
import { loadPortalPage, loadTasks } from "@/lib/api/server-loaders"

export default async function Page({ searchParams }: PageProps) {
  const result = await loadPortalPage(
    "/tasks",
    searchParams,
    loadTasks,
    undefined
  )
  if (result.error)
    return <PortalReadFailure error={result.error} pathname={"/tasks"} />
  const { data } = result
  return (
    <TasksView
      rowHeaders={taskReadouts(data)}
      briefs={taskBriefs(data)}
      data={data}
    />
  )
}
