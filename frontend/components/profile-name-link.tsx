"use client"

import { ArrowUpRight } from "lucide-react"
import Link from "next/link"

export function ProfileNameLink({
  href,
  name,
  isCurrentUser = false,
}: {
  href: string
  name: string
  isCurrentUser?: boolean
}) {
  return (
    <Link
      href={href}
      title={`Open ${name}'s profile`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="group/emp-link inline-flex max-w-full items-center gap-1 font-medium text-foreground underline-offset-2 no-underline! hover:text-primary hover:underline"
    >
      <span className="truncate">
        {name}
        {isCurrentUser ? " (You)" : ""}
      </span>
      <ArrowUpRight className="size-3 shrink-0 opacity-0 transition-opacity group-hover/emp-link:opacity-80" />
    </Link>
  )
}
