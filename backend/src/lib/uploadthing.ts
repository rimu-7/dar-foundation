import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { UTApi } from "uploadthing/server"
import { env } from "./env.js"

sharp.concurrency(2)
sharp.cache({ memory: 32, files: 0, items: 20 })

export async function imageDecoder(buffer: Buffer) {
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255])),
    png = buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    webp =
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
  if (!jpeg && !png && !webp) throw new Error("Unsupported image encoding")
  const decoder = sharp(buffer, {
    limitInputPixels: 16_000_000,
    animated: false,
    failOn: "warning",
  })
  const metadata = await decoder.metadata()
  if (
    !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
    (metadata.pages ?? 1) > 1
  )
    throw new Error("Use a single-frame JPEG, PNG, or WebP image.")
  return decoder
}

let utApiSingleton: UTApi | null = null

function resolveUploadThingToken(): string {
  const directToken = env.UPLOADTHING_TOKEN?.trim()
  if (directToken) {
    return directToken
  }

  const secret = env.UPLOADTHING_SECRET?.trim()
  const appId = env.UPLOADTHING_APP_ID?.trim()
  if (!secret || !appId) {
    throw new Error(
      "UploadThing credentials are missing. Configure UPLOADTHING_TOKEN or UPLOADTHING_SECRET + UPLOADTHING_APP_ID."
    )
  }

  return Buffer.from(
    JSON.stringify({
      apiKey: secret,
      appId,
      regions: ["sea1"],
    }),
    "utf8"
  ).toString("base64")
}

export function getUTApi(): UTApi {
  if (!utApiSingleton) {
    utApiSingleton = new UTApi({
      token: resolveUploadThingToken(),
    })
  }
  return utApiSingleton
}

function sanitizeFileSlug(input: string): string {
  const normalized = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return normalized || "employee"
}

async function uploadOptimizedWebp(
  optimizedBuffer: Buffer,
  filenameSlug: string
): Promise<{
  url: string
  key: string
  compressedBytes: number
}> {
  const safeSlug = sanitizeFileSlug(filenameSlug)
  const fileName = `${safeSlug}-${randomUUID().slice(0, 8)}.webp`
  const webpFile = new File([new Uint8Array(optimizedBuffer)], fileName, {
    type: "image/webp",
  })

  const utapi = getUTApi()
  const uploadResult = await utapi.uploadFiles(webpFile)

  if (uploadResult.error || !uploadResult.data) {
    throw new Error(
      uploadResult.error?.message ??
        "UploadThing rejected the WebP image upload."
    )
  }

  return {
    url: uploadResult.data.ufsUrl || uploadResult.data.url,
    key: uploadResult.data.key,
    compressedBytes: optimizedBuffer.byteLength,
  }
}

export async function processAndUploadWebpAvatar(input: {
  buffer: Buffer
  filenameSlug?: string
}) {
  const optimizedBuffer = await (
    await imageDecoder(input.buffer)
  )
    .rotate()
    .resize(512, 512, {
      fit: "cover",
      position: "attention",
    })
    .webp({
      quality: 82,
      effort: 4,
    })
    .toBuffer()

  return uploadOptimizedWebp(optimizedBuffer, input.filenameSlug ?? "employee")
}

export async function processAndUploadWebpProof(input: {
  buffer: Buffer
  filenameSlug?: string
}) {
  const optimizedBuffer = await (
    await imageDecoder(input.buffer)
  )
    .rotate()
    .resize(1440, 1440, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({
      quality: 82,
      effort: 4,
    })
    .toBuffer()

  return uploadOptimizedWebp(
    optimizedBuffer,
    input.filenameSlug ?? "field-proof"
  )
}
