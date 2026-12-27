import katex from 'katex'
import 'katex/dist/katex.min.css'
import { decodeUtf8B64, encodeUtf8B64 } from './swCodec.js'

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
    return '#e2e8f0'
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
      const colorMatch = styleBody.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)
      if (!colorMatch) return full
      const bright = brightenForDarkMode(colorMatch[1])
      if (!bright) return full
      const trimmed = styleBody.trim()
      const sep = trimmed && !trimmed.endsWith(';') ? '; ' : ' '
      return `style=${quote}${trimmed}${sep}--dark-fg: ${bright};${quote}`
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

function buildEffectInnerHtml(labelText, { blinkDot = false, liveBadge = false } = {}) {
  const dotHtml = blinkDot ? '<span class="interactive-btn-live-dot" aria-hidden="true"></span>' : ''
  const pillHtml = liveBadge ? '<span class="interactive-btn-live-pill">LIVE</span>' : ''
  return `${dotHtml}${escHtml(labelText)}${pillHtml}`
}

function hydrateSwBlocksInHtml(html) {
  if (!html || (typeof DOMParser === 'undefined')) return html
  if (!html.includes('data-sw-html-block') && !html.includes('data-sw-container-card')) return html
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')

    doc.querySelectorAll('div[data-sw-html-block]').forEach((el) => {
      const title = el.getAttribute('data-title') || ''
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
      const rawB64 = el.getAttribute('data-raw-html-b64') || ''
      const rawHtml = rawB64 ? decodeUtf8B64(rawB64) : (el.getAttribute('data-raw-html') || '')
      const shimmer = el.getAttribute('data-shimmer') === 'true'
      const blinkDot = el.getAttribute('data-blink-dot') === 'true'
      const liveBadge = el.getAttribute('data-live-badge') === 'true'
      const wrap = doc.createElement('div')
      wrap.className = 'sw-html-trigger-wrap'
      const btn = doc.createElement('button')
      btn.type = 'button'
      btn.className = `sw-html-trigger-btn sw-card-theme-${theme}${shimmer ? ' is-shimmer' : ''}`
      btn.setAttribute('data-sw-html-toggle', 'true')
      btn.setAttribute('data-title', title || 'HTML')
      btn.setAttribute('data-raw-html-b64', rawB64 || encodeUtf8B64(rawHtml))
      btn.innerHTML = buildEffectInnerHtml(title || 'HTML', { blinkDot, liveBadge })
      wrap.appendChild(btn)
      el.replaceWith(wrap)
    })

    doc.querySelectorAll('div[data-sw-container-card]').forEach((el) => {
      const title = el.getAttribute('data-title') || ''
      const theme = (el.getAttribute('data-theme') || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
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
      const sec = doc.createElement('section')
      sec.className = `sw-container-card sw-card-theme-${theme}`
      const headHtml = title
        ? `<div class="sw-container-card-head"><span class="sw-container-card-title">${escHtml(title)}</span></div>`
        : ''
      const bodyParts = items.map((item) => {
        if (!item || !item.kind) return ''
        if (item.kind === 'button') {
          const tone = (item.tone || 'primary').replace(/[^a-z0-9_-]/gi, '') || 'primary'
          const shimmerCls = item.shimmer ? ' is-shimmer' : ''
          const inner = buildEffectInnerHtml(item.label || 'बटन', {
            blinkDot: Boolean(item.blinkDot),
            liveBadge: Boolean(item.liveBadge),
          })
          return `<a class="sw-inline-btn sw-inline-btn--${tone}${shimmerCls}" href="${escHtml(item.url || '#')}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        }
        if (item.kind === 'quiz') {
          return `<a class="sw-inline-btn sw-inline-btn--emerald" href="${escHtml(item.url || '/quiz')}">❓ ${escHtml(item.label || 'क्विज शुरू करें')}</a>`
        }
        if (item.kind === 'date') {
          return `<div class="sw-container-date-box"><div class="sw-container-date-label">${escHtml(item.label || '')}</div><div class="sw-container-date-val">${escHtml(item.value || '')}</div>${item.sub ? `<div class="sw-container-date-sub">${escHtml(item.sub)}</div>` : ''}</div>`
        }
        if (item.kind === 'html') {
          const iTheme = (item.theme || theme || 'royal').replace(/[^a-z0-9_-]/gi, '') || 'royal'
          const iTitle = item.title || 'HTML'
          const shimmerCls = item.shimmer ? ' is-shimmer' : ''
          const inner = buildEffectInnerHtml(iTitle, {
            blinkDot: Boolean(item.blinkDot),
            liveBadge: Boolean(item.liveBadge),
          })
          return `<button type="button" class="sw-html-trigger-btn sw-card-theme-${iTheme}${shimmerCls}" data-sw-html-toggle="true" data-title="${escHtml(iTitle)}" data-raw-html-b64="${encodeUtf8B64(item.rawHtml || '')}">${inner}</button>`
        }
        if (item.kind === 'text') {
          return `<div class="sw-container-note">${escHtml(item.text || '')}</div>`
        }
        return ''
      })
      sec.innerHTML = `${headHtml}<div class="sw-container-card-grid">${bodyParts.join('')}</div>`
      el.replaceWith(sec)
    })

    return doc.body.innerHTML
  } catch {
    return html
  }
}

export function renderMathInHtml(rawHtml) {
  const safe = sanitizeBasicHtml(rawHtml)
  if (!safe) return ''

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

  return injectDarkModeColors(withInlineMath)
}

export function formatExplanationText(text) {
  if (!text) return ''
  const str = String(text)
  if (/<(p|br|div|ul|ol|li)\b/i.test(str)) {
    return str
  }
  return str.replace(/\r\n/g, '\n').replace(/\n/g, '<br />')
}
