import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../firebase.js'
import { WORKER_API_URL } from '../config/constants.js'
import { toMillis } from '../utils/slugify.js'
import { normalizeRtdbList, readWithRtdbFallback, writeRtdbNode } from './rtdbHelper.js'

async function getAdminAuthHeaders() {
  const token = await auth?.currentUser?.getIdToken().catch(() => null)
  if (!token) throw new Error('Admin authentication required.')
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  }
}

async function callAdminCommentsAction(payload) {
  const headers = await getAdminAuthHeaders()
  const res = await fetch(`${WORKER_API_URL}/api/admin/comments/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error || 'Failed to update comments')
  }
  return await res.json()
}

const SETTINGS_COLLECTION = 'website_settings'
const SETTINGS_DOC_ID = 'comments'
const COMMENT_SETTINGS_RTDB_PATH = 'settings/comments'

export const DEFAULT_SPAM_KEYWORDS = [
  'casino',
  'viagra',
  'crypto',
  'lottery',
  'loan',
  'porn',
  'betting',
  'free money',
]

export const DEFAULT_COMMENT_SETTINGS = {
  commentsEnabledGlobally: true,
  requireApproval: true,
  allowGuestComments: false,
  spamProtectionEnabled: true,
  spamKeywords: DEFAULT_SPAM_KEYWORDS,
  allowUserEditing: false,
}

function ensureDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check your .env Firebase settings.')
  }
  return db
}

export function normalizeCommentStatus(status) {
  if (status === 'approved' || status === 'published') return 'published'
  if (status === 'rejected') return 'rejected'
  if (status === 'spam') return 'spam'
  return 'pending'
}

function normalizeCommentDoc(docSnap) {
  const data = docSnap.data() || {}
  return {
    id: docSnap.id,
    ...data,
    status: normalizeCommentStatus(data.status),
    flagged: Boolean(data.flagged),
    isNew: data.isNew !== false && normalizeCommentStatus(data.status) === 'pending',
    adminReply: data.adminReply && data.adminReply.text ? data.adminReply : null,
    parentId: String(data.parentId || '').trim(),
  }
}

export function detectSpam(content, settings = DEFAULT_COMMENT_SETTINGS) {
  if (!settings?.spamProtectionEnabled) return false
  const text = String(content || '').toLowerCase()
  const keywords = Array.isArray(settings.spamKeywords)
    ? settings.spamKeywords
    : DEFAULT_SPAM_KEYWORDS

  if (keywords.some((kw) => kw && text.includes(String(kw).toLowerCase().trim()))) {
    return true
  }

  // Flag comments with multiple URLs or suspicious link shorteners
  const urlMatches = text.match(/https?:\/\/|www\./g) || []
  if (urlMatches.length >= 2) return true
  if (/bit\.ly|tinyurl\.com|t\.me\//i.test(text)) return true

  return false
}

function normalizeCommentSettings(data = {}) {
  const kwList = Array.isArray(data.spamKeywords)
    ? data.spamKeywords
    : data.spamKeywords && typeof data.spamKeywords === 'object'
      ? normalizeRtdbList(data.spamKeywords)
      : null
  return {
    commentsEnabledGlobally: data.commentsEnabledGlobally !== false,
    requireApproval: data.requireApproval !== false,
    allowGuestComments: Boolean(data.allowGuestComments),
    spamProtectionEnabled: data.spamProtectionEnabled !== false,
    spamKeywords: kwList && kwList.length > 0 ? kwList : DEFAULT_SPAM_KEYWORDS,
    allowUserEditing: false,
  }
}

export async function getCommentSettings() {
  try {
    return await readWithRtdbFallback({
      rtdbPath: COMMENT_SETTINGS_RTDB_PATH,
      normalizeRtdb: normalizeCommentSettings,
      firestoreFetcher: async () => {
        if (!db) return { ...DEFAULT_COMMENT_SETTINGS }
        const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID))
        if (!snap.exists()) return { ...DEFAULT_COMMENT_SETTINGS }
        return normalizeCommentSettings(snap.data() || {})
      },
    })
  } catch {
    return { ...DEFAULT_COMMENT_SETTINGS }
  }
}

export async function saveCommentSettings(settings, user) {
  const firestore = ensureDb()
  const keywords = Array.isArray(settings.spamKeywords)
    ? settings.spamKeywords.map((k) => String(k || '').trim()).filter(Boolean)
    : DEFAULT_SPAM_KEYWORDS

  const payload = {
    commentsEnabledGlobally: settings.commentsEnabledGlobally !== false,
    requireApproval: settings.requireApproval !== false,
    allowGuestComments: Boolean(settings.allowGuestComments),
    spamProtectionEnabled: settings.spamProtectionEnabled !== false,
    spamKeywords: keywords,
    allowUserEditing: false,
    updatedAt: serverTimestamp(),
    updatedBy: user?.email || user?.displayName || 'Admin',
  }

  await setDoc(doc(firestore, SETTINGS_COLLECTION, SETTINGS_DOC_ID), payload, { merge: true })
  await writeRtdbNode(COMMENT_SETTINGS_RTDB_PATH, {
    ...payload,
    updatedAt: undefined,
    updatedAtMs: Date.now(),
  })
  return payload
}

export async function listAllComments() {
  if (WORKER_API_URL && auth?.currentUser) {
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch(`${WORKER_API_URL}/api/admin/comments`, {
        headers,
        cache: 'no-store',
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && Array.isArray(data.items)) {
          return data.items
        }
      }
    } catch {}
  }
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, 'comments'))
  return snap.docs
    .map(normalizeCommentDoc)
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
}

export function subscribePendingComments(onUpdate) {
  if (WORKER_API_URL && auth?.currentUser) {
    listAllComments()
      .then((list) => onUpdate(list.filter((c) => c.status === 'pending')))
      .catch(() => onUpdate([]))
    return () => {}
  }
  if (!db) return () => {}
  const q = query(collection(db, 'comments'), where('status', '==', 'pending'))
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map(normalizeCommentDoc)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      onUpdate(items)
    },
    () => {
      onUpdate([])
    },
  )
}

export async function listPublishedCommentsForPost(postId) {
  if (!postId) return []
  if (WORKER_API_URL) {
    try {
      const res = await fetch(
        `${WORKER_API_URL}/api/public/comments?postId=${encodeURIComponent(postId)}`,
        { cache: 'no-store' },
      )
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && Array.isArray(data.items)) {
          return data.items
        }
      }
    } catch {}
  }
  if (!db) return []
  try {
    const q = query(
      collection(db, 'comments'),
      where('postId', '==', postId),
      where('status', 'in', ['published', 'approved']),
    )
    const snap = await getDocs(q)
    return snap.docs
      .map(normalizeCommentDoc)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
  } catch {
    return []
  }
}

export async function submitComment({
  post,
  authorName,
  authorEmail,
  uid = '',
  content,
  settings,
  parentId = '',
}) {
  const effectiveSettings = settings || (await getCommentSettings())
  const cleanContent = String(content || '').trim()
  if (!cleanContent) {
    throw new Error('Comment cannot be empty.')
  }

  const isSpam = detectSpam(cleanContent, effectiveSettings)
  const initialStatus = isSpam
    ? 'spam'
    : effectiveSettings.requireApproval
      ? 'pending'
      : 'published'

  if (WORKER_API_URL) {
    const res = await fetch(`${WORKER_API_URL}/api/public/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: post.id,
        postTitle: post.title || 'Untitled Post',
        postSlug: post.slug || '',
        authorName: String(authorName || 'Reader').trim(),
        authorEmail: String(authorEmail || '').trim(),
        uid: uid || '',
        content: cleanContent,
        status: initialStatus,
        flagged: isSpam,
        parentId: String(parentId || '').trim(),
      }),
    })
    if (res.ok) {
      const data = await res.json()
      return { id: data.id, status: initialStatus, isSpam }
    }
  }

  const firestore = ensureDb()
  const docRef = await addDoc(collection(firestore, 'comments'), {
    postId: post.id,
    postTitle: post.title || 'Untitled Post',
    postSlug: post.slug || '',
    authorName: String(authorName || 'Reader').trim(),
    authorEmail: String(authorEmail || '').trim(),
    uid: uid || '',
    content: cleanContent,
    status: initialStatus,
    flagged: isSpam,
    isNew: true,
    adminReply: null,
    parentId: String(parentId || '').trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return { id: docRef.id, status: initialStatus, isSpam }
}

export async function updateCommentStatus(commentId, status) {
  const normalized = normalizeCommentStatus(status)
  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({ action: 'updateStatus', id: commentId, status: normalized })
    return
  }
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'comments', commentId), {
    status: normalized,
    flagged: normalized === 'spam',
    isNew: false,
    updatedAt: serverTimestamp(),
  })
}

