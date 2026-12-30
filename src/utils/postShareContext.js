import { resolveInternalPath } from '../routes.js'
import { loadExternalPageMenus } from '../services/cmsService.js'
import { decodeUtf8B64 } from './swCodec.js'

let cachedIndexKey = ''
let cachedShareMap = new Map()
let cachedContainerTitleMap = new Map()
let inflightIndexPromise = null

export function formatPostShareBreadcrumbs(parts = []) {
  const cleaned = []
  for (const raw of Array.isArray(parts) ? parts : []) {
    const val = String(raw || '').replace(/\s+/g, ' ').trim()
    if (!val) continue
    if (cleaned.length === 0 || cleaned[cleaned.length - 1].toLowerCase() !== val.toLowerCase()) {
      cleaned.push(val)
    }
  }
  return cleaned.join(' › ')
}

export function extractPostSlugFromHref(rawUrl) {
  const norm = resolveInternalPath(rawUrl)
  if (!norm || !norm.toLowerCase().startsWith('/post/')) return ''
  const rawSeg = norm.slice('/post/'.length).split('?')[0].split('#')[0].split('/')[0] || ''
  try {
    return decodeURIComponent(rawSeg).trim().toLowerCase()
  } catch {
    return rawSeg.trim().toLowerCase()
  }
}

function recordEntry(outMap, outContainerMap, rawUrl, parts, containerTitle = '') {
  const slugKey = extractPostSlugFromHref(rawUrl)
  if (!slugKey) return
  const line = formatPostShareBreadcrumbs(parts)
  if (!line) return
  const prev = outMap.get(slugKey)
  if (!prev || line.split(' › ').length > prev.split(' › ').length) {
    outMap.set(slugKey, line)
    const cleanContainer = String(containerTitle || '').replace(/\s+/g, ' ').trim()
    if (cleanContainer && outContainerMap) {
      outContainerMap.set(slugKey, cleanContainer)
    }
  }
}

function scanHtmlForPostShareEntries(html, sectionParts, outMap, outContainerMap) {
  if (!html || typeof DOMParser === 'undefined') return
  const raw = String(html)
  if (!raw.includes('/post/')) return
  const baseParts = Array.isArray(sectionParts) ? sectionParts : [sectionParts]
  let doc
  try {
    doc = new DOMParser().parseFromString(raw, 'text/html')
  } catch {
    return
  }

  doc.querySelectorAll('div[data-sw-template-container]').forEach((el) => {
    const variant = el.getAttribute('data-variant') || 'quiz_action'
    const containerTitle = (el.getAttribute('data-title') || '').trim()
    const playLabel =
      (el.getAttribute('data-play-label') || '').trim() ||
      (variant === 'chapter_action' ? 'सारांश' : 'Start')
    const playUrl = el.getAttribute('data-play-url') || ''
    if (playUrl && playUrl !== '#') {
      recordEntry(outMap, outContainerMap, playUrl, [...baseParts, containerTitle, playLabel], containerTitle)
    }
    for (const attr of ['data-row1-b64', 'data-row2-b64', 'data-row3-b64']) {
      try {
        const parsed = JSON.parse(decodeUtf8B64(el.getAttribute(attr)) || '[]')
        if (!Array.isArray(parsed)) continue
        parsed.forEach((btn) => {
          if (!btn || !btn.url || btn.url === '#') return
          recordEntry(outMap, outContainerMap, btn.url, [...baseParts, containerTitle, btn.label || ''], containerTitle)
        })
      } catch {
        // Ignore malformed row payload
      }
    }
  })

  doc.querySelectorAll('div[data-sw-container-card]').forEach((el) => {
    const containerTitle = (el.getAttribute('data-title') || el.getAttribute('data-subtitle') || '').trim()
    try {
      const itemsStr =
        decodeUtf8B64(el.getAttribute('data-items-b64')) ||
        el.getAttribute('data-items') ||
        '[]'
      const items = JSON.parse(itemsStr)
      if (Array.isArray(items)) {
        items.forEach((item) => {
          if (item?.url && item.url !== '#') {
            recordEntry(outMap, outContainerMap, item.url, [...baseParts, containerTitle, item.label || ''], containerTitle)
          }
        })
      }
    } catch {
      // Ignore malformed items JSON
    }
    el.querySelectorAll('a[href]').forEach((a) => {
      if (a.closest('div[data-sw-template-container]')) return
      const label = (a.textContent || '').replace(/\s+/g, ' ').trim()
      recordEntry(outMap, outContainerMap, a.getAttribute('href') || '', [...baseParts, containerTitle, label], containerTitle)
    })
  })

  doc.querySelectorAll('a[href]').forEach((a) => {
    if (a.closest('div[data-sw-template-container], div[data-sw-container-card]')) return
    const label = (a.textContent || '').replace(/\s+/g, ' ').trim()
    recordEntry(outMap, outContainerMap, a.getAttribute('href') || '', [...baseParts, label])
  })
}

