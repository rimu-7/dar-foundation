"use client"

import * as React from "react"
import { MapPin, ShieldCheck, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  getLocationConsent,
  getLocationConsentServerSnapshot,
  setLocationConsent,
  subscribeLocationConsent,
} from "@/lib/consent"

const emptySubscribe = () => () => {}

export function CookieLocationBanner() {
  const isClient = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const consent = React.useSyncExternalStore(
    subscribeLocationConsent,
    getLocationConsent,
    getLocationConsentServerSnapshot
  )

  if (!isClient || consent !== null) {
    return null
  }

  function handleAccept() {
    setLocationConsent("accepted")
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => {},
        () => {},
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
      )
    }
  }

  function handleDecline() {
    setLocationConsent("declined")
  }

  return (
    <div className="fixed right-4 bottom-4 left-4 z-50 sm:left-auto sm:max-w-md">
      <Card className="border-border bg-card shadow-lg">
        <CardHeader className="pb-2">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-primary" />
              <span>Cookies &amp; Location Access</span>
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleDecline}
              aria-label="Dismiss location cookie prompt"
            >
              <X className="size-3.5" />
            </Button>
          </div>
          <CardDescription className="text-xs">
            Accept cookies &amp; location permission once to enable instant
            1-click GPS check-in and check-out without re-prompting every time.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDecline}
          >
            Not Now
          </Button>
          <Button type="button" size="sm" onClick={handleAccept}>
            <MapPin />
            <span>Accept Cookies &amp; GPS</span>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
