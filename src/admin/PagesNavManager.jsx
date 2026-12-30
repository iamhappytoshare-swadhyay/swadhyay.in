import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Heading1,
  Heading2,
  HelpCircle,
  Layers,
  LayoutTemplate,
  Link2,
  ListChecks,
  Maximize2,
  Menu as MenuIcon,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Table2,
  Tags,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { uploadInlineDataImagesInHtml } from '../services/mediaService.js'
import {
  deletePage,
  listPages,
  loadExternalPageMenus,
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
import { slugify, toShortAsciiSlug } from '../utils/slugify.js'
import { navigateToPath } from '../routes.js'
import RichTextEditor from './components/RichTextEditor.jsx'
import InteractiveCardBuilder from './components/InteractiveCardBuilder.jsx'
import PageMenusBuilder from './components/PageMenusBuilder.jsx'
import MediaLibrary from './MediaLibrary.jsx'

const BUILTIN_ROUTES = new Set(['/home', '/quiz', '/pyq', '/history', '/geography', '/ncert'])

const PAGE_TEMPLATES = [
  {
    id: 'recruitment',
    label: 'भर्ती / नोटिफिकेशन + डेट्स + बटन',
    html: `<div data-sw-container-card="true" data-title="भर्ती विवरण एवं महत्वपूर्ण तिथियाँ" data-theme="indigo"><p><strong>संस्था / विभाग:</strong> यहाँ विभाग का नाम लिखें</p><table><thead><tr><th><p>विवरण</p></th><th><p>तिथि / जानकारी</p></th></tr></thead><tbody><tr><td><p>आवेदन प्रारंभ</p></td><td><p>01 Jan 2026</p></td></tr><tr><td><p>अंतिम तिथि</p></td><td><p>31 Jan 2026</p></td></tr><tr><td><p>परीक्षा तिथि</p></td><td><p>जल्द घोषित</p></td></tr></tbody></table><p><a data-action-button="true" data-label="ऑनलाइन आवेदन करें" data-tone="primary" data-size="md" href="#">ऑनलाइन आवेदन करें</a> <a data-action-button="true" data-label="नोटिफिकेशन PDF" data-tone="emerald" data-size="md" href="#">नोटिफिकेशन PDF</a></p></div><p></p>`,
  },
  {
    id: 'syllabus',
    label: 'परीक्षा सिलेबस व पैटर्न',
    html: `<div data-sw-container-card="true" data-title="परीक्षा पैटर्न एवं सिलेबस" data-theme="emerald"><table><thead><tr><th><p>विषय</p></th><th><p>प्रश्न</p></th><th><p>अंक</p></th></tr></thead><tbody><tr><td><p>सामान्य ज्ञान</p></td><td><p>25</p></td><td><p>50</p></td></tr><tr><td><p>मुख्य विषय</p></td><td><p>75</p></td><td><p>150</p></td></tr></tbody></table><p><a data-action-button="true" data-label="सिलेबस PDF डाउनलोड" data-tone="emerald" data-size="md" href="#">सिलेबस PDF डाउनलोड</a> <a data-action-button="true" data-label="मॉक क्विज शुरू करें" data-tone="purple" data-size="md" href="/quiz">मॉक क्विज शुरू करें</a></p></div><p></p>`,
  },
  {
    id: 'notes',
    label: 'अध्ययन सामग्री / चैप्टर नोट्स',
    html: `<div data-sw-container-card="true" data-title="अध्ययन सामग्री एवं महत्वपूर्ण बिंदु" data-theme="ocean"><h3>मुख्य बिंदु</h3><ul><li><p>बिंदु 1: महत्वपूर्ण तथ्य यहाँ लिखें</p></li><li><p>बिंदु 2: संक्षिप्त नोट्स यहाँ जोड़ें</p></li></ul><p><a data-action-button="true" data-label="नोट्स PDF देखें" data-tone="primary" data-size="md" href="#">नोट्स PDF देखें</a> <a data-action-button="true" data-label="अभ्यास क्विज" data-tone="amber" data-size="md" href="/quiz">अभ्यास क्विज</a></p></div><p></p>`,
  },
]

function getAutosaveKey(key) {
  return `sw_page_nav_autosave_${key || '__create__'}`
}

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
  pageMenus: [],
  defaultPageMenuId: '',
  defaultPageSubmenuId: '',
  showMainContent: true,
  allowComments: 'allow',
  seoTitle: '',
  metaDescription: '',
  ogImage: '',
}

function readUrlEditParam() {
  try {
    const searchParams = new URLSearchParams(window.location.search)
    if (searchParams.get('edit')) return { mode: 'edit', key: searchParams.get('edit') }
    if (searchParams.get('create')) return { mode: 'create', key: null }
    const hash = window.location.hash || ''
    const qIdx = hash.indexOf('?')
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1))
      if (hashParams.get('edit')) return { mode: 'edit', key: hashParams.get('edit') }
      if (hashParams.get('create')) return { mode: 'create', key: null }
    }
  } catch {}
  return { mode: 'list', key: null }
}

