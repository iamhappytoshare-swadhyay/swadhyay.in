import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { registerServiceWorker } from './utils/pwaRegister.js'

const UI_CACHE_VERSION = '2026-12-07-v6'
try {
  if (localStorage.getItem('swadhyay_ui_version') !== UI_CACHE_VERSION) {
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (
        key &&
        (key.startsWith('swadhyay_cached_') ||
          key.startsWith('firestore_') ||
          key === 'swadhyay_site_settings')
      ) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key))
    localStorage.setItem('swadhyay_ui_version', UI_CACHE_VERSION)
  }
} catch {}

// Initialize PWA Service Worker for offline support
registerServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)
