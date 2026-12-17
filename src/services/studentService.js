import { updateProfile } from 'firebase/auth'
import { get, ref } from 'firebase/database'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { auth, db, rtdb } from '../firebase.js'
import { toMillis } from '../utils/slugify.js'
import { getOrCreateStudentCode, getStoredStudentCode, getStoredStudentName, isValidStudentCode, normalizeStudentCode } from '../utils/studentCode.js'
import { normalizeQuestionRecord } from './eduService.js'
import { normalizeRtdbList, readRtdbNode, toSafeRtdbKey, writeRtdbNode } from './rtdbHelper.js'
import { PAUSE_AIR_LEADERBOARD, PAUSE_BOOKMARK_SYNC, PAUSE_GLOBAL_LEADERBOARD } from '../config/featureFlags.js'
import { WORKER_API_URL } from '../config/constants.js'

function ensureDb() {
  if (!db) throw new Error('Firestore is not configured.')
  return db
}

export async function updateStudentProfile(uid, updates) {
  if (!uid) throw new Error('Sign in required.')
  const firestore = ensureDb()
  const payload = {
    displayName: String(updates.displayName || '').trim(),
    studyClass: String(updates.studyClass || '').trim(),
    targetExam: String(updates.targetExam || '').trim(),
    phone: String(updates.phone || '').trim(),
    bio: String(updates.bio || '').trim(),
    updatedAt: serverTimestamp(),
  }
  await updateDoc(doc(firestore, 'users', uid), payload)

  // Also update Firebase Auth profile for currently logged-in user
  if (auth?.currentUser && auth.currentUser.uid === uid && payload.displayName) {
    try {
      await updateProfile(auth.currentUser, { displayName: payload.displayName })
    } catch (e) {
      console.warn('[updateStudentProfile] Failed to update auth.currentUser profile:', e)
    }
  }

  return payload
}

export function isSameBookmarkItem(b, item) {
  if (!b || !item) return false
  if (b.type !== item.type) return false

  if (item.type === 'question') {
    const itemText = String(item.questionText || item.title || '').trim().toLowerCase()
    const bText = String(b.questionText || b.title || '').trim().toLowerCase()
    const itemQuizId = String(item.quizId || '').trim()
    const bQuizId = String(b.quizId || '').trim()
    const itemId = String(item.id || '').trim()
    const bId = String(b.id || '').trim()

    // 1. Match by ID (handling q_ prefix)
    if (itemId && (bId === itemId || `q_${bId}` === itemId || bId === `q_${itemId}`)) {
      // If both have quizId and they differ, don't match unless question text also matches
      if (bQuizId && itemQuizId && bQuizId !== itemQuizId) {
        return Boolean(itemText && bText && itemText === bText)
      }
      return true
    }

    // 2. Question text match in same quiz (or if either quizId is empty)
    if (itemText && bText && itemText === bText) {
      if (!bQuizId || !itemQuizId || bQuizId === itemQuizId) {
        return true
      }
    }

    return false
  }

  if (item.type === 'oneliner') {
    const itemText = String(item.questionText || item.title || '').trim().toLowerCase()
    const bText = String(b.questionText || b.title || '').trim().toLowerCase()
    const itemQuizId = String(item.quizId || '').trim()
    const bQuizId = String(b.quizId || '').trim()
    const itemId = String(item.id || '').trim()
    const bId = String(b.id || '').trim()

    // 1. Match by ID (handling ol_ prefix or exact)
    if (itemId && (bId === itemId || `ol_${bId}` === itemId || bId === `ol_${itemId}`)) {
      if (bQuizId && itemQuizId && bQuizId !== itemQuizId) {
        return Boolean(itemText && bText && itemText === bText)
      }
      return true
    }

    // 2. Question text match in same quiz (or if either quizId is empty)
    if (itemText && bText && itemText === bText) {
      if (!bQuizId || !itemQuizId || bQuizId === itemQuizId) {
        return true
      }
    }

    return false
  }

  return String(b.id) === String(item.id)
}

export const BOOKMARK_CHANGED_EVENT = 'swadhyay_bookmark_changed'

export function getBookmarkStorageKey(uid) {
  return uid ? `swadhyay_user_bookmarks_${uid}` : 'swadhyay_guest_bookmarks'
}

export function readLocalBookmarks(uid) {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(getBookmarkStorageKey(uid))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function readStudentD1Data(code, key) {
  if (!WORKER_API_URL || !isValidStudentCode(code) || !key) return null
  try {
    const res = await fetch(
      `${WORKER_API_URL}/api/public/student/data?studentCode=${encodeURIComponent(code)}&key=${encodeURIComponent(key)}`,
      { cache: 'no-store' },
    )
    if (!res.ok) return null
    const data = await res.json()
    if (data?.ok && data.found) return data.value
  } catch {}
  return null
}

function writeStudentD1Data(code, key, value, updatedAtMs = Date.now()) {
  if (!WORKER_API_URL || !isValidStudentCode(code) || !key) return
  fetch(`${WORKER_API_URL}/api/public/student/data`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentCode: code, key, value, updatedAtMs }),
  }).catch(() => {})
}

export function writeLocalBookmarks(uid, list) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(getBookmarkStorageKey(uid), JSON.stringify(Array.isArray(list) ? list : []))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BOOKMARK_CHANGED_EVENT))
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function getEffectiveBookmarks(uid, profileBookmarks = []) {
  const cloudList = Array.isArray(profileBookmarks) ? profileBookmarks : []
  if (!uid) {
    return readLocalBookmarks(null)
  }
  try {
    if (typeof localStorage === 'undefined') {
      return cloudList
    }
    const key = getBookmarkStorageKey(uid)
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed
      }
    }
    if (cloudList.length > 0) {
      localStorage.setItem(key, JSON.stringify(cloudList))
    }
    return cloudList
  } catch {
    return cloudList
  }
}

