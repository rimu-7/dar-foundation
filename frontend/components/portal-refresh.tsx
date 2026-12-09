"use client"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect } from "react"
import { useAuth } from "./auth-provider"
export function PortalRefresh() {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams(),
    auth = useAuth()
  useEffect(() => {
    const refresh = () => router.refresh()
    window.addEventListener("portal:data-changed", refresh)
    return () => window.removeEventListener("portal:data-changed", refresh)
  }, [router])
  useEffect(() => {
    if (auth.data === null)
      router.replace(
        "/login?next=" +
          encodeURIComponent(pathname + (params.size ? "?" + params : ""))
      )
    else if (auth.data?.user.mustChangePassword)
      router.replace("/change-password")
    else if (
      auth.data?.user.banned ||
      (auth.data?.profile && !auth.data.profile.isActive)
    )
      router.replace("/login?error=inactive")
  }, [auth.data, router, pathname, params])
  return null
}
