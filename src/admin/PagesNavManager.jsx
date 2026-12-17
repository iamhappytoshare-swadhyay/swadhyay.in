import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Menu as MenuIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import {
  deletePage,
  listPages,
  savePage,
} from '../services/cmsService.js'
import {
  DEFAULT_MENU_ITEMS,
  isExternalUrl,
  listMenuItems,
  normalizeMenuPath,
  reorderMenuItems,
  resetMenusToDefault,
  saveMenuItem,
  toggleMenuItemEnabled,
  deleteMenuItem,
  deleteMenuItemWithChildren,
} from '../services/menuService.js'
import { formatDateTime, slugify } from '../utils/slugify.js'
import RichTextEditor from './components/RichTextEditor.jsx'
import InteractiveCardBuilder from './components/InteractiveCardBuilder.jsx'

const BUILTIN_ROUTES = new Set(['/home', '/quiz', '/pyq', '/history', '/geography', '/ncert'])

const ICON_OPTIONS = [
  { value: '', label: 'कोई आइकन नहीं (None)' },
  { value: 'home', label: 'Home (होम)' },
  { value: 'book', label: 'Book (पुस्तक)' },
  { value: 'file', label: 'Document (दस्तावेज़)' },
  { value: 'landmark', label: 'History (इतिहास)' },
  { value: 'globe', label: 'Geography (भूगोल)' },
  { value: 'trophy', label: 'Trophy / Quiz (क्विज़)' },
  { value: 'help', label: 'Info / Help (जानकारी)' },
  { value: 'mail', label: 'Contact (संपर्क)' },
]

