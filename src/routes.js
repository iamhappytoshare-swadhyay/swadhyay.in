export const NAV_ITEMS = [
  { id: 'home', path: '/home' },
  { id: 'quiz', path: '/quiz' },
  { id: 'pyq', path: '/pyq' },
  { id: 'history', path: '/history' },
  { id: 'geography', path: '/geography' },
  { id: 'kvs', path: '/kvs-nvs' },
  { id: 'emrs', path: '/emrs' },
  { id: 'upessc', path: '/upessc' },
]

export const STUDENT_ITEMS = [
  { id: 'profile', path: '/profile', icon: 'user', tone: 'red' },
  { id: 'leaderboard', path: '/leaderboard', icon: 'trophy', tone: 'amber' },
  { id: 'progress', path: '/progress', icon: 'chart', tone: 'teal' },
  { id: 'bookmarks', path: '/bookmarks', icon: 'bookmark', tone: 'violet' },
  { id: 'bookmarked-oneliner', path: '/bookmarked-oneliner', icon: 'bookmark', tone: 'teal' },
  { id: 'downloads', path: '/downloads', icon: 'download', tone: 'blue' },
  { id: 'help', path: '/help', icon: 'help', tone: 'navy' },
]

export const CATEGORY_ITEMS = [
  { id: 'history', icon: 'landmark', tone: 'amber' },
  { id: 'geography', icon: 'globe', tone: 'teal' },
  { id: 'civics', icon: 'book', tone: 'blue' },
  { id: 'gk', icon: 'bulb', tone: 'violet' },
]

const PATH_TO_VIEW = {
  '/': 'home',
  '/index.html': 'home',
  '/home': 'home',
  '/quizzes': 'quiz',
  '/civics': 'civics',
  '/gk': 'gk',
  '/affairs': 'affairs',
  '/current-affairs': 'affairs',
  '/kvs': 'kvs',
  '/kvs-nvs': 'kvs',
  '/post/kvs': 'kvs',
  '/post/kvs-nvs': 'kvs',
  '/page/kvs': 'kvs',
  '/page/kvs-nvs': 'kvs',
  '/emrs': 'emrs',
  '/post/emrs': 'emrs',
  '/page/emrs': 'emrs',
  '/upessc': 'upessc',
  '/post/upessc': 'upessc',
  '/page/upessc': 'upessc',
  '/timer': 'timer',
  '/page/timer': 'timer',
  '/exam-dates': 'timer',
  '/exam-update': 'timer',
  '/exam-updates': 'timer',
  '/page/exam-update': 'timer',
  '/page/exam-updates': 'timer',
  '/news': 'news',
  '/page/news': 'news',
  '/practice': 'practice',
  '/page/practice': 'practice',
  '/ncert': 'ncert',
}

for (const item of [...NAV_ITEMS, ...STUDENT_ITEMS]) {
  PATH_TO_VIEW[item.path] = item.id
}

export function normalizeRoutePath(rawPath = '/home') {
  let clean = String(rawPath || '').trim()
  if (!clean) return '/home'
  if (clean.startsWith('/#/')) clean = clean.slice(2)
  else if (clean.startsWith('#/')) clean = clean.slice(1)
  else if (clean.startsWith('#')) clean = clean.slice(1)
  if (!clean.startsWith('/')) clean = `/${clean}`
  return clean
}

const NON_SPA_ASSET_REGEX = /\.(?:pdf|png|jpe?g|gif|webp|svg|ico|docx?|xlsx?|pptx?|zip|mp3|mp4|json|xml|txt)$/i

export function resolveInternalPath(rawHref) {
  if (!rawHref) return null
  const href = String(rawHref).trim()
  if (
    !href ||
    href === '#' ||
    href.startsWith('javascript:') ||
    href.startsWith('mailto:') ||
    href.startsWith('tel:')
  ) {
    return null
  }
  const stripOriginIfInternal = (candidate) => {
    const clean = String(candidate || '').trim()
    const pathOnly = clean.split('?')[0].split('#')[0]
    if (NON_SPA_ASSET_REGEX.test(pathOnly) || pathOnly.startsWith('/media/') || pathOnly.startsWith('/assets/')) {
      return null
    }
    return clean
  }
  if (href.startsWith('#/')) {
    return stripOriginIfInternal(href.slice(1))
  }
  if (href.startsWith('#') && href.length > 1) {
    return stripOriginIfInternal(`/${href.slice(1).replace(/^\/+/, '')}`)
  }
  if (href.startsWith('/') && !href.startsWith('//')) {
    return stripOriginIfInternal(href)
  }
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swadhyay.in'
    const parsed = new URL(href, origin)
    const host = parsed.hostname.toLowerCase()
    const isSameSite =
      (typeof window !== 'undefined' && parsed.origin === window.location.origin) ||
      host === 'swadhyay.in' ||
      host === 'www.swadhyay.in'
    if (isSameSite) {
      if (parsed.hash && parsed.hash.startsWith('#/')) {
        return stripOriginIfInternal(parsed.hash.slice(1))
      }
      return stripOriginIfInternal(
        `${parsed.pathname || '/'}${parsed.search || ''}${parsed.hash && !parsed.hash.startsWith('#/') ? parsed.hash : ''}`,
      )
    }
  } catch {
    /* not a valid URL */
  }
  return null
}

