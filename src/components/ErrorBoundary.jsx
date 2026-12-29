import React from 'react'

function clearCorruptedCaches() {
  try {
    if (typeof localStorage === 'undefined') return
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
  } catch {}
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Unhandled UI error caught by ErrorBoundary:', error, errorInfo)
    const msg = String(error?.message || '')
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('error loading dynamically imported module')
    if (isChunkError) {
      try {
        const lastReload = Number(sessionStorage.getItem('swadhyay_chunk_reload_at') || 0)
        if (!lastReload || Date.now() - lastReload > 30000) {
          sessionStorage.setItem('swadhyay_chunk_reload_at', String(Date.now()))
          window.location.reload()
        }
      } catch {}
    }
  }

  handleReset = () => {
    clearCorruptedCaches()
    this.setState({ hasError: false, error: null })
    if (window.location.pathname && window.location.pathname !== '/home' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/home')
      window.dispatchEvent(new CustomEvent('swadhyay_route_change'))
    } else {
      window.location.reload()
    }
  }

  handleReload = async () => {
    clearCorruptedCaches()
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
    } catch {}
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px 20px', maxWidth: 600, margin: '60px auto', textAlign: 'center' }}>
          <div className="panel" style={{ padding: '36px 24px', borderRadius: 16 }}>
            <h2 style={{ fontSize: '1.35rem', margin: '0 0 12px', color: '#b71c1c' }}>
              सामग्री लोड करने में समस्या आई
            </h2>
            <p style={{ color: 'var(--text-muted, #64748b)', margin: '0 0 24px', fontSize: '0.95rem', lineHeight: 1.5 }}>
              एक अनपेक्षित त्रुटि के कारण यह पृष्ठ प्रदर्शित नहीं हो सका। कृपया पृष्ठ को पुनः लोड करें या मुख्य पृष्ठ (Home) पर जाएँ।
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-btn"
                style={{
                  padding: '9px 20px',
                  background: '#b71c1c',
                  color: '#fff',
                  borderRadius: 8,
                  cursor: 'pointer',
                  border: 'none',
                  fontWeight: 600,
                }}
                onClick={this.handleReset}
              >
                होम पेज पर जाएँ
              </button>
              <button
                type="button"
                className="action-btn"
                style={{
                  padding: '9px 20px',
                  background: 'var(--border, #e2e8f0)',
                  color: 'var(--text-main, #1e293b)',
                  borderRadius: 8,
                  cursor: 'pointer',
                  border: 'none',
                }}
                onClick={this.handleReload}
              >
                पुनः लोड करें (Reload)
              </button>
            </div>
            {this.state.error ? (
              <p
                style={{
                  marginTop: 18,
                  marginBottom: 0,
                  fontSize: '0.75rem',
                  color: 'var(--text-muted, #94a3b8)',
                  wordBreak: 'break-word',
                }}
              >
                {this.state.error.name || 'Error'}: {this.state.error.message || 'Unknown error'}
              </p>
            ) : null}
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
