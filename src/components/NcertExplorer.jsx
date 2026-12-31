import { useState, useEffect, useMemo, useCallback } from 'react'
import Icon from './Icon.jsx'
import { WORKER_API_URL } from '../config/constants.js'
import { triggerSingleClickDownload } from '../utils/templateActionHandler.js'

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

const FOLDER_PALETTE = [
  '#dc2626', // Red (Class 6)
  '#ea580c', // Orange (Class 7)
  '#d97706', // Yellow / Gold (Class 8)
  '#16a34a', // Green (Class 9)
  '#2563eb', // Blue (Class 10)
  '#4f46e5', // Indigo (Class 11)
  '#7c3aed', // Purple (Class 12)
  '#0d9488', // Teal
  '#db2777', // Pink
  '#0284c7', // Sky
]

function getFolderColor(name, index) {
  const clean = String(name || '').toLowerCase()
  if (clean.includes('6')) return FOLDER_PALETTE[0]
  if (clean.includes('7')) return FOLDER_PALETTE[1]
  if (clean.includes('8')) return FOLDER_PALETTE[2]
  if (clean.includes('9')) return FOLDER_PALETTE[3]
  if (clean.includes('10')) return FOLDER_PALETTE[4]
  if (clean.includes('11')) return FOLDER_PALETTE[5]
  if (clean.includes('12')) return FOLDER_PALETTE[6]
  return FOLDER_PALETTE[index % FOLDER_PALETTE.length]
}

