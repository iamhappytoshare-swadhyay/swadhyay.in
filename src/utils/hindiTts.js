// Natural Hindi Text-to-Speech utility
// Primary: Studio Neural TTS via Cloudflare Worker (/api/public/tts) with R2 caching,
//          single-element mobile audio unlock, prefetching, live speed control, and word timings.
// Fallback: Browser Web Speech API if offline or API unavailable.

import { WORKER_API_URL } from '../config/constants.js'

const activeUtterances = new Set()
let sharedAudioEl = null
let activeAudioEl = null
let activeAudioUrl = null
let activeSpeechController = null
let wakeLockSentinel = null
let wakeLockWanted = false
const prefetchedAudioData = new Map()
const inFlightAudioFetches = new Map()

async function acquireWakeLock() {
  wakeLockWanted = true
  if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
  if (wakeLockSentinel && !wakeLockSentinel.released) return
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen')
    wakeLockSentinel.addEventListener?.('release', () => {
      wakeLockSentinel = null
    })
  } catch {
    // Ignore wake lock rejection (e.g. low battery / unsupported)
  }
}

function releaseWakeLock() {
  wakeLockWanted = false
  if (wakeLockSentinel) {
    const s = wakeLockSentinel
    wakeLockSentinel = null
    try {
      void s.release().catch(() => {})
    } catch {}
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeLockWanted) {
      void acquireWakeLock()
    }
  })
}

export const TTS_VOICE_PRESETS = [
  {
    id: 'female_1',
    gender: 'female',
    label: 'स्वरा (महिला 1)',
    subLabel: 'प्राकृतिक व स्पष्ट',
    neuralVoice: 'hi-IN-SwaraNeural',
    nameHints: /swara|google/i,
    defaultPitch: 1.0,
    fallbackPitch: 1.02,
  },
  {
    id: 'female_2',
    gender: 'female',
    label: 'एम्मा (महिला 2)',
    subLabel: 'सौम्य व मधुर',
    neuralVoice: 'en-US-EmmaMultilingualNeural',
    nameHints: /emma|kalpana|neerja|lekha/i,
    defaultPitch: 1.04,
    fallbackPitch: 1.12,
  },
  {
    id: 'male_1',
    gender: 'male',
    label: 'मधुर (पुरुष 1)',
    subLabel: 'गंभीर व स्पष्ट',
    neuralVoice: 'hi-IN-MadhurNeural',
    nameHints: /madhur|prabhat|ravi/i,
    defaultPitch: 0.98,
    fallbackPitch: 0.84,
  },
  {
    id: 'male_2',
    gender: 'male',
    label: 'ब्रायन (पुरुष 2)',
    subLabel: 'संतुलित व तेज़',
    neuralVoice: 'en-US-BrianMultilingualNeural',
    nameHints: /brian|hemant|aarav/i,
    defaultPitch: 0.95,
    fallbackPitch: 0.78,
  },
]

export const DEFAULT_TTS_SETTINGS = {
  voiceId: 'female_1',
  rate: 1.0,
}

const TTS_SETTINGS_STORAGE_KEY = 'swadhyay_oneliner_tts_settings'

export function loadTtsSettings() {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_TTS_SETTINGS }
    const raw = localStorage.getItem(TTS_SETTINGS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_TTS_SETTINGS }
    const parsed = JSON.parse(raw)
    const validVoice = TTS_VOICE_PRESETS.some((v) => v.id === parsed?.voiceId)
      ? parsed.voiceId
      : DEFAULT_TTS_SETTINGS.voiceId
    const parsedRate = Number(parsed?.rate)
    const validRate =
      Number.isFinite(parsedRate) && parsedRate >= 0.6 && parsedRate <= 1.6
        ? parsedRate
        : DEFAULT_TTS_SETTINGS.rate
    return { voiceId: validVoice, rate: validRate }
  } catch {
    return { ...DEFAULT_TTS_SETTINGS }
  }
}

export function saveTtsSettings(settings) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(TTS_SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage errors
  }
}

const ROMAN_NUMERAL_HINDI = {
  i: 'एक',
  ii: 'दो',
  iii: 'तीन',
  iv: 'चार',
  v: 'पाँच',
  vi: 'छह',
  vii: 'सात',
  viii: 'आठ',
  ix: 'नौ',
  x: 'दस',
  xi: 'ग्यारह',
  xii: 'बारह',
  xiii: 'तेरह',
  xiv: 'चौदह',
  xv: 'पंद्रह',
  xvi: 'सोलह',
  xvii: 'सत्रह',
  xviii: 'अठारह',
  xix: 'उन्नीस',
  xx: 'बीस',
  xxi: 'इक्कीस',
  xxii: 'बाईस',
  xxiii: 'तेईस',
  xxiv: 'चौबीस',
  xxv: 'पच्चीस',
  xxvi: 'छब्बीस',
  xxvii: 'सत्ताईस',
  xxviii: 'अट्ठाईस',
  xxix: 'उनतीस',
  xxx: 'तीस',
}

