import { AppShell } from "@/components/app-shell"
import { AuthProvider } from "@/components/auth-provider"
import { BackgroundJobStatus } from "@/components/background-job-status"
import { CheckoutGracePopup } from "@/components/checkout-grace-popup"
import { DailyCheckInGate } from "@/components/daily-checkin-gate"
import { PortalRefresh } from "@/components/portal-refresh"
import { getPortalSession } from "@/lib/auth-server"
export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getPortalSession()
  // The page guard retains its full path/query when redirecting an anonymous user.
  if (
    !session ||
    session.user.banned ||
    session.user.mustChangePassword ||
    (session.profile && !session.profile.isActive)
  )
    return children
  return (
    <AuthProvider
      key={session.user.id + ":" + session.user.role}
      initialSession={session}
    >
      <PortalRefresh />
      <AppShell
        user={{ ...session.user, jobTitle: session.profile?.jobTitle }}
        employeeCode={session.profile?.employeeCode}
        eatDate={session.eatDate}
        initialRankingsPublished={session.rankingsPublished}
      >
        <BackgroundJobStatus userId={session.user.id} />
        <CheckoutGracePopup initialSession={session} />
        <DailyCheckInGate initialSession={session}>{children}</DailyCheckInGate>
      </AppShell>
    </AuthProvider>
  )
}
