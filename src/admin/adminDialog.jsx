import { useEffect, useState } from 'react'

let activeDialogSetter = null

/**
 * Show an in-app confirmation dialog in the Admin panel.
 * @param {string} message
 * @param {{ title?: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export function adminConfirm(message, options = {}) {
  if (!activeDialogSetter) {
    return Promise.resolve(
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(message)
        : false,
    )
  }
  return new Promise((resolve) => {
    activeDialogSetter({
      type: 'confirm',
      message,
      title: options.title || 'Confirm Action',
      confirmLabel: options.confirmLabel || 'Confirm',
      cancelLabel: options.cancelLabel || 'Cancel',
      danger: options.danger !== false,
      resolve,
    })
  })
}

/**
 * Show an in-app prompt dialog in the Admin panel.
 * @param {string} message
 * @param {{ title?: string, defaultValue?: string, placeholder?: string, confirmLabel?: string, cancelLabel?: string }} [options]
 * @returns {Promise<string | null>}
 */
export function adminPrompt(message, options = {}) {
  if (!activeDialogSetter) {
    return Promise.resolve(
      typeof window !== 'undefined' && typeof window.prompt === 'function'
        ? window.prompt(message, options.defaultValue || '')
        : null,
    )
  }
  return new Promise((resolve) => {
    activeDialogSetter({
      type: 'prompt',
      message,
      title: options.title || 'Input Required',
      defaultValue: options.defaultValue || '',
      placeholder: options.placeholder || '',
      confirmLabel: options.confirmLabel || 'OK',
      cancelLabel: options.cancelLabel || 'Cancel',
      resolve,
    })
  })
}

export function AdminDialogHost() {
  const [dialog, setDialog] = useState(null)
  const [inputVal, setInputVal] = useState('')

  useEffect(() => {
    activeDialogSetter = (next) => {
      setInputVal(next?.defaultValue || '')
      setDialog(next)
    }
    return () => {
      activeDialogSetter = null
    }
  }, [])

  useEffect(() => {
    if (!dialog) return
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        dialog.resolve(dialog.type === 'prompt' ? null : false)
        setDialog(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialog])

  if (!dialog) return null

  function handleCancel() {
    dialog.resolve(dialog.type === 'prompt' ? null : false)
    setDialog(null)
  }

  function handleConfirm() {
    dialog.resolve(dialog.type === 'prompt' ? inputVal : true)
    setDialog(null)
  }

  return (
    <div
      className="admin-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={handleCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        style={{
          width: '100%',
          maxWidth: 440,
          background: 'var(--admin-surface, #ffffff)',
          color: 'var(--admin-text, #0f172a)',
          border: '1px solid var(--admin-border, #e2e8f0)',
          borderRadius: 12,
          padding: 20,
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: '0 0 8px', fontSize: '1.08rem', fontWeight: 800 }}>
          {dialog.title}
        </h3>
        <p
          style={{
            margin: '0 0 16px',
            fontSize: '0.92rem',
            lineHeight: 1.5,
            color: 'var(--admin-muted, #475569)',
            whiteSpace: 'pre-line',
          }}
        >
          {dialog.message}
        </p>

        {dialog.type === 'prompt' ? (
          <input
            type="text"
            autoFocus
            value={inputVal}
            placeholder={dialog.placeholder}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirm()
            }}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '9px 12px',
              marginBottom: 16,
              borderRadius: 8,
              border: '1px solid var(--admin-border, #cbd5e1)',
              background: 'var(--admin-bg, #ffffff)',
              color: 'var(--admin-text, #0f172a)',
              fontSize: '0.92rem',
            }}
          />
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            className="admin-btn"
            onClick={handleCancel}
          >
            {dialog.cancelLabel}
          </button>
          <button
            type="button"
            className={dialog.danger ? 'admin-btn is-danger' : 'admin-btn is-primary'}
            style={
              dialog.danger
                ? { background: '#ef4444', color: '#ffffff', borderColor: '#dc2626' }
                : { background: '#2563eb', color: '#ffffff', borderColor: '#1d4ed8' }
            }
            onClick={handleConfirm}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