export async function toggleUserBookmark(uid, currentBookmarks = [], item) {
  if (!item?.id && !item?.questionText && !item?.title) {
    throw new Error('Invalid bookmark item.')
  }
  const existing = Array.isArray(currentBookmarks) ? currentBookmarks : []

  // Clean out any corrupted / invalid bookmarks from previous bugs
  const validExisting = existing.filter((b) => {
    if (!b) return false
    const id = String(b.id || '').trim()
    const text = String(b.questionText || b.title || '').trim()
    if (!id && !text) return false
    if ((id === 'undefined' || id === 'q_undefined' || id === 'ol_undefined' || id === 'null' || id === 'q_null' || id === 'ol_null') && !text) return false
    return true
  })

  const exists = validExisting.some((b) => isSameBookmarkItem(b, item))
  const next = exists
    ? validExisting.filter((b) => !isSameBookmarkItem(b, item))
    : [
        {
          id: String(item.id || item.qId || (item.type === 'oneliner' ? `ol_${Date.now()}` : `q_${Date.now()}`)),
          type: String(item.type || 'post'),
          title: String(item.title || item.questionText || ''),
          category: String(item.category || (item.type === 'oneliner' ? '1-Liner' : 'general')),
          path: String(item.path || ''),
          url: String(item.url || ''),
          savedAt: new Date().toISOString(),
          ...(item.type === 'question'
            ? {
                questionText: String(item.questionText || item.title || ''),
                options: Array.isArray(item.options) ? item.options : [],
                correctOption: Number(item.correctOption ?? 0),
                explanation: String(item.explanation || ''),
                quizId: String(item.quizId || ''),
                quizTitle: String(item.quizTitle || ''),
                ...(item.itemType ? { itemType: String(item.itemType) } : {}),
                correctAttempts: Number(item.correctAttempts || 0),
              }
            : {}),
          ...(item.type === 'oneliner'
            ? {
                questionText: String(item.questionText || item.title || ''),
                answer: String(item.answer || ''),
                explanation: String(item.explanation || ''),
                imageUrl: String(item.imageUrl || ''),
                quizId: String(item.quizId || ''),
                quizTitle: String(item.quizTitle || ''),
              }
            : {}),
        },
        ...validExisting.filter((b) => !isSameBookmarkItem(b, item)),
      ].slice(0, 300)

  await persistBookmarksList(uid, next)
  return { saved: !exists, bookmarks: next }
}

async function persistBookmarksList(uid, next) {
  // Always save to localStorage immediately for instant UI & offline support
  writeLocalBookmarks(uid, next)

  // Also sync to Firestore if signed in
  if (PAUSE_BOOKMARK_SYNC) {
    return
  }

  if (uid && db) {
    try {
      await setDoc(
        doc(db, 'users', uid),
        {
          bookmarks: next,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    } catch (err) {
      console.warn('[studentService] Firestore bookmark sync failed (saved locally):', err)
    }
  }

  // Also persist bookmark snapshot to D1 & RTDB keyed by Unique ID so new devices can restore with 0 Firestore reads
  const activeCode = getStoredStudentCode() || getOrCreateStudentCode()
  if (activeCode) {
    const payload = {
      items: next,
      count: next.length,
      updatedAtMs: Date.now(),
    }
    writeStudentD1Data(activeCode, 'bookmarks', payload, payload.updatedAtMs)
    void writeRtdbNode(`students/${activeCode}/bookmarks`, payload)
  }
}

export async function recordBookmarkedQuestionCorrectAttempt(
  uid,
  currentBookmarks = [],
  item,
  threshold = 3,
) {
  const existing = Array.isArray(currentBookmarks) ? currentBookmarks : []
  const matchIdx = existing.findIndex(
    (b) => b && b.type === 'question' && isSameBookmarkItem(b, item),
  )
  if (matchIdx === -1) {
    return { matched: false, removed: false, count: 0, bookmarks: existing }
  }

  const target = existing[matchIdx]
  const nextCount = Number(target.correctAttempts || 0) + 1
  const removed = nextCount >= threshold

  const next = removed
    ? existing.filter((_, i) => i !== matchIdx)
    : existing.map((b, i) => (i === matchIdx ? { ...b, correctAttempts: nextCount } : b))

  if (removed) {
    await persistBookmarksList(uid, next)
  } else {
    writeLocalBookmarks(uid, next)
  }
  return { matched: true, removed, count: nextCount, bookmarks: next }
}

async function syncStudentCodeListRecord({
  rawCode,
  rtdbSubKey,
  recordType,
  listField,
  writeLocal,
  clearIfEmpty = false,
}) {
  if (PAUSE_BOOKMARK_SYNC) return null
  const code = normalizeStudentCode(rawCode)
  if (!isValidStudentCode(code)) return null

  const d1Val = await readStudentD1Data(code, rtdbSubKey)
  if (d1Val !== null && typeof d1Val === 'object') {
    const items = normalizeRtdbList(d1Val.items)
    if (items.length === 0) {
      if (clearIfEmpty) writeLocal(null, [])
      return clearIfEmpty ? [] : null
    }
    writeLocal(null, items)
    return items
  }

  const rtdbVal = await readRtdbNode(`students/${code}/${rtdbSubKey}`)
  if (rtdbVal !== null && typeof rtdbVal === 'object') {
    writeStudentD1Data(code, rtdbSubKey, rtdbVal, Number(rtdbVal.updatedAtMs || Date.now()))
    const items = normalizeRtdbList(rtdbVal.items)
    if (items.length === 0) {
      if (clearIfEmpty) writeLocal(null, [])
      return clearIfEmpty ? [] : null
    }
    writeLocal(null, items)
    return items
  }

  if (!db) return null
  try {
    const snap = await getDocs(
      query(collection(db, 'quiz_results'), where('studentCode', '==', code)),
    )
    const snapshots = []
    snap.docs.forEach((d) => {
      const data = d.data() || {}
      if (data.recordType !== recordType) return
      if (!Array.isArray(data[listField])) return
      const ts = Number(data.updatedAtMs) || toMillis(data.createdAt) || 0
      snapshots.push({ items: data[listField], ts })
    })
    if (snapshots.length === 0) {
      void writeRtdbNode(`students/${code}/${rtdbSubKey}`, {
        items: [],
        count: 0,
        updatedAtMs: Date.now(),
      })
      if (clearIfEmpty) writeLocal(null, [])
      return clearIfEmpty ? [] : null
    }
    snapshots.sort((a, b) => b.ts - a.ts)
    const latest = snapshots[0].items
    writeLocal(null, latest)
    void writeRtdbNode(`students/${code}/${rtdbSubKey}`, {
      items: latest,
      count: latest.length,
      updatedAtMs: snapshots[0].ts || Date.now(),
    })
    return latest
  } catch (err) {
    console.warn(`[studentService] sync ${rtdbSubKey} warning:`, err)
    return null
  }
}

export async function syncBookmarksForStudentCode(rawCode, { clearIfEmpty = false } = {}) {
  return syncStudentCodeListRecord({
    rawCode,
    rtdbSubKey: 'bookmarks',
    recordType: 'student_bookmarks',
    listField: 'bookmarks',
    writeLocal: writeLocalBookmarks,
    clearIfEmpty,
  })
}

export async function resolveQuestionBookmarks(uid, bookmarks = []) {
  if (!db || !Array.isArray(bookmarks) || bookmarks.length === 0) return bookmarks

  let hasUpdates = false
  const updatedList = await Promise.all(
    bookmarks.map(async (item) => {
      if (item.type !== 'question') return item
      if (Array.isArray(item.options) && item.options.length >= 2 && item.options.some(Boolean)) {
        return item
      }

      const rawQId = String(item.id || '').replace(/^q_/, '')
      const titleText = String(item.title || item.questionText || '').trim()

      try {
        const firestore = ensureDb()

        // 1. Try by document ID in 'questions' (only for real Firestore document IDs)
        const isGenericId =
          !rawQId ||
          rawQId.startsWith('embedded_') ||
          rawQId.startsWith('inline_') ||
          rawQId.includes('_q') ||
          rawQId === 'undefined'
        if (rawQId && !isGenericId) {
          const snap = await getDoc(doc(firestore, 'questions', rawQId))
          if (snap.exists()) {
            const norm = normalizeQuestionRecord({ id: snap.id, ...snap.data() })
            hasUpdates = true
            return {
              ...item,
              questionText: norm.questionText || item.title || '',
              options: norm.options,
              correctOption: norm.correctOption,
              explanation: norm.explanation || item.explanation || '',
              quizId: norm.quizId || item.quizId || '',
            }
          }
        }

        // 2. Try by quiz document if quizId is provided
        if (item.quizId) {
          const quizSnap = await getDoc(doc(firestore, 'quizzes', item.quizId))
          if (quizSnap.exists()) {
            const qData = quizSnap.data()
            if (Array.isArray(qData?.questions)) {
              const match = qData.questions.find((q, idx) => {
                const qText = String(q.questionText || q.question || '').trim()
                if (titleText && qText === titleText) return true
                if (rawQId === `${item.quizId}_q${idx}` || rawQId === `embedded_${idx}`) return true
                return false
              })
              if (match) {
                const norm = normalizeQuestionRecord({ id: rawQId, ...match })
                hasUpdates = true
                return {
                  ...item,
                  questionText: norm.questionText || item.title || '',
                  options: norm.options,
                  correctOption: norm.correctOption,
                  explanation: norm.explanation || item.explanation || '',
                  quizId: item.quizId,
                  quizTitle: item.quizTitle || qData.title || '',
                }
              }
            }
          }
        }

        // 3. Try by questionText in 'questions' collection
        if (titleText) {
          const qTextQuery = query(
            collection(firestore, 'questions'),
            where('questionText', '==', titleText),
          )
          const snap = await getDocs(qTextQuery)
          if (!snap.empty) {
            const d = snap.docs[0]
            const norm = normalizeQuestionRecord({ id: d.id, ...d.data() })
            hasUpdates = true
            return {
              ...item,
              questionText: norm.questionText || item.title || '',
              options: norm.options,
              correctOption: norm.correctOption,
              explanation: norm.explanation || item.explanation || '',
              quizId: norm.quizId || item.quizId || '',
            }
          }

          // 4. Try by legacy 'question' field
          const qLegacyQuery = query(
            collection(firestore, 'questions'),
            where('question', '==', titleText),
          )
          const snapLegacy = await getDocs(qLegacyQuery)
          if (!snapLegacy.empty) {
            const d = snapLegacy.docs[0]
            const norm = normalizeQuestionRecord({ id: d.id, ...d.data() })
            hasUpdates = true
            return {
              ...item,
              questionText: norm.questionText || item.title || '',
              options: norm.options,
              correctOption: norm.correctOption,
              explanation: norm.explanation || item.explanation || '',
              quizId: norm.quizId || item.quizId || '',
            }
          }
        }
      } catch (err) {
        console.warn('[studentService] resolveQuestionBookmarks error for:', item.id, err)
      }

      return item
    }),
  )

  // Persist resolved bookmarks back to Firestore if we filled in missing options
  if (hasUpdates && uid) {
    try {
      const firestore = ensureDb()
      await updateDoc(doc(firestore, 'users', uid), {
        bookmarks: updatedList,
        updatedAt: serverTimestamp(),
      })
    } catch (e) {
      console.warn('[studentService] Failed to persist resolved bookmarks:', e)
    }
  }

  return updatedList
}

export const DOWNLOADS_CHANGED_EVENT = 'swadhyay_downloads_changed'

export function getDownloadStorageKey(uid) {
  return uid ? `swadhyay_user_downloads_${uid}` : 'swadhyay_guest_downloads'
}

export function readLocalDownloads(uid) {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(getDownloadStorageKey(uid))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeLocalDownloads(uid, list) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(getDownloadStorageKey(uid), JSON.stringify(Array.isArray(list) ? list : []))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(DOWNLOADS_CHANGED_EVENT))
    }
  } catch {}
}

