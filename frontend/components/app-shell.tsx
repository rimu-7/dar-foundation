"use client"

import { useAuth } from "@/components/auth-provider"
import { ChangeOwnPasswordDialog } from "@/components/change-own-password-dialog"
import { CookieLocationBanner } from "@/components/cookie-location-banner"
import { EmployeeAvatar } from "@/components/employee-identity"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { mutate } from "@/lib/api/mutate"
import { getQueryClient } from "@/lib/api/query-client"
import { signOut } from "@/lib/auth-client"
import { type AppRole, ROLE_LABELS } from "@/lib/permissions"
import {
  Award,
  BarChart3,
  CalendarOff,
  ChevronsUpDown,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPinCheck,
  Moon,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  X,
} from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import * as React from "react"
import {
  useLiveNotifications,
  useLiveRouteSync,
} from "@/hooks/use-live-notifications"
import { NotificationsMenu } from "./notifications-menu"

interface NavItem {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  roles: AppRole[]
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Attendance",
    href: "/attendance",
    icon: MapPinCheck,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Daily Reports",
    href: "/reports/daily",
    icon: FileText,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Tasks",
    href: "/tasks",
    icon: ClipboardList,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Leave Requests",
    href: "/leave",
    icon: CalendarOff,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Grading",
    href: "/grading",
    icon: Award,
    roles: ["super_admin", "supervisor"],
  },
  {
    label: "Rankings",
    href: "/rankings",
    icon: Trophy,
    roles: ["super_admin", "supervisor", "employee"],
  },
  {
    label: "Reports & Exports",
    href: "/analytics",
    icon: BarChart3,
    roles: ["super_admin", "supervisor"],
  },
  {
    label: "Employees",
    href: "/employees",
    icon: Users,
    roles: ["super_admin", "supervisor"],
  },
  {
    label: "Shifts",
    href: "/shifts",
    icon: Clock,
    roles: ["super_admin"],
  },
  {
    label: "Audit Log",
    href: "/audit",
    icon: History,
    roles: ["super_admin"],
  },
]

const emptySubscribe = () => () => {}

function getPortalRouteMeta(
  pathname: string,
  role: AppRole,
  hasAdminAccess = false
): { title: string; subtitle: string } {
  if (pathname.startsWith("/audit")) {
    return {
      title: "Super Admin Audit Trail",
      subtitle:
        "Verify role updates, manual grade overrides, shift edits, leave decisions, and dispatched tasks.",
    }
  }
  if (pathname.startsWith("/leave")) {
    return {
      title: "Leave & Excuse Requests",
      subtitle:
        role === "employee"
          ? "Request leave or excused absences and track approval status."
          : "Approve team leave notices and protect approved absences from grading penalties.",
    }
  }
  if (pathname.startsWith("/tasks")) {
    return {
      title: "Official Tasks",
      subtitle:
        role === "super_admin"
          ? "Compose rich official directives for Supervisors and track employee delegation."
          : role === "supervisor"
            ? "Review Admin directives and dispatch official tasks to your assigned employees."
            : "Read official tasks assigned to you and submit completion updates.",
    }
  }
  if (pathname.startsWith("/attendance")) {
    return {
      title: "Attendance Tracking",
      subtitle:
        role === "super_admin" || hasAdminAccess
          ? "Review organization-wide attendance, GPS check-in map, early check-outs, and exportable logs."
          : role === "supervisor"
            ? "Record your own check-in/out and review staff attendance logs."
            : "GPS or manual check-in/out and your personal attendance history.",
    }
  }
  if (pathname.startsWith("/reports/daily")) {
    return {
      title: "Daily Reporting",
      subtitle:
        role === "super_admin"
          ? "Monitor employee plans, submitted reports, and evaluation status."
          : role === "supervisor"
            ? "Submit your own daily reports and review morning plans and evening summaries across all staff."
            : "Morning work plans, evening completion summaries, and supervisor review tracking.",
    }
  }
  if (pathname.startsWith("/grading")) {
    return {
      title: "Performance Grading",
      subtitle:
        "Evaluate team deliverables against the 100-point Dar Charity Foundation rubric.",
    }
  }
  if (pathname.startsWith("/rankings")) {
    return {
      title: "Employee Rankings",
      subtitle:
        "Live performance leaderboards and permanent multi-year monthly archives in Africa/Dar_es_Salaam.",
    }
  }
  if (pathname.startsWith("/analytics")) {
    return {
      title: "Reports & Exports",
      subtitle:
        "Review daily, weekly, and monthly statistics; download complete CSV exports or PDFs of the loaded pages.",
    }
  }
  if (pathname.startsWith("/employees/")) {
    return {
      title: "Employee Profile",
      subtitle:
        "Attendance, recent reports, performance evaluations, team members, and awards.",
    }
  }
  if (pathname.startsWith("/employees")) {
    return {
      title:
        role === "supervisor" && !hasAdminAccess
          ? "Employee Directory"
          : "Employee Management",
      subtitle:
        role === "supervisor" && !hasAdminAccess
          ? "View every employee's contact details, department, assigned shift, and 360° profile."
          : "Register staff, manage roles and departments, and assign supervisors and shifts.",
    }
  }
  if (pathname.startsWith("/shifts")) {
    return {
      title: "Shift Management",
      subtitle:
        "Create fixed or flexible EAT shifts and assign schedules across staff.",
    }
  }
  return {
    title: "Dashboard",
    subtitle:
      role === "super_admin"
        ? "Organization-wide attendance, daily reports, and performance overview."
        : role === "supervisor"
          ? "Organization-wide attendance, daily reports, and team grading queue."
          : "Personal attendance check-in status, daily reporting, and rankings.",
  }
}

