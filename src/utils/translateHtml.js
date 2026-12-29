import { WORKER_API_URL } from '../config/constants.js'

const DEVANAGARI_RE = /[\u0900-\u097F]/
const memoryCache = new Map()

export function hasDevanagari(str) {
  return DEVANAGARI_RE.test(String(str || ''))
}

const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with'])

function fixEnglishOrdinals(str) {
  return String(str || '').replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_, numStr) => {
    const n = Number(numStr)
    const mod100 = n % 100
    let suffix = 'th'
    if (mod100 < 11 || mod100 > 13) {
      const mod10 = n % 10
      if (mod10 === 1) suffix = 'st'
      else if (mod10 === 2) suffix = 'nd'
      else if (mod10 === 3) suffix = 'rd'
    }
    return `${numStr}${suffix}`
  })
}

function polishEnglishTranslation(str) {
  let s = String(str || '')
  if (!s) return s
  s = fixEnglishOrdinals(s)
  s = s
    .replace(/\b([Cc]hief)\s+off\b/g, '$1 of')
    .replace(/\b([A-Za-z]+)\s+off\s+(defence|defense|staff|india|army|navy|air|police|justice|minister|ministry|commission|board|council|committee|state|union|education|railways|finance|home|external)\b/gi, '$1 of $2')
    .replace(/\bair\s+army\s+chief\b/gi, 'Air Force Chief')
    .replace(/\bair\s+army\b/gi, 'Air Force')
    .replace(/\bchief\s+of\s+defense\s+staff\b/gi, 'Chief of Defence Staff')
  return s
}

function toTitleCase(str) {
  const s = polishEnglishTranslation(str).trim()
  if (!s) return s
  const words = s.split(/(\s+)/)
  let wordIdx = 0
  return words
    .map((part) => {
      if (/^\s+$/.test(part)) return part
      const isFirst = wordIdx === 0
      wordIdx += 1
      if (/^\d+(st|nd|rd|th)$/i.test(part)) return part.toLowerCase()
      const lower = part.toLowerCase()
      if (!isFirst && MINOR_WORDS.has(lower.replace(/[^a-z]/g, ''))) {
        return lower
      }
      return part.replace(/^([^a-zA-Z]*)([a-zA-Z])/, (_, pre, ch) => `${pre}${ch.toUpperCase()}`)
    })
    .join('')
}

function capitalizeFirstAlpha(str) {
  const s = polishEnglishTranslation(str)
  if (/^\s*\d+(st|nd|rd|th)\b/i.test(s)) {
    return s.replace(/^(\s*\d+(?:st|nd|rd|th)\s+)([a-z])/i, (_, pre, ch) => `${pre.toLowerCase()}${ch.toUpperCase()}`)
  }
  return s.replace(/^([^a-zA-Z]*)([a-z])/, (_, pre, ch) => `${pre}${ch.toUpperCase()}`)
}

function getCacheKey(id, title, html) {
  return `swadhyay_tr_en_v5:${String(id || 'post')}:${String(title || '').length}:${String(html || '').length}`
}