export default function NcertExplorer({ onOpenFile, onTrackDownload }) {
  const [currentPrefix, setCurrentPrefix] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [treeData, setTreeData] = useState({
    folders: [],
    files: [],
    breadcrumbs: [],
  })

  const fetchTree = useCallback(async (prefix = '') => {
    setLoading(true)
    setError(null)
    try {
      const url = `${WORKER_API_URL}/api/public/ncert/tree?prefix=${encodeURIComponent(prefix)}`
      const res = await fetch(url)
      if (!res.ok) {
        throw new Error(`सर्वर से डेटा लोड नहीं हो सका (${res.status})`)
      }
      const data = await res.json()
      if (!data.ok) {
        throw new Error(data.error || 'अज्ञात त्रुटि')
      }
      setTreeData({
        folders: Array.isArray(data.folders) ? data.folders : [],
        files: Array.isArray(data.files) ? data.files : [],
        breadcrumbs: Array.isArray(data.breadcrumbs) ? data.breadcrumbs : [],
      })
    } catch (err) {
      console.error('[NcertExplorer] Fetch error:', err)
      setError(err.message || 'सामग्री लोड करने में असमर्थ')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchTree(currentPrefix)
  }, [currentPrefix, fetchTree])

  // Get parent prefix for "Back" navigation
  const parentPrefix = useMemo(() => {
    if (!currentPrefix) return null
    const parts = currentPrefix.replace(/\/+$/, '').split('/')
    if (parts.length <= 1) return ''
    parts.pop()
    return `${parts.join('/')}/`
  }, [currentPrefix])

  // Current folder title
  const currentTitle = useMemo(() => {
    if (!currentPrefix) return 'NCERT Books'
    const parts = currentPrefix.replace(/\/+$/, '').split('/')
    return parts[parts.length - 1] || 'NCERT Books'
  }, [currentPrefix])

  return (
    <div className="ncert-container">
      {/* Clean Header Bar */}
      <div className="ncert-header">
        <div className="ncert-header-title-wrap">
          {currentPrefix ? (
            <button
              type="button"
              onClick={() => setCurrentPrefix(parentPrefix !== null ? parentPrefix : '')}
              aria-label="पीछे जाएं"
              className="ncert-back-btn"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
          ) : null}

          <h1 className="ncert-title">
            {currentTitle}
          </h1>
        </div>

        {/* Refresh Icon Button */}
        <button
          type="button"
          onClick={() => fetchTree(currentPrefix)}
          title="रिफ्रेश करें"
          aria-label="रिफ्रेश करें"
          className="ncert-refresh-btn"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.19" />
          </svg>
        </button>
      </div>

      {/* Loading state */}
      {loading && (
        <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary, #1e293b)', marginBottom: 6 }}>
            लोड हो रहा है…
          </div>
          <span style={{ fontSize: '0.86rem' }}>कृपया प्रतीक्षा करें</span>
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div
          style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'var(--error-bg, #fef2f2)',
            border: '1px solid var(--error-border, #fecaca)',
            color: '#991b1b',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <strong>त्रुटि:</strong> {error}
          </div>
          <button
            type="button"
            onClick={() => fetchTree(currentPrefix)}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              border: 'none',
              background: '#dc2626',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '0.84rem',
              cursor: 'pointer',
            }}
          >
            पुनः प्रयास करें
          </button>
        </div>
      )}

      {/* Main Content */}
      {!loading && !error && (
        <div>
          {/* Folders List */}
          {treeData.folders.map((folder, idx) => {
            const cardBg = getFolderColor(folder.name, idx)
            const countText =
              typeof folder.fileCount === 'number' && folder.fileCount > 0
                ? `${folder.fileCount} फाइलें • खोलें`
                : 'खोलें'

            return (
              <div
                key={folder.prefix}
                onClick={() => setCurrentPrefix(folder.prefix)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setCurrentPrefix(folder.prefix)
                  }
                }}
                className="ncert-folder-card"
                style={{ background: cardBg }}
              >
                {/* Left: Folder Icon + Title & Subtitle */}
                <div className="ncert-folder-left">
                  <div className="ncert-folder-icon-wrap">
                    <svg
                      viewBox="0 0 24 24"
                      fill="#ffffff"
                      stroke="#ffffff"
                      strokeWidth="0.5"
                    >
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </svg>
                  </div>

                  <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                    <div className="ncert-folder-title" title={folder.name}>
                      {folder.name}
                    </div>
                    <div className="ncert-folder-subtitle">
                      {countText}
                    </div>
                  </div>
                </div>

                {/* Right: Chevron Arrow */}
                <div className="ncert-folder-arrow">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
            )
          })}

          {/* Files List (When inside a folder that has PDFs) */}
          {treeData.files.length > 0 && (
            <div className="ncert-files-list">
              {treeData.files.map((file) => {
                const directProxyUrl = `${WORKER_API_URL}${file.proxyUrl}`
                return (
                  <div key={file.key} className="ncert-file-card">
                    {/* Left: PDF Icon + Title & File Size */}
                    <div className="ncert-file-left">
                      <span className="ncert-file-icon-wrap">
                        <Icon name="file" size={18} />
                      </span>
                      <div className="ncert-file-info">
                        <div className="ncert-file-title">
                          {file.title || file.name}
                        </div>
                        {file.size > 0 && (
                          <div className="ncert-file-size">
                            {formatBytes(file.size)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="ncert-file-actions">
                      <button
                        type="button"
                        className="btn-primary ncert-btn-read"
                        onClick={(e) => {
                          if (onOpenFile) {
                            onOpenFile(e, {
                              href: directProxyUrl,
                              url: file.url || directProxyUrl,
                              id: `r2_${file.key}`,
                              type: 'ncert',
                              name: file.name,
                              title: file.title || file.name,
                              category: 'ncert',
                            })
                          } else {
                            window.open(directProxyUrl, '_blank', 'noopener,noreferrer')
                            onTrackDownload?.({
                              id: `r2_${file.key}`,
                              type: 'ncert',
                              name: file.name,
                              title: file.title || file.name,
                              category: 'ncert',
                              url: directProxyUrl,
                            })
                          }
                        }}
                      >
                        पढ़ें
                      </button>

                      <a
                        href={directProxyUrl}
                        download={file.name}
                        className="ncert-btn-download"
                        onClick={(e) => {
                          e.preventDefault()
                          onTrackDownload?.({
                            id: `r2_${file.key}`,
                            type: 'ncert',
                            title: file.title || file.name,
                            category: 'ncert',
                            url: directProxyUrl,
                          })
                          triggerSingleClickDownload(directProxyUrl, file.name, file.name)
                        }}
                      >
                        डाउनलोड
                      </a>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Empty Folder Message */}
          {treeData.folders.length === 0 && treeData.files.length === 0 && (
            <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--text-muted)' }}>
              <p style={{ margin: 0, fontSize: '0.98rem', fontWeight: 500 }}>
                इस फ़ोल्डर में कोई सामग्री उपलब्ध नहीं है।
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
