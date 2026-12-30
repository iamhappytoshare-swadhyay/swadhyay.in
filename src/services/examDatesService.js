import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { db } from '../firebase.js'
import { logActivity } from './auditService.js'
import { normalizeRtdbList, readCachedRtdbValue, readWithRtdbFallback, subscribeRtdbNode, writeRtdbNode } from './rtdbHelper.js'

const SETTINGS_COLLECTION = 'website_settings'
const EXAM_DATES_DOC_ID = 'exam_dates'
const EXAM_DATES_RTDB_PATH = 'settings/exam_dates'
const COUNTDOWN_TABLE_DOC_ID = 'exam_countdown_table'
const COUNTDOWN_TABLE_RTDB_PATH = 'settings/exam_countdown_table'

function sortExamDates(a, b) {
  const orderA = Number.isFinite(Number(a.order)) ? Number(a.order) : 9999
  const orderB = Number.isFinite(Number(b.order)) ? Number(b.order) : 9999
  if (orderA !== orderB) return orderA - orderB
  const dateA = String(a.lastDate || a.examDate || '9999-12-31')
  const dateB = String(b.lastDate || b.examDate || '9999-12-31')
  return dateA.localeCompare(dateB)
}

function normalizeExamDatesList(raw = {}) {
  const fromArray = Array.isArray(raw.examDates)
    ? raw.examDates.map((d) => String(d || '').trim()).filter(Boolean)
    : raw.examDates && typeof raw.examDates === 'object'
      ? normalizeRtdbList(raw.examDates).map((d) => String(d || '').trim()).filter(Boolean)
      : []
  const single = String(raw.examDate || '').trim()
  const merged = fromArray.length > 0 ? fromArray : single ? [single] : []
  return Array.from(new Set(merged)).sort()
}

