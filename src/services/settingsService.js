import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase.js'
import { logActivity } from './auditService.js'
import { normalizeRtdbList, readWithRtdbFallback, writeRtdbNode } from './rtdbHelper.js'
import { clearWebsiteCachesPreserveAuth, setLocalCacheEpoch } from '../utils/clientCache.js'

const SETTINGS_RTDB_PATH = 'settings/general'

const PUBLIC_CACHE_NODES_TO_PURGE = [
  'public_cache/published_posts',
  'public_cache/published_pages',
  'public_cache/categories',
  'public_cache/published_ncert',
  'public_cache/published_pyq',
  'public_cache/published_notes',
  'public_cache/published_quizzes_quizzes',
  'public_cache/menus',
  'settings/exam_dates',
  'settings/exam_countdown_table',
  'settings/seo_global',
  'settings/seo_robots',
  'settings/comments',
]

export const DEFAULT_WEBSITE_SETTINGS = {
  siteName: 'Swadhyay',
  siteUrl: 'https://swadhyay.in',
  tagline: 'NCERT, PYQ, Notes & Quizzes',
  description: 'A clean bilingual educational platform for Geography, History, NCERT & Quizzes.',
  contactEmail: 'contact@swadhyay.in',
  defaultLanguage: 'hi',
  defaultTheme: 'light',
  dateFormat: 'DD MMM YYYY',
  timezone: 'Asia/Kolkata',
  siteLogo: '',
  adminLogo: '',
  faviconUrl: '',
  pwaIconUrl: '',
  primaryColor: '#16a34a',
  secondaryColor: '#1b4f8a',
  defaultFont: 'system',
  headerStyle: 'sticky',
  footerText: '© Swadhyay.in — Learn with clarity.',
  socialLinks: [
    { id: 'telegram', label: 'Telegram', url: '' },
    { id: 'whatsapp', label: 'WhatsApp', url: '' },
    { id: 'youtube', label: 'YouTube', url: '' },
  ],
  maintenanceEnabled: false,
  maintenanceTitle: 'Swadhyay is undergoing scheduled maintenance',
  maintenanceMessage:
    'We are upgrading our study materials and quiz engine. We will be back online shortly.',
  allowAdminDuringMaintenance: true,
  postsPerPage: 12,
  showLatestQuizzesOnHome: true,
  // Quiz page toggles
  showQuizOneLiner: true,
  showQuizSolvedPdf: true,
  showQuizUnsolvedPdf: true,
  // Practice page toggles
  showPracticeOneLiner: true,
  showPracticeSolvedPdf: true,
  showPracticeUnsolvedPdf: true,
  adsEnabled: false,
  forceCacheClearAt: 0,
  forceCacheClearBy: '',
}

function normalizeWebsiteSettings(data = {}) {
  const rawLinks = Array.isArray(data.socialLinks)
    ? data.socialLinks
    : data.socialLinks && typeof data.socialLinks === 'object'
      ? normalizeRtdbList(data.socialLinks)
      : null
  return {
    ...DEFAULT_WEBSITE_SETTINGS,
    ...data,
    socialLinks: rawLinks && rawLinks.length > 0 ? rawLinks : DEFAULT_WEBSITE_SETTINGS.socialLinks,
  }
}

export async function getWebsiteSettings() {
  try {
    return await readWithRtdbFallback({
      rtdbPath: SETTINGS_RTDB_PATH,
      normalizeRtdb: normalizeWebsiteSettings,
      toRtdbPayload: (data) => ({
        ...normalizeWebsiteSettings(data),
        updatedAtMs: Number(data?.updatedAtMs || Date.now()),
      }),
      firestoreFetcher: async () => {
        if (!db) return { ...DEFAULT_WEBSITE_SETTINGS }
        const snap = await getDoc(doc(db, 'website_settings', 'general'))
        if (!snap.exists()) return { ...DEFAULT_WEBSITE_SETTINGS }
        return normalizeWebsiteSettings(snap.data() || {})
      },
    })
  } catch {
    return { ...DEFAULT_WEBSITE_SETTINGS }
  }
}

export async function saveWebsiteSettings(settings, user) {
  if (!db) throw new Error('Firestore is not configured.')
  const payload = {
    ...DEFAULT_WEBSITE_SETTINGS,
    ...settings,
    updatedBy: user?.email || 'Admin',
    updatedAt: serverTimestamp(),
  }
  await setDoc(doc(db, 'website_settings', 'general'), payload, { merge: true })
  await writeRtdbNode(SETTINGS_RTDB_PATH, {
    ...DEFAULT_WEBSITE_SETTINGS,
    ...settings,
    updatedBy: user?.email || 'Admin',
    updatedAtMs: Date.now(),
  })
  await logActivity({
    user,
    role: user?.role || 'admin',
    action: 'WEBSITE_SETTINGS_UPDATED',
    module: 'settings',
    recordId: 'general',
    description: `Saved website settings (maintenance=${Boolean(payload.maintenanceEnabled)})`,
  })
  return payload
}

