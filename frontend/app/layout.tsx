import type { Metadata } from "next"
import { Geist_Mono, Inter } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { AppProviders } from "@/components/app-providers"

export const metadata: Metadata = {
  title: "Dar Charity Foundation | Attendance & Performance System",
  description:
    "Employee Attendance & Performance Management System for Dar Charity Foundation (Tanzania) — darcharityfoundation.com.de.",
}

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontMono.variable,
        "font-sans",
        inter.variable
      )}
    >
      <body>
        <ThemeProvider>
          <TooltipProvider>
            <AppProviders>{children}</AppProviders>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
