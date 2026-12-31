import katex from 'katex'
import 'katex/dist/katex.min.css'
import { isInternalHref } from '../routes.js'
import { decodeUtf8B64, encodeUtf8B64 } from './swCodec.js'

function linkTargetAttrs(url) {
  return isInternalHref(url) ? '' : ' target="_blank" rel="noopener noreferrer"'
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
import {
  buildEffectInnerHtml,
  ensureCountdownTicker,
  getButtonBorderProps,
  getEffectContainerClasses,
  parseEffects,
} from './swEffects.js'

export function sanitizeBasicHtml(html) {
  if (!html) return ''
  return String(html)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
}

export function renderLatexPreview(expression, displayMode = false) {
  const expr = String(expression || '').trim()
  if (!expr) return ''
  return katex.renderToString(expr, {
    displayMode,
    throwOnError: false,
    strict: false,
  })
}

const NAMED_DARK_RGB = {
  black: [0, 0, 0],
  red: [220, 38, 38],
  darkred: [139, 0, 0],
  maroon: [128, 0, 0],
  crimson: [220, 20, 60],
  brown: [165, 42, 42],
  blue: [0, 0, 255],
  darkblue: [0, 0, 139],
  navy: [0, 0, 128],
  mediumblue: [0, 0, 205],
  royalblue: [65, 105, 225],
  indigo: [75, 0, 130],
  purple: [128, 0, 128],
  darkmagenta: [139, 0, 139],
  green: [0, 128, 0],
  darkgreen: [0, 100, 0],
  teal: [0, 128, 128],
  olive: [128, 128, 0],
  darkorange: [255, 140, 0],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  dimgray: [105, 105, 105],
  darkslategray: [47, 79, 79],
}

function parseCssColorToRgb(raw) {
  const c = String(raw || '').trim().toLowerCase().replace(/!important/g, '').trim()
  if (!c) return null
  if (NAMED_DARK_RGB[c]) return NAMED_DARK_RGB[c]
  const hex3 = c.match(/^#([0-9a-f]{3})$/i)
  if (hex3) {
    const [r, g, b] = hex3[1].split('').map((ch) => parseInt(ch + ch, 16))
    return [r, g, b]
  }
  const hex6 = c.match(/^#([0-9a-f]{6})$/i)
  if (hex6) {
    const h = hex6[1]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const rgbMatch = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])]
  }
  return null
}

function brightenForDarkMode(rawColor) {
  const rgb = parseCssColorToRgb(rawColor)
  if (!rgb) return null
  const [r, g, b] = rgb
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  if (lum >= 0.58) return null

  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))

  if (s < 0.2) {
    return '#f1f5f9'
  }

  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }

  const targetL = 0.74
  const targetS = Math.min(1, Math.max(s, 0.75))
  const c = (1 - Math.abs(2 * targetL - 1)) * targetS
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = targetL - c / 2
  let r1 = 0
  let g1 = 0
  let b1 = 0
  if (h < 60) [r1, g1, b1] = [c, x, 0]
  else if (h < 120) [r1, g1, b1] = [x, c, 0]
  else if (h < 180) [r1, g1, b1] = [0, c, x]
  else if (h < 240) [r1, g1, b1] = [0, x, c]
  else if (h < 300) [r1, g1, b1] = [x, 0, c]
  else [r1, g1, b1] = [c, 0, x]

  return `rgb(${Math.round((r1 + m) * 255)}, ${Math.round((g1 + m) * 255)}, ${Math.round((b1 + m) * 255)})`
}

