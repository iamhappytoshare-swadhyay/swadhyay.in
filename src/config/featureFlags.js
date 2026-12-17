// Central feature flags & cache TTLs to minimize Firebase Realtime Database downloads
// while keeping quiz attempts fast and reliable.

export const PAUSE_GLOBAL_LEADERBOARD = false
export const PAUSE_AIR_LEADERBOARD = false
export const PAUSE_BOOKMARK_SYNC = false
export const PAUSE_RTDB_ANALYTICS = true

// Reduced auto-sync / auto-refresh intervals
export const PUBLIC_CONTENT_SYNC_TTL_MS = 30 * 60 * 1000 // 30 minutes
export const RTDB_PUBLIC_CACHE_TTL_MS = 2 * 60 * 60 * 1000 // 2 hours
export const RTDB_QUIZ_LIST_CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes
export const RTDB_QUIZ_QUESTIONS_CACHE_TTL_MS = 60 * 60 * 1000 // 60 minutes