export function getEffectiveDownloads(uid, profileDownloads = []) {
  const cloudList = Array.isArray(profileDownloads) ? profileDownloads : []
  if (!uid) {
    return readLocalDownloads(null)
  }
  const localList = readLocalDownloads(uid)
  if (localList.length > 0) return localList
  if (cloudList.length > 0) {
    writeLocalDownloads(uid, cloudList)
  }
  return cloudList
}

export async function syncDownloadsForStudentCode(rawCode, { clearIfEmpty = false } = {}) {
  return syncStudentCodeListRecord({
    rawCode,
    rtdbSubKey: 'downloads',
    recordType: 'student_downloads',
    listField: 'downloads',
    writeLocal: writeLocalDownloads,
    clearIfEmpty,
  })
}

const ONELINER_READS_STORAGE_KEY = 'swadhyay_oneliner_reads'

function readLocalOneLinerReads() {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(ONELINER_READS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocalOneLinerReads(_uid, list) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(ONELINER_READS_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export async function syncOneLinerReadsForStudentCode(rawCode, { clearIfEmpty = false } = {}) {
  return syncStudentCodeListRecord({
    rawCode,
    rtdbSubKey: 'oneLinerReads',
    recordType: 'student_oneliner_reads',
    listField: 'oneLinerReads',
    writeLocal: writeLocalOneLinerReads,
    clearIfEmpty,
  })
}

export async function recordOneLinerRead(item) {
  const quizId = String(item?.quizId || item?.id || '').trim()
  const quizTitle = String(item?.quizTitle || item?.title || '').trim()
  if (!quizId && !quizTitle) return []

  const existing = readLocalOneLinerReads()
  const matchIdx = existing.findIndex((r) => {
    if (!r) return false
    if (quizId && r.quizId && String(r.quizId).trim() === quizId) return true
    if (quizTitle && r.quizTitle && String(r.quizTitle).trim().toLowerCase() === quizTitle.toLowerCase()) return true
    return false
  })

  const prevCount = matchIdx >= 0 ? Number(existing[matchIdx]?.readCount || 1) : 0
  const updatedEntry = {
    quizId,
    quizTitle: quizTitle || quizId || 'Quiz',
    category: String(item?.category || '').trim(),
    readAt: new Date().toISOString(),
    readCount: prevCount + 1,
  }

  const filtered = existing.filter((_, idx) => idx !== matchIdx)
  const next = [updatedEntry, ...filtered].slice(0, 100)

  writeLocalOneLinerReads(null, next)

  if (!PAUSE_BOOKMARK_SYNC) {
    const activeCode = getStoredStudentCode() || getOrCreateStudentCode()
    if (activeCode) {
      const payload = {
        items: next,
        count: next.length,
        updatedAtMs: Date.now(),
      }
      writeStudentD1Data(activeCode, 'oneLinerReads', payload, payload.updatedAtMs)
      void writeRtdbNode(`students/${activeCode}/oneLinerReads`, payload)
    }
  }

  return next
}

export async function recordUserDownload(uid, currentDownloads = [], item) {
  if (!item?.id) return currentDownloads
  const existing = Array.isArray(currentDownloads) && currentDownloads.length > 0
    ? currentDownloads
    : getEffectiveDownloads(uid, [])
  const filtered = existing.filter((d) => !(d.id === item.id && d.type === item.type))
  const next = [
    {
      id: String(item.id),
      type: String(item.type || 'note'),
      title: String(item.title || 'Study Material'),
      category: String(item.category || 'general'),
      url: String(item.url || ''),
      downloadedAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 50)

  writeLocalDownloads(uid, next)

  if (PAUSE_BOOKMARK_SYNC) {
    return next
  }

  if (uid && db) {
    await updateDoc(doc(db, 'users', uid), {
      downloads: next,
      updatedAt: serverTimestamp(),
    }).catch(() => {})
  }

  const activeCode = getStoredStudentCode() || getOrCreateStudentCode()
  if (activeCode) {
    const payload = {
      items: next,
      count: next.length,
      updatedAtMs: Date.now(),
    }
    writeStudentD1Data(activeCode, 'downloads', payload, payload.updatedAtMs)
    void writeRtdbNode(`students/${activeCode}/downloads`, payload)
  }

  return next
}

let lastPresenceSentKey = ''
let lastPresenceSentTs = 0

export async function sendUserPresence({ pageType = 'home', pageTitle = '', pagePath = '', name = '' } = {}) {
  if (!WORKER_API_URL || typeof document === 'undefined' || document.hidden) return
  const studentCode = getStoredStudentCode() || getOrCreateStudentCode()
  if (!isValidStudentCode(studentCode)) return

  const resolvedName = String(name || getStoredStudentName() || '').trim()
  const key = `${studentCode}|${pageType}|${pageTitle}`
  const now = Date.now()
  if (key === lastPresenceSentKey && now - lastPresenceSentTs < 60000) return

  lastPresenceSentKey = key
  lastPresenceSentTs = now
  try {
    await fetch(`${WORKER_API_URL}/api/public/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode,
        name: resolvedName,
        pageType: String(pageType || 'home'),
        pageTitle: String(pageTitle || ''),
        pagePath: String(pagePath || ''),
      }),
      keepalive: true,
    })
  } catch {}
}

export async function saveQuizAttemptToD1(attemptRecord) {
  if (!WORKER_API_URL || !attemptRecord) return null
  try {
    const res = await fetch(`${WORKER_API_URL}/api/public/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attempt: attemptRecord }),
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function listUserQuizResults(uid, studentCode = '') {
  const code = normalizeStudentCode(studentCode || getStoredStudentCode())
  if (!uid && !code) return []

  // 1. Read from Cloudflare D1 first (1 fast indexed SQL query, 0 Firestore reads)
  if (WORKER_API_URL) {
    try {
      const params = new URLSearchParams()
      if (uid) params.set('uid', uid)
      if (code) params.set('studentCode', code)
      const res = await fetch(`${WORKER_API_URL}/api/public/attempts?${params.toString()}`, {
        cache: 'no-store',
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && Array.isArray(data.items) && data.items.length > 0) {
          return data.items
        }
      }
    } catch {}
  }

  // 2. Fallback to Firestore for legacy attempts ONLY once per user/code
  if (!db) return []
  const legacyCheckKey = `swadhyay_legacy_attempts_checked_${code || uid}`
  try {
    if (localStorage.getItem(legacyCheckKey) === '1') {
      return []
    }
  } catch {}

  const queries = []
  if (uid) {
    queries.push(
      getDocs(query(collection(db, 'quiz_results'), where('uid', '==', uid))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_results'), where('userId', '==', uid))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', uid))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_attempts'), where('userId', '==', uid))).catch(() => ({ docs: [] })),
    )
  }
  if (code) {
    queries.push(
      getDocs(query(collection(db, 'quiz_results'), where('studentCode', '==', code))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_attempts'), where('studentCode', '==', code))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_results'), where('uid', '==', `code_${code}`))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', `code_${code}`))).catch(() => ({ docs: [] })),
    )
  }

  const snaps = await Promise.all(queries)
  const merged = new Map()
  for (const snap of snaps) {
    snap.docs.forEach((d) => {
      const data = d.data() || {}
      if (
        data.recordType === 'student_bookmarks' ||
        data.recordType === 'student_downloads' ||
        data.recordType === 'student_id_claim' ||
        data.recordType === 'student_profile_data'
      ) return
      merged.set(d.id, { id: d.id, ...data })
    })
  }

  const sorted = Array.from(merged.values()).sort(
    (a, b) => toMillis(b.submittedAt || b.createdAt || b.date) - toMillis(a.submittedAt || a.createdAt || a.date),
  )

  if (WORKER_API_URL && sorted.length > 0) {
    fetch(`${WORKER_API_URL}/api/public/attempts/seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: sorted }),
    }).catch(() => {})
  }
  try {
    localStorage.setItem(legacyCheckKey, '1')
  } catch {}

  return sorted
}

let cachedLeaderboardList = null
let cachedLeaderboardTs = 0
const LEADERBOARD_CACHE_TTL = 60 * 1000 // 1 minute cache

export function invalidateLeaderboardCache() {
  cachedLeaderboardList = null
  cachedLeaderboardTs = 0
  try {
    sessionStorage.removeItem('swadhyay_cached_lb')
  } catch {}
}

function mapLeaderboardUserFlags(list, currentUser, userProfile) {
  const currentUid = currentUser?.uid
  const currentProfileName =
    userProfile?.displayName || currentUser?.displayName || currentUser?.name || ''
  const myStudentCode = getStoredStudentCode()

  return (Array.isArray(list) ? list : []).map((item, index) => {
    const isCurrentUser = Boolean(
      (myStudentCode && item.studentCode && item.studentCode === myStudentCode) ||
        (currentUid &&
          (item.uid === currentUid ||
            (currentProfileName && item.name === currentProfileName) ||
            (currentUser?.displayName && item.name === currentUser.displayName))),
    )
    return {
      ...item,
      rank: item.rank || index + 1,
      name:
        item.name && item.name !== 'Student'
          ? item.name
          : isCurrentUser && currentProfileName
            ? currentProfileName
            : item.name,
      isCurrentUser,
    }
  })
}

export async function recordGlobalLeaderboardEntry({ uid = '', studentCode = '', name = '', scoreDelta = 0 } = {}) {
  if (PAUSE_GLOBAL_LEADERBOARD || !WORKER_API_URL) return null
  const delta = Number(scoreDelta)
  if (!Number.isFinite(delta) || delta < 0) return null
  try {
    const res = await fetch(`${WORKER_API_URL}/api/public/leaderboard/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: String(uid || ''),
        studentCode: String(studentCode || getStoredStudentCode() || ''),
        name: String(name || 'Student').trim() || 'Student',
        scoreDelta: delta,
      }),
    })
    if (!res.ok) return null
    const data = await res.json()
    if (data?.ok && Array.isArray(data.list)) {
      cachedLeaderboardList = data.list
      cachedLeaderboardTs = Date.now()
      try {
        sessionStorage.setItem(
          'swadhyay_cached_lb',
          JSON.stringify({ ts: cachedLeaderboardTs, list: data.list }),
        )
      } catch {}
      return data.list
    }
    return null
  } catch {
    return null
  }
}

