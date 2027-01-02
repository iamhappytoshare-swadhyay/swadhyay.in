import { auth } from '../firebase.js'
import { WORKER_API_URL } from '../config/constants.js'

export async function callWorkerApi(path, options = {}) {
  const user = auth?.currentUser
  const token = user ? await user.getIdToken() : null

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  }

  const response = await fetch(`${WORKER_API_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })

  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    const data = await response.json()
    if (!response.ok) {
      throw new Error(data?.error || `Request failed (${response.status})`)
    }
    return data
  }

  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`)
  }
  return response
}

export function getCaMonitorState() {
  return callWorkerApi('/api/admin/current-affairs-monitor')
}

export function saveCaMonitorConfig({
  provider,
  geminiApiKey,
  clearApiKey = false,
  model,
  groqApiKey,
  clearGroqApiKey = false,
  groqModel,
  fallbackEnabled,
  scheduleMode,
}) {
  return callWorkerApi('/api/admin/current-affairs-monitor/config', {
    method: 'POST',
    body: {
      provider,
      geminiApiKey,
      clearApiKey,
      model,
      groqApiKey,
      clearGroqApiKey,
      groqModel,
      fallbackEnabled,
      scheduleMode,
    },
  })
}

export function runCaMonitorScan({ sections = [] } = {}) {
  return callWorkerApi('/api/admin/current-affairs-monitor/scan', {
    method: 'POST',
    body: { sections },
  })
}

export function performCaAlertAction({ id, action }) {
  return callWorkerApi('/api/admin/current-affairs-monitor/action', {
    method: 'POST',
    body: { id, action },
  })
}

export function getExamRssFeed() {
  return callWorkerApi('/api/admin/exam-rss')
}

export function syncExamRssFeed() {
  return callWorkerApi('/api/admin/exam-rss/sync', {
    method: 'POST',
    body: {},
  })
}

export function saveExamRssConfig({ autoSyncEnabled, syncIntervalHours, examFilterOnly }) {
  return callWorkerApi('/api/admin/exam-rss/config', {
    method: 'POST',
    body: { autoSyncEnabled, syncIntervalHours, examFilterOnly },
  })
}

export function manageExamRssSource({ action, id, name, url, lang, defaultCategory, enabled }) {
  return callWorkerApi('/api/admin/exam-rss/sources', {
    method: 'POST',
    body: { action, id, name, url, lang, defaultCategory, enabled },
  })
}

export function performExamRssItemAction({ id, action }) {
  return callWorkerApi('/api/admin/exam-rss/item-action', {
    method: 'POST',
    body: { id, action },
  })
}
