import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import {
  getCaMonitorState,
  performCaAlertAction,
  runCaMonitorScan,
  saveCaMonitorConfig,
} from '../services/adminApi.js'
import { listPages, listPosts, loadExternalPageMenus } from '../services/cmsService.js'
import { formatDateTime } from '../utils/slugify.js'

function decodeUtf8B64(b64 = '') {
  try {
    if (!b64) return ''
    const bin = atob(String(b64).trim())
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder('utf-8').decode(bytes)
  } catch {
    return ''
  }
}

function stripHtmlToPlain(html = '') {
  if (!html) return ''
  try {
    const doc = new DOMParser().parseFromString(String(html), 'text/html')
    doc.querySelectorAll('script, style').forEach((n) => n.remove())

    // Format tables cleanly as "col1 | col2 | col3" per row before flattening blocks
    doc.querySelectorAll('table').forEach((table) => {
      const rowLines = []
      table.querySelectorAll('tr').forEach((tr) => {
        const cells = []
        tr.querySelectorAll('th, td').forEach((cell) => {
          const cellText = (cell.textContent || '')
            .replace(/\u00a0/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
          if (cellText) cells.push(cellText)
        })
        if (cells.length > 0) rowLines.push(cells.join(' | '))
      })
      const replacement = doc.createTextNode(`\n${rowLines.join('\n')}\n`)
      table.parentNode?.replaceChild(replacement, table)
    })

    doc.querySelectorAll('br').forEach((br) => {
      br.parentNode?.replaceChild(doc.createTextNode('\n'), br)
    })

    doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, section, article').forEach((el) => {
      el.appendChild(doc.createTextNode('\n'))
    })

    const text = (doc.body?.textContent || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim()
    if (text) return text
  } catch {}
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractPostSlugsFromHtml(html = '') {
  const slugs = new Set()
  const raw = String(html || '')
  const regex = /\/post\/([a-zA-Z0-9_-]+)/g
  let m
  while ((m = regex.exec(raw)) !== null) {
    if (m[1]) slugs.add(m[1].toLowerCase())
  }
  return slugs
}

function collectJsonListTextAndSlugs(arr, blocks, slugs) {
  if (!Array.isArray(arr)) return
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue
    for (const urlField of [item.url, item.playUrl, item.href]) {
      if (urlField) {
        for (const s of extractPostSlugsFromHtml(String(urlField))) slugs.add(s)
      }
    }
    if (item.rawHtml) {
      const t = stripHtmlToPlain(String(item.rawHtml))
      if (t) blocks.push(`${item.label || item.title || 'विवरण'}: ${t}`)
      for (const s of extractPostSlugsFromHtml(String(item.rawHtml))) slugs.add(s)
    }
    const label = String(item.label || item.title || item.q || item.question || item.key || '').trim()
    const val = String(item.value || item.text || item.sub || item.a || item.answer || item.note || '').trim()
    if (label && val) {
      blocks.push(`${label}: ${stripHtmlToPlain(val)}`)
    } else if (val) {
      const plainVal = stripHtmlToPlain(val)
      if (plainVal) blocks.push(plainVal)
    } else if (label && !item.rawHtml) {
      blocks.push(label)
    }
  }
}

function extractInteractiveCardTextAndSlugs(card) {
  const blocks = []
  const slugs = new Set()
  if (!card || !card.enabled) return { extraText: '', slugs }

  const head = [card.title, card.badge, card.subtitle].map((v) => String(v || '').trim()).filter(Boolean)
  if (head.length) blocks.push(`कार्ड: ${head.join(' — ')}`)

  const dates = Array.isArray(card.dates) ? card.dates : []
  for (const d of dates) {
    if (!d) continue
    const dtStr = Array.isArray(d.dates) ? d.dates.join(', ') : d.date || ''
    const parts = [d.label, d.note, dtStr].map((v) => String(v || '').trim()).filter(Boolean)
    if (parts.length) blocks.push(`तिथि: ${parts.join(' — ')}`)
  }

  const buttons = Array.isArray(card.buttons) ? card.buttons : []
  for (const b of buttons) {
    if (!b) continue
    if (b.url) {
      for (const s of extractPostSlugsFromHtml(String(b.url))) slugs.add(s)
    }
    const parts = [b.label, b.description].map((v) => String(v || '').trim()).filter(Boolean)
    if (parts.length) blocks.push(parts.join(' — '))
  }

  const tables = Array.isArray(card.tables) ? card.tables : []
  for (const tbl of tables) {
    if (!tbl) continue
    if (tbl.title) blocks.push(`तालिका: ${String(tbl.title).trim()}`)
    if (tbl.rawHtml) {
      const txt = stripHtmlToPlain(String(tbl.rawHtml))
      if (txt) blocks.push(txt)
      for (const s of extractPostSlugsFromHtml(String(tbl.rawHtml))) slugs.add(s)
    }
    const headers = Array.isArray(tbl.headers) ? tbl.headers : []
    if (headers.length) blocks.push(headers.join(' | '))
    const rows = Array.isArray(tbl.rows) ? tbl.rows : []
    for (const row of rows) {
      if (Array.isArray(row)) {
        const line = row.map((c) => stripHtmlToPlain(String(c ?? ''))).filter(Boolean).join(' | ')
        if (line) blocks.push(line)
        for (const cell of row) {
          for (const s of extractPostSlugsFromHtml(String(cell || ''))) slugs.add(s)
        }
      }
    }
    if (Array.isArray(tbl.buttons)) {
      collectJsonListTextAndSlugs(tbl.buttons, blocks, slugs)
    }
  }

  return { extraText: blocks.join('\n'), slugs }
}