export async function listLeaderboardEntries(currentUser, userProfile, forceRefresh = false) {
  if (PAUSE_GLOBAL_LEADERBOARD) return []

  const currentUid = currentUser?.uid
  const currentProfileName =
    userProfile?.displayName || currentUser?.displayName || currentUser?.name || ''
  const myStudentCode = getStoredStudentCode()

  // 1. Return from in-memory or sessionStorage cache if valid and not force-refreshing
  const now = Date.now()
  if (!forceRefresh && cachedLeaderboardList && now - cachedLeaderboardTs < LEADERBOARD_CACHE_TTL) {
    return mapLeaderboardUserFlags(cachedLeaderboardList, currentUser, userProfile)
  }

  if (!forceRefresh) {
    try {
      const stored = sessionStorage.getItem('swadhyay_cached_lb')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (parsed?.ts && now - parsed.ts < LEADERBOARD_CACHE_TTL && Array.isArray(parsed.list)) {
          cachedLeaderboardList = parsed.list
          cachedLeaderboardTs = parsed.ts
          return mapLeaderboardUserFlags(cachedLeaderboardList, currentUser, userProfile)
        }
      }
    } catch {}
  }

  // 2. Fetch from Cloudflare R2 Leaderboard Worker first (0 Firestore/RTDB reads)
  if (WORKER_API_URL) {
    try {
      const res = await fetch(`${WORKER_API_URL}/api/public/leaderboard`, { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && data?.exists && Array.isArray(data.list)) {
          cachedLeaderboardList = data.list
          cachedLeaderboardTs = Date.now()
          try {
            sessionStorage.setItem(
              'swadhyay_cached_lb',
              JSON.stringify({ ts: cachedLeaderboardTs, list: data.list }),
            )
          } catch {}
          return mapLeaderboardUserFlags(data.list, currentUser, userProfile)
        }
      }
    } catch {}
  }

  if (!db) return []

  // 3. Fallback: Fetch bounded records from Firestore
  const [usersSnap, resultsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(50))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_results'), limit(150))).catch(() => ({ docs: [] })),
  ])

  const userNames = new Map()
  usersSnap.docs.forEach((d) => {
    const data = d.data() || {}
    const uid = data.uid || d.id
    if (uid) {
      userNames.set(uid, data.displayName || data.name || data.email?.split('@')[0] || 'Student')
    }
  })

  // Ensure current user's edited profile display name is prioritized
  if (currentUid && currentProfileName) {
    userNames.set(currentUid, currentProfileName)
  }

  const seenIds = new Set()
  const allAttempts = []
  resultsSnap.docs.forEach((d) => {
    if (!seenIds.has(d.id)) {
      seenIds.add(d.id)
      allAttempts.push({ id: d.id, ...d.data() })
    }
  })

  const totals = new Map()
  allAttempts.forEach((r) => {
    if (
      r.recordType === 'student_bookmarks' ||
      r.recordType === 'student_downloads' ||
      r.recordType === 'student_id_claim' ||
      r.recordType === 'student_profile_data'
    ) return
    const uid = r.uid || r.userId || ''
    const rawCode = String(r.studentCode || '').trim().toUpperCase()
    const studentCode = rawCode || (uid.startsWith('code_') ? uid.slice(5).toUpperCase() : '')
    const isMe = (currentUid && uid === currentUid) || (myStudentCode && studentCode === myStudentCode)
    const name = (isMe && currentProfileName)
      ? currentProfileName
      : (userNames.get(uid) || r.name || r.userName || r.studentName || 'Student')
    const key = studentCode ? `code_${studentCode}` : (uid || name)
    if (!key) return

    const rawScore = Number(r.score ?? r.marksObtained ?? 0)
    const scoreVal = Number.isFinite(rawScore) ? rawScore : 0

    const prev = totals.get(key) || {
      uid: uid || '',
      studentCode: studentCode || '',
      name: (isMe && currentProfileName) ? currentProfileName : (userNames.get(uid) || name),
      score: 0,
      totalQuizzes: 0,
    }

    totals.set(key, {
      uid: uid || prev.uid,
      studentCode: studentCode || prev.studentCode,
      name: (isMe && currentProfileName) ? currentProfileName : (r.name || r.userName || userNames.get(uid) || prev.name || name),
      score: prev.score + scoreVal,
      totalQuizzes: prev.totalQuizzes + 1,
    })
  })

  // Ensure currentUser is included if they have attempted quizzes
  if (currentUid && !totals.has(currentUid)) {
    try {
      const mine = await listUserQuizResults(currentUid)
      if (mine.length > 0) {
        const myScore = mine.reduce((sum, r) => sum + Number(r.score ?? r.marksObtained ?? 0), 0)
        totals.set(currentUid, {
          uid: currentUid,
          studentCode: myStudentCode || '',
          name: currentProfileName || currentUser.displayName || currentUser.email?.split('@')[0] || 'You',
          score: myScore,
          totalQuizzes: mine.length,
        })
      }
    } catch {}
  }

  const sortedList = Array.from(totals.values())
    .map((item) => {
      const isCurrentUser = Boolean(
        (myStudentCode && item.studentCode && item.studentCode === myStudentCode) ||
          (currentUid &&
            (item.uid === currentUid ||
              (currentProfileName && item.name === currentProfileName) ||
              (currentUser?.displayName && item.name === currentUser.displayName))),
      )
      return {
        ...item,
        name: isCurrentUser && currentProfileName ? currentProfileName : item.name,
        score: Math.round(item.score * 100) / 100,
        isCurrentUser,
      }
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return b.totalQuizzes - a.totalQuizzes
    })
    .slice(0, 50)
    .map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }))

  cachedLeaderboardList = sortedList
  cachedLeaderboardTs = Date.now()
  try {
    sessionStorage.setItem(
      'swadhyay_cached_lb',
      JSON.stringify({ ts: cachedLeaderboardTs, list: sortedList }),
    )
  } catch {}

  // Seed Cloudflare R2 Global Leaderboard so all subsequent visitors read from R2 with 0 Firestore/RTDB reads
  if (WORKER_API_URL && sortedList.length > 0) {
    fetch(`${WORKER_API_URL}/api/public/leaderboard/seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries: sortedList }),
    }).catch(() => {})
  }

  return sortedList
}

export async function lookupStudentRecordById(rawId) {
  const code = normalizeStudentCode(rawId)
  if (!isValidStudentCode(code)) return { exists: false, name: '' }

  if (WORKER_API_URL) {
    try {
      const res = await fetch(
        `${WORKER_API_URL}/api/public/student/lookup?studentCode=${encodeURIComponent(code)}`,
        { cache: 'no-store' },
      )
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && data.exists) {
          return { exists: true, name: String(data.name || '').trim() }
        }
      }
    } catch {}
  }

  const rtdbStudent = await readRtdbNode(`students/${code}`)
  if (rtdbStudent && typeof rtdbStudent === 'object') {
    const rtdbName = String(
      rtdbStudent.profile?.displayName || rtdbStudent.claim?.studentName || '',
    ).trim()
    return { exists: true, name: rtdbName }
  }

  if (!db) return { exists: false, name: '' }

  const queries = [
    getDocs(query(collection(db, 'quiz_results'), where('studentCode', '==', code), limit(50))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_attempts'), where('studentCode', '==', code), limit(50))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_results'), where('uid', '==', `code_${code}`), limit(50))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', `code_${code}`), limit(50))).catch(() => ({ docs: [] })),
  ]

  const snaps = await Promise.all(queries)
  let exists = false
  const candidates = []
  for (const snap of snaps) {
    for (const d of snap.docs || []) {
      exists = true
      const data = d.data() || {}
      const rawName = String(
        data.displayName || data.name || data.userName || data.studentName || '',
      ).trim()
      if (!rawName || rawName === 'Student' || rawName === 'Guest') continue
      const ts = Number(data.updatedAtMs) || toMillis(data.submittedAt || data.createdAt || data.updatedAt) || 0
      candidates.push({ name: rawName, ts })
    }
  }

  candidates.sort((a, b) => b.ts - a.ts)
  const resolvedName = candidates[0]?.name || ''
  if (exists) {
    void writeRtdbNode(`students/${code}/claim`, {
      studentName: resolvedName,
      createdAtMs: Date.now(),
    })
  }
  return { exists, name: resolvedName }
}

export async function lookupStudentNameById(rawId) {
  const { name } = await lookupStudentRecordById(rawId)
  return name
}

export async function isStudentCodeTaken(rawId) {
  const code = normalizeStudentCode(rawId)
  if (!isValidStudentCode(code)) return false

  if (WORKER_API_URL) {
    try {
      const res = await fetch(
        `${WORKER_API_URL}/api/public/student/lookup?studentCode=${encodeURIComponent(code)}`,
        { cache: 'no-store' },
      )
      if (res.ok) {
        const data = await res.json()
        if (data?.ok) {
          if (data.exists) return true
        }
      }
    } catch {}
  }

  const rtdbStudent = await readRtdbNode(`students/${code}`)
  if (rtdbStudent !== null) return true

  if (!db) return false

  const checks = [
    getDocs(query(collection(db, 'quiz_results'), where('studentCode', '==', code), limit(1))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_attempts'), where('studentCode', '==', code), limit(1))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_results'), where('uid', '==', `code_${code}`), limit(1))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', `code_${code}`), limit(1))).catch(() => ({ docs: [] })),
  ]

  const snaps = await Promise.all(checks)
  const taken = snaps.some((snap) => (snap.docs || []).length > 0)
  if (taken) {
    void writeRtdbNode(`students/${code}/claim`, { studentName: '', createdAtMs: Date.now() })
  }
  return taken
}

export async function claimStudentCode(rawId, studentName = '') {
  const code = normalizeStudentCode(rawId)
  if (!isValidStudentCode(code)) return false
  const cleanName = String(studentName || '').trim()
  if (WORKER_API_URL) {
    fetch(`${WORKER_API_URL}/api/public/student/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentCode: code, studentName: cleanName }),
    }).catch(() => {})
  }
  const ok = await writeRtdbNode(`students/${code}/claim`, {
    studentName: cleanName,
    createdAtMs: Date.now(),
  })
  return ok
}

