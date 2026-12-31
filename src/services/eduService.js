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
import { db } from '../firebase.js'
import { WORKER_API_URL } from '../config/constants.js'
import { callWorkerApi } from './adminApi.js'
import { makeUniqueCollectionId, slugify, toMillis } from '../utils/slugify.js'
import {
  invalidateRtdbCache,
  normalizeRtdbList,
  readWithRtdbFallback,
  subscribeRtdbNode,
  toSafeRtdbKey,
  writeRtdbNode,
} from './rtdbHelper.js'

function ensureDb() {
  if (!db) {
    throw new Error('Firestore is not configured. Check your .env Firebase settings.')
  }
  return db
}

async function listCollectionDocs(collectionName, sortFn) {
  const firestore = ensureDb()
  const snap = await getDocs(collection(firestore, collectionName))
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), _collection: collectionName }))
  return sortFn ? items.sort(sortFn) : items
}

async function listPublishedDocs(collectionName, sortFn) {
  if (!db) return []
  try {
    const q = query(collection(db, collectionName), where('status', '==', 'published'))
    const snap = await getDocs(q)
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), _collection: collectionName }))
    return sortFn ? items.sort(sortFn) : items
  } catch {
    return []
  }
}

async function saveCollectionDoc(collectionName, id, payload, user) {
  const firestore = ensureDb()
  const actor = user?.displayName || user?.email || 'Admin'
  if (id) {
    await updateDoc(doc(firestore, collectionName, id), {
      ...payload,
      updatedBy: actor,
      updatedAt: serverTimestamp(),
    })
    return { id }
  }
  const ref = await addDoc(collection(firestore, collectionName), {
    ...payload,
    createdBy: actor,
    createdByUid: user?.uid || '',
    updatedBy: actor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: ref.id }
}

async function removeCollectionDoc(collectionName, id) {
  const firestore = ensureDb()
  await deleteDoc(doc(firestore, collectionName, id))
}

function sortByRecent(a, b) {
  return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
}

export function sortByCustomOrder(a, b) {
  const orderA = a.order !== undefined && a.order !== null && a.order !== '' ? Number(a.order) : 999999
  const orderB = b.order !== undefined && b.order !== null && b.order !== '' ? Number(b.order) : 999999
  if (orderA !== orderB) {
    return orderA - orderB
  }
  const tsB = Math.max(
    toMillis(b.updatedAt),
    toMillis(b.createdAt),
    Number(b.updatedAtMs || 0),
    Number(b.createdAtMs || 0),
  )
  const tsA = Math.max(
    toMillis(a.updatedAt),
    toMillis(a.createdAt),
    Number(a.updatedAtMs || 0),
    Number(a.createdAtMs || 0),
  )
  return tsB - tsA
}

/* ========================= NCERT MANAGER ========================= */

export async function listNcertItems() {
  const [cmsNcert, legacyNcert] = await Promise.all([
    listCollectionDocs('ncert_content', sortByRecent),
    listCollectionDocs('ncert_books', sortByRecent).catch(() => []),
  ])
  return [
    ...cmsNcert.map((item) => ({ ...item, isLegacy: false })),
    ...legacyNcert.map((item) => ({ ...item, isLegacy: true })),
  ]
}

const NCERT_RTDB_PATH = 'public_cache/published_ncert'
const PYQ_RTDB_PATH = 'public_cache/published_pyq'
const NOTES_RTDB_PATH = 'public_cache/published_notes'

async function fetchPublishedNcertFromFirestore() {
  if (!db) return []
  const [cmsPublished, legacySnap] = await Promise.all([
    listPublishedDocs('ncert_content', sortByRecent),
    getDocs(collection(db, 'ncert_books')).catch(() => ({ docs: [] })),
  ])
  const legacyItems = (legacySnap.docs || [])
    .map((d) => ({ id: d.id, ...d.data(), _collection: 'ncert_books', isLegacy: true }))
    .filter((item) => !item.status || item.status === 'published')
  return [...cmsPublished, ...legacyItems]
}

async function syncPublishedNcertToRtdb() {
  const items = await fetchPublishedNcertFromFirestore()
  await writeRtdbNode(NCERT_RTDB_PATH, { items, updatedAtMs: Date.now() })
}

export async function listPublishedNcertItems() {
  return readWithRtdbFallback({
    rtdbPath: NCERT_RTDB_PATH,
    firestoreFetcher: fetchPublishedNcertFromFirestore,
    normalizeRtdb: (raw) =>
      Array.isArray(raw?.items)
        ? raw.items
        : raw?.items && typeof raw.items === 'object'
          ? normalizeRtdbList(raw.items)
          : Array.isArray(raw)
            ? raw
            : [],
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export async function saveNcertItem({ id, targetCollection = 'ncert_content', data, user }) {
  const payload = {
    title: String(data.title || '').trim() || 'Untitled NCERT Resource',
    classLevel: String(data.classLevel || '').trim(),
    subject: String(data.subject || '').trim(),
    book: String(data.book || '').trim(),
    chapter: String(data.chapter || '').trim(),
    language: data.language || 'en',
    contentType: data.contentType || 'PDF',
    fileUrl: String(data.fileUrl || '').trim(),
    r2Key: String(data.r2Key || '').trim(),
    size: Number(data.size || 0),
    description: String(data.description || '').trim(),
    status: data.status === 'published' ? 'published' : 'draft',
  }
  const safeCol = targetCollection === 'ncert_books' ? 'ncert_books' : 'ncert_content'
  const res = await saveCollectionDoc(safeCol, id, payload, user)
  void syncPublishedNcertToRtdb()
  return res
}

export async function deleteNcertItem(id, targetCollection = 'ncert_content') {
  const safeCol = targetCollection === 'ncert_books' ? 'ncert_books' : 'ncert_content'
  const res = await removeCollectionDoc(safeCol, id)
  void syncPublishedNcertToRtdb()
  return res
}

/* ========================= CLOUDFLARE R2 NCRT SYNC ========================= */

export async function listR2NcrtFiles() {
  try {
    const data = await callWorkerApi('/api/ncrt/files')
    return Array.isArray(data?.objects) ? data.objects : []
  } catch (err) {
    console.warn('Unable to list R2 ncrt bucket files:', err)
    return []
  }
}

export async function uploadNcrtToR2({
  file,
  classLevel,
  subject,
  key,
  relativePath,
  idToken,
  onProgress,
}) {
  if (!file) throw new Error('No file selected for R2 upload')
  if (!idToken) throw new Error('Missing authentication token for R2 upload')

  const formData = new FormData()
  formData.append('file', file)
  if (classLevel) formData.append('classLevel', classLevel)
  if (subject) formData.append('subject', subject)
  if (key) formData.append('key', key)
  if (relativePath) formData.append('relativePath', relativePath)

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${WORKER_API_URL}/api/ncrt/upload`)
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const percent = Math.round((event.loaded / event.total) * 100)
        onProgress(percent)
      }
    }

    xhr.onload = () => {
      let parsed
      try {
        parsed = JSON.parse(xhr.responseText || '{}')
      } catch {
        parsed = {}
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed)
      } else {
        reject(new Error(parsed.error || `R2 upload failed with status ${xhr.status}`))
      }
    }

    xhr.onerror = () => {
      reject(new Error(`Unable to reach Cloudflare Worker at ${WORKER_API_URL}`))
    }

    xhr.send(formData)
  })
}

export async function deleteNcrtFromR2(key) {
  if (!key) return
  return callWorkerApi('/api/ncrt/delete', {
    method: 'DELETE',
    body: { key },
  })
}

export async function syncR2NcrtWithFirestore(user) {
  const r2Files = await listR2NcrtFiles()
  if (!r2Files.length) {
    return {
      ok: true,
      message: 'Cloudflare R2 ncrt bucket is empty or not yet connected.',
      totalR2: 0,
      added: 0,
      updated: 0,
    }
  }

  const existingItems = await listNcertItems()
  const existingMap = new Map()
  existingItems.forEach((item) => {
    if (item.r2Key) existingMap.set(item.r2Key, item)
    if (item.fileUrl) existingMap.set(item.fileUrl, item)
  })

  let added = 0
  let updated = 0

  for (const file of r2Files) {
    const matched = existingMap.get(file.key) || existingMap.get(file.url)
    const payload = {
      title: file.title || file.filename || 'NCERT Resource',
      classLevel: file.classLevel || 'Class 12',
      subject: file.subject || 'Geography',
      chapter: file.chapter || '',
      book: file.book || '',
      language: file.language || 'en',
      contentType: 'PDF',
      fileUrl: file.url,
      r2Key: file.key,
      size: file.size || 0,
      status: 'published',
      syncedAt: new Date().toISOString(),
    }

    if (matched) {
      await saveNcertItem({
        id: matched.id,
        targetCollection: matched._collection || 'ncert_content',
        data: { ...matched, ...payload },
        user,
      })
      updated += 1
    } else {
      await saveNcertItem({
        id: null,
        targetCollection: 'ncert_content',
        data: payload,
        user,
      })
      added += 1
    }
  }

  return {
    ok: true,
    totalR2: r2Files.length,
    added,
    updated,
    synced: added + updated,
  }
}

/* ========================= PYQ MANAGER ========================= */

export async function listPyqItems() {
  return listCollectionDocs('pyq', (a, b) => Number(b.year || 0) - Number(a.year || 0) || sortByRecent(a, b))
}

async function fetchPublishedPyqFromFirestore() {
  return listPublishedDocs('pyq', (a, b) => Number(b.year || 0) - Number(a.year || 0) || sortByRecent(a, b))
}

async function syncPublishedPyqToRtdb() {
  const items = await fetchPublishedPyqFromFirestore()
  await writeRtdbNode(PYQ_RTDB_PATH, { items, updatedAtMs: Date.now() })
}

export async function listPublishedPyqItems() {
  return readWithRtdbFallback({
    rtdbPath: PYQ_RTDB_PATH,
    firestoreFetcher: fetchPublishedPyqFromFirestore,
    normalizeRtdb: (raw) =>
      Array.isArray(raw?.items)
        ? raw.items
        : raw?.items && typeof raw.items === 'object'
          ? normalizeRtdbList(raw.items)
          : Array.isArray(raw)
            ? raw
            : [],
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export async function savePyqItem({ id, data, user }) {
  const payload = {
    title: String(data.title || '').trim() || `${data.examName || 'Exam'} ${data.year || ''} PYQ`.trim(),
    examName: String(data.examName || '').trim(),
    year: String(data.year || '').trim(),
    subject: String(data.subject || '').trim(),
    classOrPost: String(data.classOrPost || '').trim(),
    language: data.language || 'both',
    questionPaperUrl: String(data.questionPaperUrl || '').trim(),
    answerKeyUrl: String(data.answerKeyUrl || '').trim(),
    solutionUrl: String(data.solutionUrl || '').trim(),
    notes: String(data.notes || '').trim(),
    status: data.status === 'published' ? 'published' : 'draft',
  }
  const res = await saveCollectionDoc('pyq', id, payload, user)
  void syncPublishedPyqToRtdb()
  return res
}

export async function deletePyqItem(id) {
  const res = await removeCollectionDoc('pyq', id)
  void syncPublishedPyqToRtdb()
  return res
}

/* ========================= NOTES & STUDY MATERIALS ========================= */

export async function listNotes() {
  return listCollectionDocs('notes', sortByRecent)
}

async function fetchPublishedNotesFromFirestore() {
  if (!db) return []
  try {
    const snap = await getDocs(collection(db, 'notes'))
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data(), _collection: 'notes' }))
      .filter((item) => !item.status || item.status === 'published')
      .sort(sortByRecent)
  } catch {
    return []
  }
}

async function syncPublishedNotesToRtdb() {
  const items = await fetchPublishedNotesFromFirestore()
  await writeRtdbNode(NOTES_RTDB_PATH, { items, updatedAtMs: Date.now() })
}

export async function listPublishedNotes() {
  return readWithRtdbFallback({
    rtdbPath: NOTES_RTDB_PATH,
    firestoreFetcher: fetchPublishedNotesFromFirestore,
    normalizeRtdb: (raw) =>
      Array.isArray(raw?.items)
        ? raw.items
        : raw?.items && typeof raw.items === 'object'
          ? normalizeRtdbList(raw.items)
          : Array.isArray(raw)
            ? raw
            : [],
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export async function saveNote({ id, data, user }) {
  const payload = {
    title: String(data.title || '').trim() || 'Untitled Study Note',
    description: String(data.description || '').trim(),
    subject: String(data.subject || '').trim(),
    classLevel: String(data.classLevel || '').trim(),
    examName: String(data.examName || '').trim(),
    category: String(data.category || '').trim(),
    fileUrl: String(data.fileUrl || '').trim(),
    thumbnailUrl: String(data.thumbnailUrl || '').trim(),
    language: data.language || 'en',
    status: data.status === 'published' ? 'published' : 'draft',
  }
  const res = await saveCollectionDoc('notes', id, payload, user)
  void syncPublishedNotesToRtdb()
  return res
}

export async function deleteNote(id) {
  const res = await removeCollectionDoc('notes', id)
  void syncPublishedNotesToRtdb()
  return res
}

/* ========================= QUIZ & QUESTION MANAGER ========================= */

function matchesQuizItemType(q, itemType) {
  if (!itemType) return true
  if (itemType === 'practice') return q?.itemType === 'practice'
  if (itemType === 'ncert') return q?.itemType === 'ncert'
  if (itemType === 'ncert_books') return q?.itemType === 'ncert_books'
  if (itemType === 'current_affairs') return q?.itemType === 'current_affairs'
  return (
    q?.itemType !== 'practice' &&
    q?.itemType !== 'ncert' &&
    q?.itemType !== 'ncert_books' &&
    q?.itemType !== 'current_affairs'
  )
}

export async function listQuizzes(collectionName = 'quizzes', itemType = null) {
  const items = await listCollectionDocs(collectionName, sortByCustomOrder)
  return itemType ? items.filter((q) => matchesQuizItemType(q, itemType)) : items
}

export function subscribeQuizzes(callback, collectionName = 'quizzes', itemType = null) {
  if (!db) {
    callback([])
    return () => {}
  }
  return onSnapshot(
    collection(db, collectionName),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((q) => matchesQuizItemType(q, itemType))
        .sort(sortByCustomOrder)
      callback(items)
    },
    (err) => {
      console.warn(`Realtime admin ${collectionName} sync error:`, err)
    },
  )
}

function isQuizVisibleOnWeb(q) {
  if (!q) return false
  if (q.status === 'draft' || q.active === false || q.status === 'trashed') return false
  if (q.publishedAt) {
    const ms = toMillis(q.publishedAt)
    if (ms > Date.now()) return false
  }
  return true
}

function getPublishedQuizzesRtdbPath(collectionName = 'quizzes') {
  return `public_cache/published_quizzes_${toSafeRtdbKey(collectionName || 'quizzes')}`
}

function stripQuestionsForListCache(quiz) {
  if (!quiz || typeof quiz !== 'object') return quiz
  const embeddedCount = Array.isArray(quiz.questions) ? quiz.questions.length : 0
  const resolvedCount = Number(quiz.questionCount || quiz.questionsCount || embeddedCount || 0)
  const { questions: _questions, ...rest } = quiz
  return {
    ...rest,
    questionCount: resolvedCount,
    questionsCount: resolvedCount,
  }
}

async function fetchPublishedQuizzesFromFirestore(collectionName = 'quizzes') {
  if (!db) return []
  try {
    const snap = await getDocs(collection(db, collectionName))
    return snap.docs
      .map((d) => {
        const data = d.data() || {}
        return stripQuestionsForListCache({
          id: d.id,
          ...data,
          createdAt: toMillis(data.createdAt) || data.createdAtMs || 0,
          updatedAt: toMillis(data.updatedAt) || data.updatedAtMs || 0,
          publishedAt: toMillis(data.publishedAt) || data.publishedAt || '',
        })
      })
      .filter((q) => isQuizVisibleOnWeb(q))
      .sort(sortByCustomOrder)
  } catch (err) {
    console.warn(`Failed to load published ${collectionName}:`, err)
    return []
  }
}

function clearLocalQuizCaches() {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem('swadhyay_cached_quizzes')
    localStorage.removeItem('swadhyay_cached_practice_sets')
    localStorage.removeItem('swadhyay_cached_ncert_quizzes')
    localStorage.removeItem('swadhyay_public_sync_ts')
  } catch {
    // Ignore storage errors
  }
}

export async function syncPublishedQuizzesToRtdb(collectionName = 'quizzes') {
  clearLocalQuizCaches()
  const items = await fetchPublishedQuizzesFromFirestore(collectionName)
  const ok = await writeRtdbNode(getPublishedQuizzesRtdbPath(collectionName), {
    items: items.map(stripQuestionsForListCache),
    updatedAtMs: Date.now(),
  })
  if (!ok) {
    console.warn(`[eduService] Failed to sync ${collectionName} cache to R2/RTDB (${items.length} items)`)
  }
  return { ok, count: items.length }
}

/**
 * Invalidate local quiz caches synchronously and refresh public RTDB/R2 caches in the background
 * so saving/updating a quiz returns immediately after Firestore confirms the write.
 */
function invalidateAndSyncQuizzes(collectionName = 'quizzes', quizId = '') {
  clearLocalQuizCaches()
  invalidateRtdbCache(getPublishedQuizzesRtdbPath(collectionName))
  void syncPublishedQuizzesToRtdb(collectionName).catch((err) =>
    console.warn('[eduService] syncPublishedQuizzesToRtdb failed:', err),
  )
  if (quizId) {
    const qCachePath = `public_cache/quiz_questions/${toSafeRtdbKey(quizId)}`
    invalidateRtdbCache(qCachePath)
    void writeRtdbNode(qCachePath, null).catch((err) =>
      console.warn('[eduService] quiz_questions cache invalidation failed:', err),
    )
  }
}

function normalizePublishedQuizzesRtdb(raw, itemType = null) {
  if (!raw) return []
  const items = Array.isArray(raw?.items)
    ? raw.items
    : raw?.items && typeof raw.items === 'object'
      ? normalizeRtdbList(raw.items)
      : Array.isArray(raw)
        ? raw
        : []
  return items
    .filter((q) => isQuizVisibleOnWeb(q) && matchesQuizItemType(q, itemType))
    .sort(sortByCustomOrder)
}

export async function listPublishedQuizzes(collectionName = 'quizzes', itemType = null) {
  return readWithRtdbFallback({
    rtdbPath: getPublishedQuizzesRtdbPath(collectionName),
    firestoreFetcher: () => fetchPublishedQuizzesFromFirestore(collectionName),
    normalizeRtdb: (raw) => normalizePublishedQuizzesRtdb(raw, itemType),
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  }).then((items) =>
    Array.isArray(items)
      ? items.filter((q) => isQuizVisibleOnWeb(q) && matchesQuizItemType(q, itemType)).sort(sortByCustomOrder)
      : [],
  )
}

export function subscribePublishedQuizzes(callback, collectionName = 'quizzes', itemType = null) {
  return subscribeRtdbNode({
    rtdbPath: getPublishedQuizzesRtdbPath(collectionName),
    firestoreFetcher: () => fetchPublishedQuizzesFromFirestore(collectionName),
    normalizeRtdb: (raw) => normalizePublishedQuizzesRtdb(raw, itemType),
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
    onData: (items) =>
      callback(
        Array.isArray(items)
          ? items.filter((q) => isQuizVisibleOnWeb(q) && matchesQuizItemType(q, itemType)).sort(sortByCustomOrder)
          : [],
      ),
  })
}

export async function updateQuizzesOrder(orderedQuizzes, collectionName = 'quizzes') {
  const firestore = ensureDb()
  const batch = writeBatch(firestore)
  orderedQuizzes.forEach((quiz, index) => {
    if (quiz.id) {
      const ref = doc(firestore, collectionName, quiz.id)
      batch.update(ref, {
        order: index,
      })
    }
  })
  await batch.commit()
  invalidateAndSyncQuizzes(collectionName)
}

export async function saveQuiz({
  id,
  data,
  user,
  collectionName = 'quizzes',
  previousQuestionCount,
  previousSlug = '',
}) {
  const active = Boolean(data.active)
  const rawCollectionId = String(data.collectionId || data.legacyCollectionName || '').trim()
  const baseCollectionId = rawCollectionId || slugify(data.title, 'quiz')
  let collectionId = baseCollectionId
  try {
    const firestore = ensureDb()
    const allSnap = await getDocs(collection(firestore, collectionName))
    const usedIds = []
    for (const d of allSnap.docs) {
      if (id && d.id === id) continue
      const docData = d.data() || {}
      if (docData.collectionId) usedIds.push(docData.collectionId)
      if (docData.legacyCollectionName) usedIds.push(docData.legacyCollectionName)
    }
    collectionId = makeUniqueCollectionId(baseCollectionId, usedIds, 'quiz')
  } catch (err) {
    console.warn('[eduService] Failed to verify unique collectionId:', err?.message || err)
    collectionId = slugify(baseCollectionId, 'quiz')
  }
  const questions = Array.isArray(data.questions)
    ? data.questions.map((q) => ({
        question: String(q.question || q.questionText || '').trim(),
        options: (Array.isArray(q.options) ? q.options : ['', '', '', '']).map((o) =>
          String(o || '').trim(),
        ),
        correctAnswerIndex: Number(
          q.correctAnswerIndex ?? q.correctOptionIndex ?? q.correctOption ?? 0,
        ),
        correctAnswerText: String(
          q.correctAnswerText ||
            (Array.isArray(q.options)
              ? q.options[
                  Number(q.correctAnswerIndex ?? q.correctOptionIndex ?? q.correctOption ?? 0)
                ]
              : '') ||
            '',
        ).trim(),
        explanation: String(q.explanation || '').trim(),
        ...(q.sectionHeading ? { sectionHeading: String(q.sectionHeading).trim() } : {}),
      }))
    : undefined

  let prevCount = Number.isFinite(Number(previousQuestionCount))
    ? Number(previousQuestionCount)
    : null
  let resolvedPrevSlug = String(previousSlug || '').trim()

  if (id && questions !== undefined && prevCount === null) {
    try {
      const firestore = ensureDb()
      const existingSnap = await getDoc(doc(firestore, collectionName, id))
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() || {}
        prevCount =
          Array.isArray(existingData.questions) && existingData.questions.length > 0
            ? existingData.questions.length
            : Number(existingData.questionCount || 0)
        if (!resolvedPrevSlug) {
          resolvedPrevSlug = String(existingData.slug || '').trim()
        }
      }
    } catch {
      prevCount = 0
    }
  }

  const payload = {
    title: String(data.title || '').trim() || 'Untitled Quiz',
    slug: slugify(data.slug || data.title, 'quiz'),
    collectionId,
    description: String(data.description || '').trim(),
    subject: String(data.subject || '').trim(),
    category: String(data.category || '').trim(),
    subCategory: String(data.subCategory || '').trim(),
    durationMinutes: Math.max(1, Number(data.durationMinutes || 25)),
    marksPerQuestion: Math.max(0.25, Number(data.marksPerQuestion || 1)),
    negativeMarking: Math.max(0, Number(data.negativeMarking || 0)),
    negativeMarkingType: String(data.negativeMarkingType || '').trim(),
    totalMarks: Math.max(0, Number(data.totalMarks || 0)),
    scheduledStart: data.scheduledStart || '',
    scheduledEnd: data.scheduledEnd || '',
    publishedAt: data.publishedAt || '',
    updatedAtMs: Date.now(),
    ...(!id ? { createdAtMs: Date.now() } : {}),
    legacyCollectionName: collectionId,
    itemType:
      data.itemType === 'practice'
        ? 'practice'
        : data.itemType === 'ncert'
          ? 'ncert'
          : data.itemType === 'ncert_books'
            ? 'ncert_books'
            : data.itemType === 'current_affairs'
              ? 'current_affairs'
              : 'quiz',
    active,
    showOneLiner: data.showOneLiner !== false,
    status: active ? 'published' : data.status === 'published' ? 'published' : 'draft',
    order: data.order !== undefined && data.order !== null ? Number(data.order) : 0,
    ...(data.unsolvedPdfUrl !== undefined ? { unsolvedPdfUrl: data.unsolvedPdfUrl || '' } : {}),
    ...(data.solvedPdfUrl !== undefined ? { solvedPdfUrl: data.solvedPdfUrl || '' } : {}),
    ...(questions !== undefined ? { questions, questionCount: questions.length } : {}),
  }
  const res = await saveCollectionDoc(collectionName, id, payload, user)
  invalidateAndSyncQuizzes(collectionName, id || res?.id)

  let scoreAdjustment = null
  if (id && questions !== undefined && prevCount !== null && prevCount > questions.length && WORKER_API_URL) {
    const removedQuestions = prevCount - questions.length
    try {
      scoreAdjustment = await callWorkerApi('/api/admin/quizzes/adjust-scores', {
        method: 'POST',
        body: {
          quizIds: [id, payload.slug, resolvedPrevSlug].filter(Boolean),
          removedQuestions,
          newQuestionCount: questions.length,
          newTotalMarks: payload.totalMarks,
        },
      })
    } catch (err) {
      console.warn('[eduService] Failed to adjust user scores after question removal:', err)
    }
  }

  return { ...res, collectionId, ...(scoreAdjustment ? { scoreAdjustment } : {}) }
}

export async function deleteQuiz(id, collectionName = 'quizzes') {
  const res = await removeCollectionDoc(collectionName, id)
  invalidateAndSyncQuizzes(collectionName, id)
  return res
}

export async function updateQuizOneLinerVisibility(quizId, showOneLiner, collectionName = 'quizzes') {
  if (!quizId) return
  const firestore = ensureDb()
  await updateDoc(doc(firestore, collectionName, quizId), {
    showOneLiner: Boolean(showOneLiner),
    updatedAt: serverTimestamp(),
  })
  invalidateAndSyncQuizzes(collectionName)
}

export async function updateQuizVisibility(quizId, isVisible, collectionName = 'quizzes') {
  if (!quizId) return
  const firestore = ensureDb()
  const visible = Boolean(isVisible)
  await updateDoc(doc(firestore, collectionName, quizId), {
    active: visible,
    status: visible ? 'published' : 'draft',
    updatedAt: serverTimestamp(),
  })
  invalidateAndSyncQuizzes(collectionName)
}

export function normalizeQuestionRecord(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      questionText: '',
      options: ['', '', '', ''],
      correctOption: 0,
      explanation: '',
      imageUrl: '',
      marks: null,
      order: 0,
    }
  }

  const options = Array.isArray(raw.options) && raw.options.length > 0
    ? raw.options.map((o) => String(o ?? ''))
    : [raw.optA, raw.optB, raw.optC, raw.optD]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v))

  let correctOption = Number(
    raw.correctOption ?? raw.correctOptionIndex ?? raw.correctAnswerIndex ?? raw.correctIndex ?? -1,
  )
  if (!Number.isInteger(correctOption) || correctOption < 0) {
    const ans = raw.correctAnswer ?? raw.answer ?? raw.ans
    if (typeof ans === 'number' && Number.isInteger(ans)) {
      correctOption = ans
    } else if (typeof ans === 'string') {
      const trimmed = ans.trim()
      if (/^\d+$/.test(trimmed)) {
        correctOption = Number(trimmed)
      } else if (/^[a-f]$/i.test(trimmed)) {
        correctOption = trimmed.toUpperCase().charCodeAt(0) - 65
      } else {
        correctOption = options.findIndex((opt) => opt.trim().toLowerCase() === trimmed.toLowerCase())
      }
    }
  }

  return {
    ...raw,
    questionText: raw.questionText || raw.question || raw.title || '',
    options: options.length >= 2 ? options : ['', '', '', ''],
    correctOption: correctOption >= 0 ? correctOption : 0,
    explanation: raw.explanation || '',
    imageUrl: raw.imageUrl || '',
    marks: Number(raw.marks || 0) || null,
    order: Number(raw.order ?? 0),
  }
}

async function fetchQuizQuestionsFromFirestore(quizId, legacyCollectionName = '', quizCollection = 'quizzes') {
  const firestore = ensureDb()
  const results = []

  // 1. Check embedded questions in {quizCollection}/{quizId} document first
  if (quizId) {
    try {
      const quizSnap = await getDoc(doc(firestore, quizCollection, quizId))
      if (quizSnap.exists()) {
        const quizData = quizSnap.data()
        if (Array.isArray(quizData?.questions) && quizData.questions.length > 0) {
          quizData.questions.forEach((item, idx) => {
            if (!item) return
            const rawId = item?.id && typeof item.id === 'string' ? item.id.trim() : ''
            const isGeneric =
              !rawId ||
              rawId.startsWith('embedded_') ||
              rawId.startsWith('inline_') ||
              rawId === 'undefined' ||
              rawId === 'null'
            const stableId = isGeneric ? `${quizId}_q${idx}` : rawId
            results.push(
              normalizeQuestionRecord({
                ...item,
                id: stableId,
                quizId,
                order: item.order || idx + 1,
                _collection: 'quizzes',
              }),
            )
          })
        }
      }
    } catch (err) {
      console.warn('[eduService] Failed to load embedded quiz questions:', err?.message || err)
    }
  }

  // 2. Check standalone 'questions' collection where quizId matches
  if (quizId && results.length === 0) {
    try {
      const q = query(collection(firestore, 'questions'), where('quizId', '==', quizId))
      const snap = await getDocs(q)
      for (const d of snap.docs) {
        results.push(normalizeQuestionRecord({ ...d.data(), id: d.id, quizId, _collection: 'questions' }))
      }
    } catch (err) {
      console.warn('[eduService] Failed to query questions collection:', err?.message || err)
    }
  }

  // 3. Fallback to legacy collection if specified and valid
  const trimmedLegacy = typeof legacyCollectionName === 'string' ? legacyCollectionName.trim() : ''
  if (trimmedLegacy && results.length === 0 && !trimmedLegacy.includes('/')) {
    try {
      const legacySnap = await getDocs(collection(firestore, trimmedLegacy))
      for (const d of legacySnap.docs) {
        results.push(
          normalizeQuestionRecord({ ...d.data(), id: d.id, quizId, _collection: trimmedLegacy }),
        )
      }
    } catch (err) {
      console.warn('[eduService] Failed to query legacy collection:', trimmedLegacy, err?.message || err)
    }
  }

  return results.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
}

export async function listQuizQuestions(quizId, legacyCollectionName = '', quizCollection = 'quizzes') {
  if (!quizId) {
    return fetchQuizQuestionsFromFirestore(quizId, legacyCollectionName, quizCollection)
  }
  const rtdbPath = `public_cache/quiz_questions/${toSafeRtdbKey(quizId)}`
  return readWithRtdbFallback({
    rtdbPath,
    firestoreFetcher: () => fetchQuizQuestionsFromFirestore(quizId, legacyCollectionName, quizCollection),
    normalizeRtdb: (raw) => {
      const items = Array.isArray(raw?.items)
        ? raw.items
        : raw?.items && typeof raw.items === 'object'
          ? normalizeRtdbList(raw.items)
          : Array.isArray(raw)
            ? raw
            : []
      return items.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
    },
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
  })
}

export async function saveQuizQuestion({ id, quizId, targetCollection = 'questions', data, user }) {
  const options = (Array.isArray(data.options) ? data.options : []).map((opt) => String(opt || '').trim())
  if (options.filter(Boolean).length < 2) {
    throw new Error('Provide at least 2 non-empty options for a question.')
  }
  const safeCorrect = Math.min(Math.max(0, Number(data.correctOption || 0)), options.length - 1)
  const payload = {
    quizId: quizId || '',
    questionText: String(data.questionText || '').trim(),
    options,
    correctOption: safeCorrect,
    explanation: String(data.explanation || '').trim(),
    imageUrl: String(data.imageUrl || '').trim(),
    marks: data.marks ? Number(data.marks) : null,
    order: Number(data.order ?? 0),
    status: data.status === 'draft' ? 'draft' : 'published',
  }
  const res = await saveCollectionDoc(targetCollection || 'questions', id, payload, user)
  if (quizId) {
    await writeRtdbNode(`public_cache/quiz_questions/${toSafeRtdbKey(quizId)}`, null).catch(() => {})
    try {
      const firestore = ensureDb()
      await updateDoc(doc(firestore, 'quizzes', quizId), {
        updatedAt: serverTimestamp(),
      })
    } catch {
      // Ignore if quizId is a legacy collection name rather than a quizzes doc ID
    }
  }
  return res
}

export async function deleteQuizQuestion(id, targetCollection = 'questions') {
  return removeCollectionDoc(targetCollection || 'questions', id)
}

/* ========================= QUIZ ATTEMPTS & ANALYTICS ========================= */

export async function listQuizAttempts(quizId = '', options = {}) {
  const customCol = options.collection || options.collectionName || ''
  const targetCol = customCol && customCol !== 'quiz_attempts' ? customCol : 'quiz_attempts'
  const slug = options.slug || ''

  // 1. Try Cloudflare D1 first (0 Firestore reads), regardless of legacy collectionId
  if (WORKER_API_URL) {
    try {
      let data = null
      if (quizId) {
        const res = await fetch(
          `${WORKER_API_URL}/api/public/attempts?quizId=${encodeURIComponent(quizId)}`,
          { cache: 'no-store' },
        )
        if (res.ok) data = await res.json()
        if ((!data?.items || data.items.length === 0) && slug && slug !== quizId) {
          const slugRes = await fetch(
            `${WORKER_API_URL}/api/public/attempts?quizId=${encodeURIComponent(slug)}`,
            { cache: 'no-store' },
          )
          if (slugRes.ok) data = await slugRes.json()
        }
      } else {
        data = await callWorkerApi('/api/admin/attempts')
      }
      if (data?.ok && Array.isArray(data.items) && data.items.length > 0) {
          return data.items
            .map((item) => ({ ...item, _col: 'quiz_attempts' }))
            .sort((a, b) => {
              const scoreA = Number(a.score ?? a.marksObtained ?? 0)
              const scoreB = Number(b.score ?? b.marksObtained ?? 0)
              if (scoreB !== scoreA) return scoreB - scoreA
              const timeA = Number(a.timeTakenSec ?? a.timeTakenSeconds ?? 0)
              const timeB = Number(b.timeTakenSec ?? b.timeTakenSeconds ?? 0)
              if (timeA !== timeB) return timeA - timeB
              const timeDateA = Number(a.createdAtMs || 0) || toMillis(a.createdAt || a.submittedAt || a.date)
              const timeDateB = Number(b.createdAtMs || 0) || toMillis(b.createdAt || b.submittedAt || b.date)
              return timeDateB - timeDateA
            })
      }
    } catch {}
  }

  const firestore = ensureDb()

  const baseRef = collection(firestore, targetCol)
  let q = quizId ? query(baseRef, where('quizId', '==', quizId)) : baseRef
  let snap = await getDocs(q)
  let docs = snap.docs.map((d) => ({ id: d.id, ...d.data(), _col: targetCol }))

  // If no docs found and slug is different from quizId, query by slug
  if (docs.length === 0 && slug && slug !== quizId) {
    try {
      const slugSnap = await getDocs(query(baseRef, where('quizId', '==', slug)))
      docs = slugSnap.docs.map((d) => ({ id: d.id, ...d.data(), _col: targetCol }))
    } catch {
      // ignore
    }
  }

  // Also if customCol was used and empty, fallback to 'quiz_attempts'
  if (docs.length === 0 && targetCol !== 'quiz_attempts') {
    try {
      const fbSnap = await getDocs(query(collection(firestore, 'quiz_attempts'), where('quizId', '==', quizId)))
      docs = fbSnap.docs.map((d) => ({ id: d.id, ...d.data(), _col: 'quiz_attempts' }))
    } catch {
      // ignore
    }
  }

  // Sort as per leaderboard:
  // 1. score desc
  // 2. timeTakenSec asc
  // 3. date / timestamp desc
  return docs.sort((a, b) => {
    const scoreA = Number(a.score ?? a.marksObtained ?? 0)
    const scoreB = Number(b.score ?? b.marksObtained ?? 0)
    if (scoreB !== scoreA) return scoreB - scoreA

    const timeA = Number(a.timeTakenSec ?? a.timeTakenSeconds ?? 0)
    const timeB = Number(b.timeTakenSec ?? b.timeTakenSeconds ?? 0)
    if (timeA !== timeB) return timeA - timeB

    const timeDateA = toMillis(a.createdAt || a.submittedAt || a.date)
    const timeDateB = toMillis(b.createdAt || b.submittedAt || b.date)
    return timeDateB - timeDateA
  })
}

export async function updateQuizAttempt(id, payload, user, collectionName = 'quiz_attempts') {
  const col = collectionName || 'quiz_attempts'
  return saveCollectionDoc(col, id, payload, user)
}

export async function deleteQuizAttempt(id, collectionName = 'quiz_attempts') {
  const col = collectionName || 'quiz_attempts'
  return removeCollectionDoc(col, id)
}

export function computeQuizAnalytics(attempts, questions = []) {
  if (!attempts.length) {
    return {
      totalParticipants: 0,
      highestScore: 0,
      lowestScore: 0,
      averageScore: 0,
      averageDurationSec: 0,
      leaderboard: [],
      questionStats: [],
    }
  }

  const numericScores = attempts.map((a) => Number(a.score ?? 0))
  const sum = numericScores.reduce((acc, s) => acc + s, 0)
  const highestScore = Math.max(...numericScores)
  const lowestScore = Math.min(...numericScores)
  const averageScore = Math.round((sum / attempts.length) * 100) / 100

  const durations = attempts
    .map((a) => Number(a.timeTakenSec ?? a.timeTakenSeconds ?? a.durationSeconds ?? 0))
    .filter((d) => d > 0)
  const averageDurationSec = durations.length
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : 0

  const bestByUser = new Map()
  for (const att of attempts) {
    const key = att.userId || att.uid || att.userEmail || att.id
    const prev = bestByUser.get(key)
    const curScore = Number(att.score ?? 0)
    if (!prev || curScore > Number(prev.score ?? 0)) {
      bestByUser.set(key, att)
    }
  }

  const leaderboard = [...bestByUser.values()]
    .sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0))
    .slice(0, 25)

  const questionStats = questions.map((q) => {
    let attempted = 0
    let correct = 0
    for (const att of attempts) {
      const sel = att.answers?.[q.id]
      if (sel !== undefined && sel !== null && sel !== '' && Number(sel) >= 0) {
        attempted += 1
        if (Number(sel) === Number(q.correctOption)) {
          correct += 1
        }
      }
    }
    return {
      questionId: q.id,
      questionText: q.questionText,
      attempted,
      correct,
      accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : 0,
    }
  })

  return {
    totalParticipants: attempts.length,
    uniqueUsers: bestByUser.size,
    highestScore,
    lowestScore,
    averageScore,
    averageDurationSec,
    leaderboard,
    questionStats,
  }
}

export async function submitQuizToWorker({
  quizId,
  collectionName = '',
  answers,
  durationSeconds = 0,
  idToken,
  saveAttempt = true,
}) {
  if (!idToken) {
    throw new Error('Sign in with Google to submit quiz answers to the scoring Worker.')
  }

  const response = await fetch(`${WORKER_API_URL}/api/quiz/score`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      quizId,
      collectionName,
      answers,
      durationSeconds,
      saveAttempt,
    }),
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || `Quiz scoring Worker failed with status ${response.status}`)
  }
  return data
}

export const DEFAULT_QUIZ_FILTER_CHIPS = [
  { id: 'all', labelHi: 'सभी', labelEn: 'All', tone: 'all', keywords: '' },
  { id: 'history', labelHi: 'इतिहास', labelEn: 'History', tone: 'amber', keywords: 'history, इतिहास, hist' },
  { id: 'geography', labelHi: 'भूगोल', labelEn: 'Geography', tone: 'teal', keywords: 'geography, भूगोल, geo' },
  { id: 'gk', labelHi: 'सामान्य ज्ञान', labelEn: 'GK', tone: 'violet', keywords: 'gk, सामान्य ज्ञान, general knowledge, ज्ञान, gk pyq, gk-pyq' },
]

export const DEFAULT_PRACTICE_FILTER_CHIPS = [
  { id: 'all', labelHi: 'सभी', labelEn: 'All', tone: 'all', keywords: '' },
  { id: 'civics', labelHi: 'नागरिक शास्त्र', labelEn: 'Civics', tone: 'blue', keywords: 'civics, नागरिक शास्त्र, नागरिक' },
  { id: 'history', labelHi: 'इतिहास', labelEn: 'History', tone: 'amber', keywords: 'history, इतिहास, hist' },
  { id: 'geography', labelHi: 'भूगोल', labelEn: 'Geography', tone: 'teal', keywords: 'geography, भूगोल, geo' },
  { id: 'gk', labelHi: 'करंट अफेयर्स', labelEn: 'Current Aff.', tone: 'violet', keywords: 'gk, सामान्य ज्ञान, general knowledge, ज्ञान, affairs, current affairs, समसामयिकी, करंट अफेयर्स' },
]

export const DEFAULT_QUIZ_SUB_CHIPS = {
  history: [
    { id: 'ancient', parentId: 'history', labelHi: 'प्राचीन', labelEn: 'Ancient', keywords: 'ancient, प्राचीन, prachin, indus, vedic, maurya, gupta' },
    { id: 'medieval', parentId: 'history', labelHi: 'मध्यकालीन', labelEn: 'Medieval', keywords: 'medieval, मध्यकालीन, madhyakalin, mughal, sultanate' },
    { id: 'modern', parentId: 'history', labelHi: 'आधुनिक', labelEn: 'Modern', keywords: 'modern, आधुनिक, adhunik, freedom, gandhi, revolt, 1857, independence' },
    { id: 'history-pyqp', parentId: 'history', labelHi: 'PYQP', labelEn: 'PYQP', keywords: 'history-pyqp, history pyqp, इतिहास pyqp, pyq-quiz, pyq-history, pyqp-history' },
  ],
  geography: [
    { id: 'physical-geo', parentId: 'geography', labelHi: 'भौतिक भूगोल', labelEn: 'Physical Geography', keywords: 'physical-geo, भौतिक भूगोल, physical geography, geomorphology, climatology, oceanography' },
    { id: 'human-geo', parentId: 'geography', labelHi: 'मानव भूगोल', labelEn: 'Human Geography', keywords: 'human-geo, मानव भूगोल, human geography, population, settlement, economic geography' },
    { id: 'india-geo', parentId: 'geography', labelHi: 'भारत', labelEn: 'India', keywords: 'india-geo, india, भारत, भारत का भूगोल, indian geography, bharat' },
    { id: 'geography-pyqp', parentId: 'geography', labelHi: 'PYQP', labelEn: 'PYQP', keywords: 'geography-pyqp, geography pyqp, भूगोल pyqp, pyqp-geography, pyq-geography' },
  ],
  gk: [
    { id: 'polity', parentId: 'gk', labelHi: 'राजनीति', labelEn: 'Polity', keywords: 'polity, राजनीति, भारतीय राजव्यवस्था, constitution, संविधान, politics' },
    { id: 'economics', parentId: 'gk', labelHi: 'अर्थशास्त्र', labelEn: 'Economics', keywords: 'economics, अर्थशास्त्र, economy, अर्थव्यवस्था' },
    { id: 'science', parentId: 'gk', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'science, विज्ञान, physics, chemistry, biology, भौतिक, रसायन, जीव' },
    { id: 'computer', parentId: 'gk', labelHi: 'कंप्यूटर', labelEn: 'Computer', keywords: 'computer, कंप्यूटर, software, hardware, internet' },
    { id: 'gk-pyqp', parentId: 'gk', labelHi: 'PYQP', labelEn: 'PYQP', keywords: 'gk-pyqp, gk pyqp, सामान्य ज्ञान pyqp, pyqp-gk, pyq-gk' },
  ],
}

export const DEFAULT_NCERT_FILTER_CHIPS = [
  { id: 'all', labelHi: 'सभी', labelEn: 'All', tone: 'all', keywords: '' },
  {
    id: 'geography',
    labelHi: 'भूगोल',
    labelEn: 'Geography',
    tone: 'teal',
    keywords: 'geography, भूगोल, geo, 11 भौतिक भूगोल, 11 भारत, 11 प्रयोगात्मक, 12 मानव भूगोल, 12 भारत, 12 प्रयोगात्मक',
  },
  {
    id: 'history',
    labelHi: 'इतिहास',
    labelEn: 'History',
    tone: 'amber',
    keywords: 'history, इतिहास, hist, 12.1, 12.2, 12.3',
  },
]

export const DEFAULT_NCERT_SUB_CHIPS = {
  geography: [
    { id: 'ncert-11-bhautik-bhugol', parentId: 'geography', labelHi: '11 भौतिक भूगोल', labelEn: '11 भौतिक भूगोल', keywords: 'ncert-11-bhautik-bhugol, 11 भौतिक भूगोल, भौतिक भूगोल, 11th physical' },
    { id: 'ncert-11-bharat', parentId: 'geography', labelHi: '11 भारत', labelEn: '11 भारत', keywords: 'ncert-11-bharat, 11 भारत, 11th india' },
    { id: 'ncert-11-prayogatmak', parentId: 'geography', labelHi: '11 प्रयोगात्मक', labelEn: '11 प्रयोगात्मक', keywords: 'ncert-11-prayogatmak, 11 प्रयोगात्मक, 11th practical' },
    { id: 'ncert-12-manav-bhugol', parentId: 'geography', labelHi: '12 मानव भूगोल', labelEn: '12 मानव भूगोल', keywords: 'ncert-12-manav-bhugol, 12 मानव भूगोल, मानव भूगोल, 12th human' },
    { id: 'ncert-12-bharat', parentId: 'geography', labelHi: '12 भारत', labelEn: '12 भारत', keywords: 'ncert-12-bharat, 12 भारत, 12th india' },
    { id: 'ncert-12-prayogatmak', parentId: 'geography', labelHi: '12 प्रयोगात्मक', labelEn: '12 प्रयोगात्मक', keywords: 'ncert-12-prayogatmak, 12 प्रयोगात्मक, 12th practical' },
  ],
  history: [
    { id: 'ncert-12-1', parentId: 'history', labelHi: '12.1', labelEn: '12.1', keywords: 'ncert-12-1, 12.1' },
    { id: 'ncert-12-2', parentId: 'history', labelHi: '12.2', labelEn: '12.2', keywords: 'ncert-12-2, 12.2' },
    { id: 'ncert-12-3', parentId: 'history', labelHi: '12.3', labelEn: '12.3', keywords: 'ncert-12-3, 12.3' },
  ],
}

export const DEFAULT_NCERT_BOOKS_FILTER_CHIPS = [
  { id: 'all', labelHi: 'सभी', labelEn: 'All', tone: 'all', keywords: '' },
  { id: 'class-6', labelHi: 'कक्षा 6', labelEn: 'Class 6', tone: 'emerald', keywords: 'class-6, class 6, कक्षा 6' },
  { id: 'class-7', labelHi: 'कक्षा 7', labelEn: 'Class 7', tone: 'teal', keywords: 'class-7, class 7, कक्षा 7' },
  { id: 'class-8', labelHi: 'कक्षा 8', labelEn: 'Class 8', tone: 'blue', keywords: 'class-8, class 8, कक्षा 8' },
  { id: 'class-9', labelHi: 'कक्षा 9', labelEn: 'Class 9', tone: 'indigo', keywords: 'class-9, class 9, कक्षा 9' },
  { id: 'class-10', labelHi: 'कक्षा 10', labelEn: 'Class 10', tone: 'purple', keywords: 'class-10, class 10, कक्षा 10' },
  { id: 'class-11', labelHi: 'कक्षा 11', labelEn: 'Class 11', tone: 'amber', keywords: 'class-11, class 11, कक्षा 11' },
  { id: 'class-12', labelHi: 'कक्षा 12', labelEn: 'Class 12', tone: 'rose', keywords: 'class-12, class 12, कक्षा 12' },
]

export const DEFAULT_NCERT_BOOKS_SUB_CHIPS = {
  'class-6': [
    { id: 'class-6-social-science', parentId: 'class-6', labelHi: 'सामाजिक विज्ञान', labelEn: 'Social Science', keywords: 'class-6-social-science, social-science, social science, सामाजिक विज्ञान' },
    { id: 'class-6-science', parentId: 'class-6', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'class-6-science, science, विज्ञान' },
  ],
  'class-7': [
    { id: 'class-7-social-science', parentId: 'class-7', labelHi: 'सामाजिक विज्ञान', labelEn: 'Social Science', keywords: 'class-7-social-science, social-science, social science, सामाजिक विज्ञान' },
    { id: 'class-7-science', parentId: 'class-7', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'class-7-science, science, विज्ञान' },
  ],
  'class-8': [
    { id: 'class-8-social-science', parentId: 'class-8', labelHi: 'सामाजिक विज्ञान', labelEn: 'Social Science', keywords: 'class-8-social-science, social-science, social science, सामाजिक विज्ञान' },
    { id: 'class-8-science', parentId: 'class-8', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'class-8-science, science, विज्ञान' },
  ],
  'class-9': [
    { id: 'class-9-social-science', parentId: 'class-9', labelHi: 'सामाजिक विज्ञान', labelEn: 'Social Science', keywords: 'class-9-social-science, social-science, social science, सामाजिक विज्ञान' },
    { id: 'class-9-science', parentId: 'class-9', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'class-9-science, science, विज्ञान' },
  ],
  'class-10': [
    { id: 'class-10-social-science', parentId: 'class-10', labelHi: 'सामाजिक विज्ञान', labelEn: 'Social Science', keywords: 'class-10-social-science, social-science, social science, सामाजिक विज्ञान' },
    { id: 'class-10-science', parentId: 'class-10', labelHi: 'विज्ञान', labelEn: 'Science', keywords: 'class-10-science, science, विज्ञान' },
  ],
  'class-11': [
    { id: 'class-11-history', parentId: 'class-11', labelHi: 'इतिहास', labelEn: 'History', keywords: 'class-11-history, history, इतिहास' },
    { id: 'class-11-geography', parentId: 'class-11', labelHi: 'भूगोल', labelEn: 'Geography', keywords: 'class-11-geography, geography, भूगोल' },
    { id: 'class-11-civics', parentId: 'class-11', labelHi: 'नागरिक शास्त्र', labelEn: 'Civics', keywords: 'class-11-civics, civics, नागरिक शास्त्र, political science' },
  ],
  'class-12': [
    { id: 'class-12-history', parentId: 'class-12', labelHi: 'इतिहास', labelEn: 'History', keywords: 'class-12-history, history, इतिहास' },
    { id: 'class-12-geography', parentId: 'class-12', labelHi: 'भूगोल', labelEn: 'Geography', keywords: 'class-12-geography, geography, भूगोल' },
    { id: 'class-12-civics', parentId: 'class-12', labelHi: 'नागरिक शास्त्र', labelEn: 'Civics', keywords: 'class-12-civics, civics, नागरिक शास्त्र, political science' },
  ],
}

function mergeSubChips(baseList = [], customList = []) {
  const seen = new Set()
  const out = []
  ;[...baseList, ...customList].forEach((sub) => {
    if (!sub || !sub.id || seen.has(sub.id)) return
    seen.add(sub.id)
    out.push(sub)
  })
  return out
}

export function getQuizSubChips(filterId, chipsList = DEFAULT_QUIZ_FILTER_CHIPS, mode = 'quiz') {
  if (!filterId || filterId === 'all') return []
  const norm = String(filterId).toLowerCase().trim()
  const subMap =
    mode === 'ncert_books'
      ? DEFAULT_NCERT_BOOKS_SUB_CHIPS
      : mode === 'ncert'
        ? DEFAULT_NCERT_SUB_CHIPS
        : DEFAULT_QUIZ_SUB_CHIPS
  const chip = Array.isArray(chipsList) ? chipsList.find((c) => c && c.id === filterId) : null
  const customSubs = Array.isArray(chip?.subChips) ? chip.subChips : []
  if (subMap[norm]) return mergeSubChips(subMap[norm], customSubs)
  if (chip) {
    const en = String(chip.labelEn || '').toLowerCase().trim()
    const hi = String(chip.labelHi || '').toLowerCase().trim()
    if (mode === 'ncert_books') {
      return customSubs
    }
    if (en === 'history' || hi === 'इतिहास') return mergeSubChips(subMap.history || [], customSubs)
    if (en === 'geography' || hi === 'भूगोल') return mergeSubChips(subMap.geography || [], customSubs)
    if (mode !== 'ncert' && (en === 'gk' || en === 'gk pyq' || hi === 'सामान्य ज्ञान' || hi === 'gk pyq')) {
      return mergeSubChips(subMap.gk || [], customSubs)
    }
    return customSubs
  }
  return []
}

const ALL_SUB_CHIPS = [
  ...Object.values(DEFAULT_QUIZ_SUB_CHIPS).flat(),
  ...Object.values(DEFAULT_NCERT_SUB_CHIPS).flat(),
  ...Object.values(DEFAULT_NCERT_BOOKS_SUB_CHIPS).flat(),
]

function matchesSingleChipOrSub(combined, chipObj) {
  if (!chipObj) return false
  if (chipObj.id && combined.includes(String(chipObj.id).toLowerCase())) return true
  if (chipObj.keywords && typeof chipObj.keywords === 'string' && chipObj.keywords.trim()) {
    const kwList = chipObj.keywords.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean)
    if (kwList.some((kw) => combined.includes(kw))) return true
  }
  const labelHi = String(chipObj.labelHi || '').toLowerCase().trim()
  const labelEn = String(chipObj.labelEn || '').toLowerCase().trim()
  const isScopedPyqp = String(chipObj.id || '').endsWith('-pyqp')
  if (!isScopedPyqp) {
    if (labelHi && combined.includes(labelHi)) return true
    if (labelEn && combined.includes(labelEn)) return true
  }
  return false
}

export function matchesQuizCategory(quiz, filterId, chipsList = DEFAULT_QUIZ_FILTER_CHIPS, mode = 'quiz') {
  if (!quiz || typeof quiz !== 'object') return false
  if (!filterId || filterId === 'all') return true
  const target = String(filterId).toLowerCase().trim()
  const cat = String(quiz.category || '').toLowerCase()
  const subCat = String(quiz.subCategory || quiz.subcategory || '').toLowerCase()
  const subj = String(quiz.subject || '').toLowerCase()
  const title = String(quiz.title || '').toLowerCase()
  const desc = String(quiz.description || '').toLowerCase()
  const catSubjCombined = `${cat} ${subCat} ${subj}`.trim()
  const combined = `${cat} ${subCat} ${subj} ${title} ${desc}`

  const customSubChips = Array.isArray(chipsList)
    ? chipsList.flatMap((c) => (Array.isArray(c?.subChips) ? c.subChips : []))
    : []
  const subChip = [...ALL_SUB_CHIPS, ...customSubChips].find((s) => s.id === target)
  if (subChip) {
    if (subChip.parentId && !matchesQuizCategory(quiz, subChip.parentId, chipsList, mode)) {
      return false
    }
    if (matchesSingleChipOrSub(combined, subChip)) return true
    if (subChip.id.endsWith('-pyqp')) {
      return combined.includes('pyqp')
    }
    return false
  }

  const chip = Array.isArray(chipsList) ? chipsList.find((c) => c && c.id === filterId) : null
  if (chip && matchesSingleChipOrSub(combined, chip)) {
    return true
  }

  // Only match child sub-chips against category/subject fields so generic words in titles
  // (e.g. "भारत" in a Polity quiz) do not leak into another subject like Geography.
  const childSubChips = getQuizSubChips(filterId, chipsList, mode)
  if (catSubjCombined && childSubChips.some((sub) => matchesSingleChipOrSub(catSubjCombined, sub))) {
    return true
  }

  if (target === 'history' || target === 'इतिहास') {
    return combined.includes('hist') || combined.includes('इतिहास')
  }
  if (target === 'geography' || target === 'भूगोल') {
    return combined.includes('geo') || combined.includes('भूगोल')
  }
  if (target === 'civics' || target === 'नागरिक शास्त्र') {
    return combined.includes('civic') || combined.includes('नागरिक')
  }
  if (target === 'gk' || target === 'gk pyq' || target === 'gk-pyq' || target === 'सामान्य ज्ञान' || target === 'ज्ञान') {
    return (
      combined.includes('gk') ||
      combined.includes('सामान्य') ||
      combined.includes('ज्ञान') ||
      combined.includes('general')
    )
  }
  if (target === 'affairs' || target === 'current' || target === 'समसामयिकी') {
    return (
      combined.includes('affair') ||
      combined.includes('समसामयिकी') ||
      combined.includes('current')
    )
  }

  return combined.includes(target)
}

function getDefaultFilterChipsForDoc(docId = 'quiz_filter_chips') {
  if (docId === 'ncert_books_filter_chips') return DEFAULT_NCERT_BOOKS_FILTER_CHIPS
  if (docId === 'ncert_filter_chips') return DEFAULT_NCERT_FILTER_CHIPS
  if (docId === 'practice_filter_chips') return DEFAULT_PRACTICE_FILTER_CHIPS
  return DEFAULT_QUIZ_FILTER_CHIPS
}

function extractFilterChips(raw, docId = 'quiz_filter_chips') {
  const list = Array.isArray(raw?.chips)
    ? raw.chips
    : raw?.chips && typeof raw.chips === 'object'
      ? normalizeRtdbList(raw.chips)
      : Array.isArray(raw)
        ? raw
        : []
  if (list.length === 0) return getDefaultFilterChipsForDoc(docId)
  if (docId === 'quiz_filter_chips') {
    return list
      .filter((c) => c && c.id !== 'affairs')
      .map((c) => {
        if (c.id === 'gk') {
          const en = String(c.labelEn || '').trim().toLowerCase()
          const hi = String(c.labelHi || '').trim().toLowerCase()
          const isPyqLabel = en === 'gk pyq' || hi === 'gk pyq'
          return {
            ...c,
            labelHi: isPyqLabel ? 'सामान्य ज्ञान' : (c.labelHi || 'सामान्य ज्ञान'),
            labelEn: isPyqLabel ? 'GK' : (c.labelEn || 'GK'),
            keywords: c.keywords || 'gk, सामान्य ज्ञान, general knowledge, ज्ञान, gk pyq, gk-pyq',
          }
        }
        return c
      })
  }
  if (docId === 'practice_filter_chips') {
    const filtered = list
      .filter((c) => c && c.id !== 'affairs')
      .map((c) => {
        if (c.id === 'gk') {
          const en = String(c.labelEn || '').trim().toLowerCase()
          const hi = String(c.labelHi || '').trim().toLowerCase()
          const isLegacyGk = en === 'gk' || hi === 'सामान्य ज्ञान'
          return {
            ...c,
            labelHi: isLegacyGk ? 'करंट अफेयर्स' : (c.labelHi || 'करंट अफेयर्स'),
            labelEn: isLegacyGk ? 'Current Aff.' : (c.labelEn || 'Current Aff.'),
            keywords:
              c.keywords ||
              'gk, सामान्य ज्ञान, general knowledge, ज्ञान, affairs, current affairs, समसामयिकी, करंट अफेयर्स',
          }
        }
        return c
      })
    const ensureChip = (chipId, afterId) => {
      if (filtered.some((c) => c && c.id === chipId)) return
      const defaultChip = DEFAULT_PRACTICE_FILTER_CHIPS.find((c) => c.id === chipId)
      if (!defaultChip) return
      const afterIdx = afterId ? filtered.findIndex((c) => c && c.id === afterId) : -1
      if (afterIdx >= 0) {
        filtered.splice(afterIdx + 1, 0, defaultChip)
      } else {
        filtered.push(defaultChip)
      }
    }
    ensureChip('civics', 'geography')
    ensureChip('gk', 'civics')
    return filtered
  }
  return list
}

async function fetchQuizFilterChipsFromFirestore(docId = 'quiz_filter_chips') {
  const fallback = getDefaultFilterChipsForDoc(docId)
  if (!db) return fallback
  try {
    const snap = await getDoc(doc(db, 'website_settings', docId))
    if (snap.exists()) {
      return extractFilterChips(snap.data(), docId)
    }
  } catch (err) {
    console.warn('[eduService] fetchQuizFilterChipsFromFirestore error:', err)
  }
  return fallback
}

export async function getQuizFilterChips(docId = 'quiz_filter_chips') {
  const safeDocId = toSafeRtdbKey(docId || 'quiz_filter_chips')
  try {
    return await readWithRtdbFallback({
      rtdbPath: `settings/${safeDocId}`,
      normalizeRtdb: (raw) => extractFilterChips(raw, safeDocId),
      toRtdbPayload: (chips) => ({ chips, updatedAtMs: Date.now() }),
      firestoreFetcher: () => fetchQuizFilterChipsFromFirestore(safeDocId),
    })
  } catch (err) {
    console.warn('[eduService] getQuizFilterChips error:', err)
    return getDefaultFilterChipsForDoc(safeDocId)
  }
}

export function subscribeQuizFilterChips(onUpdate, docId = 'quiz_filter_chips') {
  const safeDocId = toSafeRtdbKey(docId || 'quiz_filter_chips')
  return subscribeRtdbNode({
    rtdbPath: `settings/${safeDocId}`,
    normalizeRtdb: (raw) => extractFilterChips(raw, safeDocId),
    firestoreFetcher: () => fetchQuizFilterChipsFromFirestore(safeDocId),
    toRtdbPayload: (chips) => ({ chips, updatedAtMs: Date.now() }),
    onData: onUpdate,
    onError: (err) => {
      console.warn('[eduService] subscribeQuizFilterChips error:', err)
      onUpdate(getDefaultFilterChipsForDoc(safeDocId))
    },
  })
}

export async function saveQuizFilterChips(chips, user, docId = 'quiz_filter_chips') {
  const firestore = ensureDb()
  const safeDocId = toSafeRtdbKey(docId || 'quiz_filter_chips')
  const normalizedChips = Array.isArray(chips) ? chips : getDefaultFilterChipsForDoc(safeDocId)
  const actor = user?.email || user?.displayName || 'admin'
  const payload = {
    chips: normalizedChips,
    updatedAt: serverTimestamp(),
    updatedBy: actor,
  }
  await setDoc(doc(firestore, 'website_settings', safeDocId), payload, { merge: true })
  await writeRtdbNode(`settings/${safeDocId}`, {
    chips: normalizedChips,
    updatedAtMs: Date.now(),
    updatedBy: actor,
  })
  return payload
}