async function translateBatchViaGoogleGtx(texts, tl = 'en') {
  const clean = texts.map((t) => String(t ?? '').replace(/\r?\n+/g, ' ').trim())
  const joined = clean.join('\n')
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=hi&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(joined)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GTX failed (${res.status})`)
  const data = await res.json()
  if (!Array.isArray(data?.[0])) throw new Error('Invalid GTX response')
  const combined = data[0].map((seg) => (Array.isArray(seg) ? String(seg[0] || '') : '')).join('')
  const parts = combined.split(/\r?\n/)
  if (parts.length !== clean.length) throw new Error('GTX line mismatch')
  return parts
}

async function translateSingleViaMyMemory(text, tl = 'en') {
  const q = String(text ?? '').trim()
  if (!q) return ''
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(`hi|${tl}`)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`MyMemory failed (${res.status})`)
  const data = await res.json()
  const tr = data?.responseData?.translatedText
  if (!tr || Number(data?.responseStatus) !== 200) {
    throw new Error('Invalid MyMemory response')
  }
  return String(tr)
}

async function translateViaMyMemory(texts, tl = 'en') {
  const out = new Array(texts.length)
  const batches = []
  let cur = []
  let curLen = 0
  for (let i = 0; i < texts.length; i += 1) {
    const clean = String(texts[i] ?? '').replace(/\r?\n+/g, ' ').trim()
    if (cur.length > 0 && curLen + clean.length + 1 > 400) {
      batches.push(cur)
      cur = []
      curLen = 0
    }
    cur.push({ idx: i, text: clean })
    curLen += clean.length + 1
  }
  if (cur.length > 0) batches.push(cur)

  const concurrency = 4
  for (let b = 0; b < batches.length; b += concurrency) {
    const group = batches.slice(b, b + concurrency)
    await Promise.all(
      group.map(async (batch) => {
        if (batch.length === 1) {
          out[batch[0].idx] = await translateSingleViaMyMemory(batch[0].text, tl)
          return
        }
        const joined = batch.map((x) => x.text).join('\n')
        try {
          const translated = await translateSingleViaMyMemory(joined, tl)
          const parts = translated.split(/\r?\n/)
          if (parts.length === batch.length) {
            for (let j = 0; j < batch.length; j += 1) {
              out[batch[j].idx] = parts[j]
            }
            return
          }
        } catch {
          // fall through to per-item
        }
        await Promise.all(
          batch.map(async (item) => {
            try {
              out[item.idx] = await translateSingleViaMyMemory(item.text, tl)
            } catch {
              out[item.idx] = item.text
            }
          }),
        )
      }),
    )
  }
  return out
}

async function requestTranslations(texts, tl = 'en', onChunkDone = null) {
  if (texts.length === 0) return texts
  const out = new Array(texts.length)
  // Build progressive chunks: first 24 segments fast, then 45 per chunk
  const chunks = []
  let idx = 0
  while (idx < texts.length) {
    const size = idx === 0 ? 24 : 45
    chunks.push({ start: idx, items: texts.slice(idx, idx + size) })
    idx += size
  }

  // Tier 1: Worker API (progressive per chunk)
  if (WORKER_API_URL) {
    try {
      for (let c = 0; c < chunks.length; c += 2) {
        const pair = chunks.slice(c, c + 2)
        await Promise.all(
          pair.map(async (ch) => {
            const res = await fetch(`${WORKER_API_URL}/api/public/translate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sl: 'hi', tl, texts: ch.items }),
            })
            if (!res.ok) throw new Error(`Translate failed (${res.status})`)
            const data = await res.json()
            if (!data?.ok || !Array.isArray(data.translations)) {
              throw new Error('Invalid translation response')
            }
            for (let j = 0; j < data.translations.length; j += 1) {
              out[ch.start + j] = data.translations[j]
            }
            if (typeof onChunkDone === 'function') {
              onChunkDone(out)
            }
          }),
        )
      }
      return out
    } catch {
      // Fall through to client-side tiers
    }
  }
  // Tier 2: Browser Google Translate GTX
  try {
    let cur = []
    let curStart = 0
    let curLen = 0
    for (let i = 0; i < texts.length; i += 1) {
      const s = String(texts[i] ?? '')
      if (cur.length > 0 && curLen + s.length + 1 > 1200) {
        const resParts = await translateBatchViaGoogleGtx(cur, tl)
        resParts.forEach((p, j) => {
          out[curStart + j] = p
        })
        if (typeof onChunkDone === 'function') onChunkDone(out)
        cur = []
        curStart = i
        curLen = 0
      }
      cur.push(s)
      curLen += s.length + 1
    }
    if (cur.length > 0) {
      const resParts = await translateBatchViaGoogleGtx(cur, tl)
      resParts.forEach((p, j) => {
        out[curStart + j] = p
      })
      if (typeof onChunkDone === 'function') onChunkDone(out)
    }
    return out
  } catch {
    // Fall through to MyMemory
  }
  // Tier 3: MyMemory public translation API
  return translateViaMyMemory(texts, tl)
}

export async function translateTextsToEnglish(texts = [], tl = 'en') {
  const list = Array.isArray(texts) ? texts.map((t) => String(t ?? '')) : []
  if (list.length === 0 || !list.some((t) => hasDevanagari(t))) return list
  return requestTranslations(list, tl)
}

