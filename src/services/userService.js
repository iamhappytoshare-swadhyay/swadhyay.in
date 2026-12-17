import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { auth, db } from '../firebase.js'
import { WORKER_API_URL } from '../config/constants.js'
import { callWorkerApi } from './adminApi.js'
import { logActivity } from './auditService.js'
import { toMillis } from '../utils/slugify.js'
import { normalizeRtdbList } from './rtdbHelper.js'

function ensureDb() {
  if (!db) throw new Error('Firestore is not configured.')
  return db
}

async function fetchD1AdminAttempts() {
  if (!WORKER_API_URL || !auth?.currentUser) return []
  try {
    const token = await auth.currentUser.getIdToken()
    const res = await fetch(`${WORKER_API_URL}/api/admin/attempts`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!res.ok) return []
    const data = await res.json()
    return data?.ok && Array.isArray(data.items) ? data.items : []
  } catch {
    return []
  }
}

async function fetchD1AdminProfiles() {
  if (!WORKER_API_URL || !auth?.currentUser) return new Map()
  try {
    const token = await auth.currentUser.getIdToken()
    const res = await fetch(`${WORKER_API_URL}/api/admin/profiles`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!res.ok) return new Map()
    const data = await res.json()
    const map = new Map()
    if (data?.ok && Array.isArray(data.items)) {
      data.items.forEach((p) => {
        if (p?.studentCode) map.set(String(p.studentCode).trim(), p)
      })
    }
    return map
  } catch {
    return new Map()
  }
}

export async function listLiveUserPresence() {
  if (!WORKER_API_URL || !auth?.currentUser) return new Map()
  try {
    const token = await auth.currentUser.getIdToken()
    const res = await fetch(`${WORKER_API_URL}/api/admin/presence`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!res.ok) return new Map()
    const data = await res.json()
    const map = new Map()
    if (data?.ok && Array.isArray(data.items)) {
      data.items.forEach((item) => {
        if (item?.studentCode) {
          map.set(String(item.studentCode).trim(), item)
        }
      })
    }
    return map
  } catch {
    return new Map()
  }
}

export async function syncGlobalLeaderboardFromUsers(usersList = []) {
  if (!WORKER_API_URL || !auth?.currentUser || !Array.isArray(usersList) || usersList.length === 0) {
    return null
  }
  const entries = usersList
    .filter((u) => Array.isArray(u.quizHistory) && u.quizHistory.length > 0)
    .map((u) => {
      const totalScore = u.quizHistory.reduce(
        (sum, attempt) => sum + Math.max(0, Number(attempt.score ?? attempt.marksObtained ?? 0) || 0),
        0,
      )
      return {
        uid: u.uid || `code_${u.studentCode}`,
        studentCode: u.studentCode || '',
        name: u.displayName || `Student #${u.studentCode}`,
        score: Math.round(totalScore * 100) / 100,
        totalQuizzes: u.quizHistory.length,
      }
    })
    .filter((e) => e.totalQuizzes > 0 && e.score > 0)

  if (entries.length === 0) return null
  try {
    const token = await auth.currentUser.getIdToken()
    const res = await fetch(`${WORKER_API_URL}/api/admin/leaderboard/rebuild`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ entries }),
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

let legacyFirestoreDocsCache = null
let legacyFirestoreDocsTs = 0
const LEGACY_FIRESTORE_CACHE_TTL_MS = 2 * 60 * 60 * 1000 // 2 hours (historical data)

async function fetchLegacyFirestoreAttemptsCached(firestore) {
  const now = Date.now()
  if (legacyFirestoreDocsCache && now - legacyFirestoreDocsTs < LEGACY_FIRESTORE_CACHE_TTL_MS) {
    return legacyFirestoreDocsCache
  }
  try {
    const raw = localStorage.getItem('swadhyay_admin_legacy_attempts_v1')
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && now - Number(parsed.ts || 0) < LEGACY_FIRESTORE_CACHE_TTL_MS && Array.isArray(parsed.items)) {
        legacyFirestoreDocsCache = parsed.items
        legacyFirestoreDocsTs = parsed.ts
        return parsed.items
      }
    }
  } catch {}

  const [attemptsSnap, resultsSnap] = await Promise.all([
    getDocs(collection(firestore, 'quiz_attempts')).catch(() => ({ docs: [] })),
    getDocs(collection(firestore, 'quiz_results')).catch(() => ({ docs: [] })),
  ])

  const normalizeDoc = (d) => {
    const data = d.data() || {}
    return {
      ...data,
      id: d.id,
      createdAt: toMillis(data.createdAt) || data.createdAt || 0,
      updatedAt: toMillis(data.updatedAt) || data.updatedAt || 0,
      submittedAt: toMillis(data.submittedAt) || data.submittedAt || 0,
    }
  }

  const items = [...attemptsSnap.docs.map(normalizeDoc), ...resultsSnap.docs.map(normalizeDoc)]
  legacyFirestoreDocsCache = items
  legacyFirestoreDocsTs = now
  try {
    localStorage.setItem('swadhyay_admin_legacy_attempts_v1', JSON.stringify({ ts: now, items }))
  } catch {}
  return items
}