function extractSlugFromMenuItem(item) {
  if (!item) return ''
  const norm = normalizeMenuPath(item.url || '')
  if (norm.startsWith('/page/')) {
    return norm.replace(/^\/page\//, '').split('/')[0].toLowerCase()
  }
  const clean = norm.replace(/^\//, '').split('/')[0].toLowerCase()
  return clean || String(item.routeId || item.id || '').toLowerCase()
}

function findMatchingPage(item, pages) {
  if (!item || !Array.isArray(pages)) return null
  const slug = extractSlugFromMenuItem(item)
  if (!slug) return null
  return (
    pages.find((p) => {
      const pSlug = String(p.slug || p.id || '').toLowerCase()
      if (pSlug === slug) return true
      if (
        (slug === 'kvs-nvs' || slug === 'kvs' || slug === 'kvs_nvs') &&
        (pSlug === 'kvs-nvs' || pSlug === 'post-kvs-nvs' || pSlug === 'kvs' || pSlug === 'kvs_nvs')
      ) {
        return true
      }
      return false
    }) || null
  )
}

function findMatchingMenus(page, menuItems) {
  if (!page || !Array.isArray(menuItems)) return []
  const pSlug = String(page.slug || page.id || '').toLowerCase()
  if (!pSlug) return []
  return menuItems.filter((m) => {
    const mSlug = extractSlugFromMenuItem(m)
    if (mSlug === pSlug) return true
    if (
      (pSlug === 'kvs-nvs' || pSlug === 'post-kvs-nvs' || pSlug === 'kvs' || pSlug === 'kvs_nvs') &&
      (mSlug === 'kvs-nvs' || mSlug === 'kvs' || mSlug === 'kvs_nvs')
    ) {
      return true
    }
    return false
  })
}

const EMPTY_UNIFIED_FORM = {
  labelEn: '',
  labelHi: '',
  slug: '',
  url: '',
  icon: '',
  location: 'header', // 'header' | 'footer' | 'none'
  enabled: true,
  status: 'published', // 'published' | 'draft'
  openInNewTab: false,
  parentId: '',
  order: 10,
  content: '',
  interactiveCard: null,
  allowComments: 'allow',
  seoTitle: '',
  metaDescription: '',
}

export default function PagesNavManager() {
  const { user } = useAuth()
  const [pages, setPages] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [statusError, setStatusError] = useState(false)

  // View filter: 'header' | 'footer' | 'all'
  const [viewFilter, setViewFilter] = useState('header')
  const [searchQuery, setSearchQuery] = useState('')

  // Unified Editor Modal Box
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRow, setEditingRow] = useState(null) // { menuItem, page }
  const [form, setForm] = useState(EMPTY_UNIFIED_FORM)
  const [urlTouched, setUrlTouched] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [pagesList, menuList] = await Promise.all([
        listPages(),
        listMenuItems().catch(() => []),
      ])
      const resolvedMenus = menuList && menuList.length > 0 ? menuList : DEFAULT_MENU_ITEMS
      setPages(pagesList || [])
      setMenuItems(resolvedMenus)
      try {
        localStorage.setItem('swadhyay_cached_menus', JSON.stringify(resolvedMenus))
        const pub = (pagesList || []).filter((p) => p.status === 'published')
        localStorage.setItem('swadhyay_cached_pages', JSON.stringify(pub))
      } catch {}
    } catch (err) {
      setStatusError(true)
      setStatusMessage(err?.message || 'डेटा लोड करने में त्रुटि हुई।')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function notify(msg, isErr = false) {
    setStatusError(isErr)
    setStatusMessage(msg)
  }

  // Build unified rows based on viewFilter
  const unifiedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const rows = []

    const sortedMenus = [...menuItems].sort((a, b) => (a.order || 0) - (b.order || 0))
    const matchedPageIds = new Set()

    for (const m of sortedMenus) {
      const loc = m.location || 'header'
      if (viewFilter === 'header' && loc !== 'header') continue
      if (viewFilter === 'footer' && loc !== 'footer') continue

      const linkedPage = findMatchingPage(m, pages)
      if (linkedPage?.id) matchedPageIds.add(linkedPage.id)

      rows.push({
        key: `menu_${m.id}`,
        kind: 'menu',
        menuItem: m,
        page: linkedPage,
        titleEn: m.labelEn || linkedPage?.title || m.id,
        titleHi: m.labelHi || m.labelEn || linkedPage?.title || m.id,
        url: m.url || '',
        location: loc,
        enabled: m.enabled !== false,
        status: linkedPage?.status || (m.enabled !== false ? 'published' : 'draft'),
        order: m.order ?? 0,
        updatedAt: linkedPage?.updatedAt || m.updatedAt || null,
        isBuiltin: BUILTIN_ROUTES.has(normalizeMenuPath(m.url || '')),
        hasContent: Boolean(linkedPage?.content && linkedPage.content.replace(/<[^>]+>/g, '').trim()),
      })
    }

    if (viewFilter === 'all') {
      for (const p of pages) {
        if (matchedPageIds.has(p.id)) continue
        const linkedMenus = findMatchingMenus(p, menuItems)
        if (linkedMenus.length > 0) continue

        rows.push({
          key: `page_${p.id}`,
          kind: 'page',
          menuItem: null,
          page: p,
          titleEn: p.title || p.slug || 'Untitled',
          titleHi: p.title || p.slug || 'Untitled',
          url: `/page/${p.slug}`,
          location: 'none',
          enabled: false,
          status: p.status || 'draft',
          order: p.order ?? 999,
          updatedAt: p.updatedAt || p.createdAt || null,
          isBuiltin: false,
          hasContent: Boolean(p.content && p.content.replace(/<[^>]+>/g, '').trim()),
        })
      }
    }

    if (!q) return rows
    return rows.filter(
      (r) =>
        r.titleEn.toLowerCase().includes(q) ||
        r.titleHi.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q),
    )
  }, [menuItems, pages, viewFilter, searchQuery])

  const stats = useMemo(() => {
    const headerCount = menuItems.filter((m) => (m.location || 'header') === 'header' && m.enabled !== false).length
    const footerCount = menuItems.filter((m) => m.location === 'footer' && m.enabled !== false).length
    const contentCount = pages.filter((p) => p.status === 'published').length
    return {
      totalMenus: menuItems.length,
      headerCount,
      footerCount,
      contentCount,
    }
  }, [menuItems, pages])

  function openCreateModal() {
    setEditingRow(null)
    setUrlTouched(false)
    const maxOrder = menuItems.reduce((max, m) => Math.max(max, m.order || 0), 0)
    setForm({
      ...EMPTY_UNIFIED_FORM,
      location: viewFilter === 'footer' ? 'footer' : 'header',
      order: maxOrder + 10,
    })
    setModalOpen(true)
  }

  function openEditModal(row) {
    setEditingRow(row)
    setUrlTouched(true)
    const m = row.menuItem
    const p = row.page
    const url = m?.url || (p?.slug ? `/page/${p.slug}` : '')
    const slug = p?.slug || extractSlugFromMenuItem(m) || slugify(row.titleEn, 'page')
    setForm({
      labelEn: m?.labelEn || p?.title || '',
      labelHi: m?.labelHi || m?.labelEn || p?.title || '',
      slug,
      url,
      icon: m?.icon || '',
      location: m ? (m.location || 'header') : 'none',
      enabled: m ? m.enabled !== false : false,
      status: p?.status || (m?.enabled !== false ? 'published' : 'draft'),
      openInNewTab: Boolean(m?.openInNewTab),
      parentId: m?.parentId || '',
      order: m?.order ?? p?.order ?? 10,
      content: p?.content || '',
      interactiveCard: p?.interactiveCard || null,
      allowComments: p?.allowComments || 'allow',
      seoTitle: p?.seoTitle || '',
      metaDescription: p?.metaDescription || '',
    })
    setModalOpen(true)
  }

  function handleTitleEnChange(val) {
    setForm((prev) => {
      const nextSlug = !urlTouched ? slugify(val, 'page') : prev.slug
      const nextUrl = !urlTouched ? (val.trim() ? `/page/${nextSlug}` : '') : prev.url
      return {
        ...prev,
        labelEn: val,
        slug: nextSlug,
        url: nextUrl,
      }
    })
  }

  async function handleSaveUnified(targetStatus = form.status) {
    const cleanTitle = (form.labelEn || form.labelHi || '').trim()
    if (!cleanTitle) {
      notify('कृपया मेन मेन्यू / पेज का नाम दर्ज करें।', true)
      return
    }

    const rawUrl = (form.url || '').trim()
    const cleanSlug = slugify(form.slug || rawUrl.replace(/^\/page\//, '') || cleanTitle, 'page')
    const external = isExternalUrl(rawUrl)
    const finalUrl = external ? rawUrl : normalizeMenuPath(rawUrl || `/page/${cleanSlug}`)
    const isPublished = targetStatus === 'published'
    const menuEnabled = isPublished && form.location !== 'none' && form.enabled !== false

    setSaving(true)
    setStatusMessage('')
    try {
      // 1. Save Page content (unless external URL)
      if (!external) {
        const pageSlug = finalUrl.startsWith('/page/')
          ? finalUrl.replace(/^\/page\//, '').split('/')[0]
          : extractSlugFromMenuItem({ url: finalUrl }) || cleanSlug

        await savePage({
          id: editingRow?.page?.id || null,
          existingPage: editingRow?.page || null,
          data: {
            title: (form.labelHi || form.labelEn || cleanTitle).trim(),
            slug: pageSlug,
            content: form.content || '',
            interactiveCard: form.interactiveCard || null,
            seoTitle: form.seoTitle || cleanTitle,
            metaDescription: form.metaDescription || '',
            allowComments: form.allowComments || 'allow',
            order: Number(form.order) || 10,
            showInFooter: form.location === 'footer',
          },
          user,
          status: targetStatus,
        })
      }

      // 2. Save or update Menu Item
      if (form.location !== 'none') {
        await saveMenuItem({
          id: editingRow?.menuItem?.id || undefined,
          data: {
            labelEn: (form.labelEn || cleanTitle).trim(),
            labelHi: (form.labelHi || form.labelEn || cleanTitle).trim(),
            url: finalUrl,
            icon: form.icon || '',
            parentId: form.parentId || '',
            location: form.location,
            openInNewTab: Boolean(form.openInNewTab),
            enabled: menuEnabled,
            order: Number(form.order) || 10,
          },
          user,
          allItems: menuItems,
        })
      } else if (editingRow?.menuItem?.id) {
        await toggleMenuItemEnabled(editingRow.menuItem.id, false, user)
      }

      await loadData()
      setModalOpen(false)
      notify(
        isPublished
          ? `"${cleanTitle}" सफलतापूर्वक सेव और वेबसाइट पर प्रकाशित हो गया!`
          : `"${cleanTitle}" ड्राफ्ट के रूप में सहेजा गया।`,
      )
    } catch (err) {
      notify(err?.message || 'सेव करने में त्रुटि हुई।', true)
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleVisibility(row) {
    try {
      if (row.menuItem?.id) {
        const nextEnabled = !row.enabled
        await toggleMenuItemEnabled(row.menuItem.id, nextEnabled, user)
        if (row.page?.id && nextEnabled && row.page.status !== 'published') {
          await savePage({
            id: row.page.id,
            existingPage: row.page,
            data: row.page,
            user,
            status: 'published',
          })
        }
      } else if (row.page?.id) {
        const nextStatus = row.page.status === 'published' ? 'draft' : 'published'
        await savePage({
          id: row.page.id,
          existingPage: row.page,
          data: row.page,
          user,
          status: nextStatus,
        })
      }
      await loadData()
      notify(`"${row.titleHi || row.titleEn}" की स्थिति अपडेट हो गई।`)
    } catch (err) {
      notify(err?.message || 'स्थिति बदलने में त्रुटि हुई।', true)
    }
  }

  async function handleMoveRow(index, direction) {
    const targetIdx = direction === 'up' ? index - 1 : index + 1
    if (targetIdx < 0 || targetIdx >= unifiedRows.length) return
    const current = unifiedRows[index]
    const target = unifiedRows[targetIdx]
    if (!current?.menuItem || !target?.menuItem) return

    const menuOnlyRows = unifiedRows.filter((r) => r.menuItem).map((r) => ({ ...r.menuItem }))
    const curMenuIdx = menuOnlyRows.findIndex((m) => m.id === current.menuItem.id)
    const tgtMenuIdx = menuOnlyRows.findIndex((m) => m.id === target.menuItem.id)
    if (curMenuIdx === -1 || tgtMenuIdx === -1) return

    const tmp = menuOnlyRows[curMenuIdx]
    menuOnlyRows[curMenuIdx] = menuOnlyRows[tgtMenuIdx]
    menuOnlyRows[tgtMenuIdx] = tmp

    const reordered = menuOnlyRows.map((m, idx) => ({ ...m, order: (idx + 1) * 10 }))
    try {
      await reorderMenuItems(reordered, user)
      await loadData()
      notify('मेन मेन्यू का क्रम सफलतापूर्वक बदल दिया गया।')
    } catch (err) {
      notify(err?.message || 'क्रम बदलने में त्रुटि हुई।', true)
    }
  }

  async function handleDeleteRow(row) {
    const name = row.titleHi || row.titleEn
    if (!(await adminConfirm(`क्या आप "${name}" को हमेशा के लिए हटाना चाहते हैं?`))) return
    try {
      if (row.menuItem?.id) {
        await deleteMenuItemWithChildren(row.menuItem.id, user).catch(() => deleteMenuItem(row.menuItem.id, user))
      }
      if (row.page?.id && !row.isBuiltin) {
        await deletePage(row.page.id, user).catch(() => {})
      }
      await loadData()
      notify(`"${name}" हटा दिया गया।`)
    } catch (err) {
      notify(err?.message || 'हटाने में त्रुटि हुई।', true)
    }
  }

  async function handleResetDefaults() {
    if (!(await adminConfirm('क्या आप डिफ़ॉल्ट हेडर मेन्यू को रीसेट करना चाहते हैं?'))) return
    setLoading(true)
    try {
      await resetMenusToDefault(user)
      await loadData()
      notify('डिफ़ॉल्ट नेविगेशन मेन्यू रीसेट हो गया।')
    } catch (err) {
      notify(err?.message || 'रीसेट करने में विफल।', true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-page mnu-page">
      {/* Header */}
      <div className="mnu-top-bar">
        <div>
          <h1 className="mnu-page-title">Main Menu &amp; Navigation Pages (मेन मेन्यू एवं नेविगेशन पेजेस)</h1>
          <p className="mnu-page-subtitle">
            वेबसाइट के टाइटल बार में दिखने वाले सभी मेन मेन्यू और उनका विवरण (Content) एक ही जगह से जोड़ें, संपादित करें और क्रम बदलें।
          </p>
        </div>
        <div className="mnu-top-actions">
          <button type="button" className="adm-btn-primary" onClick={openCreateModal}>
            <Plus size={16} />
            <span>नया मेन मेन्यू / पेज जोड़ें</span>
          </button>
          <button type="button" className="adm-btn-secondary" onClick={handleResetDefaults} title="डिफ़ॉल्ट मेन्यू रीसेट करें">
            <RotateCcw size={15} />
            <span>डिफ़ॉल्ट रीसेट</span>
          </button>
          <button type="button" className="adm-btn-secondary" onClick={loadData}>
            <RefreshCw size={15} />
            <span>रिफ्रेश</span>
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div
          className="mnu-status-toast"
          style={statusError ? { borderColor: '#ef4444', color: '#f87171' } : undefined}
        >
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage('')} aria-label="Close">
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* Summary Stats */}
      <div className="mnu-stats-grid">
        <div className="mnu-stat-card">
          <div className="mnu-stat-icon mnu-stat-blue"><MenuIcon size={18} /></div>
          <div>
            <strong>{stats.headerCount}</strong>
            <span>हेडर मेन मेन्यू (Top Bar)</span>
          </div>
        </div>
        <div className="mnu-stat-card">
          <div className="mnu-stat-icon mnu-stat-green"><CheckCircle2 size={18} /></div>
          <div>
            <strong>{stats.contentCount}</strong>
            <span>प्रकाशित पेजेस (Published)</span>
          </div>
        </div>
        <div className="mnu-stat-card">
          <div className="mnu-stat-icon mnu-stat-amber"><Layers size={18} /></div>
          <div>
            <strong>{stats.footerCount}</strong>
            <span>फुटर लिंक (Footer)</span>
          </div>
        </div>
        <div className="mnu-stat-card">
          <div className="mnu-stat-icon mnu-stat-purple"><Compass size={18} /></div>
          <div>
            <strong>{stats.totalMenus}</strong>
            <span>कुल मेन्यू आइटम</span>
          </div>
        </div>
      </div>

      {/* Unified Filter Bar */}
      <div className="mnu-toolbar">
        <div className="mnu-search-box">
          <Search size={16} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="मेन मेन्यू या URL खोजें..."
          />
        </div>
        <div className="mnu-filter-pills">
          <button
            type="button"
            className={`mnu-main-tab-btn ${viewFilter === 'header' ? 'is-active' : ''}`}
            onClick={() => setViewFilter('header')}
          >
            हेडर मेन मेन्यू (Title Bar)
          </button>
          <button
            type="button"
            className={`mnu-main-tab-btn ${viewFilter === 'footer' ? 'is-active' : ''}`}
            onClick={() => setViewFilter('footer')}
          >
            फुटर मेन्यू
          </button>
          <button
            type="button"
            className={`mnu-main-tab-btn ${viewFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setViewFilter('all')}
          >
            सभी पेजेस व मेन्यू
          </button>
        </div>
      </div>

      {/* Unified Table */}
      <div className="mnu-table-card">
        {loading ? (
          <div className="mnu-empty-state">मेन मेन्यू एवं पेजेस लोड हो रहे हैं...</div>
        ) : unifiedRows.length === 0 ? (
          <div className="mnu-empty-state">
            <Compass size={32} style={{ opacity: 0.4 }} />
            <p>कोई मेन्यू या पेज नहीं मिला। ऊपर "+ नया मेन मेन्यू / पेज जोड़ें" पर क्लिक करें।</p>
          </div>
        ) : (
          <div className="mnu-table-scroll">
            <table className="mnu-table">
              <thead>
                <tr>
                  <th style={{ width: 90 }}>क्रम</th>
                  <th>मेन मेन्यू / पेज नाम</th>
                  <th>URL पाथ</th>
                  <th>स्थिति</th>
                  <th>अंतिम अपडेट</th>
                  <th style={{ textAlign: 'right' }}>क्रियाएं</th>
                </tr>
              </thead>
              <tbody>
                {unifiedRows.map((row, idx) => (
                  <tr key={row.key}>
                    <td>
                      {row.menuItem ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="mnu-icon-btn"
                            disabled={idx === 0}
                            onClick={() => handleMoveRow(idx, 'up')}
                            title="ऊपर ले जाएं"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="mnu-icon-btn"
                            disabled={idx === unifiedRows.length - 1}
                            onClick={() => handleMoveRow(idx, 'down')}
                            title="नीचे ले जाएं"
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="mnu-muted">—</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="mnu-title-btn"
                        onClick={() => openEditModal(row)}
                      >
                        <strong>{row.titleHi}</strong>
                        {row.titleEn && row.titleEn !== row.titleHi ? (
                          <span style={{ opacity: 0.7, fontWeight: 400 }}> ({row.titleEn})</span>
                        ) : null}
                      </button>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                        {row.hasContent ? (
                          <span className="mnu-badge mnu-badge-blue" style={{ fontSize: '0.72rem' }}>
                            <FileText size={11} /> विवरण उपलब्ध
                          </span>
                        ) : row.isBuiltin ? (
                          <span className="mnu-badge mnu-badge-gray" style={{ fontSize: '0.72rem' }}>
                            बिल्ट-इन सेक्शन
                          </span>
                        ) : (
                          <span className="mnu-badge mnu-badge-gray" style={{ fontSize: '0.72rem' }}>
                            खाली पेज
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="mnu-slug-cell">
                        <code>{row.url || '/'}</code>
                        <a
                          href={isExternalUrl(row.url) ? row.url : `/#${normalizeMenuPath(row.url || '/home')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mnu-icon-btn"
                          title="वेबसाइट पर देखें"
                        >
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`mnu-status-pill ${row.enabled && row.status === 'published' ? 'is-published' : 'is-draft'}`}
                        onClick={() => handleToggleVisibility(row)}
                        title="दिखाएं / छिपाएं"
                      >
                        {row.enabled && row.status === 'published' ? (
                          <><Eye size={13} /> दिख रहा है (Visible)</>
                        ) : (
                          <><EyeOff size={13} /> छिपा हुआ (Hidden)</>
                        )}
                      </button>
                    </td>
                    <td className="mnu-date-cell">
                      {row.updatedAt ? formatDateTime(row.updatedAt) : '—'}
                    </td>
                    <td>
                      <div className="mnu-row-actions">
                        <button
                          type="button"
                          className="mnu-icon-btn"
                          onClick={() => openEditModal(row)}
                          title="संपादित करें (बॉक्स खोलें)"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="mnu-icon-btn mnu-icon-danger"
                          onClick={() => handleDeleteRow(row)}
                          title="हटाएं"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unified Modal Editor Box (Just like Post Editor Box) */}
      {modalOpen ? (
        <div
          className="mnu-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(2, 6, 23, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false)
          }}
        >
          <div
            className="mnu-modal-card"
            style={{
              width: '100%',
              maxWidth: 940,
              maxHeight: '92vh',
              overflowY: 'auto',
              background: 'var(--card-bg, #ffffff)', color: 'var(--text, #0f172a)',
              border: '1px solid var(--border, #cbd5e1)',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
                  {editingRow
                    ? `मेन मेन्यू / पेज संपादित करें: ${editingRow.titleHi || editingRow.titleEn}`
                    : 'नया मेन मेन्यू / नेविगेशन पेज जोड़ें'}
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', opacity: 0.75 }}>
                  यहाँ जो विवरण (Content) लिखेंगे, वही वेबसाइट पर इस मेन मेन्यू पर क्लिक करने पर यूज़र को दिखाई देगा।
                </p>
              </div>
              <button
                type="button"
                className="mnu-icon-btn"
                onClick={() => !saving && setModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form Fields */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 14 }}>
              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>मेन्यू का नाम (English) *</span>
                <input
                  type="text"
                  value={form.labelEn}
                  onChange={(e) => handleTitleEnChange(e.target.value)}
                  placeholder="जैसे: UPTET, SSC CGL, About Us"
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                />
              </label>

              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>मेन्यू का नाम (हिंदी में)</span>
                <input
                  type="text"
                  value={form.labelHi}
                  onChange={(e) => setForm((p) => ({ ...p, labelHi: e.target.value }))}
                  placeholder="जैसे: यूपीटेट, इतिहास, हमारे बारे में"
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                />
              </label>

              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>URL पाथ (यह मेन्यू कहाँ खुलेगा)</span>
                <input
                  type="text"
                  value={form.url}
                  onChange={(e) => {
                    setUrlTouched(true)
                    setForm((p) => ({ ...p, url: e.target.value }))
                  }}
                  placeholder="/page/uptet"
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                />
                <div style={{ fontSize: '0.75rem', opacity: 0.78, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>
                    लिंक:{' '}
                    <code>
                      {isExternalUrl(form.url)
                        ? form.url
                        : `swadhyay.in/#${normalizeMenuPath(form.url || `/page/${slugify(form.labelEn || form.labelHi || 'page', 'page')}`)}`}
                    </code>
                  </span>
                  <a
                    href={
                      isExternalUrl(form.url)
                        ? form.url
                        : `/#${normalizeMenuPath(form.url || `/page/${slugify(form.labelEn || form.labelHi || 'page', 'page')}`)}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#60a5fa', textDecoration: 'underline' }}
                  >
                    अभी खोलें ↗
                  </a>
                </div>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>कहाँ दिखाएं (Location)</span>
                <select
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value, enabled: e.target.value !== 'none' }))}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                >
                  <option value="header">हेडर मेन मेन्यू (Title Bar)</option>
                  <option value="footer">फुटर मेन्यू (Footer)</option>
                  <option value="none">मेन्यू से छिपाएं (Hidden)</option>
                </select>
              </label>

              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>स्थिति (Status)</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                >
                  <option value="published">प्रकाशित (Published - सबको दिखेगा)</option>
                  <option value="draft">ड्राफ्ट (Draft - छिपा रहेगा)</option>
                </select>
              </label>

              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>आइकन (Optional)</span>
                <select
                  value={form.icon}
                  onChange={(e) => setForm((p) => ({ ...p, icon: e.target.value }))}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>

              <label className="mnu-field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>क्रम (Order)</span>
                <input
                  type="number"
                  value={form.order}
                  onChange={(e) => setForm((p) => ({ ...p, order: Number(e.target.value) || 0 }))}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)' }}
                />
              </label>
            </div>

            {BUILTIN_ROUTES.has(normalizeMenuPath(form.url || '')) ? (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'rgba(59, 130, 246, 0.12)',
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  fontSize: '0.84rem',
                  marginBottom: 12,
                }}
              >
                नोट: यह एक बिल्ट-इन सेक्शन ({form.url}) है। आप यहाँ से इसका नाम, क्रम और दृश्यता बदल सकते हैं, तथा नीचे दिया गया विवरण भी इस सेक्शन पर दिखाई देगा।
              </div>
            ) : null}

            {/* Interactive Exam / Info Card Builder + Rich Text Content Box */}
            {!isExternalUrl(form.url) ? (
              <div style={{ marginBottom: 16 }}>
                <InteractiveCardBuilder
                  value={form.interactiveCard}
                  onChange={(val) => setForm((p) => ({ ...p, interactiveCard: val }))}
                />
                <div style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: 8 }}>
                  विवरण / पेज सामग्री (Page Content — क्लिक करने पर यही दिखेगा)
                </div>
                <RichTextEditor
                  value={form.content}
                  onChange={(val) => setForm((p) => ({ ...p, content: val }))}
                  placeholder="यहाँ मेन्यू पेज का पूरा विवरण, लिंक, टेबल, नोट्स या HTML लिखें..."
                />
              </div>
            ) : null}

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTop: '1px solid var(--border, #cbd5e1)' }}>
              <button
                type="button"
                className="adm-btn-secondary"
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                रद्द करें
              </button>
              <button
                type="button"
                className="adm-btn-secondary"
                disabled={saving}
                onClick={() => handleSaveUnified('draft')}
              >
                <Save size={15} />
                <span>ड्राफ्ट सहेजें</span>
              </button>
              <button
                type="button"
                className="adm-btn-primary"
                disabled={saving}
                onClick={() => handleSaveUnified('published')}
              >
                <Send size={15} />
                <span>{saving ? 'सेव हो रहा है...' : 'सेव एवं प्रकाशित करें'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
