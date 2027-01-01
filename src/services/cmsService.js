import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase.js'
import { slugify, toMillis, toShortAsciiSlug, translateTitleToEnglishSlug } from '../utils/slugify.js'
import {
  normalizeRtdbList,
  readR2CacheMeta,
  readWithRtdbFallback,
  subscribeRtdbNode,
  writeRtdbNode,
} from './rtdbHelper.js'
import { idbGet, idbSet } from '../utils/idbCache.js'
import { invalidatePostShareContextCache } from '../utils/postShareContext.js'

function ensureDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check your .env Firebase settings.')
  }
  return db
}

function normalizeStringArray(input) {
  if (!Array.isArray(input)) return []
  return [...new Set(input.map((item) => String(item || '').trim()).filter(Boolean))]
}

async function syncTagsToCollection(firestore, tagNames) {
  if (!tagNames.length) return
  await Promise.all(
    tagNames.map((name) => {
      const id = slugify(name, 'tag')
      return setDoc(
        doc(firestore, 'tags', id),
        {
          name,
          slug: id,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    }),
  )
}

async function recordPostRevision(firestore, postId, payload, user, note) {
  await addDoc(collection(firestore, 'posts', postId, 'revisions'), {
    title: payload.title || '',
    slug: payload.slug || '',
    content: payload.content || '',
    shortDescription: payload.shortDescription || '',
    status: payload.status || 'draft',
    savedBy: user?.displayName || user?.email || 'Admin',
    savedByUid: user?.uid || '',
    savedByEmail: user?.email || '',
    note: note || 'Saved revision',
    savedAt: serverTimestamp(),
  })
}

/* ========================= POSTS CRUD ========================= */

export async function listPosts() {
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, 'posts'))
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt))
}

const POSTS_RTDB_PATH = 'public_cache/published_posts'
const PAGES_RTDB_PATH = 'public_cache/published_pages'
const CATEGORIES_RTDB_PATH = 'public_cache/categories'

function sortPublishedPostsList(list) {
  return [...list].sort(
    (a, b) =>
      toMillis(b.publishedAt || b.updatedAt || b.createdAt) -
      toMillis(a.publishedAt || a.updatedAt || a.createdAt),
  )
}

