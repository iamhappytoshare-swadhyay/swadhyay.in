import { WORKER_API_URL } from '../config/constants.js'
import { decodeUtf8B64 } from './swCodec.js'
import { hasMeaningfulHtml } from './swEffects.js'

export function resolveMediaUrl(rawUrl) {
  const s = String(rawUrl || '').trim()
  if (!s || s === '#') return s
  if (WORKER_API_URL && /^https?:\/\/notes\.swadhyay\.in\//i.test(s)) {
    const key = s.replace(/^https?:\/\/notes\.swadhyay\.in\/+/i, '')
    if (key.toLowerCase().startsWith('ncrt/')) {
      const ncrtKey = key.slice(5)
      if (ncrtKey) return `${WORKER_API_URL}/ncrt-media/${ncrtKey}`
    }
    if (key) {
      return `${WORKER_API_URL}/media/${key}`
    }
  }
  return s
}

function sanitizeDownloadName(name, defaultExt = '.pdf') {
  const baseOnly = String(name || '').split('/').pop()?.split('\\').pop() || ''
  const cleaned = baseOnly.replace(/[\\/:*?"<>|\r\n]+/g, '_').trim()
  if (!cleaned) return `document${defaultExt}`
  if (/\.[a-z0-9]{2,5}$/i.test(cleaned)) return cleaned
  return `${cleaned}${defaultExt}`
}

function extractUrlFilename(rawUrl) {
  try {
    const u = new URL(
      rawUrl,
      typeof window !== 'undefined' ? window.location.origin : 'https://swadhyay.in',
    )
    const rawSeg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '')
    return rawSeg.replace(/^\d{10,15}-[0-9a-f]{8}-/i, '')
  } catch {
    return ''
  }
}

export function triggerSingleClickDownload(
  url,
  fallbackFilename = 'document.pdf',
  explicitFilename = '',
  defaultExt = '.pdf',
) {
  const cleanUrl = resolveMediaUrl(url)
  if (!cleanUrl || cleanUrl === '#') return

  const urlBasename = extractUrlFilename(cleanUrl)
  const localDownloadName = sanitizeDownloadName(
    explicitFilename || urlBasename || fallbackFilename,
    defaultExt,
  )

  if (typeof window !== 'undefined') {
    const isBlobOrData = /^(blob:|data:)/i.test(cleanUrl)
    const isLocalhost = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '')

    if (isBlobOrData) {
      const a = document.createElement('a')
      a.href = cleanUrl
      a.download = localDownloadName
      document.body.appendChild(a)
      a.click()
      a.remove()
      return
    }

    // Route through same-origin Cloudflare Worker /__/download in production so
    // both mobile (Android/iOS) and PC download in a single click with original filename.
    if (!isLocalhost) {
      let absoluteUrl
      try {
        absoluteUrl = new URL(cleanUrl, window.location.origin).href
      } catch {
        absoluteUrl = cleanUrl
      }
      if (/^https?:\/\//i.test(absoluteUrl)) {
        const params = new URLSearchParams()
        params.set('url', absoluteUrl)
        if (explicitFilename) params.set('name', explicitFilename)
        if (fallbackFilename) params.set('fallback', fallbackFilename)
        const a = document.createElement('a')
        a.href = `/__/download?${params.toString()}`
        a.download = localDownloadName
        document.body.appendChild(a)
        a.click()
        a.remove()
        return
      }
    }
  }

  fetch(cleanUrl)
    .then(async (res) => {
      if (!res.ok) throw new Error('fetch failed')
      let headerName = ''
      try {
        const rawHeader = res.headers.get('X-Original-Filename') || ''
        if (rawHeader) headerName = decodeURIComponent(rawHeader)
      } catch {
        headerName = ''
      }
      const blob = await res.blob()
      const finalName = sanitizeDownloadName(
        headerName || explicitFilename || urlBasename || fallbackFilename,
        defaultExt,
      )
      const blobUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = finalName
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
    })
    .catch(() => {
      const a = document.createElement('a')
      a.href = cleanUrl
      a.download = localDownloadName
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
    })
}

const BLANK_BTN_MSG = 'कृपया अन्य सेक्शन से अध्ययन करें। इस टॉपिक से संबंधित अध्ययन सामग्री अपडेट की जा रही है।'

