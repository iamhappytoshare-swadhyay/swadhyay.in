import { resolveInternalPath } from '../routes.js'
import { loadExternalPageMenus } from '../services/cmsService.js'
import { slugify, toMillis } from './slugify.js'
import { decodeUtf8B64 } from './swCodec.js'

let cachedIndexKey = ''
let cachedShareMap = new Map()
let cachedContainerTitleMap = new Map()
let cachedContainerEntries = []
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

function getPageSectionBasePath(page) {
  const rawSlug = String(page?.slug || '').trim()
  const lower = rawSlug.toLowerCase()
  if (!rawSlug || lower === 'home') return '/home'
  if (lower === 'kvs' || lower === 'kvs_nvs') return '/kvs-nvs'
  if (lower === 'upessc-desk') return '/upessc'
  if (lower === 'emrs-portal') return '/emrs'
  if (['upessc', 'emrs', 'kvs-nvs', 'ncert', 'practice', 'quiz', 'pyq', 'notes', 'affairs'].includes(lower)) {
    return `/${rawSlug}`
  }
  return `/page/${rawSlug}`
}

function hashTitleToAsciiId(text) {
  const str = String(text || '').trim()
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

function getMenuSlugKey(item) {
  if (!item) return ''
  return slugify(item.labelEn || item.labelHi || item.id || '', item.id || 'item')
}

function hasMeaningfulHtmlValue(rawHtml = '') {
  const s = String(rawHtml || '').trim()
  if (!s) return false
  const stripped = s
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (stripped.length > 0) return true
  return /<(?:img|iframe|video|audio|table)\b/i.test(s)
}

function isTemplateButtonFilled(btn, variant = '') {
  if (!btn || typeof btn !== 'object') return false
  const act = String(btn.action || '').trim()
  const label = String(btn.label || '').trim().toLowerCase()
  const url = String(btn.url || '').trim()
  const hasUrl = Boolean(url && url !== '#')
  const hasQuizId = Boolean(String(btn.quizId || '').trim())
  const hasRaw = hasMeaningfulHtmlValue(btn.rawHtml)

  if (act === 'doc_popup') return hasUrl || hasRaw
  if (
    act === 'quiz_play' ||
    act === 'quiz_bookmarks' ||
    act === 'quiz_leaderboard' ||
    act === 'quiz_count' ||
    act === 'quiz_oneliner' ||
    act === 'quiz_share' ||
    act === 'quiz_solved_pdf'
  ) {
    return hasQuizId || (variant !== 'quiz_container' && hasUrl)
  }
  if (act === 'pdf_read' || act === 'pdf_download') return hasUrl
  if (variant === 'chapter_action') {
    if (
      label.includes('क्विज') ||
      label.includes('क्विज़') ||
      label.includes('quiz') ||
      label.includes('बुकमार्क') ||
      label.includes('लीडरबोर्ड')
    ) {
      return hasQuizId || hasUrl
    }
    if (label.includes('वन लाइनर') || label.includes('सारांश')) return hasUrl || hasRaw
  }
  return hasUrl || hasQuizId || hasRaw
}

function scanHtmlForPageContainers(html, targetPath, sectionLabels, pageTs, pageSlug, outList, seenKeys) {
  if (!html || typeof DOMParser === 'undefined') return
  const raw = String(html)
  if (!raw.includes('data-sw-template-container') && !raw.includes('data-sw-container-card')) return
  let doc
  try {
    doc = new DOMParser().parseFromString(raw, 'text/html')
  } catch {
    return
  }

  const locationLabel = formatPostShareBreadcrumbs(sectionLabels)
  const pageTitle = String(sectionLabels?.[0] || '').trim()

  doc.querySelectorAll('div[data-sw-template-container], div[data-sw-container-card]').forEach((el, idx) => {
    const isTpl = el.hasAttribute('data-sw-template-container')
    const title = String(el.getAttribute('data-title') || el.getAttribute('data-subtitle') || '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!title || /^(?:शीर्षक|शीर्षक यहाँ लिखें|क्विज़ शीर्षक)$/i.test(title)) return

    let shortDescription = locationLabel
    if (isTpl) {
      const variant = String(el.getAttribute('data-variant') || 'quiz_action').trim()
      const playUrl = String(el.getAttribute('data-play-url') || '').trim()
      const summaryHtml = decodeUtf8B64(el.getAttribute('data-summary-b64')) || ''
      const allBtns = []
      for (const attr of ['data-row1-b64', 'data-row2-b64', 'data-row3-b64']) {
        try {
          const parsed = JSON.parse(decodeUtf8B64(el.getAttribute(attr)) || '[]')
          if (Array.isArray(parsed)) parsed.forEach((b) => allBtns.push(b))
        } catch {
          // ignore malformed row payload
        }
      }

      if (variant === 'chapter_action') {
        const hasSummary = Boolean((playUrl && playUrl !== '#') || hasMeaningfulHtmlValue(summaryHtml))
        const hasOneLiner = allBtns.some(
          (b) =>
            (b?.action === 'doc_popup' || /वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner/i.test(String(b?.label || ''))) &&
            isTemplateButtonFilled(b, variant),
        )
        const hasQuiz = allBtns.some(
          (b) =>
            (b?.action === 'quiz_play' || /^(?:क्विज|क्विज़|quiz)$/i.test(String(b?.label || '').trim())) &&
            (Boolean(String(b?.quizId || '').trim()) || (b?.url && String(b.url).trim() !== '#')),
        )
        if (!hasSummary || !hasOneLiner || !hasQuiz) return
      } else if (variant === 'quiz_container') {
        const hasQuiz = allBtns.some((b) => Boolean(String(b?.quizId || '').trim()))
        if (!hasQuiz) return
      } else {
        const hasPlay = Boolean(playUrl && playUrl !== '#')
        const allButtonsReady = allBtns.length > 0 && allBtns.every((b) => isTemplateButtonFilled(b, variant))
        if (!hasPlay || !allButtonsReady) return
      }

      const btnLabels = allBtns.map((b) => String(b?.label || '').trim()).filter(Boolean)
      if (btnLabels.length > 0) {
        shortDescription = locationLabel
          ? `${locationLabel} · ${btnLabels.slice(0, 4).join(', ')}`
          : btnLabels.slice(0, 4).join(', ')
      }
    } else {
      const sub = String(el.getAttribute('data-subtitle') || '').trim()
      const itemsRaw =
        decodeUtf8B64(el.getAttribute('data-items-b64')) ||
        el.getAttribute('data-items') ||
        ''
      const hasBodyContent =
        Boolean((el.textContent || '').replace(/\s+/g, ' ').trim()) ||
        Boolean(
          el.querySelector(
            'a[href]:not([href="#"]), img, iframe, [data-sw-pdf-card], [data-sw-html-block], [data-sw-keyinfo-box], [data-sw-faq-box], [data-sw-alert-box], [data-sw-quick-links], [data-action-button]',
          ),
        ) ||
        Boolean(itemsRaw && itemsRaw !== '[]')
      if (!hasBodyContent) return
      if (sub && sub.toLowerCase() !== title.toLowerCase()) {
        shortDescription = locationLabel ? `${locationLabel} · ${sub}` : sub
      }
    }

    const dedupeKey = `${targetPath}::${title.toLowerCase()}`
    if (seenKeys.has(dedupeKey)) return
    seenKeys.add(dedupeKey)

    const rawSavedAt = Number(el.getAttribute('data-saved-at') || 0)
    const ts = rawSavedAt > 0 ? rawSavedAt : pageTs

    const explicitId = String(el.getAttribute('id') || '').trim().replace(/[^a-zA-Z0-9_-]/g, '')
    const fallbackTitle = isTpl
      ? title
      : title || String(el.getAttribute('data-subtitle') || '').trim()
    const anchorId = explicitId || `sw-c-${hashTitleToAsciiId(fallbackTitle || (isTpl ? 'tpl' : 'box'))}`
    const containerTargetPath = anchorId ? `${targetPath}#${anchorId}` : targetPath

    outList.push({
      id: `pg_cnt_${slugify(`${pageSlug}_${title}_${idx}`, `cnt_${idx}`)}`,
      isPageContainer: true,
      title,
      kindLabel: pageTitle || 'Study',
      pageTitle,
      locationLabel,
      shortDescription,
      targetPath: containerTargetPath,
      publishedAt: ts,
      updatedAt: ts,
      ts,
      showDate: ts > 0,
      categories: pageSlug ? [pageSlug] : [],
      icon: 'layers',
    })
  })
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
    const nextContainerList = []
    const seenContainerKeys = new Set()
    await Promise.all(
      safePages.map(async (page) => {
        const pageLabel = String(page.title || '').trim()
        const pageBasePath = getPageSectionBasePath(page)
        const pageSlug = String(page.slug || '').trim().toLowerCase()
        const pageTs = Math.max(
          toMillis(page?.publishedAt),
          toMillis(page?.updatedAt),
          toMillis(page?.createdAt),
          Number(page?.updatedAtMs || 0),
        )
        if (page.content) {
          scanHtmlForPostShareEntries(page.content, [pageLabel], nextMap, nextContainerMap)
          if (page.showMainContent !== false) {
            scanHtmlForPageContainers(
              page.content,
              pageBasePath,
              [pageLabel],
              pageTs,
              pageSlug,
              nextContainerList,
              seenContainerKeys,
            )
          }
        }
        let menus = Array.isArray(page.pageMenus) ? page.pageMenus : []
        if (menus.length === 0 && page.pageMenusExternal === 'rtdb' && page.id) {
          menus = await loadExternalPageMenus(page.id).catch(() => [])
        }
        const sortedMenus = [...(Array.isArray(menus) ? menus : [])].sort(
          (a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0),
        )
        for (const menu of sortedMenus) {
          if (!menu) continue
          const menuLabel = String(
            lang === 'en' ? menu.labelEn || menu.labelHi || '' : menu.labelHi || menu.labelEn || '',
          ).trim()
          const menuKey = getMenuSlugKey(menu)
          const menuPath = menuKey ? `${pageBasePath}/${encodeURIComponent(menuKey)}` : pageBasePath
          if (menu.content) {
            scanHtmlForPostShareEntries(menu.content, [pageLabel, menuLabel], nextMap, nextContainerMap)
            scanHtmlForPageContainers(
              menu.content,
              menuPath,
              [pageLabel, menuLabel],
              pageTs,
              pageSlug,
              nextContainerList,
              seenContainerKeys,
            )
          }
          const sortedSubs = [...(Array.isArray(menu.submenus) ? menu.submenus : [])].sort(
            (a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0),
          )
          for (const sub of sortedSubs) {
            if (!sub) continue
            const subLabel = String(
              lang === 'en' ? sub.labelEn || sub.labelHi || '' : sub.labelHi || sub.labelEn || '',
            ).trim()
            const subKey = getMenuSlugKey(sub)
            const subPath = subKey ? `${menuPath}/${encodeURIComponent(subKey)}` : menuPath
            if (sub.content) {
              scanHtmlForPostShareEntries(sub.content, [pageLabel, menuLabel, subLabel], nextMap, nextContainerMap)
              scanHtmlForPageContainers(
                sub.content,
                subPath,
                [pageLabel, menuLabel, subLabel],
                pageTs,
                pageSlug,
                nextContainerList,
                seenContainerKeys,
              )
            }
          }
        }
      }),
    )
    nextContainerList.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
    cachedIndexKey = key
    cachedShareMap = nextMap
    cachedContainerTitleMap = nextContainerMap
    cachedContainerEntries = nextContainerList
    return nextMap
  })().finally(() => {
    if (inflightIndexPromise && inflightIndexPromise.key === key) {
      inflightIndexPromise = null
    }
  })

  inflightIndexPromise = { key, promise: run }
  return run
}

export async function getPublishedPageContainerEntries(publishedPages = [], lang = 'hi') {
  await warmPostShareContextIndex(publishedPages, lang)
  return cachedContainerEntries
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
  if (post?.targetPath) {
    return `${origin}${post.targetPath.startsWith('/') ? post.targetPath : `/${post.targetPath}`}`
  }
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