async function fetchPublishedPostsFromFirestore() {
  if (!db) return []
  try {
    const q = query(collection(db, 'posts'), where('status', '==', 'published'))
    const snap = await getDocs(q)
    return sortPublishedPostsList(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  } catch (err) {
    console.error('Failed to list published posts:', err)
    return []
  }
}

async function syncPublishedPostsToRtdb() {
  const items = await fetchPublishedPostsFromFirestore()
  await writeRtdbNode(POSTS_RTDB_PATH, { items, updatedAtMs: Date.now() })
}

function normalizePostsRtdbPayload(raw) {
  if (!raw) return []
  const items = Array.isArray(raw?.items)
    ? raw.items
    : raw?.items && typeof raw.items === 'object'
      ? normalizeRtdbList(raw.items)
      : Array.isArray(raw)
        ? raw
        : []
  return sortPublishedPostsList(items)
}

export async function listPublishedPosts() {
  return readWithRtdbFallback({
    rtdbPath: POSTS_RTDB_PATH,
    firestoreFetcher: fetchPublishedPostsFromFirestore,
    normalizeRtdb: normalizePostsRtdbPayload,
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export function subscribePublishedPosts(onChange) {
  return subscribeRtdbNode({
    rtdbPath: POSTS_RTDB_PATH,
    firestoreFetcher: fetchPublishedPostsFromFirestore,
    normalizeRtdb: normalizePostsRtdbPayload,
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
    onData: onChange,
  })
}

export async function togglePostDashboardVisibility(postId, hideFromDashboard, user) {
  const firestore = ensureDb()
  const val = Boolean(hideFromDashboard)
  await updateDoc(doc(firestore, 'posts', postId), {
    hideFromDashboard: val,
    visibility: val ? 'hidden' : 'public',
    updatedAt: serverTimestamp(),
    ...(user ? { updatedBy: user.displayName || user.email || 'Admin' } : {}),
  })
  await syncPublishedPostsToRtdb()
}

export async function bulkUpdatePostsVisibility(postIds, hideFromDashboard, user) {
  const firestore = ensureDb()
  const val = Boolean(hideFromDashboard)
  const batch = writeBatch(firestore)
  for (const id of postIds) {
    batch.update(doc(firestore, 'posts', id), {
      hideFromDashboard: val,
      visibility: val ? 'hidden' : 'public',
      updatedAt: serverTimestamp(),
      ...(user ? { updatedBy: user.displayName || user.email || 'Admin' } : {}),
    })
  }
  await batch.commit()
  await syncPublishedPostsToRtdb()
}

export async function getPublishedPostBySlugOrId(slugOrId) {
  if (!db || !slugOrId) return null
  try {
    const needle = String(slugOrId).trim().toLowerCase()

    // 1. First query by exact slug
    const qSlug = query(
      collection(db, 'posts'),
      where('status', '==', 'published'),
      where('slug', '==', needle),
    )
    const snapSlug = await getDocs(qSlug)
    if (!snapSlug.empty) {
      const d = snapSlug.docs[0]
      return { id: d.id, ...d.data() }
    }

    // 2. Query direct doc by ID if provided
    try {
      const docRef = doc(db, 'posts', slugOrId)
      const directSnap = await getDoc(docRef)
      if (directSnap.exists() && directSnap.data().status === 'published') {
        return { id: directSnap.id, ...directSnap.data() }
      }
    } catch {
      /* ignore ID lookup error */
    }

    // 3. Fallback: match case-insensitively across published posts
    const allPublished = await listPublishedPosts()
    return (
      allPublished.find(
        (p) =>
          String(p.slug || '').trim().toLowerCase() === needle ||
          String(p.id || '').trim().toLowerCase() === needle,
      ) || null
    )
  } catch {
    return null
  }
}

export async function listPostRevisions(postId) {
  const firestore = ensureDb()
  if (!postId) return []
  const q = query(collection(firestore, 'posts', postId, 'revisions'), orderBy('savedAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

const VALID_CARD_STYLES = ['indigo', 'emerald', 'royal', 'ocean', 'sunset', 'amber', 'rose', 'purple', 'teal', 'slate']
const VALID_BTN_TONES = ['indigo', 'emerald', 'royal', 'ocean', 'sunset', 'amber', 'rose', 'purple', 'teal', 'slate', 'primary', 'success', 'secondary']
const VALID_BTN_STYLES = ['solid', 'outline', 'pill', 'glass', 'aurora']
const VALID_BTN_ICONS = ['none', 'download', 'external', 'file', 'check', 'book', 'calendar', 'sparkles', 'link']
const VALID_TBL_HEADER_BGS = ['indigo', 'emerald', 'amber', 'rose', 'slate']
const VALID_TBL_ALIGNS = ['left', 'center', 'right']
const VALID_TBL_SIZES = ['sm', 'md', 'lg']

function normalizeCardButtons(rawButtons) {
  if (!Array.isArray(rawButtons)) return []
  return rawButtons
    .map((b) => {
      if (b?.isBreak) {
        return {
          isBreak: true,
          label: String(b?.label || '').trim(),
          cardStyle: VALID_CARD_STYLES.includes(b?.cardStyle) ? b.cardStyle : 'emerald',
          showLine: b?.showLine !== false,
          thickness: Math.max(1, Math.min(16, Number(b?.thickness) || 2)),
          gapY: Math.max(0, Math.min(64, Number.isFinite(Number(b?.gapY)) ? Number(b.gapY) : 14)),
        }
      }
      if (b?.isHeading) {
        return {
          isHeading: true,
          headingType: b?.headingType === 'subtitle' ? 'subtitle' : 'title',
          label: String(b?.label || '').trim(),
        }
      }
      return {
        isBreak: false,
        isHeading: false,
        label: String(b?.label || '').trim(),
        url: String(b?.url || '').trim(),
        description: String(b?.description || '').trim(),
        tone: VALID_BTN_TONES.includes(b?.tone) ? b.tone : 'primary',
        styleVariant: VALID_BTN_STYLES.includes(b?.styleVariant) ? b.styleVariant : 'solid',
        icon: VALID_BTN_ICONS.includes(b?.icon) ? b.icon : 'external',
        shimmer: Boolean(b?.shimmer),
        liveDot: Boolean(b?.liveDot),
        liveBadge: Boolean(b?.liveBadge),
      }
    })
    .filter((b) => b.isBreak || (b.isHeading && b.label) || (b.label && b.url))
}

export function normalizeInteractiveCard(raw) {
  if (!raw || typeof raw !== 'object') {
    return { enabled: false, cardStyle: 'indigo', title: '', badge: '', subtitle: '', dates: [], buttons: [], tables: [] }
  }
  const dates = Array.isArray(raw.dates)
    ? raw.dates
        .map((d) => {
          if (d?.isBreak) {
            return {
              isBreak: true,
              label: String(d?.label || '').trim(),
              cardStyle: VALID_CARD_STYLES.includes(d?.cardStyle) ? d.cardStyle : 'indigo',
              showLine: d?.showLine !== false,
              thickness: Math.max(1, Math.min(16, Number(d?.thickness) || 2)),
              gapY: Math.max(0, Math.min(64, Number.isFinite(Number(d?.gapY)) ? Number(d.gapY) : 14)),
            }
          }
          const multi = Array.isArray(d?.dates)
            ? d.dates.map((x) => String(x || '').trim()).filter(Boolean)
            : []
          const single = String(d?.date || '').trim()
          const mergedDates = multi.length > 0 ? multi : single ? [single] : []
          return {
            isBreak: false,
            label: String(d?.label || '').trim(),
            date: mergedDates[0] || '',
            dates: Array.from(new Set(mergedDates)),
            note: String(d?.note || '').trim(),
          }
        })
        .filter((d) => d.isBreak || d.label || d.date || d.dates?.length > 0 || d.note)
    : []
  const buttons = normalizeCardButtons(raw.buttons)
  const tables = Array.isArray(raw.tables)
    ? raw.tables
        .map((t, idx) => {
          if (!t || typeof t !== 'object') return null
          const mode = t.mode === 'html' ? 'html' : 'grid'
          const rawHtml =
            mode === 'html'
              ? String(t.rawHtml || '')
                  .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
                  .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                  .replace(/javascript:/gi, '')
              : ''
          const headers = Array.isArray(t.headers)
            ? t.headers.map((h) => String(h ?? ''))
            : ['कॉलम 1', 'कॉलम 2']
          const colCount = Math.max(1, headers.length)
          const rows = Array.isArray(t.rows)
            ? t.rows.map((r) => {
                const rawCells = Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : []
                const arr = rawCells.map((c) => String(c ?? ''))
                while (arr.length < colCount) arr.push('')
                return { cells: arr.slice(0, colCount) }
              })
            : []
          const colWidths = Array.isArray(t.colWidths)
            ? t.colWidths.map((w) => String(w || '').trim().slice(0, 24))
            : []
          return {
            id: String(t.id || `tbl_${idx + 1}`).trim(),
            mode,
            rawHtml,
            colWidths,
            title: String(t.title || '').trim(),
            headers,
            rows,
            striped: t.striped !== false,
            bordered: t.bordered !== false,
            compact: Boolean(t.compact),
            align: VALID_TBL_ALIGNS.includes(t.align) ? t.align : 'left',
            headerBg: VALID_TBL_HEADER_BGS.includes(t.headerBg) ? t.headerBg : 'indigo',
            tableTheme: ['none', ...VALID_CARD_STYLES].includes(t.tableTheme) ? t.tableTheme : 'none',
            fontSize: VALID_TBL_SIZES.includes(t.fontSize) ? t.fontSize : 'md',
            wrapText: t.wrapText !== false,
            buttons: normalizeCardButtons(t.buttons).filter((b) => !b.isBreak && !b.isHeading),
          }
        })
        .filter(Boolean)
    : []
  return {
    enabled: Boolean(raw.enabled),
    cardStyle: VALID_CARD_STYLES.includes(raw.cardStyle) ? raw.cardStyle : 'indigo',
    title: String(raw.title || '').trim(),
    badge: String(raw.badge || '').trim(),
    subtitle: String(raw.subtitle || '').trim(),
    dates,
    buttons,
    tables,
  }
}

export async function savePost({ id, existingPost, data, user, mode = 'draft' }) {
  const firestore = ensureDb()
  const baseSlug = data.slug
    ? slugify(data.slug, 'post')
    : await translateTitleToEnglishSlug(data.title, 'post')
  let normalizedSlug = baseSlug
  try {
    const slugMatches = await getDocs(
      query(collection(firestore, 'posts'), where('slug', '==', normalizedSlug)),
    )
    const hasCollision = slugMatches.docs.some((d) => d.id !== id)
    if (hasCollision) {
      const allSnap = await getDocs(collection(firestore, 'posts'))
      const taken = new Set(
        allSnap.docs
          .filter((d) => d.id !== id)
          .map((d) => String(d.data()?.slug || '').trim().toLowerCase())
          .filter(Boolean),
      )
      let suffix = 2
      while (taken.has(`${baseSlug}-${suffix}`.toLowerCase())) {
        suffix += 1
      }
      normalizedSlug = `${baseSlug}-${suffix}`
    }
  } catch (err) {
    console.warn('[cmsService] Slug uniqueness check warning:', err)
  }
  const categories = normalizeStringArray(data.categories)
  const tags = normalizeStringArray(data.tags)
  const authorName = (data.author || user?.displayName || user?.email || 'Admin').trim()

  const contentPayload = {
    title: (data.title || '').trim() || 'Untitled Post',
    slug: normalizedSlug,
    content: data.content || '',
    customCss: data.customCss || '',
    editorMode: data.editorMode || 'visual',
    interactiveTool: Boolean(data.interactiveTool),
    interactiveCard: normalizeInteractiveCard(data.interactiveCard),
    shortDescription: (data.shortDescription || '').trim(),
    featuredImage: (data.featuredImage || '').trim(),
    categories,
    category: categories[0] || '',
    tags,
    author: authorName,
    showAuthor: Boolean(data.showAuthor),
    showDate: Boolean(data.showDate),
    showTts: data.showTts !== false,
    authorUid: existingPost?.authorUid || user?.uid || '',
    seoTitle: (data.seoTitle || '').trim(),
    metaDescription: (data.metaDescription || '').trim(),
    ogImage: (data.ogImage || '').trim(),
    canonicalUrl: (data.canonicalUrl || '').trim(),
    socialImage: (data.socialImage || '').trim(),
    commentsEnabled: data.commentsEnabled !== false,
    featured: Boolean(data.featured),
    scheduledFor: data.scheduledFor || '',
    hideFromDashboard: Boolean(data.hideFromDashboard || data.visibility === 'hidden' || data.visibility === 'unlisted'),
    visibility: (data.hideFromDashboard || data.visibility === 'hidden' || data.visibility === 'unlisted') ? 'hidden' : 'public',
  }

  const isCurrentlyPublished = existingPost?.status === 'published'

  // CRITICAL: Autosave or saving draft edits on a published post must NOT overwrite the live published version.
  if (id && isCurrentlyPublished && (mode === 'autosave' || mode === 'draft')) {
    const postRef = doc(firestore, 'posts', id)
    await updateDoc(postRef, {
      draftSnapshot: {
        ...contentPayload,
        savedAt: new Date().toISOString(),
        savedBy: user?.email || authorName,
      },
      hasUnpublishedChanges: true,
      lastAutosavedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    if (mode === 'draft') {
      void recordPostRevision(
        firestore,
        id,
        { ...contentPayload, status: 'published-draft' },
        user,
        'Saved unpublished draft edits',
      ).catch((err) => console.warn('[cmsService] Background revision save warning:', err))
    }
    return {
      id,
      slug: normalizedSlug,
      savedToDraftBuffer: true,
      status: existingPost?.status || 'published',
      contentPayload,
    }
  }

  const nextStatus =
    mode === 'publish'
      ? 'published'
      : mode === 'schedule'
        ? 'scheduled'
        : existingPost?.status === 'scheduled' && mode === 'autosave'
          ? 'scheduled'
          : 'draft'

  const writePayload = {
    ...contentPayload,
    status: nextStatus,
    hasUnpublishedChanges: false,
    draftSnapshot: null,
    updatedAt: serverTimestamp(),
    ...(mode === 'autosave' ? { lastAutosavedAt: serverTimestamp() } : {}),
  }

  if (nextStatus === 'published') {
    writePayload.publishedAt = existingPost?.publishedAt || serverTimestamp()
  }

  let savedId = id
  if (id) {
    await updateDoc(doc(firestore, 'posts', id), writePayload)
  } else {
    const created = await addDoc(collection(firestore, 'posts'), {
      ...writePayload,
      createdAt: serverTimestamp(),
      views: 0,
    })
    savedId = created.id
  }

  if (mode !== 'autosave') {
    invalidatePostShareContextCache()
    void syncPublishedPostsToRtdb().catch((err) =>
      console.warn('[cmsService] Background R2 posts sync warning:', err),
    )
    void Promise.all([
      syncTagsToCollection(firestore, tags),
      recordPostRevision(
        firestore,
        savedId,
        { ...contentPayload, status: nextStatus },
        user,
        nextStatus === 'published'
          ? 'Published post'
          : nextStatus === 'scheduled'
            ? 'Scheduled post'
            : 'Saved draft',
      ),
    ]).catch((err) => console.warn('[cmsService] Background tag/revision sync warning:', err))
  }

  return {
    id: savedId,
    slug: normalizedSlug,
    savedToDraftBuffer: false,
    status: nextStatus,
    contentPayload,
  }
}

export async function discardPostDraftBuffer(postId) {
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'posts', postId), {
    draftSnapshot: null,
    hasUnpublishedChanges: false,
    updatedAt: serverTimestamp(),
  })
}

export async function movePostToTrash(post) {
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'posts', post.id), {
    previousStatus: post.status || 'draft',
    status: 'trashed',
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  void syncPublishedPostsToRtdb()
}

export async function restorePostFromTrash(post) {
  const firestore = ensureDb()
  const restoredStatus =
    post.previousStatus && post.previousStatus !== 'trashed' ? post.previousStatus : 'draft'
  await updateDoc(doc(firestore, 'posts', post.id), {
    status: restoredStatus,
    deletedAt: null,
    updatedAt: serverTimestamp(),
  })
  void syncPublishedPostsToRtdb()
}

export async function deletePostPermanently(postId) {
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, 'posts', postId))
  void syncPublishedPostsToRtdb()
}

export async function duplicatePost(post, user) {
  const firestore = ensureDb()
  const nextTitle = `${post.title || 'Untitled'} (Copy)`
  const nextSlug = slugify(`${post.slug || post.title}-copy-${Date.now().toString(36).slice(-4)}`)
  const created = await addDoc(collection(firestore, 'posts'), {
    title: nextTitle,
    slug: nextSlug,
    content: post.content || '',
    shortDescription: post.shortDescription || '',
    featuredImage: post.featuredImage || '',
    categories: normalizeStringArray(post.categories),
    category: post.category || '',
    tags: normalizeStringArray(post.tags),
    author: user?.displayName || user?.email || post.author || 'Admin',
    authorUid: user?.uid || post.authorUid || '',
    seoTitle: post.seoTitle || '',
    metaDescription: post.metaDescription || '',
    canonicalUrl: '',
    socialImage: post.socialImage || '',
    commentsEnabled: post.commentsEnabled !== false,
    featured: false,
    status: 'draft',
    hasUnpublishedChanges: false,
    draftSnapshot: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    views: 0,
  })
  return created.id
}

export async function bulkUpdatePostsStatus(postIds, status) {
  const firestore = ensureDb()
  if (!postIds.length) return
  const batch = writeBatch(firestore)
  for (const postId of postIds) {
    batch.update(doc(firestore, 'posts', postId), {
      status,
      updatedAt: serverTimestamp(),
      ...(status === 'published' ? { publishedAt: serverTimestamp() } : {}),
      ...(status === 'trashed' ? { deletedAt: serverTimestamp() } : {}),
    })
  }
  await batch.commit()
  void syncPublishedPostsToRtdb()
}

export async function bulkDeletePosts(postIds) {
  const firestore = ensureDb()
  if (!postIds.length) return
  const batch = writeBatch(firestore)
  for (const postId of postIds) {
    batch.delete(doc(firestore, 'posts', postId))
  }
  await batch.commit()
  void syncPublishedPostsToRtdb()
}

/* ========================= PAGES CRUD ========================= */

function hydratePageDoc(raw) {
  if (!raw || typeof raw !== 'object') return raw
  let pageMenus = raw.pageMenus
  if (typeof raw.pageMenusJson === 'string' && raw.pageMenusJson.trim()) {
    try {
      const parsed = JSON.parse(raw.pageMenusJson)
      if (Array.isArray(parsed)) pageMenus = parsed
    } catch {}
  }
  return {
    ...raw,
    pageMenus: Array.isArray(pageMenus) ? pageMenus : [],
  }
}

const EXTERNAL_PAGE_MENUS_CHAR_THRESHOLD = 24000
const EXTERNAL_PAGE_MENUS_CHUNK_CHARS = 2000000

function buildExternalPageMenusPayload(menusJson) {
  if (menusJson.length <= EXTERNAL_PAGE_MENUS_CHUNK_CHARS) {
    return { json: menusJson, updatedAtMs: Date.now() }
  }
  const chunks = []
  for (let i = 0; i < menusJson.length; i += EXTERNAL_PAGE_MENUS_CHUNK_CHARS) {
    chunks.push(menusJson.slice(i, i + EXTERNAL_PAGE_MENUS_CHUNK_CHARS))
  }
  return { chunks, updatedAtMs: Date.now() }
}

function parseExternalPageMenusPayload(val) {
  if (!val || typeof val !== 'object') return null
  if (Array.isArray(val.menus)) return val.menus
  let rawJson = ''
  if (Array.isArray(val.chunks) && val.chunks.length > 0) {
    rawJson = val.chunks.map((c) => (typeof c === 'string' ? c : '')).join('')
  } else if (typeof val.json === 'string' && val.json.trim()) {
    rawJson = val.json
  }
  if (!rawJson.trim()) return null
  const parsed = JSON.parse(rawJson)
  return Array.isArray(parsed) ? parsed : null
}

export async function loadExternalPageMenus(pageId) {
  if (!pageId) return []
  const rtdbPath = `public_cache/page_menus_${pageId}`
  const idbKey = `swadhyay_page_menus_${pageId}`
  try {
    const idbRecord = await idbGet(idbKey)
    if (idbRecord && Array.isArray(idbRecord.menus) && idbRecord.menus.length > 0) {
      const meta = await readR2CacheMeta(rtdbPath)
      if (
        (meta === null && typeof navigator !== 'undefined' && navigator.onLine === false) ||
        (meta?.exists && Number(meta.updatedAtMs || 0) === Number(idbRecord.updatedAtMs || 0))
      ) {
        return idbRecord.menus
      }
    }
    const val = await readWithRtdbFallback({
      rtdbPath,
      firestoreFetcher: async () => null,
      normalizeRtdb: (raw) => raw,
      seedOnMiss: false,
    })
    const parsed = parseExternalPageMenusPayload(val)
    const menus = Array.isArray(parsed) ? parsed : []
    if (menus.length > 0) {
      void idbSet(idbKey, {
        updatedAtMs: Number(val?.updatedAtMs || Date.now()),
        menus,
      })
    }
    return menus
  } catch {
    return []
  }
}

async function hydrateExternalPageMenus(docsList) {
  if (!Array.isArray(docsList) || docsList.length === 0) return docsList
  return Promise.all(
    docsList.map(async (item) => {
      if (!item || item.pageMenusExternal !== 'rtdb' || (Array.isArray(item.pageMenus) && item.pageMenus.length > 0)) {
        return item
      }
      const parsed = await loadExternalPageMenus(item.id)
      if (parsed.length > 0) return { ...item, pageMenus: parsed }
      return item
    }),
  )
}

export async function listPages({ hydrateMenus = true } = {}) {
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, 'pages'))
  const docsList = snap.docs
    .map((d) => hydratePageDoc({ id: d.id, ...d.data() }))
    .sort((a, b) => toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt))
  return hydrateMenus ? hydrateExternalPageMenus(docsList) : docsList
}

function sortPublishedPagesList(list) {
  return [...list].sort((a, b) => {
    const orderDiff = (Number(a.order) || 0) - (Number(b.order) || 0)
    if (orderDiff !== 0) return orderDiff
    return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
  })
}

function stripExternalMenusForIndex(items) {
  if (!Array.isArray(items)) return []
  return items.map((item) =>
    item && item.pageMenusExternal === 'rtdb' ? { ...item, pageMenus: [] } : item,
  )
}

async function fetchPublishedPagesFromFirestore() {
  if (!db) return []
  try {
    const q = query(collection(db, 'pages'), where('status', '==', 'published'))
    const snap = await getDocs(q)
    const docsList = snap.docs.map((d) => hydratePageDoc({ id: d.id, ...d.data() }))
    return sortPublishedPagesList(stripExternalMenusForIndex(docsList))
  } catch {
    return []
  }
}

async function syncPublishedPagesToRtdb() {
  const rawItems = await fetchPublishedPagesFromFirestore()
  const items = await Promise.all(
    rawItems.map(async (item) => {
      if (!item || item.pageMenusExternal === 'rtdb') return item
      const menus = Array.isArray(item.pageMenus) ? item.pageMenus : []
      if (menus.length === 0) return item
      const menusJson = JSON.stringify(menus)
      if (menusJson.length <= EXTERNAL_PAGE_MENUS_CHAR_THRESHOLD) return item
      const ok = await writeRtdbNode(
        `public_cache/page_menus_${item.id}`,
        buildExternalPageMenusPayload(menusJson),
      ).catch(() => false)
      if (ok) {
        return { ...item, pageMenus: [], pageMenusJson: '', pageMenusExternal: 'rtdb' }
      }
      return item
    }),
  )
  await writeRtdbNode(PAGES_RTDB_PATH, { items: stripExternalMenusForIndex(items), updatedAtMs: Date.now() })
}

function normalizePagesRtdbPayload(raw) {
  if (!raw) return []
  const items = Array.isArray(raw?.items)
    ? raw.items
    : raw?.items && typeof raw.items === 'object'
      ? normalizeRtdbList(raw.items)
      : Array.isArray(raw)
        ? raw
        : []
  return sortPublishedPagesList(items.map((item) => hydratePageDoc(item)))
}

export async function listPublishedPages() {
  return readWithRtdbFallback({
    rtdbPath: PAGES_RTDB_PATH,
    firestoreFetcher: fetchPublishedPagesFromFirestore,
    normalizeRtdb: normalizePagesRtdbPayload,
    toRtdbPayload: (items) => ({ items: stripExternalMenusForIndex(items), updatedAtMs: Date.now() }),
  })
}

export function subscribePublishedPages(onChange) {
  return subscribeRtdbNode({
    rtdbPath: PAGES_RTDB_PATH,
    firestoreFetcher: fetchPublishedPagesFromFirestore,
    normalizeRtdb: normalizePagesRtdbPayload,
    toRtdbPayload: (items) => ({ items: stripExternalMenusForIndex(items), updatedAtMs: Date.now() }),
    onData: onChange,
  })
}

function normalizePageSubmenus(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((sub, idx) => {
      if (!sub || typeof sub !== 'object') return null
      const labelEn = String(sub.labelEn || sub.label || '').trim()
      const labelHi = String(sub.labelHi || '').trim()
      if (!labelEn && !labelHi) return null
      return {
        id: String(sub.id || `psm_${idx + 1}`).trim(),
        labelEn: labelEn || labelHi,
        labelHi: labelHi || labelEn,
        url: String(sub.url || '').trim(),
        content: String(sub.content || ''),
        interactiveCard: normalizeInteractiveCard(sub.interactiveCard),
        order: Number.isFinite(Number(sub.order)) ? Number(sub.order) : (idx + 1) * 10,
      }
    })
    .filter(Boolean)
}

export function normalizePageMenus(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((menu, idx) => {
      if (!menu || typeof menu !== 'object') return null
      const labelEn = String(menu.labelEn || menu.label || '').trim()
      const labelHi = String(menu.labelHi || '').trim()
      if (!labelEn && !labelHi) return null
      return {
        id: String(menu.id || `pm_${idx + 1}`).trim(),
        labelEn: labelEn || labelHi,
        labelHi: labelHi || labelEn,
        url: String(menu.url || '').trim(),
        content: String(menu.content || ''),
        interactiveCard: normalizeInteractiveCard(menu.interactiveCard),
        order: Number.isFinite(Number(menu.order)) ? Number(menu.order) : (idx + 1) * 10,
        submenus: normalizePageSubmenus(menu.submenus),
      }
    })
    .filter(Boolean)
}

function sanitizeForFirestore(val) {
  if (val === undefined) return null
  if (val === null || typeof val !== 'object') return val
  if (val instanceof Date) return val
  // Preserve Firestore FieldValue / Timestamp / non-plain objects
  const proto = Object.getPrototypeOf(val)
  if (Array.isArray(val)) {
    return val.map((item) =>
      Array.isArray(item)
        ? { cells: sanitizeForFirestore(item) }
        : sanitizeForFirestore(item),
    )
  }
  if (proto !== Object.prototype && proto !== null) return val
  const out = {}
  for (const [k, v] of Object.entries(val)) {
    if (v !== undefined) out[k] = sanitizeForFirestore(v)
  }
  return out
}

export async function savePage({ id, existingPage, data, user, status = 'draft' }) {
  const firestore = ensureDb()
  const normalizedSlug = slugify(data.slug || data.title, 'page')
  const normalizedMenus = normalizePageMenus(data.pageMenus)
  const menusJson = JSON.stringify(normalizedMenus)
  const useExternalCache = menusJson.length > EXTERNAL_PAGE_MENUS_CHAR_THRESHOLD
  const payload = sanitizeForFirestore({
    title: (data.title || '').trim() || 'Untitled Page',
    slug: normalizedSlug,
    content: data.content || '',
    interactiveCard: normalizeInteractiveCard(data.interactiveCard),
    pageMenus: [],
    pageMenusJson: useExternalCache ? '' : menusJson,
    pageMenusExternal: useExternalCache ? 'rtdb' : '',
    defaultPageMenuId: String(data.defaultPageMenuId || '').trim(),
    defaultPageSubmenuId: String(data.defaultPageSubmenuId || '').trim(),
    showMainContent: data.showMainContent !== false,
    showMainContentAbove:
      data.showMainContentAbove !== undefined
        ? data.showMainContentAbove !== false
        : data.showMainContent !== false,
    seoTitle: (data.seoTitle || '').trim(),
    metaDescription: (data.metaDescription || '').trim(),
    ogImage: (data.ogImage || '').trim(),
    canonicalUrl: (data.canonicalUrl || '').trim(),
    allowComments: data.allowComments || 'allow',
    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
    showInFooter: data.showInFooter !== false,
    status,
    author: user?.displayName || user?.email || existingPage?.author || 'Admin',
    authorUid: existingPage?.authorUid || user?.uid || '',
    updatedAt: serverTimestamp(),
  })
  if (status === 'published') {
    payload.publishedAt = existingPage?.publishedAt || serverTimestamp()
  }

  const externalMenuPayload = useExternalCache ? buildExternalPageMenusPayload(menusJson) : null

  let targetId = id
  if (targetId) {
    if (useExternalCache) {
      const [savedExternal] = await Promise.all([
        writeRtdbNode(`public_cache/page_menus_${targetId}`, externalMenuPayload),
        updateDoc(doc(firestore, 'pages', targetId), payload),
      ])
      if (!savedExternal) {
        throw new Error('पेज मेन्यू डेटा सेव करने में त्रुटि हुई। कृपया पुनः प्रयास करें।')
      }
      void idbSet(`swadhyay_page_menus_${targetId}`, {
        updatedAtMs: externalMenuPayload.updatedAtMs,
        menus: normalizedMenus,
      })
    } else {
      await updateDoc(doc(firestore, 'pages', targetId), payload)
    }
  } else {
    const created = await addDoc(collection(firestore, 'pages'), {
      ...payload,
      createdAt: serverTimestamp(),
    })
    targetId = created.id
    if (useExternalCache) {
      const savedExternal = await writeRtdbNode(
        `public_cache/page_menus_${targetId}`,
        externalMenuPayload,
      )
      if (!savedExternal) {
        throw new Error('पेज मेन्यू डेटा सेव करने में त्रुटि हुई। कृपया पुनः प्रयास करें।')
      }
      void idbSet(`swadhyay_page_menus_${targetId}`, {
        updatedAtMs: externalMenuPayload.updatedAtMs,
        menus: normalizedMenus,
      })
    }
  }
  invalidatePostShareContextCache()
  void syncPublishedPagesToRtdb()
  return { id: targetId, slug: normalizedSlug }
}

export async function togglePagePublish(page) {
  const firestore = ensureDb()
  const nextStatus = page.status === 'published' ? 'draft' : 'published'
  await updateDoc(doc(firestore, 'pages', page.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
    ...(nextStatus === 'published' && !page.publishedAt ? { publishedAt: serverTimestamp() } : {}),
  })
  void syncPublishedPagesToRtdb()
}

export async function deletePage(pageId) {
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, 'pages', pageId))
  void syncPublishedPagesToRtdb()
}

