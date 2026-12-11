"use client"

import type { ShiftItem, ShiftsData } from "@/lib/types/portal"

import {
  BackendPagination,
  useClientPagination,
} from "@/components/backend-pagination"
import { EmployeeAvatar } from "@/components/employee-identity"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { assignShift, saveShift } from "@/lib/api/shifts"
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Search,
  Users,
} from "lucide-react"
import * as React from "react"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const
type Weekday = (typeof WEEKDAYS)[number]

export function ShiftsView({
  data,
  viewerId,
  isOwnerSuperAdmin = true,
}: {
  data: ShiftsData
  viewerId?: string
  isOwnerSuperAdmin?: boolean
}) {
  const [isPending, startTransition] = React.useTransition()
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error"
    title: string
    text: string
  } | null>(null)

  const [shiftDialogOpen, setShiftDialogOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | undefined>(
    undefined
  )
  const [name, setName] = React.useState("")
  const [startTime, setStartTime] = React.useState("08:00")
  const [endTime, setEndTime] = React.useState("17:00")
  const [gracePeriodMinutes, setGracePeriodMinutes] = React.useState(15)
  const [isFlexible, setIsFlexible] = React.useState(false)
  const [requiredDailyMinutes, setRequiredDailyMinutes] = React.useState(480)
  const [workingDays, setWorkingDays] = React.useState<Weekday[]>([
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
  ])
  const [isActive, setIsActive] = React.useState(true)

  // Bulk assignment dialog state
  const [assignOpen, setAssignOpen] = React.useState(false)
  const [assignShiftId, setAssignShiftId] = React.useState(
    data.shifts[0]?.id ?? ""
  )
  const [selectedEmpIds, setSelectedEmpIds] = React.useState<string[]>([])

  function openCreateShift() {
    setEditingId(undefined)
    setName("")
    setStartTime("08:00")
    setEndTime("17:00")
    setGracePeriodMinutes(15)
    setIsFlexible(false)
    setRequiredDailyMinutes(480)
    setWorkingDays(["Mon", "Tue", "Wed", "Thu", "Fri"])
    setIsActive(true)
    setShiftDialogOpen(true)
  }

  function openEditShift(shift: ShiftItem) {
    setEditingId(shift.id)
    setName(shift.name)
    setStartTime(shift.startTime)
    setEndTime(shift.endTime)
    setGracePeriodMinutes(shift.gracePeriodMinutes)
    setIsFlexible(shift.isFlexible)
    setRequiredDailyMinutes(shift.requiredDailyMinutes)
    setWorkingDays(
      shift.workingDays.filter((d): d is Weekday =>
        (WEEKDAYS as readonly string[]).includes(d)
      )
    )
    setIsActive(shift.isActive)
    setShiftDialogOpen(true)
  }

  function toggleDay(day: Weekday, checked: boolean) {
    setWorkingDays((prev) =>
      checked
        ? Array.from(new Set([...prev, day]))
        : prev.filter((d) => d !== day)
    )
  }

  function handleSaveShift(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback(null)
    startTransition(async () => {
      const res = await saveShift({
        id: editingId,
        name,
        startTime,
        endTime,
        gracePeriodMinutes,
        isFlexible,
        requiredDailyMinutes,
        workingDays,
        isActive,
      })
      if (!res.success) {
        setFeedback({ type: "error", title: "Shift error", text: res.error })
        return
      }
      setShiftDialogOpen(false)
      setFeedback({
        type: "success",
        title: editingId ? "Shift updated" : "Shift created",
        text: `Shift "${name}" has been saved.`,
      })
    })
  }

  function handleBulkAssign(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback(null)
    startTransition(async () => {
      const res = await assignShift({
        shiftId: assignShiftId,
        employeeIds: selectedEmpIds,
      })
      if (!res.success) {
        setFeedback({
          type: "error",
          title: "Assignment failed",
          text: res.error,
        })
        return
      }
      setAssignOpen(false)
      setSelectedEmpIds([])
      setFeedback({
        type: "success",
        title: "Shifts updated",
        text: `Assigned shift to ${selectedEmpIds.length} employee(s).`,
      })
    })
  }

  const [shiftSearch, setShiftSearch] = React.useState("")
  const filteredShifts = React.useMemo(() => {
    const q = shiftSearch.trim().toLowerCase()
    if (!q) return data.shifts
    return data.shifts.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.workingDays.some((d) => d.toLowerCase().includes(q))
    )
  }, [data.shifts, shiftSearch])

  const {
    page,
    pageSize,
    totalCount,
    totalPages,
    pagedItems: pagedShifts,
    rangeStart,
    rangeEnd,
    setPage,
    setPageSize,
    resetPage,
  } = useClientPagination(filteredShifts, 10)

  return (
    <div className="space-y-6">
      {feedback && (
        <Alert variant={feedback.type === "error" ? "destructive" : "default"}>
          {feedback.type === "error" ? (
            <AlertCircle />
          ) : (
            <CheckCircle2 className="text-primary" />
          )}
          <AlertTitle>{feedback.title}</AlertTitle>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      <Card className="shadow-xs">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Work Shifts ({data.shifts.length})
            </CardTitle>
            <CardDescription>
              Configure fixed or flexible EAT shift rules and grace periods.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
              <DialogTrigger render={<Button variant="outline" size="sm" />}>
                <Users />
                <span>Assign Employees</span>
              </DialogTrigger>
              <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Bulk Assign Shift</DialogTitle>
                  <DialogDescription>
                    Select a shift and check employees to update their schedule.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleBulkAssign}>
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel>Target Shift</FieldLabel>
                      <Select
                        value={assignShiftId}
                        onValueChange={(v) => {
                          if (v) setAssignShiftId(v)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {data.shifts.find((s) => s.id === assignShiftId)
                              ?.name ?? "Select shift"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {data.shifts
                            .filter((s) => s.isActive)
                            .map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name} ({s.startTime}–{s.endTime})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>
                        Select Employees ({selectedEmpIds.length} selected)
                      </FieldLabel>
                      <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                        {data.employees.map((emp) => {
                          const isSelfRestricted =
                            !isOwnerSuperAdmin && emp.profileId === viewerId
                          const checked = selectedEmpIds.includes(emp.profileId)
                          return (
                            <label
                              key={emp.profileId}
                              className={`flex items-center justify-between gap-2 text-sm ${
                                isSelfRestricted
                                  ? "cursor-not-allowed opacity-60"
                                  : "cursor-pointer"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <Checkbox
                                  checked={checked}
                                  disabled={isSelfRestricted}
                                  onCheckedChange={(val) => {
                                    if (isSelfRestricted) return
                                    setSelectedEmpIds((prev) =>
                                      val
                                        ? [...prev, emp.profileId]
                                        : prev.filter(
                                            (id) => id !== emp.profileId
                                          )
                                    )
                                  }}
                                />
                                <EmployeeAvatar
                                  name={emp.name}
                                  image={emp.image}
                                  size="xs"
                                />
                                <span>
                                  {emp.name}
                                  {isSelfRestricted ? " (You)" : ""}
                                </span>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {emp.shiftName ?? "Unassigned"}
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </Field>
                    <DialogFooter>
                      <Button
                        type="submit"
                        disabled={isPending || selectedEmpIds.length === 0}
                      >
                        {isPending && <Spinner />}
                        <span>
                          {isPending ? "Assigning Shift..." : "Assign Shift"}
                        </span>
                      </Button>
                    </DialogFooter>
                  </FieldGroup>
                </form>
              </DialogContent>
            </Dialog>

            <Button size="sm" onClick={openCreateShift}>
              <Plus />
              <span>Create Shift</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/25 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <InputGroup className="w-full bg-background sm:max-w-xs">
              <InputGroupAddon align="inline-start">
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search shift name or weekday..."
                value={shiftSearch}
                onChange={(e) => {
                  setShiftSearch(e.target.value)
                  resetPage()
                }}
              />
            </InputGroup>
            <div className="text-xs text-muted-foreground">
              Showing{" "}
              <strong className="text-foreground">
                {rangeStart}–{rangeEnd}
              </strong>{" "}
              of <strong className="text-foreground">{totalCount}</strong>{" "}
              shift(s)
            </div>
          </div>

          <Accordion
            multiple
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            {pagedShifts.map((shift) => (
              <AccordionItem key={shift.id} value={shift.id}>
                <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
                        <Clock className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">
                          {shift.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {shift.startTime} – {shift.endTime} EAT
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      {shift.isFlexible ? (
                        <Badge variant="secondary">
                          Flexible ({shift.requiredDailyMinutes}m/day)
                        </Badge>
                      ) : (
                        <Badge variant="outline">
                          Fixed · {shift.gracePeriodMinutes}m grace
                        </Badge>
                      )}
                      <Badge variant="outline">
                        {shift.assignedCount} staff
                      </Badge>
                      <Badge
                        variant={shift.isActive ? "default" : "destructive"}
                      >
                        {shift.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                </AccordionTrigger>

                <AccordionContent className="pt-0 pb-4">
                  <div className="space-y-3 border-t border-border/70 pt-3.5 text-xs sm:text-sm">
                    <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-3">
                      <div className="flex items-start gap-2">
                        <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <div>
                          <div className="text-muted-foreground">
                            Schedule Window
                          </div>
                          <div className="font-mono font-medium text-foreground">
                            {shift.startTime} – {shift.endTime} EAT
                          </div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Calendar className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <div>
                          <div className="text-muted-foreground">
                            Working Days
                          </div>
                          <div className="font-medium text-foreground">
                            {shift.workingDays.join(", ") || "None"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Users className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <div>
                          <div className="text-muted-foreground">
                            Assigned Employees
                          </div>
                          <div className="font-medium text-foreground">
                            {shift.assignedCount} active staff member(s)
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditShift(shift)}
                      >
                        <Pencil />
                        <span>Edit Shift</span>
                      </Button>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          {totalCount > 0 && (
            <BackendPagination
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Clock className="size-4 text-primary" />
              <span>{editingId ? "Edit Shift" : "Create New Shift"}</span>
            </DialogTitle>
            <DialogDescription>
              Flexible schedules skip fixed start-time late penalties and track
              against required daily minutes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveShift}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="shift-name">Shift Name</FieldLabel>
                <Input
                  id="shift-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Morning Outreach Shift"
                  required
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="shift-start">
                    Start Time (EAT)
                  </FieldLabel>
                  <Input
                    id="shift-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="shift-end">End Time (EAT)</FieldLabel>
                  <Input
                    id="shift-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="shift-grace">
                    Grace Period (Minutes)
                  </FieldLabel>
                  <Input
                    id="shift-grace"
                    type="number"
                    min={0}
                    max={180}
                    value={gracePeriodMinutes}
                    onChange={(e) =>
                      setGracePeriodMinutes(Number(e.target.value))
                    }
                    disabled={isFlexible}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="shift-req">
                    Required Daily Minutes
                  </FieldLabel>
                  <Input
                    id="shift-req"
                    type="number"
                    min={60}
                    max={960}
                    value={requiredDailyMinutes}
                    onChange={(e) =>
                      setRequiredDailyMinutes(Number(e.target.value))
                    }
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel>Working Days</FieldLabel>
                <div className="flex flex-wrap gap-3 pt-1">
                  {WEEKDAYS.map((day) => (
                    <label
                      key={day}
                      className="flex cursor-pointer items-center gap-1.5 text-sm"
                    >
                      <Checkbox
                        checked={workingDays.includes(day)}
                        onCheckedChange={(val) => toggleDay(day, Boolean(val))}
                      />
                      <span>{day}</span>
                    </label>
                  ))}
                </div>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <div className="text-sm font-medium">Flexible Schedule</div>
                    <FieldDescription className="text-xs">
                      No fixed-start late penalty
                    </FieldDescription>
                  </div>
                  <Switch
                    checked={isFlexible}
                    onCheckedChange={setIsFlexible}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <div className="text-sm font-medium">Shift Active</div>
                    <FieldDescription className="text-xs">
                      Available for assignment
                    </FieldDescription>
                  </div>
                  <Switch checked={isActive} onCheckedChange={setIsActive} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={isPending}>
                  {isPending && <Spinner />}
                  <span>{isPending ? "Saving Shift..." : "Save Shift"}</span>
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
