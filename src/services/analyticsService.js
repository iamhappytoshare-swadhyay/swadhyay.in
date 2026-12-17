import { getAnalytics, isSupported, logEvent } from 'firebase/analytics'
import { get, increment, ref, set, update } from 'firebase/database'
import {
  collection,
  getDocs,
  limit,
  query,
} from 'firebase/firestore'
import { app, db, rtdb } from '../firebase.js'
import { PAUSE_RTDB_ANALYTICS } from '../config/featureFlags.js'
import { hasAdminAccess, SUPER_ADMIN_EMAIL, WORKER_API_URL } from '../config/constants.js'
import { callWorkerApi } from './adminApi.js'
import { listPublishedPages, listPublishedPosts } from './cmsService.js'
import { listPublishedNcertItems, listPublishedQuizzes } from './eduService.js'
import { toMillis } from '../utils/slugify.js'

let analyticsInstancePromise = null
let analyticsSuppressedForAdmin = false

export function setAnalyticsAdminSuppressed(suppressed) {
  analyticsSuppressedForAdmin = Boolean(suppressed)
}

async function getFirebaseAnalyticsSafe() {
  if (!app || !import.meta.env.VITE_FIREBASE_MEASUREMENT_ID) return null
  if (!analyticsInstancePromise) {
    analyticsInstancePromise = isSupported()
      .then((ok) => (ok ? getAnalytics(app) : null))
      .catch(() => null)
  }
  return analyticsInstancePromise
}

function getOrCreateVisitorId() {
  try {
    let vid = localStorage.getItem('swadhyay-visitor-id')
    if (!vid) {
      vid = `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
      localStorage.setItem('swadhyay-visitor-id', vid)
    }
    return vid
  } catch {
    return ''
  }
}

function getOrCreateSessionId() {
  try {
    let sid = sessionStorage.getItem('swadhyay-analytics-sid')
    if (!sid) {
      sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      sessionStorage.setItem('swadhyay-analytics-sid', sid)
    }
    return sid
  } catch {
    return 'anon'
  }
}

function normalizeReferrerDomain(hostname = '') {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '')
  if (!h) return 'Direct / Bookmark'
  if (h.includes('google.')) return 'Google'
  if (h.includes('bing.')) return 'Bing'
  if (h.includes('duckduckgo.')) return 'DuckDuckGo'
  if (h.includes('yahoo.')) return 'Yahoo'
  if (h.includes('yandex.')) return 'Yandex'
  if (h.includes('baidu.')) return 'Baidu'
  if (h.includes('chatgpt.') || h.includes('openai.')) return 'ChatGPT'
  if (h.includes('perplexity.')) return 'Perplexity'
  if (h.includes('whatsapp.') || h === 'wa.me') return 'WhatsApp'
  if (h === 't.me' || h.includes('telegram.')) return 'Telegram'
  if (h.includes('youtube.') || h === 'youtu.be') return 'YouTube'
  if (h.includes('facebook.') || h === 'fb.com' || h === 'l.facebook.com' || h === 'lm.facebook.com') return 'Facebook'
  if (h.includes('instagram.')) return 'Instagram'
  if (h.includes('twitter.') || h === 't.co' || h === 'x.com') return 'X (Twitter)'
  if (h.includes('linkedin.') || h === 'lnkd.in') return 'LinkedIn'
  if (h.includes('pinterest.')) return 'Pinterest'
  if (h.includes('reddit.')) return 'Reddit'
  if (h.includes('quora.')) return 'Quora'
  if (h.includes('sharechat.')) return 'ShareChat'
  return h
}

const SEARCH_ENGINE_SOURCES = new Set([
  'Google',
  'Bing',
  'DuckDuckGo',
  'Yahoo',
  'Yandex',
  'Baidu',
  'ChatGPT',
  'Perplexity',
])

const SOCIAL_SOURCES = new Set([
  'WhatsApp',
  'Telegram',
  'YouTube',
  'Facebook',
  'Instagram',
  'X (Twitter)',
  'LinkedIn',
  'Pinterest',
  'Reddit',
  'Quora',
  'ShareChat',
])

function classifyTrafficChannel(domain = '', referrerUrl = '') {
  const dom = String(domain || '').trim()
  const refUrl = String(referrerUrl || '').trim()
  if (!dom || dom === 'Direct / Bookmark') return 'Direct'
  if (SEARCH_ENGINE_SOURCES.has(dom)) return 'Organic Search'
  if (SOCIAL_SOURCES.has(dom)) return 'Social & Messaging'
  if (refUrl.startsWith('utm:')) return 'Campaign / UTM'
  return 'External Referral'
}

function getSessionTrafficSource() {
  const fallback = { referrerUrl: '', referrerDomain: 'Direct / Bookmark', searchQuery: '' }
  if (typeof window === 'undefined') return fallback
  try {
    const cached = sessionStorage.getItem('swadhyay_traffic_source')
    if (cached) {
      const parsed = JSON.parse(cached)
      if (parsed && parsed.referrerDomain) return parsed
    }
  } catch {}

  let referrerUrl = ''
  let referrerDomain = 'Direct / Bookmark'
  let searchQuery = ''

  try {
    const rawRef = String(document.referrer || '').trim()
    if (rawRef) {
      const refUrl = new URL(rawRef)
      const refHost = refUrl.hostname.toLowerCase()
      const currentHost = window.location.hostname.toLowerCase()
      if (refHost && refHost !== currentHost && !refHost.endsWith('swadhyay.in')) {
        referrerUrl = rawRef.slice(0, 400)
        referrerDomain = normalizeReferrerDomain(refHost)
        searchQuery =
          refUrl.searchParams.get('q') ||
          refUrl.searchParams.get('query') ||
          refUrl.searchParams.get('p') ||
          refUrl.searchParams.get('text') ||
          ''
      }
    }

    const pageParams = new URLSearchParams(window.location.search || '')
    const utmSource = (pageParams.get('utm_source') || '').trim()
    const utmTerm =
      (pageParams.get('utm_term') ||
        pageParams.get('q') ||
        pageParams.get('search') ||
        pageParams.get('query') ||
        '').trim()

    if (utmSource && referrerDomain === 'Direct / Bookmark') {
      referrerDomain = normalizeReferrerDomain(utmSource)
      if (!referrerUrl) referrerUrl = `utm:${utmSource}`
    }
    if (utmTerm && !searchQuery) {
      searchQuery = utmTerm
    }
  } catch {}

  const result = {
    referrerUrl,
    referrerDomain,
    searchQuery: String(searchQuery || '').trim().slice(0, 250),
  }
  try {
    sessionStorage.setItem('swadhyay_traffic_source', JSON.stringify(result))
  } catch {}
  return result
}

export async function trackAnalyticsEvent({
  eventType,
  targetId = '',
  targetTitle = '',
  category = '',
  className = '',
  subject = '',
  uid = '',
  durationSeconds = 0,
  searchQuery = '',
}) {
  if (!eventType || analyticsSuppressedForAdmin) return

  // Deduplicate page_view and content_view per session + target
  if (eventType === 'page_view' || eventType === 'content_view' || eventType === 'site_search') {
    const dedupeKey = `swadhyay-ev-${eventType}-${targetId || targetTitle}`
    try {
      if (sessionStorage.getItem(dedupeKey)) return
      sessionStorage.setItem(dedupeKey, '1')
    } catch {
      /* Ignore storage restrictions */
    }
  }

  // Increment Realtime Database live counters (0 Firestore reads)
  if (!PAUSE_RTDB_ANALYTICS && rtdb && (eventType === 'page_view' || eventType === 'content_view')) {
    try {
      update(ref(rtdb, 'analytics'), {
        pageViews: increment(1),
        lastUpdated: Date.now(),
      }).catch(() => {})
    } catch {}
  }

  const trafficSource = getSessionTrafficSource()
  const effectiveSearchQuery = String(searchQuery || trafficSource.searchQuery || '').trim()

  // Record analytics event in Cloudflare D1 (0 Firestore writes/reads)
  if (WORKER_API_URL) {
    try {
      await fetch(`${WORKER_API_URL}/api/public/analytics/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType,
          targetId: String(targetId || ''),
          targetTitle: String(targetTitle || ''),
          category: String(category || ''),
          className: String(className || ''),
          subject: String(subject || ''),
          uid: String(uid || ''),
          visitorId: getOrCreateVisitorId(),
          sessionId: getOrCreateSessionId(),
          durationSeconds: Number(durationSeconds || 0),
          referrerUrl: trafficSource.referrerUrl,
          referrerDomain: trafficSource.referrerDomain,
          searchQuery: effectiveSearchQuery,
        }),
      })
    } catch {
      /* Non-blocking analytics write */
    }
  }

  try {
    const ga = await getFirebaseAnalyticsSafe()
    if (ga) {
      logEvent(ga, eventType, {
        target_id: targetId,
        target_title: targetTitle,
        category,
      })
    }
  } catch {
    /* Ignore GA errors */
  }
}

