import { ChangePasswordForm } from "@/components/change-password-form"
import { requirePortalSession } from "@/lib/auth-server"
import Image from "next/image"

export default async function ChangePasswordPage() {
  const session = await requirePortalSession(
    "/change-password",
    undefined,
    true
  )

  return (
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
        <ChangePasswordForm
          user={{
            name: session.user.name,
            email: session.user.email,
            role: session.user.role,
            image: session.user.image,
          }}
          employeeCode={session.profile?.employeeCode}
        />
      </div>
    </main>
  )
}
