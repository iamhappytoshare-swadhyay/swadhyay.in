import { get, onValue, ref, set } from 'firebase/database'
import { auth, rtdb } from '../firebase.js'
import { WORKER_API_URL } from '../config/constants.js'
import {
  RTDB_PUBLIC_CACHE_TTL_MS,
  RTDB_QUIZ_LIST_CACHE_TTL_MS,
  RTDB_QUIZ_QUESTIONS_CACHE_TTL_MS,
} from '../config/featureFlags.js'

const rtdbMemoryCache = new Map()
const inFlightRtdbReads = new Map()
const r2Subscribers = new Map()
const RTDB_CACHE_PREFIX = 'swadhyay_rtdb_ttl_'
const RTDB_RECHECK_MIN_AGE_MS = 1500 // 1.5s debounce to coalesce same-load reads

function resolveRtdbCacheTtl(rtdbPath, explicitTtlMs) {
  if (typeof explicitTtlMs === 'number') return explicitTtlMs
  const path = String(rtdbPath || '')
  if (path.startsWith('public_cache/quiz_questions/')) return RTDB_QUIZ_QUESTIONS_CACHE_TTL_MS
  if (path.startsWith('public_cache/published_quizzes')) return RTDB_QUIZ_LIST_CACHE_TTL_MS
  if (path.startsWith('public_cache/') || path.startsWith('settings/')) return RTDB_PUBLIC_CACHE_TTL_MS
  return 0
}

