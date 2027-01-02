import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FilePlus2,
  Plus,
  RefreshCw,
  RotateCcw,
  Rss,
  Save,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react'
import {
  getExamRssFeed,
  manageExamRssSource,
  performExamRssItemAction,
  saveExamRssConfig,
  syncExamRssFeed,
} from '../services/adminApi.js'
import { navigateToPath, pathForAdmin } from '../routes.js'
import { formatDateTime } from '../utils/slugify.js'

const CATEGORY_OPTIONS = [
  { id: 'all', label: 'सभी श्रेणियाँ' },
  { id: 'up', label: 'UP' },
  { id: 'national', label: 'राष्ट्रीय' },
  { id: 'international', label: 'अंतर्राष्ट्रीय' },
  { id: 'appointment', label: 'नियुक्तियाँ' },
  { id: 'award', label: 'पुरस्कार' },
  { id: 'ranking', label: 'सूचकांक / रिपोर्ट' },
  { id: 'scheme', label: 'योजना / नीति' },
  { id: 'event', label: 'कार्यक्रम' },
  { id: 'science', label: 'विज्ञान / रक्षा' },
  { id: 'economy', label: 'अर्थव्यवस्था' },
  { id: 'sports', label: 'खेलकूद' },
  { id: 'cinema', label: 'सिनेमा' },
  { id: 'misc', label: 'विविध' },
]

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.filter((c) => c.id !== 'all').map((c) => [c.id, c.label]),
)

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export default function ExamRssFeedManager() {
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [savingCfg, setSavingCfg] = useState(false)
  const [addingSource, setAddingSource] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(false)

  const [config, setConfig] = useState({
    autoSyncEnabled: true,
    syncIntervalHours: 2,
    examFilterOnly: true,
    lastSyncMs: 0,
    lastSyncSummary: '',
  })
  const [sources, setSources] = useState([])
  const [items, setItems] = useState([])

  // Filters
  const [viewTab, setViewTab] = useState('feed') // 'feed' | 'bookmarked' | 'sent'
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [langFilter, setLangFilter] = useState('all') // 'all' | 'hi' | 'en'
  const [searchText, setSearchText] = useState('')

  // Config inputs
  const [autoSyncInput, setAutoSyncInput] = useState(true)
  const [intervalInput, setIntervalInput] = useState(2)
  const [examFilterInput, setExamFilterInput] = useState(true)

  // Add custom source form
  const [newName, setNewName] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [newLang, setNewLang] = useState('hi')
  const [newDefaultCat, setNewDefaultCat] = useState('national')

  const [copiedId, setCopiedId] = useState('')
  const [message, setMessage] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const applyPayload = useCallback((res) => {
    const nextCfg = res?.config || {}
    setConfig(nextCfg)
    setAutoSyncInput(nextCfg.autoSyncEnabled !== false)
    setIntervalInput(Number(nextCfg.syncIntervalHours || 2))
    setExamFilterInput(nextCfg.examFilterOnly !== false)
    setSources(Array.isArray(res?.sources) ? res.sources : [])
    setItems(Array.isArray(res?.items) ? res.items : [])
  }, [])

  const loadFeed = useCallback(
    async ({ autoSyncIfEmpty = true } = {}) => {
      setLoading(true)
      setErrorMsg('')
      try {
        const res = await getExamRssFeed()
        applyPayload(res)
        if (autoSyncIfEmpty && (!res?.items || res.items.length === 0) && !res?.config?.lastSyncMs) {
          setSyncing(true)
          try {
            const syncRes = await syncExamRssFeed()
            applyPayload(syncRes)
            if (syncRes?.syncResult?.summary) setMessage(syncRes.syncResult.summary)
          } finally {
            setSyncing(false)
          }
        }
      } catch (err) {
        setErrorMsg(err?.message || 'RSS फीड लोड करने में त्रुटि हुई।')
      } finally {
        setLoading(false)
      }
    },
    [applyPayload],
  )

  useEffect(() => {
    loadFeed()
  }, [loadFeed])

  async function handleSyncNow() {
    setSyncing(true)
    setMessage('')
    setErrorMsg('')
    try {
      const res = await syncExamRssFeed()
      applyPayload(res)
      setMessage(res?.syncResult?.summary || 'RSS फीड सफलतापूर्वक सिंक हो गया।')
    } catch (err) {
      setErrorMsg(err?.message || 'RSS सिंक करने में त्रुटि हुई।')
    } finally {
      setSyncing(false)
    }
  }

  async function handleSaveConfig(e) {
    e?.preventDefault?.()
    setSavingCfg(true)
    setMessage('')
    setErrorMsg('')
    try {
      const res = await saveExamRssConfig({
        autoSyncEnabled: autoSyncInput,
        syncIntervalHours: intervalInput,
        examFilterOnly: examFilterInput,
      })
      applyPayload(res)
      setMessage('ऑटो-सिंक व फ़िल्टर सेटिंग्स सहेजी गईं।')
    } catch (err) {
      setErrorMsg(err?.message || 'सेटिंग्स सहेजने में त्रुटि हुई।')
    } finally {
      setSavingCfg(false)
    }
  }

  async function handleAddSource(e) {
    e?.preventDefault?.()
    if (!newName.trim() || !/^https?:\/\//i.test(newUrl.trim())) {
      setErrorMsg('कृपया वैध नाम और http/https RSS URL दर्ज करें।')
      return
    }
    setAddingSource(true)
    setMessage('')
    setErrorMsg('')
    try {
      const res = await manageExamRssSource({
        action: 'add',
        name: newName.trim(),
        url: newUrl.trim(),
        lang: newLang,
        defaultCategory: newDefaultCat,
      })
      applyPayload(res)
      setNewName('')
      setNewUrl('')
      setMessage('नया कस्टम RSS स्रोत जोड़ा गया। नई खबरें लाने के लिए "अभी सिंक करें" दबाएँ।')
    } catch (err) {
      setErrorMsg(err?.message || 'कस्टम RSS जोड़ने में त्रुटि हुई।')
    } finally {
      setAddingSource(false)
    }
  }

  async function handleToggleSource(src) {
    setErrorMsg('')
    try {
      const res = await manageExamRssSource({
        action: 'toggle',
        id: src.id,
        enabled: !src.enabled,
      })
      applyPayload(res)
    } catch (err) {
      setErrorMsg(err?.message || 'स्रोत अपडेट करने में त्रुटि हुई।')
    }
  }

  async function handleDeleteSource(id) {
    setErrorMsg('')
    try {
      const res = await manageExamRssSource({ action: 'delete', id })
      applyPayload(res)
      setMessage('RSS स्रोत हटा दिया गया।')
    } catch (err) {
      setErrorMsg(err?.message || 'स्रोत हटाने में त्रुटि हुई।')
    }
  }

  async function handleResetDefaultSources() {
    setErrorMsg('')
    try {
      const res = await manageExamRssSource({ action: 'reset_defaults' })
      applyPayload(res)
      setMessage('डिफ़ॉल्ट सरकारी व परीक्षा RSS स्रोत पुनः जोड़ दिए गए।')
    } catch (err) {
      setErrorMsg(err?.message || 'डिफ़ॉल्ट स्रोत जोड़ने में त्रुटि हुई।')
    }
  }

  async function handleItemAction(item, action) {
    setErrorMsg('')
    try {
      const res = await performExamRssItemAction({ id: item.id, action })
      applyPayload(res)
    } catch (err) {
      setErrorMsg(err?.message || 'कार्रवाई पूरी करने में त्रुटि हुई।')
    }
  }

  async function handleCopyOneLiner(item) {
    const summaryPart = item.summary ? ` — ${item.summary}` : ''
    const text = `• ${item.title}${summaryPart} (${item.sourceName})`
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(item.id)
      setTimeout(() => setCopiedId(''), 1800)
    } catch {}
  }

  async function handleSendToPost(item) {
    try {
      const res = await performExamRssItemAction({ id: item.id, action: 'mark_sent' })
      applyPayload(res)
    } catch {}

    const catTag = CATEGORY_LABELS[item.category] || 'समसामयिकी'
    const summaryHtml = item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ''
    const tagsList = Array.from(new Set([catTag, ...(item.matchedTags || [])])).slice(0, 5)
    const draftPayload = {
      title: item.title,
      shortDescription: item.summary || item.title,
      categories: ['current-affairs'],
      tags: tagsList,
      content: [
        `<h3>${escapeHtml(item.title)}</h3>`,
        summaryHtml,
        `<p><strong>श्रेणी:</strong> ${escapeHtml(catTag)} &nbsp;|&nbsp; <strong>स्रोत:</strong> ${escapeHtml(item.sourceName)}</p>`,
        item.link
          ? `<p>मूल संदर्भ: <a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.link)}</a></p>`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    }

    try {
      sessionStorage.setItem('swadhyay_rss_post_draft', JSON.stringify(draftPayload))
    } catch {}
    navigateToPath(pathForAdmin('posts'))
  }

  const counts = useMemo(() => {
    let bookmarked = 0
    let sent = 0
    for (const it of items) {
      if (it.bookmarked) bookmarked += 1
      if (it.sentToPost) sent += 1
    }
    return { total: items.length, bookmarked, sent }
  }, [items])

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return items.filter((it) => {
      if (viewTab === 'bookmarked' && !it.bookmarked) return false
      if (viewTab === 'sent' && !it.sentToPost) return false
      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false
      if (langFilter !== 'all' && it.lang !== langFilter) return false
      if (q) {
        const blob = `${it.title} ${it.summary} ${it.sourceName} ${(it.matchedTags || []).join(' ')}`.toLowerCase()
        if (!blob.includes(q)) return false
      }
      return true
    })
  }, [items, viewTab, categoryFilter, langFilter, searchText])

  return (
    <div className="admin-section-stack">
      {/* Header */}
      <section className="admin-card admin-hero-banner" style={{ padding: '14px 16px' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '1.15rem' }}>
            <Rss size={20} style={{ color: '#f97316' }} />
            परीक्षा न्यूज़ RSS फ़ीड (0 API क्रेडिट)
          </h1>
          <p>
            PIB, सरकारी नीतियाँ व देश-विदेश की परीक्षा-उपयोगी ताज़ा खबरें (नियुक्तियाँ, पुरस्कार, सूचकांक, योजनाएँ, रक्षा/विज्ञान) एक ही जगह।
          </p>
          {config.lastSyncMs ? (
            <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Clock size={13} />
              <span>अंतिम सिंक: {formatDateTime(config.lastSyncMs)}</span>
              {config.lastSyncSummary ? <span>· {config.lastSyncSummary}</span> : null}
              <span className="cms-tag-pill" style={{ fontSize: '0.7rem' }}>
                {config.autoSyncEnabled ? `ऑटो-सिंक: हर ${config.syncIntervalHours} घंटे` : 'ऑटो-सिंक: बंद'}
              </span>
            </div>
          ) : null}
        </div>
        <div className="admin-quick-actions">
          <button
            type="button"
            className="admin-pill-link is-primary"
            onClick={handleSyncNow}
            disabled={syncing}
          >
            <RefreshCw size={15} className={syncing ? 'mqp-spin' : ''} />
            <span>{syncing ? 'खबरें सिंक हो रही हैं...' : 'अभी सिंक करें'}</span>
          </button>
          <button
            type="button"
            className="admin-pill-link"
            onClick={() => setSourcesOpen((p) => !p)}
          >
            <Settings2 size={15} />
            <span>RSS स्रोत व ऑटो-सिंक ({sources.filter((s) => s.enabled).length})</span>
          </button>
        </div>
      </section>

      {message ? (
        <div className="cms-banner-ok" style={{ padding: '10px 14px', borderRadius: 10 }}>
          {message}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="cms-banner-err" style={{ padding: '10px 14px', borderRadius: 10 }}>
          {errorMsg}
        </div>
      ) : null}

      {/* Sources & Auto-Sync Settings Drawer */}
      {sourcesOpen ? (
        <section className="admin-card" style={{ padding: '14px 16px' }}>
          <div className="admin-card-head" style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: '0.96rem' }}>ऑटो-सिंक व RSS स्रोत प्रबंधन</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="cms-chip-btn" onClick={handleResetDefaultSources}>
                <RotateCcw size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                डिफ़ॉल्ट स्रोत वापस लाएं
              </button>
              <button type="button" className="cms-chip-btn" onClick={() => setSourcesOpen(false)}>
                बंद करें
              </button>
            </div>
          </div>

          {/* Auto Sync & Filter Config */}
          <form onSubmit={handleSaveConfig} style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoSyncInput}
                onChange={(e) => setAutoSyncInput(e.target.checked)}
              />
              <span>बैकग्राउंड ऑटो-सिंक चालू रखें</span>
            </label>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem' }}>
              <span>अंतराल:</span>
              <select
                className="admin-input"
                style={{ width: 'auto', padding: '5px 10px' }}
                value={intervalInput}
                onChange={(e) => setIntervalInput(Number(e.target.value))}
              >
                <option value={1}>हर 1 घंटे</option>
                <option value={2}>हर 2 घंटे (सुझावित)</option>
                <option value={3}>हर 3 घंटे</option>
                <option value={6}>हर 6 घंटे</option>
                <option value={12}>हर 12 घंटे</option>
                <option value={24}>हर 24 घंटे</option>
              </select>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={examFilterInput}
                onChange={(e) => setExamFilterInput(e.target.checked)}
              />
              <span>परीक्षा-केंद्रित स्मार्ट फ़िल्टर (गैर-ज़रूरी क्राइम/गॉसिप हटाएँ)</span>
            </label>

            <button type="submit" className="admin-pill-link is-primary" disabled={savingCfg}>
              <Save size={14} />
              <span>{savingCfg ? 'सहेज रहा है...' : 'सेटिंग्स सहेजें'}</span>
            </button>
          </form>

          {/* Add Custom RSS Form */}
          <form onSubmit={handleAddSource} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, marginBottom: 12 }}>
            <input
              type="text"
              className="admin-input"
              placeholder="स्रोत का नाम (जैसे: RBI Press Releases)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              type="url"
              className="admin-input"
              placeholder="https://... (RSS/Atom URL)"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
            <select
              className="admin-input"
              value={newLang}
              onChange={(e) => setNewLang(e.target.value)}
            >
              <option value="hi">हिंदी (Hindi)</option>
              <option value="en">अंग्रेज़ी (English)</option>
            </select>
            <select
              className="admin-input"
              value={newDefaultCat}
              onChange={(e) => setNewDefaultCat(e.target.value)}
            >
              {CATEGORY_OPTIONS.filter((c) => c.id !== 'all').map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <button type="submit" className="admin-pill-link is-primary" disabled={addingSource}>
              <Plus size={14} />
              <span>{addingSource ? 'जोड़ रहा है...' : 'कस्टम RSS जोड़ें'}</span>
            </button>
          </form>

          {/* Sources List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {sources.map((src) => (
              <div
                key={src.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  fontSize: '0.8rem',
                }}
              >
                <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong>{src.name}</strong>
                    <span className="cms-tag-pill" style={{ fontSize: '0.68rem' }}>
                      {src.lang === 'hi' ? 'हिंदी' : 'EN'}
                    </span>
                    <span className="cms-tag-pill" style={{ fontSize: '0.68rem' }}>
                      {CATEGORY_LABELS[src.defaultCategory] || 'राष्ट्रीय'}
                    </span>
                    {src.lastStatus ? (
                      <span
                        className="cms-tag-pill"
                        style={
                          src.lastStatus.startsWith('OK')
                            ? { fontSize: '0.68rem', background: 'rgba(34, 197, 94, 0.12)', color: '#16a34a' }
                            : { fontSize: '0.68rem', background: 'rgba(245, 158, 11, 0.14)', color: '#d97706' }
                        }
                      >
                        {src.lastStatus}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                    {src.url}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="cms-chip-btn"
                    onClick={() => handleToggleSource(src)}
                  >
                    {src.enabled ? '✅ सक्रिय (बंद करें)' : '⏸️ निष्क्रिय (चालू करें)'}
                  </button>
                  <button
                    type="button"
                    className="cms-chip-btn"
                    title="स्रोत हटाएं"
                    onClick={() => handleDeleteSource(src.id)}
                    style={{ color: '#ef4444' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Filter Bar & News Feed */}
      <section className="admin-card" style={{ padding: '12px 14px' }}>
        <div className="cms-bar-row" style={{ marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
          <div className="cms-status-tabs">
            <button
              type="button"
              className={`cms-tab-btn ${viewTab === 'feed' ? 'is-active' : ''}`}
              onClick={() => setViewTab('feed')}
            >
              📰 सभी खबरें ({counts.total})
            </button>
            <button
              type="button"
              className={`cms-tab-btn ${viewTab === 'bookmarked' ? 'is-active' : ''}`}
              onClick={() => setViewTab('bookmarked')}
            >
              🔖 बुकमार्क ({counts.bookmarked})
            </button>
            <button
              type="button"
              className={`cms-tab-btn ${viewTab === 'sent' ? 'is-active' : ''}`}
              onClick={() => setViewTab('sent')}
            >
              ✅ पोस्ट में भेजी ({counts.sent})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', flex: '1 1 260px', justifyContent: 'flex-end' }}>
            <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 280 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', opacity: 0.6 }} />
              <input
                type="text"
                className="admin-input"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: '0.82rem' }}
                placeholder="खबर, विषय या स्रोत खोजें..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>

            <select
              className="admin-input"
              style={{ width: 'auto', padding: '6px 10px', fontSize: '0.82rem' }}
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
            >
              <option value="all">सभी भाषाएँ</option>
              <option value="hi">हिंदी</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        {/* Category Chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={categoryFilter === cat.id ? 'cms-tab-btn is-active' : 'cms-chip-btn'}
              style={{ fontSize: '0.76rem', padding: '4px 10px' }}
              onClick={() => setCategoryFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            परीक्षा न्यूज़ RSS फीड लोड हो रहा है...
          </div>
        ) : filteredItems.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            इस फ़िल्टर में कोई खबर नहीं मिली। ताज़ा खबरें लाने के लिए ऊपर <strong>"अभी सिंक करें"</strong> दबाएँ।
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredItems.map((item) => (
              <article
                key={item.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: item.bookmarked
                    ? '1px solid rgba(245, 158, 11, 0.45)'
                    : '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '0.74rem' }}>
                  <span className="cms-tag-pill" style={{ background: 'rgba(59, 130, 246, 0.14)', color: '#3b82f6' }}>
                    {CATEGORY_LABELS[item.category] || 'राष्ट्रीय'}
                  </span>
                  <span className="cms-tag-pill">
                    {item.lang === 'hi' ? 'हिंदी' : 'EN'}
                  </span>
                  {(item.matchedTags || []).map((t, tIdx) => (
                    <span key={tIdx} className="cms-tag-pill" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10b981' }}>
                      #{t}
                    </span>
                  ))}
                  {item.sentToPost ? (
                    <span className="cms-tag-pill" style={{ background: 'rgba(34, 197, 94, 0.14)', color: '#16a34a' }}>
                      <CheckCircle2 size={11} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                      पोस्ट में भेजी गई
                    </span>
                  ) : null}
                  <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
                    {item.sourceName} · {item.pubDateMs ? formatDateTime(item.pubDateMs) : ''}
                  </span>
                </div>

                <h3 style={{ margin: 0, fontSize: '0.96rem', lineHeight: 1.4 }}>{item.title}</h3>

                {item.summary ? (
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {item.summary}
                  </p>
                ) : null}

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  <button
                    type="button"
                    className="cms-chip-btn"
                    onClick={() => handleCopyOneLiner(item)}
                  >
                    <Copy size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                    {copiedId === item.id ? 'कॉपी हो गया!' : 'वन-लाइनर कॉपी'}
                  </button>

                  <button
                    type="button"
                    className="cms-chip-btn"
                    style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#3b82f6' }}
                    onClick={() => handleSendToPost(item)}
                  >
                    <FilePlus2 size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                    समसामयिकी पोस्ट में भेजें
                  </button>

                  <button
                    type="button"
                    className="cms-chip-btn"
                    style={item.bookmarked ? { background: 'rgba(245, 158, 11, 0.16)', color: '#d97706' } : undefined}
                    onClick={() => handleItemAction(item, item.bookmarked ? 'unbookmark' : 'bookmark')}
                  >
                    <Bookmark size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                    {item.bookmarked ? 'बुकमार्क हटाएं' : 'बुकमार्क'}
                  </button>

                  {item.link ? (
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cms-chip-btn"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                      मूल खबर पढ़ें
                    </a>
                  ) : null}

                  <button
                    type="button"
                    className="cms-chip-btn"
                    style={{ color: '#ef4444', marginLeft: 'auto' }}
                    onClick={() => handleItemAction(item, 'archive')}
                    title="सूची से हटाएं"
                  >
                    <Trash2 size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                    हटाएं
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
