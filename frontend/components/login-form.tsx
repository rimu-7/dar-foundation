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
import { ApiError, apiRequest } from "@/lib/api/client"
import { getQueryClient } from "@/lib/api/query-client"
import { signIn } from "@/lib/auth-client"
import { safeReturnPath } from "@/lib/navigation"
import type { PortalSession } from "@/lib/types/session"
import { AlertCircle, Eye, EyeOff, Landmark, Lock, Mail } from "lucide-react"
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
              Tanzania · darfoundation.online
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
                  placeholder="name@darfoundation.online"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </InputGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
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
        <span>darfoundation.online</span>
      </CardFooter>
    </Card>
  )
}
