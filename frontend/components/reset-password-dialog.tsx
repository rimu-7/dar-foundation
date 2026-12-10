"use client"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { reissueEmployeeActivation } from "@/lib/api/employees"
import { formatEatTime } from "@/lib/timezone"
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from "lucide-react"
import * as React from "react"

export interface ResetPasswordTarget {
  profileId: string
  name: string
  email: string
  employeeCode?: string | null
}

function generateReadableTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  const values = new Uint32Array(10)
  crypto.getRandomValues(values)
  let body = ""
  for (let i = 0; i < values.length; i++) {
    body += chars[values[i]! % chars.length]
  }
  return `Dar@${body}`
}

export function ResetPasswordDialog({
  target,
  onClose,
  onCompleted,
}: {
  target: ResetPasswordTarget | null
  onClose: () => void
  onCompleted?: () => void
}) {
  const [tempPassword, setTempPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{
    temporaryPassword: string
    activationExpiresAt: string
  } | null>(null)
  const [copiedMode, setCopiedMode] = React.useState<
    "none" | "password" | "details"
  >("none")

  React.useEffect(() => {
    if (target) {
      setTempPassword(generateReadableTempPassword())
      setShowPassword(true)
      setError(null)
      setResult(null)
      setCopiedMode("none")
    }
  }, [target])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!target) return
    const trimmed = tempPassword.trim()
    if (trimmed.length < 8) {
      setError("Temporary password must be at least 8 characters.")
      return
    }
    setError(null)
    setSubmitting(true)
    const res = await reissueEmployeeActivation(target.profileId, trimmed)
    setSubmitting(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    setResult(res.data)
    onCompleted?.()
  }

  async function copyText(text: string, mode: "password" | "details") {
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
      open={!!target}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            <span>
              {result ? "Password Reset Complete" : "Reset Staff Password"}
            </span>
          </DialogTitle>
          <DialogDescription>
            {result
              ? "Share this temporary password privately. When they sign in, they will automatically be prompted to set their own new password."
              : "Set a temporary / default password for this staff member. Their current sessions will be signed out and they must change it on next login."}
          </DialogDescription>
        </DialogHeader>

        {target && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-sm">
            <div className="font-semibold text-foreground">{target.name}</div>
            <div className="text-xs text-muted-foreground break-all">
              {target.email}
              {target.employeeCode ? ` · ${target.employeeCode}` : ""}
            </div>
          </div>
        )}

        {result && target ? (
          <div className="space-y-4">
            <Alert>
              <CheckCircle2 className="text-primary" />
              <AlertTitle>Ready to share</AlertTitle>
              <AlertDescription>
                Valid until{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Africa/Dar_es_Salaam",
                  dateStyle: "medium",
                }).format(new Date(result.activationExpiresAt))}
                , {formatEatTime(result.activationExpiresAt)} EAT.
              </AlertDescription>
            </Alert>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                Temporary / Default Password
              </div>
              <div className="rounded-lg border bg-muted px-3 py-2.5 font-mono text-sm select-all">
                {result.temporaryPassword}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() =>
                  copyText(
                    `Portal Login Reset\nEmail: ${target.email}\nTemporary Password: ${result.temporaryPassword}\n\nSign in and you will be prompted to set your own new password.`,
                    "details"
                  )
                }
              >
                {copiedMode === "details" ? <Check /> : <Copy />}
                <span>
                  {copiedMode === "details"
                    ? "Copied login details"
                    : "Copy login details"}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => copyText(result.temporaryPassword, "password")}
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
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Reset failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="reset-temp-password">
                    Temporary / Default Password
                  </FieldLabel>
                  <button
                    type="button"
                    onClick={() =>
                      setTempPassword(generateReadableTempPassword())
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    <RefreshCw className="size-3" />
                    <span>Generate random</span>
                  </button>
                </div>
                <InputGroup>
                  <InputGroupAddon align="inline-start">
                    <KeyRound />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="reset-temp-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="off"
                    placeholder="Enter default temporary password (min 8 chars)"
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    minLength={8}
                    maxLength={128}
                    required
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? <EyeOff /> : <Eye />}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <FieldDescription>
                  You can keep the generated password or type your own default
                  password (at least 8 characters).
                </FieldDescription>
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting || tempPassword.trim().length < 8}
              >
                {submitting ? <Spinner /> : <ShieldCheck />}
                <span>
                  {submitting ? "Resetting..." : "Set Temporary Password"}
                </span>
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