function MobileSidebarBrandHeader() {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <SidebarHeader className="pb-1 md:pb-2">
      <SidebarMenu>
        <SidebarMenuItem className="flex items-center justify-between gap-1">
          <SidebarMenuButton
            size="lg"
            className="min-w-0 flex-1"
            render={
              <Link
                href="/dashboard"
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                }}
              />
            }
            tooltip="Dar Charity Foundation"
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <Landmark className="size-4" />
            </div>
            <div className="grid flex-1 text-left leading-tight">
              <span className="truncate text-xs font-bold tracking-wide uppercase">
                Dar Charity
              </span>
              <span className="truncate text-[11px] text-muted-foreground">
                Foundation · Tanzania
              </span>
            </div>
          </SidebarMenuButton>
          {isMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="shrink-0"
              onClick={() => setOpenMobile(false)}
              aria-label="Close navigation menu"
            >
              <X className="size-4" />
            </Button>
          )}
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>
  )
}

function SidebarNavModules({
  items,
  pathname,
  activeNavPendingHref,
  badgeCounts,
  onNavigate,
}: {
  items: NavItem[]
  pathname: string
  activeNavPendingHref: string | null
  badgeCounts: Record<string, number>
  onNavigate: (href: string) => void
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <SidebarMenu className="gap-0.5 md:gap-1">
      {items.map((item) => {
        const Icon = item.icon
        const isActive =
          pathname === item.href ||
          (item.href !== "/dashboard" && pathname.startsWith(item.href))
        const count = badgeCounts[item.href] ?? 0
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              isActive={isActive}
              render={
                <Link
                  href={item.href}
                  onClick={() => {
                    if (isMobile) setOpenMobile(false)
                    onNavigate(item.href)
                  }}
                />
              }
              tooltip={count > 0 ? `${item.label} (${count} unread)` : item.label}
            >
              {activeNavPendingHref === item.href ? <Spinner /> : <Icon />}
              <span className="flex-1 truncate">{item.label}</span>
              {count > 0 && (
                <span className="ml-auto inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground tabular-nums">
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}

export function AppShell({
  user,
  employeeCode,
  pageTitle,
  pageSubtitle,
  eatDate,
  initialRankingsPublished = false,
  children,
}: {
  user: {
    id: string
    name: string
    email: string
    role: AppRole
    hasAdminAccess?: boolean
    jobTitle?: string | null
    image?: string | null
  }
  employeeCode?: string | null
  pageTitle?: string
  pageSubtitle?: string
  eatDate?: string
  initialRankingsPublished?: boolean
  children: React.ReactNode
}) {
  const auth = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const isDelegatedAdmin =
    user.role === "supervisor" &&
    Boolean(user.hasAdminAccess || auth.data?.user.hasAdminAccess)
  const userHasAdminAccess = user.role === "super_admin" || isDelegatedAdmin
  const routeMeta = getPortalRouteMeta(pathname, user.role, userHasAdminAccess)
  const resolvedPageTitle = pageTitle ?? routeMeta.title
  const resolvedPageSubtitle = pageSubtitle ?? routeMeta.subtitle
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const [accountNotice, setAccountNotice] = React.useState<string | null>(null)
  const [signingOut, setSigningOut] = React.useState(false)
  const [revokingOther, setRevokingOther] = React.useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = React.useState(false)
  const [navPendingHref, setNavPendingHref] = React.useState<string | null>(
    null
  )
  const activeNavPendingHref =
    navPendingHref && navPendingHref !== pathname ? navPendingHref : null
  const [eatClock, setEatClock] = React.useState<string>("")
  React.useEffect(() => {
    const updateClock = () => {
      const formatted = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Dar_es_Salaam",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date())
      setEatClock(`${formatted} EAT`)
    }
    updateClock()
    const timer = setInterval(updateClock, 1000)
    return () => clearInterval(timer)
  }, [])

  useLiveRouteSync(user.id, pathname)
  const { unreadCount: liveUnreadCount, byType: liveUnreadByType, isLive } =
    useLiveNotifications(user.id)
  const sidebarBadgeCounts: Record<string, number> = {
    "/tasks": liveUnreadByType.task ?? 0,
    "/leave": liveUnreadByType.leave ?? 0,
    "/reports/daily": liveUnreadByType.report ?? 0,
    "/grading": liveUnreadByType.grade ?? 0,
    "/attendance": liveUnreadByType.attendance ?? 0,
    "/employees": liveUnreadByType.password_reset ?? 0,
  }

  const visibleNavItems = NAV_ITEMS.filter(
    (item) =>
      item.roles.includes(user.role) ||
      (userHasAdminAccess && item.roles.includes("super_admin"))
  )
  void initialRankingsPublished

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
      getQueryClient().clear()
      router.replace("/login")
      router.refresh()
    } catch {
      setAccountNotice("Unable to sign out. Please try again when connected.")
    } finally {
      setSigningOut(false)
    }
  }

  async function handleRevokeOtherSessions() {
    setRevokingOther(true)
    try {
      const result = await mutate("/auth/revoke-other-sessions", "POST", {})
      setAccountNotice(
        result.success
          ? "Your other sessions have been signed out."
          : result.error
      )
    } finally {
      setRevokingOther(false)
    }
  }

  return (
    <SidebarProvider>
      <Sidebar variant="sidebar" collapsible="icon">
        <MobileSidebarBrandHeader />

        <SidebarContent className="gap-0.5 md:gap-2">
          <SidebarGroup className="py-1 md:p-2">
            <SidebarGroupLabel className="flex h-7 items-center justify-between md:h-8">
              <span>Portal Modules</span>
              {liveUnreadCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                  {isLive && (
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                  )}
                  {liveUnreadCount > 99 ? "99+" : liveUnreadCount} new
                </span>
              ) : isLive ? (
                <span
                  title="Real-time updates active"
                  className="inline-flex items-center gap-1 text-[10px] font-normal text-muted-foreground"
                >
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Live
                </span>
              ) : null}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarNavModules
                items={visibleNavItems}
                pathname={pathname}
                activeNavPendingHref={activeNavPendingHref}
                badgeCounts={sidebarBadgeCounts}
                onNavigate={(href) => {
                  if (href !== pathname) {
                    setNavPendingHref(href)
                  }
                }}
              />
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup className="py-1 md:p-2">
            <SidebarGroupLabel className="h-7 md:h-8">
              Preferences
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5 md:gap-1">
                <SidebarMenuItem>
                  <SidebarMenuButton
                    onClick={() =>
                      setTheme(resolvedTheme === "dark" ? "light" : "dark")
                    }
                    tooltip="Toggle Theme"
                  >
                    {mounted && resolvedTheme === "dark" ? <Sun /> : <Moon />}
                    <span>
                      {mounted && resolvedTheme === "dark"
                        ? "Light Theme"
                        : "Dark Theme"}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="pt-1 md:pt-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
                    />
                  }
                >
                  <EmployeeAvatar
                    name={user.name}
                    image={user.image}
                    size="sm"
                    shape="circle"
                  />
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{user.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {employeeCode ? `${employeeCode} · ` : ""}
                      {ROLE_LABELS[user.role]}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  align="end"
                  className="min-w-56"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">
                          {user.name}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {user.email}
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {user.jobTitle ?? ROLE_LABELS[user.role]}
                        </span>
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setChangePasswordOpen(true)}
                  >
                    <KeyRound />
                    <span>Change password</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={revokingOther}
                    onClick={handleRevokeOtherSessions}
                  >
                    <ShieldCheck />
                    <span>
                      {revokingOther
                        ? "Revoking sessions..."
                        : "Revoke other sessions"}
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={signingOut}
                    onClick={handleSignOut}
                  >
                    <LogOut />
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="w-full min-w-0 flex-1 overflow-x-clip">
        <header className="sticky top-0 z-30 flex h-14 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-card/95 px-3 backdrop-blur-xs sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="-ml-1 shrink-0" />
            <Separator
              orientation="vertical"
              className="mr-1 h-4 shrink-0 sm:mr-2"
            />
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap">
                <BreadcrumbItem className="hidden 2xl:inline-flex">
                  <BreadcrumbPage className="text-muted-foreground">
                    DAR CHARITY FOUNDATION
                  </BreadcrumbPage>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden 2xl:inline-flex" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="max-w-36 truncate lg:max-w-64">
                    {resolvedPageTitle}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Badge
                    variant="outline"
                    className="hidden font-mono text-xs xl:inline-flex"
                  />
                }
              >
                <Clock className="size-3" />
                <span>
                  {eatDate ? `${eatDate} · ` : ""}
                  {eatClock || "Africa/Dar_es_Salaam"}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                Authoritative timezone: Africa/Dar_es_Salaam (UTC+3)
              </TooltipContent>
            </Tooltip>

            <Badge variant="secondary" className="hidden lg:inline-flex">
              {isDelegatedAdmin ? "Supervisor · Admin" : ROLE_LABELS[user.role]}
            </Badge>

            <NotificationsMenu userId={user.id} />

            <AlertDialog>
              <AlertDialogTrigger
                render={<Button variant="outline" size="sm" />}
              >
                <LogOut />
                <span className="hidden sm:inline">Logout</span>
              </AlertDialogTrigger>
              <AlertDialogContent size="sm">
                <AlertDialogHeader>
                  <AlertDialogTitle>Sign out of portal?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Your active session will be terminated and you will be
                    returned to the sign-in screen.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={handleSignOut}
                    disabled={signingOut}
                  >
                    {signingOut ? <Spinner /> : <LogOut />}
                    <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          {activeNavPendingHref && (
            <div className="absolute right-0 bottom-0 left-0 h-0.5 overflow-hidden bg-primary/20">
              <div className="h-full w-1/2 animate-pulse bg-primary" />
            </div>
          )}
        </header>

        <div className="flex w-full min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border/70 pb-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                {resolvedPageTitle}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {resolvedPageSubtitle}
              </p>
            </div>
            <div className="hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
              <FileSpreadsheet className="size-3.5 text-primary" />
              <span>darcharityfoundation.com.de</span>
            </div>
          </div>

          {accountNotice && (
            <p
              role="status"
              className="rounded-lg border border-border bg-muted/30 p-3 text-sm"
            >
              {accountNotice}
            </p>
          )}
          {children}
        </div>
      </SidebarInset>
      {user.role !== "super_admin" && !auth.data?.requiresCheckIn && (
        <CookieLocationBanner />
      )}
      <ChangeOwnPasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
      />
    </SidebarProvider>
  )
}
