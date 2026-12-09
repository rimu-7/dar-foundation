"use client"
import { ApiError, apiRequest } from "@/lib/api/client"
import { safeReturnPath } from "@/lib/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bell, CheckCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Button } from "./ui/button"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./ui/popover"
interface NotificationEntry {
  id: string
  title: string
  message: string
  href: string | null
  isRead: boolean
}
export function NotificationsMenu({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const router = useRouter(),
    client = useQueryClient()
  const query = useQuery({
    queryKey: ["notifications", userId],
    queryFn: ({ signal }) =>
      apiRequest<{ notifications: NotificationEntry[]; unreadCount: number }>(
        "/notifications",
        { signal }
      ),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })
  useEffect(() => {
    if (query.error instanceof ApiError && query.error.status === 401)
      client.setQueryData(["session"], null)
  }, [query.error, client])
  const mutation = useMutation({
    mutationFn: (body: { id?: string; markAll?: boolean }) =>
      apiRequest("/notifications", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["notifications", userId] }),
  })
  const unread = query.data?.unreadCount ?? 0
  async function openEntry(entry: NotificationEntry) {
    try {
      if (!entry.isRead) await mutation.mutateAsync({ id: entry.id })
      setOpen(false)
      if (entry.href) router.push(safeReturnPath(entry.href))
    } catch {
      /* Mutation error is displayed below; no false read state is applied. */
    }
  }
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
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[calc(100vw-1.5rem)] max-w-80 p-0"
      >
        <PopoverHeader className="flex flex-row items-center justify-between border-b px-4 py-3">
          <div>
            <PopoverTitle>Notifications</PopoverTitle>
            <PopoverDescription>{unread} unread</PopoverDescription>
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
        {(query.error || mutation.error) && (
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
                void query.refetch()
              }}
            >
              Try again
            </Button>
          </div>
        )}
        <div className="max-h-80 divide-y overflow-y-auto">
          {!query.data?.notifications.length && (
            <p className="p-6 text-center text-xs text-muted-foreground">
              {query.isPending
                ? "Loading notifications…"
                : "No notifications yet."}
            </p>
          )}
          {query.data?.notifications.map((entry) => (
            <button
              key={entry.id}
              type="button"
              disabled={mutation.isPending}
              onClick={() => void openEntry(entry)}
              className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="flex items-center justify-between gap-2 text-xs font-medium">
                {entry.title}
                {!entry.isRead && (
                  <span className="size-2 shrink-0 rounded-full bg-primary" />
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                {entry.message}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