export function isInternalHref(rawHref) {
  return Boolean(resolveInternalPath(rawHref))
}

function stripQuizParams(rawUrl) {
  try {
    const [p, q] = String(rawUrl || '').split('?')
    if (!q) return p || '/home'
    const params = new URLSearchParams(q)
    params.delete('swquiz')
    params.delete('swol')
    const qs = params.toString()
    return `${p || '/'}${qs ? `?${qs}` : ''}`
  } catch {
    return rawUrl
  }
}

function isQuizDeepLink(pathOnly = '') {
  return /^\/(?:quiz|practice|ncert)\/[^/]+$/i.test(String(pathOnly || '').replace(/\/+$/, ''))
}

export function navigateToPath(nextPath, { replace = false, state = null } = {}) {
  if (typeof window === 'undefined') return
  const normalized = normalizeRoutePath(nextPath)
  const [pathOnly, queryPart] = normalized.split('?')
  const targetUrl = queryPart !== undefined ? `${pathOnly}?${queryPart}` : pathOnly
  const currentPathOnly = window.location.pathname || '/'
  const currentUrl = `${currentPathOnly}${window.location.search || ''}`

  let mergedState = state && typeof state === 'object' ? { ...state } : null
  if (isQuizDeepLink(pathOnly)) {
    const slugKey = decodeURIComponent(pathOnly.split('/').filter(Boolean)[1] || '').trim().toLowerCase()
    const existingReturn =
      mergedState?.returnPath ||
      (isQuizDeepLink(currentPathOnly) ? window.history.state?.returnPath : '') ||
      (!isQuizDeepLink(currentPathOnly) ? stripQuizParams(currentUrl) : '')
    if (existingReturn && !isQuizDeepLink(existingReturn.split('?')[0])) {
      mergedState = { ...(mergedState || {}), returnPath: existingReturn }
      try {
        const rawMap = sessionStorage.getItem('swadhyay_quiz_return_map')
        const map = rawMap ? JSON.parse(rawMap) : {}
        if (slugKey) map[slugKey] = existingReturn
        map.__last = { path: pathOnly, returnTo: existingReturn }
        sessionStorage.setItem('swadhyay_quiz_return_map', JSON.stringify(map))
      } catch {
        // ignore storage errors
      }
    }
  }

  const nextState = mergedState
  if (currentUrl !== targetUrl || window.location.hash || nextState) {
    try {
      if (replace) {
        window.history.replaceState(nextState, '', targetUrl)
      } else {
        window.history.pushState(nextState, '', targetUrl)
      }
    } catch {
      window.location.assign(targetUrl)
      return
    }
  }
  window.dispatchEvent(new CustomEvent('swadhyay_route_change', { detail: { path: targetUrl, state: nextState } }))
}

function extractHashPath() {
  if (typeof window === 'undefined') return '/home'
  const rawHash = window.location.hash || ''
  if (rawHash.startsWith('#/')) {
    const hashBody = rawHash.slice(1)
    const [hashPath, hashQuery] = hashBody.split('?')
    const cleanPath = hashPath.startsWith('/') ? hashPath : `/${hashPath}`
    const mergedQuery = hashQuery ? `?${hashQuery}` : window.location.search || ''
    try {
      window.history.replaceState(null, '', `${cleanPath}${mergedQuery}`)
    } catch {}
  }

  let raw = (window.location.pathname || '/').trim()
  if (raw === '/' || raw === '/index.html') raw = '/home'
  let path
  try {
    path = decodeURIComponent(raw.split('?')[0] || '/home')
  } catch {
    path = '/home'
  }
  if (!path.startsWith('/')) path = `/${path}`
  const lowerPath = path.toLowerCase()
  if (
    lowerPath === '/kvs' ||
    lowerPath === '/kvs_nvs' ||
    lowerPath === '/2026/09/kvs-nvs-tier-2-score-ranking.html' ||
    lowerPath === '/page/kvs' ||
    lowerPath === '/page/kvs-nvs' ||
    lowerPath === '/page/kvs_nvs' ||
    lowerPath === '/post/kvs' ||
    lowerPath === '/post/kvs-nvs' ||
    lowerPath === '/post/kvs_nvs'
  ) {
    if (window.location.pathname !== '/kvs-nvs') {
      try {
        window.history.replaceState(null, '', '/kvs-nvs' + (window.location.search || ''))
      } catch {}
    }
    return '/kvs-nvs'
  }
  if (lowerPath === '/page/emrs' || lowerPath === '/post/emrs') {
    if (window.location.pathname !== '/emrs') {
      try {
        window.history.replaceState(null, '', '/emrs' + (window.location.search || ''))
      } catch {}
    }
    return '/emrs'
  }
  if (lowerPath === '/page/upessc' || lowerPath === '/post/upessc') {
    if (window.location.pathname !== '/upessc') {
      try {
        window.history.replaceState(null, '', '/upessc' + (window.location.search || ''))
      } catch {}
    }
    return '/upessc'
  }
  return path
}

