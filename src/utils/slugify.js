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