function normalizeExamDate(raw = {}, fallbackId = '') {
  const examDates = normalizeExamDatesList(raw)
  return {
    id: String(raw.id || fallbackId || `ed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    examName: String(raw.examName || '').trim(),
    organization: String(raw.organization || '').trim(),
    category: String(raw.category || '').trim(),
    applyStartDate: String(raw.applyStartDate || '').trim(),
    lastDate: String(raw.lastDate || '').trim(),
    examDate: examDates[0] || '',
    examDates,
    examDateNote: String(raw.examDateNote || '').trim(),
    description: String(raw.description || '').trim(),
    applyUrl: String(raw.applyUrl || '').trim(),
    notificationUrl: String(raw.notificationUrl || '').trim(),
    pyqUrl: String(raw.pyqUrl || '').trim(),
    published: raw.published !== false,
    order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 10,
    updatedAtMs: Number(raw.updatedAtMs || Date.now()),
  }
}

function normalizeExamDatesPayload(raw) {
  if (!raw || typeof raw !== 'object') return []
  const list = Array.isArray(raw.items) ? raw.items : normalizeRtdbList(raw.items)
  return list.map((item, idx) => normalizeExamDate(item, `ed_${idx}`)).sort(sortExamDates)
}

async function fetchExamDatesFromFirestore() {
  if (!db) return []
  const snap = await getDoc(doc(db, SETTINGS_COLLECTION, EXAM_DATES_DOC_ID))
  if (!snap || !snap.exists()) return []
  return normalizeExamDatesPayload(snap.data() || {})
}

function toExamDatesRtdbPayload(items, updatedBy = '') {
  return {
    items,
    count: items.length,
    updatedAtMs: Date.now(),
    ...(updatedBy ? { updatedBy } : {}),
  }
}

export function getCachedPublishedExamDates() {
  const raw = readCachedRtdbValue(EXAM_DATES_RTDB_PATH)
  if (!raw) return []
  return normalizeExamDatesPayload(raw).filter((item) => item.published !== false && item.examName)
}

export async function listPublishedExamDates() {
  const items = await listExamDates()
  return (Array.isArray(items) ? items : []).filter((item) => item.published !== false && item.examName)
}

export async function listExamDates() {
  try {
    return await readWithRtdbFallback({
      rtdbPath: EXAM_DATES_RTDB_PATH,
      normalizeRtdb: normalizeExamDatesPayload,
      toRtdbPayload: (items) => toExamDatesRtdbPayload(items),
      firestoreFetcher: fetchExamDatesFromFirestore,
    })
  } catch {
    return []
  }
}

export function subscribePublishedExamDates(onData, onError) {
  return subscribeRtdbNode({
    rtdbPath: EXAM_DATES_RTDB_PATH,
    normalizeRtdb: normalizeExamDatesPayload,
    firestoreFetcher: fetchExamDatesFromFirestore,
    toRtdbPayload: (items) => toExamDatesRtdbPayload(items),
    onData: (items) => {
      const published = (Array.isArray(items) ? items : []).filter(
        (item) => item.published !== false && item.examName,
      )
      onData(published)
    },
    onError: (err) => {
      console.warn('Exam dates subscription error:', err)
      if (onError) onError(err)
    },
  })
}

export async function saveExamDate({ id, data, user }) {
  if (!db) throw new Error('Firestore is not initialized')
  const docRef = doc(db, SETTINGS_COLLECTION, EXAM_DATES_DOC_ID)
  const existing = await listExamDates()

  const itemId = id || `ed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const entry = normalizeExamDate(
    {
      ...data,
      id: itemId,
      updatedAtMs: Date.now(),
    },
    itemId,
  )

  const nextItems = (id
    ? existing.map((item) => (item.id === id ? entry : item))
    : [...existing, entry]
  ).sort(sortExamDates)
  const actor = user?.displayName || user?.email || 'Admin'

  await setDoc(
    docRef,
    {
      items: nextItems,
      updatedAt: serverTimestamp(),
      updatedBy: actor,
    },
    { merge: true },
  )
  await writeRtdbNode(EXAM_DATES_RTDB_PATH, toExamDatesRtdbPayload(nextItems, actor))

  try {
    await logActivity({
      user,
      action: id ? 'EXAM_DATE_UPDATED' : 'EXAM_DATE_CREATED',
      module: 'exam_dates',
      targetId: itemId,
      description: `${id ? 'Updated' : 'Created'} exam date entry: ${entry.examName}`,
    })
  } catch {
    // Non-fatal if audit log fails
  }

  return entry
}

export async function deleteExamDate(id, examName = '', user = null) {
  if (!db || !id) return
  const docRef = doc(db, SETTINGS_COLLECTION, EXAM_DATES_DOC_ID)
  const existing = await listExamDates()
  const nextItems = existing.filter((item) => item.id !== id)
  const actor = user?.displayName || user?.email || 'Admin'

  await setDoc(
    docRef,
    {
      items: nextItems,
      updatedAt: serverTimestamp(),
      updatedBy: actor,
    },
    { merge: true },
  )
  await writeRtdbNode(EXAM_DATES_RTDB_PATH, toExamDatesRtdbPayload(nextItems, actor))

  try {
    await logActivity({
      user,
      action: 'EXAM_DATE_DELETED',
      module: 'exam_dates',
      targetId: id,
      description: `Deleted exam date entry: ${examName || id}`,
    })
  } catch {
    // Non-fatal
  }
}

/* ==================== EXAM COUNTDOWN TABLE (3-COLUMN) ==================== */

function normalizeCountdownRows(raw) {
  if (!raw || typeof raw !== 'object') return []
  const list = Array.isArray(raw.items) ? raw.items : normalizeRtdbList(raw.items)
  return list
    .map((r, idx) => ({
      id: String(r?.id || `ec_${idx}_${Date.now()}`),
      examName: String(r?.examName || '').trim(),
      examDate: String(r?.examDate || '').trim(),
    }))
    .filter((r) => r.examName && r.examDate)
    .sort((a, b) => a.examDate.localeCompare(b.examDate))
}

async function fetchCountdownRowsFromFirestore() {
  if (!db) return []
  const snap = await getDoc(doc(db, SETTINGS_COLLECTION, COUNTDOWN_TABLE_DOC_ID))
  if (!snap || !snap.exists()) return []
  return normalizeCountdownRows(snap.data() || {})
}

export function getCachedExamCountdownRows() {
  const raw = readCachedRtdbValue(COUNTDOWN_TABLE_RTDB_PATH)
  return raw ? normalizeCountdownRows(raw) : []
}

export async function listExamCountdownRows() {
  try {
    return await readWithRtdbFallback({
      rtdbPath: COUNTDOWN_TABLE_RTDB_PATH,
      normalizeRtdb: normalizeCountdownRows,
      toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
      firestoreFetcher: fetchCountdownRowsFromFirestore,
    })
  } catch {
    return []
  }
}

export function subscribeExamCountdownRows(onData, onError) {
  return subscribeRtdbNode({
    rtdbPath: COUNTDOWN_TABLE_RTDB_PATH,
    normalizeRtdb: normalizeCountdownRows,
    firestoreFetcher: fetchCountdownRowsFromFirestore,
    toRtdbPayload: (items) => ({ items, updatedAtMs: Date.now() }),
    onData: (items) => onData(Array.isArray(items) ? items : []),
    onError: (err) => {
      if (onError) onError(err)
    },
  })
}

export async function saveExamCountdownRows(rows = [], user = null) {
  if (!db) throw new Error('Firestore is not initialized')
  const normalized = normalizeCountdownRows({ items: rows })
  const actor = user?.displayName || user?.email || 'Admin'
  await setDoc(
    doc(db, SETTINGS_COLLECTION, COUNTDOWN_TABLE_DOC_ID),
    {
      items: normalized,
      updatedAt: serverTimestamp(),
      updatedBy: actor,
    },
    { merge: true },
  )
  await writeRtdbNode(COUNTDOWN_TABLE_RTDB_PATH, {
    items: normalized,
    updatedAtMs: Date.now(),
    updatedBy: actor,
  })
  return normalized
}
