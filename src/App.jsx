import { lazy, startTransition, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import Navigation from './components/Navigation.jsx'
import LeftSidebar from './components/LeftSidebar.jsx'
import MainContent from './components/MainContent.jsx'
import RightSidebar from './components/RightSidebar.jsx'
import OfflineBanner from './components/OfflineBanner.jsx'
import PcBackgroundAnimation from './components/PcBackgroundAnimation.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { PAUSE_AIR_LEADERBOARD, PUBLIC_CONTENT_SYNC_TTL_MS } from './config/featureFlags.js'
import { translations } from './i18n/translations.js'
import {
  listCategories,
  listPublishedPages,
  listPublishedPosts,
  subscribePublishedPages,
  subscribePublishedPosts,
} from './services/cmsService.js'
import {
  listPublishedNcertItems,
  listPublishedNotes,
  listPublishedPyqItems,
  listPublishedQuizzes,
  subscribePublishedQuizzes,
} from './services/eduService.js'
import {
  claimStudentCode,
  listLeaderboardEntries,
  loadUserPrefsByCode,
  saveUserPrefsByCode,
  sendUserPresence,
} from './services/studentService.js'
import {
  getOrCreateStudentCode,
  getStoredStudentCode,
  getStoredStudentName,
} from './utils/studentCode.js'
import {
  DEFAULT_MENU_ITEMS,
  listMenuItems,
  normalizeMenuPath,
  subscribeMenuItems,
} from './services/menuService.js'
import { trackAnalyticsEvent } from './services/analyticsService.js'
import { getGlobalSeoSettings } from './services/seoService.js'
import { getWebsiteSettings } from './services/settingsService.js'
import { listExamCountdownRows, listPublishedExamDates } from './services/examDatesService.js'
import { navigateToPath, normalizeRoutePath, pathForCategory, readAdminSection, readDynamicSlug, readHash } from './routes.js'
import Icon from './components/Icon.jsx'
import { idbGet, idbSet } from './utils/idbCache.js'
import { applyRemoteCacheEpochIfNeeded } from './utils/clientCache.js'

function isQuizModalCurrentlyOpen() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  return (
    Boolean(document.querySelector('.mqp-modal-backdrop')) ||
    window.history.state?.swadhyayModal === 'quiz-runner'
  )
}

function isAdminRouteActive() {
  if (typeof window === 'undefined') return false
  return window.location.pathname.startsWith('/admin') || window.location.hash.startsWith('#/admin')
}

function lazyWithRetry(importer, retries = 2, delayMs = 600) {
  return lazy(async () => {
    let lastError
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await importer()
      } catch (err) {
        lastError = err
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)))
        }
      }
    }
    throw lastError
  })
}

const AdminApp = lazyWithRetry(() => import('./admin/AdminApp.jsx'))

function safeSetCachedList(key, list = []) {
  const safeList = Array.isArray(list) ? list : []
  void idbSet(key, safeList)
  const PROTECTED_CACHE_KEYS = new Set([
    'swadhyay_cached_menus',
    'swadhyay_cached_cats',
    'swadhyay_site_settings',
  ])
  const writeLocal = () => {
    const payload = JSON.stringify(
      safeList.map((item) => {
        if (!item || typeof item !== 'object') return item
        const { questions: _q, content: _c, ...rest } = item
        return rest
      }),
    )
    try {
      localStorage.setItem(key, payload)
    } catch {
      try {
        for (let i = localStorage.length - 1; i >= 0; i -= 1) {
          const k = localStorage.key(i)
          if (
            k &&
            !PROTECTED_CACHE_KEYS.has(k) &&
            (k.startsWith('swadhyay_cached_') || k.startsWith('firestore_'))
          ) {
            localStorage.removeItem(k)
          }
        }
        if (PROTECTED_CACHE_KEYS.has(key)) {
          localStorage.setItem(key, payload)
        }
      } catch {}
    }
  }
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(writeLocal, { timeout: 2000 })
  } else {
    setTimeout(writeLocal, 0)
  }
}

