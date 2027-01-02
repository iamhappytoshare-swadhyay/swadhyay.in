import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Clock, ExternalLink, RefreshCw, Rss } from 'lucide-react'
import { WORKER_API_URL } from '../config/constants.js'

const SAVED_NEWS_STORAGE_KEY = 'swadhyay_saved_exam_news_v1'

function loadSavedNewsMap() {
  try {
    const raw = localStorage.getItem(SAVED_NEWS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const NEWS_CATEGORIES = [
  // Row 1 (5 chips: सभी, UP, राष्ट्रीय, अंतर्राष्ट्रीय, कार्यक्रम)
  { id: 'all', label: 'सभी', labelEn: 'All', icon: '📰' },
  { id: 'up', label: 'UP', labelEn: 'UP', icon: '📍' },
  { id: 'national', label: 'राष्ट्रीय', labelEn: 'National', icon: '🇮🇳' },
  { id: 'international', label: 'अंतर्राष्ट्रीय', labelEn: 'International', icon: '🌍' },
  { id: 'event', label: 'कार्यक्रम', labelEn: 'Events', icon: '📅' },
  // Row 2 (4 chips)
  { id: 'ranking', label: 'सूचकांक/रिपोर्ट', labelEn: 'Indices', icon: '📊' },
  { id: 'appointment', label: 'नियुक्तियाँ', labelEn: 'Appointments', icon: '👔' },
  { id: 'award', label: 'पुरस्कार', labelEn: 'Awards', icon: '🏆' },
  { id: 'science', label: 'विज्ञान/रक्षा', labelEn: 'Sci & Def', icon: '🚀' },
  // Row 3 (5 chips; last 3: खेल, सिनेमा, विविध)
  { id: 'scheme', label: 'योजना/नीति', labelEn: 'Schemes', icon: '🏛️' },
  { id: 'economy', label: 'अर्थव्यवस्था', labelEn: 'Economy', icon: '💹' },
  { id: 'sports', label: 'खेल', labelEn: 'Sports', icon: '🏅' },
  { id: 'cinema', label: 'सिनेमा', labelEn: 'Cinema', icon: '🎬' },
  { id: 'misc', label: 'विविध', labelEn: 'Misc', icon: '📌' },
]

const MOBILE_ROW_SLICES = [
  [0, 5],
  [5, 9],
  [9, 14],
]

const CATEGORY_MAP = Object.fromEntries(NEWS_CATEGORIES.map((c) => [c.id, c]))

function formatNewsTime(ms) {
  if (!ms) return ''
  try {
    return new Date(ms).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function compactSourceLabel(raw = '') {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^NewsOnAIR/i.test(s)) return 'NewsOnAIR'
  if (/^PIB India/i.test(s)) return 'PIB India'
  return s.split('·')[0].trim()
}

export default function ExamNewsFeedPage({ siteLang = 'hi', onLang }) {
  const [items, setItems] = useState([])
  const [lastSyncMs, setLastSyncMs] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')
  const [langFilter, setLangFilter] = useState('all')
  const [savedMap, setSavedMap] = useState(() => loadSavedNewsMap())
  const [showSavedOnly, setShowSavedOnly] = useState(false)
  const prevSiteLangRef = useRef(siteLang)

  useEffect(() => {
    if (prevSiteLangRef.current !== siteLang) {
      prevSiteLangRef.current = siteLang
      setLangFilter(siteLang === 'en' ? 'en' : 'hi')
    }
  }, [siteLang])

  const handleToggleNewsLang = (nextLang) => {
    const normalized = nextLang === 'en' ? 'en' : nextLang === 'all' ? 'all' : 'hi'
    setLangFilter(normalized)
    if (normalized !== 'all' && typeof onLang === 'function') {
      onLang(normalized)
    }
  }

  const fetchNews = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setErrorMsg('')
    try {
      const url = isRefresh
        ? `${WORKER_API_URL}/api/public/exam-rss?r=${Date.now()}`
        : `${WORKER_API_URL}/api/public/exam-rss`
      const reqPromise = fetch(url, isRefresh ? { cache: 'no-store' } : undefined)
      const [resp] = isRefresh
        ? await Promise.all([reqPromise, new Promise((resolve) => setTimeout(resolve, 2000))])
        : [await reqPromise]
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const data = await resp.json()
      setItems(Array.isArray(data?.items) ? data.items : [])
      setLastSyncMs(Number(data?.lastSyncMs || 0))
    } catch {
      setErrorMsg('समाचार लोड करने में समस्या आई। कृपया पुनः प्रयास करें।')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchNews(false)
  }, [fetchNews])

  const toggleBookmarkItem = (item) => {
    if (!item?.id) return
    setSavedMap((prev) => {
      const next = { ...prev }
      if (next[item.id]) {
        delete next[item.id]
      } else {
        next[item.id] = {
          id: item.id,
          sourceName: item.sourceName || '',
          title: item.title || '',
          link: item.link || '',
          lang: item.lang || 'hi',
          category: item.category || 'misc',
          sourceTrust: Number(item.sourceTrust || 0),
          pubDateMs: Number(item.pubDateMs || 0),
          savedAtMs: Date.now(),
        }
      }
      try {
        localStorage.setItem(SAVED_NEWS_STORAGE_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const savedItemsList = useMemo(() => {
    return Object.values(savedMap).sort((a, b) => Number(b.savedAtMs || b.pubDateMs || 0) - Number(a.savedAtMs || a.pubDateMs || 0))
  }, [savedMap])

  const activeSourceList = showSavedOnly ? savedItemsList : items

  const categoryCounts = useMemo(() => {
    const counts = { all: 0 }
    for (const c of NEWS_CATEGORIES) {
      if (c.id !== 'all') counts[c.id] = 0
    }
    for (const it of activeSourceList) {
      if (langFilter !== 'all' && it.lang !== langFilter) continue
      counts.all += 1
      if (counts[it.category] !== undefined) counts[it.category] += 1
    }
    return counts
  }, [activeSourceList, langFilter])

  const filteredItems = useMemo(() => {
    const list = activeSourceList.filter((it) => {
      if (langFilter !== 'all' && it.lang !== langFilter) return false
      if (activeCategory !== 'all' && it.category !== activeCategory) return false
      return true
    })
    if (!showSavedOnly) {
      list.sort((a, b) => Number(b.pubDateMs || 0) - Number(a.pubDateMs || 0))
    }
    return list
  }, [activeSourceList, langFilter, activeCategory, showSavedOnly])

  return (
    <div className="enf-wrap">
      {/* Compact Header Card */}
      <section className="panel enf-head-card">
        <div className="enf-title-row">
          <h1 className="enf-title">
            <Rss size={17} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span>देश-विदेश समाचार</span>
          </h1>

          <div className="enf-lang-toggle" role="group" aria-label="समाचार भाषा चुनें">
            <button
              type="button"
              className={langFilter === 'all' ? 'enf-lang-btn is-active' : 'enf-lang-btn'}
              onClick={() => handleToggleNewsLang('all')}
            >
              All
            </button>
            <span className="enf-lang-sep" aria-hidden="true" />
            <button
              type="button"
              className={langFilter === 'hi' ? 'enf-lang-btn is-active' : 'enf-lang-btn'}
              onClick={() => handleToggleNewsLang('hi')}
            >
              हिंदी
            </button>
            <span className="enf-lang-sep" aria-hidden="true" />
            <button
              type="button"
              className={langFilter === 'en' ? 'enf-lang-btn is-active' : 'enf-lang-btn'}
              onClick={() => handleToggleNewsLang('en')}
            >
              English
            </button>
          </div>
        </div>

        <div className="enf-meta-row">
          <Clock size={13} style={{ flexShrink: 0 }} />
          <span>अंतिम अपडेट: {lastSyncMs ? formatNewsTime(lastSyncMs) : '—'}</span>
          <div className="enf-meta-actions">
            <button
              type="button"
              className="enf-refresh-icon-btn"
              onClick={() => {
                setShowSavedOnly(false)
                fetchNews(true)
              }}
              disabled={refreshing}
              aria-label="रिफ्रेश करें"
              title="रिफ्रेश करें"
            >
              <RefreshCw size={13} className={refreshing ? 'enf-spin' : ''} />
            </button>
            <button
              type="button"
              className={showSavedOnly ? 'enf-saved-icon-btn is-active' : 'enf-saved-icon-btn'}
              onClick={() => setShowSavedOnly((p) => !p)}
              aria-label="बुकमार्क / सेव की गई खबरें देखें"
              title={showSavedOnly ? 'सभी खबरें देखें' : `सेव की गई खबरें देखें (${savedItemsList.length})`}
            >
              <Bookmark size={13} fill={showSavedOnly ? 'currentColor' : 'none'} />
              {savedItemsList.length > 0 ? (
                <span className="enf-saved-badge">{savedItemsList.length}</span>
              ) : null}
            </button>
          </div>
        </div>
      </section>

      {/* Compact Category Filter Menu */}
      <section className="panel enf-filter-card">
        <nav aria-label="समाचार श्रेणी मेन्यू" className="enf-cat-nav">
          {MOBILE_ROW_SLICES.map(([startIdx, endIdx]) => (
            <div key={startIdx} className="enf-cat-row">
              {NEWS_CATEGORIES.slice(startIdx, endIdx).map((cat) => {
                const isActive = activeCategory === cat.id
                const count = categoryCounts[cat.id] || 0
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={isActive ? 'enf-cat-btn is-active' : 'enf-cat-btn'}
                    onClick={() => {
                      if (cat.id === 'all') setShowSavedOnly(false)
                      setActiveCategory(cat.id)
                    }}
                  >
                    <span className="enf-cat-icon" aria-hidden="true">
                      {cat.icon}
                    </span>
                    <span>{langFilter === 'en' ? cat.labelEn : cat.label}</span>
                    <span className="enf-cat-count">{count}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      </section>

      {/* Headlines List */}
      <section className="panel enf-list-card">
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            ताज़ा समाचार लोड हो रहे हैं…
          </div>
        ) : errorMsg ? (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--accent-text)' }}>
            {errorMsg}
          </div>
        ) : filteredItems.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            {showSavedOnly
              ? 'अभी कोई बुकमार्क की गई खबर नहीं है। किसी भी खबर पर बुकमार्क आइकन दबाकर सेव करें।'
              : langFilter === 'en'
                ? 'No news items available in this category yet.'
                : 'इस श्रेणी में अभी कोई खबर उपलब्ध नहीं है।'}
          </div>
        ) : (
          <div className="enf-grid">
            {filteredItems.map((item) => {
              const catMeta = CATEGORY_MAP[item.category] || CATEGORY_MAP.national
              const srcShort = compactSourceLabel(item.sourceName)
              const dateStr = formatNewsTime(item.pubDateMs)
              const isSaved = Boolean(savedMap[item.id])
              return (
                <article key={item.id} className="enf-news-card">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div className="enf-card-top-bar">
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                          fontWeight: 700,
                        }}
                      >
                        {langFilter === 'en' ? catMeta.labelEn : catMeta.label}
                      </span>
                      {langFilter === 'all' ? (
                        <span
                          style={{
                            padding: '2px 6px',
                            borderRadius: 999,
                            background: 'var(--chip)',
                            color: 'var(--text-muted)',
                            fontWeight: 600,
                          }}
                        >
                          {item.lang === 'hi' ? 'हिंदी' : 'EN'}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={isSaved ? 'enf-card-bookmark-btn is-saved' : 'enf-card-bookmark-btn'}
                        onClick={() => toggleBookmarkItem(item)}
                        aria-label={isSaved ? 'बुकमार्क हटाएं' : 'खबर बुकमार्क करें'}
                        title={isSaved ? 'बुकमार्क हटाएं' : 'बाद में पढ़ने के लिए सेव करें'}
                      >
                        <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={item.lang === 'en' ? 'enf-news-title is-left' : 'enf-news-title'}
                    >
                      {item.title}
                    </a>
                  </div>

                  <div className="enf-card-footer">
                    <span className="enf-source-name">{srcShort}</span>
                    {dateStr ? <span className="enf-news-date">· {dateStr}</span> : null}
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="enf-read-link"
                    >
                      <span>{langFilter === 'en' ? 'Read Full' : 'मूल खबर पढ़ें'}</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', textAlign: 'center' }}>
        अस्वीकरण: सभी समाचार शीर्षक व संदर्भ लिंक संबंधित मूल सरकारी (PIB / NewsOnAIR) एवं समाचार प्रकाशकों के हैं।
      </p>
    </div>
  )
}
