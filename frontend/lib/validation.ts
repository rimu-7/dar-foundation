import { z } from "zod"

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^0\.0\.0\.0$/,
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
]

export function isSafeHttpsUrl(value: string): boolean {
  if (!value || value.length > 2048) return false
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== "https:") return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    if (!host || PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
      return false
    }
    return true
  } catch {
    return false
  }
}

export const safeHttpsUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeHttpsUrl, "Use a valid public HTTPS URL.")
