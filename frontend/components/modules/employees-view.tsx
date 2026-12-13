"use client"

import { useSyncedField } from "@/hooks/use-synced-field"

import type { EmployeesViewProps } from "@/lib/types/portal"

import {
  ActivationCredentialDialog,
  type ActivationCredential,
} from "@/components/activation-credential-dialog"
import { BackendPagination } from "@/components/backend-pagination"
import { EmployeeAvatar } from "@/components/employee-identity"
import { EmployeePhotoUploader } from "@/components/modules/employee-photo-uploader"
import { AccordionListSkeleton } from "@/components/page-skeleton"
import {
  ResetPasswordDialog,
  type ResetPasswordTarget,
} from "@/components/reset-password-dialog"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
  InputGroupText,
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
import { Textarea } from "@/components/ui/textarea"
import {
  createDepartment,
  deleteEmployee,
  dismissPasswordResetRequest,
  fetchPasswordResetRequests,
  registerEmployee,
  toggleEmployeeStatus,
  updateDepartment,
  updateEmployee,
} from "@/lib/api/employees"
import {
  buildCorporateEmailBase,
  CORPORATE_EMAIL_DOMAIN,
  sanitizeEmailLocalPart,
} from "@/lib/employee-email"
import { ROLE_LABELS, type AppRole } from "@/lib/permissions"
import type { ScopedEmployeeItem } from "@/lib/types/domain"
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