export default function PagesNavManager({ onEditorOpenChange }) {
  const { user, getIdToken } = useAuth()
  const [pages, setPages] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingPageMenus, setLoadingPageMenus] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [statusError, setStatusError] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [sidebarsHidden, setSidebarsHidden] = useState(false)
  const cardBuilderRef = useRef(null)
  const richEditorRef = useRef(null)
  const activeEditorRef = useRef(null)
  const [activeTargetLabel, setActiveTargetLabel] = useState('मुख्य कैनवास')
  const [selectedMenuLoc, setSelectedMenuLoc] = useState({ menuIdx: 0, subIdx: 0 })

  function getTargetEditor() {
    return activeEditorRef.current || richEditorRef.current
  }

  // View filter: 'header' | 'footer' | 'all'
  const [viewFilter, setViewFilter] = useState('header')
  const [searchQuery, setSearchQuery] = useState('')

  // Full-page editor state (driven by URL ?edit=... or ?create=1, or inline fallback)
  const [urlEditor, setUrlEditor] = useState(() => readUrlEditParam())
  const [initializedKey, setInitializedKey] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const isFullEditorOpen = Boolean(modalOpen || urlEditor.mode !== 'list')

  useEffect(() => {
    onEditorOpenChange?.(isFullEditorOpen)
    return () => onEditorOpenChange?.(false)
  }, [isFullEditorOpen, onEditorOpenChange])
  const [editingRow, setEditingRow] = useState(null) // { menuItem, page }
  const [form, setForm] = useState(EMPTY_UNIFIED_FORM)
  const [urlTouched, setUrlTouched] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [autosaveNote, setAutosaveNote] = useState('')
  const [restorableDraft, setRestorableDraft] = useState(null)
  const [dragRowIdx, setDragRowIdx] = useState(-1)
  const [copiedLink, setCopiedLink] = useState(false)
  const [ogMediaOpen, setOgMediaOpen] = useState(false)
  const skipDirtyRef = useRef(true)
  const editHydrationRef = useRef('')

  const currentEditKey = editingRow?.page?.id || editingRow?.menuItem?.id || 'new'
  const pageMenusList = Array.isArray(form.pageMenus) ? form.pageMenus : []
  const rawMenuIdx = selectedMenuLoc?.menuIdx
  const safeMenuIdx =
    rawMenuIdx === -1 || pageMenusList.length === 0
      ? -1
      : Math.min(Math.max(0, Number(rawMenuIdx) || 0), pageMenusList.length - 1)
  const selectedPageMenu = safeMenuIdx >= 0 ? pageMenusList[safeMenuIdx] : null
  const selectedMenuSubs = Array.isArray(selectedPageMenu?.submenus) ? selectedPageMenu.submenus : []
  const safeSubIdx =
    selectedMenuSubs.length > 0
      ? Math.min(Math.max(0, Number(selectedMenuLoc.subIdx) || 0), selectedMenuSubs.length - 1)
      : -1
  const selectedPageSubmenu = safeSubIdx >= 0 ? selectedMenuSubs[safeSubIdx] : null

  const activeCanvasMode = selectedPageSubmenu
    ? 'submenu'
    : selectedPageMenu
      ? 'menu'
      : 'page'
  const activeCanvasTargetKey =
    activeCanvasMode === 'submenu'
      ? `sub_${selectedPageSubmenu.id || `${safeMenuIdx}_${safeSubIdx}`}`
      : activeCanvasMode === 'menu'
        ? `menu_${selectedPageMenu.id || safeMenuIdx}`
        : `page_${currentEditKey}`
  const activeCanvasTitle =
    activeCanvasMode === 'submenu'
      ? `${selectedPageMenu.labelHi || selectedPageMenu.labelEn || `मेन्यू #${safeMenuIdx + 1}`} › ${selectedPageSubmenu.labelHi || selectedPageSubmenu.labelEn || `सबमेन्यू #${safeSubIdx + 1}`}`
      : activeCanvasMode === 'menu'
        ? `${selectedPageMenu.labelHi || selectedPageMenu.labelEn || `मेन्यू #${safeMenuIdx + 1}`}`
        : 'मुख्य कैनवास'
  const activeCanvasContent =
    activeCanvasMode === 'submenu'
      ? selectedPageSubmenu.content || ''
      : activeCanvasMode === 'menu'
        ? selectedPageMenu.content || ''
        : form.content || ''
  const activeCanvasCard =
    activeCanvasMode === 'submenu'
      ? selectedPageSubmenu.interactiveCard || null
      : activeCanvasMode === 'menu'
        ? selectedPageMenu.interactiveCard || null
        : form.interactiveCard || null

  useEffect(() => {
    setSelectedMenuLoc({ menuIdx: 0, subIdx: 0 })
  }, [currentEditKey])

  useEffect(() => {
    activeEditorRef.current = null
    setActiveTargetLabel(activeCanvasTitle)
  }, [activeCanvasTargetKey, activeCanvasTitle])

  function updateActiveCanvasField(field, val) {
    if (activeCanvasMode === 'submenu') {
      setForm((p) => {
        const menus = Array.isArray(p.pageMenus) ? p.pageMenus : []
        return {
          ...p,
          pageMenus: menus.map((m, mIdx) => {
            if (mIdx !== safeMenuIdx) return m
            const subs = Array.isArray(m.submenus) ? m.submenus : []
            return {
              ...m,
              submenus: subs.map((s, sIdx) => (sIdx === safeSubIdx ? { ...s, [field]: val } : s)),
            }
          }),
        }
      })
      return
    }
    if (activeCanvasMode === 'menu') {
      setForm((p) => {
        const menus = Array.isArray(p.pageMenus) ? p.pageMenus : []
        return {
          ...p,
          pageMenus: menus.map((m, mIdx) => (mIdx === safeMenuIdx ? { ...m, [field]: val } : m)),
        }
      })
      return
    }
    setForm((p) => ({ ...p, [field]: val }))
  }

  const loadData = useCallback(async () => {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('डेटा लोड होने में अधिक समय लग रहा है। कृपया रिफ्रेश करें।')), 8000),
    )
    try {
      const [pagesList, menuList] = await Promise.race([
        Promise.all([
          listPages({ hydrateMenus: false }),
          listMenuItems().catch(() => []),
        ]),
        timeoutPromise,
      ])
      const resolvedMenus = menuList && menuList.length > 0 ? menuList : DEFAULT_MENU_ITEMS
      setPages(pagesList || [])
      setMenuItems(resolvedMenus)
      try {
        localStorage.setItem('swadhyay_cached_menus', JSON.stringify(resolvedMenus))
        const pub = (pagesList || [])
          .filter((p) => p.status === 'published')
          .map((p) => (p.pageMenusExternal === 'rtdb' ? { ...p, pageMenus: [] } : p))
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

  useEffect(() => {
    const syncFromUrl = () => setUrlEditor(readUrlEditParam())
    window.addEventListener('popstate', syncFromUrl)
    window.addEventListener('hashchange', syncFromUrl)
  return () => {
      window.removeEventListener('popstate', syncFromUrl)
      window.removeEventListener('hashchange', syncFromUrl)
    }
  }, [])

  // Build all rows (used for deep-link ?edit= lookup across all locations)
  const allUnifiedRows = useMemo(() => {
    const rows = []
    const sortedMenus = [...menuItems].sort((a, b) => (a.order || 0) - (b.order || 0))
    const matchedPageIds = new Set()

    for (const m of sortedMenus) {
      const loc = m.location || 'header'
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

    return rows
  }, [menuItems, pages])

  // Build filtered rows based on viewFilter & searchQuery
  const unifiedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const rows = allUnifiedRows.filter((r) => {
      if (viewFilter === 'header') return r.kind === 'menu' && r.location === 'header'
      if (viewFilter === 'footer') return r.kind === 'menu' && r.location === 'footer'
      return true
    })

    if (!q) return rows
    return rows.filter(
      (r) =>
        r.titleEn.toLowerCase().includes(q) ||
        r.titleHi.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q),
    )
  }, [allUnifiedRows, viewFilter, searchQuery])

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

  function checkRestorableDraft(draftKey) {
    try {
      const raw = localStorage.getItem(getAutosaveKey(draftKey))
      if (!raw) {
        setRestorableDraft(null)
        return
      }
      const parsed = JSON.parse(raw)
      if (parsed && parsed.form) {
        setRestorableDraft({ key: draftKey, ...parsed })
      } else {
        setRestorableDraft(null)
      }
    } catch {
      setRestorableDraft(null)
    }
  }

  function populateEditForm(row) {
    skipDirtyRef.current = true
    setIsDirty(false)
    setAutosaveNote('')
    setEditingRow(row)
    setUrlTouched(true)
    editHydrationRef.current = row.key
    const m = row.menuItem
    const p = row.page
    const url = m?.url || (p?.slug ? `/page/${p.slug}` : '')
    const slug = p?.slug || extractSlugFromMenuItem(m) || slugify(row.titleEn, 'page')
    const initialMenus = Array.isArray(p?.pageMenus) ? p.pageMenus : []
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
      pageMenus: initialMenus,
      defaultPageMenuId: p?.defaultPageMenuId || '',
      defaultPageSubmenuId: p?.defaultPageSubmenuId || '',
      showMainContent: p?.showMainContent !== false,
      allowComments: p?.allowComments || 'allow',
      seoTitle: p?.seoTitle || '',
      metaDescription: p?.metaDescription || '',
      ogImage: p?.ogImage || '',
    })
    checkRestorableDraft(row.key)

    if (p?.id && p?.pageMenusExternal === 'rtdb' && initialMenus.length === 0) {
      setLoadingPageMenus(true)
      loadExternalPageMenus(p.id)
        .then((menus) => {
          const safeMenus = Array.isArray(menus) ? menus : []
          setPages((prev) =>
            prev.map((item) => (item.id === p.id ? { ...item, pageMenus: safeMenus } : item)),
          )
          if (editHydrationRef.current !== row.key) return
          skipDirtyRef.current = true
          setForm((prev) => ({ ...prev, pageMenus: safeMenus }))
          setEditingRow((prev) =>
            prev?.page?.id === p.id
              ? { ...prev, page: { ...prev.page, pageMenus: safeMenus } }
              : prev,
          )
        })
        .finally(() => {
          if (editHydrationRef.current === row.key) setLoadingPageMenus(false)
        })
    } else {
      setLoadingPageMenus(false)
    }
  }

  useEffect(() => {
    if (loading) return
    if (urlEditor.mode === 'edit' && urlEditor.key) {
      if (initializedKey === urlEditor.key) return
      const target = allUnifiedRows.find((r) => r.key === urlEditor.key)
      if (target) {
        populateEditForm(target)
        setInitializedKey(urlEditor.key)
        setModalOpen(true)
      }
    } else if (urlEditor.mode === 'create' && initializedKey !== '__create__') {
      skipDirtyRef.current = true
      setIsDirty(false)
      setAutosaveNote('')
      setEditingRow(null)
      setUrlTouched(false)
      const maxOrder = menuItems.reduce((max, m) => Math.max(max, m.order || 0), 0)
      setForm({
        ...EMPTY_UNIFIED_FORM,
        location: viewFilter === 'footer' ? 'footer' : 'header',
        order: maxOrder + 10,
      })
      checkRestorableDraft('__create__')
      setInitializedKey('__create__')
      setModalOpen(true)
    }
  }, [loading, urlEditor, allUnifiedRows, initializedKey, menuItems, viewFilter])

  useEffect(() => {
    if (!modalOpen) return undefined
    if (skipDirtyRef.current) {
      skipDirtyRef.current = false
      return undefined
    }
    setIsDirty(true)
    const draftKey = editingRow?.key || '__create__'
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          getAutosaveKey(draftKey),
          JSON.stringify({ form, savedAt: Date.now() }),
        )
        setAutosaveNote('लोकल ऑटो-सेव ✓')
      } catch {}
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [form, modalOpen, editingRow])

  useEffect(() => {
    if (!modalOpen || !isDirty) return undefined
    const handleBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [modalOpen, isDirty])

  function openCreateModal() {
    skipDirtyRef.current = true
    setIsDirty(false)
    setAutosaveNote('')
    setEditingRow(null)
    setUrlTouched(false)
    const maxOrder = menuItems.reduce((max, m) => Math.max(max, m.order || 0), 0)
    setForm({
      ...EMPTY_UNIFIED_FORM,
      location: viewFilter === 'footer' ? 'footer' : 'header',
      order: maxOrder + 10,
    })
    checkRestorableDraft('__create__')
    setInitializedKey('__create__')
    setUrlEditor({ mode: 'create', key: null })
    setModalOpen(true)
  }

  function handleCloneRow(row) {
    skipDirtyRef.current = true
    setIsDirty(false)
    setAutosaveNote('')
    setRestorableDraft(null)
    setEditingRow(null)
    setUrlTouched(false)
    editHydrationRef.current = '__create__'
    const m = row.menuItem
    const p = row.page
    const maxOrder = menuItems.reduce((max, item) => Math.max(max, item.order || 0), 0)
    const baseEn = `${m?.labelEn || p?.title || 'Page'} Copy`
    const baseHi = `${m?.labelHi || m?.labelEn || p?.title || 'पेज'} (कॉपी)`
    const nextSlug = toShortAsciiSlug(baseEn, 'page')
    const initialMenus = Array.isArray(p?.pageMenus) ? JSON.parse(JSON.stringify(p.pageMenus)) : []
    setForm({
      ...EMPTY_UNIFIED_FORM,
      labelEn: baseEn,
      labelHi: baseHi,
      slug: nextSlug,
      url: `/page/${nextSlug}`,
      icon: m?.icon || '',
      location: m ? m.location || 'header' : 'header',
      enabled: true,
      status: 'draft',
      order: maxOrder + 10,
      content: p?.content || '',
      interactiveCard: p?.interactiveCard || null,
      pageMenus: initialMenus,
      defaultPageMenuId: p?.defaultPageMenuId || '',
      defaultPageSubmenuId: p?.defaultPageSubmenuId || '',
      showMainContent: p?.showMainContent !== false,
      allowComments: p?.allowComments || 'allow',
      seoTitle: p?.seoTitle || '',
      metaDescription: p?.metaDescription || '',
      ogImage: p?.ogImage || '',
    })
    setInitializedKey('__create__')
    setUrlEditor({ mode: 'create', key: null })
    setModalOpen(true)

    if (p?.id && p?.pageMenusExternal === 'rtdb' && initialMenus.length === 0) {
      setLoadingPageMenus(true)
      loadExternalPageMenus(p.id)
        .then((menus) => {
          const clonedMenus = Array.isArray(menus) ? JSON.parse(JSON.stringify(menus)) : []
          if (editHydrationRef.current !== '__create__') return
          skipDirtyRef.current = true
          setForm((prev) => ({ ...prev, pageMenus: clonedMenus }))
        })
        .finally(() => {
          if (editHydrationRef.current === '__create__') setLoadingPageMenus(false)
        })
    } else {
      setLoadingPageMenus(false)
    }
  }

  async function handleApplyTemplate(templateId) {
    const tpl = PAGE_TEMPLATES.find((t) => t.id === templateId)
    if (!tpl) return
    const hasExisting = Boolean(form.content && form.content.replace(/<[^>]+>/g, '').trim())
    if (hasExisting && !(await adminConfirm('मौजूदा कंटेंट के अंत में यह टेम्पलेट जोड़ें? (Cancel करने पर कुछ नहीं बदलेगा)'))) {
      return
    }
    setForm((p) => ({
      ...p,
      content: hasExisting ? `${p.content}${tpl.html}` : tpl.html,
    }))
    notify(`टेम्पलेट "${tpl.label}" जोड़ा गया।`)
  }

  async function closeFullPageEditor() {
    if (isDirty && !(await adminConfirm('बिना सेव किए बदलाव हैं। क्या आप वाकई बाहर जाना चाहते हैं?'))) {
      return
    }
    setIsDirty(false)
    setModalOpen(false)
    setInitializedKey('')
    setUrlEditor({ mode: 'list', key: null })
    navigateToPath('/admin/pages')
  }

  function handleTitleEnChange(val) {
    setForm((prev) => {
      const nextSlug = !urlTouched ? toShortAsciiSlug(val, 'page') : prev.slug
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
    window.dispatchEvent(new CustomEvent('sw-editor-flush-blocks'))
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
      let savedPageId = editingRow?.page?.id || null
      let savedPageSlug = form.slug || cleanSlug
      let savedPageData = null
      // 1. Save Page content (unless external URL)
      if (!external) {
        let safeContent = form.content || ''
        let safePageMenus = Array.isArray(form.pageMenus) ? form.pageMenus : []
        const hasInlineInContent = safeContent.includes('data:image/')
        const hasInlineInMenus = JSON.stringify(safePageMenus).includes('data:image/')
        if (hasInlineInContent || hasInlineInMenus) {
          const tok = await getIdToken().catch(() => '')
          if (tok) {
            if (hasInlineInContent) {
              safeContent = await uploadInlineDataImagesInHtml(safeContent, { idToken: tok, user })
            }
            if (hasInlineInMenus) {
              safePageMenus = await Promise.all(
                safePageMenus.map(async (m) => ({
                  ...m,
                  content:
                    typeof m?.content === 'string' && m.content.includes('data:image/')
                      ? await uploadInlineDataImagesInHtml(m.content, { idToken: tok, user })
                      : m?.content || '',
                  submenus: Array.isArray(m?.submenus)
                    ? await Promise.all(
                        m.submenus.map(async (s) => ({
                          ...s,
                          content:
                            typeof s?.content === 'string' && s.content.includes('data:image/')
                              ? await uploadInlineDataImagesInHtml(s.content, { idToken: tok, user })
                              : s?.content || '',
                        })),
                      )
                    : [],
                })),
              )
            }
          }
        }
        const pageSlug = finalUrl.startsWith('/page/')
          ? finalUrl.replace(/^\/page\//, '').split('/')[0]
          : extractSlugFromMenuItem({ url: finalUrl }) || cleanSlug

        savedPageData = {
          title: (form.labelHi || form.labelEn || cleanTitle).trim(),
          slug: pageSlug,
          content: safeContent,
          interactiveCard: form.interactiveCard || null,
          pageMenus: safePageMenus,
          defaultPageMenuId: form.defaultPageMenuId || '',
          defaultPageSubmenuId: form.defaultPageSubmenuId || '',
          showMainContent: form.showMainContent !== false,
          seoTitle: form.seoTitle || cleanTitle,
          metaDescription: form.metaDescription || '',
          ogImage: form.ogImage || '',
          allowComments: form.allowComments || 'allow',
          order: Number(form.order) || 10,
          showInFooter: form.location === 'footer',
        }

        const pageRes = await savePage({
          id: editingRow?.page?.id || null,
          existingPage: editingRow?.page || null,
          data: savedPageData,
          user,
          status: targetStatus,
        })
        if (pageRes?.id) savedPageId = pageRes.id
        if (pageRes?.slug) savedPageSlug = pageRes.slug
      }

      // 2. Save or update Menu Item only when menu fields actually changed
      const origM = editingRow?.menuItem || null
      let savedMenuId = origM?.id || null
      const nextLabelEn = (form.labelEn || cleanTitle).trim()
      const nextLabelHi = (form.labelHi || form.labelEn || cleanTitle).trim()
      const nextIcon = form.icon || ''
      const nextParentId = form.parentId || ''
      const nextOrder = Number(form.order) || 10
      const nextOpenInNewTab = Boolean(form.openInNewTab)
      let nextMenuObj = origM

      if (form.location !== 'none') {
        const menuFieldsChanged =
          !origM?.id ||
          (origM.labelEn || '') !== nextLabelEn ||
          (origM.labelHi || origM.labelEn || '') !== nextLabelHi ||
          (origM.url || '') !== finalUrl ||
          (origM.icon || '') !== nextIcon ||
          (origM.parentId || '') !== nextParentId ||
          (origM.location || 'header') !== form.location ||
          Boolean(origM.openInNewTab) !== nextOpenInNewTab ||
          (origM.enabled !== false) !== menuEnabled ||
          Number(origM.order ?? 10) !== nextOrder

        if (menuFieldsChanged) {
          const menuRes = await saveMenuItem({
            id: origM?.id || undefined,
            data: {
              labelEn: nextLabelEn,
              labelHi: nextLabelHi,
              url: finalUrl,
              icon: nextIcon,
              parentId: nextParentId,
              location: form.location,
              openInNewTab: nextOpenInNewTab,
              enabled: menuEnabled,
              order: nextOrder,
            },
            user,
            allItems: menuItems,
          })
          if (menuRes?.id) savedMenuId = menuRes.id
          nextMenuObj = {
            ...(origM || {}),
            id: savedMenuId,
            labelEn: nextLabelEn,
            labelHi: nextLabelHi,
            url: finalUrl,
            icon: nextIcon,
            parentId: nextParentId,
            location: form.location,
            openInNewTab: nextOpenInNewTab,
            enabled: menuEnabled,
            order: nextOrder,
          }
        }
      } else if (origM?.id && origM.enabled !== false) {
        await toggleMenuItemEnabled(origM.id, false, user)
        nextMenuObj = { ...origM, enabled: false }
      }

      // 3. Update local state & cache immediately without re-downloading every page from Firestore/R2
      const updatedPageObj =
        !external && savedPageId
          ? {
              ...(editingRow?.page || {}),
              ...savedPageData,
              id: savedPageId,
              slug: savedPageSlug,
              pageMenusExternal:
                JSON.stringify(savedPageData.pageMenus || []).length > 24000 ? 'rtdb' : '',
              status: targetStatus,
              updatedAt: Date.now(),
            }
          : editingRow?.page || null

      if (updatedPageObj?.id) {
        setPages((prev) => {
          const exists = prev.some((p) => p.id === updatedPageObj.id)
          const nextPages = exists
            ? prev.map((p) => (p.id === updatedPageObj.id ? updatedPageObj : p))
            : [updatedPageObj, ...prev]
          try {
            const pub = nextPages
              .filter((p) => p.status === 'published')
              .map((p) => (p.pageMenusExternal === 'rtdb' ? { ...p, pageMenus: [] } : p))
            localStorage.setItem('swadhyay_cached_pages', JSON.stringify(pub))
          } catch {}
          return nextPages
        })
      }

      if (nextMenuObj?.id) {
        setMenuItems((prev) => {
          const exists = prev.some((m) => m.id === nextMenuObj.id)
          const nextMenus = (exists
            ? prev.map((m) => (m.id === nextMenuObj.id ? nextMenuObj : m))
            : [...prev, nextMenuObj]
          ).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
          try {
            localStorage.setItem('swadhyay_cached_menus', JSON.stringify(nextMenus))
          } catch {}
          return nextMenus
        })
      }

      skipDirtyRef.current = true
      setForm((prev) => ({
        ...prev,
        status: targetStatus,
        slug: savedPageSlug,
        url: finalUrl,
        ...(savedPageData ? { content: savedPageData.content, pageMenus: savedPageData.pageMenus } : {}),
      }))
      setEditingRow((prev) => ({
        ...(prev || {}),
        titleEn: nextLabelEn,
        titleHi: nextLabelHi,
        page: updatedPageObj,
        menuItem: form.location !== 'none' ? nextMenuObj : prev?.menuItem || null,
      }))
      setIsDirty(false)
      setRestorableDraft(null)
      setAutosaveNote(targetStatus === 'published' ? 'सेव एवं प्रकाशित ✓' : 'ड्राफ्ट सेव ✓')
      setStatusError(false)
      setStatusMessage('')
      try {
        localStorage.removeItem(getAutosaveKey(editingRow?.key || '__create__'))
      } catch {}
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

  async function handleDropRow(fromIdx, toIdx) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= unifiedRows.length || toIdx >= unifiedRows.length) {
      return
    }
    const current = unifiedRows[fromIdx]
    const target = unifiedRows[toIdx]
    if (!current?.menuItem || !target?.menuItem) return

    const menuOnlyRows = unifiedRows.filter((r) => r.menuItem).map((r) => ({ ...r.menuItem }))
    const curMenuIdx = menuOnlyRows.findIndex((m) => m.id === current.menuItem.id)
    const tgtMenuIdx = menuOnlyRows.findIndex((m) => m.id === target.menuItem.id)
    if (curMenuIdx === -1 || tgtMenuIdx === -1) return

    const [moved] = menuOnlyRows.splice(curMenuIdx, 1)
    menuOnlyRows.splice(tgtMenuIdx, 0, moved)

    const reordered = menuOnlyRows.map((m, idx) => ({ ...m, order: (idx + 1) * 10 }))
    try {
      await reorderMenuItems(reordered, user)
      await loadData()
      notify('मेन मेन्यू का क्रम ड्रैग-एंड-ड्रॉप से अपडेट हो गया।')
    } catch (err) {
      notify(err?.message || 'क्रम बदलने में त्रुटि हुई।', true)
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

  const isFullPageMode = modalOpen || urlEditor.mode === 'edit' || urlEditor.mode === 'create'
  const livePreviewUrl = isExternalUrl(form.url)
    ? form.url
    : `/#${normalizeMenuPath(form.url || `/page/${slugify(form.labelEn || form.labelHi || 'page', 'page')}`)}`

  if (isFullPageMode) {
    if (loading && urlEditor.mode === 'edit' && !editingRow) {
      return (
        <div className="admin-page mnu-page">
          <div className="mnu-table-card" style={{ padding: 32, textAlign: 'center' }}>
            पेज संपादक लोड हो रहा है...
          </div>
        </div>
      )
    }

    return (
      <div className="admin-page mnu-page mnu-full-page-editor" style={{ paddingTop: 4 }}>
        {/* 3-Column Layout: Left Vertical Controls Grid | Clean Center Canvas | Right Quick Elements Grid */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {/* Left Side Vertical Controls & Meta Grid (hides in focusMode or sidebarsHidden) */}
          {!focusMode && !sidebarsHidden ? (
            <aside
              aria-label="पेज सेटिंग्स और सेव पैनल"
              style={{
                width: 235,
                flex: '0 0 235px',
                position: 'sticky',
                top: 10,
                maxHeight: 'calc(100vh - 20px)',
                overflowY: 'auto',
                background: 'var(--card-bg, #ffffff)',
                border: '1px solid var(--border, #cbd5e1)',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
              }}
            >
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="adm-btn-secondary"
                  disabled={saving}
                  onClick={closeFullPageEditor}
                  title="सभी पेजेस की सूची पर वापस जाएं"
                  style={{ flex: 1, padding: '6px 8px', fontSize: '0.76rem', justifyContent: 'center' }}
                >
                  <ArrowLeft size={14} />
                  <span>सभी पेजेस</span>
                </button>
                <a
                  href={livePreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="adm-btn-secondary"
                  style={{ textDecoration: 'none', padding: '6px 9px', fontSize: '0.76rem' }}
                  title="लाइव पेज देखें"
                >
                  <ExternalLink size={14} />
                  <span>देखें</span>
                </a>
                <button
                  type="button"
                  className="adm-btn-secondary"
                  onClick={() => setSidebarsHidden(true)}
                  title="बायाँ साइडबार छुपाएं"
                  aria-label="बायाँ साइडबार छुपाएं"
                  style={{ padding: '6px 8px', fontSize: '0.76rem', flexShrink: 0 }}
                >
                  <Minus size={14} />
                </button>
              </div>

              {isExternalUrl(form.url) ? (
                <>
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    disabled={saving || loadingPageMenus}
                    onClick={() => handleSaveUnified('draft')}
                    style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', justifyContent: 'center' }}
                  >
                    <Save size={14} />
                    <span>ड्राफ्ट सहेजें</span>
                  </button>

                  <button
                    type="button"
                    className="adm-btn-primary"
                    disabled={saving || loadingPageMenus}
                    onClick={() => handleSaveUnified('published')}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      justifyContent: 'center',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #16a34a, #15803d)',
                      color: '#ffffff',
                      cursor: saving ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Send size={14} />
                    <span>{saving ? 'सेव हो रहा है...' : 'सेव एवं प्रकाशित करें'}</span>
                  </button>

                  {statusMessage ? (
                    <div
                      role="status"
                      style={{
                        padding: '7px 9px',
                        borderRadius: 8,
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        lineHeight: 1.35,
                        border: `1px solid ${statusError ? '#ef4444' : '#22c55e'}`,
                        background: statusError ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.12)',
                        color: statusError ? '#dc2626' : '#15803d',
                        wordBreak: 'break-word',
                      }}
                    >
                      {statusMessage}
                    </div>
                  ) : null}
                </>
              ) : null}

              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '4px 2px',
                  borderTop: '1px solid var(--border, #cbd5e1)',
                  borderBottom: '1px solid var(--border, #cbd5e1)',
                  opacity: 0.85,
                }}
              >
                {editingRow
                  ? `संपादित: ${editingRow.titleHi || editingRow.titleEn}`
                  : 'नया पेज'}
                {autosaveNote ? (
                  <div style={{ fontSize: '0.68rem', color: '#16a34a', marginTop: 2 }}>{autosaveNote}</div>
                ) : null}
              </div>

              {!isExternalUrl(form.url) ? (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: '0.73rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <LayoutTemplate size={12} /> रेडीमेड टेम्पलेट
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) handleApplyTemplate(e.target.value)
                    }}
                    style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                  >
                    <option value="">+ टेम्पलेट चुनें ▾</option>
                    {PAGE_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>मेन्यू का नाम (हिंदी)</span>
                <input
                  type="text"
                  value={form.labelHi}
                  onChange={(e) => setForm((p) => ({ ...p, labelHi: e.target.value }))}
                  placeholder="जैसे: समसामयिकी"
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.8rem' }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>मेन्यू का नाम (अंग्रेजी) *</span>
                <input
                  type="text"
                  value={form.labelEn}
                  onChange={(e) => handleTitleEnChange(e.target.value)}
                  placeholder="जैसे: Current Aff."
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.8rem' }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>कहाँ दिखाएं</span>
                <select
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value, enabled: e.target.value !== 'none' }))}
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.78rem' }}
                >
                  <option value="header">हेडर मेन मेन्यू (Title Bar)</option>
                  <option value="footer">फुटर मेन्यू (Footer)</option>
                  <option value="none">मेन्यू से छिपाएं (Hidden)</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>आइकन</span>
                <select
                  value={form.icon}
                  onChange={(e) => setForm((p) => ({ ...p, icon: e.target.value }))}
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.78rem' }}
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>यूआरएल (URL)</span>
                <input
                  type="text"
                  value={form.url}
                  onChange={(e) => {
                    setUrlTouched(true)
                    setForm((p) => ({ ...p, url: e.target.value }))
                  }}
                  placeholder="/page/current-aff"
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.78rem' }}
                />
              </label>

              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>स्थिति</span>
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: 7,
                      border: '1px solid var(--border, #cbd5e1)',
                      background: form.status === 'published' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                      color: form.status === 'published' ? '#15803d' : '#b45309',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                    }}
                    title="दाईं ओर 'ड्राफ्ट सहेजें' या 'सेव एवं प्रकाशित करें' बटन से स्थिति बदलें"
                  >
                    {form.status === 'published' ? 'प्रकाशित ✓' : 'ड्राफ्ट'}
                  </div>
                </div>
                <label style={{ width: 64, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>क्रम</span>
                  <input
                    type="number"
                    value={form.order}
                    onChange={(e) => setForm((p) => ({ ...p, order: Number(e.target.value) || 0 }))}
                    style={{ width: '100%', padding: '6px 6px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                  />
                </label>
              </div>

              <div style={{ fontSize: '0.7rem', opacity: 0.85, wordBreak: 'break-all', lineHeight: 1.35, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div>
                  लिंक:{' '}
                  <a href={livePreviewUrl} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
                    {isExternalUrl(form.url)
                      ? form.url
                      : `swadhyay.in${normalizeMenuPath(form.url || `/page/${slugify(form.labelEn || form.labelHi || 'page', 'page')}`)}`}
                  </a>
                </div>
                <button
                  type="button"
                  className="adm-btn-secondary"
                  onClick={() => {
                    const shareUrl = isExternalUrl(form.url)
                      ? form.url
                      : `https://swadhyay.in${normalizeMenuPath(form.url || `/page/${slugify(form.labelEn || form.labelHi || 'page', 'page')}`)}`
                    navigator.clipboard?.writeText(shareUrl).then(() => {
                      setCopiedLink(true)
                      window.setTimeout(() => setCopiedLink(false), 2000)
                    }).catch(() => {})
                  }}
                  style={{ padding: '4px 8px', fontSize: '0.72rem', alignSelf: 'flex-start', gap: 5 }}
                >
                  {copiedLink ? <Check size={12} style={{ color: '#16a34a' }} /> : <Copy size={12} />}
                  <span>{copiedLink ? 'लिंक कॉपी हो गया ✓' : 'लिंक कॉपी करें'}</span>
                </button>
              </div>

              {!isExternalUrl(form.url) ? (
                <div
                  style={{
                    borderTop: '1px solid var(--border, #cbd5e1)',
                    paddingTop: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, opacity: 0.9 }}>
                    SEO एवं शेयर प्रिव्यू (Google / WhatsApp)
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600, opacity: 0.8 }}>
                      Meta Title ({(form.seoTitle || '').length}/60)
                    </span>
                    <input
                      type="text"
                      value={form.seoTitle}
                      onChange={(e) => setForm((p) => ({ ...p, seoTitle: e.target.value }))}
                      placeholder={form.labelHi || form.labelEn || 'SEO टाइटल...'}
                      style={{ padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600, opacity: 0.8 }}>
                      Meta Description ({(form.metaDescription || '').length}/160)
                    </span>
                    <textarea
                      rows={2}
                      value={form.metaDescription}
                      onChange={(e) => setForm((p) => ({ ...p, metaDescription: e.target.value }))}
                      placeholder="सर्च व WhatsApp प्रिव्यू विवरण..."
                      style={{ padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.75rem', resize: 'vertical' }}
                    />
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600, opacity: 0.8 }}>
                      OG Share Image URL
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <input
                        type="text"
                        value={form.ogImage}
                        onChange={(e) => setForm((p) => ({ ...p, ogImage: e.target.value }))}
                        placeholder="https://.../image.jpg"
                        style={{ flex: 1, minWidth: 0, padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.74rem' }}
                      />
                      <button
                        type="button"
                        className="adm-btn-secondary"
                        onClick={() => setOgMediaOpen(true)}
                        style={{ padding: '4px 7px', fontSize: '0.7rem', flexShrink: 0 }}
                        title="मीडिया से चुनें"
                      >
                        चुनें
                      </button>
                    </div>
                    {form.ogImage ? (
                      <img
                        src={form.ogImage}
                        alt="OG Preview"
                        style={{ width: '100%', maxHeight: 76, objectFit: 'cover', borderRadius: 6, marginTop: 2, border: '1px solid var(--border, #cbd5e1)' }}
                      />
                    ) : null}
                  </div>
                </div>
              ) : null}

              {ogMediaOpen ? (
                <div className="media-modal-backdrop" role="dialog" aria-modal="true" style={{ zIndex: 9999 }}>
                  <div className="media-modal-card is-wide">
                    <div className="cms-card-head">
                      <h2>OG Share Image चुनें</h2>
                      <button type="button" className="admin-pill-link" onClick={() => setOgMediaOpen(false)}>
                        बंद करें
                      </button>
                    </div>
                    <MediaLibrary
                      compact
                      onSelectMedia={(item) => {
                        setForm((p) => ({ ...p, ogImage: item.url || '' }))
                        setOgMediaOpen(false)
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {BUILTIN_ROUTES.has(normalizeMenuPath(form.url || '')) ? (
                <div
                  style={{
                    padding: '6px 8px',
                    borderRadius: 7,
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    fontSize: '0.72rem',
                    lineHeight: 1.35,
                  }}
                >
                  बिल्ट-इन सेक्शन ({form.url})
                </div>
              ) : null}
            </aside>
          ) : null}

          {/* Center Main Window (Top & Bottom Completely Clean) */}
          {!isExternalUrl(form.url) ? (
            <div style={{ flex: '1 1 560px', minWidth: 0 }}>
              {/* मेन्यू जोड़ें एवं सब मेन्यू जोड़ें (slides up in focusMode) */}
              <div
                style={{
                  maxHeight: focusMode ? 0 : 1600,
                  opacity: focusMode ? 0 : 1,
                  transform: focusMode ? 'translateY(-10px)' : 'translateY(0)',
                  overflow: 'hidden',
                  pointerEvents: focusMode ? 'none' : 'auto',
                  transition: 'max-height 0.28s ease, opacity 0.22s ease, transform 0.25s ease',
                }}
              >
                {loadingPageMenus ? (
                  <div
                    style={{
                      padding: '8px 12px',
                      marginBottom: 8,
                      borderRadius: 8,
                      background: 'rgba(37, 99, 235, 0.08)',
                      color: '#2563eb',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                    }}
                  >
                    पेज के मेन्यू लोड हो रहे हैं…
                  </div>
                ) : null}
                <PageMenusBuilder
                  key={`pmb_${currentEditKey}`}
                  canvasMode
                  value={form.pageMenus}
                  onChange={(val) => setForm((p) => ({ ...p, pageMenus: val }))}
                  defaultMenuId={form.defaultPageMenuId}
                  defaultSubmenuId={form.defaultPageSubmenuId}
                  showMainContent={form.showMainContent !== false}
                  onToggleMainContent={(val) => setForm((p) => ({ ...p, showMainContent: val }))}
                  mainPageSelected={safeMenuIdx === -1}
                  onSelectMainPage={() => setSelectedMenuLoc({ menuIdx: -1, subIdx: -1 })}
                  showLeftSidebarRestore={sidebarsHidden}
                  onRestoreLeftSidebar={() => setSidebarsHidden(false)}
                  allowPdfUpload={
                    normalizeMenuPath(form.url || '') === '/ncert' ||
                    String(form.slug || '').trim().toLowerCase() === 'ncert'
                  }
                  onSelectTarget={(loc) => {
                    if (loc) setSelectedMenuLoc({ menuIdx: loc.menuIdx ?? 0, subIdx: loc.subIdx ?? 0 })
                  }}
                  onEditorActivate={(editorHandle, label) => {
                    activeEditorRef.current = editorHandle || null
                    setActiveTargetLabel(label || activeCanvasTitle)
                  }}
                  onChangeDefault={({ menuId, submenuId }) =>
                    setForm((p) => ({
                      ...p,
                      defaultPageMenuId: menuId || '',
                      defaultPageSubmenuId: submenuId || '',
                    }))
                  }
                />
              </div>

              {/* मुख्य एम.एस. वर्ड जैसा टेक्स्ट कैनवास + इंटरैक्टिव एलिमेंट्स (चुने हुए मेन्यू/सबमेन्यू का यूनिक बॉक्स) */}
              <div style={{ marginBottom: 14 }}>
                <RichTextEditor
                  key={activeCanvasTargetKey}
                  ref={richEditorRef}
                  collapsible={false}
                  value={activeCanvasContent}
                  onChange={(val) => updateActiveCanvasField('content', val)}
                  onActivate={() => {
                    activeEditorRef.current = richEditorRef.current
                    setActiveTargetLabel(activeCanvasTitle)
                  }}
                  placeholder={`${activeCanvasTitle} — यहाँ एम.एस. वर्ड की तरह कहीं भी कुछ भी टाइप करें...`}
                />
              </div>

              <InteractiveCardBuilder
                key={`ic_${activeCanvasTargetKey}`}
                ref={cardBuilderRef}
                canvasMode
                value={activeCanvasCard}
                onChange={(val) => updateActiveCanvasField('interactiveCard', val)}
                onQuizSavedOverride={(quizInfo) => {
                  const label = quizInfo.questionCount
                    ? `${quizInfo.title || 'Quiz'} (${quizInfo.questionCount} प्रश्न)`
                    : quizInfo.title || 'Quiz'
                  getTargetEditor()?.insertButton({
                    label,
                    url: quizInfo.url || '#',
                    tone: 'emerald',
                  })
                }}
                allowPdfUpload={
                  normalizeMenuPath(form.url || '') === '/ncert' ||
                  String(form.slug || '').trim().toLowerCase() === 'ncert'
                }
                hideUi={
                  ['upessc', 'upessc-desk'].includes(String(form.slug || '').trim().toLowerCase()) ||
                  normalizeMenuPath(form.url || '') === '/upessc'
                }
                quizDefaults={(() => {
                  const isNcert =
                    normalizeMenuPath(form.url || '') === '/ncert' ||
                    String(form.slug || '').trim().toLowerCase() === 'ncert'
                  if (!isNcert) return null
                  const menusList = Array.isArray(form.pageMenus) ? form.pageMenus : []
                  const activeMenu = menusList[selectedMenuLoc?.menuIdx ?? 0]
                  const activeSubs = Array.isArray(activeMenu?.submenus) ? activeMenu.submenus : []
                  const activeSub = activeSubs[selectedMenuLoc?.subIdx ?? 0]
                  const menuText = `${activeMenu?.labelHi || ''} ${activeMenu?.labelEn || ''}`.toLowerCase()
                  const classMatch = menuText.match(/\b(6|7|8|9|10|11|12)\b/)
                  const category = classMatch ? `class-${classMatch[1]}` : ''
                  let subCategory = ''
                  if (category && activeSub) {
                    const subText = `${activeSub?.labelHi || ''} ${activeSub?.labelEn || ''}`.toLowerCase()
                    if (subText.includes('सामाजिक') || subText.includes('social')) subCategory = `${category}-social-science`
                    else if (subText.includes('विज्ञान') || subText.includes('science')) subCategory = `${category}-science`
                    else if (subText.includes('इतिहास') || subText.includes('history')) subCategory = `${category}-history`
                    else if (subText.includes('भूगोल') || subText.includes('geography')) subCategory = `${category}-geography`
                    else if (subText.includes('नागरिक') || subText.includes('civic') || subText.includes('political')) subCategory = `${category}-civics`
                  }
                  return { itemType: 'ncert_books', category, subCategory }
                })()}
              />
            </div>
          ) : (
            <div style={{ flex: '1 1 560px', minWidth: 0, padding: 24, borderRadius: 12, border: '1px dashed var(--border, #cbd5e1)', textAlign: 'center', opacity: 0.78 }}>
              यह एक बाहरी यूआरएल (External Link) है। बाएँ पैनल से इसका नाम, आइकन व यूआरएल बदलकर सेव करें।
            </div>
          )}

          {/* Right Side Vertical Menu Grid */}
          {!isExternalUrl(form.url) ? (
            <aside
              aria-label="क्विक एलिमेंट्स टूलबॉक्स"
              style={{
                width: 185,
                flex: '0 0 185px',
                position: 'sticky',
                top: 10,
                background: 'var(--card-bg, #ffffff)',
                border: '1px solid var(--border, #cbd5e1)',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '2px 4px 6px',
                  borderBottom: '1px solid var(--border, #cbd5e1)',
                }}
              >
                <span
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                    opacity: 0.72,
                  }}
                >
                  त्वरित एलिमेंट्स
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setFocusMode((prev) => !prev)}
                  title={focusMode ? 'ऊपर/बाएँ पैनल वापस दिखाएं' : 'फुल विंडो'}
                  aria-label={focusMode ? 'Exit full window' : 'Full window focus mode'}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    border: '1px solid var(--border, #cbd5e1)',
                    background: focusMode ? '#2563eb' : 'transparent',
                    color: focusMode ? '#ffffff' : 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {focusMode ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 5,
                }}
              >
              {[
                { label: 'टाइटल', icon: Heading1, onClick: () => getTargetEditor()?.insertTitle() },
                { label: 'सबटाइटिल', icon: Heading2, onClick: () => getTargetEditor()?.insertSubtitle() },
                { label: 'बटन जोड़ें', icon: Link2, onClick: () => getTargetEditor()?.openButtonModal() },
                {
                  label: 'क्विज जोड़ें',
                  icon: HelpCircle,
                  onClick: () => {
                    getTargetEditor()?.saveSelection()
                    cardBuilderRef.current?.openQuizModal()
                  },
                },
                { label: 'पेज ब्रेक', icon: Minus, onClick: () => getTargetEditor()?.insertPageBreak() },
                { label: 'टेबल जोड़ें', icon: Table2, onClick: () => getTargetEditor()?.insertTable() },
                { label: 'HTML', icon: Code2, onClick: () => getTargetEditor()?.insertHtmlBlock() },
                { label: 'कंटेनर', icon: Layers, onClick: () => getTargetEditor()?.insertContainerCard() },
                {
                  type: 'select',
                  label: 'कंटेनर टेम्पलेट',
                  options: [
                    { value: 'quiz_action', label: 'क्विज / प्ले कार्ड (3+3 बटन)' },
                    { value: 'chapter_action', label: 'NCERT Template' },
                  ],
                  onSelect: (val) => getTargetEditor()?.insertTemplateContainer(val),
                },
                { label: 'लिंक ग्रुप', icon: Tags, onClick: () => getTargetEditor()?.insertQuickLinks() },
                { label: 'PDF कार्ड', icon: FileText, onClick: () => getTargetEditor()?.insertPdfCard() },
                { label: 'अलर्ट बॉक्स', icon: AlertTriangle, onClick: () => getTargetEditor()?.insertAlertBox() },
                { label: 'FAQ / अकॉर्डियन', icon: ListChecks, onClick: () => getTargetEditor()?.insertFaqBox() },
                { label: 'तिथियाँ / की-कार्ड', icon: Calendar, onClick: () => getTargetEditor()?.insertKeyInfoBox() },
              ].map((item, idx) => {
                if (item.type === 'select') {
                  return (
                    <select
                      key={idx}
                      value=""
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        if (e.target.value) item.onSelect(e.target.value)
                      }}
                      aria-label={item.label}
                      style={{
                        gridColumn: '1 / -1',
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 8,
                        border: '1px solid var(--border, #cbd5e1)',
                        background: 'var(--input-bg, #ffffff)',
                        color: 'var(--text, #0f172a)',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <option value="">{item.label} ▾</option>
                      {item.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  )
                }
                const IconComp = item.icon
                return (
                  <button
                    key={idx}
                    type="button"
                    className="adm-btn-secondary"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={item.onClick}
                    style={{
                      width: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      padding: '6px 6px',
                      fontSize: '0.71rem',
                      fontWeight: 600,
                      lineHeight: 1.2,
                      gap: 5,
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                    }}
                  >
                    <IconComp size={13} style={{ flexShrink: 0 }} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
              </div>
              <div
                style={{
                  fontSize: '0.7rem',
                  padding: '5px 7px',
                  borderRadius: 6,
                  background: 'rgba(37, 99, 235, 0.08)',
                  color: '#1d4ed8',
                  fontWeight: 600,
                  lineHeight: 1.35,
                  wordBreak: 'break-word',
                }}
                title={activeTargetLabel}
              >
                सक्रिय: {activeTargetLabel}
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border, #cbd5e1)',
                  paddingTop: 8,
                  marginTop: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  className="adm-btn-secondary"
                  disabled={saving || loadingPageMenus}
                  onClick={() => handleSaveUnified('draft')}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', justifyContent: 'center' }}
                >
                  <Save size={14} />
                  <span>ड्राफ्ट सहेजें</span>
                </button>

                <button
                  type="button"
                  className="adm-btn-primary"
                  disabled={saving || loadingPageMenus}
                  onClick={() => handleSaveUnified('published')}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    justifyContent: 'center',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    borderRadius: 8,
                    border: 'none',
                    background: isDirty
                      ? 'linear-gradient(135deg, #f87171, #ef4444)'
                      : 'linear-gradient(135deg, #16a34a, #15803d)',
                    color: '#ffffff',
                    cursor: saving ? 'not-allowed' : 'pointer',
                    transition: 'background 0.2s ease',
                  }}
                >
                  <Send size={14} />
                  <span>{saving ? 'सेव हो रहा है...' : 'सेव एवं प्रकाशित करें'}</span>
                </button>

                {statusMessage && statusError ? (
                  <div
                    role="status"
                    style={{
                      padding: '7px 9px',
                      borderRadius: 8,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      lineHeight: 1.35,
                      border: '1px solid #ef4444',
                      background: 'rgba(239, 68, 68, 0.1)',
                      color: '#dc2626',
                      wordBreak: 'break-word',
                    }}
                  >
                    {statusMessage}
                  </div>
                ) : null}
              </div>
            </aside>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="admin-page mnu-page">
      {/* Header Actions */}
      <div className="mnu-top-bar">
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
                  <th style={{ textAlign: 'right' }}>क्रियाएं</th>
                </tr>
              </thead>
              <tbody>
                {unifiedRows.map((row, idx) => (
                  <tr
                    key={row.key}
                    draggable={Boolean(row.menuItem)}
                    onDragStart={(e) => {
                      if (!row.menuItem) return
                      setDragRowIdx(idx)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(e) => {
                      if (dragRowIdx >= 0 && dragRowIdx !== idx && row.menuItem) e.preventDefault()
                    }}
                    onDrop={(e) => {
                      if (dragRowIdx >= 0 && dragRowIdx !== idx && row.menuItem) {
                        e.preventDefault()
                        handleDropRow(dragRowIdx, idx)
                      }
                      setDragRowIdx(-1)
                    }}
                    onDragEnd={() => setDragRowIdx(-1)}
                    style={dragRowIdx === idx ? { opacity: 0.55, outline: '1.5px dashed #2563eb' } : undefined}
                  >
                    <td>
                      {row.menuItem ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span
                            title="खींचकर क्रम बदलें (Drag & Drop)"
                            style={{ cursor: 'grab', display: 'inline-flex', alignItems: 'center', opacity: 0.68, padding: '2px' }}
                          >
                            <GripVertical size={14} />
                          </span>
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
                      <a
                        href={`/admin/pages?edit=${encodeURIComponent(row.key)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mnu-title-btn"
                        style={{ textDecoration: 'none', display: 'inline-block' }}
                      >
                        <strong>{row.titleHi}</strong>
                        {row.titleEn && row.titleEn !== row.titleHi ? (
                          <span style={{ opacity: 0.7, fontWeight: 400 }}> ({row.titleEn})</span>
                        ) : null}
                      </a>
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
                    <td>
                      <div
                        className="mnu-row-actions"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 14 }}
                      >
                        <a
                          href={`/admin/pages?edit=${encodeURIComponent(row.key)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mnu-icon-btn"
                          title="नए टैब में संपादित करें (फुल पेज)"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            border: '1px solid var(--border, #475569)',
                            background: 'rgba(148, 163, 184, 0.14)',
                            color: 'inherit',
                            textDecoration: 'none',
                          }}
                        >
                          <Edit3 size={15} />
                        </a>
                        <button
                          type="button"
                          className="mnu-icon-btn"
                          onClick={() => handleCloneRow(row)}
                          title="डुप्लीकेट / क्लोन करें"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                          }}
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          className="mnu-icon-btn mnu-icon-danger"
                          onClick={() => handleDeleteRow(row)}
                          title="हटाएं"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                          }}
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
    </div>
  )
}