export function getDateRangeBounds(preset, customStart, customEnd) {
  const now = new Date()
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const nowMs = now.getTime()

  if (preset === 'now') return { startMs: nowMs - 3600000, endMs: nowMs, label: 'Now' }
  if (preset === '24h') return { startMs: nowMs - 86400000, endMs: nowMs, label: 'Last 24 hours' }
  if (preset === 'today') return { startMs: startOfToday, endMs: nowMs, label: 'Today' }
  if (preset === 'yesterday') return { startMs: startOfToday - 86400000, endMs: startOfToday - 1, label: 'Yesterday' }
  if (preset === '7d') return { startMs: endOfToday - 7 * 86400000, endMs: endOfToday, label: 'Last 7 days' }
  if (preset === '30d') return { startMs: endOfToday - 30 * 86400000, endMs: endOfToday, label: 'Last 30 days' }
  if (preset === '3m' || preset === '90d') return { startMs: endOfToday - 90 * 86400000, endMs: endOfToday, label: 'Last 3 months' }
  if (preset === '6m' || preset === '180d') return { startMs: endOfToday - 180 * 86400000, endMs: endOfToday, label: 'Last 6 months' }
  if (preset === '12m' || preset === '365d' || preset === 'year') return { startMs: endOfToday - 365 * 86400000, endMs: endOfToday, label: 'Last 12 months' }
  if (preset === 'all') return { startMs: 0, endMs: endOfToday, label: 'All time' }
  if (preset === 'custom') {
    const startMs = customStart ? new Date(`${customStart}T00:00:00`).getTime() : 0
    const endMs = customEnd ? new Date(`${customEnd}T23:59:59.999`).getTime() : endOfToday
    return { startMs, endMs, label: 'Custom' }
  }
  return { startMs: endOfToday - 30 * 86400000, endMs: endOfToday, label: 'Last 30 days' }
}