const GUEST_PROFILE_STORAGE_KEY = 'swadhyay_student_profile'

export function readLocalGuestProfile() {
  try {
    if (typeof localStorage === 'undefined') return { studyClass: '', targetExam: '', phone: '', bio: '' }
    const raw = localStorage.getItem(GUEST_PROFILE_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      studyClass: String(parsed?.studyClass || ''),
      targetExam: String(parsed?.targetExam || ''),
      phone: String(parsed?.phone || ''),
      bio: String(parsed?.bio || ''),
    }
  } catch {
    return { studyClass: '', targetExam: '', phone: '', bio: '' }
  }
}

export function writeLocalGuestProfile(data) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify({
      studyClass: String(data?.studyClass || '').trim(),
      targetExam: String(data?.targetExam || '').trim(),
      phone: String(data?.phone || '').trim(),
      bio: String(data?.bio || '').trim(),
    }))
  } catch {}
}

export async function saveGuestProfileByCode(rawId, profileData) {
  const clean = {
    displayName: String(profileData?.displayName || '').trim(),
    studyClass: String(profileData?.studyClass || '').trim(),
    targetExam: String(profileData?.targetExam || '').trim(),
    phone: String(profileData?.phone || '').trim(),
    bio: String(profileData?.bio || '').trim(),
  }
  writeLocalGuestProfile(clean)

  const code = normalizeStudentCode(rawId || getStoredStudentCode())
  if (!isValidStudentCode(code)) return clean
  const now = Date.now()
  writeStudentD1Data(code, 'profile', { ...clean, updatedAtMs: now }, now)
  await writeRtdbNode(`students/${code}/profile`, {
    ...clean,
    updatedAtMs: now,
  })
  if (clean.displayName) {
    void writeRtdbNode(`students/${code}/claim`, {
      studentName: clean.displayName,
      createdAtMs: now,
    })
  }
  return clean
}

