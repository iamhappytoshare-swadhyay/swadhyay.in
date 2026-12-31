// Shared animation & effect definitions for ActionButton and SwHtmlBlock

export const SW_EFFECT_DEFS = [
  {
    key: 'shimmer',
    styleKey: 'shimmerStyle',
    label: '✨ शिमर',
    title: 'शिमर (Shimmer)',
    defaultStyle: 'white',
    options: [
      { value: 'white', label: 'सफेद' },
      { value: 'gold', label: 'गोल्ड' },
      { value: 'cyan', label: 'सियान' },
      { value: 'rainbow', label: 'रेन्बो' },
      { value: 'fast', label: 'तेज़' },
    ],
  },
  {
    key: 'blinkDot',
    styleKey: 'blinkDotStyle',
    label: '🟢 डॉट',
    title: 'ब्लिंक डॉट (Blink Dot)',
    defaultStyle: 'green',
    options: [
      { value: 'green', label: 'हरा' },
      { value: 'red', label: 'लाल' },
      { value: 'amber', label: 'गोल्ड' },
      { value: 'cyan', label: 'सियान' },
      { value: 'ring', label: 'रिंग पल्स' },
    ],
  },
  {
    key: 'liveBadge',
    styleKey: 'liveBadgeStyle',
    label: 'Live बैज',
    title: 'Live बैज',
    defaultStyle: 'glass',
    options: [
      { value: 'glass', label: 'ग्लास' },
      { value: 'red', label: 'लाल LIVE' },
      { value: 'green', label: 'हरा NEW' },
      { value: 'amber', label: 'गोल्ड HOT' },
      { value: 'dark', label: 'डार्क' },
    ],
  },
  {
    key: 'eq',
    styleKey: 'eqStyle',
    label: '📊 इक्वलाइज़र',
    title: 'इक्वलाइज़र बार (Equalizer Bars)',
    defaultStyle: 'white',
    options: [
      { value: 'white', label: 'सफेद' },
      { value: 'green', label: 'हरा नियॉन' },
      { value: 'gold', label: 'गोल्डन' },
      { value: 'cyan', label: 'सियान' },
      { value: 'rainbow', label: 'रेन्बो' },
    ],
  },
  {
    key: 'glow',
    styleKey: 'glowStyle',
    label: '💠 ग्लो बॉर्डर',
    title: 'ग्लो बॉर्डर (Glow Border)',
    defaultStyle: 'cyan',
    options: [
      { value: 'cyan', label: 'सियान' },
      { value: 'gold', label: 'गोल्ड' },
      { value: 'emerald', label: 'हरा नियॉन' },
      { value: 'rose', label: 'रूबी' },
      { value: 'rainbow', label: 'रेन्बो' },
    ],
  },
  {
    key: 'smoothBg',
    styleKey: 'smoothBgStyle',
    label: '🎨 स्मूथ BG',
    title: 'स्मूथ बदलता बैकग्राउंड (Smoothly Changing Background)',
    defaultStyle: 'sunset',
    options: [
      { value: 'sunset', label: 'सूर्यास्त' },
      { value: 'ocean', label: 'ओशन' },
      { value: 'aurora', label: 'ऑरोरा' },
      { value: 'fire', label: 'फायर' },
      { value: 'neon', label: 'नियॉन' },
    ],
  },
  {
    key: 'shake',
    styleKey: 'shakeStyle',
    label: '📳 विगल',
    title: 'हिलता बटन (Shake / Wiggle)',
    defaultStyle: 'wiggle',
    options: [
      { value: 'wiggle', label: 'विगल' },
      { value: 'shake', label: 'हल्का शेक' },
      { value: 'tada', label: 'टाडा बाउंस' },
      { value: 'heartbeat', label: 'धड़कन' },
    ],
  },
  {
    key: 'countdown',
    styleKey: 'countdownStyle',
    label: '⏳ काउंटडाउन',
    title: 'काउंटडाउन टाइमर (Countdown Timer)',
    defaultStyle: '5m',
    options: [
      { value: '5m', label: '05:00 ग्लास' },
      { value: '15m-red', label: '15:00 लाल' },
      { value: '30m-gold', label: '30:00 गोल्ड' },
      { value: '60m-green', label: '60:00 हरा' },
      { value: '10m-dark', label: '10:00 डार्क' },
    ],
  },
  {
    key: 'gradText',
    styleKey: 'gradTextStyle',
    label: '🌈 रंग टेक्स्ट',
    title: 'रंग बदलता टेक्स्ट (Gradient Text)',
    defaultStyle: 'rainbow',
    options: [
      { value: 'rainbow', label: 'रेन्बो' },
      { value: 'gold', label: 'गोल्ड' },
      { value: 'cyan', label: 'सियान' },
      { value: 'fire', label: 'फायर' },
      { value: 'mint', label: 'मिंट' },
    ],
  },
  {
    key: 'floatIcon',
    styleKey: 'floatIconStyle',
    label: '🎈 फ्लोटिंग',
    title: 'तैरता आइकन (Floating / Bobbing)',
    defaultStyle: 'star',
    options: [
      { value: 'star', label: '✨ तारा' },
      { value: 'rocket', label: '🚀 रॉकेट' },
      { value: 'bell', label: '🔔 घंटी' },
      { value: 'spark', label: '⚡ बिजली' },
      { value: 'fire', label: '🔥 फ्लेम' },
    ],
  },
  {
    key: 'rotateIcon',
    styleKey: 'rotateIconStyle',
    label: '⚙️ रोटेट',
    title: 'घूमता आइकन (Rotating Icon)',
    defaultStyle: 'gear',
    options: [
      { value: 'gear', label: '⚙️ गियर' },
      { value: 'sun', label: '☀️ सूर्य' },
      { value: 'refresh', label: '🔄 चक्र' },
      { value: 'star', label: '✦ स्टार' },
      { value: 'disc', label: '💿 डिस्क' },
    ],
  },
  {
    key: 'dlArrow',
    styleKey: 'dlArrowStyle',
    label: '⬇️ डाउनलोड',
    title: 'डाउनलोड तीर (Animated Download Arrow)',
    defaultStyle: 'bounce',
    options: [
      { value: 'bounce', label: 'सफेद बाउंस' },
      { value: 'green', label: 'हरा तीर' },
      { value: 'gold', label: 'गोल्ड तीर' },
      { value: 'double', label: 'डबल तीर' },
      { value: 'cyan', label: 'सियान ग्लो' },
    ],
  },
]

