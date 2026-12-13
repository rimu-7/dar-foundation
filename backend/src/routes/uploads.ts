import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { eq } from "drizzle-orm"
import { db, uploadedAssets } from "../db/index.js"
import { reserveUpload } from "../lib/assets.js"
import {
  processAndUploadWebpAvatar,
  processAndUploadWebpProof,
} from "../lib/uploadthing.js"
import {
  type AppBindings,
  requireAdminAccess,
  requireAuth,
} from "../middleware/auth.js"

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024
let processing = 0
export const uploadRoutes = new Hono<AppBindings>()
for (const purpose of ["employee-photo", "field-proof"] as const) {
  uploadRoutes.post(
    `/${purpose}`,
    purpose === "employee-photo" ? requireAdminAccess() : requireAuth(),
    async (c) => {
      const contentLength = Number(c.req.header("content-length") ?? "0")
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_UPLOAD_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
      ) {
        return c.json(
          { error: "File exceeds the 12 MB maximum upload size." },
          413
        )
      }

      const form = await c.req.formData().catch(() => null)
      const file = form?.get("file")
      const name = form?.get("name")
      if (
        !(file instanceof File) ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size <= 0 ||
        file.size > MAX_UPLOAD_BYTES
      ) {
        return c.json(
          { error: "Choose a JPEG, PNG, or WebP image up to 12 MB." },
          400
        )
      }

      if (processing >= 2) {
        c.header("Retry-After", "5")
        return c.json(
          { error: "Image processing is busy. Try again shortly." },
          429
        )
      }
      processing++
      let reservation: string | undefined
      try {
        reservation = await reserveUpload(
          c.get("sessionContext")!.user.id,
          purpose,
          file.size
        )
        const processor =
          purpose === "employee-photo"
            ? processAndUploadWebpAvatar
            : processAndUploadWebpProof
        const uploaded = await processor({
          buffer: Buffer.from(await file.arrayBuffer()),
          filenameSlug: typeof name === "string" ? name : file.name,
        })
        await db
          .update(uploadedAssets)
          .set({ key: uploaded.key, url: uploaded.url, status: "ready" })
          .where(eq(uploadedAssets.key, reservation))
        return c.json({
          success: true,
          ...uploaded,
          originalBytes: file.size,
          format: "webp",
        })
      } catch (error) {
        if (reservation)
          await db
            .update(uploadedAssets)
            .set({ status: "failed" })
            .where(eq(uploadedAssets.key, reservation))
            .catch(() => {})
        if (error instanceof HTTPException) throw error
        const message = error instanceof Error ? error.message : "Unknown error"
        console.error("[uploads] Image upload failed", message)
        if (message.includes("UploadThing credentials are missing")) {
          return c.json(
            {
              error:
                "Image storage is not configured on the server (set UPLOADTHING_TOKEN in backend .env).",
            },
            503
          )
        }
        return c.json(
          {
            error:
              "Image processing or storage failed. Use a valid image and try again.",
          },
          422
        )
      } finally {
        processing--
      }
    }
  )
}
