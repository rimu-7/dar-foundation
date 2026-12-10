export const CORPORATE_EMAIL_DOMAIN = "darcharityfoundation.com.de"
export const DEFAULT_EMPLOYEE_PASSWORD = "Password123"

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

export function formatCorporateEmailCandidate(
  fullName: string,
  suffix?: number
): string {
  const base = buildCorporateEmailBase(fullName)
  return suffix === undefined
    ? `${base}@${CORPORATE_EMAIL_DOMAIN}`
    : `${base}${suffix}@${CORPORATE_EMAIL_DOMAIN}`
}
