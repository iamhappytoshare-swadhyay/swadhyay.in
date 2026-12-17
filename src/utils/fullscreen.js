/**
 * Requests browser fullscreen with `navigationUI: 'hide'` so top/bottom browser bars auto-hide.
 * Must be called synchronously inside a user-gesture handler (e.g. click) for browsers to allow it.
 */
export function enterFullscreenHideBars() {
  try {
    const docEl = document.documentElement
    const reqFs =
      docEl?.requestFullscreen ||
      docEl?.webkitRequestFullscreen ||
      docEl?.msRequestFullscreen
    if (reqFs && !document.fullscreenElement && !document.webkitFullscreenElement) {
      Promise.resolve(reqFs.call(docEl, { navigationUI: 'hide' })).catch(() => {
        try {
          Promise.resolve(reqFs.call(docEl)).catch(() => {})
        } catch {}
      })
    }
  } catch {}
}

/**
 * Exits browser fullscreen if currently active.
 */
export function exitFullscreenIfActive() {
  try {
    const exitFs =
      document.exitFullscreen ||
      document.webkitExitFullscreen ||
      document.msExitFullscreen
    if (exitFs && (document.fullscreenElement || document.webkitFullscreenElement)) {
      Promise.resolve(exitFs.call(document)).catch(() => {})
    }
  } catch {}
}