export function getEnclosingContainerTitle(targetEl) {
  if (!targetEl || typeof targetEl.closest !== 'function') return ''
  const attrEl = targetEl.closest('[data-container-title]')
  const attrTitle = attrEl?.getAttribute('data-container-title')
  if (attrTitle && attrTitle.trim()) return attrTitle.trim()
  const card = targetEl.closest('.sw-tpl-card, .sw-container-card, .sw-keyinfo-card, .sw-alert-box, .sw-pdf-card, .sw-faq-group')
  if (!card) return ''
  const titleEl = card.classList.contains('sw-tpl-card')
    ? card.querySelector('.sw-tpl-title')
    : card.querySelector('.sw-container-card-title, .sw-keyinfo-head span, .sw-alert-head span, .sw-pdf-card-title, .sw-faq-head span')
  return titleEl?.textContent?.trim() || ''
}

const SHARE_ICON_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>'
const CHECK_ICON_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback below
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

function collectFallbackShareContext(targetEl) {
  if (typeof document === 'undefined' || !targetEl) return []
  const parts = []
  const pageTitleEl = document.querySelector('.page-head h1, .article-head h1')
  const docHeading = pageTitleEl?.textContent?.trim()
  if (docHeading) {
    parts.push(docHeading)
  } else if (document.title) {
    const cleaned = document.title.replace(/^[^·]+·\s*/, '').trim()
    if (cleaned) parts.push(cleaned)
  }
  const menuWrap = targetEl.closest('.page-menus-wrapper')
  if (menuWrap) {
    const activeMenuEl = menuWrap.querySelector('.page-top-menu-btn.is-active')
    const activeSubEl = menuWrap.querySelector('.page-submenu-btn.is-active')
    if (activeMenuEl?.textContent?.trim()) parts.push(activeMenuEl.textContent.trim())
    if (activeSubEl?.textContent?.trim()) parts.push(activeSubEl.textContent.trim())
  }
  return parts
}

