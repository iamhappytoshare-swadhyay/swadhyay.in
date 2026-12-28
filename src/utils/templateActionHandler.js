import { WORKER_API_URL } from '../config/constants.js'
import { decodeUtf8B64 } from './swCodec.js'

function resolveMediaUrl(rawUrl) {
  const s = String(rawUrl || '').trim()
  if (!s || s === '#') return s
  if (WORKER_API_URL && /^https?:\/\/notes\.swadhyay\.in\//i.test(s)) {
    const key = s.replace(/^https?:\/\/notes\.swadhyay\.in\/+/i, '')
    if (key && !key.toLowerCase().startsWith('ncrt/')) {
      return `${WORKER_API_URL}/media/${key}`
    }
  }
  return s
}

export function triggerSingleClickDownload(url, fallbackFilename = 'document.pdf', explicitFilename = '') {
  const cleanUrl = String(url || '').trim()
  if (!cleanUrl || cleanUrl === '#') return
  const sanitizeName = (name) => {
    const cleaned = String(name || 'document.pdf').replace(/[\\/:*?"<>|]+/g, '_').trim()
    return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`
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
      const finalName = sanitizeName(explicitFilename || headerName || fallbackFilename)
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
      a.download = sanitizeName(explicitFilename || fallbackFilename)
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
    })
}

export function handleTemplateCardClick(e, { onOpenHtmlPopup } = {}) {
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
        window.dispatchEvent(new CustomEvent('swadhyay:open-pdf', { detail: { title, url } }))
      } else {
        window.dispatchEvent(
          new CustomEvent('swadhyay:toast', { detail: 'अभी इस बटन में PDF जोड़ी नहीं गई है।' }),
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
          new CustomEvent('swadhyay:toast', { detail: 'अभी इस बटन में PDF जोड़ी नहीं गई है।' }),
        )
      }
      return true
    }

    if (action === 'doc_popup') {
      const html = decodeUtf8B64(actionBtn.getAttribute('data-raw-html-b64')) || ''
      if (typeof onOpenHtmlPopup === 'function') {
        onOpenHtmlPopup({ title, html: html || '<p>अभी इसमें कोई सामग्री नहीं जोड़ी गई है।</p>' })
      } else {
        window.dispatchEvent(
          new CustomEvent('swadhyay:open-html-popup', {
            detail: { title, html: html || '<p>अभी इसमें कोई सामग्री नहीं जोड़ी गई है।</p>' },
          }),
        )
      }
      return true
    }

    if (action === 'quiz_play') {
      window.dispatchEvent(new CustomEvent('swadhyay:open-quiz', { detail: { quizId, url, title } }))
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

  return false
}
