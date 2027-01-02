import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Heading1,
  Heading2,
  HelpCircle,
  History,
  ImagePlus,
  Layers,
  Link2,
  ListChecks,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Table2,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { uploadInlineDataImagesInHtml } from '../services/mediaService.js'
import {
  bulkDeletePosts,
  bulkUpdatePostsStatus,
  bulkUpdatePostsVisibility,
  deletePostPermanently,
  discardPostDraftBuffer,
  duplicatePost,
  listCategories,
  listPostRevisions,
  listPosts,
  listTags,
  movePostToTrash,
  restorePostFromTrash,
  savePost,
  togglePostDashboardVisibility,
} from '../services/cmsService.js'
import { formatDateTime, slugify, toShortAsciiSlug, translateTitleToEnglishSlug } from '../utils/slugify.js'
import { hasDevanagari } from '../utils/translateHtml.js'
import { postNeedsUniversalFrame, validatePostCode } from '../utils/postValidator.js'
import UniversalPostRenderer from '../components/UniversalPostRenderer.jsx'
import RichTextEditor from './components/RichTextEditor.jsx'
import InteractiveCardBuilder from './components/InteractiveCardBuilder.jsx'
import MediaLibrary from './MediaLibrary.jsx'

const BUILTIN_CATEGORIES = [
  { slug: 'history', name: 'History' },
  { slug: 'geography', name: 'Geography' },
  { slug: 'civics', name: 'Civics' },
  { slug: 'gk', name: 'GK' },
  { slug: 'ncert', name: 'NCERT' },
  { slug: 'pyq', name: 'PYQ' },
]

function buildEmptyForm(user) {
  return {
    title: '',
    slug: '',
    content: '',
    customCss: '',
    editorMode: 'visual',
    interactiveTool: false,
    interactiveCard: null,
    shortDescription: '',
    featuredImage: '',
    categories: [],
    tags: [],
    author: user?.displayName || user?.email || 'Admin',
    showAuthor: false,
    showDate: false,
    showTts: true,
    seoTitle: '',
    metaDescription: '',
    canonicalUrl: '',
    socialImage: '',
    commentsEnabled: true,
    featured: false,
    scheduledFor: '',
    hideFromDashboard: false,
    visibility: 'public',
  }
}

function formFromPost(post, source) {
  const src = source || post
  const inferredMode =
    src.editorMode ||
    (postNeedsUniversalFrame(src.content || '', src.customCss || '') ? 'html_css' : 'visual')
  return {
    title: src.title || '',
    slug: src.slug || '',
    content: src.content || '',
    customCss: src.customCss || '',
    editorMode: inferredMode,
    interactiveTool: Boolean(src.interactiveTool),
    interactiveCard: src.interactiveCard || null,
    shortDescription: src.shortDescription || '',
    featuredImage: src.featuredImage || '',
    categories: Array.isArray(src.categories) ? src.categories : src.category ? [src.category] : [],
    tags: Array.isArray(src.tags) ? src.tags : [],
    author: src.author || post.author || 'Admin',
    showAuthor: Boolean(src.showAuthor),
    showDate: Boolean(src.showDate),
    showTts: src.showTts !== false,
    seoTitle: src.seoTitle || '',
    metaDescription: src.metaDescription || '',
    canonicalUrl: src.canonicalUrl || '',
    socialImage: src.socialImage || '',
    commentsEnabled: src.commentsEnabled !== false,
    featured: Boolean(src.featured),
    scheduledFor: src.scheduledFor || '',
    hideFromDashboard: Boolean(src.hideFromDashboard || src.visibility === 'hidden' || src.visibility === 'unlisted'),
    visibility: (src.hideFromDashboard || src.visibility === 'hidden' || src.visibility === 'unlisted') ? 'hidden' : 'public',
  }
}

