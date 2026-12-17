import { useEffect, useState } from 'react'

export default function OfflineBanner({ lang = 'hi' }) {
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine)
  const [justReconnected, setJustReconnected] = useState(false)

  useEffect(() => {
    function handleOffline() {
      setIsOffline(true)
      setJustReconnected(false)
    }

    function handleOnline() {
      setIsOffline(false)
      setJustReconnected(true)
      const timer = setTimeout(() => {
        setJustReconnected(false)
      }, 4000)
      return () => clearTimeout(timer)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  // 1. Offline Mode Indicator Banner
  if (isOffline) {
    return (
      <aside
        className="swadhyay-network-banner swadhyay-network-banner--offline"
        role="status"
        aria-live="polite"
      >
        <div className="swadhyay-network-banner-content">
          <span className="swadhyay-network-icon" aria-hidden="true">
            ⚡
          </span>
          <div className="swadhyay-network-text">
            <strong>
              {lang === 'en' ? 'Offline Mode Active' : 'ऑफ़लाइन मोड सक्रिय'}
            </strong>
            <span>
              {lang === 'en'
                ? ' — You can read cached notes and practice saved questions without internet.'
                : ' — आप बिना इंटरनेट के भी पहले से सेव नोट्स व सामग्री पढ़ सकते हैं।'}
            </span>
          </div>
        </div>
      </aside>
    )
  }

  // 2. Just Reconnected Toast
  if (justReconnected) {
    return (
      <aside
        className="swadhyay-network-banner swadhyay-network-banner--online"
        role="status"
        aria-live="polite"
      >
        <div className="swadhyay-network-banner-content">
          <span className="swadhyay-network-icon" aria-hidden="true">
            ✓
          </span>
          <div className="swadhyay-network-text">
            <strong>
              {lang === 'en' ? 'Back Online' : 'इंटरनेट पुनः कनेक्ट हो गया'}
            </strong>
          </div>
        </div>
      </aside>
    )
  }

  return null
}