export async function bulkUpdateCommentStatus(commentIds, status) {
  if (!commentIds.length) return
  const normalized = normalizeCommentStatus(status)
  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({ action: 'bulkStatus', ids: commentIds, status: normalized })
    return
  }
  const firestore = ensureDb()
  const batch = writeBatch(firestore)
  commentIds.forEach((id) => {
    batch.update(doc(firestore, 'comments', id), {
      status: normalized,
      flagged: normalized === 'spam',
      isNew: false,
      updatedAt: serverTimestamp(),
    })
  })
  await batch.commit()
}

export async function toggleCommentFlag(commentId, flagged) {
  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({
      action: 'updateStatus',
      id: commentId,
      status: flagged ? 'spam' : 'pending',
    })
    return
  }
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'comments', commentId), {
    flagged: Boolean(flagged),
    isNew: false,
    updatedAt: serverTimestamp(),
  })
}

export async function deleteComment(commentId) {
  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({ action: 'delete', id: commentId })
    return
  }
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, 'comments', commentId))
}

export async function bulkDeleteComments(commentIds) {
  if (!commentIds.length) return
  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({ action: 'bulkDelete', ids: commentIds })
    return
  }
  const firestore = ensureDb()
  const batch = writeBatch(firestore)
  commentIds.forEach((id) => {
    batch.delete(doc(firestore, 'comments', id))
  })
  await batch.commit()
}