function extractContainersAndSlugs(html = '') {
  const blocks = []
  const slugs = extractPostSlugsFromHtml(html)
  if (typeof DOMParser !== 'undefined' && html) {
    try {
      const doc = new DOMParser().parseFromString(String(html), 'text/html')
      const blockSelector = [
        'div[data-sw-template-container]',
        'div[data-sw-html-block]',
        'div[data-sw-container-card]',
        'div[data-sw-quick-links]',
        'div[data-sw-pdf-card]',
        'div[data-sw-alert-box]',
        'div[data-sw-faq-box]',
        'div[data-sw-keyinfo-box]',
      ].join(', ')

      doc.querySelectorAll(blockSelector).forEach((el) => {
        const title = el.getAttribute('data-title') || ''
        const subtitle = el.getAttribute('data-subtitle') || ''
        const note = el.getAttribute('data-note') || ''
        if (title || subtitle) blocks.push([title, subtitle].filter(Boolean).join(' — '))
        if (note) blocks.push(note)

        for (const urlAttr of ['data-play-url', 'data-url']) {
          const u = el.getAttribute(urlAttr) || ''
          if (u) {
            for (const s of extractPostSlugsFromHtml(u)) slugs.add(s)
          }
        }

        for (const htmlAttr of ['data-summary-b64', 'data-raw-html-b64', 'data-body-b64']) {
          const b64 = el.getAttribute(htmlAttr) || ''
          if (!b64) continue
          const decoded = decodeUtf8B64(b64)
          const txt = stripHtmlToPlain(decoded)
          if (txt) blocks.push(txt)
          for (const s of extractPostSlugsFromHtml(decoded)) slugs.add(s)
        }

        for (const rawAttr of ['data-raw-html', 'data-body']) {
          const val = el.getAttribute(rawAttr) || ''
          if (!val) continue
          const txt = stripHtmlToPlain(val)
          if (txt) blocks.push(txt)
          for (const s of extractPostSlugsFromHtml(val)) slugs.add(s)
        }

        for (const attr of ['data-row1-b64', 'data-row2-b64', 'data-row3-b64', 'data-items-b64', 'data-links-b64']) {
          const b64 = el.getAttribute(attr) || ''
          if (!b64) continue
          try {
            const arr = JSON.parse(decodeUtf8B64(b64) || '[]')
            collectJsonListTextAndSlugs(arr, blocks, slugs)
          } catch {}
        }

        const plainItems = el.getAttribute('data-items') || ''
        if (plainItems) {
          try {
            const arr = JSON.parse(plainItems)
            collectJsonListTextAndSlugs(arr, blocks, slugs)
          } catch {}
        }
      })
    } catch {}
  }
  return { extraText: blocks.join('\n'), slugs }
}

async function buildClientCurrentAffairsSections() {
  const [pages, posts] = await Promise.all([
    listPages({ hydrateMenus: false }).catch(() => []),
    listPosts().catch(() => []),
  ])

  const caPage =
    pages.find((p) => String(p?.slug || '').trim().toLowerCase() === 'current-aff') ||
    pages.find((p) => String(p?.id || '').trim().toLowerCase() === 'current-aff') ||
    null

  if (!caPage) return []

  const sections = []
  const linkedSlugs = new Set()
  const pageEditUrl = `/admin/pages?edit=${encodeURIComponent(`page_${caPage.id}`)}`

  const pushSection = (sec) => {
    const clean = String(sec.text || '').trim()
    if (clean.length < 18) return
    sections.push({
      ...sec,
      text: clean.slice(0, 12000),
    })
  }

  const processHtml = (html, meta, card = null) => {
    const plain = stripHtmlToPlain(html)
    const { extraText, slugs } = extractContainersAndSlugs(html)
    const cardRes = extractInteractiveCardTextAndSlugs(card)
    for (const s of slugs) linkedSlugs.add(s)
    for (const s of cardRes.slugs) linkedSlugs.add(s)
    const combined = [plain, extraText, cardRes.extraText].filter(Boolean).join('\n').trim()
    if (combined) pushSection({ ...meta, text: combined })
  }

  if (caPage.content || caPage.interactiveCard?.enabled) {
    processHtml(
      caPage.content || '',
      {
        sourceType: 'page',
        sourceId: caPage.id,
        sourceTitle: caPage.title || 'समसामयिकी मुख्य पेज',
        sourceUrl: '/page/current-aff',
        editUrl: pageEditUrl,
      },
      caPage.interactiveCard,
    )
  }

  let menus = Array.isArray(caPage.pageMenus) ? caPage.pageMenus : []
  if (menus.length === 0 && caPage.pageMenusExternal === 'rtdb') {
    menus = await loadExternalPageMenus(caPage.id).catch(() => [])
  }

  for (const menu of menus) {
    const menuLabel = menu?.labelHi || menu?.labelEn || 'मेन्यू'
    if (menu?.content || menu?.interactiveCard?.enabled) {
      processHtml(
        menu.content || '',
        {
          sourceType: 'menu',
          sourceId: `${caPage.id}_${menu.id || menuLabel}`,
          sourceTitle: `समसामयिकी › ${menuLabel}`,
          sourceUrl: '/page/current-aff',
          editUrl: pageEditUrl,
        },
        menu.interactiveCard,
      )
    }
    if (menu?.url) {
      for (const s of extractPostSlugsFromHtml(String(menu.url))) linkedSlugs.add(s)
    }
    const subs = Array.isArray(menu?.submenus) ? menu.submenus : []
    for (const sub of subs) {
      const subLabel = sub?.labelHi || sub?.labelEn || 'सबमेन्यू'
      if (sub?.content || sub?.interactiveCard?.enabled) {
        processHtml(
          sub.content || '',
          {
            sourceType: 'submenu',
            sourceId: `${caPage.id}_${sub.id || subLabel}`,
            sourceTitle: `समसामयिकी › ${menuLabel} › ${subLabel}`,
            sourceUrl: '/page/current-aff',
            editUrl: pageEditUrl,
          },
          sub.interactiveCard,
        )
      }
      if (sub?.url) {
        for (const s of extractPostSlugsFromHtml(String(sub.url))) linkedSlugs.add(s)
      }
    }
  }

  for (const p of posts) {
    const pSlug = String(p?.slug || '').trim().toLowerCase()
    const pId = String(p?.id || '').trim().toLowerCase()
    if (!linkedSlugs.has(pSlug) && !linkedSlugs.has(pId)) continue
    const plain = stripHtmlToPlain(p.content || '')
    const { extraText } = extractContainersAndSlugs(p.content || '')
    const cardRes = extractInteractiveCardTextAndSlugs(p.interactiveCard)
    const combined = [plain, extraText, cardRes.extraText].filter(Boolean).join('\n').trim()
    if (combined) {
      pushSection({
        sourceType: 'post',
        sourceId: p.id,
        sourceTitle: `पोस्ट: ${p.title || p.slug}`,
        sourceUrl: `/post/${p.slug || p.id}`,
        editUrl: '/admin/posts',
        text: combined,
      })
    }
  }

  return sections
}

