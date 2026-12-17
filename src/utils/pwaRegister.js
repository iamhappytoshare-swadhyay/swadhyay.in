/**
 * PWA Service Worker & Install Prompt Manager
 */

let deferredPrompt = null
const installListeners = new Set()

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return
  }

  // Suppress the browser's automatic install prompt popup on PC & mobile
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = null
  })

  // Detect when the app has been successfully installed
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notifyInstallStateChange()
    console.log('[PWA] Swadhyay app was installed successfully')
  })

  // Register the service worker on page load
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller)
    let refreshing = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return
      refreshing = true
      console.log('[PWA] New service worker active, reloading for latest version...')
      window.location.reload()
    })

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // Automatically check for worker updates on page load, tab focus, and reconnect
        registration.update().catch(() => {})
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {})
          }
        })
        window.addEventListener('online', () => {
          registration.update().catch(() => {})
        })

        // Check for updates
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing
          if (installingWorker) {
            installingWorker.addEventListener('statechange', () => {
              if (
                installingWorker.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                console.log('[PWA] Activating new service worker version immediately...')
                installingWorker.postMessage({ type: 'SKIP_WAITING' })
              }
            })
          }
        })
      })
      .catch((err) => {
        console.warn('[PWA] ServiceWorker registration error:', err)
      })
  })
}

export function canInstallPwa() {
  return Boolean(deferredPrompt)
}

export async function promptPwaInstall() {
  if (!deferredPrompt) {
    return { outcome: 'dismissed' }
  }
  try {
    deferredPrompt.prompt()
    const choiceResult = await deferredPrompt.userChoice
    deferredPrompt = null
    notifyInstallStateChange()
    return choiceResult
  } catch (err) {
    console.warn('[PWA] Prompt error:', err)
    deferredPrompt = null
    notifyInstallStateChange()
    return { outcome: 'dismissed' }
  }
}

export function subscribeInstallState(callback) {
  installListeners.add(callback)
  callback(Boolean(deferredPrompt))
  return () => {
    installListeners.delete(callback)
  }
}

function notifyInstallStateChange() {
  const canInstall = Boolean(deferredPrompt)
  for (const cb of installListeners) {
    try {
      cb(canInstall)
    } catch {}
  }
}