export async function syncGuestProfileForStudentCode(rawId, { clearIfEmpty = false } = {}) {
  const code = normalizeStudentCode(rawId)
  if (!isValidStudentCode(code)) return null

  const d1Profile = await readStudentD1Data(code, 'profile')
  if (d1Profile && typeof d1Profile === 'object') {
    if (d1Profile.empty) {
      if (clearIfEmpty) {
        const empty = { studyClass: '', targetExam: '', phone: '', bio: '' }
        writeLocalGuestProfile(empty)
        return empty
      }
      return null
    }
    const clean = {
      displayName: String(d1Profile.displayName || '').trim(),
      studyClass: String(d1Profile.studyClass || '').trim(),
      targetExam: String(d1Profile.targetExam || '').trim(),
      phone: String(d1Profile.phone || '').trim(),
      bio: String(d1Profile.bio || '').trim(),
    }
    writeLocalGuestProfile(clean)
    return clean
  }

  const rtdbProfile = await readRtdbNode(`students/${code}/profile`)
  if (rtdbProfile && typeof rtdbProfile === 'object') {
    writeStudentD1Data(code, 'profile', rtdbProfile, Number(rtdbProfile.updatedAtMs || Date.now()))
    if (rtdbProfile.empty) {
      if (clearIfEmpty) {
        const empty = { studyClass: '', targetExam: '', phone: '', bio: '' }
        writeLocalGuestProfile(empty)
        return empty
      }
      return null
    }
    const clean = {
      displayName: String(rtdbProfile.displayName || '').trim(),
      studyClass: String(rtdbProfile.studyClass || '').trim(),
      targetExam: String(rtdbProfile.targetExam || '').trim(),
      phone: String(rtdbProfile.phone || '').trim(),
      bio: String(rtdbProfile.bio || '').trim(),
    }
    writeLocalGuestProfile(clean)
    return clean
  }

  if (!db) return null
  try {
    const snap = await getDocs(
      query(collection(db, 'quiz_results'), where('studentCode', '==', code)),
    )
    const records = []
    snap.docs.forEach((d) => {
      const data = d.data() || {}
      if (data.recordType !== 'student_profile_data') return
      const ts = Number(data.updatedAtMs) || toMillis(data.createdAt) || 0
      records.push({ data, ts })
    })
    if (records.length === 0) {
      void writeRtdbNode(`students/${code}/profile`, { empty: true, updatedAtMs: Date.now() })
      if (clearIfEmpty) {
        const empty = { studyClass: '', targetExam: '', phone: '', bio: '' }
        writeLocalGuestProfile(empty)
        return empty
      }
      return null
    }
    records.sort((a, b) => b.ts - a.ts)
    const latest = records[0].data
    const clean = {
      displayName: String(latest.displayName || '').trim(),
      studyClass: String(latest.studyClass || '').trim(),
      targetExam: String(latest.targetExam || '').trim(),
      phone: String(latest.phone || '').trim(),
      bio: String(latest.bio || '').trim(),
    }
    writeLocalGuestProfile(clean)
    void writeRtdbNode(`students/${code}/profile`, {
      ...clean,
      updatedAtMs: records[0].ts || Date.now(),
    })
    return clean
  } catch (err) {
    console.warn('[studentService] syncGuestProfileForStudentCode warning:', err)
    return null
  }
}

