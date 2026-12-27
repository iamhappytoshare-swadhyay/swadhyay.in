export function encodeUtf8B64(str) {
  const s = String(str ?? '')
  if (!s) return ''
  try {
    const bytes = new TextEncoder().encode(s)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i])
    }
    return btoa(bin)
  } catch {
    return ''
  }
}

export function decodeUtf8B64(b64) {
  const s = String(b64 ?? '').trim()
  if (!s) return ''
  try {
    const bin = atob(s)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i)
    }
    return new TextDecoder().decode(bytes)
  } catch {
    return ''
  }
}