export default function CurrentAffairsUpdatesManager() {
  const { isSuperAdmin } = useAuth()
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [savingConfig, setSavingConfig] = useState(false)
  const [config, setConfig] = useState({
    provider: 'gemini',
    hasApiKey: false,
    maskedApiKey: '',
    hasGroqApiKey: false,
    maskedGroqApiKey: '',
    hasAnyApiKey: false,
    model: 'gemini-3.5-flash-lite',
    groqModel: 'groq/compound',
    fallbackEnabled: true,
    scheduleMode: 'daily',
    lastScanMs: 0,
    lastScanStatus: '',
    lastScanSummary: '',
    lastScanReport: null,
  })
  const [alerts, setAlerts] = useState([])
  const [statusFilter, setStatusFilter] = useState('pending')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(true)
  const [expandedSections, setExpandedSections] = useState({})
  const [copiedReport, setCopiedReport] = useState(false)
  const [providerInput, setProviderInput] = useState('gemini')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [modelInput, setModelInput] = useState('gemini-3.5-flash-lite')
  const [groqApiKeyInput, setGroqApiKeyInput] = useState('')
  const [showGroqKey, setShowGroqKey] = useState(false)
  const [groqModelInput, setGroqModelInput] = useState('groq/compound')
  const [fallbackInput, setFallbackInput] = useState(true)
  const [scheduleInput, setScheduleInput] = useState('daily')
  const [message, setMessage] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const broadcastAlerts = (list) => {
    window.dispatchEvent(new CustomEvent('swadhyay:ca-alerts-updated', { detail: { alerts: list } }))
  }

  const loadMonitorState = useCallback(async () => {
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await getCaMonitorState()
      const nextCfg = res?.config || {}
      const nextAlerts = Array.isArray(res?.alerts) ? res.alerts : []
      setConfig(nextCfg)
      setProviderInput(nextCfg.provider || 'gemini')
      setModelInput(nextCfg.model || 'gemini-3.5-flash-lite')
      setGroqModelInput(nextCfg.groqModel || 'compound-beta')
      setFallbackInput(nextCfg.fallbackEnabled !== false)
      setScheduleInput(nextCfg.scheduleMode || 'daily')
      if (!nextCfg.hasAnyApiKey && !nextCfg.hasApiKey && isSuperAdmin) setSettingsOpen(true)
      setAlerts(nextAlerts)
      broadcastAlerts(nextAlerts)
    } catch (err) {
      setErrorMsg(err?.message || 'समसामयिकी अपडेट अलर्ट लोड करने में त्रुटि हुई।')
    } finally {
      setLoading(false)
    }
  }, [isSuperAdmin])

  useEffect(() => {
    loadMonitorState()
  }, [loadMonitorState])

  async function handleSaveSettings(e) {
    e?.preventDefault?.()
    if (!isSuperAdmin) {
      setErrorMsg('केवल Super Admin ही Gemini API Key और सेटिंग्स बदल सकते हैं।')
      return
    }
    setSavingConfig(true)
    setMessage('')
    setErrorMsg('')
    try {
      const res = await saveCaMonitorConfig({
        provider: providerInput,
        geminiApiKey: apiKeyInput.trim(),
        model: modelInput,
        groqApiKey: groqApiKeyInput.trim(),
        groqModel: groqModelInput,
        fallbackEnabled: fallbackInput,
        scheduleMode: scheduleInput,
      })
      const nextCfg = res?.config || {}
      setConfig(nextCfg)
      setApiKeyInput('')
      setGroqApiKeyInput('')
      setMessage('AI सेटिंग्स (Gemini व Groq) सफलतापूर्वक सेव हो गईं।')
      if (nextCfg.hasAnyApiKey || nextCfg.hasApiKey) setSettingsOpen(false)
    } catch (err) {
      setErrorMsg(err?.message || 'सेटिंग्स सेव करने में त्रुटि हुई।')
    } finally {
      setSavingConfig(false)
    }
  }

  async function handleClearKey(which) {
    setSavingConfig(true)
    setMessage('')
    setErrorMsg('')
    try {
      const res = await saveCaMonitorConfig({
        provider: providerInput,
        clearApiKey: which === 'gemini',
        clearGroqApiKey: which === 'groq',
        model: modelInput,
        groqModel: groqModelInput,
        fallbackEnabled: fallbackInput,
        scheduleMode: scheduleInput,
      })
      setConfig(res?.config || {})
      if (which === 'gemini') setApiKeyInput('')
      if (which === 'groq') setGroqApiKeyInput('')
      setMessage(which === 'groq' ? 'Groq API Key हटा दी गई।' : 'Gemini API Key हटा दी गई।')
    } catch (err) {
      setErrorMsg(err?.message || 'API Key हटाने में त्रुटि हुई।')
    } finally {
      setSavingConfig(false)
    }
  }

  async function handleScanNow() {
    const hasConfigured = Boolean(config.hasAnyApiKey || config.hasApiKey || config.hasGroqApiKey)
    const hasNewKey = Boolean(apiKeyInput.trim() || groqApiKeyInput.trim())
    if (!hasConfigured && (!isSuperAdmin || !hasNewKey)) {
      if (isSuperAdmin) {
        setSettingsOpen(true)
        setErrorMsg('कृपया पहले नीचे Gemini या Groq API Key डालकर सेव करें।')
      } else {
        setErrorMsg('AI API Key अभी Super Admin द्वारा सेट नहीं की गई है।')
      }
      return
    }
    setScanning(true)
    setMessage('')
    setErrorMsg('')
    try {
      if (hasNewKey && isSuperAdmin) {
        const cfgRes = await saveCaMonitorConfig({
          provider: providerInput,
          geminiApiKey: apiKeyInput.trim(),
          model: modelInput,
          groqApiKey: groqApiKeyInput.trim(),
          groqModel: groqModelInput,
          fallbackEnabled: fallbackInput,
          scheduleMode: scheduleInput,
        })
        if (cfgRes?.config) setConfig(cfgRes.config)
        setApiKeyInput('')
        setGroqApiKeyInput('')
      }
      const sections = await buildClientCurrentAffairsSections()
      const res = await runCaMonitorScan({ sections })
      if (res?.config) setConfig(res.config)
      const nextAlerts = Array.isArray(res?.alerts) ? res.alerts : []
      setAlerts(nextAlerts)
      broadcastAlerts(nextAlerts)
      setStatusFilter('pending')
      setMessage(
        res?.config?.lastScanSummary ||
          `${res?.scannedSections || 0} सेक्शन जांचे गए (${res?.newAlertsCount || 0} नए अलर्ट)।`,
      )
    } catch (err) {
      setErrorMsg(err?.message || 'Gemini AI जाँच (Scan) असफल रही।')
    } finally {
      setScanning(false)
    }
  }

  async function handleAlertAction(id, action) {
    setErrorMsg('')
    try {
      const res = await performCaAlertAction({ id, action })
      const nextAlerts = Array.isArray(res?.alerts) ? res.alerts : []
      setAlerts(nextAlerts)
      broadcastAlerts(nextAlerts)
    } catch (err) {
      setErrorMsg(err?.message || 'कार्रवाई करने में त्रुटि हुई।')
    }
  }

  const counts = useMemo(() => {
    const out = { pending: 0, resolved: 0, ignored: 0, all: alerts.length }
    for (const a of alerts) {
      if (a.status === 'pending') out.pending += 1
      else if (a.status === 'resolved') out.resolved += 1
      else if (a.status === 'ignored') out.ignored += 1
    }
    return out
  }, [alerts])

  const filteredAlerts = useMemo(() => {
    if (statusFilter === 'all') return alerts
    return alerts.filter((a) => a.status === statusFilter)
  }, [alerts, statusFilter])

  return (
    <div className="admin-page" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Header Card */}
      <section className="admin-page-head">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={20} style={{ color: '#f59e0b' }} />
            <span>समसामयिकी अपडेट अलर्ट (Updation Required)</span>
          </h1>
          <p>
            Gemini AI व Groq AI (लाइव वेब सर्च) से <code>/page/current-aff</code> पेज व उससे जुड़ी पोस्ट्स में पुराने हो चुके
            तथ्यों की पहचान करें।
          </p>
          {config.lastScanMs ? (
            <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Clock size={13} />
              <span>अंतिम जाँच: {formatDateTime(config.lastScanMs)}</span>
              {config.lastScanSummary ? <span>· {config.lastScanSummary}</span> : null}
              {config.lastScanReport?.sections?.length ? (
                <button
                  type="button"
                  className="cms-chip-btn"
                  onClick={() => setReportOpen((p) => !p)}
                >
                  {reportOpen
                    ? `जाँच समरी छुपाएं (${config.lastScanReport.sections.length})`
                    : `क्या-क्या जाँचा गया देखें (${config.lastScanReport.sections.length})`}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="admin-quick-actions">
          <button
            type="button"
            className="admin-pill-link is-primary"
            onClick={handleScanNow}
            disabled={scanning}
          >
            <RefreshCw size={15} className={scanning ? 'mqp-spin' : ''} />
            <span>{scanning ? 'AI जाँच रहा है...' : 'अभी जाँचें (Scan Now)'}</span>
          </button>
          {isSuperAdmin ? (
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => setSettingsOpen((p) => !p)}
            >
              <Settings2 size={15} />
              <span>AI सेटिंग्स</span>
            </button>
          ) : null}
          <button
            type="button"
            className="admin-pill-link"
            onClick={loadMonitorState}
            disabled={loading}
          >
            <RotateCcw size={15} />
            <span>रिफ्रेश</span>
          </button>
        </div>
      </section>

      {message ? (
        <div className="admin-alert" role="status">
          {message}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          className="admin-alert"
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            borderColor: 'rgba(239, 68, 68, 0.4)',
            color: '#ef4444',
          }}
        >
          {errorMsg}
        </div>
      ) : null}

      {/* AI Settings Drawer (Super Admin only) */}
      {isSuperAdmin && settingsOpen ? (
        <section className="admin-card">
          <div className="admin-card-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <KeyRound size={17} />
              <span>Gemini व Groq AI कॉन्फ़िगरेशन (केवल Super Admin)</span>
            </h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span
                className="cms-tag-pill"
                style={
                  config.hasApiKey
                    ? { background: 'rgba(34, 197, 94, 0.14)', color: '#16a34a', borderColor: 'rgba(34, 197, 94, 0.35)' }
                    : { background: 'var(--chip)', color: 'var(--text-muted)' }
                }
              >
                {config.hasApiKey ? `Gemini: ${config.maskedApiKey}` : 'Gemini: सेट नहीं'}
              </span>
              <span
                className="cms-tag-pill"
                style={
                  config.hasGroqApiKey
                    ? { background: 'rgba(34, 197, 94, 0.14)', color: '#16a34a', borderColor: 'rgba(34, 197, 94, 0.35)' }
                    : { background: 'var(--chip)', color: 'var(--text-muted)' }
                }
              >
                {config.hasGroqApiKey ? `Groq: ${config.maskedGroqApiKey}` : 'Groq: सेट नहीं'}
              </span>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="cms-form">
            <div className="cms-field-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <div className="cms-field">
                <label htmlFor="ca-ai-provider">प्राथमिक AI प्रोवाइडर</label>
                <select
                  id="ca-ai-provider"
                  value={providerInput}
                  onChange={(e) => setProviderInput(e.target.value)}
                >
                  <option value="gemini">Google Gemini (Google Search सहित)</option>
                  <option value="groq">Groq (Compound Web Search)</option>
                </select>
              </div>

              <div className="cms-field">
                <label htmlFor="ca-schedule-mode">स्वचालित स्कैन (Auto Scan)</label>
                <select
                  id="ca-schedule-mode"
                  value={scheduleInput}
                  onChange={(e) => setScheduleInput(e.target.value)}
                >
                  <option value="daily">दैनिक (हर 24 घंटे में अपने-आप)</option>
                  <option value="weekly">साप्ताहिक (हर 7 दिन में अपने-आप)</option>
                  <option value="manual">केवल मैन्युअल (सिर्फ़ बटन दबाने पर)</option>
                </select>
              </div>
            </div>

            <div className="cms-field-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
              <div className="cms-field">
                <label htmlFor="ca-gemini-key">
                  Gemini API Key {config.hasApiKey ? '(बदलने के लिए नई Key डालें)' : ''}
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="ca-gemini-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={config.hasApiKey ? `सेव्ड: ${config.maskedApiKey}` : 'AIza... पेस्ट करें'}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="admin-icon-btn"
                    onClick={() => setShowKey((p) => !p)}
                    title={showKey ? 'छुपाएं' : 'दिखाएं'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="cms-field">
                <label htmlFor="ca-gemini-model">Gemini मॉडल</label>
                <select
                  id="ca-gemini-model"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                >
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (नवीनतम, तेज़ व Google Search युक्त)</option>
                  <option value="gemini-3.5-flash">gemini-3.5-flash (उच्च सटीकता)</option>
                  <option value="gemini-2.5-pro">gemini-2.5-pro</option>
                  <option value="gemini-2.5-flash">gemini-2.5-flash (लीगेसी)</option>
                </select>
              </div>
            </div>

            <div className="cms-field-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
              <div className="cms-field">
                <label htmlFor="ca-groq-key">
                  Groq API Key {config.hasGroqApiKey ? '(बदलने के लिए नई Key डालें)' : ''}
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="ca-groq-key"
                    type={showGroqKey ? 'text' : 'password'}
                    value={groqApiKeyInput}
                    onChange={(e) => setGroqApiKeyInput(e.target.value)}
                    placeholder={config.hasGroqApiKey ? `सेव्ड: ${config.maskedGroqApiKey}` : 'gsk_... पेस्ट करें'}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="admin-icon-btn"
                    onClick={() => setShowGroqKey((p) => !p)}
                    title={showGroqKey ? 'छुपाएं' : 'दिखाएं'}
                  >
                    {showGroqKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="cms-field">
                <label htmlFor="ca-groq-model">Groq मॉडल</label>
                <select
                  id="ca-groq-model"
                  value={groqModelInput}
                  onChange={(e) => setGroqModelInput(e.target.value)}
                >
                  <option value="groq/compound">groq/compound (लाइव वेब सर्च युक्त — अनुशंसित)</option>
                  <option value="groq/compound-mini">groq/compound-mini (तेज़ वेब सर्च)</option>
                  <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile (ऑटो न्यूज़ फ़ीड सहित)</option>
                  <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (ब्राउज़र सर्च)</option>
                  <option value="compound-beta">compound-beta (लीगेसी)</option>
                  <option value="compound-beta-mini">compound-beta-mini (लीगेसी)</option>
                </select>
              </div>
            </div>

            <label className="cms-checkbox">
              <input
                type="checkbox"
                checked={fallbackInput}
                onChange={(e) => setFallbackInput(e.target.checked)}
              />
              <span>एक API की लिमिट पूरी होने या त्रुटि आने पर दूसरी API को अपने-आप बैकअप के रूप में चलाएं</span>
            </label>

            <div className="cms-form-actions">
              <button type="submit" className="admin-pill-link is-primary" disabled={savingConfig}>
                <Save size={15} />
                <span>{savingConfig ? 'सेव हो रहा है...' : 'सेटिंग्स सेव करें'}</span>
              </button>
              {config.hasApiKey ? (
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => handleClearKey('gemini')}
                  disabled={savingConfig}
                  style={{ color: '#dc2626' }}
                >
                  <Trash2 size={14} />
                  <span>Gemini Key हटाएं</span>
                </button>
              ) : null}
              {config.hasGroqApiKey ? (
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => handleClearKey('groq')}
                  disabled={savingConfig}
                  style={{ color: '#dc2626' }}
                >
                  <Trash2 size={14} />
                  <span>Groq Key हटाएं</span>
                </button>
              ) : null}
            </div>
          </form>
        </section>
      ) : null}

      {/* Scanned Sections Report Summary */}
      {reportOpen && config.lastScanReport?.sections?.length > 0 ? (() => {
        const report = config.lastScanReport
        const reportSections = report.sections || []
        const allLinesOpen =
          reportSections.length > 0 &&
          reportSections.every((sec, idx) => Boolean(expandedSections[`${sec.sourceId || idx}_${idx}`]))
        const hasAiOnlyMode = (report.searchModesUsed || []).some((m) => String(m).includes('AI Knowledge Only'))

        const toggleAllLines = () => {
          if (allLinesOpen) {
            setExpandedSections({})
          } else {
            const next = {}
            reportSections.forEach((sec, idx) => {
              next[`${sec.sourceId || idx}_${idx}`] = true
            })
            setExpandedSections(next)
          }
        }

        const copyLineByLineReport = async () => {
          const out = [
            `समसामयिकी जाँच रिपोर्ट (${report.totalSectionsScanned ?? reportSections.length} सेक्शन)`,
            `सर्च मोड: ${(report.searchModesUsed || []).join(', ') || '—'}`,
          ]
          if (report.usedFallback && report.primaryFailureReason) {
            out.push(`ऑटो-बैकअप कारण: ${report.primaryFailureReason}`)
          }
          reportSections.forEach((sec, sIdx) => {
            out.push('')
            out.push(`### ${sIdx + 1}. ${sec.sourceTitle} (${sec.sourceUrl} | ${sec.charCount} अक्षर)`)
            if (Array.isArray(sec.searchQueries) && sec.searchQueries.length > 0) {
              out.push(`वेब सर्च क्वेरीज़: ${sec.searchQueries.join(' | ')}`)
            }
            if (Array.isArray(sec.lines) && sec.lines.length > 0) {
              sec.lines.forEach((ln) => {
                const tag =
                  ln.status === 'updation_required'
                    ? '[⚠️ Updation Required]'
                    : ln.status === 'skipped'
                      ? '[⏭️ छोड़ा गया]'
                      : '[✅ अद्यतन]'
                out.push(`  #${ln.lineNumber} ${tag} ${ln.text}`)
                if (ln.alert?.latestUpdate) {
                  out.push(`     -> नया अपडेट (${ln.alert.topicTitle}): ${ln.alert.latestUpdate}`)
                }
              })
            } else if (sec.preview) {
              out.push(`  सामग्री: ${sec.preview}`)
            }
          })
          try {
            await navigator.clipboard.writeText(out.join('\n'))
            setCopiedReport(true)
            setTimeout(() => setCopiedReport(false), 2000)
          } catch {}
        }

        return (
        <section className="admin-card" style={{ padding: '12px 14px' }}>
          <div className="admin-card-head" style={{ marginBottom: 8 }}>
            <h2 style={{ fontSize: '0.96rem' }}>
              अंतिम जाँच की समरी — क्या-क्या जाँचा गया ({report.totalSectionsScanned ?? reportSections.length} सेक्शन)
            </h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {(report.searchModesUsed || []).map((mode, idx) => (
                <span key={idx} className="cms-tag-pill" style={{ fontSize: '0.72rem' }}>
                  सर्च मोड: {mode}
                </span>
              ))}
              {reportSections.some((s) => Array.isArray(s.lines) && s.lines.length > 0) ? (
                <button
                  type="button"
                  className="cms-chip-btn"
                  onClick={toggleAllLines}
                >
                  {allLinesOpen ? 'सभी लाइनें बंद करें' : 'सभी लाइनें खोलें (Line-by-Line)'}
                </button>
              ) : null}
              <button
                type="button"
                className="cms-chip-btn"
                onClick={copyLineByLineReport}
                title="पूरी लाइन-बाय-लाइन रिपोर्ट कॉपी करें (0 API क्रेडिट)"
              >
                <Copy size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                {copiedReport ? 'कॉपी हो गया!' : 'रिपोर्ट कॉपी करें'}
              </button>
              <button
                type="button"
                className="cms-chip-btn"
                onClick={() => setReportOpen(false)}
              >
                बंद करें
              </button>
            </div>
          </div>

          {report.usedFallback && report.primaryFailureReason ? (
            <div
              style={{
                marginBottom: 8,
                padding: '6px 10px',
                borderRadius: 8,
                fontSize: '0.76rem',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#d97706',
              }}
            >
              <strong>ऑटो-बैकअप सूचना:</strong> प्राथमिक API में त्रुटि ({report.primaryFailureReason}) के कारण बैकअप AI से जाँच पूरी की गई।
            </div>
          ) : null}

          {hasAiOnlyMode ? (
            <div
              style={{
                marginBottom: 8,
                padding: '6px 10px',
                borderRadius: 8,
                fontSize: '0.76rem',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#ef4444',
              }}
            >
              <strong>ध्यान दें:</strong> यह जाँच बिना लाइव वेब सर्च के (केवल AI की पुरानी ट्रेनिंग मेमोरी से) हुई है — बिल्कुल ताज़ा 2027 बदलावों के लिए सेटिंग्स में लाइव सर्च वाला मॉडल (जैसे <code>gemini-3.5-flash-lite</code> या <code>groq/compound</code>) चुनें।
            </div>
          ) : null}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {reportSections.map((sec, idx) => {
              const secKey = `${sec.sourceId || idx}_${idx}`
              const lines = Array.isArray(sec.lines) ? sec.lines : []
              const queries = Array.isArray(sec.searchQueries) ? sec.searchQueries : []
              const unmatched = Array.isArray(sec.unmatchedAlerts) ? sec.unmatchedAlerts : []
              const isExpanded = Boolean(expandedSections[secKey])
              const totalLinesLabel = sec.totalLinesCount ?? lines.length

              return (
              <div
                key={secKey}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  fontSize: '0.8rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 340px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                      <span className="cms-tag-pill" style={{ fontSize: '0.68rem' }}>
                        {sec.sourceType === 'post'
                          ? 'लिंक्ड पोस्ट'
                          : sec.sourceType === 'submenu'
                            ? 'सबमेन्यू'
                            : sec.sourceType === 'menu'
                              ? 'मेन्यू'
                              : 'मुख्य पेज'}
                      </span>
                      <strong>{sec.sourceTitle}</strong>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        ({sec.sourceUrl} · {sec.charCount} अक्षर{totalLinesLabel ? ` · ${totalLinesLabel} पंक्तियाँ` : ''})
                      </span>
                    </div>
                    {!isExpanded && sec.preview ? (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-muted)',
                          lineHeight: 1.35,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        जाँची गई सामग्री: {sec.preview}
                        {sec.charCount > 320 ? '…' : ''}
                      </div>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                    {sec.providerUsed ? (
                      <span className="cms-tag-pill" style={{ fontSize: '0.68rem' }}>
                        {sec.providerUsed}
                      </span>
                    ) : null}
                    <span
                      className="cms-tag-pill"
                      style={
                        !sec.scanned
                          ? { background: 'var(--chip)', color: 'var(--text-muted)' }
                          : sec.alertsFound > 0
                            ? { background: 'rgba(239, 68, 68, 0.14)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.35)' }
                            : { background: 'rgba(34, 197, 94, 0.14)', color: '#16a34a', borderColor: 'rgba(34, 197, 94, 0.35)' }
                      }
                    >
                      {!sec.scanned
                        ? 'सीमा के कारण छोड़ा गया'
                        : sec.alertsFound > 0
                          ? `⚠️ ${sec.alertsFound} अपडेट मिला`
                          : '✅ अद्यतन'}
                    </span>
                    {lines.length > 0 ? (
                      <button
                        type="button"
                        className="cms-chip-btn"
                        onClick={() =>
                          setExpandedSections((prev) => ({
                            ...prev,
                            [secKey]: !prev[secKey],
                          }))
                        }
                      >
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        <span style={{ marginLeft: 4 }}>
                          {isExpanded ? 'लाइनें छुपाएं' : `लाइन-टू-लाइन (${lines.length})`}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {isExpanded && lines.length > 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingTop: 6,
                      borderTop: '1px dashed var(--border)',
                    }}
                  >
                    {queries.length > 0 ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', fontSize: '0.73rem' }}>
                        <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Search size={12} /> AI द्वारा की गई लाइव सर्च:
                        </span>
                        {queries.map((q, qIdx) => (
                          <span key={qIdx} className="cms-tag-pill" style={{ fontSize: '0.68rem' }}>
                            {q}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {lines.map((ln) => {
                        const isOutdated = ln.status === 'updation_required'
                        const isSkipped = ln.status === 'skipped'
                        return (
                          <div
                            key={ln.lineNumber}
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              border: isOutdated
                                ? '1px solid rgba(239, 68, 68, 0.35)'
                                : '1px solid var(--border)',
                              background: isOutdated ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-card)',
                              fontSize: '0.76rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                              <div style={{ flex: 1, minWidth: 0, lineHeight: 1.4, wordBreak: 'break-word' }}>
                                <span style={{ color: 'var(--text-muted)', fontWeight: 700, marginRight: 6 }}>
                                  #{ln.lineNumber}
                                </span>
                                <span>{ln.text}</span>
                              </div>
                              <span
                                className="cms-tag-pill"
                                style={
                                  isSkipped
                                    ? { fontSize: '0.66rem', flexShrink: 0, background: 'var(--chip)', color: 'var(--text-muted)' }
                                    : isOutdated
                                      ? { fontSize: '0.66rem', flexShrink: 0, background: 'rgba(239, 68, 68, 0.16)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.35)' }
                                      : { fontSize: '0.66rem', flexShrink: 0, background: 'rgba(34, 197, 94, 0.12)', color: '#16a34a', borderColor: 'rgba(34, 197, 94, 0.28)' }
                                }
                              >
                                {isSkipped ? 'छोड़ा गया' : isOutdated ? '⚠️ Updation Required' : '✅ अद्यतन'}
                              </span>
                            </div>
                            {ln.alert ? (
                              <div style={{ marginTop: 5, paddingTop: 5, borderTop: '1px dashed rgba(239, 68, 68, 0.25)', fontSize: '0.74rem', lineHeight: 1.4 }}>
                                <div>
                                  <strong>{ln.alert.topicTitle}:</strong>{' '}
                                  <span style={{ color: '#16a34a', fontWeight: 600 }}>{ln.alert.latestUpdate}</span>
                                </div>
                                {ln.alert.reason ? (
                                  <div style={{ color: 'var(--text-muted)' }}>कारण: {ln.alert.reason}</div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>

                    {unmatched.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                        {unmatched.map((ua, uIdx) => (
                          <div
                            key={uIdx}
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              border: '1px solid rgba(239, 68, 68, 0.35)',
                              background: 'rgba(239, 68, 68, 0.08)',
                              fontSize: '0.74rem',
                            }}
                          >
                            <strong>⚠️ {ua.topicTitle}:</strong> {ua.existingValue ? `("${ua.existingValue}" → ` : ''}
                            <span style={{ color: '#16a34a', fontWeight: 600 }}>{ua.latestUpdate}</span>
                            {ua.existingValue ? ')' : ''}
                            {ua.reason ? <div style={{ color: 'var(--text-muted)' }}>कारण: {ua.reason}</div> : null}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {sec.omittedLinesCount > 0 ? (
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        + {sec.omittedLinesCount} अतिरिक्त पंक्तियाँ प्रीव्यू सीमा (60 पंक्तियाँ / 4500 अक्षर) के कारण संक्षिप्त की गईं।
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              )
            })}
          </div>
        </section>
        )
      })() : null}

      {/* Filter Tabs */}
      <section className="admin-card" style={{ padding: '12px 14px' }}>
        <div className="cms-bar-row" style={{ marginBottom: 12 }}>
          <div className="cms-status-tabs">
            <button
              type="button"
              className={`cms-tab-btn ${statusFilter === 'pending' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('pending')}
            >
              ⚠️ Updation Required ({counts.pending})
            </button>
            <button
              type="button"
              className={`cms-tab-btn ${statusFilter === 'resolved' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('resolved')}
            >
              ✅ अपडेट हो गया ({counts.resolved})
            </button>
            <button
              type="button"
              className={`cms-tab-btn ${statusFilter === 'ignored' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('ignored')}
            >
              🙈 अनदेखा ({counts.ignored})
            </button>
            <button
              type="button"
              className={`cms-tab-btn ${statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              सभी ({counts.all})
            </button>
          </div>
          {counts.resolved + counts.ignored > 0 ? (
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => handleAlertAction('', 'clear_resolved')}
              style={{ height: 32, fontSize: '0.78rem' }}
            >
              <Trash2 size={13} />
              <span>निपटाए गए हटाएं</span>
            </button>
          ) : null}
        </div>

        {loading ? (
          <p className="cms-muted">अलर्ट लोड हो रहे हैं...</p>
        ) : filteredAlerts.length === 0 ? (
          <div style={{ padding: '26px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={30} style={{ opacity: 0.45, marginBottom: 6 }} />
            <p style={{ margin: 0, fontSize: '0.92rem' }}>
              {statusFilter === 'pending'
                ? 'अभी कोई लंबित "Updation Required" अलर्ट नहीं है। ताज़ा जाँच के लिए ऊपर "अभी जाँचें (Scan Now)" दबाएं।'
                : 'इस श्रेणी में कोई अलर्ट नहीं है।'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredAlerts.map((alert) => {
              const isPending = alert.status === 'pending'
              return (
                <article
                  key={alert.id}
                  style={{
                    border: `1px solid ${isPending ? 'rgba(239, 68, 68, 0.45)' : 'var(--border)'}`,
                    background: isPending ? 'rgba(239, 68, 68, 0.04)' : 'var(--surface-2)',
                    borderRadius: 12,
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            background: isPending
                              ? 'rgba(239, 68, 68, 0.16)'
                              : alert.status === 'resolved'
                                ? 'rgba(34, 197, 94, 0.15)'
                                : 'var(--chip)',
                            color: isPending
                              ? '#ef4444'
                              : alert.status === 'resolved'
                                ? '#16a34a'
                                : 'var(--text-muted)',
                          }}
                        >
                          {isPending ? (
                            <>
                              <AlertTriangle size={12} /> UPDATION REQUIRED
                            </>
                          ) : alert.status === 'resolved' ? (
                            '✅ अपडेट हो गया'
                          ) : (
                            'अनदेखा किया गया'
                          )}
                        </span>
                        <strong style={{ fontSize: '0.96rem' }}>{alert.topicTitle}</strong>
                        <span className="cms-tag-pill" style={{ fontSize: '0.7rem' }}>
                          {alert.confidence === 'high' ? 'उच्च विश्वसनीयता' : 'मध्यम विश्वसनीयता'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        स्रोत स्थान: <strong>{alert.sourceTitle}</strong> ({alert.sourceUrl}) ·{' '}
                        {formatDateTime(alert.detectedMs)}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {alert.editUrl ? (
                        <a
                          href={alert.editUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="admin-pill-link"
                          style={{ height: 30, fontSize: '0.76rem' }}
                        >
                          <ExternalLink size={13} />
                          <span>संपादित करें</span>
                        </a>
                      ) : null}
                      {isPending ? (
                        <>
                          <button
                            type="button"
                            className="admin-pill-link is-primary"
                            style={{ height: 30, fontSize: '0.76rem', background: '#16a34a', borderColor: '#16a34a' }}
                            onClick={() => handleAlertAction(alert.id, 'resolve')}
                          >
                            <CheckCircle2 size={13} />
                            <span>अपडेट हो गया</span>
                          </button>
                          <button
                            type="button"
                            className="admin-pill-link"
                            style={{ height: 30, fontSize: '0.76rem' }}
                            onClick={() => handleAlertAction(alert.id, 'ignore')}
                          >
                            <span>अनदेखा करें</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="admin-pill-link"
                          style={{ height: 30, fontSize: '0.76rem' }}
                          onClick={() => handleAlertAction(alert.id, 'reopen')}
                        >
                          <RotateCcw size={13} />
                          <span>पुनः खोलें</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="admin-icon-btn"
                        style={{ width: 30, height: 30, color: '#ef4444' }}
                        onClick={() => handleAlertAction(alert.id, 'delete')}
                        title="अलर्ट हटाएं"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="cms-field-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(239, 68, 68, 0.08)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        fontSize: '0.83rem',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#ef4444', marginBottom: 2 }}>
                        पेज पर पुराना विवरण:
                      </div>
                      <div>{alert.existingValue || '—'}</div>
                    </div>
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(34, 197, 94, 0.08)',
                        border: '1px solid rgba(34, 197, 94, 0.28)',
                        fontSize: '0.83rem',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#16a34a', marginBottom: 2 }}>
                        नया संभावित अपडेट (AI):
                      </div>
                      <div>{alert.latestUpdate}</div>
                    </div>
                  </div>

                  {alert.reason ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <strong>कारण:</strong> {alert.reason}
                    </div>
                  ) : null}

                  {Array.isArray(alert.sourceLinks) && alert.sourceLinks.length > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '0.74rem' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>स्रोत:</span>
                      {alert.sourceLinks.map((lnk, i) => (
                        <a
                          key={i}
                          href={lnk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="cms-chip-btn"
                          style={{ textDecoration: 'none' }}
                        >
                          {lnk.title || lnk.url}
                        </a>
                      ))}
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
