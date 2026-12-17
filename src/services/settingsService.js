import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase.js'
import { logActivity } from './auditService.js'
import { normalizeRtdbList, readWithRtdbFallback, writeRtdbNode } from './rtdbHelper.js'

const SETTINGS_RTDB_PATH = 'settings/general'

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