export default function PostsManager({ onEditorOpenChange }) {
  const { user, getIdToken } = useAuth()
  const [posts, setPosts] = useState([])
  const [categories, setCategories] = useState([])
  const [allTags, setAllTags] = useState([])
  const [loading, setLoading] = useState(true)

  // List filters & bulk state
  const [statusTab, setStatusTab] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState([])

  // Editor state
  const [editingPost, setEditingPost] = useState(null) // null = list, {} = new, post = existing
  const [form, setForm] = useState(() => buildEmptyForm(user))
  const [slugTouched, setSlugTouched] = useState(false)
  const slugTouchedRef = useRef(false)
  const [translatingSlug, setTranslatingSlug] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  const postGuardPushedRef = useRef(false)
  const [autosaveState, setAutosaveState] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [revisionsOpen, setRevisionsOpen] = useState(false)
  const [revisions, setRevisions] = useState([])
  const [loadingRevisions, setLoadingRevisions] = useState(false)
  const [mediaPickerTarget, setMediaPickerTarget] = useState(null)
  const [previewUserMode, setPreviewUserMode] = useState(null) // null | 'desktop' | 'mobile'
  const [focusMode, setFocusMode] = useState(false)
  const [activeTargetLabel, setActiveTargetLabel] = useState('मुख्य कैनवास')
  const richEditorRef = useRef(null)
  const cardBuilderRef = useRef(null)

  useEffect(() => {
    onEditorOpenChange?.(editingPost !== null)
    return () => onEditorOpenChange?.(false)
  }, [editingPost, onEditorOpenChange])

  function getTargetEditor() {
    return richEditorRef.current
  }

  const codeIssues = useMemo(
    () => validatePostCode(form.content, form.customCss),
    [form.content, form.customCss],
  )

  const dirtyRef = useRef(false)
  const formRef = useRef(form)
  const editingPostRef = useRef(editingPost)

  useEffect(() => {
    formRef.current = form
  }, [form])

  useEffect(() => {
    editingPostRef.current = editingPost
  }, [editingPost])

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [postList, catList, tagList] = await Promise.all([
        listPosts(),
        listCategories(),
        listTags(),
      ])
      setPosts(postList)
      setCategories(catList)
      setAllTags(tagList)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([listPosts(), listCategories(), listTags()])
      .then(([postList, catList, tagList]) => {
        if (!active) return
        setPosts(postList)
        setCategories(catList)
        setAllTags(tagList)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    try {
      const rawDraft = sessionStorage.getItem('swadhyay_rss_post_draft')
      if (!rawDraft) return
      sessionStorage.removeItem('swadhyay_rss_post_draft')
      const draft = JSON.parse(rawDraft)
      if (!draft || typeof draft !== 'object') return
      setEditingPost({})
      setSlugTouched(false)
      slugTouchedRef.current = false
      dirtyRef.current = true
      isDirtyRef.current = true
      setIsDirty(true)
      setForm((prev) => ({
        ...buildEmptyForm(user),
        ...prev,
        title: draft.title || '',
        content: draft.content || '',
        shortDescription: draft.shortDescription || '',
        categories: Array.isArray(draft.categories) ? draft.categories : [],
        tags: Array.isArray(draft.tags) ? draft.tags : [],
      }))
      setStatusMessage('RSS खबर से नया पोस्ट ड्राफ्ट तैयार किया गया है — कृपया समीक्षा कर सेव/प्रकाशित करें।')
    } catch {}
  }, [user])

  const mergedCategories = useMemo(() => {
    const map = new Map()
    for (const c of BUILTIN_CATEGORIES) map.set(c.slug, c)
    for (const c of categories) {
      if (c.slug) map.set(c.slug, { slug: c.slug, name: c.name || c.slug })
    }
    return [...map.values()]
  }, [categories])

  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  useEffect(() => {
    slugTouchedRef.current = slugTouched
  }, [slugTouched])

  useEffect(() => {
    if (editingPost === null || slugTouched) return undefined
    const titleVal = String(form.title || '').trim()
    if (!titleVal || !hasDevanagari(titleVal)) return undefined
    let active = true
    const timer = window.setTimeout(async () => {
      const englishSlug = await translateTitleToEnglishSlug(titleVal, 'post')
      if (!active || slugTouchedRef.current) return
      if (String(formRef.current?.title || '').trim() !== titleVal) return
      setForm((prev) => (prev.slug === englishSlug ? prev : { ...prev, slug: englishSlug }))
    }, 450)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [editingPost, slugTouched, form.title])

  useEffect(() => {
    if (editingPost === null || !isDirty) return undefined
    const handleBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [editingPost, isDirty])

  useEffect(() => {
    if (editingPost === null) {
      postGuardPushedRef.current = false
      return undefined
    }
    if (isDirty && !postGuardPushedRef.current) {
      window.history.pushState({ swPostDirtyGuard: true }, '', window.location.href)
      postGuardPushedRef.current = true
    }
    const handlePopState = async () => {
      if (!isDirtyRef.current) return
      window.history.pushState({ swPostDirtyGuard: true }, '', window.location.href)
      const ok = await adminConfirm('बिना सेव किए बदलाव हैं। क्या आप वाकई बिना सेव किए वापस जाना चाहते हैं?')
      if (ok) {
        dirtyRef.current = false
        isDirtyRef.current = false
        postGuardPushedRef.current = false
        setIsDirty(false)
        setEditingPost(null)
        setFocusMode(false)
        loadData()
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [editingPost, isDirty, loadData])

  function updateForm(updater) {
    dirtyRef.current = true
    isDirtyRef.current = true
    setIsDirty(true)
    setForm(updater)
  }

  function openNewPost() {
    dirtyRef.current = false
    isDirtyRef.current = false
    postGuardPushedRef.current = false
    setIsDirty(false)
    setEditingPost({})
    setSlugTouched(false)
    slugTouchedRef.current = false
    setForm(buildEmptyForm(user))
    setTagInput('')
    setAutosaveState('')
    setStatusMessage('')
    setRevisionsOpen(false)
  }

  function openEditPost(post) {
    dirtyRef.current = false
    isDirtyRef.current = false
    postGuardPushedRef.current = false
    setIsDirty(false)
    setEditingPost(post)
    setSlugTouched(true)
    slugTouchedRef.current = true
    const loadFromDraft = Boolean(post.hasUnpublishedChanges && post.draftSnapshot)
    setForm(formFromPost(post, loadFromDraft ? post.draftSnapshot : post))
    setTagInput('')
    setAutosaveState(
      loadFromDraft ? 'Loaded unpublished draft edits (live post unchanged).' : '',
    )
    setStatusMessage('')
    setRevisionsOpen(false)
  }

  // Periodic Autosave (every 15 seconds when edited)
  useEffect(() => {
    if (editingPost === null) return undefined
    const timer = window.setInterval(async () => {
      if (!dirtyRef.current) return
      const currentForm = formRef.current
      const currentPost = editingPostRef.current
      if (!currentForm.title.trim() && !currentForm.content.trim()) return

      setAutosaveState('Autosaving…')
      try {
        const res = await savePost({
          id: currentPost?.id || null,
          existingPost: currentPost?.id ? currentPost : null,
          data: currentForm,
          user,
          mode: 'autosave',
        })
        dirtyRef.current = false
        setEditingPost((prev) => ({
          ...(prev || {}),
          id: res.id,
          slug: res.slug,
          status: prev?.status || 'draft',
          hasUnpublishedChanges: res.savedToDraftBuffer ? true : prev?.hasUnpublishedChanges,
        }))
        setAutosaveState(
          res.savedToDraftBuffer
            ? `Draft edits autosaved (${new Date().toLocaleTimeString()}) — live version untouched`
            : `Autosaved at ${new Date().toLocaleTimeString()}`,
        )
      } catch {
        setAutosaveState('Autosave failed')
      }
    }, 15000)

    return () => window.clearInterval(timer)
  }, [editingPost, user])

  async function handleSave(mode) {
    window.dispatchEvent(new CustomEvent('sw-editor-flush-blocks'))
    if (!form.title.trim()) {
      setStatusMessage('Please enter a post title before saving.')
      return
    }
    if (mode === 'schedule' && !form.scheduledFor) {
      setStatusMessage('Choose a schedule date & time first.')
      return
    }

    setSaving(true)
    setStatusMessage('')
    setAutosaveState('')
    try {
      let safeForm = form
      if (form.content && form.content.includes('data:image/')) {
        const tok = await getIdToken().catch(() => '')
        if (tok) {
          const nextContent = await uploadInlineDataImagesInHtml(form.content, { idToken: tok, user })
          if (nextContent !== form.content) {
            safeForm = { ...form, content: nextContent }
          }
        }
      }
      const res = await savePost({
        id: editingPost?.id || null,
        existingPost: editingPost?.id ? editingPost : null,
        data: safeForm,
        user,
        mode,
      })
      dirtyRef.current = false
      isDirtyRef.current = false
      postGuardPushedRef.current = false
      setIsDirty(false)
      const prevPost = editingPost?.id ? editingPost : null
      const nextStatus =
        res.status ||
        (mode === 'publish'
          ? 'published'
          : mode === 'schedule'
            ? 'scheduled'
            : prevPost?.status === 'published'
              ? 'published'
              : 'draft')
      const nowMs = Date.now()
      const savedFields = res.contentPayload || {}
      const updatedPostRecord = res.savedToDraftBuffer
        ? {
            ...(prevPost || {}),
            id: res.id,
            slug: res.slug,
            status: prevPost?.status || 'published',
            hasUnpublishedChanges: true,
            draftSnapshot: {
              ...savedFields,
              savedAt: new Date(nowMs).toISOString(),
            },
            updatedAt: nowMs,
          }
        : {
            ...(prevPost || {}),
            ...savedFields,
            id: res.id,
            slug: res.slug,
            status: nextStatus,
            hasUnpublishedChanges: false,
            draftSnapshot: null,
            updatedAt: nowMs,
            createdAt: prevPost?.createdAt || nowMs,
            publishedAt:
              nextStatus === 'published' ? prevPost?.publishedAt || nowMs : prevPost?.publishedAt || null,
            views: prevPost?.views ?? 0,
          }

      if (safeForm.content !== form.content || res.slug !== form.slug) {
        setForm((prev) => ({
          ...prev,
          slug: res.slug,
          content: safeForm.content,
        }))
      }
      setEditingPost(updatedPostRecord)
      setPosts((prev) => {
        const exists = prev.some((p) => p.id === res.id)
        if (exists) {
          return prev.map((p) => (p.id === res.id ? { ...p, ...updatedPostRecord } : p))
        }
        return [updatedPostRecord, ...prev]
      })
      if (Array.isArray(savedFields.tags) && savedFields.tags.length > 0) {
        setAllTags((prev) => {
          const existingNames = new Set(prev.map((t) => String(t.name || '').toLowerCase()))
          const additions = savedFields.tags
            .filter((name) => !existingNames.has(name.toLowerCase()))
            .map((name) => ({ id: slugify(name, 'tag'), name, slug: slugify(name, 'tag') }))
          return additions.length > 0 ? [...prev, ...additions] : prev
        })
      }
      setStatusMessage(
        res.savedToDraftBuffer
          ? 'Saved to unpublished draft buffer. Live published post remains unchanged.'
          : mode === 'publish'
            ? 'Post published live!'
            : mode === 'schedule'
              ? 'Post scheduled.'
              : 'Draft saved.',
      )
    } catch (error) {
      setStatusMessage(error?.message || 'Failed to save post.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDiscardDraftBuffer() {
    if (!editingPost?.id) return
    if (!(await adminConfirm('Discard unpublished draft edits and revert editor to the live published version?'))) {
      return
    }
    await discardPostDraftBuffer(editingPost.id)
    const freshPosts = await listPosts()
    setPosts(freshPosts)
    const updated = freshPosts.find((p) => p.id === editingPost.id)
    if (updated) openEditPost(updated)
  }

  async function openRevisions() {
    if (!editingPost?.id) return
    setRevisionsOpen(true)
    setLoadingRevisions(true)
    try {
      const list = await listPostRevisions(editingPost.id)
      setRevisions(list)
    } finally {
      setLoadingRevisions(false)
    }
  }

  function restoreRevision(rev) {
    updateForm((prev) => ({
      ...prev,
      title: rev.title || prev.title,
      content: rev.content ?? prev.content,
      shortDescription: rev.shortDescription ?? prev.shortDescription,
    }))
    setRevisionsOpen(false)
    setStatusMessage('Revision loaded into editor. Save or Publish to apply.')
  }

  function toggleCategory(slug) {
    updateForm((prev) => {
      const exists = prev.categories.includes(slug)
      return {
        ...prev,
        categories: exists
          ? prev.categories.filter((c) => c !== slug)
          : [...prev.categories, slug],
      }
    })
  }

  function addTagFromInput(raw) {
    const clean = String(raw || '').trim()
    if (!clean) return
    updateForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(clean) ? prev.tags : [...prev.tags, clean],
    }))
    setTagInput('')
  }

  function removeTag(tagName) {
    updateForm((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== tagName),
    }))
  }

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return posts.filter((post) => {
      const st = post.status || 'draft'
      if (statusTab === 'all' && st === 'trashed') return false
      if (statusTab !== 'all' && st !== statusTab) return false
      if (categoryFilter) {
        const postCats = Array.isArray(post.categories) ? post.categories : [post.category]
        if (!postCats.includes(categoryFilter)) return false
      }
      if (q) {
        const hay = `${post.title || ''} ${post.slug || ''} ${(post.tags || []).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [posts, statusTab, categoryFilter, searchQuery])

  const tabCounts = useMemo(() => {
    const c = { all: 0, published: 0, draft: 0, scheduled: 0, trashed: 0 }
    for (const p of posts) {
      const st = p.status || 'draft'
      if (st !== 'trashed') c.all += 1
      if (c[st] !== undefined) c[st] += 1
    }
    return c
  }, [posts])

  async function handleBulkAction(action) {
    if (!selectedIds.length) return
    if (action === 'delete') {
      if (!(await adminConfirm(`Permanently delete ${selectedIds.length} selected posts?`))) return
      await bulkDeletePosts(selectedIds)
    } else {
      await bulkUpdatePostsStatus(selectedIds, action)
    }
    setSelectedIds([])
    await loadData()
  }

  async function handleToggleVisibility(post) {
    const isHidden = Boolean(
      post.hideFromDashboard || post.visibility === 'hidden' || post.visibility === 'unlisted',
    )
    const nextHidden = !isHidden
    try {
      await togglePostDashboardVisibility(post.id, nextHidden, user)
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                hideFromDashboard: nextHidden,
                visibility: nextHidden ? 'hidden' : 'public',
              }
            : p,
        ),
      )
      setStatusMessage(
        nextHidden
          ? `पोस्ट "${post.title}" को डैसबोर्ड से छिपा दिया गया है (हाइपरलिंक से एक्टिव रहेगी)।`
          : `पोस्ट "${post.title}" अब डैसबोर्ड पर दिखाई देगी।`,
      )
    } catch (err) {
      setStatusMessage(err?.message || 'विजिबिलिटी बदलने में त्रुटि हुई।')
    }
  }

  async function handleBulkVisibility(hideFromDashboard) {
    if (!selectedIds.length) return
    try {
      await bulkUpdatePostsVisibility(selectedIds, hideFromDashboard, user)
      setSelectedIds([])
      await loadData()
      setStatusMessage(
        hideFromDashboard
          ? `${selectedIds.length} पोस्ट्स को डैसबोर्ड से छिपा दिया गया है (हाइपरलिंक से एक्टिव)।`
          : `${selectedIds.length} पोस्ट्स अब डैसबोर्ड पर प्रदर्शित होंगी।`,
      )
    } catch (err) {
      setStatusMessage(err?.message || 'बल्क विजिबिलिटी अपडेट असफल रहा।')
    }
  }

  if (editingPost !== null) {
    const postSlug = form.slug || toShortAsciiSlug(form.title, 'post')
    const livePostUrl = `#/post/${postSlug}`

    return (
      <div className="admin-page mnu-page" style={{ maxWidth: '100%', padding: '10px 12px' }}>
        <div
          className="pm-workspace-grid"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {/* Left Side Vertical Grid: Back, Actions, Post Settings */}
          {!focusMode ? (
            <aside
              aria-label="पोस्ट सेटिंग्स और सेव पैनल"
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
                  onClick={async () => {
                    if (
                      isDirty &&
                      !(await adminConfirm('बिना सेव किए बदलाव हैं। क्या आप वाकई बिना सेव किए वापस जाना चाहते हैं?'))
                    ) {
                      return
                    }
                    dirtyRef.current = false
                    isDirtyRef.current = false
                    postGuardPushedRef.current = false
                    setIsDirty(false)
                    setEditingPost(null)
                    setFocusMode(false)
                    loadData()
                  }}
                  title="सभी पोस्ट्स की सूची पर वापस जाएं"
                  style={{ flex: 1, padding: '6px 8px', fontSize: '0.76rem', justifyContent: 'center' }}
                >
                  <ArrowLeft size={14} />
                  <span>सभी पोस्ट्स</span>
                </button>
                <button
                  type="button"
                  className="adm-btn-secondary"
                  onClick={() => setPreviewUserMode('desktop')}
                  style={{ padding: '6px 9px', fontSize: '0.76rem' }}
                  title="यूजर प्रीव्यू देखें"
                >
                  <Eye size={14} />
                  <span>देखें</span>
                </button>
              </div>

              {form.editorMode === 'html_css' ? (
                <>
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    disabled={saving}
                    onClick={() => handleSave('draft')}
                    style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', justifyContent: 'center' }}
                  >
                    <Save size={14} />
                    <span>ड्राफ्ट सहेजें</span>
                  </button>

                  <button
                    type="button"
                    className="adm-btn-primary"
                    disabled={saving}
                    onClick={() => handleSave('publish')}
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
                    <span>
                      {saving
                        ? 'सेव हो रहा है...'
                        : editingPost.status === 'published'
                          ? 'अपडेट एवं प्रकाशित करें'
                          : 'सेव एवं प्रकाशित करें'}
                    </span>
                  </button>

                  {statusMessage ? (
                    <div
                      role="status"
                      style={{
                        padding: '7px 9px',
                        borderRadius: 8,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        lineHeight: 1.35,
                        border: '1px solid #22c55e',
                        background: 'rgba(34, 197, 94, 0.12)',
                        color: '#15803d',
                        wordBreak: 'break-word',
                      }}
                    >
                      {statusMessage}
                    </div>
                  ) : null}
                </>
              ) : null}

              {editingPost.hasUnpublishedChanges ? (
                <div
                  role="status"
                  style={{
                    padding: '7px 9px',
                    borderRadius: 8,
                    fontSize: '0.73rem',
                    border: '1px solid #f59e0b',
                    background: 'rgba(245, 158, 11, 0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <span>अप्रकाशित ड्राफ्ट बदलाव सक्रिय हैं।</span>
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    onClick={handleDiscardDraftBuffer}
                  >
                    ड्राफ्ट बदलाव हटाएं
                  </button>
                </div>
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
                {editingPost.id ? `संपादित: ${form.title || 'Post'}` : 'नई पोस्ट'}
                {autosaveState ? ` · ${autosaveState}` : ''}
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>पोस्ट का शीर्षक *</span>
                <input
                  id="post-title"
                  type="text"
                  value={form.title}
                  onChange={(event) => {
                    const title = event.target.value
                    updateForm((prev) => ({
                      ...prev,
                      title,
                      slug: slugTouched ? prev.slug : toShortAsciiSlug(title, 'post'),
                    }))
                  }}
                  placeholder="पोस्ट का शीर्षक लिखें..."
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.8rem' }}
                />
              </label>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>यूआरएल स्लग</span>
                  <button
                    type="button"
                    className="admin-secondary-btn"
                    style={{ padding: '2px 6px', fontSize: '0.68rem' }}
                    onClick={async () => {
                      const src = (form.title || form.slug || '').trim()
                      if (!src) return
                      setSlugTouched(true)
                      slugTouchedRef.current = true
                      setTranslatingSlug(true)
                      try {
                        const nextEnglishSlug = await translateTitleToEnglishSlug(src, 'post')
                        updateForm((prev) => ({ ...prev, slug: nextEnglishSlug }))
                      } finally {
                        setTranslatingSlug(false)
                      }
                    }}
                    disabled={translatingSlug}
                  >
                    {translatingSlug ? 'अनुवाद हो रहा...' : '✨ English URL'}
                  </button>
                </div>
                <input
                  id="post-slug"
                  type="text"
                  value={form.slug}
                  onChange={(event) => {
                    setSlugTouched(true)
                    updateForm((prev) => ({ ...prev, slug: event.target.value }))
                  }}
                  placeholder="post-url-slug"
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.78rem' }}
                />
                {(() => {
                  const curSlug = String(form.slug || '').trim().toLowerCase()
                  const dupPost = curSlug
                    ? posts.find(
                        (p) =>
                          p.id !== editingPost?.id &&
                          String(p.slug || '').trim().toLowerCase() === curSlug,
                      )
                    : null
                  return dupPost ? (
                    <span style={{ fontSize: '0.7rem', color: '#dc2626', fontWeight: 700, lineHeight: 1.3 }}>
                      ⚠️ यह URL स्लग पहले से "{dupPost.title || dupPost.slug}" में उपयोग हो रहा है — सेव करने पर यह अलग स्लग में बदल जाएगा या ऊपर "✨ English URL" दबाएं।
                    </span>
                  ) : null
                })()}
              </div>

              <div style={{ fontSize: '0.7rem', opacity: 0.78, wordBreak: 'break-all', lineHeight: 1.35 }}>
                लिंक:{' '}
                <a href={livePostUrl} target="_blank" rel="noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
                  swadhyay.in/{livePostUrl}
                </a>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700 }}>एडिटर मोड</span>
                <select
                  value={form.editorMode === 'html_css' ? 'html_css' : 'visual'}
                  onChange={async (e) => {
                    const nextMode = e.target.value
                    if (
                      nextMode === 'visual' &&
                      form.editorMode === 'html_css' &&
                      postNeedsUniversalFrame(form.content, form.customCss)
                    ) {
                      const ok = await adminConfirm(
                        'This post contains custom <style>, <script>, or interactive form tags. Switching to Visual Rich Text mode may strip those tags. Continue?',
                      )
                      if (!ok) return
                    }
                    updateForm((prev) => ({ ...prev, editorMode: nextMode }))
                  }}
                  style={{ padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.78rem' }}
                >
                  <option value="visual">विजुअल कैनवास (Rich Text)</option>
                  <option value="html_css">कोड स्टूडियो (HTML + CSS)</option>
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.interactiveTool)}
                  onChange={(event) =>
                    updateForm((prev) => ({ ...prev, interactiveTool: event.target.checked }))
                  }
                />
                <span>Interactive Tool (Isolated)</span>
              </label>

              <details open style={{ borderTop: '1px solid var(--border, #cbd5e1)', paddingTop: 6 }}>
                <summary style={{ fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', marginBottom: 6 }}>
                  श्रेणियाँ व टैग्स
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 130, overflowY: 'auto', marginBottom: 6 }}>
                  {mergedCategories.map((cat) => (
                    <label key={cat.slug} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.categories.includes(cat.slug)}
                        onChange={() => toggleCategory(cat.slug)}
                      />
                      <span>{cat.name}</span>
                    </label>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    id="post-tags"
                    type="text"
                    placeholder="टैग जोड़ें..."
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',') {
                        event.preventDefault()
                        addTagFromInput(tagInput.replace(/,$/, ''))
                      }
                    }}
                    style={{ flex: 1, minWidth: 0, padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.75rem' }}
                  />
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    onClick={() => addTagFromInput(tagInput)}
                  >
                    +
                  </button>
                </div>
                {form.tags.length > 0 ? (
                  <div className="cms-tag-cloud" style={{ marginTop: 6 }}>
                    {form.tags.map((tagName) => (
                      <span key={tagName} className="cms-tag-pill" style={{ fontSize: '0.7rem', padding: '2px 6px' }}>
                        <span>{tagName}</span>
                        <button type="button" onClick={() => removeTag(tagName)}>×</button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </details>

              <details style={{ borderTop: '1px solid var(--border, #cbd5e1)', paddingTop: 6 }}>
                <summary style={{ fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', marginBottom: 6 }}>
                  फीचर्ड इमेज व विवरण
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      id="post-thumb"
                      type="url"
                      placeholder="Image URL..."
                      value={form.featuredImage}
                      onChange={(event) =>
                        updateForm((prev) => ({ ...prev, featuredImage: event.target.value }))
                      }
                      style={{ flex: 1, minWidth: 0, padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.75rem' }}
                    />
                    <button
                      type="button"
                      className="adm-btn-secondary"
                      style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                      onClick={() => setMediaPickerTarget('featuredImage')}
                      title="Media Library"
                    >
                      <ImagePlus size={13} />
                    </button>
                  </div>
                  {form.featuredImage ? (
                    <img src={form.featuredImage} alt="" className="cms-thumb-preview" style={{ maxHeight: 80, objectFit: 'cover', borderRadius: 6 }} />
                  ) : null}
                  <textarea
                    id="post-excerpt"
                    rows={2}
                    placeholder="संक्षिप्त विवरण (Short Description)"
                    value={form.shortDescription}
                    onChange={(event) =>
                      updateForm((prev) => ({ ...prev, shortDescription: event.target.value }))
                    }
                    style={{ width: '100%', padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.75rem' }}
                  />
                </div>
              </details>

              <details style={{ borderTop: '1px solid var(--border, #cbd5e1)', paddingTop: 6 }}>
                <summary style={{ fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', marginBottom: 6 }}>
                  विजिबिलिटी व शेड्यूल
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.74rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => updateForm((p) => ({ ...p, featured: e.target.checked }))}
                    />
                    <span>फीचर्ड पोस्ट (Featured)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.commentsEnabled}
                      onChange={(e) => updateForm((p) => ({ ...p, commentsEnabled: e.target.checked }))}
                    />
                    <span>कमेंट्स अनुमति दें</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.showDate)}
                      onChange={(e) => updateForm((p) => ({ ...p, showDate: e.target.checked }))}
                    />
                    <span>दिनांक दिखाएं (Show Date)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.showTts !== false}
                      onChange={(e) => updateForm((p) => ({ ...p, showTts: e.target.checked }))}
                    />
                    <span>TTS स्पीकर दिखाएं</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.showAuthor)}
                      onChange={(e) => updateForm((p) => ({ ...p, showAuthor: e.target.checked }))}
                    />
                    <span>लेखक का नाम दिखाएं</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.hideFromDashboard)}
                      onChange={(e) =>
                        updateForm((p) => ({
                          ...p,
                          hideFromDashboard: e.target.checked,
                          visibility: e.target.checked ? 'hidden' : 'public',
                        }))
                      }
                    />
                    <span>डैसबोर्ड से छिपाएं</span>
                  </label>
                  <input
                    id="post-schedule"
                    type="datetime-local"
                    value={form.scheduledFor}
                    onChange={(e) => updateForm((p) => ({ ...p, scheduledFor: e.target.value }))}
                    style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.72rem' }}
                  />
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    disabled={saving}
                    onClick={() => handleSave('schedule')}
                    style={{ padding: '5px 8px', fontSize: '0.74rem', justifyContent: 'center' }}
                  >
                    <CalendarClock size={13} />
                    <span>शेड्यूल करें</span>
                  </button>
                </div>
              </details>

              <details style={{ borderTop: '1px solid var(--border, #cbd5e1)', paddingTop: 6 }}>
                <summary style={{ fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', marginBottom: 6 }}>
                  SEO व सोशल
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <input
                    id="post-seo-title"
                    type="text"
                    placeholder="SEO Title"
                    value={form.seoTitle}
                    onChange={(e) => updateForm((p) => ({ ...p, seoTitle: e.target.value }))}
                    style={{ padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.74rem' }}
                  />
                  <textarea
                    id="post-meta-desc"
                    rows={2}
                    placeholder={`Meta Description (${form.metaDescription.length}/160)`}
                    value={form.metaDescription}
                    onChange={(e) => updateForm((p) => ({ ...p, metaDescription: e.target.value }))}
                    style={{ padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.74rem' }}
                  />
                  <input
                    id="post-canonical"
                    type="url"
                    placeholder="Canonical URL"
                    value={form.canonicalUrl}
                    onChange={(e) => updateForm((p) => ({ ...p, canonicalUrl: e.target.value }))}
                    style={{ padding: '5px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.74rem' }}
                  />
                </div>
              </details>

              {editingPost.id ? (
                <button
                  type="button"
                  className="adm-btn-secondary"
                  onClick={openRevisions}
                  style={{ width: '100%', padding: '6px 8px', fontSize: '0.74rem', justifyContent: 'center' }}
                >
                  <History size={13} />
                  <span>Revisions</span>
                </button>
              ) : null}
            </aside>
          ) : null}

          {/* Center Main Window */}
          <div style={{ flex: '1 1 560px', minWidth: 0 }}>
            {revisionsOpen ? (
              <section className="admin-card" style={{ marginBottom: 12 }}>
                <div className="cms-card-head">
                  <h2>Revision History</h2>
                  <button
                    type="button"
                    className="admin-pill-link"
                    onClick={() => setRevisionsOpen(false)}
                  >
                    Close
                  </button>
                </div>
                {loadingRevisions ? (
                  <p className="cms-muted">Loading revisions…</p>
                ) : revisions.length === 0 ? (
                  <p className="cms-muted">No saved revisions yet.</p>
                ) : (
                  <ul className="admin-info-list">
                    {revisions.map((rev) => (
                      <li key={rev.id} className="admin-info-row">
                        <div>
                          <strong>{rev.title || 'Untitled'}</strong>
                          <div className="cms-subtext">
                            {rev.note || rev.status} · {rev.savedBy} · {formatDateTime(rev.savedAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="admin-pill-link"
                          onClick={() => restoreRevision(rev)}
                        >
                          <RotateCcw size={14} />
                          <span>Restore Version</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}

            {codeIssues.length > 0 && form.editorMode === 'html_css' ? (
              <div className="cms-validation-panel" role="status" style={{ marginBottom: 10 }}>
                <div className="cms-validation-head">
                  <AlertTriangle size={15} />
                  <strong>
                    Pre-Publish Validation ({codeIssues.length}{' '}
                    {codeIssues.length === 1 ? 'warning' : 'warnings'})
                  </strong>
                </div>
                <ul className="cms-validation-list">
                  {codeIssues.map((issue, idx) => (
                    <li key={idx} className={`is-${issue.level}`}>
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {form.editorMode === 'html_css' ? (
              <div className="cms-code-studio">
                <div className="cms-code-panes">
                  <div className="cms-code-box">
                    <div className="cms-code-box-head">
                      <label htmlFor="post-html-code">Post HTML</label>
                      <span>Structure, content, forms &amp; &lt;script&gt;</span>
                    </div>
                    <textarea
                      id="post-html-code"
                      className="cms-code-textarea"
                      spellCheck={false}
                      placeholder="<h2>Interactive Post</h2>&#10;<p>Write HTML, tables, forms, or &lt;script&gt;...</p>"
                      value={form.content}
                      onChange={(event) =>
                        updateForm((prev) => ({ ...prev, content: event.target.value }))
                      }
                    />
                  </div>

                  <div className="cms-code-box">
                    <div className="cms-code-box-head">
                      <label htmlFor="post-custom-css">Post Custom CSS</label>
                      <span>Scoped to this post only</span>
                    </div>
                    <textarea
                      id="post-custom-css"
                      className="cms-code-textarea is-css"
                      spellCheck={false}
                      placeholder=".my-card { padding: 16px; border-radius: 12px; background: #fff7ed; }"
                      value={form.customCss}
                      onChange={(event) =>
                        updateForm((prev) => ({ ...prev, customCss: event.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="cms-live-preview-pane">
                  <div className="cms-code-box-head">
                    <strong>Real-Time Live Preview</strong>
                    <span>Exact Universal Post Renderer output</span>
                  </div>
                  <div className="cms-live-preview-surface">
                    <UniversalPostRenderer
                      html={form.content}
                      customCss={form.customCss}
                      interactiveTool={Boolean(form.interactiveTool)}
                      title={form.title || 'Live Preview'}
                      minHeight={280}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 14 }}>
                  <RichTextEditor
                    ref={richEditorRef}
                    collapsible={false}
                    value={form.content}
                    onChange={(html) => updateForm((prev) => ({ ...prev, content: html }))}
                    onActivate={() => setActiveTargetLabel('मुख्य कैनवास')}
                    placeholder="यहाँ एम.एस. वर्ड की तरह कहीं भी कुछ भी टाइप करें..."
                  />
                </div>
                <InteractiveCardBuilder
                  ref={cardBuilderRef}
                  canvasMode
                  value={form.interactiveCard}
                  onChange={(val) => updateForm((prev) => ({ ...prev, interactiveCard: val }))}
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
                />
              </>
            )}
          </div>

          {/* Right Side Vertical Menu Grid */}
          {form.editorMode !== 'html_css' ? (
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
                  title={focusMode ? 'बायाँ पैनल वापस दिखाएं' : 'फुल विंडो'}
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
                    { value: 'quiz_container', label: 'क्विज कंटेनर (NCERT जैसा 3D)' },
                  ],
                  onSelect: (val) => getTargetEditor()?.insertTemplateContainer(val),
                },
                { label: 'लिंक ग्रुप', icon: Tags, onClick: () => getTargetEditor()?.insertQuickLinks() },
                { label: 'PDF कार्ड', icon: FileText, onClick: () => getTargetEditor()?.insertPdfCard() },
                { label: 'अलर्ट बॉक्स', icon: AlertTriangle, onClick: () => getTargetEditor()?.insertAlertBox() },
                { label: 'FAQ / अकॉर्डियन', icon: ListChecks, onClick: () => getTargetEditor()?.insertFaqBox() },
                { label: 'तिथियाँ / की-कार्ड', icon: CalendarClock, onClick: () => getTargetEditor()?.insertKeyInfoBox() },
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
                  disabled={saving}
                  onClick={() => handleSave('draft')}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', justifyContent: 'center' }}
                >
                  <Save size={14} />
                  <span>ड्राफ्ट सहेजें</span>
                </button>

                <button
                  type="button"
                  className="adm-btn-primary"
                  disabled={saving}
                  onClick={() => handleSave('publish')}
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
                  <span>
                    {saving
                      ? 'सेव हो रहा है...'
                      : editingPost.status === 'published'
                        ? 'अपडेट एवं प्रकाशित करें'
                        : 'सेव एवं प्रकाशित करें'}
                  </span>
                </button>

                {statusMessage ? (
                  <div
                    role="status"
                    style={{
                      padding: '7px 9px',
                      borderRadius: 8,
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      lineHeight: 1.35,
                      border: '1px solid #22c55e',
                      background: 'rgba(34, 197, 94, 0.12)',
                      color: '#15803d',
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

        {mediaPickerTarget ? (
          <div className="media-modal-backdrop" role="dialog" aria-modal="true">
            <div className="media-modal-card is-wide">
              <div className="admin-panel-head">
                <h2>
                  {mediaPickerTarget === 'socialImage'
                    ? 'Select Social Sharing Image'
                    : 'Select Featured Image'}
                </h2>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => setMediaPickerTarget(null)}
                  aria-label="Close media picker"
                >
                  <X size={16} />
                </button>
              </div>
              <MediaLibrary
                compact
                onSelectMedia={(item) => {
                  const targetField = mediaPickerTarget
                  updateForm((prev) => ({ ...prev, [targetField]: item.url }))
                  setMediaPickerTarget(null)
                }}
              />
            </div>
          </div>
        ) : null}

        {previewUserMode ? (
          <div className="media-modal-backdrop" role="dialog" aria-modal="true">
            <div
              className={
                previewUserMode === 'mobile'
                  ? 'media-modal-card blogger-preview-modal is-mobile'
                  : 'media-modal-card is-wide blogger-preview-modal'
              }
            >
              <div className="blogger-preview-header">
                <div>
                  <strong>Preview As User — End-User Post View</strong>
                  <span className="blogger-help-text">
                    https://swadhyay.in/post/{form.slug || toShortAsciiSlug(form.title, 'post')}
                  </span>
                </div>
                <div className="admin-quick-actions">
                  <button
                    type="button"
                    className={
                      previewUserMode === 'desktop'
                        ? 'admin-pill-link is-primary'
                        : 'admin-pill-link'
                    }
                    onClick={() => setPreviewUserMode('desktop')}
                  >
                    <Monitor size={14} />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    className={
                      previewUserMode === 'mobile'
                        ? 'admin-pill-link is-primary'
                        : 'admin-pill-link'
                    }
                    onClick={() => setPreviewUserMode('mobile')}
                  >
                    <Smartphone size={14} />
                    <span>Mobile</span>
                  </button>
                  <button
                    type="button"
                    className="admin-icon-btn"
                    onClick={() => setPreviewUserMode(null)}
                    aria-label="Close Preview As User"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
              <div className="blogger-preview-body">
                <article className="panel article-panel" style={{ boxShadow: 'none', border: 'none', padding: 0 }}>
                  <header className="article-head">
                    <h1>{form.title || 'Untitled Post'}</h1>
                    <p className="article-meta">
                      {form.showAuthor && form.author ? <span>{form.author}</span> : null}
                      {form.showDate !== false ? <span>Preview Mode</span> : null}
                    </p>
                  </header>
                  {form.featuredImage ? (
                    <img src={form.featuredImage} alt="" className="article-cover" />
                  ) : null}
                  <UniversalPostRenderer
                    html={form.content || '<p>No content written yet.</p>'}
                    customCss={form.customCss || ''}
                    interactiveTool={Boolean(form.interactiveTool)}
                    title={form.title || 'Preview As User'}
                    minHeight={300}
                  />
                </article>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <section className="admin-card pm-list-card">
        <div className="pm-compact-bars">
          <div className="pm-bar-row pm-bar-top">
            <div className="cms-status-tabs" role="tablist">
              {[
                ['all', `All (${tabCounts.all})`],
                ['published', `Published (${tabCounts.published})`],
                ['draft', `Drafts (${tabCounts.draft})`],
                ['scheduled', `Scheduled (${tabCounts.scheduled})`],
                ['trashed', `Trash (${tabCounts.trashed})`],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={statusTab === key}
                  className={statusTab === key ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
                  onClick={() => {
                    setStatusTab(key)
                    setSelectedIds([])
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="admin-quick-actions pm-top-actions">
              <button type="button" className="admin-pill-link" onClick={loadData} disabled={loading}>
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
              <button type="button" className="admin-pill-link is-primary" onClick={openNewPost}>
                <FilePlus2 size={14} />
                <span>New Post</span>
              </button>
            </div>
          </div>

          <div className="pm-bar-row pm-bar-filters">
            <label className="admin-search pm-search-input">
              <Search size={14} />
              <input
                type="search"
                placeholder="Search posts…"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <select
              className="rte-select pm-cat-select"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="">All Categories</option>
              {mergedCategories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedIds.length > 0 ? (
          <div className="cms-bulk-bar">
            <span>{selectedIds.length} selected</span>
            <div className="admin-quick-actions">
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => handleBulkAction('published')}
              >
                Publish
              </button>
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => handleBulkAction('draft')}
              >
                Move to Draft
              </button>
              {statusTab !== 'trashed' ? (
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => handleBulkAction('trashed')}
                >
                  Move to Trash
                </button>
              ) : (
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => handleBulkAction('delete')}
                >
                  Delete Permanently
                </button>
              )}
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => handleBulkVisibility(false)}
                title="चयनित पोस्ट्स को डैसबोर्ड पर दिखाएं"
              >
                डैसबोर्ड पर दिखाएं
              </button>
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => handleBulkVisibility(true)}
                title="चयनित पोस्ट्स को डैसबोर्ड से छिपाएं"
              >
                डैसबोर्ड से छिपाएं
              </button>
            </div>
          </div>
        ) : null}

        {filteredPosts.length === 0 ? (
          <p className="cms-muted">
            {loading
              ? 'Loading posts from Firestore…'
              : 'No posts match the current filter. Click "New Post" to publish your first article.'}
          </p>
        ) : (
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={
                        filteredPosts.length > 0 && selectedIds.length === filteredPosts.length
                      }
                      onChange={(event) =>
                        setSelectedIds(
                          event.target.checked ? filteredPosts.map((p) => p.id) : [],
                        )
                      }
                    />
                  </th>
                  <th>Title</th>
                  <th>Categories</th>
                  <th>विजिबिलिटी (Visibility)</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPosts.map((post) => {
                  const checked = selectedIds.includes(post.id)
                  const cats = Array.isArray(post.categories) ? post.categories : []
                  return (
                    <tr key={post.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Select ${post.title}`}
                          onChange={(event) =>
                            setSelectedIds((prev) =>
                              event.target.checked
                                ? [...prev, post.id]
                                : prev.filter((id) => id !== post.id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <strong>{post.title}</strong>
                        <div className="cms-subtext">
                          #/post/{post.slug}
                          {post.hasUnpublishedChanges ? ' · Unsaved draft edits' : ''}
                        </div>
                      </td>
                      <td>{cats.length ? cats.join(', ') : '—'}</td>
                      <td>
                        {(() => {
                          const isHidden = Boolean(
                            post.hideFromDashboard ||
                              post.visibility === 'hidden' ||
                              post.visibility === 'unlisted',
                          )
                          return (
                            <button
                              type="button"
                              className="admin-pill-link"
                              onClick={() => handleToggleVisibility(post)}
                              title={
                                isHidden
                                  ? 'यह पोस्ट डैसबोर्ड से छिपी है (हाइपरलिंक से एक्टिव है)। क्लिक करके डैसबोर्ड पर दिखाएं।'
                                  : 'यह पोस्ट डैसबोर्ड पर दिख रही है। क्लिक करके डैसबोर्ड से छिपाएं।'
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: '0.80rem',
                                padding: '4px 10px',
                                borderRadius: 999,
                                fontWeight: 700,
                                cursor: 'pointer',
                                background: isHidden ? '#fef3c7' : '#ecfdf5',
                                color: isHidden ? '#92400e' : '#047857',
                                border: `1px solid ${isHidden ? '#fde68a' : '#a7f3d0'}`,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {isHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                              <span>{isHidden ? 'डैसबोर्ड से छिपा' : 'डैसबोर्ड पर दिखे'}</span>
                            </button>
                          )
                        })()}
                      </td>
                      <td>
                        <span
                          className={
                            post.status === 'published'
                              ? 'cms-badge is-published'
                              : post.status === 'trashed'
                                ? 'cms-badge is-trashed'
                                : 'cms-badge'
                          }
                        >
                          {post.status || 'draft'}
                        </span>
                      </td>
                      <td>{formatDateTime(post.updatedAt || post.createdAt)}</td>
                      <td>
                        <div className="cms-row-actions">
                          <button
                            type="button"
                            className="admin-icon-btn"
                            onClick={() => openEditPost(post)}
                            title="Edit post"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            onClick={async () => {
                              await duplicatePost(post, user)
                              await loadData()
                            }}
                            title="Duplicate post"
                          >
                            <Copy size={15} />
                          </button>
                          {post.status === 'published' ? (
                            <a
                              href={`#/post/${post.slug}`}
                              className="admin-icon-btn"
                              title="View live post"
                            >
                              <ExternalLink size={15} />
                            </a>
                          ) : null}
                          {post.status === 'trashed' ? (
                            <>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={async () => {
                                  await restorePostFromTrash(post)
                                  await loadData()
                                }}
                                title="Restore post"
                              >
                                <RotateCcw size={15} />
                              </button>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={async () => {
                                  if (await adminConfirm(`Permanently delete "${post.title}"?`)) {
                                    await deletePostPermanently(post.id)
                                    await loadData()
                                  }
                                }}
                                title="Delete permanently"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="admin-icon-btn"
                              onClick={async () => {
                                await movePostToTrash(post)
                                await loadData()
                              }}
                              title="Move to trash"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
