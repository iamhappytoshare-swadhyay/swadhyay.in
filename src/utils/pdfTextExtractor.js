import { cleanTextForSpeech } from './hindiTts.js'
import { resolveMediaUrl } from './templateActionHandler.js'

const PDF_CACHE_NAME = 'swadhyay-pdf-cache-v1'
const MAX_CACHED_PDFS = 15
const MAX_CACHEABLE_BYTES = 25 * 1024 * 1024

let pdfJsPromise = null

export function preloadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((mod) => {
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'
      }
      return mod
    })
  }
  return pdfJsPromise
}

async function readCachedPdfBytes(cacheKey) {
  if (typeof caches === 'undefined' || !cacheKey) return null
  try {
    const cache = await caches.open(PDF_CACHE_NAME)
    const match = await cache.match(cacheKey)
    if (!match) return null
    const buf = await match.arrayBuffer()
    return buf.byteLength > 0 ? new Uint8Array(buf) : null
  } catch {
    return null
  }
}

async function writeCachedPdfBytes(cacheKey, uint8) {
  if (typeof caches === 'undefined' || !cacheKey || !uint8 || uint8.byteLength === 0) return
  if (uint8.byteLength > MAX_CACHEABLE_BYTES) return
  try {
    const cache = await caches.open(PDF_CACHE_NAME)
    const keys = await cache.keys()
    if (keys.length >= MAX_CACHED_PDFS) {
      const toDelete = keys.slice(0, keys.length - MAX_CACHED_PDFS + 1)
      await Promise.all(toDelete.map((req) => cache.delete(req)))
    }
    const copy = new Uint8Array(uint8)
    await cache.put(
      cacheKey,
      new Response(copy, {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      }),
    )
  } catch {
    // Ignore Cache API quota errors
  }
}

export function cachePdfDocumentInBackground(pdfDoc, resolvedUrl) {
  if (!pdfDoc || !resolvedUrl || typeof caches === 'undefined') return
  const run = () => {
    void readCachedPdfBytes(resolvedUrl).then((existing) => {
      if (existing) return null
      return pdfDoc.getData?.().then((data) => {
        if (data && data.byteLength > 0) {
          return writeCachedPdfBytes(resolvedUrl, data)
        }
        return null
      })
    }).catch(() => {})
  }
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 3000 })
  } else {
    setTimeout(run, 1500)
  }
}

async function getPdfJs() {
  return preloadPdfJs()
}

async function fetchPdfBytes(rawUrl) {
  const resolved = resolveMediaUrl(rawUrl)
  if (!resolved || resolved === '#') {
    throw new Error('PDF URL उपलब्ध नहीं है')
  }

  try {
    const directRes = await fetch(resolved)
    if (directRes.ok) {
      return new Uint8Array(await directRes.arrayBuffer())
    }
  } catch {
    // Fallback to same-origin worker proxy when CORS blocks direct fetch
  }

  if (typeof window !== 'undefined') {
    const isLocalhost = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '')
    if (!isLocalhost) {
      const abs = new URL(resolved, window.location.origin).href
      const proxyRes = await fetch(`/__/download?url=${encodeURIComponent(abs)}`)
      if (proxyRes.ok) {
        return new Uint8Array(await proxyRes.arrayBuffer())
      }
    }
  }

  throw new Error('PDF टेक्स्ट लोड नहीं हो सका')
}