export async function listRegisteredUsersWithStats() {
  const firestore = ensureDb()
  const [legacyDocs, d1Attempts, d1Profiles] = await Promise.all([
    fetchLegacyFirestoreAttemptsCached(firestore),
    fetchD1AdminAttempts(),
    fetchD1AdminProfiles(),
  ])
  const rtdbStudents = null

  const seenQuizSignatures = new Set()
  const byCode = new Map()

  const ensureEntry = (code) => {
    if (!byCode.has(code)) {
      byCode.set(code, {
        studentCode: code,
        earliestMs: 0,
        latestMs: 0,
        claimName: '',
        profileTs: -1,
        profileData: null,
        attemptNameTs: -1,
        attemptName: '',
        bookmarksTs: -1,
        bookmarks: [],
        downloadsTs: -1,
        downloads: [],
        oneLinerReadsTs: -1,
        oneLinerReads: [],
        quizHistory: [],
      })
    }
    return byCode.get(code)
  }

  const allDocs = [
    ...d1Attempts.map((item) => ({ id: item.id, data: () => item })),
    ...legacyDocs.map((item) => ({ id: item.id, data: () => item })),
  ]
  allDocs.forEach((d) => {
    const r = { id: d.id, ...d.data() }
    const rawUid = String(r.uid || r.userId || '').trim()
    const rawCode = String(r.studentCode || '').trim().replace(/\D/g, '').slice(0, 8)
    const code = /^(?:\d{6}|\d{8})$/.test(rawCode)
      ? rawCode
      : rawUid.startsWith('code_') && /^(?:\d{6}|\d{8})$/.test(rawUid.slice(5))
        ? rawUid.slice(5)
        : ''

    if (!code) return

    const entry = ensureEntry(code)
    const ts =
      Number(r.updatedAtMs) ||
      Number(r.createdAtMs) ||
      toMillis(r.submittedAt) ||
      toMillis(r.createdAt) ||
      toMillis(r.updatedAt) ||
      toMillis(r.date) ||
      0

    if (ts) {
      if (!entry.earliestMs || ts < entry.earliestMs) entry.earliestMs = ts
      if (!entry.latestMs || ts > entry.latestMs) entry.latestMs = ts
    }

    if (r.recordType === 'student_id_claim') {
      const cname = String(r.studentName || r.displayName || r.name || '').trim()
      if (cname && cname !== 'Student' && cname !== 'Guest') {
        entry.claimName = cname
      }
      return
    }

    if (r.recordType === 'student_profile_data') {
      if (ts >= entry.profileTs) {
        entry.profileTs = ts
        entry.profileData = {
          displayName: String(r.displayName || '').trim(),
          studyClass: String(r.studyClass || '').trim(),
          targetExam: String(r.targetExam || '').trim(),
          phone: String(r.phone || '').trim(),
          bio: String(r.bio || '').trim(),
        }
      }
      return
    }

    if (r.recordType === 'student_bookmarks') {
      if (ts >= entry.bookmarksTs && Array.isArray(r.bookmarks)) {
        entry.bookmarksTs = ts
        entry.bookmarks = r.bookmarks
      }
      return
    }

    if (r.recordType === 'student_downloads') {
      if (ts >= entry.downloadsTs && Array.isArray(r.downloads)) {
        entry.downloadsTs = ts
        entry.downloads = r.downloads
      }
      return
    }

    // Regular quiz attempt / result
    const pName = String(r.studentName || r.userName || r.name || r.displayName || '').trim()
    if (pName && pName !== 'Student' && pName !== 'Guest' && ts >= entry.attemptNameTs) {
      entry.attemptNameTs = ts
      entry.attemptName = pName
    }

    const dateStr = r.date || ''
    const scoreVal = Number(r.score ?? r.marksObtained ?? 0)
    const timeVal = Number(r.timeTakenSec ?? r.timeTakenSeconds ?? 0)
    const quizIdVal = String(r.quizId || r.quizTitle || 'quiz').trim()
    const resolvedTs = ts || (dateStr ? Date.parse(dateStr) : 0) || 0
    const bucket2m = resolvedTs ? Math.floor(resolvedTs / 120000) : 0
    const signature = bucket2m
      ? `${code}_${quizIdVal}_${scoreVal}_${timeVal}_${bucket2m}`
      : `${code}_${d.id}`

    if (seenQuizSignatures.has(signature)) return
    seenQuizSignatures.add(signature)

    entry.quizHistory.push({
      ...r,
      id: d.id,
      quizTitle: r.quizTitle || r.quizName || r.quizId || 'Practice Quiz',
      quizId: r.quizId || '',
      submittedAt: resolvedTs || r.date || null,
      createdAt: resolvedTs || r.date || null,
      score: r.score ?? r.marksObtained ?? 0,
      maxScore: r.maxScore ?? r.totalMarks ?? r.totalQuestions ?? 0,
      percentage: r.percentage ?? r.accuracy ?? 0,
      durationSeconds: r.durationSeconds ?? r.timeTakenSec ?? r.timeTakenSeconds ?? 0,
    })
  })

  // Ensure users who registered/updated their 6/8-digit profile in D1 also appear
  d1Profiles.forEach((prof, rawCode) => {
    const code = String(rawCode || '').trim().replace(/\D/g, '').slice(0, 8)
    if (!/^(?:\d{6}|\d{8})$/.test(code)) return
    const entry = ensureEntry(code)
    const pts = Number(prof?.updatedAtMs || 0)
    if (pts) {
      if (!entry.earliestMs || pts < entry.earliestMs) entry.earliestMs = pts
      if (!entry.latestMs || pts > entry.latestMs) entry.latestMs = pts
    }
  })

  if (rtdbStudents && typeof rtdbStudents === 'object') {
    Object.entries(rtdbStudents).forEach(([rawKey, studentNode]) => {
      const code = String(rawKey || '').trim().replace(/\D/g, '').slice(0, 8)
      if (!/^(?:\d{6}|\d{8})$/.test(code) || !studentNode || typeof studentNode !== 'object') return
      const entry = ensureEntry(code)

      const claim = studentNode.claim
      if (claim && typeof claim === 'object') {
        const cname = String(claim.studentName || '').trim()
        if (cname && cname !== 'Student' && cname !== 'Guest' && !entry.claimName) {
          entry.claimName = cname
        }
        const cts = Number(claim.createdAtMs || 0)
        if (cts) {
          if (!entry.earliestMs || cts < entry.earliestMs) entry.earliestMs = cts
          if (!entry.latestMs || cts > entry.latestMs) entry.latestMs = cts
        }
      }

      const prof = studentNode.profile
      if (prof && typeof prof === 'object' && !prof.empty) {
        const pts = Number(prof.updatedAtMs || 0)
        if (pts >= entry.profileTs) {
          entry.profileTs = pts
          entry.profileData = {
            displayName: String(prof.displayName || '').trim(),
            studyClass: String(prof.studyClass || '').trim(),
            targetExam: String(prof.targetExam || '').trim(),
            phone: String(prof.phone || '').trim(),
            bio: String(prof.bio || '').trim(),
          }
        }
        if (pts && pts > entry.latestMs) entry.latestMs = pts
      }

      const bm = studentNode.bookmarks
      if (bm && typeof bm === 'object') {
        const bts = Number(bm.updatedAtMs || 0)
        const items = normalizeRtdbList(bm.items)
        if (bts >= entry.bookmarksTs && (items.length > 0 || bm.count === 0)) {
          entry.bookmarksTs = bts
          entry.bookmarks = items
        }
        if (bts && bts > entry.latestMs) entry.latestMs = bts
      }

      const dl = studentNode.downloads
      if (dl && typeof dl === 'object') {
        const dts = Number(dl.updatedAtMs || 0)
        const items = normalizeRtdbList(dl.items)
        if (dts >= entry.downloadsTs && (items.length > 0 || dl.count === 0)) {
          entry.downloadsTs = dts
          entry.downloads = items
        }
        if (dts && dts > entry.latestMs) entry.latestMs = dts
      }

      const olr = studentNode.oneLinerReads
      if (olr && typeof olr === 'object') {
        const ots = Number(olr.updatedAtMs || 0)
        const items = normalizeRtdbList(olr.items)
        if (ots >= entry.oneLinerReadsTs && (items.length > 0 || olr.count === 0)) {
          entry.oneLinerReadsTs = ots
          entry.oneLinerReads = items
        }
        if (ots && ots > entry.latestMs) entry.latestMs = ots
      }
    })
  }

  return Array.from(byCode.values())
    .map((entry) => {
      const sortedQuizzes = entry.quizHistory.sort(
        (a, b) =>
          (toMillis(b.submittedAt) || toMillis(b.createdAt) || toMillis(b.date) || Number(b.createdAtMs || 0)) -
          (toMillis(a.submittedAt) || toMillis(a.createdAt) || toMillis(a.date) || Number(a.createdAtMs || 0)),
      )
      const sortedOneLinerReads = [...entry.oneLinerReads].sort(
        (a, b) => toMillis(b?.readAt) - toMillis(a?.readAt),
      )
      const oneLinerBookmarksCount = entry.bookmarks.filter(
        (b) => b && b.type === 'oneliner',
      ).length
      const d1Prof = d1Profiles.get(entry.studentCode) || null
      const p = entry.profileData || {}
      const displayName =
        (d1Prof?.displayName || '').trim() ||
        p.displayName ||
        entry.attemptName ||
        entry.claimName ||
        `Student #${entry.studentCode}`
      const studyClass = (d1Prof?.studyClass || '').trim() || p.studyClass || ''
      const targetExam = (d1Prof?.targetExam || '').trim() || p.targetExam || ''
      const phone = (d1Prof?.phone || '').trim() || p.phone || ''
      const bio = (d1Prof?.bio || '').trim() || p.bio || ''
      return {
        id: entry.studentCode,
        uid: `code_${entry.studentCode}`,
        studentCode: entry.studentCode,
        isUniqueIdUser: true,
        displayName,
        email: '',
        photoURL: '',
        role: 'student',
        accountStatus: 'active',
        studyClass,
        targetExam,
        phone,
        bio,
        userGroup: targetExam || studyClass || 'General',
        firstLoginAt: entry.earliestMs ? new Date(entry.earliestMs) : null,
        createdAt: entry.earliestMs ? new Date(entry.earliestMs) : null,
        lastLoginAt: entry.latestMs ? new Date(entry.latestMs) : null,
        quizAttemptsCount: sortedQuizzes.length,
        bookmarksCount: entry.bookmarks.length,
        oneLinerBookmarksCount,
        oneLinerReadsCount: sortedOneLinerReads.length,
        downloadsCount: entry.downloads.length,
        quizHistory: sortedQuizzes,
        bookmarks: entry.bookmarks,
        oneLinerReadHistory: sortedOneLinerReads,
        downloadHistory: entry.downloads.map((dl, idx) => ({
          id: dl.id || `dl_${idx}`,
          targetTitle: dl.title || dl.id || 'Study Material',
          category: dl.category || dl.type || 'Document',
          createdAt: dl.downloadedAt || null,
        })),
      }
    })
    .sort(
      (a, b) =>
        toMillis(b.lastLoginAt || b.createdAt) - toMillis(a.lastLoginAt || a.createdAt),
    )
}