const HINDI_WORD_TO_ROMAN = Object.fromEntries(
  Object.entries(ROMAN_NUMERAL_HINDI).map(([rom, word]) => [word, rom]),
)

const HINDI_NUM_0_TO_99 = [
  '', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सतासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
]

function yearToHindiWords(rawNum) {
  const num = Number(rawNum)
  if (!Number.isInteger(num) || num <= 0 || num > 9999) return String(rawNum)
  if (num < 100) return HINDI_NUM_0_TO_99[num]
  if (num < 1000) {
    const h = Math.floor(num / 100)
    const r = num % 100
    return `${HINDI_NUM_0_TO_99[h]} सौ${r ? ` ${HINDI_NUM_0_TO_99[r]}` : ''}`
  }
  if (num < 1100) {
    const r = num % 100
    return `एक हजार${r ? ` ${HINDI_NUM_0_TO_99[r]}` : ''}`
  }
  if (num < 2000) {
    const h = Math.floor(num / 100)
    const r = num % 100
    return `${HINDI_NUM_0_TO_99[h]} सौ${r ? ` ${HINDI_NUM_0_TO_99[r]}` : ''}`
  }
  const t = Math.floor(num / 1000)
  const r = num % 1000
  if (r === 0) return `${HINDI_NUM_0_TO_99[t]} हजार`
  if (r < 100) return `${HINDI_NUM_0_TO_99[t]} हजार ${HINDI_NUM_0_TO_99[r]}`
  const h = Math.floor(r / 100)
  const rem = r % 100
  return `${HINDI_NUM_0_TO_99[t]} हजार ${HINDI_NUM_0_TO_99[h]} सौ${rem ? ` ${HINDI_NUM_0_TO_99[rem]}` : ''}`
}

/**
 * Strip HTML tags, entities, markdown symbols, and LaTeX markup into clean speakable Hindi text.
 */
