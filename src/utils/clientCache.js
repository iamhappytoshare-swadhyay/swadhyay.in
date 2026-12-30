import { idbClear } from './idbCache.js'
import { clearAllRtdbMemoryCache } from '../services/rtdbHelper.js'

export const CLIENT_CACHE_EPOCH_KEY = 'swadhyay_client_cache_epoch'
const CLIENT_CACHE_RELOAD_GUARD_KEY = 'swadhyay_client_cache_reload_at'
const RELOAD_GUARD_WINDOW_MS = 15000

const EXACT_CACHE_KEYS = new Set([
  'swadhyay_site_settings',
  'swadhyay_public_sync_ts',
])

const PREFIX_CACHE_KEYS = [
  'swadhyay_cached_',
  'swadhyay_rtdb_ttl_',
  'firestore_',
]

function isSiteCacheStorageKey(key) {
  if (!key) return false
  if (EXACT_CACHE_KEYS.has(key)) return true
  return PREFIX_CACHE_KEYS.some((prefix) => key.startsWith(prefix))
}

/**
 * Returns true if the browser currently holds previously cached Swadhyay site data.
 */
export function hasExistingSiteCache() {
  try {
    if (typeof localStorage === 'undefined') return false
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (isSiteCacheStorageKey(key)) {
        return true
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return false
}

// Snapshot at module boot before in-session fetches populate localStorage.
// Prevents treating a brand-new device's first fetch as stale prior cache.
const HAD_PRIOR_SITE_CACHE_AT_BOOT = hasExistingSiteCache()

/**
 * Record the remote cache epoch locally without forcing a reload on the current tab.
 */
export function setLocalCacheEpoch(epochMs) {
  const num = Number(epochMs || 0)
  if (!Number.isFinite(num) || num <= 0) return
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CLIENT_CACHE_EPOCH_KEY, String(num))
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Clear website content/asset caches (localStorage content cache, swadhyay_idb_v1,
 * and Cache Storage) while strictly preserving Firebase Auth sessions, Guest Codes,
 * bookmarks, downloads, active quiz timers, and user theme/language preferences.
 */
export async function clearWebsiteCachesPreserveAuth() {
  clearAllRtdbMemoryCache()

  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove = []
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i)
        if (isSiteCacheStorageKey(key)) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key))
    }
  } catch {
    // Ignore storage errors
  }

  await idbClear()

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cacheKeys = await window.caches.keys()
      await Promise.all(cacheKeys.map((cacheKey) => window.caches.delete(cacheKey)))
    }
  } catch {
    // Ignore Cache Storage errors
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(
        registrations.map((reg) => reg.update().catch(() => {})),
      )
    }
  } catch {
    // Ignore ServiceWorker update errors
  }
}

/**
 * Compare the remote `forceCacheClearAt` epoch with the local browser's epoch.
 * When a newer admin-triggered clear exists, wipe stale site caches (preserving login)
 * and optionally reload the page once so visitors receive completely fresh assets & data.
 *
 * @returns {Promise<{ cleared: boolean, reloaded: boolean, hadPriorCache: boolean }>}
 */
export async function applyRemoteCacheEpochIfNeeded(remoteEpoch, { allowReload = true } = {}) {
  const targetEpoch = Number(remoteEpoch || 0)
  if (!Number.isFinite(targetEpoch) || targetEpoch <= 0) {
    return { cleared: false, reloaded: false, hadPriorCache: false }
  }

  let localEpoch = 0
  try {
    if (typeof localStorage !== 'undefined') {
      localEpoch = Number(localStorage.getItem(CLIENT_CACHE_EPOCH_KEY) || 0)
    }
  } catch {
    localEpoch = 0
  }

  if (localEpoch >= targetEpoch) {
    return { cleared: false, reloaded: false, hadPriorCache: false }
  }

  const hadPriorCache = localEpoch > 0 || HAD_PRIOR_SITE_CACHE_AT_BOOT
  setLocalCacheEpoch(targetEpoch)

  if (!hadPriorCache) {
    // Brand-new device (or freshly cleared storage): the current load already
    // pulled fresh data from the network, so avoid wiping or reloading.
    return { cleared: false, reloaded: false, hadPriorCache: false }
  }

  await clearWebsiteCachesPreserveAuth()

  if (allowReload && typeof window !== 'undefined') {
    try {
      const lastReloadAt = Number(sessionStorage.getItem(CLIENT_CACHE_RELOAD_GUARD_KEY) || 0)
      const now = Date.now()
      if (!lastReloadAt || now - lastReloadAt > RELOAD_GUARD_WINDOW_MS) {
        sessionStorage.setItem(CLIENT_CACHE_RELOAD_GUARD_KEY, String(now))
        window.location.reload()
        return { cleared: true, reloaded: true, hadPriorCache }
      }
    } catch {
      window.location.reload()
      return { cleared: true, reloaded: true, hadPriorCache }
    }
  }

  return { cleared: true, reloaded: false, hadPriorCache }
}