export function EmployeesView({
  currentUserId,
  viewerRole = "super_admin",
  viewerHasAdminAccess,
  todayEat,
  data,
  rowHeaders,
  initialEditId,
}: EmployeesViewProps & {
  viewerRole?: AppRole
  viewerHasAdminAccess?: boolean
  rowHeaders: Record<string, React.ReactNode>
  initialEditId?: string | null
}) {
  const isOwnerSuperAdmin = viewerRole === "super_admin"
  const canManage = isOwnerSuperAdmin || Boolean(viewerHasAdminAccess)
  const [initialEdit] = React.useState<ScopedEmployeeItem | null>(() => {
    if (!canManage || !initialEditId) return null
    const found = data.employees.find((emp) => emp.profileId === initialEditId)
    if (!found) return null
    if (
      !isOwnerSuperAdmin &&
      (found.userId === currentUserId ||
        found.role === "super_admin" ||
        found.isAdminDelegate)
    ) {
      return null
    }
    return found
  })
  const router = useRouter()
  const queryClient = useQueryClient()
  const [isPending, startTransition] = React.useTransition()
  const [resetTarget, setResetTarget] =
    React.useState<ResetPasswordTarget | null>(null)
  const [dismissingRequestId, setDismissingRequestId] = React.useState<
    string | null
  >(null)

  const { data: resetRequests = [] } = useQuery({
    queryKey: ["password-reset-requests"],
    queryFn: fetchPasswordResetRequests,
    enabled: canManage,
    staleTime: 15_000,
  })
  const [isNavPending, startNavTransition] = React.useTransition()
  const [search, setSearch] = useSyncedField(data.filters.search)
  const [roleFilter, setRoleFilter] = useSyncedField(data.filters.role)
  const [deptFilter, setDeptFilter] = useSyncedField(data.filters.departmentId)
  const [supFilter, setSupFilter] = useSyncedField(data.filters.supervisorId)
  const [shiftFilter, setShiftFilter] = useSyncedField(data.filters.shiftId)
  const [statusFilter, setStatusFilter] = useSyncedField(data.filters.status)
  const [statusTarget, setStatusTarget] =
    React.useState<ScopedEmployeeItem | null>(null)
  const [togglingId, setTogglingId] = React.useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] =
    React.useState<ScopedEmployeeItem | null>(null)
  const [deleteConfirmCode, setDeleteConfirmCode] = React.useState("")
  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [optimisticEmployees, applyOptimisticMutation] = React.useOptimistic(
    data.employees,
    (
      state: ScopedEmployeeItem[],
      update:
        | { type: "toggle"; profileId: string; isActive: boolean }
        | { type: "delete"; profileId: string }
    ) => {
      if (update.type === "delete") {
        return state.filter((emp) => emp.profileId !== update.profileId)
      }
      return state.map((emp) =>
        emp.profileId === update.profileId
          ? { ...emp, isActive: update.isActive, banned: !update.isActive }
          : emp
      )
    }
  )
  const [modalError, setModalError] = React.useState<string | null>(null)
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error" | "loading"
    title: string
    text: string
  } | null>(null)

  // Register Employee modal state
  const [createOpen, setCreateOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  const [emailPrefix, setEmailPrefix] = React.useState("")
  const [emailManuallyEdited, setEmailManuallyEdited] = React.useState(false)
  const [suggestedPrefix, setSuggestedPrefix] = React.useState<string | null>(
    null
  )
  const [credential, setCredential] =
    React.useState<ActivationCredential | null>(null)
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(null)
  const [departmentId, setDepartmentId] = React.useState(
    data.departments[0]?.id ?? ""
  )
  const [jobTitle, setJobTitle] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [role, setRole] = React.useState<AppRole>("employee")
  const [supervisorId, setSupervisorId] = React.useState<string>("none")
  const [shiftId, setShiftId] = React.useState<string>(
    data.shifts[0]?.id ?? "none"
  )
  const [hireDate, setHireDate] = React.useState(todayEat)

  // Edit Employee modal state
  const [editing, setEditing] = React.useState<ScopedEmployeeItem | null>(
    initialEdit
  )
  const [editName, setEditName] = React.useState(initialEdit?.name ?? "")
  const [editEmail, setEditEmail] = React.useState(initialEdit?.email ?? "")
  const [editPhotoUrl, setEditPhotoUrl] = React.useState<string | null>(
    initialEdit?.image ?? null
  )
  const [editDeptId, setEditDeptId] = React.useState(
    initialEdit?.departmentId ?? ""
  )
  const [editJobTitle, setEditJobTitle] = React.useState(
    initialEdit?.jobTitle ?? ""
  )
  const [editPhone, setEditPhone] = React.useState(initialEdit?.phone ?? "")
  const [editRole, setEditRole] = React.useState<AppRole>(
    (initialEdit?.role as AppRole) || "employee"
  )
  const [editSupId, setEditSupId] = React.useState(
    initialEdit?.supervisorId ?? "none"
  )
  const [editShiftId, setEditShiftId] = React.useState(
    initialEdit?.shiftId ?? "none"
  )
  const [editHireDate, setEditHireDate] = React.useState(
    initialEdit?.hireDate ?? ""
  )
  const [editIsAdminDelegate, setEditIsAdminDelegate] = React.useState(
    Boolean(initialEdit?.role === "supervisor" && initialEdit?.isAdminDelegate)
  )

  // Department modal state
  const [deptOpen, setDeptOpen] = React.useState(false)
  const [deptName, setDeptName] = React.useState("")
  const [deptCode, setDeptCode] = React.useState("")
  const [deptDesc, setDeptDesc] = React.useState("")
  const [editingDeptId, setEditingDeptId] = React.useState<string | null>(null)
  const [editDeptName, setEditDeptName] = React.useState("")
  const [editDeptCode, setEditDeptCode] = React.useState("")
  const [editDeptDesc, setEditDeptDesc] = React.useState("")

  function openEditDialog(emp: ScopedEmployeeItem) {
    setEditing(emp)
    setEditName(emp.name)
    setEditEmail(emp.email)
    setEditPhotoUrl(emp.image ?? null)
    setEditDeptId(emp.departmentId)
    setEditJobTitle(emp.jobTitle)
    setEditPhone(emp.phone)
    setEditRole((emp.role as AppRole) || "employee")
    setEditSupId(emp.supervisorId ?? "none")
    setEditShiftId(emp.shiftId ?? "none")
    setEditHireDate(emp.hireDate)
    setEditIsAdminDelegate(
      emp.role === "supervisor" && Boolean(emp.isAdminDelegate)
    )
  }

  function handleRegisterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback(null)
    setModalError(null)
    setSuggestedPrefix(null)
    const localPart =
      sanitizeEmailLocalPart(emailPrefix) ||
      buildCorporateEmailBase(name.trim() || "staff")
    const issuedEmail = `${localPart}@${CORPORATE_EMAIL_DOMAIN}`

    startTransition(async () => {
      const res = await registerEmployee({
        name,
        email: issuedEmail,
        image: photoUrl,
        departmentId,
        jobTitle,
        phone,
        role,
        supervisorId: supervisorId === "none" ? null : supervisorId,
        shiftId: shiftId === "none" ? null : shiftId,
        hireDate,
      })
      if (!res.success) {
        setModalError(res.error)
        setSuggestedPrefix(res.suggestedPrefix ?? null)
        return
      }

      setCreateOpen(false)
      setName("")
      setEmailPrefix("")
      setEmailManuallyEdited(false)
      setSuggestedPrefix(null)
      setCredential({
        name: res.data.name,
        employeeCode: res.data.employeeCode,
        email: res.data.email,
        phone: res.data.phone,
        role: res.data.role,
        jobTitle: res.data.jobTitle,
        departmentName: res.data.departmentName,
        shiftName: res.data.shiftName,
        hireDate: res.data.hireDate,
        temporaryPassword: res.data.temporaryPassword,
        activationExpiresAt: res.data.activationExpiresAt,
      })
      setRole("employee")
      setPhotoUrl(null)
      setJobTitle("")
      setPhone("")
      setFeedback({
        type: "success",
        title: `Employee ${res.data.employeeCode} registered`,
        text: `Account created for ${res.data.email}. Share the activation credential privately.`,
      })
    })
  }

  function handleEditSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing) return
    setFeedback(null)
    setModalError(null)
    startTransition(async () => {
      const res = await updateEmployee({
        profileId: editing.profileId,
        name: editName,
        email: editEmail,
        image: editPhotoUrl,
        departmentId: editDeptId,
        jobTitle: editJobTitle,
        phone: editPhone,
        role: editRole,
        supervisorId: editSupId === "none" ? null : editSupId,
        shiftId: editShiftId === "none" ? null : editShiftId,
        hireDate: editHireDate,
        ...(isOwnerSuperAdmin
          ? {
              isAdminDelegate:
                editRole === "supervisor" ? editIsAdminDelegate : false,
            }
          : {}),
      })
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setEditing(null)
      setFeedback({
        type: "success",
        title: "Employee updated",
        text: `${editName}'s profile and role assignments were saved.`,
      })
    })
  }

  function handleConfirmStatusToggle() {
    if (!statusTarget) return
    const emp = statusTarget
    const currentlyActive = emp.isActive && !emp.banned
    const nextActive = !currentlyActive
    setModalError(null)
    setTogglingId(emp.profileId)

    startTransition(async () => {
      applyOptimisticMutation({
        type: "toggle",
        profileId: emp.profileId,
        isActive: nextActive,
      })
      const res = await toggleEmployeeStatus({
        profileId: emp.profileId,
        isActive: nextActive,
      })
      setTogglingId(null)
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setStatusTarget(null)
      setFeedback({
        type: "success",
        title: nextActive ? "Employee activated" : "Employee deactivated",
        text: `${emp.name} (${emp.employeeCode}) is now ${nextActive ? "active" : "deactivated"}.`,
      })
    })
  }

  function handleConfirmDelete() {
    if (!deleteTarget) return
    const emp = deleteTarget
    if (
      deleteConfirmCode.trim().toUpperCase() !== emp.employeeCode.toUpperCase()
    ) {
      setModalError(`Please type "${emp.employeeCode}" to confirm permanent deletion.`)
      return
    }
    setModalError(null)
    setDeletingId(emp.profileId)

    startTransition(async () => {
      applyOptimisticMutation({ type: "delete", profileId: emp.profileId })
      const res = await deleteEmployee(emp.profileId)
      setDeletingId(null)
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setDeleteTarget(null)
      setDeleteConfirmCode("")
      void queryClient.invalidateQueries({
        queryKey: ["password-reset-requests"],
      })
      setFeedback({
        type: "success",
        title: "Employee account deleted",
        text: `${emp.name} (${emp.employeeCode}) and their login credentials were permanently deleted.`,
      })
    })
  }

  function handleCreateDepartment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFeedback(null)
    setModalError(null)
    const createdName = deptName
    startTransition(async () => {
      const res = await createDepartment({
        name: createdName,
        code: deptCode,
        description: deptDesc,
      })
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setDeptName("")
      setDeptCode("")
      setDeptDesc("")
      setFeedback({
        type: "success",
        title: "Department added",
        text: `Department "${createdName}" is ready for employee assignment.`,
      })
    })
  }

  function startEditDepartment(dept: {
    id: string
    name: string
    code: string
    description: string | null
  }) {
    setModalError(null)
    setEditingDeptId(dept.id)
    setEditDeptName(dept.name)
    setEditDeptCode(dept.code)
    setEditDeptDesc(dept.description ?? "")
  }

  function handleSaveDepartmentEdit(
    e: React.FormEvent<HTMLFormElement>,
    dept: { id: string; isActive: boolean }
  ) {
    e.preventDefault()
    setModalError(null)
    const nextName = editDeptName
    startTransition(async () => {
      const res = await updateDepartment({
        departmentId: dept.id,
        name: nextName,
        code: editDeptCode,
        description: editDeptDesc,
        isActive: dept.isActive,
      })
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setEditingDeptId(null)
      setFeedback({
        type: "success",
        title: "Department updated",
        text: `Updated "${nextName}".`,
      })
    })
  }

  function handleToggleDepartmentActive(dept: {
    id: string
    name: string
    code: string
    description: string | null
    isActive: boolean
  }) {
    setModalError(null)
    const nextActive = !dept.isActive
    startTransition(async () => {
      const res = await updateDepartment({
        departmentId: dept.id,
        name: dept.name,
        code: dept.code,
        description: dept.description ?? "",
        isActive: nextActive,
      })
      if (!res.success) {
        setModalError(res.error)
        return
      }
      setFeedback({
        type: "success",
        title: nextActive ? "Department restored" : "Department archived",
        text: `${dept.name} is now ${nextActive ? "active" : "archived"}.`,
      })
    })
  }

  const buildEmployeesUrl = React.useCallback(
    (overrides?: {
      page?: number
      pageSize?: number
      q?: string
      role?: string
      dept?: string
      sup?: string
      shift?: string
      status?: string
    }) => {
      const nextPage = overrides?.page ?? data.pagination.page
      const nextPageSize = overrides?.pageSize ?? data.pagination.pageSize
      const nextQ = (overrides?.q ?? search).trim()
      const nextRole = overrides?.role ?? roleFilter
      const nextDept = overrides?.dept ?? deptFilter
      const nextSup = overrides?.sup ?? supFilter
      const nextShift = overrides?.shift ?? shiftFilter
      const nextStatus = overrides?.status ?? statusFilter

      const params = new URLSearchParams()
      if (nextPage > 1) params.set("page", String(nextPage))
      if (nextPageSize !== 10) params.set("pageSize", String(nextPageSize))
      if (nextQ) params.set("q", nextQ)
      if (nextRole !== "all") params.set("role", nextRole)
      if (nextDept !== "all") params.set("dept", nextDept)
      if (nextSup !== "all") params.set("sup", nextSup)
      if (nextShift !== "all") params.set("shift", nextShift)
      if (nextStatus !== "all") params.set("status", nextStatus)

      const qs = params.toString()
      return qs ? `/employees?${qs}` : "/employees"
    },
    [
      data.pagination.page,
      data.pagination.pageSize,
      deptFilter,
      roleFilter,
      search,
      shiftFilter,
      statusFilter,
      supFilter,
    ]
  )

  const navigateWithFilters = React.useCallback(
    (overrides?: {
      page?: number
      pageSize?: number
      q?: string
      role?: string
      dept?: string
      sup?: string
      shift?: string
      status?: string
    }) => {
      const targetUrl = buildEmployeesUrl(overrides)
      startNavTransition(() => {
        router.push(targetUrl)
      })
    },
    [buildEmployeesUrl, router]
  )

  React.useEffect(() => {
    const trimmed = search.trim()
    if (trimmed === data.filters.search) return
    const timer = setTimeout(() => {
      navigateWithFilters({ q: trimmed, page: 1 })
    }, 350)
    return () => clearTimeout(timer)
  }, [data.filters.search, navigateWithFilters, search])

  const hasActiveFilters =
    search.trim().length > 0 ||
    roleFilter !== "all" ||
    deptFilter !== "all" ||
    supFilter !== "all" ||
    shiftFilter !== "all" ||
    statusFilter !== "all"

  function resetAllFilters() {
    setSearch("")
    setRoleFilter("all")
    setDeptFilter("all")
    setSupFilter("all")
    setShiftFilter("all")
    setStatusFilter("all")
    startNavTransition(() => {
      router.push(
        data.pagination.pageSize !== 10
          ? `/employees?pageSize=${data.pagination.pageSize}`
          : "/employees"
      )
    })
  }

  const filtered = optimisticEmployees
  const { page, pageSize, totalCount, totalPages, totalDirectoryCount } =
    data.pagination
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, totalCount)

  return (
    <div className="space-y-6">
      <ActivationCredentialDialog
        credential={credential}
        onClose={() => setCredential(null)}
      />
      <ResetPasswordDialog
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onCompleted={() => {
          void queryClient.invalidateQueries({
            queryKey: ["password-reset-requests"],
          })
          router.refresh()
        }}
      />
      {canManage && resetRequests.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
                <CardTitle className="text-base">
                  Pending Password Reset Requests ({resetRequests.length})
                </CardTitle>
              </div>
              <Badge variant="secondary">Action required</Badge>
            </div>
            <CardDescription>
              Staff members below requested a password reset from the sign-in
              page. Set a temporary password and share it privately — they will
              be forced to set a personal password on next login.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {resetRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <EmployeeAvatar
                    name={req.name}
                    image={req.image}
                    size="sm"
                    shape="circle"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {req.name}
                      </span>
                      <Badge variant="outline" className="text-[11px]">
                        {ROLE_LABELS[req.role as AppRole] ?? req.role}
                      </Badge>
                      {req.employeeCode && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {req.employeeCode}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {req.email}
                      {req.departmentName ? ` · ${req.departmentName}` : ""}
                    </div>
                    {req.note && (
                      <p className="text-xs text-foreground/80">
                        Note: &ldquo;{req.note}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      setResetTarget({
                        profileId: req.userId,
                        name: req.name,
                        email: req.email,
                        employeeCode: req.employeeCode,
                      })
                    }
                  >
                    <KeyRound />
                    <span>Reset password</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={dismissingRequestId === req.id}
                    onClick={async () => {
                      setDismissingRequestId(req.id)
                      const res = await dismissPasswordResetRequest(req.id)
                      setDismissingRequestId(null)
                      if (res.success) {
                        void queryClient.invalidateQueries({
                          queryKey: ["password-reset-requests"],
                        })
                      } else {
                        setFeedback({
                          type: "error",
                          title: "Could not dismiss request",
                          text: res.error,
                        })
                      }
                    }}
                  >
                    {dismissingRequestId === req.id ? <Spinner /> : <X />}
                    <span>Dismiss</span>
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {feedback && (
        <Alert variant={feedback.type === "error" ? "destructive" : "default"}>
          {feedback.type === "error" ? (
            <AlertCircle />
          ) : feedback.type === "loading" ? (
            <Spinner />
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
              Staff Directory ({totalDirectoryCount})
            </CardTitle>
            <CardDescription>
              {canManage
                ? "Register new staff with sequential DCF IDs, assign supervisors and shifts, or manage accounts."
                : "Browse staff profiles, departments, shifts, and contact details across the organization."}
            </CardDescription>
          </div>
          {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Dialog
              open={deptOpen}
              onOpenChange={(open) => {
                setModalError(null)
                if (!open) setEditingDeptId(null)
                setDeptOpen(open)
              }}
            >
              <DialogTrigger render={<Button variant="outline" size="sm" />}>
                <Building2 />
                <span>
                  Manage Departments (
                  {(data.allDepartments ?? data.departments).length})
                </span>
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Departments Manager</DialogTitle>
                  <DialogDescription>
                    Create, rename, or archive charity programs and departments
                    without touching database scripts.
                  </DialogDescription>
                </DialogHeader>
                {modalError && (
                  <Alert variant="destructive">
                    <AlertCircle />
                    <AlertDescription>{modalError}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-5">
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Existing Departments
                    </p>
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {(
                        data.allDepartments ??
                        data.departments.map((d) => ({
                          ...d,
                          description: null,
                          isActive: true,
                          memberCount: 0,
                        }))
                      ).map((dept) => {
                        const isEditing = editingDeptId === dept.id
                        if (isEditing) {
                          return (
                            <form
                              key={dept.id}
                              onSubmit={(e) =>
                                handleSaveDepartmentEdit(e, dept)
                              }
                              className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3"
                            >
                              <div className="grid gap-2.5 sm:grid-cols-3">
                                <Input
                                  value={editDeptName}
                                  onChange={(e) =>
                                    setEditDeptName(e.target.value)
                                  }
                                  placeholder="Department Name"
                                  className="sm:col-span-2"
                                  required
                                />
                                <Input
                                  value={editDeptCode}
                                  onChange={(e) =>
                                    setEditDeptCode(e.target.value)
                                  }
                                  placeholder="CODE"
                                  className="font-mono uppercase"
                                  required
                                />
                              </div>
                              <Input
                                value={editDeptDesc}
                                onChange={(e) =>
                                  setEditDeptDesc(e.target.value)
                                }
                                placeholder="Optional department description"
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => setEditingDeptId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="submit"
                                  size="xs"
                                  disabled={isPending}
                                >
                                  {isPending && <Spinner />}
                                  <span>Save</span>
                                </Button>
                              </div>
                            </form>
                          )
                        }

                        return (
                          <div
                            key={dept.id}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-muted/25 p-3 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-foreground">
                                  {dept.name}
                                </span>
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[10px]"
                                >
                                  {dept.code}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className={
                                    dept.isActive
                                      ? "border-emerald-500/35 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                                      : "border-border bg-muted text-[10px] text-muted-foreground"
                                  }
                                >
                                  {dept.isActive ? "Active" : "Archived"}
                                </Badge>
                                <span className="text-[11px] text-muted-foreground">
                                  {dept.memberCount} active staff
                                </span>
                              </div>
                              {dept.description ? (
                                <p className="line-clamp-1 text-xs text-muted-foreground">
                                  {dept.description}
                                </p>
                              ) : null}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => startEditDepartment(dept)}
                              >
                                <Pencil className="mr-1 h-3 w-3" />
                                Rename
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                disabled={isPending}
                                onClick={() =>
                                  handleToggleDepartmentActive(dept)
                                }
                              >
                                {dept.isActive ? "Archive" : "Restore"}
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <form
                    onSubmit={handleCreateDepartment}
                    className="rounded-xl border border-border bg-card p-3.5"
                  >
                    <p className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Add New Department
                    </p>
                    <FieldGroup className="gap-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field className="sm:col-span-2">
                          <FieldLabel htmlFor="dept-name">
                            Department Name
                          </FieldLabel>
                          <Input
                            id="dept-name"
                            value={deptName}
                            onChange={(e) => setDeptName(e.target.value)}
                            placeholder="Community Outreach"
                            required
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="dept-code">Code</FieldLabel>
                          <Input
                            id="dept-code"
                            value={deptCode}
                            onChange={(e) => setDeptCode(e.target.value)}
                            placeholder="OUTREACH"
                            className="font-mono uppercase"
                            required
                          />
                        </Field>
                      </div>
                      <Field>
                        <FieldLabel htmlFor="dept-desc">Description</FieldLabel>
                        <Textarea
                          id="dept-desc"
                          value={deptDesc}
                          onChange={(e) => setDeptDesc(e.target.value)}
                          placeholder="Scope of this charity unit or program..."
                          rows={2}
                        />
                      </Field>
                      {isOwnerSuperAdmin && editRole === "supervisor" && (
                    <div className="flex items-start justify-between gap-4 rounded-lg border border-primary/25 bg-primary/5 p-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          <ShieldCheck className="size-4 text-primary" />
                          <span>Grant admin access</span>
                        </div>
                        <FieldDescription className="text-xs">
                          Lets this supervisor manage employees, shifts,
                          departments, org-wide grading, rankings, and audit
                          logs while keeping their supervisor duties. They
                          cannot modify Super Admin or other admin accounts, or
                          their own records.
                        </FieldDescription>
                      </div>
                      <Switch
                        checked={editIsAdminDelegate}
                        onCheckedChange={setEditIsAdminDelegate}
                        aria-label="Grant admin access"
                      />
                    </div>
                  )}
                  <DialogFooter>
                        <Button type="submit" size="sm" disabled={isPending}>
                          {isPending ? (
                            <Spinner />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          <span>
                            {isPending ? "Creating..." : "Create Department"}
                          </span>
                        </Button>
                      </DialogFooter>
                    </FieldGroup>
                  </form>
                </div>
              </DialogContent>
            </Dialog>

            <Dialog
              open={createOpen}
              onOpenChange={(open) => {
                setModalError(null)
                setSuggestedPrefix(null)
                setCreateOpen(open)
              }}
            >
              <DialogTrigger render={<Button size="sm" />}>
                <UserPlus />
                <span>Register Employee</span>
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Register New Employee</DialogTitle>
                  <DialogDescription>
                    Creates an employee ID and corporate email. The
                    employee&apos;s phone number is set as their initial default
                    password (valid for 72 hours), and they must set a personal
                    password on first sign-in.
                  </DialogDescription>
                </DialogHeader>
                {modalError && (
                  <Alert variant="destructive">
                    <AlertCircle />
                    <AlertDescription className="space-y-2">
                      <p>{modalError}</p>
                      {suggestedPrefix && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setEmailManuallyEdited(true)
                            setEmailPrefix(suggestedPrefix)
                            setModalError(null)
                            setSuggestedPrefix(null)
                          }}
                        >
                          Use {suggestedPrefix}@{CORPORATE_EMAIL_DOMAIN}
                        </Button>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
                <form onSubmit={handleRegisterSubmit}>
                  <FieldGroup className="gap-3.5">
                    <EmployeePhotoUploader
                      name={name}
                      value={photoUrl}
                      onChange={setPhotoUrl}
                      disabled={isPending}
                    />
                    <Field>
                      <FieldLabel htmlFor="reg-name">Full Name</FieldLabel>
                      <Input
                        id="reg-name"
                        value={name}
                        onChange={(e) => {
                          const nextName = e.target.value
                          setName(nextName)
                          if (!emailManuallyEdited) {
                            setEmailPrefix(
                              nextName.trim()
                                ? buildCorporateEmailBase(nextName)
                                : ""
                            )
                          }
                        }}
                        placeholder="Habib Rahman"
                        required
                      />
                    </Field>
                    <Field>
                      <div className="flex items-center justify-between gap-2">
                        <FieldLabel htmlFor="reg-email-prefix">
                          Work Email
                        </FieldLabel>
                        {emailManuallyEdited && name.trim() && (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            className="h-5 px-1.5 text-[11px]"
                            onClick={() => {
                              setEmailManuallyEdited(false)
                              setSuggestedPrefix(null)
                              setEmailPrefix(buildCorporateEmailBase(name))
                            }}
                          >
                            Reset to Name
                          </Button>
                        )}
                      </div>
                      <InputGroup>
                        <InputGroupInput
                          id="reg-email-prefix"
                          type="text"
                          value={emailPrefix}
                          onChange={(e) => {
                            setEmailManuallyEdited(true)
                            setEmailPrefix(
                              sanitizeEmailLocalPart(e.target.value)
                            )
                          }}
                          placeholder="name"
                          className="min-w-0 font-mono text-xs sm:text-sm"
                          required
                        />
                        <InputGroupAddon
                          align="inline-end"
                          className="border-l border-border bg-muted/40 px-2.5"
                        >
                          <InputGroupText className="font-mono text-xs select-none">
                            @{CORPORATE_EMAIL_DOMAIN}
                          </InputGroupText>
                        </InputGroupAddon>
                      </InputGroup>
                      <FieldDescription className="text-[11px]">
                        Only the first part can be edited. If this email already
                        exists, update the first part (e.g. add a number 0–9).
                      </FieldDescription>
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="reg-phone">
                          Phone Number (Default Password)
                        </FieldLabel>
                        <Input
                          id="reg-phone"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+255712345678"
                          required
                        />
                        <FieldDescription className="text-[11px]">
                          Required (min 8 digits). Used as the employee&apos;s
                          initial login password.
                        </FieldDescription>
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="reg-job">Job Title</FieldLabel>
                        <Input
                          id="reg-job"
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="Field Coordinator"
                          required
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="reg-hire">Hire Date</FieldLabel>
                        <Input
                          id="reg-hire"
                          type="date"
                          value={hireDate}
                          onChange={(e) => setHireDate(e.target.value)}
                          required
                        />
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel>Role</FieldLabel>
                        <Select
                          value={role}
                          onValueChange={(v) => {
                            if (
                              v === "employee" ||
                              v === "supervisor" ||
                              (v === "super_admin" && isOwnerSuperAdmin)
                            ) {
                              setRole(v)
                              if (v === "super_admin") {
                                setSupervisorId("none")
                              }
                            }
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>{ROLE_LABELS[role]}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="employee">Employee</SelectItem>
                            <SelectItem value="supervisor">
                              Supervisor
                            </SelectItem>
                            {isOwnerSuperAdmin && (
                              <SelectItem value="super_admin">
                                Super Admin
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        {role === "super_admin" && (
                          <FieldDescription className="text-[11px]">
                            Grants full Super Admin access identical to your
                            account.
                          </FieldDescription>
                        )}
                      </Field>
                      <Field>
                        <FieldLabel>Department</FieldLabel>
                        <Select
                          value={departmentId}
                          onValueChange={(v) => {
                            if (v) setDepartmentId(v)
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {data.departments.find(
                                (d) => d.id === departmentId
                              )?.name ?? "Select department"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {data.departments.map((d) => (
                              <SelectItem key={d.id} value={d.id}>
                                {d.name} ({d.code})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel>Assigned Supervisor</FieldLabel>
                        <Select
                          value={supervisorId}
                          onValueChange={(v) => {
                            if (v) setSupervisorId(v)
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {supervisorId === "none"
                                ? "None"
                                : (data.supervisors.find(
                                    (s) => s.profileId === supervisorId
                                  )?.name ?? "None")}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            {data.supervisors.map((s) => (
                              <SelectItem key={s.profileId} value={s.profileId}>
                                {s.name} ({s.employeeCode})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel>Assigned Shift</FieldLabel>
                        <Select
                          value={shiftId}
                          onValueChange={(v) => {
                            if (v) setShiftId(v)
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {shiftId === "none"
                                ? "Unassigned"
                                : (data.shifts.find((s) => s.id === shiftId)
                                    ?.name ?? "Unassigned")}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Unassigned</SelectItem>
                            {data.shifts.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                    {isOwnerSuperAdmin && editRole === "supervisor" && (
                    <div className="flex items-start justify-between gap-4 rounded-lg border border-primary/25 bg-primary/5 p-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          <ShieldCheck className="size-4 text-primary" />
                          <span>Grant admin access</span>
                        </div>
                        <FieldDescription className="text-xs">
                          Lets this supervisor manage employees, shifts,
                          departments, org-wide grading, rankings, and audit
                          logs while keeping their supervisor duties. They
                          cannot modify Super Admin or other admin accounts, or
                          their own records.
                        </FieldDescription>
                      </div>
                      <Switch
                        checked={editIsAdminDelegate}
                        onCheckedChange={setEditIsAdminDelegate}
                        aria-label="Grant admin access"
                      />
                    </div>
                  )}
                  <DialogFooter>
                      <Button type="submit" disabled={isPending}>
                        {isPending ? <Spinner /> : <Plus />}
                        <span>
                          {isPending ? "Registering..." : "Create Employee"}
                        </span>
                      </Button>
                    </DialogFooter>
                  </FieldGroup>
                </form>
              </DialogContent>
            </Dialog>
          </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Complete Multi-Facet Filter Toolbar */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <InputGroup className="w-full bg-background">
                <InputGroupAddon align="inline-start">
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Name, email, ID, title, phone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      navigateWithFilters({ q: search.trim(), page: 1 })
                    }
                  }}
                />
              </InputGroup>

              <Select
                value={roleFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setRoleFilter(v)
                  navigateWithFilters({ role: v, page: 1 })
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {roleFilter === "all"
                      ? "All Roles"
                      : (ROLE_LABELS[roleFilter as AppRole] ?? roleFilter)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="supervisor">Supervisor</SelectItem>
                  <SelectItem value="employee">Employee</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={deptFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setDeptFilter(v)
                  navigateWithFilters({ dept: v, page: 1 })
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {deptFilter === "all"
                      ? "All Departments"
                      : (data.departments.find((d) => d.id === deptFilter)
                          ?.name ?? "All Departments")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {data.departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={supFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setSupFilter(v)
                  navigateWithFilters({ sup: v, page: 1 })
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {supFilter === "all"
                      ? "All Supervisors"
                      : supFilter === "none"
                        ? "No Supervisor"
                        : (data.supervisors.find(
                            (s) => s.profileId === supFilter
                          )?.name ?? "All Supervisors")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Supervisors</SelectItem>
                  <SelectItem value="none">No Supervisor</SelectItem>
                  {data.supervisors.map((s) => (
                    <SelectItem key={s.profileId} value={s.profileId}>
                      {s.name} ({s.employeeCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={shiftFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setShiftFilter(v)
                  navigateWithFilters({ shift: v, page: 1 })
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {shiftFilter === "all"
                      ? "All Shifts"
                      : shiftFilter === "none"
                        ? "Unassigned Shift"
                        : (data.shifts.find((s) => s.id === shiftFilter)
                            ?.name ?? "All Shifts")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Shifts</SelectItem>
                  <SelectItem value="none">Unassigned Shift</SelectItem>
                  {data.shifts.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  if (!v) return
                  setStatusFilter(v)
                  navigateWithFilters({ status: v, page: 1 })
                }}
              >
                <SelectTrigger className="w-full bg-background">
                  <SelectValue>
                    {statusFilter === "all"
                      ? "All Statuses"
                      : statusFilter === "active"
                        ? "Active Only"
                        : "Inactive Only"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active Only</SelectItem>
                  <SelectItem value="inactive">Inactive Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>
                  Showing{" "}
                  <strong className="text-foreground">
                    {rangeStart}–{rangeEnd}
                  </strong>{" "}
                  of <strong className="text-foreground">{totalCount}</strong>{" "}
                  matching staff
                  {totalCount !== totalDirectoryCount
                    ? ` (${totalDirectoryCount} total)`
                    : ""}
                </span>
                {isNavPending && (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Spinner />
                    <span>Updating...</span>
                  </span>
                )}
              </div>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={isNavPending}
                  onClick={resetAllFilters}
                >
                  <RotateCcw />
                  <span>Clear Filters</span>
                </Button>
              )}
            </div>
          </div>

          {isNavPending ? (
            <AccordionListSkeleton
              rows={Math.min(pageSize, 10)}
              badgeCount={3}
              label="Loading staff directory"
            />
          ) : filtered.length === 0 ? (
            <Empty className="border border-border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UserPlus />
                </EmptyMedia>
                <EmptyTitle>No Employees Found</EmptyTitle>
                <EmptyDescription>
                  No employees matched your active filters.
                </EmptyDescription>
              </EmptyHeader>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetAllFilters}
                >
                  <RotateCcw />
                  <span>Reset Filters</span>
                </Button>
              )}
            </Empty>
          ) : (
            <Accordion
              multiple
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              {filtered.map((emp) => {
                const isSelf = emp.userId === currentUserId
                const canManageRow =
                  canManage &&
                  (isOwnerSuperAdmin ||
                    (!isSelf &&
                      emp.role !== "super_admin" &&
                      !emp.isAdminDelegate))
                const isRowToggling = togglingId === emp.profileId
                const effectiveActive = emp.isActive && !emp.banned
                return (
                  <AccordionItem key={emp.profileId} value={emp.profileId}>
                    <AccordionTrigger className="items-center gap-3 px-3 py-3.5 hover:bg-muted/30 hover:no-underline sm:px-4">
                      {rowHeaders[emp.profileId]}
                    </AccordionTrigger>

                    <AccordionContent className="pt-0 pb-4">
                      <div className="space-y-3 border-t border-border/70 pt-3.5 text-xs sm:text-sm">
                        <div className="grid gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                          <div className="flex items-start gap-2">
                            <Mail className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Work Email
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {emp.email}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <Phone className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">Phone</div>
                              <div className="truncate font-medium text-foreground">
                                {emp.phone || "—"}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <Building2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Department
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {emp.departmentName} ({emp.departmentCode})
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <UserCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Assigned Supervisor
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {emp.supervisorName ?? "None"}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Assigned Shift
                              </div>
                              <div className="truncate font-medium text-foreground">
                                {emp.shiftName
                                  ? emp.isFlexibleShift
                                    ? `${emp.shiftName} (Flexible)`
                                    : `${emp.shiftName} (${emp.shiftStartTime ?? "—"}–${emp.shiftEndTime ?? "—"})`
                                  : "Unassigned"}
                              </div>
                              {emp.workingDays.length > 0 && (
                                <div className="truncate text-[11px] text-muted-foreground">
                                  {emp.workingDays.join(", ")}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <Calendar className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <div className="min-w-0">
                              <div className="text-muted-foreground">
                                Hire Date
                              </div>
                              <div className="font-mono font-medium text-foreground">
                                {emp.hireDate}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="default"
                            nativeButton={false}
                            render={
                              <Link
                                href={`/employees/${emp.profileId}`}
                                className="no-underline!"
                              />
                            }
                          >
                            <UserCheck />
                            <span>View Full Profile</span>
                          </Button>
                          {canManageRow && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isRowToggling}
                              onClick={() => {
                                setModalError(null)
                                openEditDialog(emp)
                              }}
                            >
                              <Pencil />
                              <span>Edit Details</span>
                            </Button>
                          )}
                          {canManageRow &&
                            !isSelf &&
                            emp.role !== "super_admin" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isPending}
                              onClick={() =>
                                setResetTarget({
                                  profileId: emp.profileId,
                                  name: emp.name,
                                  email: emp.email,
                                  employeeCode: emp.employeeCode,
                                })
                              }
                            >
                              <KeyRound />
                              <span>Reset password</span>
                            </Button>
                          )}
                          {canManageRow && !isSelf && (
                            <>
                              <Button
                                size="sm"
                                variant={
                                  effectiveActive ? "outline" : "default"
                                }
                                disabled={
                                  isPending ||
                                  isRowToggling ||
                                  deletingId === emp.profileId
                                }
                                onClick={() => {
                                  setModalError(null)
                                  setStatusTarget(emp)
                                }}
                              >
                                {isRowToggling ? (
                                  <Spinner />
                                ) : effectiveActive ? (
                                  <UserX />
                                ) : (
                                  <UserCheck />
                                )}
                                <span>
                                  {isRowToggling
                                    ? effectiveActive
                                      ? "Activating..."
                                      : "Deactivating..."
                                    : effectiveActive
                                      ? "Deactivate"
                                      : "Activate Account"}
                                </span>
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={
                                  isPending ||
                                  isRowToggling ||
                                  deletingId === emp.profileId
                                }
                                onClick={() => {
                                  setModalError(null)
                                  setDeleteConfirmCode("")
                                  setDeleteTarget(emp)
                                }}
                              >
                                {deletingId === emp.profileId ? (
                                  <Spinner />
                                ) : (
                                  <Trash2 />
                                )}
                                <span>
                                  {deletingId === emp.profileId
                                    ? "Deleting..."
                                    : "Delete Account"}
                                </span>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          )}

          {totalDirectoryCount > 0 && (
            <BackendPagination
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              isPending={isNavPending}
              buildUrl={(nextPage, nextPageSize) =>
                buildEmployeesUrl({ page: nextPage, pageSize: nextPageSize })
              }
              onPageChange={(nextPage) =>
                navigateWithFilters({ page: nextPage })
              }
              onPageSizeChange={(nextPageSize) =>
                navigateWithFilters({ pageSize: nextPageSize, page: 1 })
              }
            />
          )}
        </CardContent>
      </Card>

      {/* Controlled Status Toggle Confirmation Dialog */}
      <AlertDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open && !togglingId) {
            setStatusTarget(null)
          }
        }}
      >
        <AlertDialogContent size="sm">
          {statusTarget && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {statusTarget.isActive && !statusTarget.banned
                    ? `Deactivate ${statusTarget.name}?`
                    : `Activate ${statusTarget.name}?`}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {statusTarget.isActive && !statusTarget.banned
                    ? "Deactivating revokes active sessions and prevents portal sign-in."
                    : "Restoring access allows this employee to sign in again."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {modalError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{modalError}</AlertDescription>
                </Alert>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={Boolean(togglingId)}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant={
                    statusTarget.isActive && !statusTarget.banned
                      ? "destructive"
                      : "default"
                  }
                  disabled={Boolean(togglingId)}
                  onClick={handleConfirmStatusToggle}
                >
                  {togglingId === statusTarget.profileId ? (
                    <Spinner />
                  ) : statusTarget.isActive && !statusTarget.banned ? (
                    <UserX />
                  ) : (
                    <UserCheck />
                  )}
                  <span>
                    {togglingId === statusTarget.profileId
                      ? statusTarget.isActive && !statusTarget.banned
                        ? "Deactivating..."
                        : "Activating..."
                      : statusTarget.isActive && !statusTarget.banned
                        ? "Deactivate"
                        : "Activate"}
                  </span>
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingId) {
            setDeleteTarget(null)
            setDeleteConfirmCode("")
            setModalError(null)
          }
        }}
      >
        <AlertDialogContent>
          {deleteTarget && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Permanently delete {deleteTarget.name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently deletes{" "}
                  <strong className="text-foreground">
                    {deleteTarget.name} ({deleteTarget.employeeCode})
                  </strong>{" "}
                  and removes their login account, sessions, attendance history,
                  daily reports, evaluations, and tasks. Any employees
                  supervised by them will become unassigned. This action cannot
                  be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Field>
                <FieldLabel htmlFor="confirm-delete-code">
                  Type{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {deleteTarget.employeeCode}
                  </span>{" "}
                  to confirm
                </FieldLabel>
                <Input
                  id="confirm-delete-code"
                  value={deleteConfirmCode}
                  onChange={(e) => setDeleteConfirmCode(e.target.value)}
                  placeholder={deleteTarget.employeeCode}
                  autoComplete="off"
                  className="font-mono uppercase"
                />
              </Field>
              {modalError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{modalError}</AlertDescription>
                </Alert>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={Boolean(deletingId)}>
                  Cancel
                </AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={
                    Boolean(deletingId) ||
                    deleteConfirmCode.trim().toUpperCase() !==
                      deleteTarget.employeeCode.toUpperCase()
                  }
                  onClick={handleConfirmDelete}
                >
                  {deletingId === deleteTarget.profileId ? (
                    <Spinner />
                  ) : (
                    <Trash2 />
                  )}
                  <span>
                    {deletingId === deleteTarget.profileId
                      ? "Deleting Account..."
                      : "Delete Permanently"}
                  </span>
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Edit {editing?.name} ({editing?.employeeCode})
            </DialogTitle>
            <DialogDescription>
              Update photo, name, work email, contact details, role, assigned
              supervisor, or shift.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <>
              {modalError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertDescription>{modalError}</AlertDescription>
                </Alert>
              )}
              <form onSubmit={handleEditSubmit}>
                <FieldGroup className="gap-3.5">
                  <EmployeePhotoUploader
                    name={editName}
                    value={editPhotoUrl}
                    onChange={setEditPhotoUrl}
                    disabled={isPending}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="edit-name">Full Name</FieldLabel>
                      <Input
                        id="edit-name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="edit-job">Job Title</FieldLabel>
                      <Input
                        id="edit-job"
                        value={editJobTitle}
                        onChange={(e) => setEditJobTitle(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="edit-email">Work Email</FieldLabel>
                    <Input
                      id="edit-email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder={`staff@${CORPORATE_EMAIL_DOMAIN}`}
                      required
                    />
                    <FieldDescription>
                      Enter a full work email or a prefix (automatically uses @
                      {CORPORATE_EMAIL_DOMAIN}).
                    </FieldDescription>
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="edit-phone">Phone</FieldLabel>
                      <Input
                        id="edit-phone"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="edit-hire">Hire Date</FieldLabel>
                      <Input
                        id="edit-hire"
                        type="date"
                        value={editHireDate}
                        onChange={(e) => setEditHireDate(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Role</FieldLabel>
                      <Select
                        value={editRole}
                        disabled={editing.userId === currentUserId}
                        onValueChange={(v) => {
                          if (
                            v === "super_admin" ||
                            v === "supervisor" ||
                            v === "employee"
                          ) {
                            setEditRole(v)
                          }
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>{ROLE_LABELS[editRole]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="employee">Employee</SelectItem>
                          <SelectItem value="supervisor">Supervisor</SelectItem>
                          {isOwnerSuperAdmin && (
                            <SelectItem value="super_admin">
                              Super Admin
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>Department</FieldLabel>
                      <Select
                        value={editDeptId}
                        onValueChange={(v) => {
                          if (v) setEditDeptId(v)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {data.departments.find((d) => d.id === editDeptId)
                              ?.name ?? "Department"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {data.departments.map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Supervisor</FieldLabel>
                      <Select
                        value={editSupId}
                        onValueChange={(v) => {
                          if (v) setEditSupId(v)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {editSupId === "none"
                              ? "None"
                              : (data.supervisors.find(
                                  (s) => s.profileId === editSupId
                                )?.name ?? "None")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          {data.supervisors
                            .filter((s) => s.profileId !== editing.profileId)
                            .map((s) => (
                              <SelectItem key={s.profileId} value={s.profileId}>
                                {s.name} ({s.employeeCode})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>Shift</FieldLabel>
                      <Select
                        value={editShiftId}
                        onValueChange={(v) => {
                          if (v) setEditShiftId(v)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {editShiftId === "none"
                              ? "Unassigned"
                              : (data.shifts.find((s) => s.id === editShiftId)
                                  ?.name ?? "Unassigned")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {data.shifts.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                  {isOwnerSuperAdmin && editRole === "supervisor" && (
                    <div className="flex items-start justify-between gap-4 rounded-lg border border-primary/25 bg-primary/5 p-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          <ShieldCheck className="size-4 text-primary" />
                          <span>Grant admin access</span>
                        </div>
                        <FieldDescription className="text-xs">
                          Lets this supervisor manage employees, shifts,
                          departments, org-wide grading, rankings, and audit
                          logs while keeping their supervisor duties. They
                          cannot modify Super Admin or other admin accounts, or
                          their own records.
                        </FieldDescription>
                      </div>
                      <Switch
                        checked={editIsAdminDelegate}
                        onCheckedChange={setEditIsAdminDelegate}
                        aria-label="Grant admin access"
                      />
                    </div>
                  )}
                  <DialogFooter>
                    <Button type="submit" disabled={isPending}>
                      {isPending && <Spinner />}
                      <span>
                        {isPending ? "Saving Changes..." : "Save Changes"}
                      </span>
                    </Button>
                  </DialogFooter>
                </FieldGroup>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
