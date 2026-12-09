"use client"
import { formatEatTime } from "@/lib/timezone"
import { useState } from "react"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"
export interface ActivationCredential {
  email: string
  temporaryPassword: string
  activationExpiresAt: string
}
export function ActivationCredentialDialog({
  credential,
  onClose,
}: {
  credential: ActivationCredential | null
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <Dialog
      open={!!credential}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Employee activation credential</DialogTitle>
          <DialogDescription>
            Share this credential privately with the employee. They must choose
            a personal password after signing in.
          </DialogDescription>
        </DialogHeader>
        {credential && (
          <div className="space-y-4">
            <p className="text-sm break-all">{credential.email}</p>
            <label className="block space-y-1 text-sm">
              Temporary password
              <input
                readOnly
                type="text"
                autoComplete="off"
                value={credential.temporaryPassword}
                className="w-full rounded-lg border bg-muted px-3 py-2 font-mono"
              />
            </label>
            <p className="text-sm text-muted-foreground">
              Expires{" "}
              {new Intl.DateTimeFormat("en-GB", {
                timeZone: "Africa/Dar_es_Salaam",
                dateStyle: "medium",
              }).format(new Date(credential.activationExpiresAt))}
              , {formatEatTime(credential.activationExpiresAt)} EAT. Closing
              clears this credential from the dialog.
            </p>
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    credential.temporaryPassword
                  )
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}
            >
              Copy temporary password
            </Button>
            <span role="status" className="ml-3 text-sm">
              {copied ? "Copied" : ""}
            </span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
