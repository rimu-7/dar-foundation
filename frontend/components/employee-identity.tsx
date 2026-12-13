import { cn } from "@/lib/utils"
import type * as React from "react"
import { EmployeeAvatar } from "./employee-avatar"
import { ProfileNameLink } from "./profile-name-link"
export { EmployeeAvatar, getEmployeeInitials } from "./employee-avatar"
export function EmployeeIdentity({
  name,
  image,
  code,
  subtitle,
  isCurrentUser = false,
  size = "sm",
  shape = "circle",
  href,
  trailing,
  className,
}: {
  name: string
  image?: string | null
  code?: string | null
  subtitle?: string | null
  isCurrentUser?: boolean
  size?: "xs" | "sm" | "md" | "lg"
  shape?: "rounded" | "circle"
  href?: string
  insideButton?: boolean
  trailing?: React.ReactNode
  className?: string
}) {
  const secondaryLine = [code, subtitle].filter(Boolean).join(" · ")

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <EmployeeAvatar name={name} image={image} size={size} shape={shape} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center">
          {href ? (
            <ProfileNameLink
              href={href}
              name={name}
              isCurrentUser={isCurrentUser}
            />
          ) : (
            <span className="truncate font-medium text-foreground">
              {name}
              {isCurrentUser ? " (You)" : ""}
            </span>
          )}
        </div>
        {secondaryLine ? (
          <div className="truncate text-xs text-muted-foreground">
            {secondaryLine}
          </div>
        ) : null}
      </div>
      {trailing}
    </div>
  )
}
