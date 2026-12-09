export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp"
export function imageUploadError(
  file: Pick<File, "type" | "size">
): string | null {
  if (!IMAGE_ACCEPT.split(",").includes(file.type))
    return "Choose a JPEG, PNG, or WebP image."
  if (file.size < 1 || file.size > 12 * 1024 * 1024)
    return "Choose an image between 1 byte and 12 MiB."
  return null
}
