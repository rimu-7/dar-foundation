import { EmployeeIdentity } from "@/components/employee-identity"
import { MarkdownDocument } from "@/components/markdown-document"
import { Badge } from "@/components/ui/badge"
import { extractMarkdownSummary } from "@/lib/markdown"
import { ROLE_LABELS, type AppRole } from "@/lib/permissions"
import { formatDurationMinutes } from "@/lib/timezone"
import type { LeavePagePayload } from "@/lib/types/leave"
import type {
  AttendanceData,
  EmployeesData,
  GradingData,
} from "@/lib/types/portal"
import type { TasksPagePayload } from "@/lib/types/tasks"
import type { ReactNode } from "react"
import "server-only"

function Row({
  identity,
  children,
}: {
  identity: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0 sm:max-w-sm">{identity}</div>
      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
        {children}
      </div>
    </div>
  )
}
function Status({ value }: { value: string }) {
  return (
    <Badge
      className="capitalize"
      variant={
        ["completed", "approved", "present", "active"].includes(value)
          ? "default"
          : ["late", "rejected", "inactive"].includes(value)
            ? "destructive"
            : "outline"
      }
    >
      {value.replaceAll("_", " ")}
    </Badge>
  )
}
export function employeeReadouts(data: EmployeesData, currentUserId: string) {
  return Object.fromEntries(
    data.employees.map((emp) => [
      emp.profileId,
      <Row
        key={emp.profileId}
        identity={
          <EmployeeIdentity
            name={emp.name}
            image={emp.image}
            code={emp.employeeCode}
            subtitle={emp.jobTitle + " · " + emp.email}
            isCurrentUser={emp.profileId === currentUserId}
            href={"/employees/" + emp.profileId}
          />
        }
      >
        {emp.role === "supervisor" && emp.isAdminDelegate ? (
          <Badge variant="default">Supervisor · Admin</Badge>
        ) : (
          <Badge variant="outline">
            {ROLE_LABELS[emp.role as AppRole] ?? emp.role}
          </Badge>
        )}
        <Badge variant="outline">{emp.departmentCode}</Badge>
        <Status value={emp.isActive && !emp.banned ? "active" : "inactive"} />
      </Row>,
    ])
  )
}
export function attendanceReadouts(data: AttendanceData, role: AppRole) {
  return Object.fromEntries(
    data.history.map((row) => [
      row.id,
      <Row
        key={row.id}
        identity={
          <EmployeeIdentity
            name={row.employeeName}
            image={row.employeeImage}
            code={row.employeeCode}
            subtitle={
              row.attendanceDate + " · " + (row.shiftName ?? "No Shift")
            }
            href={
              role !== "employee" ? "/employees/" + row.employeeId : undefined
            }
          />
        }
      >
        {row.checkInManualLocation && (
          <Badge variant="outline" className="max-w-44 truncate">
            {row.checkInManualLocation}
          </Badge>
        )}
        <Status value={row.status} />
        {row.isEarlyCheckout && (
          <Badge
            variant="outline"
            className="border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300"
          >
            Early Check-Out
            {row.earlyCheckoutMinutes
              ? ` (-${formatDurationMinutes(row.earlyCheckoutMinutes)})`
              : ""}
          </Badge>
        )}
        {!!row.checkoutUndoCount && (
          <Badge
            variant="outline"
            className="border-orange-500/50 bg-orange-500/10 text-orange-800 dark:text-orange-300"
          >
            Undone ({row.checkoutUndoCount}×)
          </Badge>
        )}
        {row.isAdminAdjusted && (
          <Badge
            variant="outline"
            className="border-primary/40 bg-primary/10 text-primary"
          >
            Admin Adjusted
          </Badge>
        )}
        {!!row.lateMinutes && (
          <Badge variant="outline">+{row.lateMinutes}m late</Badge>
        )}
        <Badge variant="secondary">
          {formatDurationMinutes(row.workedMinutes)}
        </Badge>
      </Row>,
    ])
  )
}
export function gradingReadouts(data: GradingData) {
  return Object.fromEntries(
    data.items.map((item) => [
      item.employeeId,
      <Row
        key={item.employeeId}
        identity={
          <EmployeeIdentity
            name={item.name}
            image={item.image}
            code={item.employeeCode}
            subtitle={item.jobTitle}
            href={"/employees/" + item.employeeId}
          />
        }
      >
        {item.isOnApprovedLeave && (
          <Badge variant="outline">Approved Leave</Badge>
        )}
        <Status value={item.attendance?.status ?? "No Check-In"} />
        <Status value={item.report?.status ?? "Report Missing"} />
        {item.grade ? (
          <>
            <Badge variant="outline">
              {item.grade.isAutoCalculated
                ? "Provisional · awaiting review"
                : "Supervisor reviewed"}
            </Badge>
            <Badge
              variant={
                item.grade.letterGrade === "F" ? "destructive" : "default"
              }
            >
              {item.grade.letterGrade} ({item.grade.totalScore}/100)
            </Badge>
          </>
        ) : (
          <Badge variant="outline">
            Provisional estimate: {item.autoSuggested.letterGrade} (
            {item.autoSuggested.totalScore})
          </Badge>
        )}
      </Row>,
    ])
  )
}
function scopedTasks(data: TasksPagePayload) {
  return [
    ...new Map(
      [...data.allOrgTasks, ...data.inboxTasks, ...data.sentTasks].map(
        (task) => [task.id, task]
      )
    ).values(),
  ]
}
export function taskReadouts(data: TasksPagePayload) {
  return Object.fromEntries(
    scopedTasks(data).map((task) => [
      task.id,
      <div
        key={task.id}
        className="flex min-w-0 flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between"
      >
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-semibold break-words">{task.title}</p>
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {extractMarkdownSummary(task.contentMarkdown)}
          </p>
          <div className="flex flex-wrap gap-3">
            <div className="flex max-w-full min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span>From:</span>
              <EmployeeIdentity
                name={task.senderName}
                image={task.senderImage}
                code={task.senderCode}
                size="xs"
                href={
                  (data.viewerRole === "super_admin" ||
                    data.viewerRole === "supervisor") &&
                  task.senderRole !== "super_admin"
                    ? "/employees/" + task.senderProfileId
                    : undefined
                }
              />
            </div>
            <div className="flex max-w-full min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span>To:</span>
              <EmployeeIdentity
                name={task.recipientName}
                image={task.recipientImage}
                code={task.recipientCode}
                size="xs"
                href={
                  data.viewerRole !== "employee"
                    ? "/employees/" + task.recipientProfileId
                    : undefined
                }
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 xl:max-w-xs xl:justify-end">
          {task.parentTaskId && (
            <Badge variant="outline">From Admin Directive</Badge>
          )}
          {task.isOverdue && (
            <Badge variant="destructive">Overdue ({task.daysOverdue}d)</Badge>
          )}
          {task.isDueToday && <Badge variant="outline">Due Today</Badge>}
          {task.dueDate && <Badge variant="outline">Due {task.dueDate}</Badge>}
          {!!task.delegatedChildCount && (
            <Badge variant="outline">
              {task.delegatedChildCount} team sub-tasks
            </Badge>
          )}
          <Status value={task.priority} />
          <Status value={task.status} />
          {task.isEdited && <Badge variant="secondary">Edited</Badge>}
        </div>
      </div>,
    ])
  )
}
export function taskBriefs(data: TasksPagePayload) {
  return Object.fromEntries(
    scopedTasks(data).map((task) => [
      task.id,
      <MarkdownDocument key={task.id} content={task.contentMarkdown} />,
    ])
  )
}
export function leaveReadouts(data: LeavePagePayload) {
  return Object.fromEntries(
    [...data.myRequests, ...data.teamRequests].map((req) => [
      req.id,
      <Row
        key={req.id}
        identity={
          <EmployeeIdentity
            name={req.employeeName}
            image={req.employeeImage}
            code={req.employeeCode}
            subtitle={req.jobTitle + " · " + req.departmentCode}
            href={
              data.viewerRole === "super_admin" ||
              data.viewerRole === "supervisor"
                ? "/employees/" + req.employeeId
                : undefined
            }
          />
        }
      >
        <Status value={req.leaveType} />
        <Badge variant="outline">
          {req.startDate} → {req.endDate} ({req.totalDays}d)
        </Badge>
        <Status value={req.status} />
        {req.isEdited && <Badge variant="secondary">Edited</Badge>}
      </Row>,
    ])
  )
}
