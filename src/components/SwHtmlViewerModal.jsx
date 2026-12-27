import { useEffect } from 'react'
import { X } from 'lucide-react'
import UniversalPostRenderer from './UniversalPostRenderer.jsx'

export default function SwHtmlViewerModal({ item, onClose }) {
  useEffect(() => {
    if (!item || typeof document === 'undefined') return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [item, onClose])

  if (!item) return null

  const minH = typeof window !== 'undefined' ? Math.max(460, window.innerHeight - 64) : 600

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title || 'HTML'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        width: '100vw',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--surface, #ffffff)',
        color: 'var(--text, #0f172a)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 16px',
          borderBottom: '1px solid var(--border, #cbd5e1)',
          background: 'var(--surface-2, #f8fafc)',
          flexShrink: 0,
        }}
      >
        <strong style={{ fontSize: '1.02rem' }}>{item.title || 'HTML'}</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{
            padding: '5px 12px',
            borderRadius: 8,
            border: '1px solid var(--border, #cbd5e1)',
            background: 'var(--surface, #ffffff)',
            color: 'inherit',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        >
          <X size={16} />
          <span>बंद करें</span>
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', width: '100%', padding: '6px 8px' }}>
        <UniversalPostRenderer
          html={item.html || ''}
          interactiveTool
          title={item.title || 'HTML'}
          minHeight={minH}
        />
      </div>
    </div>
  )
}