export function cleanTextForSpeech(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/<br\s*\/?>/gi, '। ')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '। ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, ' और ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$]+)\$/g, ' $1 ')
    .replace(/\\\(|\\\)|\\\[|\\\]/g, ' ')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 बटा $2')
    .replace(/\\sqrt\{([^}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}•●▪▫→←↑↓★☆✓✔✕✖#*_|~`]/g, ' ')
    .replace(/\.{2,}|…+/g, ', ')
    .replace(/(\d{1,4})\s*(?:[-–—]|से)\s*(\d{1,4})\s*ई\.\s*पू\./g, (_, y1, y2) => `${yearToHindiWords(y1)} से ${yearToHindiWords(y2)} ईसा पूर्व `)
    .replace(/(\d{1,4})\s*ई\.\s*पू\./g, (_, y) => `${yearToHindiWords(y)} ईसा पूर्व `)
    .replace(/(\d{1,4})\s*(?:[-–—]|से)\s*(\d{1,4})\s*ई\.(?=\s|$|[),।?!:;\]])/g, (_, y1, y2) => `${yearToHindiWords(y1)} से ${yearToHindiWords(y2)} ईस्वी `)
    .replace(/(\d{1,4})\s*ई\.(?=\s|$|[),।?!:;\]])/g, (_, y) => `${yearToHindiWords(y)} ईस्वी `)
    .replace(/--+|—+|–+/g, ', ')
    .replace(/%/g, ' प्रतिशत ')
    .replace(/°\s*C\b/gi, ' डिग्री सेल्सियस ')
    .replace(/°\s*F\b/gi, ' डिग्री फ़ारेनहाइट ')
    .replace(/°/g, ' डिग्री ')
    .replace(/(^|[\s(\[])उ\.\s*प्र\.?(?=\s|$|[),।?!:;\]])/g, '$1उत्तर प्रदेश ')
    .replace(/(^|[\s(\[])म\.\s*प्र\.?(?=\s|$|[),।?!:;\]])/g, '$1मध्य प्रदेश ')
    .replace(/(^|[\s(\[])हि\.\s*प्र\.?(?=\s|$|[),।?!:;\]])/g, '$1हिमाचल प्रदेश ')
    .replace(/(^|[\s(\[])आं\.\s*प्र\.?(?=\s|$|[),।?!:;\]])/g, '$1आंध्र प्रदेश ')
    .replace(/(^|[\s(\[])अ\.\s*प्र\.?(?=\s|$|[),।?!:;\]])/g, '$1अरुणाचल प्रदेश ')
    .replace(/(^|[\s(\[])छ\.\s*ग\.?(?=\s|$|[),।?!:;\]])/g, '$1छत्तीसगढ़ ')
    .replace(/(^|[\s(\[])सं\.\s*रा\.\s*अ\.?(?=\s|$|[),।?!:;\]])/g, '$1संयुक्त राज्य अमेरिका ')
    .replace(/(^|[\s(\[])अनु\.(?=\s|\d)/g, '$1अनुच्छेद ')
    .replace(/(^|[\s(\[])उदा\.(?=\s|$|[),।?!:;\]])/g, '$1उदाहरण ')
    .replace(/(^|[\s(\[])पृ\.(?=\s|\d)/g, '$1पृष्ठ ')
    .replace(/(^|[\s(\[])लग\.(?=\s|\d)/g, '$1लगभग ')
    .replace(/(^|[\s(\[])डॉ\.\s*/g, '$1डॉक्टर ')
    .replace(/(^|[\s(\[])प्रो\.\s*/g, '$1प्रोफेसर ')
    .replace(/(^|[\s(\[])पं\.\s*/g, '$1पंडित ')
    .replace(/(^|[\s(\[])स्व\.\s*/g, '$1स्वर्गीय ')
    .replace(/(^|[\s(\[])इं\.\s*/g, '$1इंजीनियर ')
    .replace(/(^|[\s(\[])मो\.\s*/g, '$1मोहम्मद ')
    .replace(/(^|[\s(\[])मु\.\s*/g, '$1मुहम्मद ')
    .replace(/(^|[\s(\[])चौ\.\s*/g, '$1चौधरी ')
    .replace(/(^|[\s(\[])ठा\.\s*/g, '$1ठाकुर ')
    .replace(/(^|[\s(\[])आचा\.\s*/g, '$1आचार्य ')
    .replace(/(^|[\s(\[])मा\.\s*/g, '$1माननीय ')
    .replace(/(^|[\s(\[])कै\.\s*/g, '$1कैप्टन ')
    .replace(/(^|[\s(\[])मे\.\s*/g, '$1मेजर ')
    .replace(/(^|[\s(\[])ले\.\s*/g, '$1लेफ्टिनेंट ')
    .replace(/(^|[\s(\[])श्री\.\s*/g, '$1श्री ')
    .replace(/(^|[\s(\[])श्रीमती\.\s*/g, '$1श्रीमती ')
    .replace(/(^|[\s(\[])दि\.\s*(?=\d)/g, '$1दिनांक ')
    .replace(/(^|[\s(\[])वि\.\s*सं\.\s*/g, '$1विक्रम संवत् ')
    .replace(/(^|[\s(\[])श\.\s*सं\.\s*/g, '$1शक संवत् ')
    .replace(/(\d+)\s*कि\.?\s*ग्रा\.?(?=\s|$|[),।?!:;\]])/g, '$1 किलोग्राम ')
    .replace(/(\d+)\s*ग्रा\.?(?=\s|$|[),।?!:;\]])/g, '$1 ग्राम ')
    .replace(/(\d+)\s*मि\.?\s*ली\.?(?=\s|$|[),।?!:;\]])/g, '$1 मिलीलीटर ')
    .replace(/(\d+)\s*ली\.?(?=\s|$|[),।?!:;\]])/g, '$1 लीटर ')
    .replace(/(\d+)\s*कि\.?\s*मी\.?(?=\s|$|[),।?!:;\]])/g, '$1 किलोमीटर ')
    .replace(/(\d+)\s*से\.?\s*मी\.?(?=\s|$|[),।?!:;\]])/g, '$1 सेंटीमीटर ')
    .replace(/(\d+)\s*मी\.?(?=\s|$|[),।?!:;\]])/g, '$1 मीटर ')
    .replace(/(^|[\s\d(\[,/\-–—])ई\.\s*पू\./g, '$1ईसा पूर्व ')
    .replace(/(^|[\s\d(\[,/\-–—])ई\.(?=\s|$|[),।?!:;\]])/g, '$1ईस्वी ')
    .replace(
      /\(\s*(xxx|xxix|xxviii|xxvii|xxvi|xxv|xxiv|xxiii|xxii|xxi|xx|xix|xviii|xvii|xvi|xv|xiv|xiii|xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)\s*\)/gi,
      (_, rom) => {
        const w = ROMAN_NUMERAL_HINDI[String(rom).toLowerCase()]
        return w ? ` ${w}, ` : ` ${rom} `
      },
    )
    .replace(/\s*\/\s*/g, ' या ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildItemSpeechText(item, idx, showExplanation, lang) {
  const qText = cleanTextForSpeech(item?.question)
  const aText = cleanTextForSpeech(item?.answer)
  const expText = showExplanation ? cleanTextForSpeech(item?.explanation) : ''
  if (!qText && !aText) return { text: '', useHindi: lang !== 'en' }

  const combined = `${qText} ${aText} ${expText}`
  const hasDevanagari = /[\u0900-\u097F]/.test(combined)
  const useHindi = lang !== 'en' || hasDevanagari
  const text = useHindi
    ? `प्रश्न ${idx + 1}। ${qText}। उत्तर: ${aText}।${expText ? ` व्याख्या: ${expText}।` : ''}`
    : `Question ${idx + 1}. ${qText}. Answer: ${aText}.${expText ? ` Explanation: ${expText}.` : ''}`
  return { text, useHindi }
}

function scoreVoice(voice, preferHindi, preset) {
  const name = String(voice?.name || '').toLowerCase()
  const lang = String(voice?.lang || '').toLowerCase()
  let score = 0

  if (preferHindi) {
    if (lang === 'hi-in') score += 120
    else if (lang.startsWith('hi')) score += 100
    else if (lang.endsWith('-in')) score += 20
    else return -1
  } else {
    if (lang === 'en-in') score += 120
    else if (lang.startsWith('en')) score += 90
    else if (lang.startsWith('hi')) score += 40
    else return -1
  }

  if (/natural|neural|online/i.test(name)) score += 90
  if (preset?.nameHints && preset.nameHints.test(name)) score += 140
  if (preset?.gender === 'male' && /madhur|hemant|prabhat|ravi|\bmale\b/i.test(name)) score += 80
  if (preset?.gender === 'female' && /swara|kalpana|neerja|lekha|aditi|\bfemale\b/i.test(name)) score += 80
  if (/google/i.test(name)) score += 55
  if (voice.localService === false) score += 20

  return score
}

export function pickBestSpeechVoice(voices, preferHindi = true, voicePresetId = 'female_1') {
  if (!Array.isArray(voices) || voices.length === 0) return { voice: null, pitch: 1.0 }
  const preset =
    TTS_VOICE_PRESETS.find((p) => p.id === voicePresetId) || TTS_VOICE_PRESETS[0]

  let best = null
  let bestScore = -1
  for (const voice of voices) {
    const s = scoreVoice(voice, preferHindi, preset)
    if (s > bestScore) {
      bestScore = s
      best = voice
    }
  }

  const bestName = String(best?.name || '').toLowerCase()
  const isNativeGenderMatch =
    preset.gender === 'male'
      ? /madhur|hemant|prabhat|ravi|\bmale\b/i.test(bestName)
      : /swara|kalpana|neerja|lekha|aditi|heera|\bfemale\b/i.test(bestName)

  const pitch = isNativeGenderMatch ? preset.defaultPitch : preset.fallbackPitch
  return { voice: best, pitch }
}

function loadVoicesAsync(timeoutMs = 350) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([])
  }
  const synth = window.speechSynthesis
  const existing = synth.getVoices()
  if (existing && existing.length > 0) {
    return Promise.resolve(existing)
  }
  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      synth.removeEventListener?.('voiceschanged', onVoicesChanged)
      resolve(synth.getVoices() || [])
    }
    const onVoicesChanged = () => finish()
    synth.addEventListener?.('voiceschanged', onVoicesChanged)
    setTimeout(finish, timeoutMs)
  })
}

function splitIntoChunks(text, maxLen = 260) {
  const cleaned = String(text || '').trim()
  if (!cleaned) return []
  if (cleaned.length <= maxLen) return [cleaned]

  const sentences = (cleaned.match(/[^।.?!]+[।.?!]*(?:\s+|$)/g) || [cleaned])
    .map((s) => s.trim())
    .filter(Boolean)
  const chunks = []
  let current = ''
  for (const s of sentences) {
    if (!s) continue
    if (s.length > maxLen) {
      if (current.trim()) {
        chunks.push(current.trim())
        current = ''
      }
      // Hard-split overly long sentence at word boundaries
      const words = s.split(/\s+/)
      let sub = ''
      for (const w of words) {
        if (sub && sub.length + 1 + w.length > maxLen) {
          chunks.push(sub.trim())
          sub = w
        } else {
          sub = sub ? `${sub} ${w}` : w
        }
      }
      if (sub.trim()) chunks.push(sub.trim())
      continue
    }
    if (current && current.length + 1 + s.length > maxLen) {
      chunks.push(current.trim())
      current = s
    } else {
      current = current ? `${current} ${s}` : s
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

function base64ToBlob(b64, mime = 'audio/mpeg') {
  const bin = atob(b64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i += 1) {
    bytes[i] = bin.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

async function fetchStudioAudioData(text, voiceId, signal) {
  if (!WORKER_API_URL || !text) throw new Error('No TTS API')
  const cacheKey = `${voiceId}::${text}`
  if (prefetchedAudioData.has(cacheKey)) {
    return prefetchedAudioData.get(cacheKey)
  }
  if (inFlightAudioFetches.has(cacheKey)) {
    return inFlightAudioFetches.get(cacheKey)
  }
  const promise = (async () => {
    const resp = await fetch(`${WORKER_API_URL}/api/public/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceId, text, format: 'json' }),
      signal,
    })
    if (!resp.ok) {
      throw new Error(`TTS HTTP ${resp.status}`)
    }
    const data = await resp.json()
    if (!data?.audioBase64) throw new Error('Empty TTS audio')
    const entry = {
      blob: base64ToBlob(data.audioBase64, 'audio/mpeg'),
      words: Array.isArray(data.words) ? data.words : [],
    }
    if (prefetchedAudioData.size > 50) {
      const firstKey = prefetchedAudioData.keys().next().value
      if (firstKey) prefetchedAudioData.delete(firstKey)
    }
    prefetchedAudioData.set(cacheKey, entry)
    return entry
  })()

  inFlightAudioFetches.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inFlightAudioFetches.delete(cacheKey)
  }
}

/**
 * Unlock a single shared HTMLAudioElement synchronously during a user gesture
 * so mobile browsers (iOS Safari / Android Chrome) allow subsequent async audio chunks.
 */
function ensureUnlockedAudioElement() {
  if (typeof Audio === 'undefined') return null
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio()
    sharedAudioEl.preload = 'auto'
  }
  return sharedAudioEl
}

/**
 * Create a lightweight, non-invasive word highlighter using CSS Custom Highlight API.
 * Never mutates DOM or breaks KaTeX math.
 */
export function createWordHighlighter(containerEl, allChunks = null) {
  const canHighlight =
    typeof window !== 'undefined' &&
    typeof CSS !== 'undefined' &&
    CSS.highlights &&
    typeof Highlight !== 'undefined'

  if (!canHighlight || !containerEl) {
    return { highlightWord: () => null, seekToChunk: () => null, seekToText: () => null, clear: () => {} }
  }

  const tokens = []
  const walker = document.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT
      const parent = node.parentElement
      if (
        parent &&
        parent.closest(
          '.katex-mathml, script, style, .post-comments-section, .article-meta, .article-tags, .article-head-actions, .tts-floating-bar',
        )
      ) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let n
  while ((n = walker.nextNode())) {
    const str = n.nodeValue
    const re = /[^\s।.,?!:;()[\]{}"'“”‘’\-—–/]+/g
    let m
    while ((m = re.exec(str)) !== null) {
      tokens.push({
        node: n,
        start: m.index,
        end: m.index + m[0].length,
        norm: m[0].toLowerCase(),
      })
    }
  }

  const tokenMatches = (domNorm, spokenNorm) => {
    if (!domNorm || !spokenNorm) return false
    if (domNorm === spokenNorm) return true
    if (spokenNorm === 'ईस्वी' && domNorm === 'ई') return true
    if (spokenNorm === 'ईसा' && domNorm === 'ई') return true
    if (spokenNorm === 'प्रतिशत' && domNorm === '%') return true
    if (spokenNorm === 'डिग्री' && domNorm === '°') return true
    if (spokenNorm === 'डॉक्टर' && domNorm === 'डॉ') return true
    if (spokenNorm === 'प्रोफेसर' && domNorm === 'प्रो') return true
    if (spokenNorm === 'पंडित' && domNorm === 'पं') return true
    const romanAlias = HINDI_WORD_TO_ROMAN[spokenNorm]
    if (romanAlias && domNorm === romanAlias) return true
    if (domNorm.length >= 3 && spokenNorm.length >= 3) {
      return domNorm.includes(spokenNorm) || spokenNorm.includes(domNorm)
    }
    return false
  }

  // Pre-compute starting token index for each chunk sequentially
  const chunkTokenStarts = []
  if (Array.isArray(allChunks) && allChunks.length > 0 && tokens.length > 0) {
    let scanPos = 0
    for (let c = 0; c < allChunks.length; c += 1) {
      const words = String(allChunks[c] || '')
        .replace(/[।.,?!:;()[\]{}"'“”‘’\-—–/]/g, ' ')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
      if (words.length === 0) {
        chunkTokenStarts.push(scanPos)
        continue
      }
      let matchedPos = -1
      const probeLimit = Math.min(words.length, 8)
      for (let i = scanPos; i < tokens.length; i += 1) {
        let hit = false
        for (let p = 0; p < probeLimit; p += 1) {
          if (tokenMatches(tokens[i].norm, words[p])) {
            if (p + 1 >= words.length || i + 1 >= tokens.length) {
              hit = true
              break
            }
            if (tokenMatches(tokens[i + 1].norm, words[p + 1])) {
              hit = true
              break
            }
          }
        }
        if (hit) {
          matchedPos = i
          break
        }
      }
      if (matchedPos !== -1) {
        chunkTokenStarts.push(matchedPos)
        scanPos = Math.min(
          tokens.length - 1,
          matchedPos + Math.max(1, Math.floor(words.length * 0.45)),
        )
      } else {
        chunkTokenStarts.push(Math.min(scanPos, tokens.length - 1))
      }
    }
  }

  let cursor = 0

  const makeRangeAt = (idx) => {
    const tok = tokens[idx]
    if (!tok) return null
    try {
      const range = document.createRange()
      range.setStart(tok.node, tok.start)
      range.setEnd(tok.node, tok.end)
      return range
    } catch {
      return null
    }
  }

  const seekToChunk = (chunkIdx) => {
    clear()
    if (chunkIdx >= 0 && chunkIdx < chunkTokenStarts.length) {
      cursor = chunkTokenStarts[chunkIdx]
      return makeRangeAt(cursor)
    }
    return null
  }

  const seekToNode = (targetEl) => {
    clear()
    if (!targetEl || tokens.length === 0) return null
    for (let i = 0; i < tokens.length; i += 1) {
      if (targetEl === tokens[i].node || targetEl.contains(tokens[i].node)) {
        cursor = i
        return makeRangeAt(cursor)
      }
    }
    return null
  }

  const seekToText = (chunkText) => {
    clear()
    if (!chunkText || tokens.length === 0) return null
    const words = String(chunkText)
      .replace(/[।.,?!:;()[\]{}"'“”‘’\-—–/]/g, ' ')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    if (words.length === 0) return null

    const first = words[0]
    const second = words[1] || ''
    for (let i = 0; i < tokens.length; i += 1) {
      if (tokenMatches(tokens[i].norm, first)) {
        if (!second || i + 1 >= tokens.length || tokenMatches(tokens[i + 1].norm, second)) {
          cursor = i
          break
        }
      }
    }
    return makeRangeAt(cursor)
  }

  const highlightWord = (rawWord) => {
    const clean = String(rawWord || '')
      .replace(/[।.,?!:;()[\]{}"'“”‘’\-—–/]/g, '')
      .trim()
      .toLowerCase()
    if (!clean || tokens.length === 0) return null

    const searchLimit = Math.min(tokens.length, cursor + 16)
    let foundIdx = -1
    for (let i = cursor; i < searchLimit; i += 1) {
      if (tokenMatches(tokens[i].norm, clean)) {
        foundIdx = i
        break
      }
    }

    if (foundIdx === -1) return null
    cursor = foundIdx + 1
    const range = makeRangeAt(foundIdx)
    if (range) {
      try {
        CSS.highlights.set('tts-active-word', new Highlight(range))
      } catch {}
    }
    return range
  }

  const clear = () => {
    try {
      CSS.highlights.delete('tts-active-word')
    } catch {}
  }

  return { highlightWord, seekToChunk, seekToNode, seekToText, clear }
}

export function clearWordHighlight() {
  if (typeof CSS !== 'undefined' && CSS.highlights) {
    try {
      CSS.highlights.delete('tts-active-word')
    } catch {}
  }
}

export function stopAllSpeech() {
  activeUtterances.clear()
  clearWordHighlight()
  releaseWakeLock()
  if (activeAudioEl) {
    try {
      activeAudioEl.onended = null
      activeAudioEl.onerror = null
      activeAudioEl.pause()
      activeAudioEl.removeAttribute('src')
      activeAudioEl.load?.()
    } catch {
      // Ignore audio stop errors
    }
    activeAudioEl = null
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl)
    } catch {
      // Ignore revoke errors
    }
    activeAudioUrl = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // Ignore cancel errors
    }
  }
}

/**
 * Split a post's title + HTML content into sentence-level speakable chunks (~220-300 chars)
 * so Studio Neural TTS starts quickly, supports granular Back/Next, and aligns with double-click.
 */
export function splitHtmlIntoSpeechChunks(title = '', html = '') {
  const chunks = []
  const cleanTitle = cleanTextForSpeech(title)
  if (cleanTitle) chunks.push(cleanTitle)

  if (html) {
    const rawBlocks = String(html)
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .split(/\n+/)
    for (const block of rawBlocks) {
      const cleaned = cleanTextForSpeech(block)
      if (!cleaned) continue
      chunks.push(...splitIntoChunks(cleaned, 260))
    }
  }
  return chunks
}

function startSpeechQueue({
  count,
  getChunkSpec,
  startIndex = 0,
  voiceId = DEFAULT_TTS_SETTINGS.voiceId,
  rate = DEFAULT_TTS_SETTINGS.rate,
  onItemStart,
  onWordProgress,
  onEnd,
  onError,
}) {
  if (typeof window === 'undefined') {
    return { stop: () => {}, pause: () => {}, resume: () => {}, setRate: () => {} }
  }

  if (activeSpeechController) {
    activeSpeechController.stop()
    activeSpeechController = null
  }

  let cancelled = false
  let paused = false
  let resumeWaiter = null
  let currentRate = Math.min(1.6, Math.max(0.6, Number(rate) || DEFAULT_TTS_SETTINGS.rate))
  const abortController = new AbortController()
  stopAllSpeech()

  // Prime the shared audio element during user gesture & keep screen awake while speaking
  const unlockedEl = ensureUnlockedAudioElement()
  void acquireWakeLock()

  const stop = () => {
    if (cancelled) return
    cancelled = true
    paused = false
    if (activeSpeechController === controller) {
      activeSpeechController = null
    }
    if (resumeWaiter) {
      resumeWaiter()
      resumeWaiter = null
    }
    try {
      abortController.abort()
    } catch {}
    stopAllSpeech()
  }

  const pause = () => {
    if (cancelled || paused) return
    paused = true
    releaseWakeLock()
    if (activeAudioEl && !activeAudioEl.paused) {
      try {
        activeAudioEl.pause()
      } catch {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.pause()
      } catch {}
    }
  }

  const resume = () => {
    if (cancelled || !paused) return
    paused = false
    void acquireWakeLock()
    if (activeAudioEl && activeAudioEl.paused) {
      activeAudioEl.play().catch(() => {})
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume()
      } catch {}
    }
    if (resumeWaiter) {
      resumeWaiter()
      resumeWaiter = null
    }
  }

  const setRate = (nextRate) => {
    currentRate = Math.min(1.6, Math.max(0.6, Number(nextRate) || DEFAULT_TTS_SETTINGS.rate))
    if (activeAudioEl) {
      try {
        activeAudioEl.playbackRate = currentRate
      } catch {}
    }
  }

  const waitIfPaused = () =>
    paused && !cancelled
      ? new Promise((resolve) => {
          resumeWaiter = resolve
        })
      : Promise.resolve()

  const speakViaBrowserFallback = async (fullSpeech, useHindi) => {
    if (cancelled || !('speechSynthesis' in window)) {
      if (!cancelled) onError?.('इस ब्राउज़र में Text-to-Speech उपलब्ध नहीं है।')
      return
    }
    const synth = window.speechSynthesis
    const voices = await loadVoicesAsync()
    if (cancelled) return
    const chunks = splitIntoChunks(fullSpeech, 200)
    const { voice, pitch } = pickBestSpeechVoice(voices, useHindi, voiceId)

    return new Promise((resolve) => {
      const speakChunk = (chunkIdx) => {
        if (cancelled || chunkIdx >= chunks.length) {
          resolve()
          return
        }
        const utterance = new SpeechSynthesisUtterance(chunks[chunkIdx])
        if (voice) {
          utterance.voice = voice
          utterance.lang = voice.lang
        } else {
          utterance.lang = useHindi ? 'hi-IN' : 'en-IN'
        }
        utterance.rate = currentRate
        utterance.pitch = pitch
        activeUtterances.add(utterance)
        utterance.onboundary = (ev) => {
          if (cancelled || ev?.name !== 'word') return
          const start = Number(ev.charIndex || 0)
          const len = Number(ev.charLength || 0)
          const slice = len > 0
            ? chunks[chunkIdx].slice(start, start + len)
            : chunks[chunkIdx].slice(start).split(/\s+/)[0]
          if (slice) onWordProgress?.(slice)
        }
        utterance.onend = () => {
          activeUtterances.delete(utterance)
          if (!cancelled) speakChunk(chunkIdx + 1)
          else resolve()
        }
        utterance.onerror = () => {
          activeUtterances.delete(utterance)
          resolve()
        }
        synth.speak(utterance)
      }
      speakChunk(0)
    })
  }

  const playStudioEntry = (entry) =>
    new Promise((resolve, reject) => {
      if (cancelled) {
        resolve()
        return
      }
      const url = URL.createObjectURL(entry.blob)
      const audio = unlockedEl || new Audio()
      audio.src = url
      audio.playbackRate = currentRate
      if ('preservesPitch' in audio) audio.preservesPitch = true
      if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true
      activeAudioEl = audio
      activeAudioUrl = url

      const words = Array.isArray(entry.words) ? entry.words : []
      let rafId = 0
      let lastWordIdx = -1

      const tickWords = () => {
        if (cancelled || activeAudioEl !== audio) return
        if (!audio.paused && !audio.ended && words.length > 0) {
          const ms = audio.currentTime * 1000 + 40
          let found = -1
          for (let i = Math.max(0, lastWordIdx); i < words.length; i += 1) {
            if (ms >= words[i].offsetMs) {
              found = i
            } else {
              break
            }
          }
          if (found !== -1 && found !== lastWordIdx) {
            lastWordIdx = found
            onWordProgress?.(words[found].text, found)
          }
        }
        if (!audio.ended) {
          rafId = requestAnimationFrame(tickWords)
        }
      }

      const cleanup = () => {
        if (rafId) cancelAnimationFrame(rafId)
        audio.onended = null
        audio.onerror = null
        if (activeAudioEl === audio) activeAudioEl = null
        if (activeAudioUrl === url) activeAudioUrl = null
        try {
          URL.revokeObjectURL(url)
        } catch {}
      }

      audio.onended = () => {
        cleanup()
        resolve()
      }
      audio.onerror = () => {
        cleanup()
        reject(new Error('Audio playback failed'))
      }
      audio.play().then(() => {
        if (!cancelled && words.length > 0) {
          rafId = requestAnimationFrame(tickWords)
        }
      }).catch((err) => {
        cleanup()
        reject(err)
      })
    })

  const runQueue = async () => {
    if (!count || count <= 0) {
      if (!cancelled) onEnd?.()
      return
    }

    for (let idx = Math.max(0, startIndex); idx < count; idx += 1) {
      if (cancelled) return
      await waitIfPaused()
      if (cancelled) return
      const { text, useHindi } = getChunkSpec(idx)
      if (!text) continue

      onItemStart?.(idx)

      // Split into <=900 char sub-parts so long explanations are never truncated by backend
      const subParts = splitIntoChunks(text, 900)

      // Prefetch next 2 items in background so transitions between paragraphs are instant
      for (let look = 1; look <= 2; look += 1) {
        if (idx + look < count) {
          const nextSpec = getChunkSpec(idx + look)
          if (nextSpec?.text) {
            const nextFirstPart = splitIntoChunks(nextSpec.text, 900)[0]
            if (nextFirstPart) {
              void fetchStudioAudioData(nextFirstPart, voiceId, abortController.signal).catch(() => {})
            }
          }
        }
      }

      for (let p = 0; p < subParts.length; p += 1) {
        if (cancelled) return
        const partText = subParts[p]
        if (p + 1 < subParts.length) {
          void fetchStudioAudioData(subParts[p + 1], voiceId, abortController.signal).catch(() => {})
        }
        try {
          const entry = await fetchStudioAudioData(partText, voiceId, abortController.signal)
          if (cancelled) return
          await waitIfPaused()
          if (cancelled) return
          await playStudioEntry(entry)
        } catch {
          if (cancelled) return
          await speakViaBrowserFallback(partText, useHindi)
        }
      }

      clearWordHighlight()
      if (cancelled) return
      await new Promise((r) => setTimeout(r, 20))
    }

    clearWordHighlight()
    releaseWakeLock()
    if (!cancelled) onEnd?.()
  }

  const controller = { stop, pause, resume, setRate }
  activeSpeechController = controller

  void runQueue()

  return controller
}

/**
 * Speak 1-liner items sequentially using Studio Neural TTS (Swara, Emma, Madhur, Brian),
 * automatically falling back to Web Speech API if offline/unavailable.
 */
export function speakOneLinerItems({
  items,
  startIndex = 0,
  showExplanation = false,
  lang = 'hi',
  voiceId = DEFAULT_TTS_SETTINGS.voiceId,
  rate = DEFAULT_TTS_SETTINGS.rate,
  onItemStart,
  onWordProgress,
  onEnd,
  onError,
}) {
  const list = Array.isArray(items) ? items : []
  return startSpeechQueue({
    count: list.length,
    getChunkSpec: (idx) => buildItemSpeechText(list[idx], idx, showExplanation, lang),
    startIndex,
    voiceId,
    rate,
    onItemStart,
    onWordProgress,
    onEnd,
    onError,
  })
}

/**
 * Speak plain text chunks (e.g. blog post paragraphs) sequentially using Studio Neural TTS.
 */
export function speakTextChunks({
  chunks,
  startIndex = 0,
  voiceId = DEFAULT_TTS_SETTINGS.voiceId,
  rate = DEFAULT_TTS_SETTINGS.rate,
  onChunkStart,
  onWordProgress,
  onEnd,
  onError,
}) {
  const list = Array.isArray(chunks) ? chunks : []
  return startSpeechQueue({
    count: list.length,
    getChunkSpec: (idx) => {
      const text = String(list[idx] || '').trim()
      const hasDevanagari = /[\u0900-\u097F]/.test(text)
      return { text, useHindi: hasDevanagari || !text }
    },
    startIndex,
    voiceId,
    rate,
    onItemStart: onChunkStart,
    onWordProgress,
    onEnd,
    onError,
  })
}
