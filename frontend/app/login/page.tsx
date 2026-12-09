import { LoginForm } from "@/components/login-form"
import { pageSearch, type PageProps } from "@/lib/api/paths"
import { getPortalSession } from "@/lib/auth-server"
import { safeReturnPath } from "@/lib/navigation"
import Image from "next/image"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default async function LoginPage({ searchParams }: PageProps) {
  const params = pageSearch(await searchParams)
  const session = await getPortalSession()
  if (
    session &&
    !session.user.banned &&
    (!session.profile || session.profile.isActive)
  )
    redirect(
      session.user.mustChangePassword
        ? "/change-password"
        : safeReturnPath(params.get("next"))
    )

  return (
    <>
      <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-background px-4 py-8 sm:px-6">
        <Image
          src="https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/Dar_es_Salaam_before_dusk.jpg/1280px-Dar_es_Salaam_before_dusk.jpg"
          alt="Dar es Salaam, Tanzania"
          fill
          unoptimized
          priority
          sizes="100vw"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-primary/70 backdrop-blur-[2px] dark:bg-background/80"
        />

        <div className="relative z-10 flex w-full max-w-md flex-col items-center">
          <Suspense fallback={null}>
            <LoginForm initialError={params.get("error") ?? undefined} />
          </Suspense>
        </div>
      </main>
    </>
  )
}
