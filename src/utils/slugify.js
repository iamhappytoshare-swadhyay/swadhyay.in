import { hasDevanagari, translateTextsToEnglish } from './translateHtml.js'

const DEV_VOWELS = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o',
}

const DEV_MATRAS = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
  'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '', '़': '',
}

const DEV_CONSONANTS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  ळ: 'l', क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'd', ढ़: 'dh', फ़: 'f', य़: 'y',
}

const DEV_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}

const DEV_LOANWORD_PATTERNS = [
  [/वन\s*[-]?\s*लाइनर|वनलाइनर|[1१]\s*[-]?\s*लाइनर/g, ' one liner '],
  [/करंट\s+अफेयर्स/g, ' current affairs '],
  [/एनसीईआरटी/g, ' ncert '],
  [/कीवर्ड्स/g, ' keywords '],
  [/कीवर्ड/g, ' keyword '],
  [/प्रैक्टिस/g, ' practice '],
  [/क्वि[ज़ज]/g, ' quiz '],
  [/लाइनर/g, ' liner '],
  [/नोट्स/g, ' notes '],
  [/पीडीएफ/g, ' pdf '],
  [/टेस्ट/g, ' test '],
  [/मॉक/g, ' mock '],
  [/चैप्टर/g, ' chapter '],
  [/क्लास/g, ' class '],
  [/सब्जेक्ट/g, ' subject '],
  [/टॉपिक/g, ' topic '],
  [/सिलेबस/g, ' syllabus '],
  [/मॉडल/g, ' model '],
  [/पेपर/g, ' paper '],
  [/समरी|सारांश/g, ' summary '],
  [/गाइड/g, ' guide '],
  [/री?विजन/g, ' revision '],
  [/ऑनलाइन/g, ' online '],
  [/सीरी[जज़]/g, ' series '],
  [/सेट/g, ' set '],
  [/जीके/g, ' gk '],
]

export function transliterateDevanagari(input) {
  let str = String(input || '')
  for (const [pattern, replacement] of DEV_LOANWORD_PATTERNS) {
    str = str.replace(pattern, replacement)
  }
  let out = ''
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (DEV_DIGITS[ch]) {
      out += DEV_DIGITS[ch]
      continue
    }
    if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch]
      continue
    }
    if (DEV_MATRAS[ch] !== undefined) {
      out += DEV_MATRAS[ch]
      continue
    }
    if (DEV_CONSONANTS[ch]) {
      // Handle common conjuncts क्ष, त्र, ज्ञ, श्र
      const next = str[i + 1]
      const next2 = str[i + 2]
      if (next === '्' && next2 && DEV_CONSONANTS[next2]) {
        if (ch === 'क' && next2 === 'ष') {
          out += 'ksh'
          i += 2
          const after = str[i + 1]
          if (after && DEV_CONSONANTS[after]) out += 'a'
          continue
        }
        if (ch === 'ज' && next2 === 'ञ') {
          out += 'gy'
          i += 2
          const after = str[i + 1]
          if (after && DEV_CONSONANTS[after]) out += 'a'
          continue
        }
      }
      out += DEV_CONSONANTS[ch]
      // Add inherent 'a' if followed by another consonant (not halant/matra/space)
      if (next && DEV_CONSONANTS[next]) {
        out += 'a'
      }
      continue
    }
    out += ch
  }
  return out
}

export function toShortAsciiSlug(value, fallbackPrefix = 'post', maxLength = 52) {
  const romanized = transliterateDevanagari(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  if (!romanized) {
    return `${fallbackPrefix}-${Date.now().toString(36)}`
  }
  if (romanized.length <= maxLength) {
    return romanized
  }
  const sliced = romanized.slice(0, maxLength)
  const lastDash = sliced.lastIndexOf('-')
  const trimmed = lastDash >= Math.floor(maxLength * 0.5) ? sliced.slice(0, lastDash) : sliced
  return trimmed.replace(/-+$/g, '') || romanized.slice(0, maxLength)
}

const englishSlugCache = new Map()

export async function translateTitleToEnglishSlug(
  value,
  fallbackPrefix = 'post',
  maxLength = 56,
) {
  const raw = String(value || '').trim()
  if (!raw) return toShortAsciiSlug('', fallbackPrefix, maxLength)
  if (!hasDevanagari(raw)) {
    return toShortAsciiSlug(raw, fallbackPrefix, maxLength)
  }
  const cacheKey = `${raw}::${maxLength}`
  if (englishSlugCache.has(cacheKey)) {
    return englishSlugCache.get(cacheKey)
  }
  try {
    const translatedList = await Promise.race([
      translateTextsToEnglish([raw], 'en'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500)),
    ])
    const translated = Array.isArray(translatedList) ? String(translatedList[0] || '').trim() : ''
    if (translated && !hasDevanagari(translated)) {
      const slug = toShortAsciiSlug(translated, fallbackPrefix, maxLength)
      if (slug) {
        englishSlugCache.set(cacheKey, slug)
        return slug
      }
    }
  } catch {
    // Fall back to transliteration if translation fails or times out
  }
  return toShortAsciiSlug(raw, fallbackPrefix, maxLength)
}

export function slugify(value, fallbackPrefix = 'item') {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/['"`~!@#$%^&*()+=[\]{};:|\\,.<>/?]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  if (cleaned) return cleaned
  return `${fallbackPrefix}-${Date.now().toString(36)}`
}

export function makeUniqueCollectionId(baseValue, existingIds = [], fallbackPrefix = 'quiz') {
  const base = slugify(baseValue, fallbackPrefix)
  const used = new Set(
    (Array.isArray(existingIds) ? existingIds : Array.from(existingIds || []))
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean),
  )
  if (!used.has(base.toLowerCase())) return base
  let suffix = 2
  while (used.has(`${base}-${suffix}`.toLowerCase())) {
    suffix += 1
  }
  return `${base}-${suffix}`
}

export function toMillis(value) {
  if (!value) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  if (typeof value === 'string' && /^\d{10,15}$/.test(value.trim())) {
    return Number(value.trim())
  }
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function formatDate(value) {
  if (typeof value === 'string') {
    const ymd = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (ymd) return `${ymd[3]}-${ymd[2]}-${ymd[1]}`
  }
  const ms = toMillis(value)
  if (!ms) return '—'
  const d = new Date(ms)
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}-${mm}-${yyyy}`
}

export function formatDateTime(value) {
  const ms = toMillis(value)
  if (!ms) return '—'
  const d = new Date(ms)
  const datePart = formatDate(ms)
  const timePart = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
  return `${datePart}, ${timePart}`
}

export function formatCategoryLabel(cat) {
  if (!cat) return ''
  if (Array.isArray(cat)) {
    return cat.map(formatCategoryLabel).filter(Boolean).join(', ')
  }
  const raw =
    typeof cat === 'object' && cat !== null
      ? cat.name || cat.title || cat.label || cat.slug || ''
      : String(cat || '')
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  if (
    lower === 'affairs' ||
    lower === 'current-affairs' ||
    lower === 'current_affairs' ||
    lower === 'current affairs'
  ) {
    return 'Current affairs'
  }
  if (lower === 'gk') {
    return 'GK'
  }
  if (lower === 'history') {
    return 'History'
  }
  if (lower === 'geography') {
    return 'Geography'
  }
  if (lower === 'civics') {
    return 'Civics'
  }
  if (lower === 'ncert') {
    return 'NCERT'
  }
  if (lower === 'pyq') {
    return 'PYQ'
  }
  return trimmed
}
