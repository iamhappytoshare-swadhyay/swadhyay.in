import { resolveInternalPath } from '../routes.js'
import { loadExternalPageMenus } from '../services/cmsService.js'
import { slugify, toMillis } from './slugify.js'
import { decodeUtf8B64 } from './swCodec.js'

let cachedIndexKey = ''
let cachedShareMap = new Map()
let cachedContainerTitleMap = new Map()
let cachedContainerEntries = []
let inflightIndexPromise = null

export function invalidatePostShareContextCache() {
  cachedIndexKey = ''
  cachedShareMap = new Map()
  cachedContainerTitleMap = new Map()
  cachedContainerEntries = []
  inflightIndexPromise = null
}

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

function extractPlainSnippet(rawHtml = '', maxLen = 135) {
  const text = String(rawHtml || '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  return text.length > maxLen ? `${text.slice(0, maxLen).trim()}...` : text
}

function buildContainerItemTitle(containerTitle = '', itemLabel = '') {
  const base = String(containerTitle || '').replace(/\s+/g, ' ').trim()
  const sub = String(itemLabel || '').replace(/\s+/g, ' ').trim()
  if (!sub) return base
  if (!base) return sub
  if (base.toLowerCase().includes(sub.toLowerCase())) return base
  return `${base} — ${sub}`
}

function buildSwDocPath(targetPath, anchorId, btnIdx = 0) {
  const base = String(targetPath || '/home').split('#')[0]
  if (!anchorId) return targetPath
  const sep = base.includes('?') ? '&' : '?'
  return `${base}${sep}swdoc=${encodeURIComponent(`${anchorId}:${Math.max(0, btnIdx)}`)}#${anchorId}`
}

function isInteractiveToolContent({ pageSlug = '', pageTitle = '', label = '', containerTitle = '', rawHtml = '' } = {}) {
  const pSlug = String(pageSlug || '').trim().toLowerCase()
  const pTitle = String(pageTitle || '').trim().toLowerCase()
  if (pSlug === 'tools' || pSlug === 'tool' || /\btools?\b|टूल/i.test(pTitle)) {
    return true
  }
  const combinedLabel = `${containerTitle} ${label}`.toLowerCase()
  if (/\b(?:calculator|convertor|converter|resizer|compressor|image editor|age calculator|score calculator)\b/i.test(combinedLabel)) {
    return true
  }
  const htmlStr = String(rawHtml || '')
  if (/<(?:script|input|textarea|select|canvas|form)\b/i.test(htmlStr)) {
    return true
  }
  return false
}

function classifyContainerItemKind(action = '', label = '', url = '', lang = 'hi', ctx = {}) {
  const act = String(action || '').trim().toLowerCase()
  const lbl = String(label || '').trim().toLowerCase()
  const u = String(url || '').trim().toLowerCase()
  const isEn = lang === 'en'

  if (isInteractiveToolContent({ ...ctx, label })) {
    return {
      contentKind: 'tool',
      kindLabel: isEn ? 'Tool' : 'टूल',
      icon: 'layers',
    }
  }
  if (act === 'quiz_oneliner' || /वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner/i.test(lbl)) {
    return {
      contentKind: 'oneliner',
      kindLabel: isEn ? 'One-Liner' : 'वन लाइनर',
      icon: 'sparkles',
    }
  }
  if (act === 'quiz_play' || /\bquiz\b|क्विज|क्विज़/i.test(lbl) || /^\/(?:quiz|practice|ncert)\//i.test(u)) {
    return {
      contentKind: 'quiz',
      kindLabel: isEn ? 'Quiz' : 'क्विज़',
      icon: 'trophy',
    }
  }
  if (/सारांश|\bsummary\b/i.test(lbl)) {
    return {
      contentKind: 'summary',
      kindLabel: isEn ? 'Summary' : 'सारांश',
      icon: 'book',
    }
  }
  if (
    act === 'pdf_read' ||
    act === 'pdf_download' ||
    /\.pdf(?:\?|$)/i.test(u) ||
    /pdf|पीडीएफ|हिंदी में पढ़ें|read in english/i.test(lbl)
  ) {
    return {
      contentKind: 'pdf',
      kindLabel: 'PDF',
      icon: 'file',
    }
  }
  if (act === 'doc_popup' || /शब्दावली|कीवर्ड|glossary|keyword|नोट्स|notes/i.test(lbl)) {
    return {
      contentKind: 'notes',
      kindLabel: /शब्दावली|कीवर्ड|glossary|keyword/i.test(lbl)
        ? isEn
          ? 'Keywords'
          : 'शब्दावली'
        : isEn
          ? 'Study Note'
          : 'अध्ययन नोट्स',
      icon: 'file',
    }
  }
  return {
    contentKind: 'post',
    kindLabel: isEn ? 'Study Article' : 'अध्ययन लेख',
    icon: 'file',
  }
}

function inferContainerBtnAction(btn, variant = '') {
  if (btn?.action) return String(btn.action).trim()
  if (variant !== 'chapter_action') return ''
  const id = String(btn?.id || '')
  const label = String(btn?.label || '').trim().toLowerCase()
  if (id === 'r1_1' || id === 'r1_2' || label.includes('पढ़ें') || label.includes('read')) return 'pdf_read'
  if (label.includes('डाउनलोड') || label.includes('download')) return 'pdf_download'
  if (
    id === 'r1_3' ||
    id === 'r2_1' ||
    id === 'r2_2' ||
    id === 'r2_3' ||
    label.includes('सारांश') ||
    label.includes('कीवर्ड') ||
    label.includes('शब्दावली') ||
    label.includes('वन लाइनर')
  ) {
    if (label === 'क्विज' || label === 'क्विज़' || label === 'quiz') return 'quiz_play'
    if (label.includes('बुकमार्क')) return 'quiz_bookmarks'
    if (label.includes('लीडरबोर्ड') || label.includes('leaderboard')) return 'quiz_leaderboard'
    return 'doc_popup'
  }
  if (id === 'r3_1' || label === 'क्विज़' || label === 'क्विज' || label === 'quiz') return 'quiz_play'
  if (id === 'r3_2' || label.includes('बुकमार्क')) return 'quiz_bookmarks'
  if (id === 'r3_3' || label.includes('लीडरबोर्ड') || label.includes('leaderboard')) return 'quiz_leaderboard'
  return ''
}

const SECONDARY_TEMPLATE_ACTIONS = new Set([
  'quiz_count',
  'quiz_share',
  'quiz_bookmarks',
  'quiz_leaderboard',
  'quiz_solved_pdf',
])

function scanHtmlForPageContainers(
  html,
  targetPath,
  sectionLabels,
  pageTs,
  pageSlug,
  outList,
  seenKeys,
  lang = 'hi',
  extraCategories = null,
) {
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
  const resolvedCategories =
    Array.isArray(extraCategories) && extraCategories.length > 0
      ? extraCategories
      : pageSlug
        ? [pageSlug]
        : []
  const usedAnchorIds = new Map()
  const assignAnchorId = (explicitId, titleText, fallbackPrefix) => {
    const cleanExplicit = String(explicitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '')
    const base = cleanExplicit || `sw-c-${hashTitleToAsciiId(titleText || fallbackPrefix)}`
    const count = (usedAnchorIds.get(base) || 0) + 1
    usedAnchorIds.set(base, count)
    return count === 1 ? base : `${base}-${count}`
  }

  const pushContainerPost = (item) => {
    if (!item || !item.title) return
    const isFromToolsPage = isInteractiveToolContent({ pageSlug, pageTitle })
    const normalizedItem = isFromToolsPage
      ? {
          ...item,
          contentKind: 'tool',
          kindLabel: lang === 'en' ? 'Tool' : 'टूल',
          icon: 'layers',
        }
      : item
    const keyPart = normalizedItem.quizId
      ? `quiz::${normalizedItem.quizId.toLowerCase()}::${normalizedItem.containerTitleKey || ''}`
      : normalizedItem.linkedPostSlug
        ? `post::${normalizedItem.linkedPostSlug}`
        : `item::${normalizedItem.title.toLowerCase()}::${normalizedItem.contentKind || ''}`
    const dedupeKey = `${targetPath}::${keyPart}`
    if (seenKeys.has(dedupeKey)) return
    seenKeys.add(dedupeKey)
    const seq = outList.length
    outList.push({
      id: `pg_cnt_${slugify(`${pageSlug}_${normalizedItem.title}_${seq}`, `cnt_${seq}`)}`,
      isPageContainer: true,
      pageTitle,
      locationLabel,
      publishedAt: normalizedItem.ts,
      updatedAt: normalizedItem.ts,
      showDate: normalizedItem.ts > 0,
      categories: resolvedCategories,
      ...normalizedItem,
    })
  }

  doc.querySelectorAll('div[data-sw-template-container]').forEach((el) => {
    const variant = String(el.getAttribute('data-variant') || 'quiz_action').trim()
    const title = String(el.getAttribute('data-title') || el.getAttribute('data-subtitle') || '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!title || /^(?:शीर्षक|शीर्षक यहाँ लिखें|क्विज़ शीर्षक)$/i.test(title)) return

    const anchorId = assignAnchorId(el.getAttribute('id'), title, 'tpl')
    const containerTargetPath = anchorId ? `${targetPath}#${anchorId}` : targetPath
    const containerCreatedAt = Number(el.getAttribute('data-created-at') || 0)
    const containerSavedAt = Number(el.getAttribute('data-saved-at') || 0)
    const containerBaseTs = containerCreatedAt || containerSavedAt || pageTs
    const summaryAddedAt = Number(el.getAttribute('data-summary-added-at') || 0)
    const summarySavedAt = Number(el.getAttribute('data-summary-saved-at') || 0)
    const playLabel = String(
      el.getAttribute('data-play-label') || (variant === 'chapter_action' ? 'सारांश' : 'Start'),
    ).trim()
    const playUrl = String(el.getAttribute('data-play-url') || '').trim()
    const summaryHtml = decodeUtf8B64(el.getAttribute('data-summary-b64')) || ''

    const row1 = []
    const row2 = []
    const row3 = []
    for (const [attr, targetArr] of [
      ['data-row1-b64', row1],
      ['data-row2-b64', row2],
      ['data-row3-b64', row3],
    ]) {
      try {
        const parsed = JSON.parse(decodeUtf8B64(el.getAttribute(attr)) || '[]')
        if (Array.isArray(parsed)) parsed.forEach((b) => targetArr.push(b))
      } catch {
        // ignore malformed row payload
      }
    }
    const allBtns = [...row1, ...row2, ...row3]
    let docPopupIdx = 0
    let emittedCount = 0
    const emittedQuizIds = new Set()
    const containerTitleKey = title.toLowerCase()

    // 1. Top action: Chapter Summary (URL or inline popup)
    if (variant === 'chapter_action') {
      const hasSummaryUrl = Boolean(playUrl && playUrl !== '#')
      const hasSummaryHtml = hasMeaningfulHtmlValue(summaryHtml)
      const summaryLabel = playLabel || 'सारांश'
      const summaryTs = summaryAddedAt || summarySavedAt || containerBaseTs
      if (hasSummaryUrl) {
        const internal = resolveInternalPath(playUrl)
        const itemTitle = buildContainerItemTitle(title, summaryLabel)
        pushContainerPost({
          containerTitleKey,
          contentKind: 'summary',
          kindLabel: lang === 'en' ? 'Summary' : 'सारांश',
          title: itemTitle,
          shortDescription: locationLabel ? `${locationLabel} · ${summaryLabel}` : summaryLabel,
          targetPath: internal || playUrl,
          linkedPostSlug: extractPostSlugFromHref(playUrl),
          isExternalUrl: !internal && /^https?:\/\//i.test(playUrl),
          ts: summaryTs,
          icon: 'book',
        })
        emittedCount += 1
      } else if (hasSummaryHtml) {
        const myDocIdx = docPopupIdx
        docPopupIdx += 1
        const itemTitle = buildContainerItemTitle(title, summaryLabel)
        const snippet = extractPlainSnippet(summaryHtml)
        const searchText = extractPlainSnippet(summaryHtml, 1500)
        pushContainerPost({
          containerTitleKey,
          contentKind: 'summary',
          kindLabel: lang === 'en' ? 'Summary' : 'सारांश',
          title: itemTitle,
          shortDescription: snippet || (locationLabel ? `${locationLabel} · ${summaryLabel}` : summaryLabel),
          searchText,
          targetPath: buildSwDocPath(targetPath, anchorId, myDocIdx),
          popupHtml: summaryHtml,
          popupTitle: itemTitle,
          ts: summaryTs,
          icon: 'book',
        })
        emittedCount += 1
      }
    }

    // 2. Row buttons (One-Liner, Quiz, PDF, Summary, Custom Links)
    for (const btn of allBtns) {
      if (!btn || typeof btn !== 'object') continue
      const action = inferContainerBtnAction(btn, variant)
      const btnUrl = String(btn.url || '').trim()
      const isDocPopupRendered = action === 'doc_popup' && !(btnUrl && btnUrl !== '#')
      const myDocIdx = isDocPopupRendered ? docPopupIdx++ : -1

      if (!isTemplateButtonFilled(btn, variant)) continue
      if (SECONDARY_TEMPLATE_ACTIONS.has(action)) continue
      if (variant === 'quiz_container' && action === 'quiz_oneliner') continue

      const btnLabel = String(btn.label || '').trim()
      const btnQuizId = String(btn.quizId || '').trim()
      const hasExplicitAddedAt = Boolean(Number(btn.addedAt || 0) > 0)
      const btnTs = Number(btn.addedAt || 0) || Number(btn.savedAt || 0) || containerBaseTs

      if (action === 'quiz_play' || action === 'quiz_oneliner') {
        if (btnQuizId) {
          const qKey = btnQuizId.toLowerCase()
          if (emittedQuizIds.has(qKey)) continue
          emittedQuizIds.add(qKey)
        }
        const isOneLinerAction = action === 'quiz_oneliner'
        const fallbackLbl = isOneLinerAction
          ? lang === 'en'
            ? 'One-Liner'
            : 'वन लाइनर'
          : lang === 'en'
            ? 'Quiz'
            : 'क्विज़'
        const itemTitle =
          variant === 'quiz_container' && !isOneLinerAction
            ? buildContainerItemTitle(title, lang === 'en' ? 'Quiz' : 'क्विज़')
            : buildContainerItemTitle(title, btnLabel || fallbackLbl)
        const internal = resolveInternalPath(btnUrl)
        const quizPath = btnQuizId
          ? `/quiz/${encodeURIComponent(btnQuizId)}`
          : internal || btnUrl || containerTargetPath
        pushContainerPost({
          containerTitleKey,
          contentKind: isOneLinerAction ? 'oneliner' : 'quiz',
          kindLabel: isOneLinerAction
            ? lang === 'en'
              ? 'One-Liner'
              : 'वन लाइनर'
            : lang === 'en'
              ? 'Quiz'
              : 'क्विज़',
          title: itemTitle,
          shortDescription: locationLabel
            ? `${locationLabel} · ${btn.quizTitle || btnLabel || 'क्विज़ अभ्यास'}`
            : btn.quizTitle || btnLabel || 'क्विज़ अभ्यास',
          targetPath: quizPath,
          quizId: btnQuizId,
          quizTitle: String(btn.quizTitle || title || '').trim(),
          openOneLiner: isOneLinerAction,
          hasExplicitAddedAt,
          ts: btnTs,
          icon: isOneLinerAction ? 'sparkles' : 'trophy',
        })
        emittedCount += 1
        continue
      }

      if (action === 'doc_popup') {
        const meta = classifyContainerItemKind(action, btnLabel, btnUrl, lang, {
          pageSlug,
          pageTitle,
          containerTitle: title,
          rawHtml: btn.rawHtml,
        })
        const itemTitle = buildContainerItemTitle(title, btnLabel || meta.kindLabel)
        if (btnUrl && btnUrl !== '#') {
          const internal = resolveInternalPath(btnUrl)
          pushContainerPost({
            containerTitleKey,
            contentKind: meta.contentKind,
            kindLabel: meta.kindLabel,
            title: itemTitle,
            shortDescription: locationLabel ? `${locationLabel} · ${btnLabel || meta.kindLabel}` : btnLabel || meta.kindLabel,
            targetPath: internal || btnUrl,
            linkedPostSlug: extractPostSlugFromHref(btnUrl),
            isExternalUrl: !internal && /^https?:\/\//i.test(btnUrl),
            ts: btnTs,
            icon: meta.icon,
          })
          emittedCount += 1
        } else if (hasMeaningfulHtmlValue(btn.rawHtml)) {
          const snippet = meta.contentKind === 'tool' ? '' : extractPlainSnippet(btn.rawHtml)
          const searchText = extractPlainSnippet(btn.rawHtml, 1500)
          pushContainerPost({
            containerTitleKey,
            contentKind: meta.contentKind,
            kindLabel: meta.kindLabel,
            title: itemTitle,
            shortDescription: snippet || (locationLabel ? `${locationLabel} · ${btnLabel || meta.kindLabel}` : btnLabel || meta.kindLabel),
            searchText,
            targetPath: buildSwDocPath(targetPath, anchorId, Math.max(0, myDocIdx)),
            popupHtml: btn.rawHtml,
            popupTitle: itemTitle,
            ts: btnTs,
            icon: meta.icon,
          })
          emittedCount += 1
        }
        continue
      }

      if (action === 'pdf_read' || action === 'pdf_download') {
        if (!btnUrl || btnUrl === '#') continue
        const itemTitle = buildContainerItemTitle(title, btnLabel || 'PDF')
        pushContainerPost({
          containerTitleKey,
          contentKind: 'pdf',
          kindLabel: 'PDF',
          title: itemTitle,
          shortDescription: locationLabel ? `${locationLabel} · ${btnLabel || 'PDF नोट्स'}` : btnLabel || 'PDF नोट्स',
          targetPath: containerTargetPath,
          pdfUrl: btnUrl,
          fileName: String(btn.fileName || '').trim(),
          ts: btnTs,
          icon: 'file',
        })
        emittedCount += 1
        continue
      }

      if (btnUrl && btnUrl !== '#' && !/^बटन\s*\d*$/i.test(btnLabel)) {
        const internal = resolveInternalPath(btnUrl)
        const quizMatch = internal ? internal.match(/^\/(?:quiz|practice|ncert)\/([^/?#]+)/i) : null
        const meta = classifyContainerItemKind('', btnLabel, btnUrl, lang, {
          pageSlug,
          pageTitle,
          containerTitle: title,
        })
        const itemTitle = buildContainerItemTitle(title, btnLabel || meta.kindLabel)
        pushContainerPost({
          containerTitleKey,
          contentKind: quizMatch ? 'quiz' : meta.contentKind,
          kindLabel: quizMatch ? (lang === 'en' ? 'Quiz' : 'क्विज़') : meta.kindLabel,
          title: itemTitle,
          shortDescription: locationLabel ? `${locationLabel} · ${btnLabel || meta.kindLabel}` : btnLabel || meta.kindLabel,
          targetPath: internal || btnUrl,
          linkedPostSlug: extractPostSlugFromHref(btnUrl),
          quizId: quizMatch ? decodeURIComponent(quizMatch[1]) : '',
          isExternalUrl: !internal && /^https?:\/\//i.test(btnUrl),
          ts: btnTs,
          icon: quizMatch ? 'trophy' : meta.icon,
        })
        emittedCount += 1
      }
    }

    // 3. Top Play URL for generic quiz_action if not untouched default '/quiz'
    if (
      variant !== 'chapter_action' &&
      variant !== 'quiz_container' &&
      playUrl &&
      playUrl !== '#' &&
      (playUrl !== '/quiz' || emittedCount > 0)
    ) {
      const internal = resolveInternalPath(playUrl)
      const quizMatch = internal ? internal.match(/^\/(?:quiz|practice|ncert)\/([^/?#]+)/i) : null
      const qId = quizMatch ? decodeURIComponent(quizMatch[1]) : ''
      if (!qId || !emittedQuizIds.has(qId.toLowerCase())) {
        const meta = classifyContainerItemKind('', playLabel, playUrl, lang, {
          pageSlug,
          pageTitle,
          containerTitle: title,
        })
        const itemTitle = buildContainerItemTitle(title, playLabel === 'Start' ? '' : playLabel)
        pushContainerPost({
          containerTitleKey,
          contentKind: quizMatch ? 'quiz' : meta.contentKind,
          kindLabel: quizMatch ? (lang === 'en' ? 'Quiz' : 'क्विज़') : meta.kindLabel,
          title: itemTitle,
          shortDescription: locationLabel ? `${locationLabel} · ${playLabel}` : playLabel,
          targetPath: internal || playUrl,
          linkedPostSlug: extractPostSlugFromHref(playUrl),
          quizId: qId,
          isExternalUrl: !internal && /^https?:\/\//i.test(playUrl),
          ts: summaryAddedAt || summarySavedAt || containerBaseTs,
          icon: quizMatch ? 'trophy' : meta.icon,
        })
      }
    }
  })

  doc.querySelectorAll('div[data-sw-container-card]').forEach((el) => {
    const title = String(el.getAttribute('data-title') || el.getAttribute('data-subtitle') || '')
      .replace(/\s+/g, ' ')
      .trim()
    const sub = String(el.getAttribute('data-subtitle') || '').replace(/\s+/g, ' ').trim()
    const anchorId = assignAnchorId(el.getAttribute('id'), title || sub, 'box')
    const containerTargetPath = anchorId ? `${targetPath}#${anchorId}` : targetPath
    const containerCreatedAt = Number(el.getAttribute('data-created-at') || 0)
    const containerSavedAt = Number(el.getAttribute('data-saved-at') || 0)
    const cardTs = containerCreatedAt || containerSavedAt || pageTs
    const itemsRaw =
      decodeUtf8B64(el.getAttribute('data-items-b64')) ||
      el.getAttribute('data-items') ||
      ''

    let emittedSubCount = 0

    // Scan SwHtmlBlock items inside this container card
    el.querySelectorAll('div[data-sw-html-block]').forEach((hb) => {
      if (hb.closest('div[data-sw-template-container]')) return
      const hbHtml = decodeUtf8B64(hb.getAttribute('data-raw-html-b64')) || hb.getAttribute('data-raw-html') || ''
      if (!hasMeaningfulHtmlValue(hbHtml)) return
      const hbTitle = String(hb.getAttribute('data-title') || '').replace(/\s+/g, ' ').trim()
      const meta = classifyContainerItemKind('doc_popup', hbTitle, '', lang, {
        pageSlug,
        pageTitle,
        containerTitle: title,
        rawHtml: hbHtml,
      })
      const fullTitle = buildContainerItemTitle(title, hbTitle || meta.kindLabel)
      const hbTs = Number(hb.getAttribute('data-added-at') || 0) || Number(hb.getAttribute('data-saved-at') || 0) || cardTs
      const snippet = meta.contentKind === 'tool' ? '' : extractPlainSnippet(hbHtml)
      pushContainerPost({
        containerTitleKey: (title || hbTitle).toLowerCase(),
        contentKind: meta.contentKind,
        kindLabel: meta.kindLabel,
        title: fullTitle,
        shortDescription: snippet || (locationLabel ? `${locationLabel} · ${hbTitle || meta.kindLabel}` : hbTitle || meta.kindLabel),
        searchText: extractPlainSnippet(hbHtml, 1500),
        targetPath: containerTargetPath,
        popupHtml: hbHtml,
        popupTitle: fullTitle,
        ts: hbTs,
        icon: meta.icon,
      })
      emittedSubCount += 1
    })

    // Scan SwPdfCard items inside this container card
    el.querySelectorAll('div[data-sw-pdf-card]').forEach((pc) => {
      if (pc.closest('div[data-sw-template-container]')) return
      const pdfUrl = String(pc.getAttribute('data-url') || '').trim()
      if (!pdfUrl || pdfUrl === '#') return
      const pcTitle = String(pc.getAttribute('data-title') || 'PDF दस्तावेज़').replace(/\s+/g, ' ').trim()
      const pcNote = String(pc.getAttribute('data-note') || '').trim()
      const pcTs = Number(pc.getAttribute('data-added-at') || 0) || Number(pc.getAttribute('data-saved-at') || 0) || cardTs
      pushContainerPost({
        containerTitleKey: (title || pcTitle).toLowerCase(),
        contentKind: 'pdf',
        kindLabel: 'PDF',
        title: buildContainerItemTitle(title, pcTitle),
        shortDescription: pcNote || (locationLabel ? `${locationLabel} · ${pcTitle}` : pcTitle),
        targetPath: containerTargetPath,
        pdfUrl,
        fileName: String(pc.getAttribute('data-filename') || '').trim(),
        ts: pcTs,
        icon: 'file',
      })
      emittedSubCount += 1
    })

    // Scan ActionButton / Links inside this container card (outside template containers)
    el.querySelectorAll('a[href]').forEach((a) => {
      if (a.closest('div[data-sw-template-container]')) return
      const rawHref = String(a.getAttribute('href') || '').trim()
      if (!rawHref || rawHref === '#') return
      const lbl = String(a.getAttribute('data-label') || a.textContent || '').replace(/\s+/g, ' ').trim()
      if (!lbl || /^बटन\s*\d*$/i.test(lbl)) return
      const internal = resolveInternalPath(rawHref)
      const quizMatch = internal ? internal.match(/^\/(?:quiz|practice|ncert)\/([^/?#]+)/i) : null
      const meta = classifyContainerItemKind('', lbl, rawHref, lang, {
        pageSlug,
        pageTitle,
        containerTitle: title,
      })
      const aTs = Number(a.getAttribute('data-added-at') || 0) || Number(a.getAttribute('data-saved-at') || 0) || cardTs
      pushContainerPost({
        containerTitleKey: (title || lbl).toLowerCase(),
        contentKind: quizMatch ? 'quiz' : meta.contentKind,
        kindLabel: quizMatch ? (lang === 'en' ? 'Quiz' : 'क्विज़') : meta.kindLabel,
        title: buildContainerItemTitle(title, lbl),
        shortDescription: locationLabel ? `${locationLabel} · ${lbl}` : lbl,
        targetPath: internal || rawHref,
        linkedPostSlug: extractPostSlugFromHref(rawHref),
        quizId: quizMatch ? decodeURIComponent(quizMatch[1]) : '',
        isExternalUrl: !internal && /^https?:\/\//i.test(rawHref),
        ts: aTs,
        icon: quizMatch ? 'trophy' : meta.icon,
      })
      emittedSubCount += 1
    })

    // Scan legacy data-items JSON payload if present
    if (itemsRaw && itemsRaw !== '[]') {
      try {
        const items = JSON.parse(itemsRaw)
        if (Array.isArray(items)) {
          for (const it of items) {
            if (!it || !it.kind) continue
            const itTs = Number(it.addedAt || 0) || Number(it.savedAt || 0) || cardTs
            if (it.kind === 'html' && hasMeaningfulHtmlValue(it.rawHtml)) {
              const itTitle = String(it.title || 'HTML').trim()
              const meta = classifyContainerItemKind('doc_popup', itTitle, '', lang, {
                pageSlug,
                pageTitle,
                containerTitle: title,
                rawHtml: it.rawHtml,
              })
              const fullTitle = buildContainerItemTitle(title, itTitle)
              const snippet = meta.contentKind === 'tool' ? '' : extractPlainSnippet(it.rawHtml)
              pushContainerPost({
                containerTitleKey: (title || itTitle).toLowerCase(),
                contentKind: meta.contentKind,
                kindLabel: meta.kindLabel,
                title: fullTitle,
                shortDescription: snippet || (locationLabel ? `${locationLabel} · ${itTitle}` : itTitle),
                searchText: extractPlainSnippet(it.rawHtml, 1500),
                targetPath: containerTargetPath,
                popupHtml: it.rawHtml,
                popupTitle: fullTitle,
                ts: itTs,
                icon: meta.icon,
              })
              emittedSubCount += 1
            } else if ((it.kind === 'quiz' || it.kind === 'button') && it.url && it.url !== '#') {
              const itLabel = String(it.label || (it.kind === 'quiz' ? 'क्विज' : '')).trim()
              if (!itLabel) continue
              const internal = resolveInternalPath(it.url)
              const quizMatch = internal ? internal.match(/^\/(?:quiz|practice|ncert)\/([^/?#]+)/i) : null
              const meta = classifyContainerItemKind(it.kind === 'quiz' ? 'quiz_play' : '', itLabel, it.url, lang, {
                pageSlug,
                pageTitle,
                containerTitle: title,
              })
              pushContainerPost({
                containerTitleKey: (title || itLabel).toLowerCase(),
                contentKind: it.kind === 'quiz' || quizMatch ? 'quiz' : meta.contentKind,
                kindLabel: it.kind === 'quiz' || quizMatch ? (lang === 'en' ? 'Quiz' : 'क्विज़') : meta.kindLabel,
                title: buildContainerItemTitle(title, itLabel),
                shortDescription: locationLabel ? `${locationLabel} · ${itLabel}` : itLabel,
                targetPath: internal || it.url,
                linkedPostSlug: extractPostSlugFromHref(it.url),
                quizId: quizMatch ? decodeURIComponent(quizMatch[1]) : '',
                isExternalUrl: !internal && /^https?:\/\//i.test(it.url),
                ts: itTs,
                icon: it.kind === 'quiz' || quizMatch ? 'trophy' : meta.icon,
              })
              emittedSubCount += 1
            }
          }
        }
      } catch {
        // ignore malformed items
      }
    }

    // Fallback: if container card has plain body content (dates/notes) and no nested template containers/sub-items
    const hasNestedTemplate = Boolean(el.querySelector('div[data-sw-template-container]'))
    if (emittedSubCount === 0 && !hasNestedTemplate && title && !/^(?:शीर्षक|शीर्षक यहाँ लिखें)$/i.test(title)) {
      const hasBodyContent =
        Boolean((el.textContent || '').replace(/\s+/g, ' ').trim()) ||
        Boolean(el.querySelector('img, iframe, [data-sw-keyinfo-box], [data-sw-faq-box], [data-sw-alert-box], [data-sw-quick-links]')) ||
        Boolean(itemsRaw && itemsRaw !== '[]')
      if (hasBodyContent) {
        const snippet = extractPlainSnippet(el.innerHTML)
        const desc =
          snippet ||
          (sub && sub.toLowerCase() !== title.toLowerCase()
            ? locationLabel
              ? `${locationLabel} · ${sub}`
              : sub
            : locationLabel)
        pushContainerPost({
          containerTitleKey: title.toLowerCase(),
          contentKind: 'post',
          kindLabel: pageTitle || (lang === 'en' ? 'Study' : 'अध्ययन'),
          title,
          shortDescription: desc,
          targetPath: containerTargetPath,
          ts: cardTs,
          icon: 'layers',
        })
      }
    }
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

function buildPagesFingerprint(publishedPages, lang, publishedPosts = []) {
  const safePages = Array.isArray(publishedPages) ? publishedPages.filter((p) => p && p.status === 'published') : []
  const safePosts = Array.isArray(publishedPosts) ? publishedPosts.filter((p) => p && !p.hideFromDashboard) : []
  if (safePages.length === 0 && safePosts.length === 0) return `${lang}|empty`
  const pageSegs = safePages.map((p) => {
    const menuLen = Array.isArray(p.pageMenus) ? p.pageMenus.length : 0
    const upd = toMillis(p.updatedAt) || Number(p.updatedAtMs || 0) || 0
    const contentLen = typeof p.content === 'string' ? p.content.length : 0
    return `${p.id || p.slug}:${upd}:${contentLen}:${p.pageMenusExternal || ''}:${menuLen}`
  })
  const postSegs = safePosts
    .filter(
      (p) =>
        typeof p.content === 'string' &&
        (p.content.includes('data-sw-template-container') || p.content.includes('data-sw-container-card')),
    )
    .map((p) => `${p.id || p.slug}:${toMillis(p.updatedAt) || 0}:${p.content.length}`)
  return `${lang}|${pageSegs.join(',')}||${postSegs.join(',')}`
}

export async function warmPostShareContextIndex(publishedPages = [], lang = 'hi', publishedPosts = []) {
  const safePages = Array.isArray(publishedPages)
    ? publishedPages.filter((p) => p && p.status === 'published')
    : []
  const safeContainerPosts = Array.isArray(publishedPosts)
    ? publishedPosts.filter(
        (p) =>
          p &&
          !p.hideFromDashboard &&
          p.visibility !== 'hidden' &&
          p.visibility !== 'unlisted' &&
          typeof p.content === 'string' &&
          (p.content.includes('data-sw-template-container') || p.content.includes('data-sw-container-card')),
      )
    : []
  if (safePages.length === 0 && safeContainerPosts.length === 0) return cachedShareMap

  const key = buildPagesFingerprint(safePages, lang, safeContainerPosts)
  if (key === cachedIndexKey && (cachedShareMap.size > 0 || cachedContainerEntries.length > 0)) {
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
        const pageTs =
          toMillis(page?.publishedAt) ||
          toMillis(page?.createdAt) ||
          Number(page?.createdAtMs || 0) ||
          0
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
              lang,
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
              lang,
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
                lang,
              )
            }
          }
        }
      }),
    )

    for (const post of safeContainerPosts) {
      const postSlug = String(post.slug || post.id || '').trim()
      if (!postSlug) continue
      const postPath = `/post/${encodeURIComponent(postSlug)}`
      const postTitle = String(post.title || '').trim()
      const postTs =
        toMillis(post?.publishedAt) ||
        toMillis(post?.createdAt) ||
        0
      const postCats = [
        ...(Array.isArray(post.categories) ? post.categories : []),
        post.category,
      ]
        .map((c) => String(c || '').trim().toLowerCase())
        .filter(Boolean)
      scanHtmlForPageContainers(
        post.content,
        postPath,
        [postTitle],
        postTs,
        postSlug.toLowerCase(),
        nextContainerList,
        seenContainerKeys,
        lang,
        postCats,
      )
    }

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

export async function getPublishedPageContainerEntries(publishedPages = [], lang = 'hi', publishedPosts = []) {
  await warmPostShareContextIndex(publishedPages, lang, publishedPosts)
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
