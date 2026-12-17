import { useEffect, useMemo, useRef, useState } from 'react'

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`)
    if (existing) {
      if (existing.getAttribute('data-loaded') === 'true') {
        return resolve()
      }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', (e) => reject(e), { once: true })
      return
    }
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => {
      s.setAttribute('data-loaded', 'true')
      resolve()
    }
    s.onerror = (e) => reject(new Error(`Failed to load script ${src}`))
    document.head.appendChild(s)
  })
}

async function getMammoth() {
  if (typeof window !== 'undefined' && window.mammoth) return window.mammoth
  try {
    await loadScript('/vendor/mammoth.browser.min.js')
  } catch {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js')
  }
  return window.mammoth
}

async function getXLSX() {
  if (typeof window !== 'undefined' && window.XLSX) return window.XLSX
  try {
    await loadScript('/vendor/xlsx.full.min.js')
  } catch {
    await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js')
  }
  return window.XLSX
}

function detectDocType(url, title = '') {
  const target = `${title} ${url}`.toLowerCase()
  if (/\.docx($|\?)/i.test(target)) return 'docx'
  if (/\.doc($|\?)/i.test(target)) return 'doc'
  if (/\.xlsx($|\?)/i.test(target)) return 'xlsx'
  if (/\.xls($|\?)/i.test(target)) return 'xls'
  if (/\.csv($|\?)/i.test(target)) return 'csv'
  return 'pdf'
}

export default function DocumentViewerModal({
  document: docItem,
  onClose,
  theme = 'light',
  onTrackDownload,
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [docHtml, setDocHtml] = useState('')
  const [sheets, setSheets] = useState([])
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)
  const [zoom, setZoom] = useState(100) // 80 to 220%
  const [barsHidden, setBarsHidden] = useState(false)
  const containerRef = useRef(null)
  const contentRef = useRef(null)

  const docUrl = docItem?.href || docItem?.url || ''
  const docTitle = docItem?.title || docItem?.name || 'Document'
  const docType = useMemo(() => detectDocType(docUrl, docTitle), [docUrl, docTitle])

  // Word wrap: true by default for Word (.docx), false by default for Excel (.xlsx/.xls/.csv)
  const [wordWrap, setWordWrap] = useState(() => docType === 'docx')

  useEffect(() => {
    setWordWrap(docType === 'docx')
  }, [docType])

  // Prevent background body scrolling while modal is open
  useEffect(() => {
    const origOverflow = window.document.body.style.overflow
    window.document.body.style.overflow = 'hidden'
    return () => {
      window.document.body.style.overflow = origOverflow
    }
  }, [])

  // Close on Escape key (or restore bars first if hidden)
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (barsHidden) {
          setBarsHidden(false)
        } else {
          onClose?.()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [barsHidden, onClose])

  // Listen for fullscreen change (e.g. if user exits fullscreen via browser gesture)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      )
      if (!isFs && barsHidden) {
        setBarsHidden(false)
      }
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
    }
  }, [barsHidden])

  // Cleanup: exit fullscreen when modal unmounts
  useEffect(() => {
    return () => {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        try {
          if (document.exitFullscreen) {
            document.exitFullscreen()
          } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen()
          }
        } catch {}
      }
    }
  }, [])

  // Toggle hiding top bar and device time/signal/battery bar via Fullscreen API
  const toggleBarsAndFullscreen = async () => {
    const nextState = !barsHidden
    setBarsHidden(nextState)

    try {
      if (nextState) {
        const el = containerRef.current || document.documentElement
        if (el.requestFullscreen) {
          await el.requestFullscreen()
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen()
        } else if (el.mozRequestFullScreen) {
          await el.mozRequestFullScreen()
        } else if (el.msRequestFullscreen) {
          await el.msRequestFullscreen()
        }
      } else {
        if (
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement
        ) {
          if (document.exitFullscreen) {
            await document.exitFullscreen()
          } else if (document.webkitExitFullscreen) {
            await document.webkitExitFullscreen()
          } else if (document.mozCancelFullScreen) {
            await document.mozCancelFullScreen()
          } else if (document.msExitFullscreen) {
            await document.msExitFullscreen()
          }
        }
      }
    } catch (err) {
      console.warn('[DocumentViewer] Fullscreen toggle notice:', err)
    }
  }

  // Fetch and parse document
  useEffect(() => {
    if (!docUrl) {
      setError('दस्तावेज़ का URL उपलब्ध नहीं है')
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    setError(null)
    setDocHtml('')
    setSheets([])

    if (docType === 'pdf') {
      // PDF handles its own rendering via iframe/embed
      setLoading(false)
      return
    }

    fetch(docUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`फ़ाइल लोड करने में त्रुटि (${res.status})`)
        }
        return res.arrayBuffer()
      })
      .then(async (arrayBuffer) => {
        if (!active) return

        if (docType === 'docx') {
          try {
            const mammothLib = await getMammoth()
            if (!mammothLib || typeof mammothLib.convertToHtml !== 'function') {
              throw new Error('Mammoth parser not loaded')
            }
            const result = await mammothLib.convertToHtml(
              { arrayBuffer },
              {
                styleMap: [
                  "p[style-name='Heading 1'] => h1:fresh",
                  "p[style-name='Heading 2'] => h2:fresh",
                  "p[style-name='Heading 3'] => h3:fresh",
                ],
              },
            )
            if (active) {
              setDocHtml(result.value || '<p>दस्तावेज़ में कोई सामग्री नहीं मिली।</p>')
              setLoading(false)
            }
          } catch (mErr) {
            console.error('[DocumentViewer] Mammoth parse error:', mErr)
            if (active) {
              setError('Word फ़ाइल को पार्स करने में समस्या आई। आप इसे सीधे खोल या डाउनलोड कर सकते हैं।')
              setLoading(false)
            }
          }
        } else if (docType === 'xlsx' || docType === 'xls' || docType === 'csv') {
          try {
            const xlsxLib = await getXLSX()
            if (!xlsxLib || typeof xlsxLib.read !== 'function') {
              throw new Error('XLSX parser not loaded')
            }
            const workbook = xlsxLib.read(arrayBuffer, { type: 'array' })
            const sheetList = (workbook.SheetNames || []).map((name) => {
              const worksheet = workbook.Sheets[name]
              const rows = xlsxLib.utils.sheet_to_json(worksheet, { header: 1, defval: '' })
              return { name, rows }
            })
            if (active) {
              setSheets(sheetList)
              setActiveSheetIdx(0)
              setLoading(false)
            }
          } catch (xErr) {
            console.error('[DocumentViewer] XLSX parse error:', xErr)
            if (active) {
              setError('Excel फ़ाइल को पार्स करने में समस्या आई। आप इसे सीधे खोल या डाउनलोड कर सकते हैं।')
              setLoading(false)
            }
          }
        } else if (docType === 'doc') {
          // Binary doc is legacy, prompt online viewer or download
          if (active) {
            setLoading(false)
          }
        }
      })
      .catch((err) => {
        console.error('[DocumentViewer] Fetch error:', err)
        if (active) {
          setError(err.message || 'दस्तावेज़ लोड नहीं हो सका।')
          setLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [docUrl, docType])

  const handleZoomIn = () => setZoom((prev) => Math.min(220, prev + 15))
  const handleZoomOut = () => setZoom((prev) => Math.max(80, prev - 15))
  const handleResetZoom = () => setZoom(100)

  const handleDownload = () => {
    onTrackDownload?.(docItem)
    const a = window.document.createElement('a')
    a.href = docUrl
    a.download = docTitle.replace(/[^\w\d.-]+/g, '_')
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    window.document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleOpenExternal = () => {
    onTrackDownload?.(docItem)
    window.open(docUrl, '_blank', 'noopener,noreferrer')
  }

  const activeSheet = sheets[activeSheetIdx] || sheets[0]

  return (
    <div
      className={`sw-doc-modal-overlay ${barsHidden ? 'has-fullscreen' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={docTitle}
      data-theme={theme}
      onClick={(e) => {
        if (e.target === e.currentTarget && !barsHidden) onClose?.()
      }}
    >
      <div
        className={`sw-doc-modal-container ${barsHidden ? 'bars-hidden' : ''}`}
        ref={containerRef}
      >
        {/* Sticky Header Toolbar */}
        <header className="sw-doc-modal-header">
          <div className="sw-doc-header-left">
            <button
              type="button"
              className="sw-doc-btn sw-doc-back-btn"
              onClick={onClose}
              title="वापस जाएं (Close)"
              aria-label="Close viewer"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <div className="sw-doc-title-box">
              <span className={`sw-doc-type-badge is-${docType}`}>
                {docType.toUpperCase()}
              </span>
              <h2 className="sw-doc-title" title={docTitle}>
                {docTitle}
              </h2>
            </div>
          </div>

          {/* Center Zoom Controls (Word & Excel) */}
          {docType !== 'pdf' && (
            <div className="sw-doc-zoom-toolbar" role="group" aria-label="Zoom controls">
              <button
                type="button"
                className="sw-doc-tool-btn"
                onClick={handleZoomOut}
                disabled={zoom <= 80}
                title="टेक्स्ट छोटा करें (Zoom Out)"
                aria-label="Zoom out"
              >
                A-
              </button>
              <button
                type="button"
                className="sw-doc-tool-btn sw-doc-zoom-val"
                onClick={handleResetZoom}
                title="ज़ूम रीसेट करें (Reset Zoom)"
                aria-label="Reset zoom"
              >
                {zoom}%
              </button>
              <button
                type="button"
                className="sw-doc-tool-btn"
                onClick={handleZoomIn}
                disabled={zoom >= 220}
                title="टेक्स्ट बड़ा करें (Zoom In)"
                aria-label="Zoom in"
              >
                A+
              </button>

              <button
                type="button"
                className={`sw-doc-tool-btn ${wordWrap ? 'is-active' : ''}`}
                onClick={() => setWordWrap((prev) => !prev)}
                title={wordWrap ? 'Word Wrap बंद करें (Turn Wrap Off)' : 'Word Wrap चालू करें (Turn Wrap On)'}
                aria-label="Toggle text wrap"
              >
                Wrap: {wordWrap ? 'ON' : 'OFF'}
              </button>
            </div>
          )}

          {/* Right Action Buttons */}
          <div className="sw-doc-header-right">
            <button
              type="button"
              className="sw-doc-btn sw-doc-action-btn"
              onClick={handleDownload}
              title="डाउनलोड करें (Download)"
              aria-label="Download file"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span className="sw-doc-btn-label">डाउनलोड</span>
            </button>

            <button
              type="button"
              className="sw-doc-btn sw-doc-action-btn"
              onClick={handleOpenExternal}
              title="नई विंडो में खोलें (Open in new window)"
              aria-label="Open in new window"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
              <span className="sw-doc-btn-label">नया टैब</span>
            </button>

            <button
              type="button"
              className="sw-doc-btn sw-doc-close-btn"
              onClick={onClose}
              title="बंद करें (Close)"
              aria-label="Close"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </header>

        {/* Excel Sheet Tabs (if Excel workbook has multiple sheets) */}
        {(docType === 'xlsx' || docType === 'xls' || docType === 'csv') && sheets.length > 1 && (
          <div className="sw-doc-sheet-tabs" role="tablist" aria-label="Workbook sheets">
            {sheets.map((s, idx) => (
              <button
                key={s.name || idx}
                type="button"
                role="tab"
                aria-selected={idx === activeSheetIdx}
                className={`sw-doc-sheet-tab ${idx === activeSheetIdx ? 'is-active' : ''}`}
                onClick={() => setActiveSheetIdx(idx)}
              >
                {s.name || `Sheet ${idx + 1}`}
              </button>
            ))}
          </div>
        )}

        {/* Modal Content Body */}
        <div className="sw-doc-modal-body" ref={contentRef}>
          {loading && (
            <div className="sw-doc-loading-state">
              <div className="sw-doc-spinner" />
              <p>दस्तावेज़ लोड हो रहा है, कृपया प्रतीक्षा करें…</p>
            </div>
          )}

          {error && !loading && (
            <div className="sw-doc-error-state">
              <div className="sw-doc-error-icon">⚠️</div>
              <h3>दस्तावेज़ प्रदर्शित करने में समस्या</h3>
              <p>{error}</p>
              <div className="sw-doc-error-actions">
                <button type="button" className="btn-primary" onClick={handleOpenExternal}>
                  सीधे नए टैब में खोलें
                </button>
                <button type="button" className="sw-doc-btn-secondary" onClick={handleDownload}>
                  फ़ाइल डाउनलोड करें
                </button>
              </div>
            </div>
          )}

          {/* 1. WORD (.docx) READER - MOBILE WORD WRAPPING GUARANTEED */}
          {!loading && !error && docType === 'docx' && (
            <div className="sw-doc-scroll-wrap">
              <div
                className={`sw-doc-paper ${wordWrap ? 'is-word-wrap' : 'is-nowrap'}`}
                style={{ fontSize: `${zoom}%` }}
                dangerouslySetInnerHTML={{ __html: docHtml }}
              />
            </div>
          )}

          {/* 2. LEGACY WORD (.doc) VIEWER */}
          {!loading && !error && docType === 'doc' && (
            <div className="sw-doc-scroll-wrap sw-doc-iframe-wrap">
              <iframe
                title={docTitle}
                src={`https://docs.google.com/viewer?url=${encodeURIComponent(docUrl)}&embedded=true`}
                className="sw-doc-full-frame"
              />
            </div>
          )}

          {/* 3. EXCEL (.xlsx / .xls / .csv) TABLE READER */}
          {!loading && !error && (docType === 'xlsx' || docType === 'xls' || docType === 'csv') && (
            <div className="sw-doc-excel-wrap">
              {activeSheet && activeSheet.rows && activeSheet.rows.length > 0 ? (
                <div className="sw-doc-table-scroll" style={{ fontSize: `${zoom}%` }}>
                  <table className={`sw-doc-table ${wordWrap ? 'is-word-wrap' : ''}`}>
                    <thead>
                      <tr>
                        <th className="sw-doc-row-index">#</th>
                        {activeSheet.rows[0].map((cell, colIdx) => (
                          <th key={colIdx}>{String(cell ?? '')}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {activeSheet.rows.slice(1).map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          <td className="sw-doc-row-index">{rowIdx + 1}</td>
                          {row.map((cell, cellIdx) => (
                            <td key={cellIdx}>{String(cell ?? '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="sw-doc-empty-state">
                  <p>इस शीट में कोई डेटा उपलब्ध नहीं है।</p>
                </div>
              )}
            </div>
          )}

          {/* 4. PDF READER */}
          {!loading && !error && docType === 'pdf' && (
            <div className="sw-doc-pdf-wrap">
              <iframe
                title={docTitle}
                src={`${docUrl}#toolbar=1&navpanes=0&view=FitH`}
                className="sw-doc-full-frame"
              />
            </div>
          )}
        </div>

        {/* Semi-opaque Floating Focus Ball to Hide/Show Top Header Bar & Device Status Bar (Time/Signal/Battery) */}
        <button
          type="button"
          className={`sw-doc-floating-ball ${barsHidden ? 'is-focus-mode' : ''}`}
          onClick={toggleBarsAndFullscreen}
          title={barsHidden ? 'टॉप मेन्यू व स्टेटस बार दिखाएं (Show Bars)' : 'फुल स्क्रीन - टॉप मेन्यू व स्टेटस बार छिपाएं (Hide Bars)'}
          aria-label={barsHidden ? 'Show navigation and status bars' : 'Hide navigation and status bars for focus mode'}
        >
          <div className="sw-doc-ball-inner">
            {barsHidden ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            )}
          </div>
        </button>
      </div>
    </div>
  )
}