export async function saveQuizOneLinerGlobalSetting(showOneLiner, user, mode = 'quiz') {
  if (!db) throw new Error('Firestore is not configured.')
  const enabled = Boolean(showOneLiner)
  const key =
    mode === 'practice'
      ? 'showPracticeOneLiner'
      : mode === 'ncert'
        ? 'showNcertOneLiner'
        : 'showQuizOneLiner'
  await setDoc(
    doc(db, 'website_settings', 'general'),
    {
      [key]: enabled,
      updatedBy: user?.email || 'Admin',
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
  const current = await getWebsiteSettings()
  await writeRtdbNode(SETTINGS_RTDB_PATH, {
    ...current,
    [key]: enabled,
    updatedBy: user?.email || 'Admin',
    updatedAtMs: Date.now(),
  })
  try {
    const cached = localStorage.getItem('swadhyay_site_settings')
    const parsed = cached ? JSON.parse(cached) : {}
    localStorage.setItem(
      'swadhyay_site_settings',
      JSON.stringify({ ...parsed, [key]: enabled }),
    )
  } catch {
    // ignore storage errors
  }
}

export async function savePdfVisibilitySettings({ showSolvedPdf, showUnsolvedPdf }, user, mode = 'quiz') {
  if (!db) throw new Error('Firestore is not configured.')
  const solvedKey =
    mode === 'practice'
      ? 'showPracticeSolvedPdf'
      : mode === 'ncert'
        ? 'showNcertSolvedPdf'
        : 'showQuizSolvedPdf'
  const unsolvedKey =
    mode === 'practice'
      ? 'showPracticeUnsolvedPdf'
      : mode === 'ncert'
        ? 'showNcertUnsolvedPdf'
        : 'showQuizUnsolvedPdf'
  const payload = {
    [solvedKey]: Boolean(showSolvedPdf),
    [unsolvedKey]: Boolean(showUnsolvedPdf),
    updatedBy: user?.email || 'Admin',
    updatedAt: serverTimestamp(),
  }
  await setDoc(doc(db, 'website_settings', 'general'), payload, { merge: true })
  const current = await getWebsiteSettings()
  await writeRtdbNode(SETTINGS_RTDB_PATH, {
    ...current,
    [solvedKey]: payload[solvedKey],
    [unsolvedKey]: payload[unsolvedKey],
    updatedBy: user?.email || 'Admin',
    updatedAtMs: Date.now(),
  })
  try {
    const cached = localStorage.getItem('swadhyay_site_settings')
    const parsed = cached ? JSON.parse(cached) : {}
    localStorage.setItem(
      'swadhyay_site_settings',
      JSON.stringify({ ...parsed, [solvedKey]: payload[solvedKey], [unsolvedKey]: payload[unsolvedKey] }),
    )
  } catch {
    // ignore storage errors
  }
}

/**
 * Purge public R2/RTDB caches, re-seed fresh public content from Firestore, and
 * bump `forceCacheClearAt` so returning visitors automatically clear stale
 * site caches on their next visit while preserving their login session.
 */
export async function forceClearAllUsersCache(user) {
  if (!db) throw new Error('Firestore is not configured.')
  const clearedAt = Date.now()
  const clearedBy = user?.email || 'Admin'

  await clearWebsiteCachesPreserveAuth()

  await Promise.allSettled(
    PUBLIC_CACHE_NODES_TO_PURGE.map((path) => writeRtdbNode(path, null)),
  )

  const [cmsMod, eduMod, menuMod, examDatesMod] = await Promise.all([
    import('./cmsService.js'),
    import('./eduService.js'),
    import('./menuService.js'),
    import('./examDatesService.js'),
  ])

  await Promise.allSettled([
    cmsMod.listPublishedPosts(),
    cmsMod.listPublishedPages(),
    cmsMod.listCategories(),
    eduMod.listPublishedNcertItems(),
    eduMod.listPublishedPyqItems(),
    eduMod.listPublishedNotes(),
    eduMod.listPublishedQuizzes('quizzes'),
    menuMod.listMenuItems(),
    examDatesMod.listExamDates(),
    examDatesMod.listExamCountdownRows(),
  ])

  await setDoc(
    doc(db, 'website_settings', 'general'),
    {
      forceCacheClearAt: clearedAt,
      forceCacheClearBy: clearedBy,
      updatedBy: clearedBy,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )

  const snap = await getDoc(doc(db, 'website_settings', 'general'))
  const latestSettings = normalizeWebsiteSettings(snap.exists() ? snap.data() || {} : {})

  await writeRtdbNode(SETTINGS_RTDB_PATH, {
    ...latestSettings,
    forceCacheClearAt: clearedAt,
    forceCacheClearBy: clearedBy,
    updatedBy: clearedBy,
    updatedAtMs: clearedAt,
  })

  setLocalCacheEpoch(clearedAt)

  await logActivity({
    user,
    role: user?.role || 'admin',
    action: 'FORCE_CLEAR_USER_CACHE',
    module: 'settings',
    recordId: 'general',
    description: `Cleared public caches and bumped forceCacheClearAt=${clearedAt} for fresh visitor loads`,
  })

  return { clearedAt, clearedBy }
}