export async function saveUserPrefsByCode(rawCode, { theme, lang } = {}) {
  const code = normalizeStudentCode(rawCode || getStoredStudentCode())
  if (!isValidStudentCode(code)) return
  const cleanTheme = theme === 'dark' ? 'dark' : 'light'
  const cleanLang = lang === 'hi' ? 'hi' : 'en'
  const payload = { theme: cleanTheme, lang: cleanLang, updatedAtMs: Date.now() }
  try {
    localStorage.setItem(`swadhyay_prefs_${code}`, JSON.stringify(payload))
  } catch {
    // ignore storage error
  }
  writeStudentD1Data(code, 'prefs', payload, payload.updatedAtMs)
  await writeRtdbNode(`students/${code}/prefs`, payload)
}

export async function loadUserPrefsByCode(rawCode) {
  const code = normalizeStudentCode(rawCode || getStoredStudentCode())
  if (!isValidStudentCode(code)) return null

  let localPrefs = null
  try {
    const raw = localStorage.getItem(`swadhyay_prefs_${code}`)
    if (raw) localPrefs = JSON.parse(raw)
  } catch {
    // ignore
  }

  const d1Prefs = await readStudentD1Data(code, 'prefs')
  if (d1Prefs && typeof d1Prefs === 'object') {
    if (d1Prefs.empty) return localPrefs
    const remotePrefs = {
      theme: d1Prefs.theme === 'dark' ? 'dark' : 'light',
      lang: d1Prefs.lang === 'hi' ? 'hi' : 'en',
      updatedAtMs: Number(d1Prefs.updatedAtMs || 0),
    }
    if (localPrefs && Number(localPrefs.updatedAtMs || 0) > remotePrefs.updatedAtMs) {
      return localPrefs
    }
    try {
      localStorage.setItem(`swadhyay_prefs_${code}`, JSON.stringify(remotePrefs))
    } catch { /* ignore storage error */ }
    return remotePrefs
  }

  const rtdbPrefs = await readRtdbNode(`students/${code}/prefs`)
  if (rtdbPrefs && typeof rtdbPrefs === 'object') {
    writeStudentD1Data(code, 'prefs', rtdbPrefs, Number(rtdbPrefs.updatedAtMs || Date.now()))
    if (rtdbPrefs.empty) return localPrefs
    const remotePrefs = {
      theme: rtdbPrefs.theme === 'dark' ? 'dark' : 'light',
      lang: rtdbPrefs.lang === 'hi' ? 'hi' : 'en',
      updatedAtMs: Number(rtdbPrefs.updatedAtMs || 0),
    }
    if (localPrefs && Number(localPrefs.updatedAtMs || 0) > remotePrefs.updatedAtMs) {
      return localPrefs
    }
    try {
      localStorage.setItem(`swadhyay_prefs_${code}`, JSON.stringify(remotePrefs))
    } catch { /* ignore storage error */ }
    return remotePrefs
  }

  if (localPrefs) {
    void writeRtdbNode(`students/${code}/prefs`, {
      theme: localPrefs.theme === 'dark' ? 'dark' : 'light',
      lang: localPrefs.lang === 'hi' ? 'hi' : 'en',
      updatedAtMs: Number(localPrefs.updatedAtMs || Date.now()),
    })
    return localPrefs
  }

  let alreadyCheckedFirestore = false
  try {
    alreadyCheckedFirestore = Boolean(localStorage.getItem(`swadhyay_prefs_migrated_${code}`))
  } catch { /* ignore storage error */ }
  if (alreadyCheckedFirestore || !db) return localPrefs

  try {
    const snap = await getDocs(
      query(collection(db, 'quiz_results'), where('studentCode', '==', code)),
    )
    try {
      localStorage.setItem(`swadhyay_prefs_migrated_${code}`, '1')
    } catch { /* ignore storage error */ }
    const records = []
    snap.docs.forEach((d) => {
      const data = d.data() || {}
      if (data.recordType !== 'student_prefs') return
      const ts = Number(data.updatedAtMs) || toMillis(data.createdAt) || 0
      records.push({ data, ts })
    })
    if (records.length === 0) {
      void writeRtdbNode(`students/${code}/prefs`, { empty: true, updatedAtMs: Date.now() })
      return localPrefs
    }
    records.sort((a, b) => b.ts - a.ts)
    const latest = records[0].data
    const remotePrefs = {
      theme: latest.theme === 'dark' ? 'dark' : 'light',
      lang: latest.lang === 'hi' ? 'hi' : 'en',
      updatedAtMs: records[0].ts,
    }
    try {
      localStorage.setItem(`swadhyay_prefs_${code}`, JSON.stringify(remotePrefs))
    } catch { /* ignore storage error */ }
    void writeRtdbNode(`students/${code}/prefs`, remotePrefs)
    return remotePrefs
  } catch (err) {
    console.warn('[studentService] loadUserPrefsByCode warning:', err)
    return localPrefs
  }
}

