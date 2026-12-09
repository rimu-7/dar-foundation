import { getPortalSession } from "@/lib/auth-server"
import { redirect } from "next/navigation"
export default async function HomePage() {
  const session = await getPortalSession()
  redirect(
    session
      ? session.user.mustChangePassword
        ? "/change-password"
        : "/dashboard"
      : "/login"
  )
}