const FLOAT_GLYPHS = {
  star: '✨',
  rocket: '🚀',
  bell: '🔔',
  spark: '⚡',
  fire: '🔥',
}

const ROTATE_GLYPHS = {
  gear: '⚙️',
  sun: '☀️',
  refresh: '🔄',
  star: '✦',
  disc: '💿',
}

const LIVE_BADGE_TEXT = {
  glass: 'LIVE',
  red: 'LIVE',
  green: 'NEW',
  amber: 'HOT',
  dark: 'LIVE',
}

const COUNTDOWN_META = {
  '5m': { seconds: 300, tone: 'glass', text: '05:00' },
  '15m-red': { seconds: 900, tone: 'red', text: '15:00' },
  '30m-gold': { seconds: 1800, tone: 'gold', text: '30:00' },
  '60m-green': { seconds: 3600, tone: 'green', text: '60:00' },
  '10m-dark': { seconds: 600, tone: 'dark', text: '10:00' },
}

export function getFloatGlyph(style) {
  return FLOAT_GLYPHS[style] || FLOAT_GLYPHS.star
}

export function getRotateGlyph(style) {
  return ROTATE_GLYPHS[style] || ROTATE_GLYPHS.gear
}

export function getLiveBadgeText(style) {
  return LIVE_BADGE_TEXT[style] || 'LIVE'
}

export function getCountdownMeta(style) {
  return COUNTDOWN_META[style] || COUNTDOWN_META['5m']
}

