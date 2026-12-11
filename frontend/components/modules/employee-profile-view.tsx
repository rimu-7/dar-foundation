import {
  EmployeeAvatar,
  EmployeeIdentity,
} from "@/components/employee-identity"
import { AttachmentGallery } from "@/components/field-attachments"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ROLE_LABELS, isAppRole, type AppRole } from "@/lib/permissions"
import {
  computeLetterGrade,
  formatDurationMinutes,
  formatEatTime,
} from "@/lib/timezone"
import type { EmployeeDetailResponse } from "@/lib/types/employee-detail"
import { toSmsHref } from "@/lib/utils"
import { ArrowLeft, Award, Mail, MessageSquare, Pencil } from "lucide-react"
import Link from "next/link"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip"

export function EmployeeProfileView({
  data,
  viewerId,
  viewerRole,
  viewerHasAdminAccess,
}: {
  data: EmployeeDetailResponse
  viewerId?: string
  viewerRole?: AppRole
  viewerHasAdminAccess?: boolean
}) {
  const profile = data.employee
  const isOwnerSuperAdmin = viewerRole === "super_admin"
  const canEdit =
    isOwnerSuperAdmin ||
    (Boolean(viewerHasAdminAccess) &&
      profile.id !== viewerId &&
      profile.role !== "super_admin" &&
      !profile.isAdminDelegate)
  const attendance = data.attendanceSummary
  const grades = data.gradeSummary
  const onTimeRate = attendance.totalDays
    ? Math.round((attendance.presentDays / attendance.totalDays) * 100)
    : 0
  const sms = toSmsHref(profile.phone)

  return (
    <div className="space-y-6">
      <Button
        nativeButton={false}
        variant="ghost"
        render={<Link href="/employees" />}
      >
        <ArrowLeft /> Back to directory
      </Button>
      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <EmployeeAvatar
              name={profile.name}
              image={profile.image}
              size="lg"
              shape="circle"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <CardTitle className="text-xl break-words">
                {profile.name}
              </CardTitle>
              <CardDescription>
                {profile.employeeCode} · {profile.jobTitle}
              </CardDescription>
              <div className="flex flex-wrap gap-2">
                {profile.role === "supervisor" && profile.isAdminDelegate ? (
                  <Badge variant="default">Supervisor · Admin</Badge>
                ) : (
                  <Badge variant="outline">
                    {isAppRole(profile.role)
                      ? ROLE_LABELS[profile.role]
                      : profile.role}
                  </Badge>
                )}
                <Badge
                  variant={
                    profile.isActive && !profile.banned
                      ? "secondary"
                      : "destructive"
                  }
                >
                  {profile.isActive && !profile.banned ? "Active" : "Inactive"}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      nativeButton={false}
                      variant="outline"
                      render={
                        <a
                          href={sms ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      }
                    />
                  }
                >
                  <MessageSquare /> SMS
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  Opens your default SMS app to send message to {profile.phone}
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      nativeButton={false}
                      variant="outline"
                      render={<a href={`mailto:${profile.email}`} />}
                    />
                  }
                >
                  <Mail /> Email
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  Opens your default email app to send email to {profile.email}
                </TooltipContent>
              </Tooltip>

              {canEdit && (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/employees?q=${encodeURIComponent(profile.employeeCode)}&edit=${encodeURIComponent(profile.id)}`}
                    />
                  }
                >
                  <Pencil /> Edit Profile
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Work email</dt>
              <dd className="break-all">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Phone</dt>
              <dd>{profile.phone || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Department</dt>
              <dd>
                {profile.departmentName} ({profile.departmentCode})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Supervisor</dt>
              <dd>{profile.supervisorName || "Executive / Direct"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Shift</dt>
              <dd>
                {profile.shiftName || "Unassigned"}
                {profile.isFlexibleShift
                  ? " · Flexible"
                  : profile.shiftStartTime
                    ? ` · ${profile.shiftStartTime}–${profile.shiftEndTime}`
                    : ""}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Hire date</dt>
              <dd>{profile.hireDate}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Attendance and performance</CardTitle>
          <CardDescription>
            All recorded attendance and evaluations for this employee.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-sm text-muted-foreground">
                Recorded attendance
              </dt>
              <dd className="text-xl font-semibold tabular-nums">
                {attendance.totalDays} days
              </dd>
              <p className="text-sm text-muted-foreground">
                {attendance.lateDays} late · {onTimeRate}% on time
              </p>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Worked time</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {formatDurationMinutes(attendance.totalWorkedMinutes)}
              </dd>
              <p className="text-sm text-muted-foreground">
                {attendance.totalLateMinutes} late minutes
              </p>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                Average performance
              </dt>
              <dd className="text-xl font-semibold tabular-nums">
                {grades.evaluationsCount
                  ? `${grades.avgScore}/100 · ${computeLetterGrade(grades.avgScore)}`
                  : "No evaluations"}
              </dd>
              <p className="text-sm text-muted-foreground">
                {grades.evaluationsCount} evaluations
              </p>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                Best performance
              </dt>
              <dd className="text-xl font-semibold tabular-nums">
                {grades.evaluationsCount ? `${grades.bestScore}/100` : "—"}
              </dd>
              <p className="text-sm text-muted-foreground">
                {data.awards.length} monthly awards
              </p>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Tabs defaultValue="attendance">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="grades">Evaluations</TabsTrigger>
          <TabsTrigger value="team">Team and awards</TabsTrigger>
        </TabsList>
        <TabsContent value="attendance">
          <Card>
            <CardHeader>
              <CardTitle>Recent attendance</CardTitle>
              <CardDescription>
                Up to 20 most recent records. All times are EAT.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentAttendance.length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Check-in</TableHead>
                        <TableHead>Check-out</TableHead>
                        <TableHead>Worked</TableHead>
                        <TableHead>Location</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recentAttendance.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>{row.attendanceDate}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{row.status}</Badge>
                          </TableCell>
                          <TableCell>{formatEatTime(row.checkInAt)}</TableCell>
                          <TableCell>{formatEatTime(row.checkOutAt)}</TableCell>
                          <TableCell>
                            {formatDurationMinutes(row.workedMinutes)}
                          </TableCell>
                          <TableCell className="max-w-64 whitespace-normal">
                            {row.locationLabel}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="py-6 text-sm text-muted-foreground">
                  No attendance recorded yet.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="reports">
          <Card>
            <CardHeader>
              <CardTitle>Recent daily reports</CardTitle>
              <CardDescription>Up to 20 most recent reports.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {data.recentReports.length ? (
                data.recentReports.map((row) => (
                  <article
                    key={row.id}
                    className="space-y-3 border-b pb-5 last:border-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{row.reportDate}</h3>
                      <Badge variant="outline">{row.status}</Badge>
                    </div>
                    <dl className="space-y-3 text-sm">
                      {[
                        ["Work location", row.morningWorkLocation],
                        ["Planned activities", row.plannedActivities],
                        ["Completed activities", row.completedActivities],
                        ["Pending activities", row.pendingActivities],
                        ["Challenges and comments", row.challengesAndComments],
                      ].map(([label, value]) =>
                        value ? (
                          <div key={label}>
                            <dt className="text-muted-foreground">{label}</dt>
                            <dd className="break-words whitespace-pre-wrap">
                              {value}
                            </dd>
                          </div>
                        ) : null
                      )}
                    </dl>
                    <AttachmentGallery urls={row.attachmentUrls} />
                  </article>
                ))
              ) : (
                <p className="py-6 text-sm text-muted-foreground">
                  No reports submitted yet.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="grades">
          <Card>
            <CardHeader>
              <CardTitle>Recent evaluations</CardTitle>
              <CardDescription>
                Up to 20 most recent evaluations.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentGrades.length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Score</TableHead>
                        <TableHead>Mode</TableHead>
                        <TableHead>Evaluator</TableHead>
                        <TableHead>Remarks</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recentGrades.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>{row.evaluationDate}</TableCell>
                          <TableCell>
                            {row.totalScore}/100 · {row.letterGrade}
                          </TableCell>
                          <TableCell>
                            {row.isAutoCalculated
                              ? "Provisional · awaiting review"
                              : "Supervisor reviewed"}
                          </TableCell>
                          <TableCell>{row.evaluatorName || "—"}</TableCell>
                          <TableCell className="max-w-80 whitespace-normal">
                            {row.remarks || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="py-6 text-sm text-muted-foreground">
                  No evaluations recorded yet.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="team">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Direct reports</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.directReports.length ? (
                  data.directReports.map((row) => (
                    <EmployeeIdentity
                      key={row.id}
                      href={`/employees/${row.id}`}
                      name={row.name}
                      code={row.employeeCode}
                      image={row.image}
                      subtitle={row.jobTitle}
                    />
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No direct reports assigned.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Monthly awards</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.awards.length ? (
                  data.awards.map((row) => (
                    <div key={row.id} className="flex items-center gap-3">
                      <Award
                        className="size-5 text-primary"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-medium">{row.periodLabel}</p>
                        <p className="text-sm text-muted-foreground">
                          {row.winnerAvgScore ?? "—"}/100 ·{" "}
                          {row.winnerLetterGrade ?? "—"}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No monthly awards recorded yet.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
