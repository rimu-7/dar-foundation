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
import { changeOwnPassword } from "@/lib/api/auth"
import { DEFAULT_EMPLOYEE_PASSWORD } from "@/lib/employee-email"
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react"
import * as React from "react"

export function ChangeOwnPasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showCurrent, setShowCurrent] = React.useState(false)
  const [showNew, setShowNew] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState(false)

  const hasMinLength = newPassword.length >= 8
  const differsFromCurrent =
    newPassword.length > 0 &&
    newPassword !== currentPassword &&
    newPassword !== DEFAULT_EMPLOYEE_PASSWORD
  const passwordsMatch =
    newPassword.length > 0 && newPassword === confirmPassword

  function resetForm() {
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
    setShowCurrent(false)
    setShowNew(false)
    setError(null)
    setSuccess(false)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await changeOwnPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      })
      if (!res.success) {
        setError(res.error)
        setSubmitting(false)
        return
      }
      setSuccess(true)
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch {
      setError("Unable to update password right now. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetForm()
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Update your account password. All other active sessions will be
            signed out automatically.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="space-y-4 py-2">
            <Alert>
              <CheckCircle2 className="text-primary" />
              <AlertTitle>Password updated</AlertTitle>
              <AlertDescription>
                Your password has been changed successfully and other sessions
                were signed out.
              </AlertDescription>
            </Alert>
            <DialogFooter>
              <Button
                type="button"
                onClick={() => {
                  resetForm()
                  onOpenChange(false)
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Unable to update password</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="own-cp-current">
                  Current Password
                </FieldLabel>
                <InputGroup>
                  <InputGroupAddon align="inline-start">
                    <Lock />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="own-cp-current"
                    type={showCurrent ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setShowCurrent((prev) => !prev)}
                      aria-label={
                        showCurrent
                          ? "Hide current password"
                          : "Show current password"
                      }
                    >
                      {showCurrent ? <EyeOff /> : <Eye />}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </Field>

              <Field>
                <FieldLabel htmlFor="own-cp-new">New Password</FieldLabel>
                <InputGroup>
                  <InputGroupAddon align="inline-start">
                    <KeyRound />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="own-cp-new"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Create a strong password (min 8 chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={
                        showNew ? "Hide new password" : "Show new password"
                      }
                    >
                      {showNew ? <EyeOff /> : <Eye />}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </Field>

              <Field>
                <FieldLabel htmlFor="own-cp-confirm">
                  Confirm New Password
                </FieldLabel>
                <InputGroup>
                  <InputGroupAddon align="inline-start">
                    <ShieldCheck />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="own-cp-confirm"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                </InputGroup>
                <FieldDescription className="space-y-1 pt-1">
                  <span className="flex items-center gap-1.5 text-xs">
                    <CheckCircle2
                      className={`size-3.5 ${hasMinLength ? "text-primary" : "text-muted-foreground/50"}`}
                    />
                    <span>At least 8 characters</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs">
                    <CheckCircle2
                      className={`size-3.5 ${differsFromCurrent ? "text-primary" : "text-muted-foreground/50"}`}
                    />
                    <span>Different from current password</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs">
                    <CheckCircle2
                      className={`size-3.5 ${passwordsMatch ? "text-primary" : "text-muted-foreground/50"}`}
                    />
                    <span>Confirmation matches</span>
                  </span>
                </FieldDescription>
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  resetForm()
                  onOpenChange(false)
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  !currentPassword ||
                  !hasMinLength ||
                  !differsFromCurrent ||
                  !passwordsMatch
                }
              >
                {submitting ? <Spinner /> : <ShieldCheck />}
                <span>{submitting ? "Updating..." : "Update Password"}</span>
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