function readCachedRtdbRecord(rtdbPath, ttlMs) {
  if (!ttlMs || ttlMs <= 0 || !rtdbPath) return null
  const now = Date.now()
  const mem = rtdbMemoryCache.get(rtdbPath)
  if (mem && now - mem.ts < ttlMs) {
    return mem
  }
  try {
    const raw = localStorage.getItem(`${RTDB_CACHE_PREFIX}${rtdbPath}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < ttlMs && parsed.value !== undefined) {
        rtdbMemoryCache.set(rtdbPath, { ts: parsed.ts, value: parsed.value })
        return { ts: parsed.ts, value: parsed.value }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null
}

export function readCachedRtdbValue(rtdbPath, ttlMs) {
  const effectiveTtl = resolveRtdbCacheTtl(rtdbPath, ttlMs)
  const rec = readCachedRtdbRecord(rtdbPath, effectiveTtl)
  return rec ? rec.value : null
}

function writeCachedRtdbEntry(rtdbPath, value, ttlMs) {
  if (!ttlMs || ttlMs <= 0 || !rtdbPath || value === undefined || value === null) return
  const ts = Date.now()
  rtdbMemoryCache.set(rtdbPath, { ts, value })
  try {
    localStorage.setItem(`${RTDB_CACHE_PREFIX}${rtdbPath}`, JSON.stringify({ ts, value }))
  } catch {
    // Ignore storage quota errors (in-memory cache still holds it for this session)
  }
}

export function clearAllRtdbMemoryCache() {
  rtdbMemoryCache.clear()
}

export function invalidateRtdbCache(rtdbPath) {
  if (!rtdbPath) return
  rtdbMemoryCache.delete(rtdbPath)
  try {
    localStorage.removeItem(`${RTDB_CACHE_PREFIX}${rtdbPath}`)
    if (rtdbPath.startsWith('public_cache/') || rtdbPath.startsWith('settings/')) {
      localStorage.removeItem('swadhyay_public_sync_ts')
    }
  } catch {
    // Ignore
  }
}

/**
 * Convert an arbitrary string into a valid Firebase RTDB key segment.
 */
export function toSafeRtdbKey(raw) {
  return String(raw || '')
    .trim()
    .replace(/[.#$[\]/]/g, '_')
}

/**
 * Normalize RTDB array/object list values (handles RTDB converting arrays to keyed maps).
 */
export function normalizeRtdbList(val) {
  if (Array.isArray(val)) return val.filter((item) => item !== undefined && item !== null)
  if (val && typeof val === 'object') {
    return Object.values(val).filter((item) => item !== undefined && item !== null)
  }
  return []
}

/**
 * Recursively strip undefined values and Firestore Timestamp/FieldValue sentinels
 * so payloads serialize cleanly into Firebase Realtime Database.
 */
export function sanitizeForRtdb(value) {
  if (value === undefined) return null
  if (value === null || typeof value !== 'object') return value
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value._methodName === 'serverTimestamp' || value.constructor?.name === 'ServerTimestampTransform') {
    return Date.now()
  }
  if (value instanceof Date) return value.getTime()
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForRtdb(item))
  }
  const out = {}
  for (const [k, v] of Object.entries(value)) {
    if (v === undefined) continue
    // Skip Firestore serverTimestamp() FieldValue sentinels
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.toMillis !== 'function' && Object.keys(v).length === 0 && v.constructor !== Object) {
      continue
    }
    const clean = sanitizeForRtdb(v)
    if (clean !== undefined) out[k] = clean
  }
  return out
}

function isR2CachePath(path) {
  const p = String(path || '').trim()
  return p.startsWith('public_cache/') || p.startsWith('settings/')
}

export async function readR2CacheMeta(path) {
  if (!WORKER_API_URL || !isR2CachePath(path)) return null
  try {
    const res = await fetch(
      `${WORKER_API_URL}/api/public/cache?path=${encodeURIComponent(path)}&meta=1`,
      { cache: 'no-store' },
    )
    if (!res.ok) return null
    const data = await res.json()
    if (data && data.ok) {
      return {
        exists: Boolean(data.exists),
        updatedAtMs: Number(data.updatedAtMs || 0),
      }
    }
    return null
  } catch {
    return null
  }
}

async function readR2CacheNode(path) {
  if (!WORKER_API_URL || !isR2CachePath(path)) return null
  try {
    const res = await fetch(
      `${WORKER_API_URL}/api/public/cache?path=${encodeURIComponent(path)}`,
      { cache: 'no-store' },
    )
    if (!res.ok) return null
    const data = await res.json()
    if (data && data.__r2CacheMiss) return null
    return data
  } catch {
    return null
  }
}

async function writeR2CacheNode(path, data) {
  if (!WORKER_API_URL || !isR2CachePath(path)) return false
  const currentUser = auth?.currentUser
  if (!currentUser) return false
  try {
    const token = await currentUser.getIdToken()
    if (!token) return false
    const res = await fetch(`${WORKER_API_URL}/api/admin/cache`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ path, data }),
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      console.warn(`[rtdbHelper] R2 cache PUT failed (${res.status}) for ${path}:`, errText.slice(0, 200))
    }
    return res.ok
  } catch (err) {
    console.warn(`[rtdbHelper] R2 cache PUT error for ${path}:`, err?.message || err)
    return false
  }
}

export async function readRtdbNode(path) {
  if (!rtdb || !path) return null
  try {
    const snap = await get(ref(rtdb, path))
    return snap.exists() ? snap.val() : null
  } catch {
    return null
  }
}

export async function writeRtdbNode(path, data) {
  invalidateRtdbCache(path)
  if (!path) return false
  const clean = sanitizeForRtdb(data)
  const useR2 = isR2CachePath(path)

  if (useR2) {
    const r2Ok = await writeR2CacheNode(path, clean)
    // When deleting/invalidating (clean === null), also clear any legacy RTDB node
    // so read fallback does not resurrect stale data and re-seed R2.
    if (clean === null && rtdb) {
      await set(ref(rtdb, path), null).catch(() => {})
    }
    if (r2Ok) {
      const subs = r2Subscribers.get(path)
      if (subs && subs.size > 0) {
        subs.forEach((listener) => {
          try {
            listener(clean)
          } catch {
            // Ignore subscriber errors
          }
        })
      }
      return true
    }
  }

  if (rtdb) {
    return set(ref(rtdb, path), clean)
      .then(() => true)
      .catch(() => false)
  }
  return false
}

async function resolveRawWithRtdbFallback({
  rtdbPath,
  firestoreFetcher,
  toRtdbPayload,
  seedOnMiss = true,
  effectiveTtl,
}) {
  const useR2 = isR2CachePath(rtdbPath)
  const cachedRecord = readCachedRtdbRecord(rtdbPath, effectiveTtl)
  if (cachedRecord !== null) {
    const ageMs = Date.now() - cachedRecord.ts
    const cachedVal = cachedRecord.value
    // Within short debounce window, return cached value immediately
    // For settings/general, only skip recheck if already validated in this page session
    const shouldDebounce =
      rtdbPath === 'settings/general'
        ? rtdbMemoryCache.has(rtdbPath) && ageMs < RTDB_RECHECK_MIN_AGE_MS
        : ageMs < RTDB_RECHECK_MIN_AGE_MS
    if (shouldDebounce) {
      return { raw: cachedVal, fromFallback: false }
    }
    // Lightweight version check: R2 HEAD metadata (~40 bytes) or RTDB updatedAtMs (~13 bytes)
    if (cachedVal && typeof cachedVal === 'object' && typeof cachedVal.updatedAtMs === 'number') {
      if (useR2) {
        const meta = await readR2CacheMeta(rtdbPath)
        if (meta?.exists && meta.updatedAtMs === cachedVal.updatedAtMs) {
          writeCachedRtdbEntry(rtdbPath, cachedVal, effectiveTtl)
          return { raw: cachedVal, fromFallback: false }
        }
        if (meta === null && typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { raw: cachedVal, fromFallback: false }
        }
      } else {
        const remoteUpdatedAtMs = await readRtdbNode(`${rtdbPath}/updatedAtMs`)
        if (typeof remoteUpdatedAtMs === 'number' && remoteUpdatedAtMs === cachedVal.updatedAtMs) {
          writeCachedRtdbEntry(rtdbPath, cachedVal, effectiveTtl)
          return { raw: cachedVal, fromFallback: false }
        }
        if (remoteUpdatedAtMs === null && typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { raw: cachedVal, fromFallback: false }
        }
      }
    } else if (rtdbPath !== 'settings/general') {
      return { raw: cachedVal, fromFallback: false }
    }
  }

  // 1. Try Cloudflare R2 public cache first (0 RTDB downloads, 0 Firestore reads)
  if (useR2) {
    const r2Val = await readR2CacheNode(rtdbPath)
    if (r2Val !== null) {
      writeCachedRtdbEntry(rtdbPath, r2Val, effectiveTtl)
      return { raw: r2Val, fromFallback: false }
    }
  }

  // 2. Fallback to Firebase RTDB if not yet seeded in R2
  const rtdbVal = await readRtdbNode(rtdbPath)
  if (rtdbVal !== null) {
    writeCachedRtdbEntry(rtdbPath, rtdbVal, effectiveTtl)
    if (useR2 && seedOnMiss && auth?.currentUser) {
      void writeR2CacheNode(rtdbPath, rtdbVal)
    }
    return { raw: rtdbVal, fromFallback: false }
  }

  if (cachedRecord !== null && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { raw: cachedRecord.value, fromFallback: false }
  }

  // 3. Final fallback to Firestore and seed cache
  const fallback = await firestoreFetcher()
  if (fallback !== null && fallback !== undefined) {
    const payload = toRtdbPayload ? toRtdbPayload(fallback) : fallback
    writeCachedRtdbEntry(rtdbPath, payload, effectiveTtl)
    if (seedOnMiss) {
      void writeRtdbNode(rtdbPath, payload)
    }
  }
  return { raw: fallback, fromFallback: true }
}

/**
 * Read a node from RTDB first (0 Firestore reads), with client-side TTL caching
 * and lightweight `updatedAtMs` revalidation so newly published content appears immediately.
 */
export async function readWithRtdbFallback({
  rtdbPath,
  firestoreFetcher,
  normalizeRtdb,
  toRtdbPayload,
  seedOnMiss = true,
  ttlMs,
}) {
  const effectiveTtl = resolveRtdbCacheTtl(rtdbPath, ttlMs)
  let sharedPromise = rtdbPath ? inFlightRtdbReads.get(rtdbPath) : null
  if (!sharedPromise) {
    sharedPromise = resolveRawWithRtdbFallback({
      rtdbPath,
      firestoreFetcher,
      toRtdbPayload,
      seedOnMiss,
      effectiveTtl,
    }).finally(() => {
      if (rtdbPath) inFlightRtdbReads.delete(rtdbPath)
    })
    if (rtdbPath) {
      inFlightRtdbReads.set(rtdbPath, sharedPromise)
    }
  }
  const { raw, fromFallback } = await sharedPromise
  if (fromFallback) return raw
  return normalizeRtdb ? normalizeRtdb(raw) : raw
}

/**
 * Subscribe to an RTDB node via `onValue` (0 Firestore reads).
 * Falls back to `firestoreFetcher` on initial miss or RTDB error, and seeds RTDB.
 */
export function subscribeRtdbNode({
  rtdbPath,
  onData,
  onUpdate,
  normalizeRtdb,
  firestoreFetcher,
  toRtdbPayload,
  onError,
}) {
  const dataHandler = typeof onData === 'function' ? onData : typeof onUpdate === 'function' ? onUpdate : null
  if (!dataHandler) return () => {}

  if (isR2CachePath(rtdbPath) && WORKER_API_URL) {
    let unsubscribed = false
    const listener = (val) => {
      if (unsubscribed) return
      dataHandler(normalizeRtdb ? normalizeRtdb(val) : val)
    }
    if (!r2Subscribers.has(rtdbPath)) {
      r2Subscribers.set(rtdbPath, new Set())
    }
    r2Subscribers.get(rtdbPath).add(listener)

    const cachedRaw = readCachedRtdbValue(rtdbPath)
    if (cachedRaw !== null && cachedRaw !== undefined) {
      dataHandler(normalizeRtdb ? normalizeRtdb(cachedRaw) : cachedRaw)
    }

    readWithRtdbFallback({
      rtdbPath,
      normalizeRtdb,
      firestoreFetcher,
      toRtdbPayload,
    })
      .then((resolved) => {
        if (!unsubscribed && resolved !== null && resolved !== undefined) {
          dataHandler(resolved)
        }
      })
      .catch((err) => {
        if (!unsubscribed && onError) onError(err)
      })

    return () => {
      unsubscribed = true
      const subs = r2Subscribers.get(rtdbPath)
      if (subs) {
        subs.delete(listener)
        if (subs.size === 0) r2Subscribers.delete(rtdbPath)
      }
    }
  }

  if (!rtdb) {
    if (firestoreFetcher) {
      Promise.resolve(firestoreFetcher())
        .then((res) => dataHandler(res))
        .catch((err) => {
          if (onError) onError(err)
        })
    }
    return () => {}
  }

  let unsubscribed = false
  let seededAttempted = false

  const dbRef = ref(rtdb, rtdbPath)
  const unsubscribe = onValue(
    dbRef,
    (snap) => {
      if (unsubscribed) return
      if (snap.exists()) {
        const val = snap.val()
        dataHandler(normalizeRtdb ? normalizeRtdb(val) : val)
        return
      }
      if (!seededAttempted && firestoreFetcher) {
        seededAttempted = true
        Promise.resolve(firestoreFetcher())
          .then((fallback) => {
            if (unsubscribed) return
            dataHandler(fallback)
            if (fallback !== null && fallback !== undefined) {
              const payload = toRtdbPayload ? toRtdbPayload(fallback) : fallback
              void writeRtdbNode(rtdbPath, payload)
            }
          })
          .catch((err) => {
            if (!unsubscribed && onError) onError(err)
          })
      }
    },
    (err) => {
      if (unsubscribed) return
      if (firestoreFetcher) {
        Promise.resolve(firestoreFetcher())
          .then((fallback) => {
            if (!unsubscribed) dataHandler(fallback)
          })
          .catch((fbErr) => {
            if (!unsubscribed && onError) onError(fbErr || err)
          })
      } else if (onError) {
        onError(err)
      }
    },
  )

  return () => {
    unsubscribed = true
    unsubscribe()
  }
}
