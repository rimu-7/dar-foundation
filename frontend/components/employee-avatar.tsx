"use client"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { User } from "lucide-react"
import * as React from "react"
export function getEmployeeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ""
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase()
  }
  const single = parts[0].replace(/[^a-zA-Z0-9]/g, "") || parts[0]
  return single.slice(0, 2).toUpperCase()
}

const AVATAR_SIZE_CLASS = {
  xs: "size-7 text-[10px]",
  sm: "size-8 text-[11px]",
  md: "size-10 text-xs",
  lg: "size-12 text-sm",
} as const

const FALLBACK_ICON_CLASS = {
  xs: "size-3.5",
  sm: "size-4",
  md: "size-4",
  lg: "size-5",
} as const

export function EmployeeAvatar({
  name,
  image,
  size = "sm",
  shape = "circle",
  className,
}: {
  name: string
  image?: string | null
  size?: keyof typeof AVATAR_SIZE_CLASS
  shape?: "rounded" | "circle"
  className?: string
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const cleanSrc = image?.trim() || null
  const showImage = Boolean(cleanSrc && failedSrc !== cleanSrc)
  const initials = getEmployeeInitials(name)
  const shapeClass =
    shape === "circle"
      ? "rounded-full after:rounded-full"
      : "rounded-lg after:rounded-lg"
  const innerShapeClass = shape === "circle" ? "rounded-full" : "rounded-lg"

  return (
    <Avatar
      className={cn(
        "shrink-0 overflow-hidden border border-border",
        AVATAR_SIZE_CLASS[size],
        shapeClass,
        className
      )}
    >
      {showImage ? (
        <AvatarImage
          src={cleanSrc!}
          alt={name}
          onError={() => setFailedSrc(cleanSrc)}
          className={cn("size-full object-cover", innerShapeClass)}
        />
      ) : null}
      <AvatarFallback
        className={cn(
          "bg-primary/10 font-semibold text-primary",
          innerShapeClass
        )}
      >
        {initials ? (
          <span>{initials}</span>
        ) : (
          <User className={FALLBACK_ICON_CLASS[size]} aria-hidden="true" />
        )}
      </AvatarFallback>
    </Avatar>
  )
}
