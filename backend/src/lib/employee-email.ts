import { randomBytes } from "node:crypto"
export const CORPORATE_EMAIL_DOMAIN = "darfoundation.online"
// Retained only to reject the legacy known password during password changes.
export const DEFAULT_EMPLOYEE_PASSWORD = "Password123"
export const createActivationSecret = () =>
  randomBytes(24).toString("base64url")
export const activationExpiry = () => new Date(Date.now() + 72 * 3600000)

export function buildCorporateEmailBase(fullName: string): string {
  const cleaned = fullName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 48)

  return cleaned || "staff"
}

export function sanitizeEmailLocalPart(input: string): string {
  const localOnly = input.split("@")[0] ?? ""
  return localOnly
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 64)
}
