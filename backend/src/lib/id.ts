import { customAlphabet, nanoid } from "nanoid"

const hexAlphabet = customAlphabet("0123456789abcdef", 64)

/** Generates a 21-character URL-safe NanoID for database records and request IDs. */
export function createId(size = 21): string {
  return nanoid(size)
}

/** Generates a 32-character URL-safe NanoID token for temporary activation credentials. */
export function createToken(size = 32): string {
  return nanoid(size)
}

/** Generates a 64-character lowercase hexadecimal secret string for development defaults. */
export function createSecretHex(): string {
  return hexAlphabet()
}