function isBoilerplateOrWatermarkLine(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  if (!s) return true
  if (/not\s+to\s+be\s+republished/i.test(s)) return true
  if (/©\s*ncert|ncert\s*©/i.test(s)) return true
  if (/^\s*(?:reprint|rationalised|first\s+edition|revised\s+edition)\s+\d{4}/i.test(s)) return true
  if (/\.indd\b/i.test(s)) return true
  if (/^isbn\b[\s:\d-]*$/i.test(s)) return true
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(s)) return true
  if (/^[\d\s\-–—./|\\•·*#()[\]{}:;,_]+$/.test(s)) return true
  return false
}

function collectFaintOrInvisibleTextSet(opList, OPS) {
  const invisibleOrFaint = new Set()
  const visible = new Set()
  if (!opList?.fnArray || !opList?.argsArray || !OPS) {
    return { invisibleOrFaint, visible }
  }

  const stack = []
  let state = { trMode: 0, alpha: 1, lum: 0 }

  const extractOpText = (args) => {
    if (!Array.isArray(args)) return ''
    let out = ''
    for (const part of args) {
      if (Array.isArray(part)) {
        for (const glyph of part) {
          if (glyph && typeof glyph === 'object' && typeof glyph.unicode === 'string') {
            out += glyph.unicode
          } else if (typeof glyph === 'string') {
            out += glyph
          }
        }
      } else if (typeof part === 'string') {
        out += part
      }
    }
    return out.replace(/\s+/g, ' ').trim()
  }

  const fnArr = opList.fnArray
  const argsArr = opList.argsArray
  for (let i = 0; i < fnArr.length; i += 1) {
    const fn = fnArr[i]
    const args = argsArr[i]

    if (fn === OPS.save) {
      stack.push({ ...state })
    } else if (fn === OPS.restore) {
      if (stack.length > 0) state = stack.pop()
    } else if (fn === OPS.setTextRenderingMode) {
      state.trMode = Number(args?.[0] ?? 0)
    } else if (fn === OPS.setGState && Array.isArray(args?.[0])) {
      for (const [key, val] of args[0]) {
        if ((key === 'ca' || key === 'CA') && typeof val === 'number') {
          state.alpha = val
        }
      }
    } else if (fn === OPS.setFillGray && typeof args?.[0] === 'number') {
      state.lum = args[0]
    } else if (fn === OPS.setFillRGBColor && args?.length >= 3) {
      const r = Number(args[0])
      const g = Number(args[1])
      const b = Number(args[2])
      const norm = r > 1 || g > 1 || b > 1 ? 1 / 255 : 1
      state.lum = 0.299 * r * norm + 0.587 * g * norm + 0.114 * b * norm
    } else if (
      fn === OPS.showText ||
      fn === OPS.showSpacedText ||
      fn === OPS.nextLineShowText ||
      fn === OPS.nextLineSetSpacingShowText
    ) {
      const txt = extractOpText(args)
      if (!txt) continue
      const isFaintOrHidden = state.trMode === 3 || state.alpha < 0.45 || state.lum > 0.84
      if (isFaintOrHidden) {
        invisibleOrFaint.add(txt)
      } else {
        visible.add(txt)
      }
    }
  }

  return { invisibleOrFaint, visible }
}

function getMedian(nums) {
  if (!nums.length) return 12
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function groupPageItemsIntoLines(items, pageHeight, faintOnlySet) {
  const rawItems = []
  const mcStack = []
  const fontSizes = []

  for (const item of items) {
    if (item.type === 'beginMarkedContent' || item.type === 'beginMarkedContentProps') {
      mcStack.push(String(item.tag || ''))
      continue
    }
    if (item.type === 'endMarkedContent') {
      mcStack.pop()
      continue
    }
    const str = String(item.str || '')
    if (!str.trim()) continue

    // Skip PDF tagged background/artifact/watermark/pagination elements
    if (mcStack.some((tag) => /^(artifact|watermark|background|pagination|header|footer)$/i.test(tag))) {
      continue
    }

    const tr = Array.isArray(item.transform) ? item.transform : [12, 0, 0, 12, 0, 0]
    const [a, b, c, d, tx, ty] = tr
    const scaleX = Math.hypot(a, b)
    const scaleY = Math.hypot(c, d)

    // Skip diagonal / vertical watermark text
    if (Math.abs(b) > 0.15 * Math.max(1, Math.abs(a)) || Math.abs(c) > 0.15 * Math.max(1, Math.abs(d))) {
      continue
    }
    if (a < 0 || d < 0) continue

    const normText = str.replace(/\s+/g, ' ').trim()
    if (faintOnlySet.has(normText)) {
      continue
    }

    const fontSize = Math.max(scaleX, scaleY, Number(item.height) || 0) || 12
    fontSizes.push(fontSize)
    rawItems.push({
      str,
      x: tx,
      y: ty,
      width: Number(item.width) || 0,
      fontSize,
    })
  }

  if (rawItems.length === 0) return []

  const medianFont = getMedian(fontSizes)
  const minReadableFont = Math.max(6.5, medianFont * 0.55)

  const filtered = rawItems.filter((it) => it.fontSize >= minReadableFont)

  // Sort top-to-bottom (y descending), then left-to-right (x ascending)
  filtered.sort((p, q) => {
    const dy = q.y - p.y
    if (Math.abs(dy) > Math.max(3, Math.min(p.fontSize, q.fontSize) * 0.45)) {
      return dy
    }
    return p.x - q.x
  })

  const lines = []
  for (const it of filtered) {
    const lastLine = lines[lines.length - 1]
    const yTol = Math.max(3, it.fontSize * 0.45)
    if (lastLine && Math.abs(lastLine.y - it.y) <= yTol) {
      lastLine.tokens.push(it)
      lastLine.y = (lastLine.y + it.y) / 2
      lastLine.fontSize = Math.max(lastLine.fontSize, it.fontSize)
    } else {
      lines.push({
        y: it.y,
        fontSize: it.fontSize,
        tokens: [it],
      })
    }
  }

  return lines
    .map((line) => {
      line.tokens.sort((p, q) => p.x - q.x)
      let text = ''
      let prevEnd = null
      for (const tok of line.tokens) {
        const piece = tok.str
        if (!piece) continue
        if (prevEnd !== null) {
          const gap = tok.x - prevEnd
          if (gap > tok.fontSize * 0.18 && !text.endsWith(' ') && !piece.startsWith(' ')) {
            text += ' '
          }
        }
        text += piece
        prevEnd = tok.x + tok.width
      }
      const cleanLine = text.replace(/\s+/g, ' ').trim()
      const isTopMargin = line.y > pageHeight * 0.93
      const isBottomMargin = line.y < pageHeight * 0.07
      return {
        text: cleanLine,
        y: line.y,
        fontSize: line.fontSize,
        isMargin: isTopMargin || isBottomMargin,
      }
    })
    .filter((ln) => {
      if (!ln.text || isBoilerplateOrWatermarkLine(ln.text)) return false
      if (ln.isMargin && (/^\d{1,4}$/.test(ln.text) || /^(?:page|पृष्ठ)\s*\d+$/i.test(ln.text))) {
        return false
      }
      return true
    })
}

function splitLongParagraph(para, maxLen = 280) {
  if (para.length <= maxLen) return [para]
  const sentences = para.match(/[^।.?!]+[।.?!]*/g) || [para]
  const out = []
  let buf = ''
  for (const rawS of sentences) {
    const s = rawS.trim()
    if (!s) continue
    if (buf && buf.length + s.length + 1 > maxLen) {
      out.push(buf.trim())
      buf = s
    } else {
      buf = buf ? `${buf} ${s}` : s
    }
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

export async function loadPdfDocument(pdfUrl, { disableFontFace = false } = {}) {
  const resolved = resolveMediaUrl(pdfUrl)
  if (!resolved || resolved === '#') {
    throw new Error('PDF URL उपलब्ध नहीं है')
  }

  const [pdfjsLib, cachedBytes] = await Promise.all([
    getPdfJs(),
    readCachedPdfBytes(resolved),
  ])

  // 1. Instant load from Cache API on repeat opens
  if (cachedBytes) {
    const cachedTask = pdfjsLib.getDocument({
      data: cachedBytes,
      useSystemFonts: true,
      disableFontFace,
      verbosity: 0,
    })
    const pdfDoc = await cachedTask.promise
    return { pdfDoc, pdfjsLib, resolvedUrl: resolved, fromCache: true }
  }

  // 2. Progressive Range-chunk streaming directly from URL so Page 1 renders immediately
  if (/^https?:\/\//i.test(resolved) || resolved.startsWith('/')) {
    try {
      const streamTask = pdfjsLib.getDocument({
        url: resolved,
        rangeChunkSize: 131072,
        disableAutoFetch: false,
        disableStream: false,
        useSystemFonts: true,
        disableFontFace,
        verbosity: 0,
      })
      const pdfDoc = await streamTask.promise
      return { pdfDoc, pdfjsLib, resolvedUrl: resolved, fromCache: false }
    } catch {
      // Fallback to same-origin proxy / full fetch if CORS blocks streaming
    }
  }

  // 3. Fallback (e.g. non-CORS external URLs via /__/download)
  const bytes = await fetchPdfBytes(resolved)
  void writeCachedPdfBytes(resolved, bytes)
  const fallbackTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
    disableFontFace,
    verbosity: 0,
  })
  const pdfDoc = await fallbackTask.promise
  return { pdfDoc, pdfjsLib, resolvedUrl: resolved, fromCache: false }
}

/**
 * Extracts only the foreground/upper readable text from an already-loaded PDFDocumentProxy
 * for TTS, filtering out watermarks, invisible/background layers, running headers/footers,
 * page numbers, and boilerplate metadata.
 */
export async function extractForegroundPdfTextChunksFromDoc(
  pdfDoc,
  pdfjsLibArg = null,
  { maxPages = 60 } = {},
) {
  const pdfjsLib = pdfjsLibArg || (await getPdfJs())
  const totalPages = Math.min(pdfDoc.numPages || 0, maxPages)

  const pagesLines = []
  const marginRepeatCounts = new Map()

  for (let p = 1; p <= totalPages; p += 1) {
    const page = await pdfDoc.getPage(p)
    const viewport = page.getViewport({ scale: 1.0 })
    const [opList, textContent] = await Promise.all([
      page.getOperatorList().catch(() => null),
      page.getTextContent({ includeMarkedContent: true }),
    ])

    const { invisibleOrFaint, visible } = collectFaintOrInvisibleTextSet(opList, pdfjsLib.OPS)
    const faintOnlySet = new Set()
    for (const s of invisibleOrFaint) {
      if (!visible.has(s)) faintOnlySet.add(s)
    }

    const lines = groupPageItemsIntoLines(textContent.items || [], viewport.height || 800, faintOnlySet)
    if (totalPages >= 2) {
      const seenOnPage = new Set()
      for (const ln of lines) {
        if (ln.isMargin && ln.text.length <= 80 && !seenOnPage.has(ln.text)) {
          seenOnPage.add(ln.text)
          marginRepeatCounts.set(ln.text, (marginRepeatCounts.get(ln.text) || 0) + 1)
        }
      }
    }
    pagesLines.push(lines)
  }

  const chunks = []
  for (const lines of pagesLines) {
    const kept = lines.filter((ln) => {
      if (ln.isMargin && (marginRepeatCounts.get(ln.text) || 0) >= 2) {
        return false
      }
      return true
    })

    let currentPara = ''
    let prevLine = null
    for (const ln of kept) {
      const verticalGap = prevLine ? prevLine.y - ln.y : 0
      const lineStep = prevLine ? prevLine.fontSize * 1.65 : 20
      const isHeadingJump = prevLine && Math.abs(ln.fontSize - prevLine.fontSize) > 2.5
      const startsNewBullet = /^(?:\d+[.)]|[•●▪▸-]|\([a-z0-9क-ह]\))\s+/i.test(ln.text)

      if (currentPara && (verticalGap > lineStep || isHeadingJump || startsNewBullet)) {
        const cleaned = cleanTextForSpeech(currentPara)
        if (cleaned) chunks.push(...splitLongParagraph(cleaned))
        currentPara = ln.text
      } else {
        if (currentPara && currentPara.endsWith('-')) {
          currentPara = currentPara.slice(0, -1) + ln.text
        } else {
          currentPara = currentPara ? `${currentPara} ${ln.text}` : ln.text
        }
      }
      prevLine = ln
    }
    if (currentPara) {
      const cleaned = cleanTextForSpeech(currentPara)
      if (cleaned) chunks.push(...splitLongParagraph(cleaned))
    }
  }

  return chunks
}

/**
 * Extracts only the foreground/upper readable text from a PDF URL for TTS.
 */
export async function extractForegroundPdfTextChunks(pdfUrl, { maxPages = 60 } = {}) {
  const { pdfDoc, pdfjsLib } = await loadPdfDocument(pdfUrl)
  try {
    return await extractForegroundPdfTextChunksFromDoc(pdfDoc, pdfjsLib, { maxPages })
  } finally {
    try {
      await pdfDoc.destroy()
    } catch {
      // ignore cleanup errors
    }
  }
}
