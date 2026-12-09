"use client"

import { EmployeeAvatar } from "@/components/employee-identity"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { completeInitialPasswordChange } from "@/lib/api/auth"
import { signOut } from "@/lib/auth-client"
import { DEFAULT_EMPLOYEE_PASSWORD } from "@/lib/employee-email"
import { ROLE_LABELS, type AppRole } from "@/lib/permissions"
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  ShieldCheck,
} from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

export function ChangePasswordForm({
  user,
  employeeCode,
}: {
  user: {
    name: string
    email: string
    role: AppRole
    image: string | null
  }
  employeeCode?: string | null
}) {
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showCurrent, setShowCurrent] = React.useState(false)
  const [showNew, setShowNew] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [signingOut, setSigningOut] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const hasMinLength = newPassword.length >= 8
  const differsFromDefault =
    newPassword.length > 0 && newPassword !== DEFAULT_EMPLOYEE_PASSWORD
  const passwordsMatch =
    newPassword.length > 0 && newPassword === confirmPassword

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      const res = await completeInitialPasswordChange({
        currentPassword,
        newPassword,
        confirmPassword,
      })

      if (!res.success) {
        setError(res.error)
        setSubmitting(false)
        return
      }

      router.replace("/dashboard")
      router.refresh()
    } catch {
      setError("Unable to update password right now. Please try again.")
      setSubmitting(false)
    }
  }

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
      router.replace("/login")
      router.refresh()
    } catch {
      setError("Unable to sign out. Please try again when connected.")
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <Card className="w-full max-w-md shadow-xl">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Landmark className="size-4" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wider uppercase">
                Dar Charity Foundation
              </div>
              <div className="text-[11px] text-muted-foreground">
                First-Login Security Step
              </div>
            </div>
          </div>
          <Badge variant="outline" className="gap-1">
            <ShieldCheck className="size-3 text-primary" />
            <span>Required</span>
          </Badge>
        </div>

        <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
          <EmployeeAvatar
            name={user.name}
            image={user.image}
            size="md"
            shape="circle"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-foreground">
              {user.name}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {user.email}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {employeeCode && (
                <span className="font-mono font-medium">{employeeCode} ·</span>
              )}
              <span>{ROLE_LABELS[user.role]}</span>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <CardTitle className="text-xl font-semibold">
            Set Your Personal Password
          </CardTitle>
          <CardDescription>
            Your account was provisioned with the default password. Change it to
            your own private password before accessing your dashboard.
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Unable to update password</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit}>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="cp-current">
                Current Temporary Password
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <Lock />
                </InputGroupAddon>
                <InputGroupInput
                  id="cp-current"
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter the temporary credential provided by your administrator"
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
                        ? "Hide temporary password"
                        : "Show temporary password"
                    }
                  >
                    {showCurrent ? <EyeOff /> : <Eye />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="cp-new">New Personal Password</FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <KeyRound />
                </InputGroupAddon>
                <InputGroupInput
                  id="cp-new"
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
              <FieldLabel htmlFor="cp-confirm">Confirm New Password</FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <ShieldCheck />
                </InputGroupAddon>
                <InputGroupInput
                  id="cp-confirm"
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
                    className={`size-3.5 ${differsFromDefault ? "text-primary" : "text-muted-foreground/50"}`}
                  />
                  <span>Choose a personal password</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs">
                  <CheckCircle2
                    className={`size-3.5 ${passwordsMatch ? "text-primary" : "text-muted-foreground/50"}`}
                  />
                  <span>Confirmation matches</span>
                </span>
              </FieldDescription>
            </Field>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              disabled={
                submitting ||
                !currentPassword ||
                !hasMinLength ||
                !differsFromDefault ||
                !passwordsMatch
              }
            >
              {submitting ? <Spinner /> : <ShieldCheck />}
              <span>
                {submitting
                  ? "Updating & Unlocking Dashboard..."
                  : "Save Password & Open Dashboard"}
              </span>
            </Button>
          </FieldGroup>
        </form>
      </CardContent>

      <Separator />

      <CardFooter className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Secured Session</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={signingOut}
          onClick={handleSignOut}
        >
          {signingOut ? <Spinner /> : <LogOut />}
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </Button>
      </CardFooter>
    </Card>
  )
}
