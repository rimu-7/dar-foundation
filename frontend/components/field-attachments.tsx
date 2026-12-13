"use client"

import { IMAGE_ACCEPT, imageUploadError } from "@/lib/uploads"
import { isSafeHttpsUrl } from "@/lib/validation"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { apiRequest } from "@/lib/api/client"
import { cn } from "@/lib/utils"
import {
  AlertCircle,
  Camera,
  Expand,
  ImagePlus,
  Trash2,
  Upload,
} from "lucide-react"
import Image from "next/image"
import * as React from "react"

interface AttachmentGalleryProps {
  urls: string[]
  title?: string
  emptyLabel?: string
  compact?: boolean
  className?: string
}

/**
 * Displays uploaded field proof photos / supporting documents with click-to-zoom lightbox.
 */
export function AttachmentGallery({
  urls,
  title = "Proof Photos & Attachments",
  compact = false,
  className,
}: AttachmentGalleryProps) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null)
  const cleanUrls = urls.filter(
    (u) => typeof u === "string" && isSafeHttpsUrl(u.trim())
  )

  if (cleanUrls.length === 0) return null

  return (
    <>
      <div className={cn("space-y-2", className)}>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          <Camera className="size-3.5 text-primary" />
          <span>
            {title} ({cleanUrls.length})
          </span>
        </div>
        <div
          className={cn(
            "grid gap-2",
            compact ? "grid-cols-3 sm:max-w-sm" : "grid-cols-2 sm:grid-cols-3"
          )}
        >
          {cleanUrls.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => setPreviewUrl(url)}
              className="group relative aspect-4/3 overflow-hidden rounded-lg border border-border bg-muted/30 transition-all hover:border-primary/50 hover:ring-2 hover:ring-primary/20"
            >
              <Image
                src={url}
                alt={`Proof attachment ${idx + 1}`}
                fill
                unoptimized
                sizes="(max-width: 640px) 45vw, 180px"
                className="object-cover transition-transform duration-200 group-hover:scale-105"
              />
              <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded bg-background/85 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-xs backdrop-blur-xs">
                <Expand className="size-2.5" />
                <span>View</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <Dialog
        open={Boolean(previewUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewUrl(null)
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Field verification attachment preview
            </DialogDescription>
          </DialogHeader>
          {previewUrl && (
            <div className="relative aspect-4/3 w-full overflow-hidden rounded-xl border border-border bg-muted/30">
              <Image
                src={previewUrl}
                alt="Expanded attachment preview"
                fill
                unoptimized
                sizes="(max-width: 768px) 95vw, 680px"
                className="object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

interface FieldAttachmentsInputProps {
  urls: string[]
  onChange: (nextUrls: string[]) => void
  maxFiles?: number
  disabled?: boolean
  label?: string
  hint?: string
  namePrefix?: string
}

/**
 * Multi-photo WebP proof uploader (up to `maxFiles`) connected to `/api/upload/field-proof`.
 */
export function FieldAttachmentsInput({
  urls,
  onChange,
  maxFiles = 3,
  disabled = false,
  label = "Field Proof Photos (Optional)",
  hint = "Upload up to 3 photos (receipts, site visits, or signed notes).",
  namePrefix = "proof",
}: FieldAttachmentsInputProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = React.useState(false)
  const [uploadError, setUploadError] = React.useState<string | null>(null)

  const canAddMore = urls.length < maxFiles && !disabled && !isUploading

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ""
    if (files.length === 0) return

    setUploadError(null)
    const slotsLeft = maxFiles - urls.length
    const batch = files.slice(0, slotsLeft)
    if (files.length > slotsLeft) {
      setUploadError(`Maximum ${maxFiles} photos allowed per submission.`)
    }

    setIsUploading(true)
    const added: string[] = []
    try {
      for (const file of batch) {
        const invalid = imageUploadError(file)
        if (invalid) {
          setUploadError(invalid)
          continue
        }
        const formData = new FormData()
        formData.append("file", file)
        formData.append("name", `${namePrefix}-${Date.now()}`)

        const json = await apiRequest<{
          success?: boolean
          url?: string
          error?: string
        }>("/uploads/field-proof", {
          method: "POST",
          body: formData,
        })
        if (!json.success || !json.url || !isSafeHttpsUrl(json.url)) {
          setUploadError(json.error ?? `Failed to upload "${file.name}".`)
          continue
        }
        added.push(json.url)
      }
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "Unable to upload photo. Please try again."
      )
    } finally {
      if (added.length > 0) onChange([...urls, ...added].slice(0, maxFiles))
      setIsUploading(false)
    }
  }

  function removeAt(index: number) {
    if (disabled || isUploading) return
    onChange(urls.filter((_, idx) => idx !== index))
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-dashed border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <ImagePlus className="size-3.5 text-primary" />
            <span>{label}</span>
            <span className="text-[11px] text-muted-foreground">
              ({urls.length}/{maxFiles})
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          onChange={handleFilesSelected}
          className="hidden"
          disabled={!canAddMore}
        />

        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!canAddMore}
          onClick={() => inputRef.current?.click()}
          className="bg-background"
        >
          {isUploading ? <Spinner /> : <Upload />}
          <span>
            {isUploading
              ? "Optimizing..."
              : urls.length >= maxFiles
                ? `Max ${maxFiles} Added`
                : "Add Photo(s)"}
          </span>
        </Button>
      </div>

      {uploadError && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-destructive">
          <AlertCircle className="size-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {urls.length > 0 && (
        <div className="grid grid-cols-3 gap-2 pt-1">
          {urls.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="group relative aspect-4/3 overflow-hidden rounded-lg border border-border bg-background"
            >
              <Image
                src={url}
                alt={`Uploaded proof ${idx + 1}`}
                fill
                unoptimized
                sizes="120px"
                className="object-cover"
              />
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeAt(idx)}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="text-destructive-foreground absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-destructive shadow-xs transition-transform hover:scale-105"
                >
                  <Trash2 className="size-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
