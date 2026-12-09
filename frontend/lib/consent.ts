export const LOCATION_CONSENT_COOKIE = "dcf_location_consent"
export type LocationConsentState = "accepted" | "declined" | null

const CONSENT_EVENT = "dcf-consent-change"

export function getLocationConsent(): LocationConsentState {
  if (typeof window === "undefined") return null

  try {
    const stored = window.localStorage.getItem(LOCATION_CONSENT_COOKIE)
    if (stored === "accepted" || stored === "declined") {
      return stored
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  const prefix = `${LOCATION_CONSENT_COOKIE}=`
  const parts = document.cookie.split(";")
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length)
      if (value === "accepted" || value === "declined") {
        return value
      }
    }
  }
  return null
}

export function setLocationConsent(value: "accepted" | "declined") {
  if (typeof window === "undefined") return

  try {
    window.localStorage.setItem(LOCATION_CONSENT_COOKIE, value)
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  const maxAge = value === "accepted" ? 31536000 : 86400 * 30
  document.cookie = `${LOCATION_CONSENT_COOKIE}=${value}; path=/; max-age=${maxAge}; SameSite=Lax`
  window.dispatchEvent(new Event(CONSENT_EVENT))
}

export function subscribeLocationConsent(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  window.addEventListener(CONSENT_EVENT, callback)
  window.addEventListener("storage", callback)
  return () => {
    window.removeEventListener(CONSENT_EVENT, callback)
    window.removeEventListener("storage", callback)
  }
}

export function getLocationConsentServerSnapshot(): LocationConsentState {
  return null
}
