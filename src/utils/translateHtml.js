import { WORKER_API_URL } from '../config/constants.js'

const DEVANAGARI_RE = /[\u0900-\u097F]/
const memoryCache = new Map()

export function hasDevanagari(str) {
  return DEVANAGARI_RE.test(String(str || ''))
}

const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with'])

function toTitleCase(str) {
  const s = String(str || '').trim()
  if (!s) return s
  const words = s.split(/(\s+)/)
  let wordIdx = 0
  return words
    .map((part) => {
      if (/^\s+$/.test(part)) return part
      const isFirst = wordIdx === 0
      wordIdx += 1
      const lower = part.toLowerCase()
      if (!isFirst && MINOR_WORDS.has(lower.replace(/[^a-z]/g, ''))) {
        return lower
      }
      return part.replace(/^([^a-zA-Z]*)([a-zA-Z])/, (_, pre, ch) => `${pre}${ch.toUpperCase()}`)
    })
    .join('')
}

function capitalizeFirstAlpha(str) {
  return String(str || '').replace(/^([^a-zA-Z]*)([a-z])/, (_, pre, ch) => `${pre}${ch.toUpperCase()}`)
}

function getCacheKey(id, title, html) {
  return `swadhyay_tr_en_v2:${String(id || 'post')}:${String(title || '').length}:${String(html || '').length}`
}

async function requestTranslations(texts, tl = 'en') {
  if (!WORKER_API_URL || texts.length === 0) return texts
  const out = []
  const chunkSize = 250
  for (let i = 0; i < texts.length; i += chunkSize) {
    const slice = texts.slice(i, i + chunkSize)
    const res = await fetch(`${WORKER_API_URL}/api/public/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sl: 'auto', tl, texts: slice }),
    })
    if (!res.ok) throw new Error(`Translate failed (${res.status})`)
    const data = await res.json()
    if (!data?.ok || !Array.isArray(data.translations)) {
      throw new Error('Invalid translation response')
    }
    out.push(...data.translations)
  }
  return out
}

export async function translatePostToEnglish({ id = '', title = '', html = '' }) {
  const rawTitle = String(title || '')
  const rawHtml = String(html || '')

  if (!hasDevanagari(rawTitle) && !hasDevanagari(rawHtml)) {
    return { title: rawTitle, html: rawHtml }
  }

  const cacheKey = getCacheKey(id, rawTitle, rawHtml)
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey)
  }
  try {
    const stored = sessionStorage.getItem(cacheKey)
    if (stored) {
      const parsed = JSON.parse(stored)
      if (parsed && typeof parsed.html === 'string') {
        memoryCache.set(cacheKey, parsed)
        return parsed
      }
    }
  } catch {}

  const parser = new DOMParser()
  const doc = parser.parseFromString(rawHtml, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)

  const textNodes = []
  const segmentsToTranslate = []

  const includeTitle = hasDevanagari(rawTitle)
  if (includeTitle) {
    segmentsToTranslate.push(rawTitle)
  }

  let node = walker.nextNode()
  while (node) {
    const parentEl = node.parentElement
    const skip =
      !parentEl ||
      parentEl.closest('script, style, code, pre, .katex, .katex-mathml, .katex-html')
    const val = node.nodeValue || ''
    if (!skip && val.trim() && hasDevanagari(val)) {
      const lead = (val.match(/^\s*/) || [''])[0]
      const trail = (val.match(/\s*$/) || [''])[0]
      const isHeading = Boolean(parentEl.closest('h1, h2, h3, h4, h5, h6'))
      const isLabelOrBold = Boolean(
        parentEl.closest('strong, b, th') ||
          (parentEl.matches('span, font') && val.trim().split(/\s+/).length <= 5),
      )
      const isBlockStart = !node.previousSibling
      textNodes.push({ node, lead, trail, isHeading, isLabelOrBold, isBlockStart })
      segmentsToTranslate.push(val.trim())
    }
    node = walker.nextNode()
  }

  if (segmentsToTranslate.length === 0) {
    return { title: rawTitle, html: rawHtml }
  }

  const translated = await requestTranslations(segmentsToTranslate, 'en')
  let offset = 0
  const rawFinalTitle = includeTitle ? translated[offset++] || rawTitle : rawTitle
  const finalTitle = toTitleCase(rawFinalTitle)

  for (let i = 0; i < textNodes.length; i++) {
    const { node: targetNode, lead, trail, isHeading, isLabelOrBold, isBlockStart } = textNodes[i]
    let tr = translated[offset + i]
    if (tr) {
      if (isHeading || (isLabelOrBold && tr.trim().split(/\s+/).length <= 6)) {
        tr = toTitleCase(tr)
      } else if (isBlockStart) {
        tr = capitalizeFirstAlpha(tr)
      }
      targetNode.nodeValue = `${lead}${tr}${trail}`
    }
  }

  const result = {
    title: finalTitle,
    html: doc.body.innerHTML,
  }

  memoryCache.set(cacheKey, result)
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(result))
  } catch {}

  return result
}