function readCachedList(key) {
  try {
    const cached = localStorage.getItem(key)
    const parsed = cached ? JSON.parse(cached) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function readStored(key, allowed, fallback) {
  try {
    const value = localStorage.getItem(key)
    return allowed.includes(value) ? value : fallback
  } catch {
    return fallback
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* Storage can be unavailable in private browsing. The choice still applies for this visit. */
  }
}

function LiveClock() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  let h = time.getHours() % 12 || 12
  const hh = String(h).padStart(2, '0')
  const mm = String(time.getMinutes()).padStart(2, '0')
  const ss = String(time.getSeconds()).padStart(2, '0')
  const dirClass = ['down-up', 'left-right', 'up-down', 'right-left'][time.getMinutes() % 4]
  return (
    <div className="live-clock" aria-label="Current time" aria-live="off">
      <span className="clock-seg">{hh}</span>
      <span className="clock-colon">:</span>
      <span className="clock-seg">{mm}</span>
      <span className="clock-colon">:</span>
      <span className="clock-sec-wrap">
        <span className={`clock-sec clock-sec--${dirClass}`} key={ss}>{ss}</span>
      </span>
    </div>
  )
}

function pageTitle(
  t,
  view,
  routeSlug,
  publishedPosts,
  publishedPages,
  dynamicCategories,
  publishedQuizzes = [],
  publishedPracticeSets = [],
  publishedNcertQuizzes = [],
) {
  if (view === 'post') {
    const post = publishedPosts.find((p) => p.slug === routeSlug || p.id === routeSlug)
    return post?.seoTitle || post?.title || t.nav.home
  }
  if ((view === 'quiz' || view === 'practice') && routeSlug) {
    const allItems = [
      ...(publishedQuizzes || []),
      ...(publishedPracticeSets || []),
    ]
    const quiz = allItems.find((q) => q.slug === routeSlug || q.id === routeSlug)
    const suffix = view === 'practice' ? 'Practice' : 'Quiz'
    return quiz?.title ? `${quiz.title} - ${suffix}` : 'Practice Quiz'
  }
  if (view === 'timer') {
    return 'Exam Updates'
  }
  if (view === 'page') {
    const page = publishedPages.find((p) => p.slug === routeSlug || p.id === routeSlug)
    return page?.seoTitle || page?.title || t.nav.home
  }
  if (view === 'category') {
    const cat = dynamicCategories.find((c) => c.slug === routeSlug)
    return cat?.name || routeSlug || t.nav.home
  }
  if (t.nav[view]) return t.nav[view]
  if (t.student[view]) return t.student[view]
  if (view === 'notfound') return t.notFoundTitle
  return t.nav.home
}

function AdminLoginGate() {
  const { signInWithGoogle, authBusy, authError } = useAuth()
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg, #f1f5f9)', padding: 20 }}>
      <div style={{ maxWidth: 440, width: '100%', background: 'var(--surface, #ffffff)', padding: '36px 28px', borderRadius: 16, boxShadow: '0 8px 30px rgba(0,0,0,0.08)', textAlign: 'center', border: '1px solid var(--border, #e2e8f0)' }}>
        <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'rgba(37,99,235,0.1)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
          <span style={{ fontSize: 26 }}>🛡️</span>
        </div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0 0 8px', color: 'var(--text, #1e293b)' }}>Swadhyay Admin Portal</h2>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted, #64748b)', margin: '0 0 24px', lineHeight: 1.45 }}>
          यह क्षेत्र केवल अधिकृत एडमिन के लिए है। कृपया अपने एडमिन Google खाते से लॉगिन करें।
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          disabled={authBusy}
          style={{ width: '100%', height: 48, borderRadius: 999, background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.96rem', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: '0 4px 14px rgba(37,99,235,0.3)' }}
        >
          <span>{authBusy ? 'लॉगिन हो रहा है…' : 'Sign in as Admin (Google)'}</span>
        </button>
        {authError ? <p style={{ color: '#dc2626', fontSize: '0.84rem', marginTop: 12 }}>{authError}</p> : null}
        <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border, #e2e8f0)' }}>
          <a href="#/home" style={{ color: 'var(--text-muted, #64748b)', textDecoration: 'none', fontSize: '0.86rem' }}>← वेबसाइट पर वापस जाएँ (Back to Home)</a>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const {
    user,
    profile,
    isAdmin,
    authLoading,
    signInWithGoogle,
  } = useAuth()
  const initialView = readHash()
  const [theme, setTheme] = useState(() => readStored('swadhyay-theme', ['light', 'dark'], 'light'))
  const [adminTheme, setAdminTheme] = useState(() => readStored('swadhyay-admin-theme', ['light', 'dark'], 'dark'))
  const [lang, setLang] = useState(() => readStored('swadhyay-lang', ['en', 'hi'], 'hi'))
  const [view, setView] = useState(initialView)
  const [routeSlug, setRouteSlug] = useState(() => readDynamicSlug())
  const [adminSection, setAdminSection] = useState(() => readAdminSection())
  const [category, setCategory] = useState(initialView === 'geography' ? 'geography' : 'history')
  const [query, setQuery] = useState('')
  const [leftOpen, setLeftOpen] = useState(false)
  const [rightOpen, setRightOpen] = useState(false)

  // Live Firestore public hydration state
  const [publishedPosts, setPublishedPosts] = useState(() => readCachedList('swadhyay_cached_posts'))
  const [publishedPages, setPublishedPages] = useState(() => readCachedList('swadhyay_cached_pages'))
  const [pagesLoaded, setPagesLoaded] = useState(() => readCachedList('swadhyay_cached_pages').length > 0)
  const [dynamicCategories, setDynamicCategories] = useState(() => readCachedList('swadhyay_cached_cats'))
  const [catsLoaded, setCatsLoaded] = useState(() => readCachedList('swadhyay_cached_cats').length > 0)
  const [publishedNcert, setPublishedNcert] = useState([])
  const [publishedPyq, setPublishedPyq] = useState(() => readCachedList('swadhyay_cached_pyq'))
  const [publishedNotes, setPublishedNotes] = useState(() => readCachedList('swadhyay_cached_notes'))
  const [publishedQuizzes, setPublishedQuizzes] = useState(() => readCachedList('swadhyay_cached_quizzes'))
  const [publishedPracticeSets, setPublishedPracticeSets] = useState(() =>
    readCachedList('swadhyay_cached_practice_sets'),
  )
  const [publishedNcertQuizzes, setPublishedNcertQuizzes] = useState(() =>
    readCachedList('swadhyay_cached_ncert_quizzes'),
  )
  const [publishedCurrentAffairsQuizzes, setPublishedCurrentAffairsQuizzes] = useState(() =>
    readCachedList('swadhyay_cached_ca_quizzes'),
  )
  const [contentLoading, setContentLoading] = useState(() => {
    try {
      const hasPosts = Boolean(localStorage.getItem('swadhyay_cached_posts'))
      const hasPages = Boolean(localStorage.getItem('swadhyay_cached_pages'))
      const hasQuizzes = Boolean(localStorage.getItem('swadhyay_cached_quizzes'))
      return !(hasPosts || hasPages || hasQuizzes)
    } catch {
      return true
    }
  })
  const [menuItems, setMenuItems] = useState(() => {
    try {
      const cached = localStorage.getItem('swadhyay_cached_menus')
      const parsed = cached ? JSON.parse(cached) : []
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : []
    } catch {
      return []
    }
  })
  const [menusLoaded, setMenusLoaded] = useState(() => {
    try {
      const cached = localStorage.getItem('swadhyay_cached_menus')
      const parsed = cached ? JSON.parse(cached) : []
      return Array.isArray(parsed) && parsed.length > 0
    } catch {
      return false
    }
  })
  const [siteSettings, setSiteSettings] = useState(() => {
    try {
      const cached = localStorage.getItem('swadhyay_site_settings')
      return cached ? JSON.parse(cached) : null
    } catch {
      return null
    }
  })
  const [seoSettings, setSeoSettings] = useState(null)
  const [allIndiaRank, setAllIndiaRank] = useState(() => {
    if (PAUSE_AIR_LEADERBOARD) return '—'
    try {
      const cachedAir = localStorage.getItem('swadhyay_cached_air')
      return cachedAir ? cachedAir : '—'
    } catch {
      return '—'
    }
  })

  const fetchUserRank = useCallback(async () => {
    if (PAUSE_AIR_LEADERBOARD) {
      setAllIndiaRank('—')
      return
    }
    try {
      const list = await listLeaderboardEntries(user)
      const me = list.find((e) => e.isCurrentUser)
      const nextRank = me && me.rank ? String(me.rank) : '00'
      setAllIndiaRank(nextRank)
      try {
        localStorage.setItem('swadhyay_cached_air', nextRank)
      } catch {}
    } catch {
      setAllIndiaRank((prev) => (prev && prev !== '—' ? prev : '00'))
    }
  }, [user])

  useEffect(() => {
    let idleId = 0
    let timerId = 0
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(() => {
        void fetchUserRank()
      }, { timeout: 1200 })
    } else {
      timerId = window.setTimeout(() => {
        void fetchUserRank()
      }, 700)
    }
    const handleQuizDone = () => {
      fetchUserRank()
    }
    window.addEventListener('swadhyay_quiz_completed', handleQuizDone)
    window.addEventListener('swadhyay_student_code_changed', handleQuizDone)
    return () => {
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId)
      if (timerId) clearTimeout(timerId)
      window.removeEventListener('swadhyay_quiz_completed', handleQuizDone)
      window.removeEventListener('swadhyay_student_code_changed', handleQuizDone)
    }
  }, [fetchUserRank])

  useEffect(() => {
    if (isAdmin) return
    try {
      const code = getOrCreateStudentCode()
      const claimFlag = `swadhyay_id_claimed_${code}`
      if (code && !localStorage.getItem(claimFlag)) {
        localStorage.setItem(claimFlag, '1')
        void claimStudentCode(code, getStoredStudentName())
      }
    } catch {}
  }, [isAdmin])

  const skipScroll = useRef(true)
  const prevViewRef = useRef(initialView)
  const t = translations[lang]

  const updateCachedPosts = useCallback((list) => {
    if (Array.isArray(list)) {
      setPublishedPosts(list)
      safeSetCachedList('swadhyay_cached_posts', list)
    }
  }, [])

  const updateCachedPages = useCallback((list) => {
    if (Array.isArray(list)) {
      setPublishedPages(list)
      setPagesLoaded(true)
      safeSetCachedList('swadhyay_cached_pages', list)
    }
  }, [])

  const updateCachedMenus = useCallback((list) => {
    setMenusLoaded(true)
    if (Array.isArray(list) && list.length > 0) {
      setMenuItems(list)
      safeSetCachedList('swadhyay_cached_menus', list)
    } else if (Array.isArray(list)) {
      setMenuItems(DEFAULT_MENU_ITEMS)
      try {
        localStorage.removeItem('swadhyay_cached_menus')
      } catch {}
    }
  }, [])

  const updateCachedQuizzes = useCallback((list) => {
    if (Array.isArray(list)) {
      setPublishedQuizzes(list)
      safeSetCachedList('swadhyay_cached_quizzes', list)
    }
  }, [])

  const refreshPublicContent = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        listPublishedPosts(),
        listPublishedPages(),
        listCategories(),
        listPublishedNcertItems(),
        listPublishedPyqItems(),
        listPublishedNotes(),
        listPublishedQuizzes('quizzes', 'quiz'),
        listPublishedQuizzes('quizzes', 'practice'),
        listPublishedQuizzes('quizzes', 'ncert'),
        listPublishedQuizzes('quizzes', 'current_affairs'),
        listMenuItems(),
        getWebsiteSettings(),
        getGlobalSeoSettings(),
        listPublishedExamDates(),
        listExamCountdownRows(),
      ])
      const [postsRes, pagesRes, catsRes, ncertRes, pyqRes, notesRes, quizRes, practiceRes, ncertQuizRes, caQuizRes, menuRes, settingsRes, seoRes] = results
      if (postsRes.status === 'fulfilled') updateCachedPosts(postsRes.value)
      if (pagesRes.status === 'fulfilled') updateCachedPages(pagesRes.value)
      if (catsRes.status === 'fulfilled') {
        setDynamicCategories(catsRes.value)
        setCatsLoaded(true)
        safeSetCachedList('swadhyay_cached_cats', catsRes.value || [])
      }
      if (ncertRes.status === 'fulfilled') setPublishedNcert(ncertRes.value)
      if (pyqRes.status === 'fulfilled') {
        setPublishedPyq(pyqRes.value)
        try { localStorage.setItem('swadhyay_cached_pyq', JSON.stringify(pyqRes.value || [])) } catch {}
      }
      if (notesRes.status === 'fulfilled') {
        setPublishedNotes(notesRes.value)
        try { localStorage.setItem('swadhyay_cached_notes', JSON.stringify(notesRes.value || [])) } catch {}
      }
      if (quizRes.status === 'fulfilled') updateCachedQuizzes(quizRes.value)
      if (practiceRes.status === 'fulfilled') {
        setPublishedPracticeSets(practiceRes.value)
        safeSetCachedList('swadhyay_cached_practice_sets', practiceRes.value || [])
      }
      if (ncertQuizRes.status === 'fulfilled') {
        setPublishedNcertQuizzes(ncertQuizRes.value)
        safeSetCachedList('swadhyay_cached_ncert_quizzes', ncertQuizRes.value || [])
      }
      if (caQuizRes?.status === 'fulfilled') {
        setPublishedCurrentAffairsQuizzes(caQuizRes.value)
        safeSetCachedList('swadhyay_cached_ca_quizzes', caQuizRes.value || [])
      }
      if (menuRes.status === 'fulfilled') updateCachedMenus(menuRes.value)
      if (settingsRes.status === 'fulfilled' && settingsRes.value) {
        const latestSettings = settingsRes.value
        setSiteSettings(latestSettings)
        const adminActive = isAdminRouteActive()
        const cacheRes = await applyRemoteCacheEpochIfNeeded(latestSettings.forceCacheClearAt, {
          allowReload: !adminActive && !isQuizModalCurrentlyOpen(),
        })
        if (cacheRes.reloaded) return
        try { localStorage.setItem('swadhyay_site_settings', JSON.stringify(latestSettings)) } catch {}
        if (cacheRes.cleared && cacheRes.hadPriorCache && !adminActive) {
          void refreshPublicContent()
          return
        }
      }
      if (seoRes.status === 'fulfilled' && seoRes.value) {
        setSeoSettings(seoRes.value)
      }
      try {
        localStorage.setItem('swadhyay_public_sync_ts', String(Date.now()))
      } catch {}
    } finally {
      setContentLoading(false)
      setPagesLoaded(true)
      setMenusLoaded(true)
      setCatsLoaded(true)
    }
  }, [updateCachedPosts, updateCachedPages, updateCachedMenus, updateCachedQuizzes])

  useEffect(() => {
    let active = true
    Promise.all([
      idbGet('swadhyay_cached_pages'),
      idbGet('swadhyay_cached_posts'),
      idbGet('swadhyay_cached_quizzes'),
      idbGet('swadhyay_cached_menus'),
      idbGet('swadhyay_cached_cats'),
    ]).then(([idbPages, idbPosts, idbQuizzes, idbMenus, idbCats]) => {
      if (!active) return
      if (Array.isArray(idbPages) && idbPages.length > 0) {
        setPublishedPages((prev) => (prev && prev.length > 0 ? prev : idbPages))
        setPagesLoaded(true)
        setContentLoading(false)
      }
      if (Array.isArray(idbPosts) && idbPosts.length > 0) {
        setPublishedPosts((prev) => (prev && prev.length > 0 ? prev : idbPosts))
        setContentLoading(false)
      }
      if (Array.isArray(idbQuizzes) && idbQuizzes.length > 0) {
        setPublishedQuizzes((prev) => (prev && prev.length > 0 ? prev : idbQuizzes))
      }
      if (Array.isArray(idbMenus) && idbMenus.length > 0) {
        setMenuItems((prev) => (prev && prev.length > 0 ? prev : idbMenus))
        setMenusLoaded(true)
      }
      if (Array.isArray(idbCats) && idbCats.length > 0) {
        setDynamicCategories((prev) => (prev && prev.length > 0 ? prev : idbCats))
        setCatsLoaded(true)
      }
    })
    const safetyTimer = setTimeout(() => {
      if (active) {
        setContentLoading(false)
        setPagesLoaded(true)
        setMenusLoaded(true)
        setCatsLoaded(true)
      }
    }, 35000)

    const runSecondaryFetches = () => {
      if (!active) return []
      const deferred = []
      if (!needsNcertNow) {
        deferred.push(
          listPublishedNcertItems()
            .then((list) => {
              if (active) startTransition(() => setPublishedNcert(list))
            })
            .catch(() => {}),
          listPublishedQuizzes('quizzes', 'ncert')
            .then((list) => {
              if (!active) return
              startTransition(() => setPublishedNcertQuizzes(list))
              safeSetCachedList('swadhyay_cached_ncert_quizzes', list || [])
            })
            .catch(() => {}),
          listPublishedQuizzes('quizzes', 'current_affairs')
            .then((list) => {
              if (!active) return
              startTransition(() => setPublishedCurrentAffairsQuizzes(list))
              safeSetCachedList('swadhyay_cached_ca_quizzes', list || [])
            })
            .catch(() => {}),
        )
      }
      if (!needsPyqNow) {
        deferred.push(
          listPublishedPyqItems()
            .then((list) => {
              if (!active) return
              startTransition(() => setPublishedPyq(list))
              try { localStorage.setItem('swadhyay_cached_pyq', JSON.stringify(list || [])) } catch {}
            })
            .catch(() => {}),
        )
      }
      if (!needsNotesNow) {
        deferred.push(
          listPublishedNotes()
            .then((list) => {
              if (!active) return
              startTransition(() => setPublishedNotes(list))
              try { localStorage.setItem('swadhyay_cached_notes', JSON.stringify(list || [])) } catch {}
              if (Array.isArray(list) && list.length > 0) setContentLoading(false)
            })
            .catch(() => {}),
        )
      }
      if (!needsTimerNow) {
        deferred.push(
          listPublishedExamDates().catch(() => {}),
          listExamCountdownRows().catch(() => {}),
        )
      }
      return deferred
    }

    const startView = readHash()
    const needsNcertNow = startView === 'ncert'
    const needsPyqNow = startView === 'pyq'
    const needsNotesNow = startView === 'notes'
    const needsQuizzesNow = startView === 'quiz' || startView === 'home'
    const needsPracticeNow = startView === 'practice'
    const needsTimerNow = startView === 'timer'

    const pMenus = listMenuItems()
      .then((list) => {
        if (active) updateCachedMenus(list)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setMenusLoaded(true)
      })

    const pCats = listCategories()
      .then((list) => {
        if (!active) return
        setDynamicCategories(list)
        setCatsLoaded(true)
        safeSetCachedList('swadhyay_cached_cats', list || [])
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCatsLoaded(true)
      })

    const pPosts = listPublishedPosts()
      .then((list) => {
        if (!active) return
        updateCachedPosts(list)
        if (Array.isArray(list) && list.length > 0) setContentLoading(false)
      })
      .catch(() => {})

    const pPages = listPublishedPages()
      .then((list) => {
        if (active) updateCachedPages(list)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setPagesLoaded(true)
      })

    const fetchQuizList = () =>
      listPublishedQuizzes('quizzes', 'quiz')
        .then((list) => {
          if (!active) return
          updateCachedQuizzes(list)
          if (Array.isArray(list) && list.length > 0) setContentLoading(false)
        })
        .catch(() => {})

    const fetchPracticeList = () =>
      listPublishedQuizzes('quizzes', 'practice')
        .then((list) => {
          if (!active) return
          startTransition(() => setPublishedPracticeSets(list))
          safeSetCachedList('swadhyay_cached_practice_sets', list || [])
        })
        .catch(() => {})

    const immediatePromises = [pPosts, pPages, pMenus, pCats]
    if (needsQuizzesNow) immediatePromises.push(fetchQuizList())
    if (needsPracticeNow) immediatePromises.push(fetchPracticeList())
    if (needsNcertNow) {
      immediatePromises.push(
        listPublishedNcertItems()
          .then((list) => {
            if (active) setPublishedNcert(list)
          })
          .catch(() => {}),
        listPublishedQuizzes('quizzes', 'ncert')
          .then((list) => {
            if (!active) return
            setPublishedNcertQuizzes(list)
            safeSetCachedList('swadhyay_cached_ncert_quizzes', list || [])
          })
          .catch(() => {}),
      )
    }
    if (needsPyqNow) {
      immediatePromises.push(
        listPublishedPyqItems()
          .then((list) => {
            if (!active) return
            setPublishedPyq(list)
            try { localStorage.setItem('swadhyay_cached_pyq', JSON.stringify(list || [])) } catch {}
          })
          .catch(() => {}),
      )
    }
    if (needsNotesNow) {
      immediatePromises.push(
        listPublishedNotes()
          .then((list) => {
            if (!active) return
            setPublishedNotes(list)
            try { localStorage.setItem('swadhyay_cached_notes', JSON.stringify(list || [])) } catch {}
            if (Array.isArray(list) && list.length > 0) setContentLoading(false)
          })
          .catch(() => {}),
      )
    }
    if (needsTimerNow) {
      immediatePromises.push(
        listPublishedExamDates().catch(() => {}),
        listExamCountdownRows().catch(() => {}),
      )
    }

    let deferredTimer = 0
    let deferredIdleId = 0
    Promise.allSettled(immediatePromises)
      .then(() => {
        if (!active) return
        try {
          localStorage.setItem('swadhyay_public_sync_ts', String(Date.now()))
        } catch {}
        const startDeferred = () => {
          if (!active) return
          const extra = runSecondaryFetches()
          if (!needsQuizzesNow) extra.push(fetchQuizList())
          if (!needsPracticeNow) extra.push(fetchPracticeList())
          void Promise.allSettled(extra)
        }
        if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
          deferredIdleId = window.requestIdleCallback(startDeferred, { timeout: 1200 })
        } else {
          deferredTimer = window.setTimeout(startDeferred, 800)
        }
      })
      .finally(() => {
        clearTimeout(safetyTimer)
        if (active) setContentLoading(false)
      })
    return () => {
      active = false
      clearTimeout(safetyTimer)
      if (deferredTimer) clearTimeout(deferredTimer)
      if (deferredIdleId && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(deferredIdleId)
      }
    }
  }, [isAdmin, updateCachedPosts, updateCachedPages, updateCachedMenus, updateCachedQuizzes])

  // Only connect continuous real-time snapshot listeners for Admin users who are live-editing.
  // For public visitors, initial load with IndexedDB cache + focus refresh provides fast, 100%
  // up-to-date content without double-reading entire collections or burning reads.
  useEffect(() => {
    if (!isAdmin) return
    const unsubs = [
      subscribeMenuItems(updateCachedMenus),
      subscribePublishedPages(updateCachedPages),
      subscribePublishedPosts(updateCachedPosts),
      subscribePublishedQuizzes(updateCachedQuizzes, 'quizzes', 'quiz'),
      subscribePublishedQuizzes((list) => {
        setPublishedPracticeSets(list)
        safeSetCachedList('swadhyay_cached_practice_sets', list || [])
      }, 'quizzes', 'practice'),
      subscribePublishedQuizzes((list) => {
        setPublishedNcertQuizzes(list)
        safeSetCachedList('swadhyay_cached_ncert_quizzes', list || [])
      }, 'quizzes', 'ncert'),
    ]
    return () => {
      unsubs.forEach((unsub) => {
        if (typeof unsub === 'function') unsub()
      })
    }
  }, [isAdmin, updateCachedMenus, updateCachedPages, updateCachedPosts])

  // Revalidate lightweight R2 metadata on tab focus/visibility (throttled) and sync across tabs via storage events.
  useEffect(() => {
    let lastFocusCheckTs = Date.now()
    const FOCUS_REVALIDATE_THROTTLE_MS = 120000

    function onOnline() {
      if (!isAdmin) {
        try {
          const lastSyncTs = Number(localStorage.getItem('swadhyay_public_sync_ts') || 0)
          if (lastSyncTs > 0 && Date.now() - lastSyncTs < PUBLIC_CONTENT_SYNC_TTL_MS) {
            return
          }
        } catch {}
        refreshPublicContent()
      }
    }

    function onFocusOrVisible() {
      if (typeof document !== 'undefined' && document.hidden) return
      const now = Date.now()
      if (now - lastFocusCheckTs < FOCUS_REVALIDATE_THROTTLE_MS) return
      try {
        const lastSyncTs = Number(localStorage.getItem('swadhyay_public_sync_ts') || 0)
        if (lastSyncTs > 0 && now - lastSyncTs < FOCUS_REVALIDATE_THROTTLE_MS) return
      } catch {}
      lastFocusCheckTs = now
      refreshPublicContent()
    }

    function onStorage(e) {
      if (!e?.key) return
      if (e.key === 'swadhyay_cached_posts' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) setPublishedPosts(parsed)
        } catch {}
        return
      }
      if (
        !e.newValue &&
        (e.key === 'swadhyay_public_sync_ts' || e.key.startsWith('swadhyay_rtdb_ttl_public_cache/'))
      ) {
        refreshPublicContent()
      }
    }

    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      window.removeEventListener('storage', onStorage)
    }
  }, [isAdmin, refreshPublicContent])

  useEffect(() => {
    getWebsiteSettings()
      .then(async (settings) => {
        setSiteSettings(settings)
        const adminActive = isAdminRouteActive()
        const cacheRes = await applyRemoteCacheEpochIfNeeded(settings?.forceCacheClearAt, {
          allowReload: !adminActive && !isQuizModalCurrentlyOpen(),
        })
        if (cacheRes.reloaded) return
        try {
          localStorage.setItem('swadhyay_site_settings', JSON.stringify(settings))
        } catch {}
        if (cacheRes.cleared && cacheRes.hadPriorCache && !adminActive) {
          void refreshPublicContent()
        }
      })
      .catch(() => {})
    getGlobalSeoSettings().then(setSeoSettings).catch(() => {})
  }, [refreshPublicContent])

  useEffect(() => {
    const trimmed = String(query || '').trim()
    if (trimmed.length < 3 || view === 'admin') return undefined
    const timer = setTimeout(() => {
      void trackAnalyticsEvent({
        eventType: 'site_search',
        targetId: trimmed,
        targetTitle: trimmed,
        searchQuery: trimmed,
        uid: user?.uid || '',
      })
    }, 1200)
    return () => clearTimeout(timer)
  }, [query, view, user?.uid])

  useEffect(() => {
    if (view === 'admin') return
    if (authLoading) return
    if (user && !profile && !isAdmin) return
    if (isAdmin) return
    const resolvedTitle = pageTitle(
      t,
      view,
      routeSlug,
      publishedPosts,
      publishedPages,
      dynamicCategories,
      publishedQuizzes,
      publishedPracticeSets,
      publishedNcertQuizzes,
    )
    const rawPath = (window.location.hash || '').replace(/^#/, '') || window.location.pathname || ''
    const cleanPath = rawPath.split('?')[0].replace(/\/+$/, '')
    const lowerPath = cleanPath.toLowerCase()
    const isLegacyHtml = view === 'notfound' && (lowerPath.endsWith('.html') || /^\/\d{4}\/\d{2}\//.test(lowerPath))

    if (!isLegacyHtml) {
      const notFoundPath = cleanPath || '/'
      trackAnalyticsEvent({
        eventType: 'page_view',
        targetId: view === 'notfound' ? `notfound:${notFoundPath}` : routeSlug ? `${view}:${routeSlug}` : view,
        targetTitle: view === 'notfound' ? `Page not found (${notFoundPath})` : resolvedTitle || view,
        uid: user?.uid || '',
      })
    }

    const sendHeartbeat = () => {
      if (document.hidden) return
      const activeOverride = window.__swadhyayActivePresence
      const isNotFound = view === 'notfound'
      const fallbackPath = (window.location.pathname || window.location.hash || '').replace(/^#\/?/, '').replace(/^\/+/, '')
      const payload = activeOverride || {
        pageType: isNotFound ? 'browsing' : view || 'home',
        pageTitle: isNotFound ? fallbackPath || 'Website' : resolvedTitle || view || 'Home',
        pagePath: window.location.pathname || window.location.hash || '/',
      }
      void sendUserPresence({
        ...payload,
        name: profile?.displayName || user?.displayName || '',
      })
    }

    sendHeartbeat()
    const timer = setInterval(sendHeartbeat, 75000)
    return () => clearInterval(timer)
  }, [view, routeSlug, user, profile, isAdmin, authLoading, t, publishedPosts, publishedPages, dynamicCategories, publishedQuizzes, publishedPracticeSets, publishedNcertQuizzes])

  useEffect(() => {
    document.documentElement.dataset.theme = view === 'admin' ? adminTheme : theme
    writeStored('swadhyay-theme', theme)
    writeStored('swadhyay-admin-theme', adminTheme)
  }, [theme, adminTheme, view])

  useEffect(() => {
    document.documentElement.lang = lang === 'hi' ? 'hi' : 'en'
    writeStored('swadhyay-lang', lang)
  }, [lang])

  const themeRef = useRef(theme)
  const langRef = useRef(lang)
  useEffect(() => {
    themeRef.current = theme
  }, [theme])
  useEffect(() => {
    langRef.current = lang
  }, [lang])

  const handleThemeChange = useCallback((nextOrFn) => {
    setTheme((prev) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn
      const clean = next === 'dark' ? 'dark' : 'light'
      const code = getOrCreateStudentCode()
      void saveUserPrefsByCode(code, { theme: clean, lang: langRef.current })
      return clean
    })
  }, [])

  const handleAdminThemeChange = useCallback((nextOrFn) => {
    setAdminTheme((prev) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn
      return next === 'light' ? 'light' : 'dark'
    })
  }, [])

  const handleLangChange = useCallback((nextOrFn) => {
    setLang((prev) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn
      const clean = next === 'hi' ? 'hi' : 'en'
      const code = getOrCreateStudentCode()
      void saveUserPrefsByCode(code, { theme: themeRef.current, lang: clean })
      return clean
    })
  }, [])

  // Load saved theme & language for user's unique code on mount and when unique code changes
  useEffect(() => {
    let active = true
    const syncPrefsForCode = async () => {
      const code = getStoredStudentCode() || getOrCreateStudentCode()
      if (!code) return
      const prefs = await loadUserPrefsByCode(code)
      if (!active || !prefs) return
      if (prefs.theme === 'light' || prefs.theme === 'dark') {
        setTheme(prefs.theme)
      }
      if (prefs.lang === 'en' || prefs.lang === 'hi') {
        setLang(prefs.lang)
      }
    }
    void syncPrefsForCode()
    const onCodeChanged = () => {
      void syncPrefsForCode()
    }
    window.addEventListener('swadhyay_student_code_changed', onCodeChanged)
    return () => {
      active = false
      window.removeEventListener('swadhyay_student_code_changed', onCodeChanged)
    }
  }, [])

  useEffect(() => {
    if (view === 'admin') return
    const siteName = siteSettings?.siteName || 'Swadhyay'
    document.title = `${siteName} · ${pageTitle(
      t,
      view,
      routeSlug,
      publishedPosts,
      publishedPages,
      dynamicCategories,
      publishedQuizzes,
      publishedPracticeSets,
      publishedNcertQuizzes,
    )}`

    const activePost =
      view === 'post'
        ? publishedPosts.find((p) => p.slug === routeSlug || p.id === routeSlug)
        : null
    const activePage =
      view === 'page'
        ? publishedPages.find((p) => p.slug === routeSlug || p.id === routeSlug)
        : null
    const desc =
      activePost?.metaDescription ||
      activePost?.shortDescription ||
      activePage?.metaDescription ||
      seoSettings?.metaDescription ||
      ''
    const ogImg =
      activePage?.ogImage ||
      activePost?.featuredImage ||
      seoSettings?.ogImage ||
      ''
    const setMetaTag = (attrName, attrVal, contentVal) => {
      if (!contentVal) return
      let tag = document.querySelector(`meta[${attrName}="${attrVal}"]`)
      if (!tag) {
        tag = document.createElement('meta')
        tag.setAttribute(attrName, attrVal)
        document.head.appendChild(tag)
      }
      tag.setAttribute('content', contentVal)
    }
    setMetaTag('name', 'description', desc)
    setMetaTag('property', 'og:title', activePage?.seoTitle || activePost?.seoTitle || document.title)
    setMetaTag('property', 'og:description', desc)
    setMetaTag('property', 'og:image', ogImg)
    setMetaTag('name', 'twitter:image', ogImg)

    const rawPath = window.location.pathname || '/'
    const cleanPath = rawPath === '/' || rawPath === '/index.html' ? '/home' : rawPath
    const canonicalHref =
      String(activePost?.canonicalUrl || '')
        .trim()
        .replace(/^http:\/\//i, 'https://')
        .replace(/^https:\/\/www\.swadhyay\.in/i, 'https://swadhyay.in')
        .replace('/#/post/', '/post/') || `https://swadhyay.in${cleanPath}`
    let canonicalLink = document.getElementById('canonical-link') || document.querySelector('link[rel="canonical"]')
    if (!canonicalLink) {
      canonicalLink = document.createElement('link')
      canonicalLink.id = 'canonical-link'
      canonicalLink.rel = 'canonical'
      document.head.appendChild(canonicalLink)
    }
    canonicalLink.href = canonicalHref
  }, [t, view, routeSlug, publishedPosts, publishedPages, dynamicCategories, siteSettings, seoSettings])

  useEffect(() => {
    if (!siteSettings) return

    // 1. Dynamic Favicon
    const faviconHref =
      siteSettings.faviconUrl?.trim() ||
      siteSettings.siteLogo?.trim() ||
      '/icon-192.png'
    if (faviconHref) {
      let fav =
        document.getElementById('site-favicon') ||
        document.querySelector("link[rel*='icon']")
      if (!fav) {
        fav = document.createElement('link')
        fav.id = 'site-favicon'
        fav.rel = 'icon'
        document.head.appendChild(fav)
      }
      fav.href = faviconHref
      if (faviconHref.endsWith('.ico')) {
        fav.type = 'image/x-icon'
      } else if (faviconHref.endsWith('.svg')) {
        fav.type = 'image/svg+xml'
      } else {
        fav.type = 'image/png'
      }
    }

    // 2. Dynamic PWA App Icon (Apple Touch Icon & Mobile Home Screen)
    const pwaIconHref =
      siteSettings.pwaIconUrl?.trim() ||
      siteSettings.faviconUrl?.trim() ||
      siteSettings.siteLogo?.trim() ||
      '/logo.png'
    if (pwaIconHref) {
      let touch =
        document.getElementById('site-apple-touch-icon') ||
        document.querySelector("link[rel='apple-touch-icon']")
      if (!touch) {
        touch = document.createElement('link')
        touch.id = 'site-apple-touch-icon'
        touch.rel = 'apple-touch-icon'
        document.head.appendChild(touch)
      }
      touch.href = pwaIconHref
    }

    // 3. Dynamic Web App Manifest
    try {
      const siteName = siteSettings.siteName || 'Swadhyay'
      const iconToUse = pwaIconHref || '/logo.png'
      const rawColor = siteSettings.primaryColor
      const themeColor =
        rawColor && rawColor.toLowerCase() !== '#b71c1c' ? rawColor : '#16a34a'
      const dynamicManifest = {
        name: siteName,
        short_name: siteName,
        description: siteSettings.description || 'Swadhyay Educational Platform',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: themeColor,
        icons: [
          {
            src: '/favicon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: iconToUse,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      }
      const stringManifest = JSON.stringify(dynamicManifest)
      const blob = new Blob([stringManifest], { type: 'application/manifest+json' })
      const manifestUrl = URL.createObjectURL(blob)
      let manifestLink =
        document.getElementById('site-manifest') ||
        document.querySelector("link[rel='manifest']")
      if (!manifestLink) {
        manifestLink = document.createElement('link')
        manifestLink.id = 'site-manifest'
        manifestLink.rel = 'manifest'
        document.head.appendChild(manifestLink)
      }
      manifestLink.href = manifestUrl
    } catch {
      /* Blob manifest not supported in current environment */
    }

    // 4. Mobile web app title & theme color
    if (siteSettings.siteName) {
      const appTitle = document.querySelector("meta[name='apple-mobile-web-app-title']")
      if (appTitle) appTitle.content = siteSettings.siteName
    }
    const activeThemeColor =
      siteSettings.primaryColor && siteSettings.primaryColor.toLowerCase() !== '#b71c1c'
        ? siteSettings.primaryColor
        : '#16a34a'
    let themeColorMeta = document.querySelector("meta[name='theme-color']")
    if (!themeColorMeta) {
      themeColorMeta = document.createElement('meta')
      themeColorMeta.name = 'theme-color'
      document.head.appendChild(themeColorMeta)
    }
    if (!document.body.classList.contains('quiz-active')) {
      themeColorMeta.content = activeThemeColor
    }
  }, [siteSettings])

  useEffect(() => {
    function onRouteChange() {
      const next = readHash()
      const nextSlug = readDynamicSlug()
      const wasAdmin = prevViewRef.current === 'admin'
      prevViewRef.current = next
      setView(next)
      setRouteSlug(nextSlug)
      if (next === 'admin') {
        setAdminSection(readAdminSection())
      } else if (wasAdmin) {
        refreshPublicContent()
      } else if (next === 'ncert' || next === 'quiz' || next === 'practice') {
        try {
          const lastSyncTs = Number(localStorage.getItem('swadhyay_public_sync_ts') || 0)
          if (Date.now() - lastSyncTs > 15000) {
            refreshPublicContent()
          }
        } catch {}
      }
      if (next === 'history' || next === 'geography') setCategory(next)
      if (next === 'category' && nextSlug) setCategory(nextSlug)
      setLeftOpen(false)
      setRightOpen(false)
    }
    window.addEventListener('popstate', onRouteChange)
    window.addEventListener('swadhyay_route_change', onRouteChange)
    window.addEventListener('hashchange', onRouteChange)
    return () => {
      window.removeEventListener('popstate', onRouteChange)
      window.removeEventListener('swadhyay_route_change', onRouteChange)
      window.removeEventListener('hashchange', onRouteChange)
    }
  }, [refreshPublicContent])


  // Redirect legacy Blogger .html URLs to matching post/page/quiz, or fallback to homepage
  useEffect(() => {
    if (view !== 'notfound') return undefined
    const rawPath = (window.location.hash || '').replace(/^#/, '') || window.location.pathname || ''
    const cleanPath = rawPath.split('?')[0].replace(/\/+$/, '')
    const lowerPath = cleanPath.toLowerCase()
    const isLegacyHtml = lowerPath.endsWith('.html') || /^\/\d{4}\/\d{2}\//.test(lowerPath)
    if (!isLegacyHtml) return undefined

    const rawSlug = cleanPath.split('/').pop() || ''
    const slug = rawSlug.replace(/\.html$/i, '').trim().toLowerCase()

    const findMatch = () => {
      if (!slug) return null
      const post = (publishedPosts || []).find(
        (p) => String(p.slug || '').toLowerCase() === slug || String(p.id || '').toLowerCase() === slug,
      )
      if (post) return `/post/${post.slug || post.id}`

      const page = (publishedPages || []).find(
        (p) => String(p.slug || '').toLowerCase() === slug || String(p.id || '').toLowerCase() === slug,
      )
      if (page) return `/page/${page.slug || page.id}`

      const quiz = (publishedQuizzes || []).find(
        (q) => String(q.slug || '').toLowerCase() === slug || String(q.id || '').toLowerCase() === slug,
      )
      if (quiz) return `/quiz/${quiz.slug || quiz.id}`

      const practice = (publishedPracticeSets || []).find(
        (q) => String(q.slug || '').toLowerCase() === slug || String(q.id || '').toLowerCase() === slug,
      )
      if (practice) return `/practice/${practice.slug || practice.id}`

      const ncert = (publishedNcertQuizzes || []).find(
        (q) => String(q.slug || '').toLowerCase() === slug || String(q.id || '').toLowerCase() === slug,
      )
      if (ncert) return `/ncert/${ncert.slug || ncert.id}`

      return null
    }

    const matchedTarget = findMatch()
    if (matchedTarget) {
      navigateToPath(matchedTarget, { replace: true })
      return undefined
    }

    const hasLoadedContent =
      (publishedPosts && publishedPosts.length > 0) ||
      (publishedPages && publishedPages.length > 0) ||
      (publishedQuizzes && publishedQuizzes.length > 0)

    if (hasLoadedContent) {
      navigateToPath('/home', { replace: true })
      return undefined
    }

    const timer = setTimeout(() => {
      const target = findMatch() || '/home'
      navigateToPath(target, { replace: true })
    }, 1500)
    return () => clearTimeout(timer)
  }, [
    view,
    publishedPosts,
    publishedPages,
    publishedQuizzes,
    publishedPracticeSets,
    publishedNcertQuizzes,
  ])

  // Redirect to stored return URL upon successful login
  useEffect(() => {
    if (!user) return
    try {
      const returnUrl = sessionStorage.getItem('swadhyay_return_url')
      if (returnUrl) {
        sessionStorage.removeItem('swadhyay_return_url')
        navigate(returnUrl)
      }
    } catch {
      // Storage unavailable
    }
  }, [user])

  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape') {
        setLeftOpen(false)
        setRightOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash || '' : ''
    if (hash && !hash.startsWith('#/')) {
      skipScroll.current = false
      return
    }
    if (skipScroll.current) {
      skipScroll.current = false
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [view, routeSlug])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
    let active = true
    let observer = null
    let fallbackTimer = 0
    let highlightTimer = 0

    const scrollToHashAnchor = () => {
      const rawHash = window.location.hash || ''
      if (!rawHash || rawHash.startsWith('#/')) return
      let targetId = ''
      try {
        targetId = decodeURIComponent(rawHash.slice(1)).trim()
      } catch {
        targetId = rawHash.slice(1).trim()
      }
      if (!targetId) return

      const tryFocusElement = () => {
        if (!active) return false
        const el = document.getElementById(targetId)
        if (!el) return false
        window.requestAnimationFrame(() => {
          if (!active) return
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
          el.classList.add('sw-anchor-highlight')
          if (highlightTimer) clearTimeout(highlightTimer)
          highlightTimer = window.setTimeout(() => {
            el.classList.remove('sw-anchor-highlight')
          }, 2400)
        })
        return true
      }

      if (tryFocusElement()) return

      if (observer) observer.disconnect()
      observer = new MutationObserver(() => {
        if (tryFocusElement() && observer) {
          observer.disconnect()
          observer = null
        }
      })
      observer.observe(document.body, { childList: true, subtree: true })

      if (fallbackTimer) clearTimeout(fallbackTimer)
      fallbackTimer = window.setTimeout(() => {
        if (observer) {
          observer.disconnect()
          observer = null
        }
      }, 10000)
    }

    scrollToHashAnchor()
    window.addEventListener('hashchange', scrollToHashAnchor)
    window.addEventListener('popstate', scrollToHashAnchor)
    window.addEventListener('swadhyay_route_change', scrollToHashAnchor)
    return () => {
      active = false
      window.removeEventListener('hashchange', scrollToHashAnchor)
      window.removeEventListener('popstate', scrollToHashAnchor)
      window.removeEventListener('swadhyay_route_change', scrollToHashAnchor)
      if (observer) observer.disconnect()
      if (fallbackTimer) clearTimeout(fallbackTimer)
      if (highlightTimer) clearTimeout(highlightTimer)
    }
  }, [view, routeSlug])

  function navigate(path, options) {
    const cleanTarget = normalizeRoutePath(path)
    setQuery('')
    setLeftOpen(false)
    setRightOpen(false)
    navigateToPath(cleanTarget, options)
  }

  function openCategory(id) {
    const foundCat = dynamicCategories.find((c) => c.slug === id || c.id === id)
    const customUrl = (foundCat?.targetUrl || foundCat?.url || '').trim()
    if (customUrl) {
      openDynamicCategory(foundCat)
      return
    }
    setCategory(id)
    navigate(pathForCategory(id))
  }

  function openDynamicCategory(target) {
    setLeftOpen(false)
    setRightOpen(false)

    let foundCat = null
    let slug = ''

    if (typeof target === 'object' && target !== null) {
      foundCat = target
      slug = target.slug || target.id
    } else {
      slug = String(target || '')
      foundCat = dynamicCategories.find((c) => c.slug === slug || c.id === slug)
    }

    const customUrl = (foundCat?.targetUrl || foundCat?.url || '').trim()
    if (customUrl) {
      if (/^https?:\/\//i.test(customUrl)) {
        window.open(customUrl, '_blank', 'noopener,noreferrer')
        return
      }
      if (customUrl.startsWith('#')) {
        navigate(customUrl)
        return
      }
      navigate(customUrl)
      return
    }

    setCategory(slug)
    navigate(`/category/${slug}`)
  }

  function openItem(item) {
    if (item.focus) setCategory(item.focus)
    navigate(item.path)
  }

  if (view === 'admin' && authLoading && !user) {
    return (
      <div
        className="app-auth-loading-screen"
        style={{
          minHeight: '100svh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          background: 'var(--bg, #f3f5f8)',
          color: 'var(--text, #1a2332)',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: 'linear-gradient(135deg, #c62828, #e53935)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 24,
            fontWeight: 900,
            color: '#fff',
            boxShadow: '0 8px 24px rgba(229,57,53,0.35)',
          }}
        >
          S
        </div>
        <div style={{ fontSize: '1.05rem', fontWeight: 600 }}>
          स्वाध्याय · Swadhyay
        </div>
        <div className="btn-spinner" style={{ width: 22, height: 22, borderWidth: 2 }} />
      </div>
    )
  }

  if (view === 'admin') {
    if (!user || !isAdmin) {
      return <AdminLoginGate />
    }
    return (
      <Suspense
        fallback={
          <div
            className="app"
            style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: 24 }}
          >
            <p className="empty" style={{ maxWidth: 380, width: '100%' }}>
              Loading Admin Console…
            </p>
          </div>
        }
      >
        <AdminApp sectionId={adminSection} theme={adminTheme} onTheme={handleAdminThemeChange} />
      </Suspense>
    )
  }

  const footerMenuItems = menuItems.filter((item) => {
    if (item.enabled === false) return false
    if ((item.location || 'header') !== 'footer') return false
    const norm = normalizeMenuPath(item.url)
    if (norm.startsWith('/page/')) {
      const slug = norm.replace(/^\/page\//, '').split('/')[0].toLowerCase()
      if (publishedPages && publishedPages.length > 0) {
        const page = publishedPages.find((p) => String(p.slug || p.id || '').toLowerCase() === slug)
        if (!page || page.status !== 'published') return false
      }
    }
    return true
  })

  const footerPages = publishedPages.filter((page) => {
    if (page.status !== 'published') return false
    if (page.showInFooter === false) return false
    const normSlug = String(page.slug || '').toLowerCase()

    // If an explicit footer menu item exists for this page and was hidden/disabled, respect it
    const matchingFooterMenuItem = menuItems.find((m) => {
      const url = normalizeMenuPath(m.url).toLowerCase()
      return (
        m.location === 'footer' &&
        (url === `/page/${normSlug}` || url === `/${normSlug}`)
      )
    })
    if (matchingFooterMenuItem && matchingFooterMenuItem.enabled === false) {
      return false
    }

    // Do not show duplicate link if already rendered by footerMenuItems
    const isAlreadyInFooterMenu = footerMenuItems.some((m) => {
      const url = normalizeMenuPath(m.url).toLowerCase()
      return url === `/page/${normSlug}` || url === `/${normSlug}`
    })
    if (isAlreadyInFooterMenu) return false

    return true
  })

  const inMaintenance = Boolean(siteSettings?.maintenanceEnabled)
  const canBypassMaintenance =
    isAdmin && siteSettings?.allowAdminDuringMaintenance !== false

  if (inMaintenance && !canBypassMaintenance) {
    return (
      <div
        className="app"
        style={{
          minHeight: '100svh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
        }}
      >
        <section className="panel" style={{ maxWidth: 520, textAlign: 'center', padding: 32 }}>
          <h1>{siteSettings?.maintenanceTitle || 'Scheduled Maintenance'}</h1>
          <p style={{ color: 'var(--text-muted)', lineHeight: 1.6 }}>
            {siteSettings?.maintenanceMessage ||
              'Swadhyay is currently undergoing maintenance. Please check back shortly.'}
          </p>
        </section>
      </div>
    )
  }

  return (
    <div className={`app view-${view} ${view !== 'home' ? 'is-subpage' : 'is-home'}`}>
      <PcBackgroundAnimation theme={theme} />
      <div className="app-content-shell">
        {inMaintenance && canBypassMaintenance ? (
        <div
          style={{
            background: '#b45309',
            color: '#fff',
            textAlign: 'center',
            padding: '6px 12px',
            fontSize: '0.82rem',
            fontWeight: 700,
          }}
        >
          Maintenance Mode Active (Admin Preview) ·{' '}
          <a href="#/admin/settings" style={{ color: '#fff', textDecoration: 'underline' }}>
            Manage Settings
          </a>
        </div>
      ) : null}
      <OfflineBanner lang={lang} />
      <Header
        t={t}
        theme={theme}
        lang={lang}
        query={query}
        onQuery={setQuery}
        onTheme={handleThemeChange}
        onLang={handleLangChange}
        onHome={() => navigate('/home')}
        onLeaderboard={() => navigate('/leaderboard')}
        allIndiaRank={allIndiaRank}
        isLeaderboardActive={view === 'leaderboard'}
        onTimer={() => navigate('/timer')}
        isTimerActive={view === 'timer'}
        siteLogo={siteSettings?.siteLogo?.trim() || '/logo.png'}
      />
      <div className="drawer-toggles">
        <button
          type="button"
          className="drawer-btn drawer-btn--categories"
          aria-expanded={leftOpen}
          aria-controls="study-categories"
          onClick={() => {
            setLeftOpen((open) => !open)
            setRightOpen(false)
          }}
        >
          <Icon name="book" size={17} />
          <span>{t.mobileCategories}</span>
        </button>
        <button
          type="button"
          className={`live-clock live-clock--btn${view === 'leaderboard' ? ' is-active' : ''}`}
          aria-label={`AIR : ${allIndiaRank} — ${t.student?.leaderboard || 'Leaderboard'}`}
          title={t.student?.leaderboard || 'Leaderboard'}
          onClick={() => navigate('/leaderboard')}
        >
          <span>{PAUSE_AIR_LEADERBOARD ? 'AIR : —' : `AIR : ${allIndiaRank}`}</span>
        </button>
        <button
          type="button"
          className="drawer-btn drawer-btn--dashboard"
          aria-expanded={rightOpen}
          aria-controls="student-dashboard"
          onClick={() => {
            setRightOpen((open) => !open)
            setLeftOpen(false)
          }}
        >
          <Icon name="user" size={17} />
          <span>{t.mobileDashboard}</span>
        </button>
      </div>

      <Navigation
        t={t}
        lang={lang}
        view={view}
        routeSlug={routeSlug}
        menuItems={menuItems}
        menusLoaded={menusLoaded}
        publishedPages={publishedPages}
        publishedPosts={publishedPosts}
        user={user}
        onNavigate={navigate}
      />

      <div className="layout">
        <LeftSidebar
          t={t}
          category={category}
          dynamicCategories={dynamicCategories}
          catsLoaded={catsLoaded}
          open={leftOpen}
          user={user}
          onSelect={openCategory}
          onSelectDynamic={openDynamicCategory}
        />
        <MainContent
          t={t}
          theme={theme}
          lang={lang}
          onTheme={handleThemeChange}
          onLang={handleLangChange}
          view={view}
          routeSlug={routeSlug}
          category={category}
          dynamicCategories={dynamicCategories}
          publishedPosts={publishedPosts}
          publishedPages={publishedPages}
          publishedNcert={publishedNcert}
          publishedPyq={publishedPyq}
          publishedNotes={publishedNotes}
          publishedQuizzes={publishedQuizzes}
          publishedPracticeSets={publishedPracticeSets}
          publishedNcertQuizzes={publishedNcertQuizzes}
          publishedCurrentAffairsQuizzes={publishedCurrentAffairsQuizzes}
          siteSettings={siteSettings}
          contentLoading={contentLoading}
          pagesLoaded={pagesLoaded}
          query={query}
          onOpen={openItem}
          onOpenPath={navigate}
          onHome={() => navigate('/home')}
          showQuizOneLiner={siteSettings?.showQuizOneLiner !== false}
        />
        <RightSidebar t={t} view={view} open={rightOpen} onNavigate={navigate} />
      </div>

        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>© {new Date().getFullYear()} Swadhyay.in</span>
            <nav className="site-footer-links" aria-label="Footer navigation">
              <a
                href="https://t.me/swadhyaynotes"
                target="_blank"
                rel="noopener noreferrer"
                className="site-footer-social-btn is-telegram"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 0 0-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
                </svg>
                <span>Swadhyay Telegram</span>
              </a>
              <a
                href="https://chat.whatsapp.com/GmdwE8iOFwkKVVEg7MrntW"
                target="_blank"
                rel="noopener noreferrer"
                className="site-footer-social-btn is-whatsapp"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07s.76-2.18 1.04-2.48c.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.85 2.07.92 2.22.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.16 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.07.18-.2.76-.89.96-1.19.2-.3.4-.25.68-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.71-.16 1.39z" />
                </svg>
                <span>Swadhyay WhatsApp</span>
              </a>
              {footerMenuItems.map((item) => {
                const label = lang === 'hi' ? item.labelHi || item.labelEn : item.labelEn
                const isExt = /^https?:\/\//i.test(item.url || '')
                return isExt ? (
                  <a
                    key={item.id}
                    href={item.url}
                    target={item.openInNewTab === false ? undefined : '_blank'}
                    rel={item.openInNewTab === false ? undefined : 'noopener noreferrer'}
                  >
                    {label}
                  </a>
                ) : (
                  <a key={item.id} href={`#${item.url.startsWith('/') ? item.url : `/${item.url}`}`}>
                    {label}
                  </a>
                )
              })}
              {footerPages.map((page) => (
                <a key={page.id} href={`#/page/${page.slug}`}>
                  {page.title}
                </a>
              ))}
            </nav>
          </div>
        </footer>
      </div>
    </div>
  )
}
