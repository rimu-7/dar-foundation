"use client"

import { ROLE_LABELS, type AppRole } from "@/lib/permissions"
import { formatEatTime } from "@/lib/timezone"
import { Check, CheckCircle2, Copy } from "lucide-react"
import { useState } from "react"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"

export interface ActivationCredential {
  name?: string
  employeeCode?: string
  email: string
  phone?: string
  role?: AppRole
  jobTitle?: string
  departmentName?: string
  shiftName?: string | null
  hireDate?: string
  temporaryPassword: string
  activationExpiresAt: string
}

function buildCopyText(credential: ActivationCredential): string {
  const lines = ["Dar Charity Foundation — Staff Portal Credentials", ""]
  if (credential.name) lines.push(`Name: ${credential.name}`)
  if (credential.employeeCode)
    lines.push(`Employee ID: ${credential.employeeCode}`)
  if (credential.role)
    lines.push(`Role: ${ROLE_LABELS[credential.role] ?? credential.role}`)
  if (credential.departmentName)
    lines.push(`Department: ${credential.departmentName}`)
  if (credential.jobTitle) lines.push(`Job Title: ${credential.jobTitle}`)
  if (credential.shiftName) lines.push(`Shift: ${credential.shiftName}`)
  if (credential.phone) lines.push(`Phone: ${credential.phone}`)
  if (credential.hireDate) lines.push(`Hire Date: ${credential.hireDate}`)
  lines.push("")
  lines.push(`Login Email: ${credential.email}`)
  lines.push(`Default Password: ${credential.temporaryPassword}`)
  lines.push("")
  lines.push(
    "Sign in with your email and default password (your phone number). You will be asked to set your own personal password on first login."
  )
  return lines.join("\n")
}

export function ActivationCredentialDialog({
  credential,
  onClose,
}: {
  credential: ActivationCredential | null
  onClose: () => void
}) {
  const [copiedMode, setCopiedMode] = useState<"none" | "all" | "password">(
    "none"
  )

  async function handleCopy(text: string, mode: "all" | "password") {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedMode(mode)
      window.setTimeout(() => setCopiedMode("none"), 2500)
    } catch {
      setCopiedMode("none")
    }
  }

  return (
    <Dialog
      open={!!credential}
      onOpenChange={(open) => {
        if (!open) {
          setCopiedMode("none")
          onClose()
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-primary" />
            <span>New Employee Account Created</span>
          </DialogTitle>
          <DialogDescription>
            Copy and share these details privately with the employee. Their
            phone number is set as their initial default password — they will be
            prompted to set a personal password on first sign-in.
          </DialogDescription>
        </DialogHeader>
        {credential && (
          <div className="space-y-4">
            {(credential.name ||
              credential.employeeCode ||
              credential.departmentName ||
              credential.jobTitle) && (
              <div className="grid gap-2 rounded-xl border border-border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
                {credential.name && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Full Name
                    </div>
                    <div className="font-semibold text-foreground">
                      {credential.name}
                    </div>
                  </div>
                )}
                {credential.employeeCode && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Employee ID & Role
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold">
                        {credential.employeeCode}
                      </span>
                      {credential.role && (
                        <Badge variant="outline" className="text-[11px]">
                          {ROLE_LABELS[credential.role] ?? credential.role}
                        </Badge>
                      )}
                    </div>
                  </div>
                )}
                {credential.departmentName && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Department
                    </div>
                    <div className="text-foreground">
                      {credential.departmentName}
                    </div>
                  </div>
                )}
                {credential.jobTitle && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Job Title
                    </div>
                    <div className="text-foreground">{credential.jobTitle}</div>
                  </div>
                )}
                {credential.phone && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Phone Number
                    </div>
                    <div className="font-mono text-foreground">
                      {credential.phone}
                    </div>
                  </div>
                )}
                {credential.shiftName && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Shift
                    </div>
                    <div className="text-foreground">
                      {credential.shiftName}
                    </div>
                  </div>
                )}
                {credential.hireDate && (
                  <div>
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Hire Date
                    </div>
                    <div className="text-foreground">{credential.hireDate}</div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5">
              <div className="space-y-1">
                <div className="text-xs font-medium text-muted-foreground">
                  Login Email
                </div>
                <input
                  readOnly
                  type="text"
                  autoComplete="off"
                  value={credential.email}
                  className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm select-all"
                />
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-muted-foreground">
                  Initial Default Password (Phone Number)
                </div>
                <input
                  readOnly
                  type="text"
                  autoComplete="off"
                  value={credential.temporaryPassword}
                  className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm select-all"
                />
              </div>

              <p className="text-xs text-muted-foreground">
                Activation window expires{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Africa/Dar_es_Salaam",
                  dateStyle: "medium",
                }).format(new Date(credential.activationExpiresAt))}
                , {formatEatTime(credential.activationExpiresAt)} EAT.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => handleCopy(buildCopyText(credential), "all")}
              >
                {copiedMode === "all" ? <Check /> : <Copy />}
                <span>
                  {copiedMode === "all"
                    ? "Copied all details!"
                    : "Copy all details & credentials"}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  handleCopy(credential.temporaryPassword, "password")
                }
              >
                {copiedMode === "password" ? <Check /> : <Copy />}
                <span>
                  {copiedMode === "password"
                    ? "Password copied"
                    : "Copy password only"}
                </span>
              </Button>
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