export async function saveAdminReply(commentId, text, user, existingReply = null) {
  const cleanText = String(text || '').trim()
  if (!cleanText) {
    throw new Error('Reply text cannot be empty.')
  }

  const nowIso = new Date().toISOString()
  const replyPayload = {
    text: cleanText,
    authorName: user?.displayName || 'Swadhyay Admin',
    authorEmail: user?.email || '',
    authorUid: user?.uid || '',
    createdAt: existingReply?.createdAt || nowIso,
    updatedAt: nowIso,
  }

  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({
      action: 'reply',
      id: commentId,
      replyText: cleanText,
      adminName: replyPayload.authorName,
    })
    return replyPayload
  }

  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'comments', commentId), {
    adminReply: replyPayload,
    isNew: false,
    updatedAt: serverTimestamp(),
  })

  return replyPayload
}

export async function deleteAdminReply(commentId) {
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'comments', commentId), {
    adminReply: null,
    updatedAt: serverTimestamp(),
  })
}

export async function updateCommentContent(commentId, content, authorName = undefined) {
  const cleanContent = String(content || '').trim()
  if (!cleanContent) {
    throw new Error('Comment text cannot be empty.')
  }
  const cleanAuthor = authorName !== undefined ? String(authorName || '').trim() : undefined

  if (WORKER_API_URL && auth?.currentUser) {
    await callAdminCommentsAction({
      action: 'editContent',
      id: commentId,
      content: cleanContent,
      ...(cleanAuthor ? { authorName: cleanAuthor } : {}),
    })
    return { content: cleanContent, ...(cleanAuthor ? { authorName: cleanAuthor } : {}) }
  }

  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'comments', commentId), {
    content: cleanContent,
    ...(cleanAuthor ? { authorName: cleanAuthor } : {}),
    isNew: false,
    updatedAt: serverTimestamp(),
  })
  return { content: cleanContent, ...(cleanAuthor ? { authorName: cleanAuthor } : {}) }
}

export async function togglePostCommentsEnabled(postId, enabled) {
  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'posts', postId), {
    commentsEnabled: Boolean(enabled),
    updatedAt: serverTimestamp(),
  })
}
