"use client"

import { IMAGE_ACCEPT, imageUploadError } from "@/lib/uploads"

import { EmployeeAvatar } from "@/components/employee-identity"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { apiRequest } from "@/lib/api/client"
import { Camera, ImagePlus, Trash2 } from "lucide-react"
import * as React from "react"

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function EmployeePhotoUploader({
  name,
  value,
  onChange,
  disabled = false,
}: {
  name: string
  value: string | null
  onChange: (nextUrl: string | null) => void
  disabled?: boolean
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [stats, setStats] = React.useState<{
    originalBytes: number
    compressedBytes: number
  } | null>(null)

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    const invalid = imageUploadError(file)
    if (invalid) {
      setError(invalid)
      return
    }
    setError(null)
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      if (name.trim()) {
        formData.append("name", name.trim())
      }

      const payload = await apiRequest<{
        success: boolean
        url?: string
        error?: string
        originalBytes?: number
        compressedBytes?: number
      }>("/uploads/employee-photo", {
        method: "POST",
        body: formData,
      })

      if (!payload.success || !payload.url) {
        setError(payload.error ?? "Photo upload failed.")
        return
      }

      onChange(payload.url)
      if (
        typeof payload.originalBytes === "number" &&
        typeof payload.compressedBytes === "number"
      ) {
        setStats({
          originalBytes: payload.originalBytes,
          compressedBytes: payload.compressedBytes,
        })
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to upload photo. Please try again."
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-3">
        {uploading ? (
          <div className="flex size-14 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
            <Spinner />
          </div>
        ) : (
          <EmployeeAvatar
            name={name || ""}
            image={value}
            size="lg"
            shape="circle"
            className="size-14"
          />
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-xs font-medium text-foreground">
            Employee Photo (Auto-compressed WebP)
          </div>
          <div className="text-[11px] text-muted-foreground">
            {uploading
              ? "Resizing & converting to .webp via UploadThing..."
              : stats && value
                ? `Saved as WebP (${formatBytes(stats.originalBytes)} → ${formatBytes(stats.compressedBytes)})`
                : value
                  ? "WebP photo stored on UploadThing"
                  : "Upload JPG/PNG/WebP — resized to 512×512 WebP"}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              ref={inputRef}
              type="file"
              accept={IMAGE_ACCEPT}
              className="hidden"
              disabled={disabled || uploading}
              onChange={handleFileSelect}
            />
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? <Spinner /> : value ? <Camera /> : <ImagePlus />}
              <span>
                {uploading
                  ? "Uploading WebP..."
                  : value
                    ? "Replace Photo"
                    : "Upload Photo"}
              </span>
            </Button>

            {value && !uploading && (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={disabled}
                onClick={() => {
                  onChange(null)
                  setStats(null)
                  setError(null)
                }}
              >
                <Trash2 />
                <span>Remove</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