export async function translatePostToEnglish({ id = '', title = '', html = '', onProgress = null }) {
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

  // Merge fragmented inline text in simple blocks so Google Translate gets full sentence context
  doc.querySelectorAll('p, li, td, th, h1, h2, h3, h4, h5, h6, summary').forEach((blk) => {
    if (blk.querySelector('a, button, img, video, iframe, script, style, .katex, .sw-ef-eq, .sw-ef-countdown')) {
      return
    }
    const text = (blk.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text || !hasDevanagari(text)) return
    const walkerTest = doc.createTreeWalker(blk, NodeFilter.SHOW_TEXT)
    let tnCount = 0
    while (walkerTest.nextNode()) tnCount += 1
    if (tnCount > 1) {
      const firstStyled = blk.querySelector('span[style], strong, em, u')
      if (firstStyled && blk.children.length === 1 && firstStyled.textContent === blk.textContent) {
        return
      }
      // Preserve single dominant color/font style if present while unifying sentence
      const styleAttr = firstStyled?.getAttribute('style') || ''
      if (styleAttr) {
        blk.innerHTML = `<span style="${styleAttr}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>`
      } else {
        blk.textContent = text
      }
    }
  })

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
      parentEl.closest('script, style, code, pre, .katex, .katex-mathml, .katex-html, .sw-ef-countdown')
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

  const isFullDoc = /<html[\s>]/i.test(rawHtml) || /<body[\s>]/i.test(rawHtml)
  const doctypeMatch = rawHtml.match(/^\s*<!doctype[^>]*>/i)
  const docPrefix = doctypeMatch ? `${doctypeMatch[0].trim()}\n` : ''

  const buildSnapshot = (translatedArr) => {
    let offset = 0
    const rawFinalTitle = includeTitle ? translatedArr[offset++] || rawTitle : rawTitle
    const finalTitle = toTitleCase(rawFinalTitle)

    for (let i = 0; i < textNodes.length; i++) {
      const { node: targetNode, lead, trail, isHeading, isLabelOrBold, isBlockStart } = textNodes[i]
      let tr = translatedArr[offset + i]
      if (tr) {
        tr = polishEnglishTranslation(tr)
        if (isHeading || (isLabelOrBold && tr.trim().split(/\s+/).length <= 6)) {
          tr = toTitleCase(tr)
        } else if (isBlockStart) {
          tr = capitalizeFirstAlpha(tr)
        }
        targetNode.nodeValue = `${lead}${tr}${trail}`
      }
    }

    let finalHtml = ''
    if (isFullDoc) {
      finalHtml = `${docPrefix}${doc.documentElement.outerHTML}`
    } else {
      const headHtml = doc.head ? doc.head.innerHTML.trim() : ''
      finalHtml = headHtml ? `${headHtml}\n${doc.body.innerHTML}` : doc.body.innerHTML
    }
    return { title: finalTitle, html: finalHtml }
  }

  const translated = await requestTranslations(segmentsToTranslate, 'en', (partialArr) => {
    if (typeof onProgress === 'function') {
      onProgress(buildSnapshot(partialArr))
    }
  })

  const result = buildSnapshot(translated)

  memoryCache.set(cacheKey, result)
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(result))
  } catch {}

  return result
}