export function readHash() {
  const path = extractHashPath()
  const lowerPath = path.toLowerCase()
  if (lowerPath === '/admin' || lowerPath.startsWith('/admin/')) return 'admin'

  // Special exam routes support aliases and direct paths
  if (
    lowerPath === '/kvs' ||
    lowerPath.startsWith('/kvs/') ||
    lowerPath === '/kvs-nvs' ||
    lowerPath.startsWith('/kvs-nvs/') ||
    lowerPath === '/kvs_nvs' ||
    lowerPath.startsWith('/kvs_nvs/') ||
    lowerPath === '/post/kvs' ||
    lowerPath === '/post/kvs-nvs' ||
    lowerPath === '/post/kvs_nvs' ||
    lowerPath === '/page/kvs' ||
    lowerPath === '/page/kvs-nvs' ||
    lowerPath === '/page/kvs_nvs'
  ) {
    return 'kvs'
  }
  if (lowerPath === '/emrs' || lowerPath.startsWith('/emrs/') || lowerPath === '/post/emrs' || lowerPath === '/page/emrs') {
    return 'emrs'
  }
  if (lowerPath === '/upessc' || lowerPath.startsWith('/upessc/') || lowerPath === '/post/upessc' || lowerPath === '/page/upessc') {
    return 'upessc'
  }
  if (
    lowerPath === '/timer' ||
    lowerPath.startsWith('/timer/') ||
    lowerPath === '/page/timer' ||
    lowerPath.startsWith('/page/timer/') ||
    lowerPath === '/exam-dates' ||
    lowerPath.startsWith('/exam-dates/') ||
    lowerPath === '/exam-update' ||
    lowerPath.startsWith('/exam-update/') ||
    lowerPath === '/exam-updates' ||
    lowerPath.startsWith('/exam-updates/') ||
    lowerPath === '/page/exam-update' ||
    lowerPath === '/page/exam-updates'
  ) {
    return 'timer'
  }

  if (
    lowerPath === '/news' ||
    lowerPath.startsWith('/news/') ||
    lowerPath === '/page/news' ||
    lowerPath.startsWith('/page/news/')
  ) {
    return 'news'
  }
  if (lowerPath === '/practice' || lowerPath === '/practice/' || lowerPath === '/page/practice') {
    return 'practice'
  }
  if (lowerPath.startsWith('/practice/') && path.length > 10) return 'practice'
  if (lowerPath === '/ncert' || lowerPath === '/ncert/') return 'ncert'
  if (lowerPath.startsWith('/ncert/') && path.length > 7) return 'ncert'
  if (lowerPath.startsWith('/post/')) return 'post'
  if (lowerPath.startsWith('/page/')) return 'page'
  if (lowerPath.startsWith('/category/')) return 'category'
  if (lowerPath.startsWith('/quiz/') && path.length > 6) return 'quiz'
  const normalizedLower = lowerPath.length > 1 ? lowerPath.replace(/\/+$/, '') : lowerPath
  if (PATH_TO_VIEW[normalizedLower]) return PATH_TO_VIEW[normalizedLower]
  const firstSeg = `/${normalizedLower.split('/').filter(Boolean)[0] || ''}`
  return PATH_TO_VIEW[firstSeg] || 'notfound'
}

export function readDynamicSlug() {
  const path = extractHashPath()
  for (const prefix of ['/post/', '/page/', '/category/', '/quiz/', '/practice/', '/ncert/']) {
    if (path.startsWith(prefix)) {
      return path.slice(prefix.length).split('/')[0] || ''
    }
  }
  return ''
}

export function readAdminSection() {
  const path = extractHashPath()
  if (path === '/admin' || path === '/admin/') return 'dashboard'
  if (path.startsWith('/admin/')) {
    return path.slice('/admin/'.length).split('/')[0] || 'dashboard'
  }
  return 'dashboard'
}

export function pathForAdmin(sectionId) {
  if (!sectionId || sectionId === 'dashboard') return '/admin'
  return `/admin/${sectionId}`
}

export function isStudentView(view) {
  return STUDENT_ITEMS.some((item) => item.id === view)
}

export function pathForCategory(id) {
  if (id === 'history') return '/history'
  if (id === 'geography') return '/geography'
  return `/category/${id}`
}
