"use client"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Textarea } from "@/components/ui/textarea"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { requestPasswordReset } from "@/lib/api/auth"
import { ApiError, apiRequest } from "@/lib/api/client"
import { getQueryClient } from "@/lib/api/query-client"
import { signIn } from "@/lib/auth-client"
import { safeReturnPath } from "@/lib/navigation"
import type { PortalSession } from "@/lib/types/session"
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Landmark,
  Lock,
  Mail,
} from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

export function LoginForm({ initialError }: { initialError?: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [error, setError] = React.useState<string | null>(
    initialError === "inactive" || initialError === "banned"
      ? "Your account has been deactivated. Please contact the Super Administrator."
      : null
  )
  const [submitting, setSubmitting] = React.useState(false)
  const [forgotOpen, setForgotOpen] = React.useState(false)
  const [forgotEmail, setForgotEmail] = React.useState("")
  const [forgotNote, setForgotNote] = React.useState("")
  const [forgotSubmitting, setForgotSubmitting] = React.useState(false)
  const [forgotError, setForgotError] = React.useState<string | null>(null)
  const [forgotSuccess, setForgotSuccess] = React.useState<string | null>(null)

  async function handleForgotSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setForgotError(null)
    setForgotSubmitting(true)
    const result = await requestPasswordReset({
      email: forgotEmail.trim(),
      note: forgotNote.trim() || undefined,
    })
    setForgotSubmitting(false)
    if (!result.success) {
      setForgotError(result.error)
      return
    }
    setForgotSuccess(result.data.message)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError("Please enter both your work email and password.")
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const result = await signIn.email({
        email: email.trim(),
        password,
      })

      if (result.error) {
        setError(
          result.error.message || "Invalid email or password. Please try again."
        )
        setSubmitting(false)
        return
      }

      const session = await apiRequest<PortalSession>("/me")
      getQueryClient().setQueryData(["session"], session)
      const nextPath = safeReturnPath(searchParams.get("next"))
      router.replace(
        session.user.mustChangePassword ? "/change-password" : nextPath
      )
      router.refresh()
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.message
          : "Unable to complete sign-in right now. Please try again."
      )
      setSubmitting(false)
    }
  }

  return (
    <Card className="w-full max-w-md shadow-xl">
      <CardHeader className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Landmark className="size-5" />
          </div>
          <div>
            <div className="text-xs font-bold tracking-wider uppercase">
              Dar Charity Foundation
            </div>
            <div className="text-xs text-muted-foreground">
              Tanzania · darcharityfoundation.com.de
            </div>
          </div>
        </div>
        <CardTitle className="text-xl font-semibold">
          Sign in to Portal
        </CardTitle>
        <CardDescription>
          Enter your organization email and password to continue
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Sign-in failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit}>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="email">Organization Email</FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <Mail />
                </InputGroupAddon>
                <InputGroupInput
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@darcharityfoundation.com.de"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </InputGroup>
            </Field>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email.trim())
                    setForgotNote("")
                    setForgotError(null)
                    setForgotSuccess(null)
                    setForgotOpen(true)
                  }}
                  className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <Lock />
                </InputGroupAddon>
                <InputGroupInput
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                New staff accounts are provisioned by the Super Admin under
                Employees.
              </FieldDescription>
            </Field>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              disabled={submitting}
            >
              {submitting && <Spinner />}
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
            </Button>
          </FieldGroup>
        </form>
      </CardContent>

      <Separator />

      <CardFooter className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Africa/Dar_es_Salaam (EAT)</span>
        <span>darcharityfoundation.com.de</span>
      </CardFooter>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              <span>Request Password Reset</span>
            </DialogTitle>
            <DialogDescription>
              Forgot your password? Send a reset request to the Super
              Administrator. Once reset, sign in with the temporary password
              they share to set a new personal password.
            </DialogDescription>
          </DialogHeader>

          {forgotSuccess ? (
            <div className="space-y-4 py-2">
              <Alert>
                <CheckCircle2 className="text-primary" />
                <AlertTitle>Request sent</AlertTitle>
                <AlertDescription>{forgotSuccess}</AlertDescription>
              </Alert>
              <DialogFooter>
                <Button type="button" onClick={() => setForgotOpen(false)}>
                  Back to Sign In
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              {forgotError && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>Unable to send request</AlertTitle>
                  <AlertDescription>{forgotError}</AlertDescription>
                </Alert>
              )}

              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="forgot-email">
                    Organization Email
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon align="inline-start">
                      <Mail />
                    </InputGroupAddon>
                    <InputGroupInput
                      id="forgot-email"
                      type="email"
                      placeholder="name@darcharityfoundation.com.de"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      required
                    />
                  </InputGroup>
                </Field>

                <Field>
                  <FieldLabel htmlFor="forgot-note">
                    Note for Admin (optional)
                  </FieldLabel>
                  <Textarea
                    id="forgot-note"
                    rows={3}
                    maxLength={300}
                    placeholder="Optional context (e.g. locked out on new device)"
                    value={forgotNote}
                    onChange={(e) => setForgotNote(e.target.value)}
                  />
                </Field>
              </FieldGroup>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setForgotOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={forgotSubmitting || !forgotEmail.trim()}
                >
                  {forgotSubmitting && <Spinner />}
                  <span>
                    {forgotSubmitting ? "Sending..." : "Send Reset Request"}
                  </span>
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