export function parseEffects(attrs = {}) {
  let parsed = {}
  if (attrs.effectsJson) {
    try {
      const obj = typeof attrs.effectsJson === 'string' ? JSON.parse(attrs.effectsJson) : attrs.effectsJson
      if (obj && typeof obj === 'object') parsed = obj
    } catch {
      parsed = {}
    }
  }
  const result = { ...parsed }
  for (const def of SW_EFFECT_DEFS) {
    if (attrs[def.key] !== undefined) {
      result[def.key] = Boolean(attrs[def.key] || result[def.key])
    }
    if (attrs[def.styleKey]) {
      result[def.styleKey] = attrs[def.styleKey]
    }
    if (!result[def.styleKey]) {
      result[def.styleKey] = def.defaultStyle
    }
  }
  return result
}

export function serializeEffects(effectsObj = {}) {
  const clean = {}
  for (const def of SW_EFFECT_DEFS) {
    if (effectsObj[def.key]) {
      clean[def.key] = true
      clean[def.styleKey] = effectsObj[def.styleKey] || def.defaultStyle
    }
  }
  return {
    effectsJson: JSON.stringify(clean),
    shimmer: Boolean(clean.shimmer),
    blinkDot: Boolean(clean.blinkDot),
    liveBadge: Boolean(clean.liveBadge),
  }
}

export function getEffectContainerClasses(effectsObj = {}) {
  const cls = []
  if (effectsObj.shimmer) {
    cls.push('is-shimmer', `sw-ef-shimmer-${effectsObj.shimmerStyle || 'white'}`)
  }
  if (effectsObj.glow) {
    cls.push('sw-ef-glow', `sw-ef-glow-${effectsObj.glowStyle || 'cyan'}`)
  }
  if (effectsObj.smoothBg) {
    cls.push('sw-ef-bg', `sw-ef-bg-${effectsObj.smoothBgStyle || 'sunset'}`)
  }
  if (effectsObj.shake) {
    cls.push('sw-ef-shake', `sw-ef-shake-${effectsObj.shakeStyle || 'wiggle'}`)
  }
  return cls.join(' ')
}

function escAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildEffectInnerHtml(labelText, effectsInput = {}) {
  const ef = parseEffects(effectsInput)
  const parts = []

  if (ef.blinkDot) {
    const style = String(ef.blinkDotStyle || 'green').replace(/[^a-z0-9_-]/gi, '')
    parts.push(`<span class="interactive-btn-live-dot sw-ef-dot-${style}" aria-hidden="true"></span>`)
  }
  if (ef.eq) {
    const style = String(ef.eqStyle || 'white').replace(/[^a-z0-9_-]/gi, '')
    parts.push(
      `<span class="sw-ef-eq sw-ef-eq-${style}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`,
    )
  }
  if (ef.rotateIcon) {
    const glyph = getRotateGlyph(ef.rotateIconStyle)
    parts.push(`<span class="sw-ef-rotate" aria-hidden="true">${glyph}</span>`)
  }
  if (ef.floatIcon) {
    const glyph = getFloatGlyph(ef.floatIconStyle)
    parts.push(`<span class="sw-ef-float" aria-hidden="true">${glyph}</span>`)
  }
  if (ef.dlArrow) {
    const style = String(ef.dlArrowStyle || 'bounce').replace(/[^a-z0-9_-]/gi, '')
    const glyph = style === 'double' ? '⏬' : '⬇'
    parts.push(`<span class="sw-ef-dlarrow sw-ef-dlarrow-${style}" aria-hidden="true">${glyph}</span>`)
  }

  if (ef.gradText) {
    const style = String(ef.gradTextStyle || 'rainbow').replace(/[^a-z0-9_-]/gi, '')
    parts.push(`<span class="sw-ef-gradtext sw-ef-gradtext-${style}">${escAttr(labelText)}</span>`)
  } else {
    parts.push(`<span>${escAttr(labelText)}</span>`)
  }

  if (ef.countdown) {
    const meta = getCountdownMeta(ef.countdownStyle)
    parts.push(
      `<span class="sw-ef-countdown sw-ef-cd-${meta.tone}" data-sw-countdown="${meta.seconds}">${meta.text}</span>`,
    )
  }
  if (ef.liveBadge) {
    const style = String(ef.liveBadgeStyle || 'glass').replace(/[^a-z0-9_-]/gi, '')
    parts.push(
      `<span class="interactive-btn-live-pill sw-ef-live-${style}">${getLiveBadgeText(style)}</span>`,
    )
  }

  return parts.join('')
}

