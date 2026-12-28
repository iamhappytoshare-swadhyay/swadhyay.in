/**
 * Compresses and resizes an image File in the browser for fast mobile loading.
 * Converts large images to WebP (or JPEG fallback) capped at maxWidth.
 */
export async function compressImageForMobile(
  file,
  { maxWidth = 1200, maxHeight = 1600, quality = 0.82 } = {},
) {
  if (!file || !file.type || !file.type.startsWith('image/')) return file
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return file
  }

  try {
    const bitmap = await createImageBitmap(file)
    const origW = bitmap.width
    const origH = bitmap.height
    if (!origW || !origH) {
      bitmap.close?.()
      return file
    }

    const scale = Math.min(1, maxWidth / origW, maxHeight / origH)
    const targetW = Math.max(1, Math.round(origW * scale))
    const targetH = Math.max(1, Math.round(origH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close?.()
      return file
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH)
    bitmap.close?.()

    const toBlob = (mime, q) =>
      new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, q))

    let outMime = 'image/webp'
    let blob = await toBlob(outMime, quality)
    if (!blob || blob.type !== 'image/webp') {
      outMime = 'image/jpeg'
      blob = await toBlob(outMime, quality)
    }
    if (!blob) return file

    // Keep original if already smaller and within target dimensions
    if (scale === 1 && blob.size >= file.size) {
      return file
    }

    const ext = outMime === 'image/webp' ? 'webp' : 'jpg'
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    })
  } catch {
    return file
  }
}
