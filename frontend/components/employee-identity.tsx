import { cn } from "@/lib/utils"
import { ArrowUpRight } from "lucide-react"
import Link from "next/link"
import type * as React from "react"
import { EmployeeAvatar } from "./employee-avatar"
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

  const textBlock = (
    <div className="min-w-0 flex-1">
      <div
        className={cn(
          "flex items-center gap-1 truncate font-medium text-foreground",
          href &&
            "underline-offset-2 group-hover/emp-id:text-primary group-hover/emp-id:underline"
        )}
      >
        <span className="truncate">
          {name}
          {isCurrentUser ? " (You)" : ""}
        </span>
        {href && (
          <ArrowUpRight className="size-3 shrink-0 opacity-0 transition-opacity group-hover/emp-id:opacity-75" />
        )}
      </div>
      {secondaryLine ? (
        <div className="truncate text-xs text-muted-foreground">
          {secondaryLine}
        </div>
      ) : null}
    </div>
  )

  const content = (
    <>
      <EmployeeAvatar name={name} image={image} size={size} shape={shape} />
      {textBlock}
      {trailing}
    </>
  )

  if (href) {
    return (
      <Link
        href={href}
        title={`Open ${name}'s profile`}
        className={cn(
          "group/emp-id flex min-w-0 items-center gap-2.5 no-underline!",
          className
        )}
      >
        {content}
      </Link>
    )
  }

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      {content}
    </div>
  )
}