/* ========================= CATEGORIES & TAGS CRUD ========================= */

export const DEFAULT_STUDY_CATEGORIES = [
  {
    name: 'History',
    slug: 'history',
    icon: 'landmark',
    tone: 'amber',
    order: 10,
    showOnPublic: true,
    description: 'Ancient, Medieval, and Modern History',
  },
  {
    name: 'Geography',
    slug: 'geography',
    icon: 'globe',
    tone: 'teal',
    order: 20,
    showOnPublic: true,
    description: 'Physical, Indian, and World Geography',
  },
  {
    name: 'Civics',
    slug: 'civics',
    icon: 'book',
    tone: 'blue',
    order: 30,
    showOnPublic: true,
    description: 'Civics, Polity & Constitution',
  },
  {
    name: 'GK',
    slug: 'gk',
    icon: 'bulb',
    tone: 'violet',
    order: 40,
    showOnPublic: true,
    description: 'General Knowledge & Static GK',
  },
]

export async function seedDefaultCategories() {
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, 'categories'))
  const existingSlugs = new Set(snap.docs.map((d) => d.data().slug))
  const batch = writeBatch(firestore)
  let count = 0

  for (const item of DEFAULT_STUDY_CATEGORIES) {
    if (!existingSlugs.has(item.slug)) {
      const ref = doc(collection(firestore, 'categories'))
      batch.set(ref, {
        ...item,
        parentId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      count++
    }
  }

  if (count > 0) {
    await batch.commit()
  }
  return listCategories()
}

export async function reorderCategories(orderedCategories) {
  const firestore = ensureDb()
  const batch = writeBatch(firestore)
  orderedCategories.forEach((cat, index) => {
    if (cat.id) {
      batch.update(doc(firestore, 'categories', cat.id), {
        order: (index + 1) * 10,
        updatedAt: serverTimestamp(),
      })
    }
  })
  await batch.commit()
}

function sortCategoriesList(list) {
  return [...list].sort((a, b) => {
    const orderDiff = (Number(a.order) || 0) - (Number(b.order) || 0)
    if (orderDiff !== 0) return orderDiff
    return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
  })
}

async function fetchCategoriesFromFirestore() {
  if (!db) return []
  try {
    const snap = await getDocs(collection(db, 'categories'))
    return sortCategoriesList(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  } catch {
    return []
  }
}

async function syncCategoriesToRtdb() {
  const items = await fetchCategoriesFromFirestore()
  await writeRtdbNode(CATEGORIES_RTDB_PATH, { items, updatedAtMs: Date.now() })
}

function normalizeCategoriesRtdbPayload(raw) {
  if (!raw) return []
  const items = Array.isArray(raw?.items)
    ? raw.items
    : raw?.items && typeof raw.items === 'object'
      ? normalizeRtdbList(raw.items)
      : Array.isArray(raw)
        ? raw
        : []
  return sortCategoriesList(items)
}

export async function listCategories() {
  return readWithRtdbFallback({
    rtdbPath: CATEGORIES_RTDB_PATH,
    firestoreFetcher: fetchCategoriesFromFirestore,
    normalizeRtdb: normalizeCategoriesRtdbPayload,
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export async function saveCategory({ id, data }) {
  const firestore = ensureDb()
  const normalizedSlug = slugify(data.slug || data.name, 'category')
  const customTargetUrl = (data.targetUrl || data.url || '').trim()
  const payload = {
    name: (data.name || '').trim() || 'Untitled Category',
    slug: normalizedSlug,
    targetUrl: customTargetUrl,
    url: customTargetUrl,
    description: (data.description || '').trim(),
    icon: (data.icon || 'book').trim(),
    tone: (data.tone || 'navy').trim(),
    parentId: (data.parentId || '').trim(),
    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
    showOnPublic: data.showOnPublic !== false,
    updatedAt: serverTimestamp(),
  }

  if (id) {
    await updateDoc(doc(firestore, 'categories', id), payload)
    void syncCategoriesToRtdb()
    return id
  }
  const created = await addDoc(collection(firestore, 'categories'), {
    ...payload,
    createdAt: serverTimestamp(),
  })
  void syncCategoriesToRtdb()
  return created.id
}

export async function deleteCategory(categoryId) {
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, 'categories', categoryId))
  void syncCategoriesToRtdb()
}

export async function listTags() {
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, 'tags'))
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
}

export async function saveTag(name) {
  const firestore = ensureDb()
  const trimmed = String(name || '').trim()
  if (!trimmed) return null
  const id = slugify(trimmed, 'tag')
  await setDoc(
    doc(firestore, 'tags', id),
    {
      name: trimmed,
      slug: id,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
  return id
}

export async function deleteTag(tagId) {
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, 'tags', tagId))
}