export function handleTemplateCardClick(e, { onOpenHtmlPopup, shareContext } = {}) {
  const containerShareBtn = e.target.closest('[data-sw-container-share]')
  if (containerShareBtn) {
    e.preventDefault()
    e.stopPropagation()
    const containerTitle =
      containerShareBtn.getAttribute('data-container-title') ||
      getEnclosingContainerTitle(containerShareBtn) ||
      ''
    const anchorId =
      containerShareBtn.getAttribute('data-anchor-id') ||
      containerShareBtn.closest('[id]')?.id ||
      ''
    const baseHref = typeof window !== 'undefined' ? window.location.href.split('#')[0] : 'https://swadhyay.in'
    const shareUrl = anchorId ? `${baseHref}#${anchorId}` : baseHref
    const rawContext =
      Array.isArray(shareContext) && shareContext.length > 0
        ? shareContext
        : collectFallbackShareContext(containerShareBtn)
    const parts = []
    for (const raw of [...rawContext, containerTitle]) {
      const clean = String(raw || '').replace(/\s+/g, ' ').trim()
      if (!clean) continue
      if (parts.length === 0 || parts[parts.length - 1].toLowerCase() !== clean.toLowerCase()) {
        parts.push(clean)
      }
    }
    const fullTitleLine =
      parts.join(' › ') ||
      containerTitle ||
      (typeof document !== 'undefined' ? document.title.replace(/^[^·]+·\s*/, '').trim() : '') ||
      'Swadhyay'
    const textToCopy = `${fullTitleLine}\n${shareUrl}`
    void copyTextToClipboard(textToCopy).then((copied) => {
      if (!copied) return
      containerShareBtn.classList.add('is-copied')
      containerShareBtn.innerHTML = CHECK_ICON_SVG
      if (containerShareBtn.__swCopyTimer) {
        clearTimeout(containerShareBtn.__swCopyTimer)
      }
      containerShareBtn.__swCopyTimer = setTimeout(() => {
        containerShareBtn.classList.remove('is-copied')
        containerShareBtn.innerHTML = SHARE_ICON_SVG
      }, 1800)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('swadhyay:toast', { detail: 'टाइटल व लिंक कॉपी हो गया ✓' }))
      }
    })
    return true
  }

  const shareBtn = e.target.closest('[data-sw-share-btn]')
  if (shareBtn) {
    e.preventDefault()
    const rawShareUrl = shareBtn.getAttribute('data-share-url') || ''
    const shareUrl =
      rawShareUrl && rawShareUrl !== '#'
        ? new URL(rawShareUrl, window.location.origin).href
        : window.location.href
    const shareTitle = shareBtn.getAttribute('data-share-title') || document.title
    if (navigator.share) {
      navigator.share({ title: shareTitle, url: shareUrl }).catch(() => {})
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          const labelEl = shareBtn.querySelector('span')
          if (labelEl) {
            const prev = labelEl.textContent
            labelEl.textContent = 'कॉपी हुआ ✓'
            setTimeout(() => {
              labelEl.textContent = prev
            }, 1600)
          }
        })
        .catch(() => {})
    }
    return true
  }

  const actionBtn = e.target.closest('[data-sw-tpl-action]')
  if (actionBtn) {
    e.preventDefault()
    const action = actionBtn.getAttribute('data-sw-tpl-action') || ''
    const title = actionBtn.getAttribute('data-title') || actionBtn.textContent?.trim() || ''
    const rawUrl = actionBtn.getAttribute('data-url') || actionBtn.getAttribute('href') || ''
    const url = resolveMediaUrl(rawUrl)
    const quizId = actionBtn.getAttribute('data-quiz-id') || ''

    if (action === 'pdf_read') {
      if (url && url !== '#') {
        const fileName = actionBtn.getAttribute('data-filename') || ''
        window.dispatchEvent(
          new CustomEvent('swadhyay:open-pdf', { detail: { title, url, fileName } }),
        )
      } else {
        window.dispatchEvent(
          new CustomEvent('swadhyay:toast', { detail: BLANK_BTN_MSG }),
        )
      }
      return true
    }

    if (action === 'pdf_download') {
      if (url && url !== '#') {
        const explicitFile = actionBtn.getAttribute('data-filename') || ''
        triggerSingleClickDownload(url, title || 'chapter', explicitFile)
      } else {
        window.dispatchEvent(
          new CustomEvent('swadhyay:toast', { detail: BLANK_BTN_MSG }),
        )
      }
      return true
    }

    if (action === 'doc_popup') {
      const html = decodeUtf8B64(actionBtn.getAttribute('data-raw-html-b64')) || ''
      if (!hasMeaningfulHtml(html)) {
        window.dispatchEvent(new CustomEvent('swadhyay:toast', { detail: BLANK_BTN_MSG }))
        return true
      }
      const popupTitle = getEnclosingContainerTitle(actionBtn) || title
      try {
        const containerEl = actionBtn.closest('.sw-tpl-card, .sw-container-card, [id]')
        const containerId = containerEl?.id || ''
        if (containerId && typeof window !== 'undefined') {
          const allDocBtns = Array.from(containerEl.querySelectorAll('[data-sw-tpl-action="doc_popup"]'))
          const btnIdx = Math.max(0, allDocBtns.indexOf(actionBtn))
          const params = new URLSearchParams(window.location.search || '')
          params.set('swdoc', `${containerId}:${btnIdx}`)
          const nextUrl = `${window.location.pathname || '/'}?${params.toString()}${window.location.hash || ''}`
          window.history.replaceState(window.history.state, '', nextUrl)
        }
      } catch {}
      if (typeof onOpenHtmlPopup === 'function') {
        onOpenHtmlPopup({ title: popupTitle, html })
      } else {
        window.dispatchEvent(
          new CustomEvent('swadhyay:open-html-popup', {
            detail: { title: popupTitle, html },
          }),
        )
      }
      return true
    }

    if (action === 'quiz_play') {
      window.dispatchEvent(new CustomEvent('swadhyay:open-quiz', { detail: { quizId, url, title } }))
      return true
    }

    if (action === 'quiz_oneliner') {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-quiz', { detail: { quizId, url, title, oneLiner: true } }),
      )
      return true
    }

    if (action === 'quiz_solved_pdf') {
      window.dispatchEvent(
        new CustomEvent('swadhyay:download-quiz-pdf', {
          detail: { quizId, url, title, solved: true },
        }),
      )
      return true
    }

    if (action === 'quiz_share') {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swadhyay.in'
      const shareUrl =
        rawUrl && rawUrl !== '#'
          ? new URL(rawUrl, origin).href
          : quizId
            ? `${origin}/quiz/${encodeURIComponent(quizId)}`
            : typeof window !== 'undefined'
              ? window.location.href
              : origin
      const containerTitle = getEnclosingContainerTitle(actionBtn) || title || 'Swadhyay Quiz'
      const sharePayload = containerTitle ? `${containerTitle}\n${shareUrl}` : shareUrl
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        navigator.share({ title: containerTitle, url: shareUrl }).catch(() => {})
      } else {
        void copyTextToClipboard(sharePayload).then((copied) => {
          if (copied && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('swadhyay:toast', { detail: 'लिंक कॉपी हो गया ✓' }))
          }
        })
      }
      return true
    }

    if (action === 'quiz_bookmarks') {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-quiz-bookmarks', { detail: { quizId, title } }),
      )
      return true
    }

    if (action === 'quiz_leaderboard') {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-quiz-leaderboard', { detail: { quizId, title } }),
      )
      return true
    }
  }

  const pdfPreviewBtn = e.target.closest('[data-sw-pdf-preview]')
  if (pdfPreviewBtn) {
    e.preventDefault()
    const rawPdfUrl = pdfPreviewBtn.getAttribute('data-url') || ''
    const pdfUrl = resolveMediaUrl(rawPdfUrl)
    const pdfTitle =
      pdfPreviewBtn.getAttribute('data-title') ||
      pdfPreviewBtn.closest('.sw-pdf-card')?.querySelector('.sw-pdf-card-title')?.textContent?.trim() ||
      'PDF दस्तावेज़'
    const fileName = pdfPreviewBtn.getAttribute('data-filename') || ''
    if (pdfUrl && pdfUrl !== '#') {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-pdf', {
          detail: { title: pdfTitle, url: pdfUrl, fileName },
        }),
      )
    } else {
      window.dispatchEvent(
        new CustomEvent('swadhyay:toast', { detail: BLANK_BTN_MSG }),
      )
    }
    return true
  }

  return false
}