function buildPagesFingerprint(publishedPages, lang) {
  if (!Array.isArray(publishedPages) || publishedPages.length === 0) return `${lang}|empty`
  const segs = publishedPages
    .filter((p) => p && p.status === 'published')
    .map((p) => {
      const menuLen = Array.isArray(p.pageMenus) ? p.pageMenus.length : 0
      return `${p.id || p.slug}:${p.updatedAtMs || ''}:${p.pageMenusExternal || ''}:${menuLen}`
    })
  return `${lang}|${segs.join(',')}`
}

export async function warmPostShareContextIndex(publishedPages = [], lang = 'hi') {
  const safePages = Array.isArray(publishedPages)
    ? publishedPages.filter((p) => p && p.status === 'published')
    : []
  if (safePages.length === 0) return cachedShareMap

  const key = buildPagesFingerprint(safePages, lang)
  if (key === cachedIndexKey && cachedShareMap.size > 0) {
    return cachedShareMap
  }
  if (inflightIndexPromise && inflightIndexPromise.key === key) {
    return inflightIndexPromise.promise
  }

  const run = (async () => {
    const nextMap = new Map()
    const nextContainerMap = new Map()
    await Promise.all(
      safePages.map(async (page) => {
        const pageLabel = String(page.title || '').trim()
        if (page.content) {
          scanHtmlForPostShareEntries(page.content, [pageLabel], nextMap, nextContainerMap)
        }
        let menus = Array.isArray(page.pageMenus) ? page.pageMenus : []
        if (menus.length === 0 && page.pageMenusExternal === 'rtdb' && page.id) {
          menus = await loadExternalPageMenus(page.id).catch(() => [])
        }
        for (const menu of Array.isArray(menus) ? menus : []) {
          if (!menu) continue
          const menuLabel = String(
            lang === 'en' ? menu.labelEn || menu.labelHi || '' : menu.labelHi || menu.labelEn || '',
          ).trim()
          if (menu.content) {
            scanHtmlForPostShareEntries(menu.content, [pageLabel, menuLabel], nextMap, nextContainerMap)
          }
          for (const sub of Array.isArray(menu.submenus) ? menu.submenus : []) {
            if (!sub) continue
            const subLabel = String(
              lang === 'en' ? sub.labelEn || sub.labelHi || '' : sub.labelHi || sub.labelEn || '',
            ).trim()
            if (sub.content) {
              scanHtmlForPostShareEntries(sub.content, [pageLabel, menuLabel, subLabel], nextMap, nextContainerMap)
            }
          }
        }
      }),
    )
    cachedIndexKey = key
    cachedShareMap = nextMap
    cachedContainerTitleMap = nextContainerMap
    return nextMap
  })().finally(() => {
    if (inflightIndexPromise && inflightIndexPromise.key === key) {
      inflightIndexPromise = null
    }
  })

  inflightIndexPromise = { key, promise: run }
  return run
}

export function getCachedPostShareTitleLine(post) {
  if (!post || cachedShareMap.size === 0) return ''
  const slugKey = String(post.slug || '').trim().toLowerCase()
  const idKey = String(post.id || '').trim().toLowerCase()
  return (slugKey && cachedShareMap.get(slugKey)) || (idKey && cachedShareMap.get(idKey)) || ''
}

export function getCachedPostContainerTitle(post) {
  if (!post || cachedContainerTitleMap.size === 0) return ''
  const slugKey = String(post.slug || '').trim().toLowerCase()
  const idKey = String(post.id || '').trim().toLowerCase()
  return (
    (slugKey && cachedContainerTitleMap.get(slugKey)) ||
    (idKey && cachedContainerTitleMap.get(idKey)) ||
    ''
  )
}

export async function copyTextWithFallback(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback to textarea copy below
    }
  }
  if (typeof document === 'undefined') return false
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function getPostShareUrl(post) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swadhyay.in'
  const slugOrId = String(post?.slug || post?.id || '').trim()
  return `${origin}/post/${encodeURIComponent(slugOrId)}`
}

export async function copyPostShareLinkToClipboard({ post, shareTitleLine, onCopied } = {}) {
  if (!post) return false
  const postUrl = getPostShareUrl(post)
  const resolvedLine = String(shareTitleLine || post.title || '').trim()
  const textToCopy = resolvedLine ? `${resolvedLine}\n${postUrl}` : postUrl
  const copied = await copyTextWithFallback(textToCopy)
  if (copied) {
    onCopied?.()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('swadhyay:toast', { detail: 'Link copied' }))
    }
  }
  return copied
}