export async function fetchAnalyticsSnapshot({ preset = '30d', customStart = '', customEnd = '' }) {
  const { startMs, endMs } = getDateRangeBounds(preset, customStart, customEnd)
  const inRange = (ms) => ms > 0 && ms >= startMs && ms <= endMs

  const now = new Date()
  const nowMs = now.getTime()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
  const startOfYesterday = startOfToday - 86400000
  const endOfYesterday = startOfToday - 1
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime()
  const endOfLastMonth = startOfThisMonth - 1

  const evParams = new URLSearchParams({ limit: '5000' })
  if (startMs > 0) evParams.set('startMs', String(startMs))
  if (endMs > 0) evParams.set('endMs', String(endMs))

  const summaryParams = new URLSearchParams({
    nowMs: String(nowMs),
    startOfToday: String(startOfToday),
    endOfToday: String(endOfToday),
    startOfYesterday: String(startOfYesterday),
    endOfYesterday: String(endOfYesterday),
    startOfThisMonth: String(startOfThisMonth),
    startOfLastMonth: String(startOfLastMonth),
    endOfLastMonth: String(endOfLastMonth),
  })

  const [d1EventsRes, d1SummaryRes, d1AttemptsRes, d1CommentsRes, usersSnap, rawPosts, rawPages, rawQuizzes, rawNcert] =
    await Promise.all([
      WORKER_API_URL
        ? callWorkerApi(`/api/admin/analytics/events?${evParams.toString()}`).catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
      WORKER_API_URL
        ? callWorkerApi(`/api/admin/analytics/summary?${summaryParams.toString()}`).catch(() => null)
        : Promise.resolve(null),
      WORKER_API_URL
        ? callWorkerApi('/api/admin/attempts').catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
      WORKER_API_URL
        ? callWorkerApi('/api/admin/comments').catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
      db
        ? getDocs(query(collection(db, 'users'), limit(50))).catch(() => ({ docs: [] }))
        : Promise.resolve({ docs: [] }),
      listPublishedPosts().catch(() => []),
      listPublishedPages().catch(() => []),
      listPublishedQuizzes('quizzes').catch(() => []),
      listPublishedNcertItems().catch(() => []),
    ])

  const users = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const adminUids = new Set(
    users
      .filter((u) => hasAdminAccess(u.role) || String(u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL)
      .map((u) => u.id),
  )

  const allEvents = (Array.isArray(d1EventsRes?.items) ? d1EventsRes.items : [])
    .map((ev) => ({
      ...ev,
      ms: Number(ev.ms || ev.createdAt || 0),
    }))
    .filter((e) => !e.uid || !adminUids.has(e.uid))

  const events = allEvents.filter((e) => inRange(e.ms))

  // Deduplicate quiz attempts from D1
  const seenQuizSigs = new Set()
  const quizResults = []
  ;(Array.isArray(d1AttemptsRes?.items) ? d1AttemptsRes.items : []).forEach((data) => {
    if (!data) return
    if (
      data.recordType === 'student_bookmarks' ||
      data.recordType === 'student_downloads' ||
      data.recordType === 'student_id_claim' ||
      data.recordType === 'student_profile_data'
    ) return
    if (data.uid && adminUids.has(data.uid)) return
    const ms = Number(data.createdAtMs || 0) || toMillis(data.submittedAt || data.createdAt || data.date)
    if (!inRange(ms)) return
    const actorKey =
      (data.uid && data.uid !== 'guest_user' ? data.uid : '') ||
      String(data.studentName || data.userName || data.name || 'guest').trim().toLowerCase()
    const qKey = data.quizId || data.quizTitle || 'quiz'
    const scoreVal = data.score ?? data.marksObtained ?? 0
    const sig = `${actorKey}_${qKey}_${Math.floor(ms / 5000)}_${scoreVal}`
    if (seenQuizSigs.has(sig)) return
    seenQuizSigs.add(sig)
    quizResults.push({
      ...data,
      ms,
      durationSeconds: data.durationSeconds ?? data.timeTakenSec ?? data.timeTakenSeconds ?? 0,
      percentage: data.percentage ?? data.accuracy ?? 0,
    })
  })

  const posts = (Array.isArray(rawPosts) ? rawPosts : []).filter((p) => p.status === 'published' && !p.deletedAt)
  const pages = Array.isArray(rawPages) ? rawPages : []
  const quizzes = Array.isArray(rawQuizzes) ? rawQuizzes : []
  const ncert = Array.isArray(rawNcert) ? rawNcert : []
  const allComments = (Array.isArray(d1CommentsRes?.items) ? d1CommentsRes.items : []).map((data) => ({
    ...data,
    ms: Number(data.createdAt || 0) || toMillis(data.submittedAt || data.updatedAt),
  }))
  const comments = preset === 'all' ? allComments : allComments.filter((c) => inRange(c.ms))

  const pageViews = events.filter((e) => e.eventType === 'page_view')
  const contentViews = events.filter((e) => e.eventType === 'content_view')
  const pdfViews = events.filter((e) => e.eventType === 'pdf_view')
  const pdfDownloads = events.filter((e) => e.eventType === 'pdf_download')

  const getEventViewerKey = (e) => e.visitorId || e.uid || e.sessionId || ''

  const uniqueVisitors = new Set(
    events.map(getEventViewerKey).filter(Boolean),
  ).size

  const isView = (e) => e.eventType === 'page_view' || e.eventType === 'content_view'
  const postsBaseViews = posts.reduce((sum, p) => sum + Number(p.views || 0), 0)

  const summaryCounters = d1SummaryRes?.topCounters
  const viewsToday = summaryCounters
    ? Number(summaryCounters.today || 0)
    : allEvents.filter((e) => e.ms >= startOfToday && e.ms <= endOfToday && isView(e)).length
  const viewsYesterday = summaryCounters
    ? Number(summaryCounters.yesterday || 0)
    : allEvents.filter((e) => e.ms >= startOfYesterday && e.ms <= endOfYesterday && isView(e)).length
  const viewsThisMonth = summaryCounters
    ? Number(summaryCounters.thisMonth || 0)
    : allEvents.filter((e) => e.ms >= startOfThisMonth && isView(e)).length
  const viewsLastMonth = summaryCounters
    ? Number(summaryCounters.lastMonth || 0)
    : allEvents.filter((e) => e.ms >= startOfLastMonth && e.ms <= endOfLastMonth && isView(e)).length
  const viewsAllTime = (summaryCounters ? Number(summaryCounters.allTime || 0) : allEvents.filter(isView).length) + postsBaseViews

  const topCounters = {
    allTime: viewsAllTime,
    today: viewsToday,
    yesterday: viewsYesterday,
    thisMonth: viewsThisMonth,
    lastMonth: viewsLastMonth,
  }

  const dau = d1SummaryRes?.ok
    ? Number(d1SummaryRes.dau || 0)
    : users.filter((u) => toMillis(u.lastLoginAt) >= now.getTime() - 86400000).length
  const mau = d1SummaryRes?.ok
    ? Number(d1SummaryRes.mau || 0)
    : users.filter((u) => toMillis(u.lastLoginAt) >= now.getTime() - 30 * 86400000).length

  // Generate continuous daily series
  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  function formatDayLabel(ms) {
    const d = new Date(ms)
    return `${d.getDate()} ${monthsShort[d.getMonth()]}`
  }
  function formatIsoDay(ms) {
    const d = new Date(ms)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const rangeDays = Math.min(365, Math.max(1, Math.round((endMs - startMs) / 86400000)))
  const effectiveDays = Math.min(
    rangeDays,
    preset === '7d' ? 7 : preset === '24h' || preset === 'today' || preset === 'yesterday' ? 1 : preset === '30d' ? 30 : rangeDays,
  )

  const dailyMap = new Map()
  for (let i = effectiveDays - 1; i >= 0; i--) {
    const targetMs = endMs - i * 86400000
    const iso = formatIsoDay(targetMs)
    const label = formatDayLabel(targetMs)
    dailyMap.set(iso, {
      date: label,
      isoDate: iso,
      views: 0,
      pageViews: 0,
      contentViews: 0,
      quizAttempts: 0,
      pdfViews: 0,
      pdfDownloads: 0,
    })
  }

  events.forEach((e) => {
    if (!e.ms) return
    const iso = formatIsoDay(e.ms)
    let row = dailyMap.get(iso)
    if (!row) {
      row = {
        date: formatDayLabel(e.ms),
        isoDate: iso,
        views: 0,
        pageViews: 0,
        contentViews: 0,
        quizAttempts: 0,
        pdfViews: 0,
        pdfDownloads: 0,
      }
      dailyMap.set(iso, row)
    }
    if (e.eventType === 'page_view') {
      row.pageViews += 1
      row.views += 1
    } else if (e.eventType === 'content_view') {
      row.contentViews += 1
      row.views += 1
    } else if (e.eventType === 'pdf_view') {
      row.pdfViews += 1
    } else if (e.eventType === 'pdf_download') {
      row.pdfDownloads += 1
    }
  })

  quizResults.forEach((q) => {
    if (!q.ms) return
    const iso = formatIsoDay(q.ms)
    let row = dailyMap.get(iso)
    if (!row) {
      row = {
        date: formatDayLabel(q.ms),
        isoDate: iso,
        views: 0,
        pageViews: 0,
        contentViews: 0,
        quizAttempts: 0,
        pdfViews: 0,
        pdfDownloads: 0,
      }
      dailyMap.set(iso, row)
    }
    row.quizAttempts += 1
  })

  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.isoDate.localeCompare(b.isoDate))

  // Hourly series for Today (24 hour slots: 12-1 AM ... 11 PM-12 AM)
  function formatHourLabel(hour) {
    const format12 = (h) => {
      const mod = h % 24
      const period = mod >= 12 ? 'PM' : 'AM'
      const h12 = mod % 12 === 0 ? 12 : mod % 12
      return { h12, period }
    }
    const start = format12(hour)
    const end = format12(hour + 1)
    if (start.period === end.period) {
      return `${start.h12}-${end.h12} ${start.period}`
    }
    return `${start.h12} ${start.period}-${end.h12} ${end.period}`
  }

  const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourLabel(hour),
    visitorsSet: new Set(),
    views: 0,
    pageViews: 0,
    contentViews: 0,
    quizAttempts: 0,
    pdfViews: 0,
    pdfDownloads: 0,
  }))

  const hourlyStart = preset === 'yesterday' ? startOfYesterday : startOfToday
  const hourlyEnd = preset === 'yesterday' ? endOfYesterday : endOfToday

  allEvents.forEach((e) => {
    if (!e.ms || e.ms < hourlyStart || e.ms > hourlyEnd) return
    const h = new Date(e.ms).getHours()
    const bucket = hourlyBuckets[h]
    if (!bucket) return
    const vk = getEventViewerKey(e)
    if (vk) bucket.visitorsSet.add(vk)
    if (e.eventType === 'page_view') {
      bucket.pageViews += 1
      bucket.views += 1
    } else if (e.eventType === 'content_view') {
      bucket.contentViews += 1
      bucket.views += 1
    } else if (e.eventType === 'pdf_view') {
      bucket.pdfViews += 1
    } else if (e.eventType === 'pdf_download') {
      bucket.pdfDownloads += 1
    }
  })

  if (preset === 'today' || preset === 'yesterday') {
    quizResults.forEach((q) => {
      if (!q.ms || q.ms < hourlyStart || q.ms > hourlyEnd) return
      const h = new Date(q.ms).getHours()
      const bucket = hourlyBuckets[h]
      if (bucket) bucket.quizAttempts += 1
    })
  }

  const hourlySeries = hourlyBuckets.map((b) => ({
    hour: b.hour,
    label: b.label,
    visitors: b.visitorsSet.size,
    views: b.views,
    pageViews: b.pageViews,
    contentViews: b.contentViews,
    quizAttempts: b.quizAttempts,
    pdfViews: b.pdfViews,
    pdfDownloads: b.pdfDownloads,
  }))

  // Sort posts by date descending
  const sortedPosts = [...posts].sort((a, b) => {
    const timeA = Math.max(
      toMillis(a.publishedAt),
      toMillis(a.createdAt),
      Number(a.createdAtMs || 0),
      Number(a.updatedAtMs || 0),
    )
    const timeB = Math.max(
      toMillis(b.publishedAt),
      toMillis(b.createdAt),
      Number(b.createdAtMs || 0),
      Number(b.updatedAtMs || 0),
    )
    return timeB - timeA
  })

  const getQuizTime = (q) =>
    Math.max(
      toMillis(q?.publishedAt),
      toMillis(q?.createdAt),
      toMillis(q?.updatedAt),
      Number(q?.createdAtMs || 0),
      Number(q?.updatedAtMs || 0),
    )

  const sortedQuizzes = [...quizzes]
    .filter((q) => q && q.active !== false && (q.status === 'published' || q.active === true))
    .sort((a, b) => getQuizTime(b) - getQuizTime(a))

  // Latest Post or Latest Quiz (whichever was added/updated most recently)
  const latestPostRaw = sortedPosts[0] || null
  const latestQuizRaw = sortedQuizzes[0] || null
  const latestPostTs = latestPostRaw
    ? Math.max(
        toMillis(latestPostRaw.publishedAt),
        toMillis(latestPostRaw.createdAt),
        Number(latestPostRaw.createdAtMs || 0),
        Number(latestPostRaw.updatedAtMs || 0),
      )
    : 0
  const latestQuizTs = latestQuizRaw ? getQuizTime(latestQuizRaw) : 0
  const useQuizAsLatest = Boolean(latestQuizRaw && latestQuizTs > latestPostTs)

  let latestPost = null

  if (useQuizAsLatest) {
    const q = latestQuizRaw
    const qDateFormatted = latestQuizTs
      ? `${new Date(latestQuizTs).getDate()} ${monthsShort[new Date(latestQuizTs).getMonth()]} ${new Date(latestQuizTs).getFullYear()}`
      : 'Recently'
    const qSlug = String(q.slug || '').trim().toLowerCase()
    const qTitle = String(q.title || '').trim()
    const quizEvents = events.filter(
      (e) =>
        isView(e) &&
        (e.targetId === q.id ||
          e.targetId === `quiz:${q.id}` ||
          e.targetId === `practice:${q.id}` ||
          e.targetId === `ncert:${q.id}` ||
          (qSlug &&
            (e.targetId === `quiz:${qSlug}` ||
              e.targetId === `practice:${qSlug}` ||
              e.targetId === `ncert:${qSlug}`)) ||
          (qTitle && (e.targetTitle === qTitle || String(e.targetTitle || '').startsWith(`${qTitle} - `)))),
    )
    const itemType = String(q.itemType || '').toLowerCase()
    const kind = itemType === 'practice' ? 'Practice' : itemType === 'ncert' ? 'NCERT' : 'Quiz'

    const quizDailyMap = new Map()
    for (let i = effectiveDays - 1; i >= 0; i--) {
      const targetMs = endMs - i * 86400000
      const iso = formatIsoDay(targetMs)
      quizDailyMap.set(iso, {
        date: formatDayLabel(targetMs),
        isoDate: iso,
        views: 0,
      })
    }
    quizEvents.forEach((e) => {
      const iso = formatIsoDay(e.ms)
      const row = quizDailyMap.get(iso)
      if (row) row.views += 1
    })

    latestPost = {
      id: q.id,
      kind,
      title: qTitle || 'Untitled Quiz',
      author: q.createdByName || q.author || 'Swadhyay Admin',
      date: qDateFormatted,
      views: quizEvents.length,
      dailySeries: Array.from(quizDailyMap.values()).sort((a, b) => a.isoDate.localeCompare(b.isoDate)),
    }
  } else if (latestPostRaw) {
    const postCreatedAt = latestPostTs || toMillis(latestPostRaw.publishedAt) || toMillis(latestPostRaw.createdAt)
    const postDateFormatted = postCreatedAt
      ? `${new Date(postCreatedAt).getDate()} ${monthsShort[new Date(postCreatedAt).getMonth()]} ${new Date(postCreatedAt).getFullYear()}`
      : 'Recently'

    const postEvents = events.filter(
      (e) => e.targetId === latestPostRaw.id || e.targetTitle === latestPostRaw.title,
    )
    const latestPostViews = (Number(latestPostRaw.views) || 0) + postEvents.length

    const postDailyMap = new Map()
    for (let i = effectiveDays - 1; i >= 0; i--) {
      const targetMs = endMs - i * 86400000
      const iso = formatIsoDay(targetMs)
      postDailyMap.set(iso, {
        date: formatDayLabel(targetMs),
        isoDate: iso,
        views: 0,
      })
    }
    postEvents.forEach((e) => {
      const iso = formatIsoDay(e.ms)
      const row = postDailyMap.get(iso)
      if (row) row.views += 1
    })

    latestPost = {
      id: latestPostRaw.id,
      kind: 'Post',
      title: latestPostRaw.title || 'Untitled Post',
      author: latestPostRaw.author || 'Pradeep Jadaun',
      date: postDateFormatted,
      views: latestPostViews,
      dailySeries: Array.from(postDailyMap.values()).sort((a, b) => a.isoDate.localeCompare(b.isoDate)),
    }
  }

  // Posts List (Postwise views + unique users)
  const postsList = sortedPosts.map((p) => {
    const pSlug = String(p.slug || '').trim().toLowerCase()
    const postEvents = events.filter(
      (e) =>
        isView(e) &&
        (e.targetId === p.id ||
          (pSlug && e.targetId === `post:${pSlug}`) ||
          (p.title && e.targetTitle === p.title)),
    )
    const totalViews = (Number(p.views) || 0) + postEvents.length
    const uniqueUsers = new Set(postEvents.map(getEventViewerKey).filter(Boolean)).size
    const titleTrimmed = String(p.title || 'Post').trim()
    const firstChar = titleTrimmed.charAt(0).toUpperCase() || 'P'
    const postDate = toMillis(p.publishedAt) || toMillis(p.createdAt)
    const formattedDate = postDate
      ? `${new Date(postDate).getDate()} ${monthsShort[new Date(postDate).getMonth()]} ${new Date(postDate).getFullYear()}`
      : ''

    return {
      id: p.id,
      title: titleTrimmed,
      initial: firstChar,
      author: p.author || 'P',
      views: totalViews,
      uniqueUsers,
      date: formattedDate,
      slug: p.slug || '',
      category: p.category || '',
    }
  })
    .filter((p) => p.views > 0 || p.uniqueUsers > 0)
    .sort((a, b) => b.views - a.views)

  // Pagewise List (all tracked page_view + CMS pages)
  const pageStatsMap = new Map()
  pages.forEach((pg) => {
    const slug = String(pg.slug || pg.id || '').trim().toLowerCase()
    if (!slug) return
    const key = `page:${slug}`
    pageStatsMap.set(key, {
      id: pg.id,
      key,
      title: pg.title || slug,
      path: `/page/${slug}`,
      views: 0,
      viewers: new Set(),
    })
  })
  pageViews.forEach((e) => {
    const rawKey = String(e.targetId || e.targetTitle || 'home').trim()
    if (rawKey.startsWith('post:')) return
    const normKey = rawKey.toLowerCase()
    let entry = pageStatsMap.get(normKey)
    if (!entry) {
      const cleanLabel = String(e.targetTitle || rawKey).replace(/^page:/i, '')
      entry = {
        id: rawKey,
        key: normKey,
        title: cleanLabel,
        path: rawKey.startsWith('page:') ? `/page/${rawKey.slice(5)}` : `/${rawKey}`,
        views: 0,
        viewers: new Set(),
      }
      pageStatsMap.set(normKey, entry)
    } else if (e.targetTitle && e.targetTitle !== 'page' && entry.title === entry.key) {
      entry.title = e.targetTitle
    }
    entry.views += 1
    const vk = getEventViewerKey(e)
    if (vk) entry.viewers.add(vk)
  })
  contentViews
    .filter((e) => e.category === 'page')
    .forEach((e) => {
      const matched = pages.find((pg) => pg.id === e.targetId)
      const slug = String(matched?.slug || e.targetId || '').toLowerCase()
      const key = `page:${slug}`
      const entry = pageStatsMap.get(key)
      if (entry) {
        const vk = getEventViewerKey(e)
        if (vk) entry.viewers.add(vk)
      }
    })
  const pagesList = Array.from(pageStatsMap.values())
    .map((p) => ({
      id: p.id,
      title: p.title,
      path: p.path,
      views: p.views,
      uniqueUsers: p.viewers.size,
    }))
    .filter((p) => p.views > 0 || p.uniqueUsers > 0)
    .sort((a, b) => b.views - a.views)

  const periodTotalViews = dailySeries.reduce((sum, d) => sum + d.views, 0)

  // Quiz analytics (Quizwise views + attempts + unique users)
  const getQuizActorKey = (q) =>
    (q.uid && q.uid !== 'guest_user' ? q.uid : '') ||
    (q.userId && q.userId !== 'guest_user' ? q.userId : '') ||
    String(q.studentName || q.userName || q.name || '').trim().toLowerCase()

  const uniqueQuizUsers = new Set(
    quizResults.map(getQuizActorKey).filter(Boolean),
  ).size
  const avgQuizScore = quizResults.length
    ? Math.round(
        quizResults.reduce((acc, q) => acc + Number(q.percentage || 0), 0) /
          quizResults.length,
      )
    : 0
  const avgQuizDuration = quizResults.length
    ? Math.round(
        quizResults.reduce((acc, q) => acc + Number(q.durationSeconds || 0), 0) /
          quizResults.length,
      )
    : 0

  const quizStatsMap = new Map()
  quizzes.forEach((qz) => {
    const qKey = String(qz.id || qz.slug || qz.title || '').trim()
    if (!qKey) return
    quizStatsMap.set(qz.id, {
      id: qz.id,
      name: qz.title || qz.slug || 'Quiz',
      views: 0,
      attempts: 0,
      totalPct: 0,
      viewers: new Set(),
      attempters: new Set(),
    })
  })
  events
    .filter((e) => (e.eventType === 'content_view' && e.category === 'quiz') || e.eventType === 'quiz_attempt')
    .forEach((e) => {
      let entry = quizStatsMap.get(e.targetId)
      if (!entry) {
        entry = Array.from(quizStatsMap.values()).find((x) => x.name === e.targetTitle)
      }
      if (!entry) {
        entry = {
          id: e.targetId || e.targetTitle || 'quiz',
          name: e.targetTitle || e.targetId || 'Quiz',
          views: 0,
          attempts: 0,
          totalPct: 0,
          viewers: new Set(),
          attempters: new Set(),
        }
        quizStatsMap.set(entry.id, entry)
      }
      if (e.eventType === 'content_view') {
        entry.views += 1
        const vk = getEventViewerKey(e)
        if (vk) entry.viewers.add(vk)
      }
    })
  quizResults.forEach((q) => {
    const qId = q.quizId || ''
    const title = q.quizTitle || q.quizId || 'Quiz'
    let entry = quizStatsMap.get(qId) || Array.from(quizStatsMap.values()).find((x) => x.name === title)
    if (!entry) {
      entry = {
        id: qId || title,
        name: title,
        views: 0,
        attempts: 0,
        totalPct: 0,
        viewers: new Set(),
        attempters: new Set(),
      }
      quizStatsMap.set(entry.id, entry)
    }
    entry.attempts += 1
    entry.totalPct += Number(q.percentage || 0)
    const ak = getQuizActorKey(q)
    if (ak) entry.attempters.add(ak)
  })

  const quizzesList = Array.from(quizStatsMap.values())
    .map((item) => {
      const uniqueAll = new Set([...item.viewers, ...item.attempters]).size
      return {
        id: item.id,
        name: item.name,
        views: Math.max(item.views, item.attempts),
        attempts: item.attempts,
        uniqueUsers: uniqueAll || item.attempters.size,
        avgScore: item.attempts ? Math.round(item.totalPct / item.attempts) : 0,
      }
    })
    .filter((q) => q.views > 0 || q.uniqueUsers > 0 || q.attempts > 0)
    .sort((a, b) => (b.views + b.attempts) - (a.views + a.attempts))

  const quizLeaderboard = quizzesList
    .filter((q) => q.attempts > 0)
    .sort((a, b) => b.attempts - a.attempts)

  // PDF document stats
  const docStatsMap = new Map()
  ;[...pdfViews, ...pdfDownloads].forEach((e) => {
    const title = e.targetTitle || e.targetId || 'Document'
    const row = docStatsMap.get(title) || {
      title,
      className: e.className || 'General',
      subject: e.subject || 'General',
      views: 0,
      downloads: 0,
    }
    if (e.eventType === 'pdf_view') row.views += 1
    else row.downloads += 1
    docStatsMap.set(title, row)
  })
  const documentStats = Array.from(docStatsMap.values()).sort(
    (a, b) => b.downloads + b.views - (a.downloads + a.views),
  )

  // Category & content engagement
  const categoryMap = new Map()
  contentViews.forEach((e) => {
    const cat = e.category || 'General'
    categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1)
  })
  const categoryEngagement = Array.from(categoryMap.entries()).map(([name, value]) => ({
    name,
    value,
  }))

  const readingTimes = contentViews
    .map((e) => Number(e.durationSeconds || 0))
    .filter((s) => s > 0)
  const avgReadingTimeSec = readingTimes.length
    ? Math.round(readingTimes.reduce((a, b) => a + b, 0) / readingTimes.length)
    : 0

  // Referrer Sources, Channels, Referring URLs & Search Queries (Deep Intelligence)
  const getLandingLabel = (e) => {
    const rawTitle = String(e.targetTitle || '').trim()
    const rawId = String(e.targetId || '').trim()
    if (rawTitle && rawTitle !== 'page' && rawTitle !== 'home') return rawTitle
    if (rawId) return rawId.replace(/^(page|post):/i, '') || 'Home'
    return 'Home'
  }

  const parseUrlMeta = (rawUrl) => {
    if (!rawUrl || rawUrl.startsWith('utm:')) {
      return { utmSource: rawUrl.startsWith('utm:') ? rawUrl.slice(4) : '', utmMedium: '', utmCampaign: '' }
    }
    try {
      const u = new URL(rawUrl)
      return {
        utmSource: u.searchParams.get('utm_source') || '',
        utmMedium: u.searchParams.get('utm_medium') || '',
        utmCampaign: u.searchParams.get('utm_campaign') || '',
      }
    } catch {
      return { utmSource: '', utmMedium: '', utmCampaign: '' }
    }
  }

  const refDomainMap = new Map()
  const channelMap = new Map()
  const refUrlMap = new Map()
  const searchQueryMap = new Map()

  const ensureReferrerBucket = (dom, rUrl = '') => {
    let entry = refDomainMap.get(dom)
    if (!entry) {
      entry = {
        name: dom,
        channel: classifyTrafficChannel(dom, rUrl),
        count: 0,
        pageViews: 0,
        contentViews: 0,
        visitors: new Set(),
        sessions: new Set(),
        quizAttempts: 0,
        pdfActions: 0,
        durationSum: 0,
        durationCount: 0,
        landingPages: new Map(),
        urls: new Map(),
        lastSeenMs: 0,
      }
      refDomainMap.set(dom, entry)
    }
    return entry
  }

  const ensureChannelBucket = (channelName) => {
    let ch = channelMap.get(channelName)
    if (!ch) {
      ch = {
        channel: channelName,
        visits: 0,
        visitors: new Set(),
        sessions: new Set(),
        quizAttempts: 0,
        pdfActions: 0,
        durationSum: 0,
        durationCount: 0,
        landingPages: new Map(),
      }
      channelMap.set(channelName, ch)
    }
    return ch
  }

  const viewEventsForRef = events.filter((e) => e.eventType === 'page_view' || e.eventType === 'content_view')
  const viewVisitorsSet = new Set()

  viewEventsForRef.forEach((e) => {
    const dom = String(e.referrerDomain || '').trim() || 'Direct / Bookmark'
    const rUrl = String(e.referrerUrl || '').trim()
    const channelName = classifyTrafficChannel(dom, rUrl)
    const vk = getEventViewerKey(e)
    const sid = String(e.sessionId || '').trim()
    const landing = getLandingLabel(e)
    const dur = Number(e.durationSeconds || 0)

    if (vk) viewVisitorsSet.add(vk)

    const refEntry = ensureReferrerBucket(dom, rUrl)
    refEntry.count += 1
    if (e.eventType === 'page_view') refEntry.pageViews += 1
    else refEntry.contentViews += 1
    if (vk) refEntry.visitors.add(vk)
    if (sid) refEntry.sessions.add(sid)
    if (dur > 0) {
      refEntry.durationSum += dur
      refEntry.durationCount += 1
    }
    if (e.ms && e.ms > refEntry.lastSeenMs) refEntry.lastSeenMs = e.ms
    refEntry.landingPages.set(landing, (refEntry.landingPages.get(landing) || 0) + 1)
    if (rUrl) {
      refEntry.urls.set(rUrl, (refEntry.urls.get(rUrl) || 0) + 1)
    }

    const chEntry = ensureChannelBucket(channelName)
    chEntry.visits += 1
    if (vk) chEntry.visitors.add(vk)
    if (sid) chEntry.sessions.add(sid)
    if (dur > 0) {
      chEntry.durationSum += dur
      chEntry.durationCount += 1
    }
    chEntry.landingPages.set(landing, (chEntry.landingPages.get(landing) || 0) + 1)

    if (rUrl) {
      let urlEntry = refUrlMap.get(rUrl)
      if (!urlEntry) {
        const meta = parseUrlMeta(rUrl)
        urlEntry = {
          url: rUrl,
          domain: dom,
          channel: channelName,
          count: 0,
          visitors: new Set(),
          landingPages: new Map(),
          utmSource: meta.utmSource,
          utmMedium: meta.utmMedium,
          utmCampaign: meta.utmCampaign,
          lastSeenMs: 0,
        }
        refUrlMap.set(rUrl, urlEntry)
      }
      urlEntry.count += 1
      if (vk) urlEntry.visitors.add(vk)
      urlEntry.landingPages.set(landing, (urlEntry.landingPages.get(landing) || 0) + 1)
      if (e.ms && e.ms > urlEntry.lastSeenMs) urlEntry.lastSeenMs = e.ms
    }
  })

  // Attribute engagement events (quiz_attempt, pdf_view, pdf_download) to referrer/channel
  events.forEach((e) => {
    if (e.eventType !== 'quiz_attempt' && e.eventType !== 'pdf_view' && e.eventType !== 'pdf_download') return
    const dom = String(e.referrerDomain || '').trim() || 'Direct / Bookmark'
    const rUrl = String(e.referrerUrl || '').trim()
    const channelName = classifyTrafficChannel(dom, rUrl)
    const refEntry = refDomainMap.get(dom)
    const chEntry = channelMap.get(channelName)
    if (e.eventType === 'quiz_attempt') {
      if (refEntry) refEntry.quizAttempts += 1
      if (chEntry) chEntry.quizAttempts += 1
    } else {
      if (refEntry) refEntry.pdfActions += 1
      if (chEntry) chEntry.pdfActions += 1
    }
  })

  let totalSearchQueryEvents = 0
  events.forEach((e) => {
    const q = String(e.searchQuery || '').trim()
    if (!q) return
    totalSearchQueryEvents += 1
    const isSite = e.eventType === 'site_search'
    const src = isSite ? 'Site Search' : e.referrerDomain || 'External Search'
    const type = isSite ? 'Site Search' : 'External / UTM'
    const key = `${q.toLowerCase()}__${src}`
    const vk = getEventViewerKey(e)
    let prev = searchQueryMap.get(key)
    if (!prev) {
      prev = {
        query: q,
        source: src,
        type,
        count: 0,
        users: new Set(),
        lastSearchedMs: 0,
      }
      searchQueryMap.set(key, prev)
    }
    prev.count += 1
    if (vk) prev.users.add(vk)
    if (e.ms && e.ms > prev.lastSearchedMs) prev.lastSearchedMs = e.ms
  })

  const totalRefVisits = viewEventsForRef.length || 1
  const topReferrers = Array.from(refDomainMap.values())
    .map((item) => {
      const topLandingPages = Array.from(item.landingPages.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([title, count]) => ({ title, count }))
      const referringUrls = Array.from(item.urls.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([url, count]) => ({ url, count }))
      return {
        name: item.name,
        channel: item.channel,
        count: item.count,
        pct: Math.round((item.count / totalRefVisits) * 100),
        uniqueVisitors: item.visitors.size,
        sessions: item.sessions.size,
        pageViews: item.pageViews,
        contentViews: item.contentViews,
        quizAttempts: item.quizAttempts,
        pdfActions: item.pdfActions,
        avgDurationSec: item.durationCount ? Math.round(item.durationSum / item.durationCount) : 0,
        topLandingPage: topLandingPages[0]?.title || '-',
        topLandingPages,
        referringUrls,
        lastSeenMs: item.lastSeenMs,
      }
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 25)

  const trafficChannels = Array.from(channelMap.values())
    .map((ch) => {
      const topLanding = Array.from(ch.landingPages.entries()).sort((a, b) => b[1] - a[1])[0]
      return {
        channel: ch.channel,
        visits: ch.visits,
        pct: Math.round((ch.visits / totalRefVisits) * 100),
        uniqueVisitors: ch.visitors.size,
        sessions: ch.sessions.size,
        quizAttempts: ch.quizAttempts,
        pdfActions: ch.pdfActions,
        avgDurationSec: ch.durationCount ? Math.round(ch.durationSum / ch.durationCount) : 0,
        topLandingPage: topLanding ? topLanding[0] : '-',
      }
    })
    .sort((a, b) => b.visits - a.visits)

  const totalExternalUrlVisits = Array.from(refUrlMap.values()).reduce((sum, u) => sum + u.count, 0) || 1
  const topReferringUrls = Array.from(refUrlMap.values())
    .map((u) => {
      const topLanding = Array.from(u.landingPages.entries()).sort((a, b) => b[1] - a[1])[0]
      return {
        url: u.url,
        domain: u.domain,
        channel: u.channel,
        count: u.count,
        pct: Math.round((u.count / totalExternalUrlVisits) * 100),
        uniqueVisitors: u.visitors.size,
        topLandingPage: topLanding ? topLanding[0] : '-',
        utmSource: u.utmSource,
        utmMedium: u.utmMedium,
        utmCampaign: u.utmCampaign,
        lastSeenMs: u.lastSeenMs,
      }
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 30)

  const topSearchQueries = Array.from(searchQueryMap.values())
    .map((sq) => ({
      query: sq.query,
      source: sq.source,
      type: sq.type,
      count: sq.count,
      uniqueUsers: sq.users.size,
      lastSearchedMs: sq.lastSearchedMs,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 40)

  const directChannel = channelMap.get('Direct')
  const searchChannel = channelMap.get('Organic Search')
  const socialChannel = channelMap.get('Social & Messaging')
  const directVisits = directChannel?.visits || 0
  const externalVisits = Math.max(0, viewEventsForRef.length - directVisits)
  const trafficOverview = {
    totalVisits: viewEventsForRef.length,
    uniqueVisitors: viewVisitorsSet.size,
    directVisits,
    directPct: viewEventsForRef.length ? Math.round((directVisits / viewEventsForRef.length) * 100) : 0,
    externalVisits,
    externalPct: viewEventsForRef.length ? Math.round((externalVisits / viewEventsForRef.length) * 100) : 0,
    searchEngineVisits: searchChannel?.visits || 0,
    socialVisits: socialChannel?.visits || 0,
    totalSearchQueries: totalSearchQueryEvents,
    uniqueSearchTerms: topSearchQueries.length,
    uniqueReferringUrls: refUrlMap.size,
  }

  return {
    topCounters,
    latestPost,
    postsList,
    pagesList,
    quizzesList,
    periodTotalViews,
    overview: {
      totalVisitors: uniqueVisitors,
      totalPageViews: pageViews.length,
      registeredUsers: users.length,
      dau,
      mau,
      totalQuizAttempts: quizResults.length,
      totalPdfViews: pdfViews.length,
      totalPdfDownloads: pdfDownloads.length,
      totalContentViews: contentViews.length,
      totalComments: comments.length,
      publishedPosts: posts.filter((p) => p.status === 'published').length,
      ncertItems: ncert.length,
      avgReadingTimeSec,
    },
    quiz: {
      totalAttempts: quizResults.length,
      uniqueParticipants: uniqueQuizUsers,
      avgScore: avgQuizScore,
      avgCompletionSec: avgQuizDuration,
      mostAttempted: quizLeaderboard.slice(0, 6),
      leastAttempted: [...quizLeaderboard].reverse().slice(0, 5),
    },
    dailySeries,
    hourlySeries,
    documentStats,
    categoryEngagement,
    trafficOverview,
    trafficChannels,
    topReferrers,
    topReferringUrls,
    topSearchQueries,
  }
}

export async function fetchAllTimePageViews() {
  if (!PAUSE_RTDB_ANALYTICS && rtdb) {
    try {
      const snap = await get(ref(rtdb, 'analytics/pageViews'))
      if (snap.exists()) {
        return Number(snap.val() || 0)
      }
    } catch {}
  }

  const [pvRes, postsList] = await Promise.all([
    WORKER_API_URL
      ? fetch(`${WORKER_API_URL}/api/public/analytics/pageviews`)
          .then((r) => (r.ok ? r.json() : { count: 0 }))
          .catch(() => ({ count: 0 }))
      : Promise.resolve({ count: 0 }),
    listPublishedPosts().catch(() => []),
  ])

  const eventViews = Number(pvRes?.count || 0)
  const postsBaseViews = (Array.isArray(postsList) ? postsList : [])
    .reduce((sum, p) => sum + Number(p.views || 0), 0)

  const total = eventViews + postsBaseViews
  if (!PAUSE_RTDB_ANALYTICS && rtdb && total > 0) {
    set(ref(rtdb, 'analytics/pageViews'), total).catch(() => {})
  }
  return total
}

export async function fetchDashboardAnalyticsSummary() {
  let rtdbPageViews = null
  if (!PAUSE_RTDB_ANALYTICS && rtdb) {
    try {
      const rtdbSnap = await get(ref(rtdb, 'analytics/pageViews'))
      if (rtdbSnap.exists()) {
        rtdbPageViews = Number(rtdbSnap.val() || 0)
      }
    } catch {}
  }

  const [d1Summary, postsList, quizzesList] = await Promise.all([
    WORKER_API_URL
      ? callWorkerApi('/api/admin/analytics/summary').catch(() => ({ pageViewsCount: 0, attempts: [] }))
      : Promise.resolve({ pageViewsCount: 0, attempts: [] }),
    listPublishedPosts().catch(() => []),
    listPublishedQuizzes('quizzes').catch(() => []),
  ])

  const publishedPosts = (Array.isArray(postsList) ? postsList : [])
    .filter((p) => p.status === 'published' && !p.deletedAt)

  const postsBaseViews = publishedPosts.reduce((sum, p) => sum + Number(p.views || 0), 0)
  let allTimePageViews
  if (rtdbPageViews !== null) {
    allTimePageViews = rtdbPageViews
  } else {
    const totalEventsCount = Number(d1Summary?.pageViewsCount || 0)
    allTimePageViews = totalEventsCount + postsBaseViews
    if (!PAUSE_RTDB_ANALYTICS && rtdb && allTimePageViews > 0) {
      set(ref(rtdb, 'analytics/pageViews'), allTimePageViews).catch(() => {})
    }
  }

  const topPosts = publishedPosts
    .map((p) => ({
      id: p.id,
      title: String(p.title || 'Untitled Post').trim(),
      views: Number(p.views) || 0,
    }))
    .filter((p) => p.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 5)

  const quizTitleById = new Map()
  ;(Array.isArray(quizzesList) ? quizzesList : []).forEach((q) => {
    quizTitleById.set(q.id, String(q.title || q.slug || q.id).trim())
  })

  const seenQuizSigs = new Set()
  const quizAttemptsMap = new Map()

  ;(Array.isArray(d1Summary?.attempts) ? d1Summary.attempts : []).forEach((data) => {
    if (!data) return
    const ms = Number(data.createdAtMs || 0) || toMillis(data.submittedAt || data.createdAt || data.date)
    const actorKey =
      (data.uid && data.uid !== 'guest_user' ? data.uid : '') ||
      String(data.studentName || data.userName || data.name || 'guest')
        .trim()
        .toLowerCase()
    const qKey = data.quizId || data.quizTitle || 'quiz'
    const scoreVal = data.score ?? data.marksObtained ?? 0
    const sig = ms
      ? `${actorKey}_${qKey}_${Math.floor(ms / 5000)}_${scoreVal}`
      : `${actorKey}_${qKey}_${data.id}`
    if (seenQuizSigs.has(sig)) return
    seenQuizSigs.add(sig)

    const qId = String(data.quizId || '').trim()
    const resolvedTitle =
      (qId && quizTitleById.get(qId)) ||
      String(data.quizTitle || data.quizName || qId || 'Practice Quiz').trim()
    const mapKey = qId || resolvedTitle.toLowerCase()

    const prev = quizAttemptsMap.get(mapKey) || {
      id: mapKey,
      name: resolvedTitle,
      attempts: 0,
    }
    prev.attempts += 1
    quizAttemptsMap.set(mapKey, prev)
  })

  const topQuizzes = Array.from(quizAttemptsMap.values())
    .filter((q) => q.attempts > 0)
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 5)

  return {
    allTimePageViews,
    topQuizzes,
    topPosts,
  }
}