export async function updateUserAccountStatus(uid, accountStatus) {
  return callWorkerApi('/api/admin/users/status', {
    method: 'POST',
    body: { uid, accountStatus },
  })
}

export async function updateUserDetails(uid, updates, actor) {
  const code = String(updates.studentCode || uid || '')
    .replace(/^code_/, '')
    .trim()
    .replace(/\D/g, '')
    .slice(0, 8)

  const payload = {
    studentCode: code,
    displayName: String(updates.displayName || '').trim(),
    studyClass: String(updates.studyClass || '').trim(),
    targetExam: String(updates.targetExam || '').trim(),
    phone: String(updates.phone || '').trim(),
    bio: String(updates.bio || '').trim(),
  }

  if (/^(?:\d{6}|\d{8})$/.test(code) && WORKER_API_URL) {
    await callWorkerApi('/api/admin/users/update-profile', {
      method: 'POST',
      body: payload,
    })
    try {
      sessionStorage.removeItem('swadhyay_cached_lb')
    } catch {}
    await logActivity({
      user: actor,
      role: actor?.role || 'admin',
      action: 'USER_UPDATED',
      module: 'users',
      recordId: code,
      description: `Updated profile details for #${code} (${payload.displayName || 'Student'})`,
    }).catch(() => {})
    return
  }

  const firestore = ensureDb()
  await updateDoc(doc(firestore, 'users', uid), {
    displayName: payload.displayName,
    phone: payload.phone,
    bio: payload.bio,
    userGroup: String(updates.userGroup || 'General').trim(),
    updatedAt: serverTimestamp(),
  })
  await logActivity({
    user: actor,
    role: actor?.role || 'admin',
    action: 'USER_UPDATED',
    module: 'users',
    recordId: uid,
    description: `Updated profile details for ${payload.displayName || uid}`,
  })
}

export async function deleteUserAccountDoc(uid) {
  return callWorkerApi('/api/admin/users/delete', {
    method: 'DELETE',
    body: { uid },
  })
}