function injectDarkModeColors(html) {
  if (!html) return ''
  let out = String(html).replace(
    /style\s*=\s*(["'])([\s\S]*?)\1/gi,
    (full, quote, styleBody) => {
      if (styleBody.includes('--dark-fg')) return full
      const bgMatch = styleBody.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i)
      const colorMatch = styleBody.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)
      let darkFg = null
      if (bgMatch) {
        const bgRgb = parseCssColorToRgb(bgMatch[1])
        if (bgRgb) {
          const bgLum = (0.299 * bgRgb[0] + 0.587 * bgRgb[1] + 0.114 * bgRgb[2]) / 255
          if (bgLum >= 0.55 && !colorMatch) {
            darkFg = '#0f172a'
          }
        }
      }
      if (!darkFg && colorMatch) {
        darkFg = brightenForDarkMode(colorMatch[1])
      }
      if (!darkFg) return full
      const trimmed = styleBody.trim()
      const sep = trimmed && !trimmed.endsWith(';') ? '; ' : ' '
      return `style=${quote}${trimmed}${sep}--dark-fg: ${darkFg};${quote}`
    },
  )
  out = out.replace(
    /<font\b([^>]*?)\bcolor\s*=\s*(["']?)([^"'\s>]+)\2([^>]*)>/gi,
    (full, before, _q, colorVal, after) => {
      if (/style\s*=/i.test(before + after)) return full
      const bright = brightenForDarkMode(colorVal)
      if (!bright) return full
      return `<font${before} color="${colorVal}" style="--dark-fg: ${bright};"${after}>`
    },
  )
  return out
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function hydrateSwBlocksInHtml(html) {
  if (!html || (typeof DOMParser === 'undefined')) return html
  ensureCountdownTicker()
  if (
    !html.includes('data-sw-html-block') &&
    !html.includes('data-sw-container-card') &&
    !html.includes('data-action-button') &&
    !html.includes('data-sw-quick-links') &&
    !html.includes('data-sw-pdf-card') &&
    !html.includes('data-sw-alert-box') &&
    !html.includes('data-sw-faq-box') &&
    !html.includes('data-sw-keyinfo-box') &&
    !html.includes('data-sw-template-container')
  ) return html
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const usedContainerIds = new Map()
    const assignContainerId = (explicitId, titleText, fallbackPrefix) => {
      const cleanExplicit = String(explicitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '')
      const base = cleanExplicit || `sw-c-${hashTitleToAsciiId(titleText || fallbackPrefix)}`
      const count = (usedContainerIds.get(base) || 0) + 1
      usedContainerIds.set(base, count)
      return count === 1 ? base : `${base}-${count}`
    }
    const buildContainerShareBtnHtml = (containerId, titleText, extraClass = '') => {
      const aria = titleText ? `${titleText} का लिंक कॉपी करें` : 'लिंक कॉपी करें'
      return `<button type="button" class="sw-container-share-btn${extraClass ? ` ${extraClass}` : ''}" data-sw-container-share="1" data-anchor-id="${escHtml(containerId)}" data-container-title="${escHtml(titleText || '')}" title="लिंक कॉपी करें" aria-label="${escHtml(aria)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    }

    const getBtnIconHtml = (iconKey) => {
      if (!iconKey || iconKey === 'none') return ''
      const base = 'xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
      const paths = {
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
        external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
        file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
        calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
        sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
        link: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
      }
      if (!paths[iconKey]) return ''
      return `<span class="sw-inline-btn-icon" style="display:inline-flex;align-items:center;flex-shrink:0;" aria-hidden="true"><svg ${base}>${paths[iconKey]}</svg></span>`
    }

    doc.querySelectorAll('a[data-action-button]').forEach((el) => {
      const label = el.getAttribute('data-label') || el.textContent || 'बटन'
      const description = String(el.getAttribute('data-description') || '').trim()
      const icon = el.getAttribute('data-icon') || 'none'
      const iconHtml = getBtnIconHtml(icon)
      const ef = parseEffects({
        effectsJson: decodeUtf8B64(el.getAttribute('data-effects-b64')) || el.getAttribute('data-effects') || '{}',
        shimmer: el.getAttribute('data-shimmer') === 'true',
        blinkDot: el.getAttribute('data-blink-dot') === 'true',
        liveBadge: el.getAttribute('data-live-badge') === 'true',
      })
      const efCls = getEffectContainerClasses(ef)
      if (efCls) {
        efCls.split(/\s+/).filter(Boolean).forEach((cls) => el.classList.add(cls))
      }
      const { styleCss: btnBorderCss } = getButtonBorderProps(
        el.getAttribute('data-border-width') || '',
        el.getAttribute('data-border-dark') || '',
      )
      if (btnBorderCss) {
        const existingStyle = el.getAttribute('style') || ''
        el.setAttribute('style', existingStyle ? `${existingStyle}; ${btnBorderCss}` : btnBorderCss)
      }
      if (isInternalHref(el.getAttribute('href'))) {
        el.removeAttribute('target')
        el.removeAttribute('rel')
      }
      const titleInner = `${iconHtml}${buildEffectInnerHtml(label, ef)}`
      if (description) {
        el.classList.add('sw-inline-btn--has-desc')
        el.innerHTML = `<span class="sw-inline-btn-inner"><span class="sw-inline-btn-title">${titleInner}</span><span class="sw-inline-btn-desc">${escHtml(description)}</span></span>`
      } else {
        el.innerHTML = titleInner
      }
    })

    doc.querySelectorAll('div[data-sw-html-block]').forEach((el) => {
      const title = el.getAttribute('data-title') || ''
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      const size = (el.getAttribute('data-size') || 'md').replace(/[^a-z0-9_-]/gi, '') || 'md'
      const depth = (el.getAttribute('data-gradient-depth') || '0').replace(/[^0-9]/g, '') || '0'
      const rawB64 = el.getAttribute('data-raw-html-b64') || ''
      const rawHtml = rawB64 ? decodeUtf8B64(rawB64) : (el.getAttribute('data-raw-html') || '')
      const ef = parseEffects({
        effectsJson: decodeUtf8B64(el.getAttribute('data-effects-b64')) || el.getAttribute('data-effects') || '{}',
        shimmer: el.getAttribute('data-shimmer') === 'true',
        blinkDot: el.getAttribute('data-blink-dot') === 'true',
        liveBadge: el.getAttribute('data-live-badge') === 'true',
      })
      const efCls = getEffectContainerClasses(ef)
      const wrap = doc.createElement('div')
      wrap.className = 'sw-html-trigger-wrap'
      const btn = doc.createElement('button')
      btn.type = 'button'
      btn.className = `sw-html-trigger-btn sw-card-theme-${theme} sw-grad-${depth} sw-chip-size-${size}${efCls ? ` ${efCls}` : ''}`
      const { styleCss: htmlBorderCss } = getButtonBorderProps(
        el.getAttribute('data-border-width') || '',
        el.getAttribute('data-border-dark') || '',
      )
      if (htmlBorderCss) {
        btn.setAttribute('style', htmlBorderCss)
      }
      btn.setAttribute('data-sw-html-toggle', 'true')
      btn.setAttribute('data-title', title || 'HTML')
      btn.setAttribute('data-raw-html-b64', rawB64 || encodeUtf8B64(rawHtml))
      btn.innerHTML = buildEffectInnerHtml(title || 'HTML', ef)
      wrap.appendChild(btn)
      el.replaceWith(wrap)
    })

    doc.querySelectorAll('div[data-sw-quick-links]').forEach((el) => {
      const size = (el.getAttribute('data-size') || 'sm').replace(/[^a-z0-9_-]/gi, '') || 'sm'
      const align = (el.getAttribute('data-align') || 'left').replace(/[^a-z]/gi, '') || 'left'
      let links = []
      try {
        const parsed = JSON.parse(decodeUtf8B64(el.getAttribute('data-links-b64')) || '[]')
        if (Array.isArray(parsed)) links = parsed
      } catch {
        links = []
      }
      const wrap = doc.createElement('div')
      wrap.className = `sw-quick-links sw-ql-align-${align}`
      wrap.innerHTML = links
        .map((lk) => {
          const tone = (lk?.tone || 'primary').replace(/[^a-z0-9_-]/gi, '') || 'primary'
          return `<a class="sw-inline-btn sw-inline-btn--${tone} sw-chip-size-${size}" href="${escHtml(lk?.url || '#')}"${linkTargetAttrs(lk?.url)}>${escHtml(lk?.label || 'लिंक')}</a>`
        })
        .join('')
      el.replaceWith(wrap)
    })

    doc.querySelectorAll('div[data-sw-pdf-card]').forEach((el) => {
      const title = el.getAttribute('data-title') || 'PDF दस्तावेज़'
      const url = el.getAttribute('data-url') || '#'
      const fileName = el.getAttribute('data-filename') || ''
      const sizeLabel = el.getAttribute('data-size-label') || ''
      const note = el.getAttribute('data-note') || ''
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      const card = doc.createElement('div')
      const containerId = assignContainerId(el.getAttribute('id'), title, 'pdf')
      card.className = `sw-pdf-card sw-card-theme-${theme}`
      card.setAttribute('id', containerId)
      card.setAttribute('data-container-title', title)
      const fnAttr = fileName ? ` data-filename="${escHtml(fileName)}"` : ''
      const shareBtnHtml = buildContainerShareBtnHtml(containerId, title)
      card.innerHTML = `<div class="sw-pdf-card-info"><div class="sw-pdf-card-icon">📄</div><div style="min-width:0;flex:1"><div class="sw-pdf-card-title">${escHtml(title)}</div><div class="sw-pdf-card-meta">${sizeLabel ? `<span class="sw-pdf-size-pill">${escHtml(sizeLabel)}</span>` : ''}${note ? `<span>${escHtml(note)}</span>` : ''}</div></div></div><div class="sw-pdf-card-actions"><button type="button" class="sw-inline-btn sw-inline-btn--primary sw-chip-size-sm" data-sw-pdf-preview="true" data-title="${escHtml(title)}" data-url="${escHtml(url)}"${fnAttr}>👁️ देखें</button><a class="sw-inline-btn sw-inline-btn--emerald sw-chip-size-sm" href="${escHtml(url)}" data-sw-tpl-action="pdf_download" data-title="${escHtml(title)}" data-url="${escHtml(url)}"${fnAttr} target="_blank" rel="noopener noreferrer" download>⬇️ डाउनलोड</a>${shareBtnHtml}</div>`
      el.replaceWith(card)
    })

    doc.querySelectorAll('div[data-sw-alert-box]').forEach((el) => {
      const variant = (el.getAttribute('data-variant') || 'info').replace(/[^a-z]/gi, '') || 'info'
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      const title = el.getAttribute('data-title') || ''
      const body = decodeUtf8B64(el.getAttribute('data-body-b64')) || el.getAttribute('data-body') || ''
      const box = doc.createElement('div')
      const containerId = assignContainerId(el.getAttribute('id'), title || 'alert', 'alert')
      const resolvedTitle = title || 'महत्वपूर्ण सूचना'
      box.className = `sw-alert-box sw-card-theme-${theme} sw-alert-${variant}`
      box.setAttribute('id', containerId)
      box.setAttribute('data-container-title', resolvedTitle)
      const shareBtnHtml = buildContainerShareBtnHtml(containerId, resolvedTitle)
      box.innerHTML = `<div class="sw-alert-head">${title ? `<span>${escHtml(title)}</span>` : '<span></span>'}${shareBtnHtml}</div>${body ? `<div class="sw-alert-body">${escHtml(body)}</div>` : ''}`
      el.replaceWith(box)
    })

    doc.querySelectorAll('div[data-sw-faq-box]').forEach((el) => {
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      let items = []
      try {
        const parsed = JSON.parse(decodeUtf8B64(el.getAttribute('data-items-b64')) || '[]')
        if (Array.isArray(parsed)) items = parsed
      } catch {
        items = []
      }
      const group = doc.createElement('div')
      const containerId = assignContainerId(el.getAttribute('id'), items?.[0]?.q || 'faq', 'faq')
      const faqTitle = 'FAQ / प्रश्नोत्तर'
      group.className = `sw-faq-group sw-card-theme-${theme}`
      group.setAttribute('id', containerId)
      group.setAttribute('data-container-title', faqTitle)
      const shareBtnHtml = buildContainerShareBtnHtml(containerId, faqTitle)
      const itemsHtml = items
        .map(
          (it, idx) =>
            `<details class="sw-faq-item"${it?.defaultOpen ? ' open' : ''}><summary class="sw-faq-q">${escHtml(it?.q || `प्रश्न #${idx + 1}`)}</summary><div class="sw-faq-a">${escHtml(it?.a || '')}</div></details>`,
        )
        .join('')
      group.innerHTML = `<div class="sw-faq-head"><span>${escHtml(faqTitle)}</span>${shareBtnHtml}</div>${itemsHtml}`
      el.replaceWith(group)
    })

    doc.querySelectorAll('div[data-sw-keyinfo-box]').forEach((el) => {
      const title = el.getAttribute('data-title') || ''
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      const cols = (el.getAttribute('data-cols') || '3').replace(/[^2-4]/g, '') || '3'
      let items = []
      try {
        const parsed = JSON.parse(decodeUtf8B64(el.getAttribute('data-items-b64')) || '[]')
        if (Array.isArray(parsed)) items = parsed
      } catch {
        items = []
      }
      const sec = doc.createElement('section')
      const containerId = assignContainerId(el.getAttribute('id'), title || 'keyinfo', 'ki')
      const resolvedTitle = title || 'महत्वपूर्ण जानकारी'
      sec.className = `sw-keyinfo-card sw-card-theme-${theme}`
      sec.setAttribute('id', containerId)
      sec.setAttribute('data-container-title', resolvedTitle)
      const shareBtnHtml = buildContainerShareBtnHtml(containerId, resolvedTitle, 'is-on-dark')
      const head = `<div class="sw-keyinfo-head"><span>${escHtml(title)}</span>${shareBtnHtml}</div>`
      const grid = items
        .map(
          (it) =>
            `<div class="sw-keyinfo-cell${it?.highlight ? ' is-highlight' : ''}"><div class="sw-keyinfo-label">${escHtml(it?.label || '')}</div><div class="sw-keyinfo-val">${escHtml(it?.value || '—')}</div></div>`,
        )
        .join('')
      sec.innerHTML = `${head}<div class="sw-keyinfo-grid sw-ki-cols-${cols}">${grid}</div>`
      el.replaceWith(sec)
    })

    doc.querySelectorAll('div[data-sw-template-container]').forEach((el) => {
      const variant = el.getAttribute('data-variant') || 'quiz_action'
      const title = el.getAttribute('data-title') || ''
      const theme = (el.getAttribute('data-theme') || 'red').replace(/[^a-z0-9_-]/gi, '') || 'red'
      const playLabel = el.getAttribute('data-play-label') || (variant === 'chapter_action' ? 'सारांश' : 'Start')
      const playUrl = el.getAttribute('data-play-url') || '#'
      const cardEf = parseEffects({ effectsJson: decodeUtf8B64(el.getAttribute('data-effects-b64')) || '{}' })
      const cardEfCls = getEffectContainerClasses(cardEf)
      const playEf = parseEffects({ effectsJson: decodeUtf8B64(el.getAttribute('data-play-effects-b64')) || '{}' })
      const playEfCls = getEffectContainerClasses(playEf)
      const summaryHtml = decodeUtf8B64(el.getAttribute('data-summary-b64')) || ''
      const parseRow = (attr) => {
        try {
          const parsed = JSON.parse(decodeUtf8B64(el.getAttribute(attr)) || '[]')
          return Array.isArray(parsed) ? parsed : []
        } catch {
          return []
        }
      }
      const row1 = parseRow('data-row1-b64')
      const row2 = parseRow('data-row2-b64')
      const row3 = parseRow('data-row3-b64')
      const getActionIconSvg = (action) => {
        const base = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0" aria-hidden="true"'
        if (action === 'pdf_read' || action === 'quiz_oneliner') return `<svg ${base}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`
        if (action === 'pdf_download' || action === 'quiz_solved_pdf') return `<svg ${base}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`
        if (action === 'doc_popup') return `<svg ${base}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`
        if (action === 'quiz_play') return `<svg ${base}><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
        if (action === 'quiz_share') return `<svg ${base}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`
        if (action === 'quiz_bookmarks') return `<svg ${base}><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`
        if (action === 'quiz_leaderboard') return `<svg ${base}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`
        return ''
      }
      const inferChapterAction = (b) => {
        if (b?.action) return String(b.action).trim()
        if (variant !== 'chapter_action') return ''
        const id = String(b?.id || '')
        const label = String(b?.label || '').trim().toLowerCase()
        if (id === 'r1_1' || id === 'r1_2' || label.includes('पढ़ें') || label.includes('read')) return 'pdf_read'
        if (label.includes('डाउनलोड') || label.includes('download')) return 'pdf_download'
        if (id === 'r1_3' || id === 'r2_1' || id === 'r2_2' || id === 'r2_3' || label.includes('सारांश') || label.includes('कीवर्ड') || label.includes('शब्दावली') || label.includes('वन लाइनर')) {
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
      const renderBtnRow = (arr) =>
        arr.length > 0
          ? `<div class="sw-tpl-row">${arr
              .map((b) => {
                const action = inferChapterAction(b)
                const label = b?.label || ''
                const url = b?.url || '#'
                const bEf = parseEffects(b || {})
                const bEfCls = getEffectContainerClasses(bEf)
                const labelHtml = buildEffectInnerHtml(label, bEf)
                if (action === 'doc_popup' && url && url !== '#') {
                  return `<a class="sw-tpl-rect-btn${bEfCls ? ` ${bEfCls}` : ''}" href="${escHtml(url)}"${linkTargetAttrs(url)}>${getActionIconSvg('doc_popup')}<span>${labelHtml}</span></a>`
                }
                if (action === 'quiz_count') {
                  return `<div class="sw-tpl-rect-btn sw-tpl-stat-pill${bEfCls ? ` ${bEfCls}` : ''}"><span>${labelHtml}</span></div>`
                }
                if (action) {
                  const quizId = b?.quizId || ''
                  const fileName = b?.fileName || ''
                  const rawB64 = b?.rawHtml ? encodeUtf8B64(b.rawHtml) : ''
                  const hideIcon = variant === 'chapter_action' && action === 'pdf_read'
                  return `<button type="button" class="sw-tpl-rect-btn${bEfCls ? ` ${bEfCls}` : ''}" data-sw-tpl-action="${escHtml(action)}" data-title="${escHtml(b?.quizTitle || label)}" data-url="${escHtml(url)}" data-quiz-id="${escHtml(quizId)}"${fileName ? ` data-filename="${escHtml(fileName)}"` : ''}${rawB64 ? ` data-raw-html-b64="${rawB64}"` : ''}>${hideIcon ? '' : getActionIconSvg(action)}<span>${labelHtml}</span></button>`
                }
                return `<a class="sw-tpl-rect-btn${bEfCls ? ` ${bEfCls}` : ''}" href="${escHtml(url)}"${linkTargetAttrs(url)}>${labelHtml}</a>`
              })
              .join('')}</div>`
          : ''
      const summaryB64 = summaryHtml ? encodeUtf8B64(summaryHtml) : ''
      const linkedQuizId =
        row1.find((b) => b?.quizId)?.quizId ||
        row2.find((b) => b?.quizId)?.quizId ||
        row3.find((b) => b?.quizId)?.quizId ||
        ''
      const isStyled3dCard = variant === 'chapter_action' || variant === 'quiz_container'
      const topActionHtml =
        variant === 'chapter_action'
          ? playUrl && playUrl !== '#'
            ? `<a class="sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}" href="${escHtml(playUrl)}"${linkTargetAttrs(playUrl)}>${getActionIconSvg('doc_popup')}<span>${buildEffectInnerHtml(playLabel, playEf)}</span></a>`
            : `<button type="button" class="sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}" data-sw-tpl-action="doc_popup" data-title="${escHtml(playLabel)}"${summaryB64 ? ` data-raw-html-b64="${summaryB64}"` : ''}>${getActionIconSvg('doc_popup')}<span>${buildEffectInnerHtml(playLabel, playEf)}</span></button>`
          : variant === 'quiz_container'
            ? `<button type="button" class="sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}" data-sw-tpl-action="quiz_play" data-title="${escHtml(title || playLabel)}" data-url="${escHtml(playUrl)}" data-quiz-id="${escHtml(linkedQuizId)}">${buildEffectInnerHtml(`▶ ${playLabel}`, playEf)}</button>`
            : `<a class="sw-tpl-play-btn${playEfCls ? ` ${playEfCls}` : ''}" href="${escHtml(playUrl)}"${linkTargetAttrs(playUrl)}>${buildEffectInnerHtml(`▶ ${playLabel}`, playEf)}</a>`
      const sec = doc.createElement('section')
      const containerId = assignContainerId(el.getAttribute('id'), title, 'tpl')
      sec.className = `sw-tpl-card sw-tpl-theme-${theme}${isStyled3dCard ? ' sw-tpl-card-3d' : ''}${variant === 'quiz_container' ? ' sw-tpl-quiz-3d' : ''}${cardEfCls ? ` ${cardEfCls}` : ''}`
      sec.setAttribute('id', containerId)
      if (title) sec.setAttribute('data-container-title', title)
      const shareBtnHtml = buildContainerShareBtnHtml(containerId, title)
      sec.innerHTML = `<div class="sw-tpl-head"><div class="sw-tpl-title">${buildEffectInnerHtml(title, cardEf)}</div><div class="sw-tpl-head-actions">${topActionHtml}${shareBtnHtml}</div></div>${renderBtnRow(row1)}${renderBtnRow(row2)}${renderBtnRow(row3)}`
      el.replaceWith(sec)
    })

    Array.from(doc.querySelectorAll('div[data-sw-container-card]'))
      .reverse()
      .forEach((el) => {
        const title = el.getAttribute('data-title') || ''
        const subtitle = el.getAttribute('data-subtitle') || ''
        const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
        const cols = (el.getAttribute('data-cols') || '1').replace(/[^1-3]/g, '') || '1'
        const cardEf = parseEffects({
          effectsJson:
            decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
            el.getAttribute('data-effects') ||
            '{}',
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
        })
        const cardEfCls = getEffectContainerClasses(cardEf)
        const sec = doc.createElement('section')
        const containerId = assignContainerId(el.getAttribute('id'), title || subtitle, 'box')
        sec.className = `sw-container-card sw-card-theme-${theme}${cardEfCls ? ` ${cardEfCls}` : ''}`
        sec.setAttribute('id', containerId)
        if (title) sec.setAttribute('data-container-title', title)
        const cardShareBtnHtml = buildContainerShareBtnHtml(containerId, title || subtitle, 'is-on-dark')
        const headHtml =
          title || subtitle
            ? `<div class="sw-container-card-head"><div class="sw-container-card-head-main">${title ? `<span class="sw-container-card-title">${buildEffectInnerHtml(title, cardEf)}</span>` : ''}${subtitle ? `<span class="sw-container-card-subtitle">${escHtml(subtitle)}</span>` : ''}</div>${cardShareBtnHtml}</div>`
            : `<div class="sw-container-card-head is-minimal"><div class="sw-container-card-head-main" />${cardShareBtnHtml}</div>`

        if (el.children && el.children.length > 0) {
          sec.innerHTML = `${headHtml}<div class="sw-container-card-body sw-container-cols-${cols}">${el.innerHTML}</div>`
          el.replaceWith(sec)
          return
        }

        let items = []
        try {
          const itemsStr =
            decodeUtf8B64(el.getAttribute('data-items-b64')) ||
            el.getAttribute('data-items') ||
            '[]'
          const parsed = JSON.parse(itemsStr)
          if (Array.isArray(parsed)) items = parsed
        } catch {
          items = []
        }
        const bodyParts = items.map((item) => {
          if (!item || !item.kind) return ''
          if (item.kind === 'button') {
            const tone = (item.tone || 'primary').replace(/[^a-z0-9_-]/gi, '') || 'primary'
            const itemEf = parseEffects(item)
            const itemEfCls = getEffectContainerClasses(itemEf)
            const inner = buildEffectInnerHtml(item.label || 'बटन', itemEf)
            return `<a class="sw-inline-btn sw-inline-btn--${tone}${itemEfCls ? ` ${itemEfCls}` : ''}" href="${escHtml(item.url || '#')}"${linkTargetAttrs(item.url)}>${inner}</a>`
          }
          if (item.kind === 'quiz') {
            return `<a class="sw-inline-btn sw-inline-btn--emerald" href="${escHtml(item.url || '/quiz')}">❓ ${escHtml(item.label || 'क्विज शुरू करें')}</a>`
          }
          if (item.kind === 'date') {
            return `<div class="sw-container-date-box"><div class="sw-container-date-label">${escHtml(item.label || '')}</div><div class="sw-container-date-val">${escHtml(item.value || '')}</div>${item.sub ? `<div class="sw-container-date-sub">${escHtml(item.sub)}</div>` : ''}</div>`
          }
          if (item.kind === 'html') {
            const iTheme = (item.theme || theme || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
            const iDepth = String(item.gradientDepth ?? '0').replace(/[^0-9]/g, '') || '0'
            const iTitle = item.title || 'HTML'
            const itemEf = parseEffects(item)
            const itemEfCls = getEffectContainerClasses(itemEf)
            const inner = buildEffectInnerHtml(iTitle, itemEf)
            const { styleCss: itemBorderCss } = getButtonBorderProps(item.borderWidth || '', item.borderDark || '')
            return `<button type="button" class="sw-html-trigger-btn sw-card-theme-${iTheme} sw-grad-${iDepth}${itemEfCls ? ` ${itemEfCls}` : ''}"${itemBorderCss ? ` style="${escHtml(itemBorderCss)}"` : ''} data-sw-html-toggle="true" data-title="${escHtml(iTitle)}" data-raw-html-b64="${encodeUtf8B64(item.rawHtml || '')}">${inner}</button>`
          }
          if (item.kind === 'text') {
            return `<div class="sw-container-note">${escHtml(item.text || '')}</div>`
          }
          return ''
        })
        sec.innerHTML = `${headHtml}<div class="sw-container-card-grid sw-container-cols-${cols}">${bodyParts.join('')}</div>`
        el.replaceWith(sec)
      })

    return doc.body.innerHTML
  } catch {
    return html
  }
}

export function extractHeadingsAndInjectIds(html) {
  if (!html || typeof DOMParser === 'undefined') {
    return { html: html || '', headings: [] }
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const usedContainerIds = new Map()
    const assignContainerId = (explicitId, titleText, fallbackPrefix) => {
      const cleanExplicit = String(explicitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '')
      const base = cleanExplicit || `sw-c-${hashTitleToAsciiId(titleText || fallbackPrefix)}`
      const count = (usedContainerIds.get(base) || 0) + 1
      usedContainerIds.set(base, count)
      return count === 1 ? base : `${base}-${count}`
    }
    const buildContainerShareBtnHtml = (containerId, titleText, extraClass = '') => {
      const aria = titleText ? `${titleText} का लिंक कॉपी करें` : 'लिंक कॉपी करें'
      return `<button type="button" class="sw-container-share-btn${extraClass ? ` ${extraClass}` : ''}" data-sw-container-share="1" data-anchor-id="${escHtml(containerId)}" data-container-title="${escHtml(titleText || '')}" title="लिंक कॉपी करें" aria-label="${escHtml(aria)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    }
    const headings = []
    let seq = 1
    doc.querySelectorAll('h2, h3').forEach((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (!text) return
      let id = el.getAttribute('id')
      if (!id) {
        id = `sw-sec-${seq}`
        seq += 1
        el.setAttribute('id', id)
      }
      headings.push({
        id,
        text,
        level: el.tagName.toLowerCase(),
      })
    })
    return { html: doc.body.innerHTML, headings }
  } catch {
    return { html, headings: [] }
  }
}

const RENDERED_HTML_CACHE_LIMIT = 36
const renderedHtmlCache = new Map()

export function renderMathInHtml(rawHtml) {
  const safe = sanitizeBasicHtml(rawHtml)
  if (!safe) return ''
  ensureCountdownTicker()

  const cached = renderedHtmlCache.get(safe)
  if (cached !== undefined) {
    return cached
  }

  const hydrated = hydrateSwBlocksInHtml(safe)

  // First replace explicit block math $$...$$, avoiding already rendered KaTeX spans.
  const withDisplayMath = hydrated.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
    const cleanExpr = expr.replace(/<[^>]+>/g, '').trim()
    if (!cleanExpr) return ''
    return `<div class="katex-block">${renderLatexPreview(cleanExpr, true)}</div>`
  })

  // Then replace inline math $...$ when not preceded/followed by another $.
  const withInlineMath = withDisplayMath.replace(/(^|[^$])\$(?!\$)([^$\n<>]+?)\$(?!\$)/g, (_, prefix, expr) => {
    const cleanExpr = expr.trim()
    if (!cleanExpr) return prefix
    return `${prefix}${renderLatexPreview(cleanExpr, false)}`
  })

  const withLazyImages = withInlineMath.replace(/<img\b([^>]*)>/gi, (_full, attrs) => {
    let nextAttrs = attrs
    if (!/\bloading\s*=/i.test(nextAttrs)) nextAttrs = ` loading="lazy"${nextAttrs}`
    if (!/\bdecoding\s*=/i.test(nextAttrs)) nextAttrs = ` decoding="async"${nextAttrs}`
    return `<img${nextAttrs}>`
  })

  const finalHtml = injectDarkModeColors(withLazyImages)
  if (renderedHtmlCache.size >= RENDERED_HTML_CACHE_LIMIT) {
    const oldestKey = renderedHtmlCache.keys().next().value
    if (oldestKey !== undefined) renderedHtmlCache.delete(oldestKey)
  }
  renderedHtmlCache.set(safe, finalHtml)
  return finalHtml
}

export function formatExplanationText(text) {
  if (!text) return ''
  const str = String(text)
  if (/<(p|br|div|ul|ol|li)\b/i.test(str)) {
    return str
  }
  return str.replace(/\r\n/g, '\n').replace(/\n/g, '<br />')
}

export function adjustNarrowFloatedImages(container) {
  if (!container || typeof window === 'undefined') return () => {}
  if (typeof container.__swFloatCleanup === 'function') {
    container.__swFloatCleanup()
  }
  const hasSideText = (img, imgRect, side) => {
    if (typeof document === 'undefined' || !document.createTreeWalker) return true
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    let node = walker.nextNode()
    while (node) {
      if (node.nodeValue && node.nodeValue.trim() && !img.contains(node)) {
        try {
          range.selectNodeContents(node)
          const rects = range.getClientRects()
          for (let i = 0; i < rects.length; i++) {
            const r = rects[i]
            if (r.width <= 0 || r.height <= 0) continue
            const vOverlap = r.bottom > imgRect.top + 6 && r.top < imgRect.bottom - 6
            if (!vOverlap) continue
            if (side === 'right' && r.right <= imgRect.left + 8) return true
            if (side === 'left' && r.left >= imgRect.right - 8) return true
          }
        } catch {}
      }
      node = walker.nextNode()
    }
    return false
  }

  const getFloatTarget = (img) => {
    const wrapper = img.closest('.sw-img-node, figure')
    return wrapper && container.contains(wrapper) ? wrapper : img
  }

  const checkImages = () => {
    const imgs = container.querySelectorAll('img')
    const isMobileOrLandscape =
      window.innerWidth <= 960 ||
      Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
      (window.innerWidth > window.innerHeight && window.innerHeight <= 560)

    imgs.forEach((img) => {
      const target = getFloatTarget(img)
      if (target.dataset.clearedNarrowFloat === '1') {
        delete target.dataset.clearedNarrowFloat
        target.style.removeProperty('float')
        target.style.removeProperty('clear')
        target.style.removeProperty('display')
        target.style.removeProperty('margin-top')
        target.style.removeProperty('margin-bottom')
        target.style.removeProperty('margin-left')
        target.style.removeProperty('margin-right')
      }

      const computed = window.getComputedStyle(target)
      const activeFloat = computed.float || target.style?.float || 'none'
      if (activeFloat !== 'left' && activeFloat !== 'right') return

      const box = target.parentElement || container
      const containerW = container.clientWidth || box.clientWidth || 0
      const targetRect = target.getBoundingClientRect()
      const imgRect = img.getBoundingClientRect()
      const visualW = Math.max(targetRect.width || 0, imgRect.width || 0)
      const layoutW = Math.max(target.offsetWidth || 0, img.offsetWidth || 0, visualW)
      if (containerW <= 0 || layoutW <= 0) return

      const remaining = containerW - layoutW
      const coversMoreThanHalfContainer = layoutW > containerW * 0.5
      const coversMoreThanHalfScreen = visualW > window.innerWidth * 0.5
      const tooNarrowForText = isMobileOrLandscape
        ? coversMoreThanHalfContainer || coversMoreThanHalfScreen || remaining < containerW / 3
        : remaining < containerW / 3

      if (tooNarrowForText || !hasSideText(target, targetRect, activeFloat)) {
        target.dataset.clearedNarrowFloat = '1'
        target.style.setProperty('float', 'none', 'important')
        target.style.setProperty('clear', 'both', 'important')
        target.style.setProperty('display', 'block', 'important')
        target.style.setProperty('margin-top', '6px', 'important')
        target.style.setProperty('margin-bottom', '10px', 'important')
        target.style.setProperty('margin-left', 'auto', 'important')
        target.style.setProperty('margin-right', 'auto', 'important')
      }
    })
  }
  const imgs = Array.from(container.querySelectorAll('img'))
  if (imgs.length === 0) return () => {}

  checkImages()
  const loadHandlers = []
  imgs.forEach((img) => {
    if (!img.complete) {
      const onLoad = () => checkImages()
      img.addEventListener('load', onLoad, { once: true })
      loadHandlers.push([img, onLoad])
    }
  })
  let ro = null
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => checkImages())
    ro.observe(container)
  }
  window.addEventListener('resize', checkImages)
  window.addEventListener('orientationchange', checkImages)
  const cleanup = () => {
    loadHandlers.forEach(([img, fn]) => img.removeEventListener('load', fn))
    ro?.disconnect()
    window.removeEventListener('resize', checkImages)
    window.removeEventListener('orientationchange', checkImages)
    if (container.__swFloatCleanup === cleanup) {
      delete container.__swFloatCleanup
    }
  }
  container.__swFloatCleanup = cleanup
  return cleanup
}