/* ========================= PER-QUIZ LEADERBOARD (RTDB-FIRST) ========================= */

function getQuizLeaderboardKey(quiz) {
  const raw = quiz?.id || quiz?.slug || quiz?._id || ''
  return toSafeRtdbKey(raw)
}

function normalizeQuizLeaderboardEntry(x = {}) {
  const score = Number(x.score ?? x.marksObtained ?? 0)
  const timeTakenSec = Number(x.timeTakenSec ?? x.timeTakenSeconds ?? 0)
  const mins = Math.floor(timeTakenSec / 60)
  const secs = String(timeTakenSec % 60).padStart(2, '0')
  const createdMs =
    Number(x.createdMs || 0) ||
    toMillis(x.createdAt || x.submittedAt || x.date) ||
    0
  return {
    id: String(x.id || `${x.uid || x.userId || 'anon'}_${createdMs || Date.now()}`),
    uid: String(x.uid || x.userId || ''),
    userId: String(x.userId || x.uid || ''),
    studentCode: String(x.studentCode || ''),
    name: String(x.name || x.userName || x.studentName || 'Student'),
    score: Number.isFinite(score) ? score : 0,
    timeTakenSec: Number.isFinite(timeTakenSec) ? timeTakenSec : 0,
    timeTakenStr: x.timeTakenStr || `${mins}:${secs}`,
    createdMs,
  }
}

function getQuizLeaderboardLearnerKey(x = {}) {
  const code = String(x.studentCode || '').trim().toUpperCase()
  if (code) return `code_${code}`
  const uid = String(x.userId || x.uid || '').trim()
  if (uid) return `uid_${uid}`
  const name = String(x.name || 'Student').trim().toLowerCase()
  return `name_${name}`
}

function sortQuizLeaderboardEntries(entries = []) {
  const sorted = [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.timeTakenSec !== b.timeTakenSec) return a.timeTakenSec - b.timeTakenSec
    return (b.createdMs || 0) - (a.createdMs || 0)
  })
  const seenIds = new Set()
  const seenAttempts = new Set()
  const unique = []
  for (const item of sorted) {
    const idKey = String(item.id || '').trim()
    if (idKey && seenIds.has(idKey)) continue
    const learnerKey = getQuizLeaderboardLearnerKey(item)
    const bucket2m = item.createdMs ? Math.floor(Number(item.createdMs) / 120000) : 0
    const attSig = `${learnerKey}_${Number(item.score || 0)}_${Number(item.timeTakenSec || 0)}_${bucket2m}`
    if (seenAttempts.has(attSig)) continue
    if (idKey) seenIds.add(idKey)
    seenAttempts.add(attSig)
    unique.push(item)
    if (unique.length >= 100) break
  }
  return unique
}

export async function getQuizLeaderboardEntries(quiz, { forceRefresh = false } = {}) {
  if (PAUSE_AIR_LEADERBOARD) return []
  const quizKey = getQuizLeaderboardKey(quiz)
  if (!quizKey) return []

  // 1. Read from Cloudflare R2 + D1 Per-Quiz Leaderboard first (0 Firestore/RTDB reads)
  if (WORKER_API_URL) {
    try {
      const res = await fetch(
        `${WORKER_API_URL}/api/public/quiz-leaderboard?quizKey=${encodeURIComponent(quizKey)}`,
        { cache: 'no-store' },
      )
      if (res.ok) {
        const data = await res.json()
        if (data?.ok) {
          if (data?.exists && Array.isArray(data.entries)) {
            return sortQuizLeaderboardEntries(data.entries.map(normalizeQuizLeaderboardEntry))
          }
          return []
        }
      }
    } catch {}
  }

  if (!db) return []
  const qlbCheckKey = `swadhyay_qlb_checked_${quizKey}`
  try {
    if (!forceRefresh && sessionStorage.getItem(qlbCheckKey) === '1') {
      return []
    }
    sessionStorage.setItem(qlbCheckKey, '1')
  } catch {}

  const targetQuizId = quiz?.id || ''
  const customCol = quiz?.collection
  const docs = []

  if (customCol && customCol !== 'quiz_attempts') {
    try {
      const customSnap = await getDocs(query(collection(db, customCol), limit(100)))
      customSnap.forEach((x) => docs.push({ id: x.id, ...x.data() }))
    } catch {
      // fallback to quiz_attempts
    }
  }

  if (docs.length === 0 && targetQuizId) {
    try {
      const snap = await getDocs(
        query(collection(db, 'quiz_attempts'), where('quizId', '==', targetQuizId), limit(100)),
      )
      snap.forEach((x) => docs.push({ id: x.id, ...x.data() }))
    } catch (e) {
      console.warn('[studentService] Failed to query quiz_attempts for quiz leaderboard:', e)
    }
  }

  if (docs.length === 0) {
    const altId = quiz?.slug || quiz?._id
    if (altId && altId !== targetQuizId) {
      try {
        const snap = await getDocs(
          query(collection(db, 'quiz_attempts'), where('quizId', '==', altId), limit(100)),
        )
        snap.forEach((x) => docs.push({ id: x.id, ...x.data() }))
      } catch (e) {
        console.warn('[studentService] Failed to query quiz_attempts (alt id):', e)
      }
    }
  }

  const top100 = sortQuizLeaderboardEntries(docs.map(normalizeQuizLeaderboardEntry))
  if (WORKER_API_URL && top100.length > 0) {
    fetch(`${WORKER_API_URL}/api/public/quiz-leaderboard/seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quizKey, entries: top100 }),
    }).catch(() => {})
  }
  return top100
}

export async function recordQuizLeaderboardEntry(quiz, attemptRecord) {
  if (PAUSE_AIR_LEADERBOARD) return []
  const quizKey = getQuizLeaderboardKey(quiz)
  if (!quizKey || !attemptRecord) return []

  const newEntry = normalizeQuizLeaderboardEntry({
    ...attemptRecord,
    id: attemptRecord.id || `${attemptRecord.uid || 'u'}_${Date.now()}`,
    createdMs: Date.now(),
  })

  if (WORKER_API_URL) {
    try {
      const res = await fetch(`${WORKER_API_URL}/api/public/quiz-leaderboard/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizKey, entry: newEntry }),
        keepalive: true,
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.ok && Array.isArray(data.entries)) {
          return sortQuizLeaderboardEntries(data.entries.map(normalizeQuizLeaderboardEntry))
        }
      }
    } catch {}
  }

  const existing = await getQuizLeaderboardEntries(quiz)
  return sortQuizLeaderboardEntries([newEntry, ...existing])
}