export async function translateInteractiveCardToEnglish(card, id = 'card') {
  if (!card || !card.enabled) return card
  const rawJson = JSON.stringify(card)
  if (!hasDevanagari(rawJson)) return card

  const cacheKey = `swadhyay_tr_card_en_v2:${String(id || 'card')}:${rawJson.length}`
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey)
  }
  try {
    const stored = sessionStorage.getItem(cacheKey)
    if (stored) {
      const parsed = JSON.parse(stored)
      if (parsed && typeof parsed === 'object') {
        memoryCache.set(cacheKey, parsed)
        return parsed
      }
    }
  } catch {}

  const slots = []
  const queueText = (text, style = 'plain') => {
    const s = String(text || '')
    if (!s.trim() || !hasDevanagari(s)) return null
    const idx = slots.length
    slots.push({ style, text: s })
    return idx
  }

  const next = JSON.parse(rawJson)
  const titleIdx = queueText(next.title, 'title')
  const badgeIdx = queueText(next.badge, 'title')
  const subtitleIdx = queueText(next.subtitle, 'sentence')

  const dateSlots = (Array.isArray(next.dates) ? next.dates : []).map((d) => ({
    labelIdx: queueText(d?.label, 'title'),
    valueIdx: queueText(d?.value, 'plain'),
  }))

  const btnSlots = (Array.isArray(next.buttons) ? next.buttons : []).map((b) => ({
    labelIdx: queueText(b?.label, 'title'),
    descIdx: queueText(b?.description, 'sentence'),
  }))

  const parser = new DOMParser()
  const tableSlots = (Array.isArray(next.tables) ? next.tables : []).map((tbl) => {
    const titleI = queueText(tbl?.title, 'title')
    const headerIs = (Array.isArray(tbl?.headers) ? tbl.headers : []).map((h) => queueText(h, 'title'))
    const rowIs = (Array.isArray(tbl?.rows) ? tbl.rows : []).map((row) => {
      const cells = Array.isArray(row) ? row : Array.isArray(row?.cells) ? row.cells : []
      return cells.map((cell) => queueText(cell, 'sentence'))
    })
    const tblBtnIs = (Array.isArray(tbl?.buttons) ? tbl.buttons : []).map((b) => ({
      labelIdx: queueText(b?.label, 'title'),
      descIdx: queueText(b?.description, 'sentence'),
    }))

    let htmlDoc = null
    const htmlNodes = []
    if (tbl?.mode === 'html' && tbl?.rawHtml && hasDevanagari(tbl.rawHtml)) {
      htmlDoc = parser.parseFromString(tbl.rawHtml, 'text/html')
      const walker = htmlDoc.createTreeWalker(htmlDoc.body, NodeFilter.SHOW_TEXT)
      let n = walker.nextNode()
      while (n) {
        const parentEl = n.parentElement
        const skip = !parentEl || parentEl.closest('script, style, code, pre, .katex')
        const val = n.nodeValue || ''
        if (!skip && val.trim() && hasDevanagari(val)) {
          const lead = (val.match(/^\s*/) || [''])[0]
          const trail = (val.match(/\s*$/) || [''])[0]
          const isTh = Boolean(parentEl.closest('th, thead, tr.is-table-head-row, strong, b'))
          const idx = queueText(val.trim(), isTh ? 'title' : 'sentence')
          if (idx !== null) htmlNodes.push({ node: n, lead, trail, idx })
        }
        n = walker.nextNode()
      }
    }

    return { titleI, headerIs, rowIs, tblBtnIs, htmlDoc, htmlNodes }
  })

  if (slots.length === 0) return card

  const translated = await requestTranslations(
    slots.map((s) => s.text),
    'en',
  )

  const getVal = (idx, fallback) => {
    if (idx === null || idx === undefined) return fallback
    const raw = translated[idx]
    if (!raw) return fallback
    const style = slots[idx]?.style
    if (style === 'title') return toTitleCase(raw)
    if (style === 'sentence') return capitalizeFirstAlpha(raw)
    return polishEnglishTranslation(raw)
  }

  if (titleIdx !== null) next.title = getVal(titleIdx, next.title)
  if (badgeIdx !== null) next.badge = getVal(badgeIdx, next.badge)
  if (subtitleIdx !== null) next.subtitle = getVal(subtitleIdx, next.subtitle)

  if (Array.isArray(next.dates)) {
    next.dates = next.dates.map((d, i) => ({
      ...d,
      label: getVal(dateSlots[i]?.labelIdx, d?.label),
      value: getVal(dateSlots[i]?.valueIdx, d?.value),
    }))
  }

  if (Array.isArray(next.buttons)) {
    next.buttons = next.buttons.map((b, i) => ({
      ...b,
      label: getVal(btnSlots[i]?.labelIdx, b?.label),
      description: getVal(btnSlots[i]?.descIdx, b?.description),
    }))
  }

  if (Array.isArray(next.tables)) {
    next.tables = next.tables.map((tbl, tIdx) => {
      const ts = tableSlots[tIdx]
      const updated = { ...tbl }
      if (ts.titleI !== null) updated.title = getVal(ts.titleI, tbl.title)
      if (Array.isArray(tbl.headers)) {
        updated.headers = tbl.headers.map((h, cIdx) => getVal(ts.headerIs[cIdx], h))
      }
      if (Array.isArray(tbl.rows)) {
        updated.rows = tbl.rows.map((row, rIdx) => {
          const cells = Array.isArray(row) ? row : Array.isArray(row?.cells) ? row.cells : []
          const mapped = cells.map((cell, cIdx) => getVal(ts.rowIs[rIdx]?.[cIdx], cell))
          return Array.isArray(row) ? mapped : { ...row, cells: mapped }
        })
      }
      if (Array.isArray(tbl.buttons)) {
        updated.buttons = tbl.buttons.map((b, bIdx) => ({
          ...b,
          label: getVal(ts.tblBtnIs[bIdx]?.labelIdx, b?.label),
          description: getVal(ts.tblBtnIs[bIdx]?.descIdx, b?.description),
        }))
      }
      if (ts.htmlDoc && ts.htmlNodes.length > 0) {
        for (const hn of ts.htmlNodes) {
          const val = getVal(hn.idx, hn.node.nodeValue)
          hn.node.nodeValue = `${hn.lead}${val}${hn.trail}`
        }
        updated.rawHtml = ts.htmlDoc.body.innerHTML
      }
      return updated
    })
  }

  memoryCache.set(cacheKey, next)
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(next))
  } catch {}

  return next
}
