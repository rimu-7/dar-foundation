"use client"

import {
  type LiveNotificationEntry,
  useLiveNotifications,
} from "@/hooks/use-live-notifications"
import { apiRequest } from "@/lib/api/client"
import { safeReturnPath } from "@/lib/navigation"
import { formatEatTime } from "@/lib/timezone"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Bell, CheckCheck } from "lucide-react"
import { toast } from "next-toast"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { Button } from "./ui/button"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./ui/popover"

export function NotificationsMenu({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const client = useQueryClient()
  const {
    notifications,
    unreadCount: unread,
    isLive,
    isPending,
    error,
    refetch,
    incomingToast,
    dismissToast,
  } = useLiveNotifications(userId)

  const mutation = useMutation({
    mutationFn: (body: { id?: string; markAll?: boolean }) =>
      apiRequest("/notifications", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: (_data, variables) => {
      void client.invalidateQueries({ queryKey: ["notifications", userId] })
      if (variables.markAll) {
        toast.success("All notifications marked as read")
      }
    },
    onError: () => {
      toast.error("Unable to update notifications. Please try again.")
    },
  })

  const openEntry = useCallback(
    async (entry: LiveNotificationEntry) => {
      try {
        if (!entry.isRead) await mutation.mutateAsync({ id: entry.id })
        setOpen(false)
        dismissToast()
        if (entry.href) router.push(safeReturnPath(entry.href))
      } catch {
        /* Mutation error is displayed via next-toast and alert banner. */
      }
    },
    [mutation, dismissToast, router]
  )

  // Dispatch incoming real-time SSE notifications through next-toast
  useEffect(() => {
    if (!incomingToast) return
    const titleLower = incomingToast.title.toLowerCase()
    const options = {
      id: `notif-${incomingToast.id}`,
      description: incomingToast.message,
      duration: 6000,
      action: incomingToast.href
        ? {
            label: "View",
            onClick: () => {
              void openEntry(incomingToast)
            },
          }
        : undefined,
    }
    if (titleLower.includes("return") || titleLower.includes("revision")) {
      toast.warning(incomingToast.title, options)
    } else if (
      titleLower.includes("approved") ||
      titleLower.includes("passed") ||
      titleLower.includes("completed")
    ) {
      toast.success(incomingToast.title, options)
    } else {
      toast.info(incomingToast.title, options)
    }
    dismissToast()
  }, [incomingToast, dismissToast, openEntry])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            className="relative"
            aria-label="Open notifications"
          />
        }
      >
        <Bell className="size-4" />
        {unread > 0 ? (
          <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums shadow-xs">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : isLive ? (
          <span
            title="Live notifications connected"
            className="absolute right-1 bottom-1 size-1.5 rounded-full bg-emerald-500"
          />
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[calc(100vw-1.5rem)] max-w-80 p-0"
      >
        <PopoverHeader className="flex flex-row items-center justify-between border-b px-4 py-3">
          <div>
            <PopoverTitle className="flex items-center gap-1.5">
              <span>Notifications</span>
              {isLive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Live
                </span>
              )}
            </PopoverTitle>
            <PopoverDescription className="tabular-nums">
              {unread} unread
            </PopoverDescription>
          </div>
          {!!unread && (
            <Button
              size="xs"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate({ markAll: true })}
            >
              <CheckCheck />
              Mark read
            </Button>
          )}
        </PopoverHeader>
        {(error || mutation.error) && (
          <div
            role="alert"
            className="space-y-2 border-b p-3 text-xs text-destructive"
          >
            Unable to update notifications. Their read state has been kept.
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                mutation.reset()
                void refetch()
              }}
            >
              Try again
            </Button>
          </div>
        )}
        <div className="max-h-80 divide-y overflow-y-auto">
          {!notifications.length && (
            <p className="p-6 text-center text-xs text-muted-foreground">
              {isPending ? "Loading notifications…" : "No notifications yet."}
            </p>
          )}
          {notifications.map((entry) => (
            <button
              key={entry.id}
              type="button"
              disabled={mutation.isPending}
              onClick={() => void openEntry(entry)}
              className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring ${
                !entry.isRead ? "bg-primary/[0.03]" : ""
              }`}
            >
              <span className="flex items-center justify-between gap-2 text-xs font-medium">
                <span className="truncate">{entry.title}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {entry.createdAt && (
                    <span className="text-[10px] font-normal text-muted-foreground tabular-nums">
                      {formatEatTime(entry.createdAt)}
                    </span>
                  )}
                  {!entry.isRead && (
                    <span className="size-2 shrink-0 rounded-full bg-primary" />
                  )}
                </span>
              </span>
              <span className="line-clamp-2 text-xs text-muted-foreground">
                {entry.message}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