export function clearSwDocParam() {
  if (typeof window === 'undefined') return
  try {
    const params = new URLSearchParams(window.location.search || '')
    if (params.has('swdoc')) {
      params.delete('swdoc')
      const qs = params.toString()
      const nextUrl = `${window.location.pathname || '/'}${qs ? `?${qs}` : ''}${window.location.hash || ''}`
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  } catch {}
}

export function restoreSwDocPopupFromUrl(onOpen) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof onOpen !== 'function') {
    return () => {}
  }
  let swdoc = ''
  try {
    swdoc = String(new URLSearchParams(window.location.search || '').get('swdoc') || '').trim()
  } catch {
    return () => {}
  }
  if (!swdoc) return () => {}

  const colonIdx = swdoc.lastIndexOf(':')
  const containerId = colonIdx > 0 ? swdoc.slice(0, colonIdx) : swdoc
  const btnIdx = colonIdx > 0 ? Math.max(0, Number(swdoc.slice(colonIdx + 1)) || 0) : 0
  if (!containerId) return () => {}

  const tryOpen = () => {
    const containerEl = document.getElementById(containerId)
    if (!containerEl) return false
    const btns = containerEl.querySelectorAll('[data-sw-tpl-action="doc_popup"]')
    const actionBtn = btns[btnIdx] || btns[0]
    if (!actionBtn) return false
    const html = decodeUtf8B64(actionBtn.getAttribute('data-raw-html-b64')) || ''
    if (!hasMeaningfulHtml(html)) return false
    const title = actionBtn.getAttribute('data-title') || actionBtn.textContent?.trim() || ''
    const popupTitle = getEnclosingContainerTitle(actionBtn) || title
    onOpen({ title: popupTitle, html })
    return true
  }

  if (tryOpen()) return () => {}

  let active = true
  const observer = new MutationObserver(() => {
    if (!active) return
    if (tryOpen()) {
      active = false
      observer.disconnect()
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  const timer = window.setTimeout(() => {
    active = false
    observer.disconnect()
  }, 5000)

  return () => {
    active = false
    observer.disconnect()
    window.clearTimeout(timer)
  }
}