let cdIntervalId = null
export function ensureCountdownTicker() {
  if (typeof window === 'undefined' || cdIntervalId !== null) return
  cdIntervalId = window.setInterval(() => {
    const els = document.querySelectorAll('[data-sw-countdown]')
    if (!els.length) return
    const now = Date.now()
    els.forEach((el) => {
      const total = Number(el.getAttribute('data-sw-countdown') || 300)
      let end = Number(el.getAttribute('data-sw-cd-end') || 0)
      if (!end || end <= now) {
        end = now + total * 1000
        el.setAttribute('data-sw-cd-end', String(end))
      }
      const rem = Math.max(0, Math.floor((end - now) / 1000))
      const hrs = Math.floor(rem / 3600)
      const mins = Math.floor((rem % 3600) / 60)
      const secs = rem % 60
      const pad = (n) => String(n).padStart(2, '0')
      el.textContent = hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`
    })
  }, 1000)
}

export function hasMeaningfulHtml(html) {
  if (!html) return false
  const s = String(html)
  if (/data-sw-|data-action-button|data-video-embed|data-jump-break|<(?:img|iframe|video|audio|svg|table|hr)\b/i.test(s)) {
    return true
  }
  return Boolean(s.replace(/<[^>]+>/g, '').trim())
}

export const SW_BORDER_WIDTHS = [
  { value: '', label: 'बॉर्डर: सामान्य' },
  { value: '0', label: 'बॉर्डर: नहीं (0px)' },
  { value: '1', label: 'बॉर्डर: 1px' },
  { value: '2', label: 'बॉर्डर: 2px' },
  { value: '3', label: 'बॉर्डर: 3px' },
  { value: '4', label: 'बॉर्डर: 4px' },
]

export const SW_BORDER_DARKNESS = [
  { value: '', label: 'बॉर्डर रंग: डिफ़ॉल्ट' },
  { value: 'white', label: 'बॉर्डर: व्हाइट (White)' },
  { value: '30', label: 'थीम डार्क: 30%' },
  { value: '60', label: 'थीम डार्क: 60%' },
  { value: '85', label: 'थीम डार्क: 85%' },
  { value: '100', label: 'थीम डार्क: 100%' },
]

export function getButtonBorderProps(borderWidth = '', borderDark = '') {
  const bw = String(borderWidth ?? '').trim()
  const bd = String(borderDark ?? '').trim()
  if (!bw && !bd) return { styleObj: {}, styleCss: '' }
  if (bw === '0') {
    return {
      styleObj: { borderWidth: '0px', borderStyle: 'none' },
      styleCss: 'border-width: 0px; border-style: none;',
    }
  }
  const resolvedW = ['1', '2', '3', '4'].includes(bw) ? `${bw}px` : bd ? '2px' : ''
  const colorMap = {
    white: 'rgba(255, 255, 255, 0.92)',
    30: 'color-mix(in srgb, var(--sw-card-bdr, #3b82f6) 70%, #000000)',
    60: 'color-mix(in srgb, var(--sw-card-bdr, #3b82f6) 45%, #000000)',
    85: 'color-mix(in srgb, var(--sw-card-bdr, #3b82f6) 24%, #000000)',
    100: 'color-mix(in srgb, var(--sw-card-bdr, #3b82f6) 12%, #000000)',
  }
  const resolvedColor = colorMap[bd] || ''
  const styleObj = {}
  const cssParts = []
  if (resolvedW) {
    styleObj.borderWidth = resolvedW
    styleObj.borderStyle = 'solid'
    cssParts.push(`border-width: ${resolvedW}; border-style: solid;`)
    if (!resolvedColor) {
      styleObj.borderColor = 'var(--sw-card-bdr, #3b82f6)'
      cssParts.push('border-color: var(--sw-card-bdr, #3b82f6);')
    }
  }
  if (resolvedColor) {
    styleObj.borderColor = resolvedColor
    cssParts.push(`border-color: ${resolvedColor};`)
  }
  return { styleObj, styleCss: cssParts.join(' ') }
}
