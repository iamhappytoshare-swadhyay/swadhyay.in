import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Loader2,
  Moon,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  Search,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import TtsFloatingBar from './TtsFloatingBar.jsx'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scrollLock.js'
import { resolveMediaUrl, triggerSingleClickDownload } from '../utils/templateActionHandler.js'
import {
  cleanTextForSpeech,
  loadTtsSettings,
  saveTtsSettings,
  speakTextChunks,
  splitHtmlIntoSpeechChunks,
  stopAllSpeech,
} from '../utils/hindiTts.js'
import {
  cachePdfDocumentInBackground,
  loadPdfDocument,
  preloadPdfJs,
} from '../utils/pdfTextExtractor.js'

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
      s.onerror = () => reject(new Error(`Failed to load script ${src}`))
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

function PdfPageCanvas({
  pdfDoc,
  pageNum,
  defaultAspect,
  targetWidth,
  scrollRootRef,
  useWindowScroll,
  isSearchMatch,
  onCanvasRendered,
}) {
  const slotRef = useRef(null)
  const canvasRef = useRef(null)
  const [aspectRatio, setAspectRatio] = useState(defaultAspect)
  const [isVisibleNear, setIsVisibleNear] = useState(pageNum === 1)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    const el = slotRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      return undefined
    }
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisibleNear(true)
          }
        }
      },
      {
        root: useWindowScroll ? null : scrollRootRef?.current || null,
        rootMargin: '600px 0px',
      },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [scrollRootRef, useWindowScroll])

  useEffect(() => {
    if (!pdfDoc || !isVisibleNear || !targetWidth) return undefined
    let cancelled = false
    let renderTask = null

    pdfDoc
      .getPage(pageNum)
      .then(async (page) => {
        if (cancelled) return
        const baseVp = page.getViewport({ scale: 1 })
        if (baseVp.width > 0 && baseVp.height > 0) {
          setAspectRatio(baseVp.width / baseVp.height)
        }
        const canvas = canvasRef.current
        if (!canvas || cancelled) return

        const maxDpr = typeof window !== 'undefined' && window.innerWidth <= 900 ? 1.5 : 1.75
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
        const cssWidth = Math.max(240, targetWidth)
        const scale = (cssWidth / baseVp.width) * dpr
        const vp = page.getViewport({ scale })

        canvas.width = Math.max(1, Math.floor(vp.width))
        canvas.height = Math.max(1, Math.floor(vp.height))
        const ctx = canvas.getContext('2d', { alpha: false })
        if (!ctx) return

        renderTask = page.render({ canvasContext: ctx, viewport: vp })
        await renderTask.promise
        if (!cancelled) {
          setRendered(true)
          onCanvasRendered?.(pageNum, canvas, () => setRendered(false))
        }
      })
      .catch(() => {
        // Ignore cancelled renders
      })

    return () => {
      cancelled = true
      try {
        renderTask?.cancel?.()
      } catch {
        // ignore cancel
      }
    }
  }, [pdfDoc, pageNum, isVisibleNear, targetWidth, onCanvasRendered])

  return (
    <div
      ref={slotRef}
      data-pdf-page={pageNum}
      className={`sw-doc-pdf-page-card${isSearchMatch ? ' is-search-match' : ''}`}
      style={{ aspectRatio: String(aspectRatio || 0.707) }}
    >
      <canvas ref={canvasRef} className="sw-doc-pdf-canvas" />
      {!rendered ? (
        <div className="sw-doc-pdf-page-skeleton">पृष्ठ {pageNum}…</div>
      ) : null}
    </div>
  )
}

function PdfCanvasViewer({
  docUrl,
  scrollRootRef,
  useWindowScroll,
  orientationMode,
  filterMode = 'normal',
  jumpApiRef,
  highlightedPage,
  onPageMetrics,
  onFallback,
}) {
  const wrapRef = useRef(null)
  const [pdfDoc, setPdfDoc] = useState(null)
  const [numPages, setNumPages] = useState(0)
  const [defaultAspect, setDefaultAspect] = useState(0.707)
  const [containerWidth, setContainerWidth] = useState(0)
  const [loadingPages, setLoadingPages] = useState(true)
  const activeCanvasesRef = useRef(new Map())
  const pageTextCacheRef = useRef(new Map())

  useEffect(() => {
    pageTextCacheRef.current.clear()
  }, [docUrl])

  useEffect(() => {
    if (!jumpApiRef) return undefined
    jumpApiRef.current = {
      scrollToPage: (targetPage) => {
        const container = wrapRef.current
        if (!container) return
        const clamped = Math.max(1, Math.min(numPages || 1, Number(targetPage) || 1))
        const el = container.querySelector(`[data-pdf-page="${clamped}"]`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      },
      searchText: async (rawQuery) => {
        const q = String(rawQuery || '').trim().toLowerCase()
        if (!q || !pdfDoc || !numPages) return []
        const matches = []
        for (let p = 1; p <= numPages; p++) {
          let txt = pageTextCacheRef.current.get(p)
          if (txt === undefined) {
            try {
              const page = await pdfDoc.getPage(p)
              const tc = await page.getTextContent()
              txt = (tc?.items || [])
                .map((it) => it?.str || '')
                .join(' ')
                .replace(/\s+/g, ' ')
                .toLowerCase()
            } catch {
              txt = ''
            }
            pageTextCacheRef.current.set(p, txt)
          }
          if (txt.includes(q)) {
            matches.push(p)
          }
        }
        return matches
      },
    }
    return () => {
      if (jumpApiRef.current) jumpApiRef.current = null
    }
  }, [jumpApiRef, numPages, pdfDoc])

  useEffect(() => {
    let active = true
    let loadedDoc = null

    loadPdfDocument(docUrl, { disableFontFace: false })
      .then(async ({ pdfDoc: doc, resolvedUrl, fromCache }) => {
        if (!active) {
          try {
            await doc.destroy()
          } catch {
            // ignore
          }
          return
        }
        loadedDoc = doc
        let firstAspect = 0.707
        try {
          const p1 = await doc.getPage(1)
          const vp1 = p1.getViewport({ scale: 1 })
          if (vp1.width > 0 && vp1.height > 0) {
            firstAspect = vp1.width / vp1.height
          }
        } catch {
          // keep default aspect
        }
        if (!active) return
        const total = doc.numPages || 0
        setDefaultAspect(firstAspect)
        setNumPages(total)
        setPdfDoc(doc)
        setLoadingPages(false)
        onPageMetrics?.({ current: 1, total })
        if (!fromCache) {
          cachePdfDocumentInBackground(doc, resolvedUrl)
        }
      })
      .catch(() => {
        if (active) {
          setLoadingPages(false)
          onFallback?.()
        }
      })

    return () => {
      active = false
      if (loadedDoc) {
        try {
          void loadedDoc.destroy()
        } catch {
          // ignore
        }
      }
    }
  }, [docUrl, onFallback, onPageMetrics])

  useEffect(() => {
    if (!pdfDoc || !numPages || typeof window === 'undefined') return undefined
    const scrollTarget = useWindowScroll ? window : scrollRootRef?.current
    if (!scrollTarget) return undefined

    let rafId = 0
    const detectCurrentPage = () => {
      rafId = 0
      const container = wrapRef.current
      if (!container) return
      const cards = container.querySelectorAll('[data-pdf-page]')
      if (!cards.length) return
      const focusY = useWindowScroll
        ? window.innerHeight * 0.35
        : (scrollRootRef?.current?.getBoundingClientRect()?.top || 0) +
          (scrollRootRef?.current?.clientHeight || window.innerHeight) * 0.35

      let bestPage = 1
      let bestDist = Infinity
      cards.forEach((card) => {
        const rect = card.getBoundingClientRect()
        if (rect.top <= focusY && rect.bottom >= focusY) {
          bestPage = Number(card.getAttribute('data-pdf-page') || 1)
          bestDist = 0
          return
        }
        const dist = Math.min(Math.abs(rect.top - focusY), Math.abs(rect.bottom - focusY))
        if (dist < bestDist) {
          bestDist = dist
          bestPage = Number(card.getAttribute('data-pdf-page') || 1)
        }
      })
      onPageMetrics?.({ current: bestPage, total: numPages })
    }

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(detectCurrentPage)
    }

    scrollTarget.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      scrollTarget.removeEventListener('scroll', onScroll)
    }
  }, [pdfDoc, numPages, useWindowScroll, scrollRootRef, onPageMetrics])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined

    const updateWidth = () => {
      const w = Math.floor(el.clientWidth || 0)
      if (w > 0) setContainerWidth(w)
    }
    updateWidth()

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateWidth())
      ro.observe(el)
    }
    window.addEventListener('resize', updateWidth)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', updateWidth)
    }
  }, [orientationMode])

  const handleCanvasRendered = useCallback((pageNum, canvas, markUnrendered) => {
    const map = activeCanvasesRef.current
    if (map.has(pageNum)) map.delete(pageNum)
    map.set(pageNum, { canvas, markUnrendered })
    // Evict oldest offscreen canvases above 12 to keep mobile RAM safe on long NCERT books
    while (map.size > 12) {
      const oldestKey = map.keys().next().value
      if (oldestKey === pageNum) break
      const entry = map.get(oldestKey)
      map.delete(oldestKey)
      try {
        if (entry?.canvas) {
          entry.canvas.width = 0
          entry.canvas.height = 0
        }
        entry?.markUnrendered?.()
      } catch {
        // ignore
      }
    }
  }, [])

  const effectiveWidth = useMemo(() => {
    if (!containerWidth) return 0
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      return Math.min(containerWidth, orientationMode === 'portrait' ? 720 : 1120)
    }
    return containerWidth
  }, [containerWidth, orientationMode])

  return (
    <div
      className={`sw-doc-pdf-pages${filterMode !== 'normal' ? ` is-pdf-filter-${filterMode}` : ''}`}
      ref={wrapRef}
    >
      {loadingPages ? (
        <div className="sw-doc-loading-state">
          <div className="sw-doc-spinner" />
          <p>PDF लोड हो रहा है, कृपया प्रतीक्षा करें…</p>
        </div>
      ) : null}
      {!loadingPages && pdfDoc && effectiveWidth > 0
        ? Array.from({ length: numPages }, (_, idx) => (
            <PdfPageCanvas
              key={`${docUrl}:${idx + 1}`}
              pdfDoc={pdfDoc}
              pageNum={idx + 1}
              defaultAspect={defaultAspect}
              targetWidth={effectiveWidth}
              scrollRootRef={scrollRootRef}
              useWindowScroll={useWindowScroll}
              isSearchMatch={highlightedPage === idx + 1}
              onCanvasRendered={handleCanvasRendered}
            />
          ))
        : null}
    </div>
  )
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
  const [headerHidden, setHeaderHidden] = useState(false)
  const [pdfFallbackIframe, setPdfFallbackIframe] = useState(false)
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false,
  )
  const containerRef = useRef(null)
  const contentRef = useRef(null)
  const speechRef = useRef(null)
  const lastScrollYRef = useRef(0)
  const pdfJumpRef = useRef(null)

  const [pdfPageInfo, setPdfPageInfo] = useState({ current: 1, total: 0 })
  const [pageJumpOpen, setPageJumpOpen] = useState(false)
  const [pageJumpVal, setPageJumpVal] = useState('')
  const [topJumpOpen, setTopJumpOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchMatches, setSearchMatches] = useState([])
  const [searchIdx, setSearchIdx] = useState(-1)
  const [searchBusy, setSearchBusy] = useState(false)
  const [searchSearched, setSearchSearched] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [pdfFilterMode, setPdfFilterMode] = useState(() => {
    try {
      const saved = localStorage.getItem('swadhyay_pdf_read_filter')
      if (saved === 'sepia' || saved === 'dark' || saved === 'normal') return saved
    } catch {
      // ignore storage errors
    }
    return 'normal'
  })

  const [orientationMode, setOrientationMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight ? 'landscape' : 'portrait',
  )
  const [isCssLandscape, setIsCssLandscape] = useState(false)
  const useMobilePageFlow = isMobileViewport && !isCssLandscape
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [speakingChunkIdx, setSpeakingChunkIdx] = useState(-1)
  const [ttsChunksState, setTtsChunksState] = useState({ url: '', chunks: [] })
  const [ttsExtracting, setTtsExtracting] = useState(false)
  const [ttsSettings, setTtsSettings] = useState(() => loadTtsSettings())

  const rawDocUrl = docItem?.href || docItem?.url || docItem?.fileUrl || ''
  const docUrl = useMemo(() => resolveMediaUrl(rawDocUrl), [rawDocUrl])
  const ttsChunks = ttsChunksState.url === docUrl ? ttsChunksState.chunks : []
  const docTitle = docItem?.title || docItem?.name || 'Document'
  const explicitFileName = docItem?.fileName || docItem?.filename || docItem?.name || ''
  const docType = useMemo(() => detectDocType(docUrl, docTitle), [docUrl, docTitle])

  // Word wrap: true by default for Word (.docx), false by default for Excel (.xlsx/.xls/.csv)
  const [wordWrap, setWordWrap] = useState(() => docType === 'docx')

  useEffect(() => {
    setWordWrap(docType === 'docx')
  }, [docType])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const checkViewport = () => setIsMobileViewport(window.innerWidth <= 900)
    checkViewport()
    window.addEventListener('resize', checkViewport)
    return () => window.removeEventListener('resize', checkViewport)
  }, [])

  // On mobile portrait/native flow, scroll window directly so browser top/bottom bars
  // and modal top bar slide away on scroll down; on desktop, lock background body scroll.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    if (useMobilePageFlow) {
      const prevScrollY = typeof window !== 'undefined' ? window.scrollY : 0
      document.documentElement.classList.add('sw-doc-viewer-open')
      document.body.classList.add('sw-doc-viewer-open')
      document.documentElement.style.overflow = ''
      document.body.style.overflow = ''
      lastScrollYRef.current = 0
      try {
        window.scrollTo(0, 0)
      } catch {
        // ignore scroll reset
      }

      let ticking = false
      const onWindowScroll = () => {
        if (ticking) return
        ticking = true
        window.requestAnimationFrame(() => {
          ticking = false
          const y = window.scrollY || 0
          const lastY = lastScrollYRef.current
          if (y > lastY + 4 && y > 48) {
            setHeaderHidden(true)
          } else if (y < lastY - 6 || y <= 20) {
            setHeaderHidden(false)
          }
          lastScrollYRef.current = y
        })
      }
      window.addEventListener('scroll', onWindowScroll, { passive: true })

      return () => {
        window.removeEventListener('scroll', onWindowScroll)
        document.documentElement.classList.remove('sw-doc-viewer-open')
        document.body.classList.remove('sw-doc-viewer-open')
        if (prevScrollY > 0) {
          try {
            window.scrollTo(0, prevScrollY)
          } catch {
            // ignore scroll restore
          }
        }
      }
    }

    lockBodyScroll()
    return () => {
      unlockBodyScroll()
    }
  }, [useMobilePageFlow])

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

  // Cleanup: exit fullscreen, unlock orientation, and stop TTS when modal unmounts
  useEffect(() => {
    return () => {
      if (speechRef.current) {
        speechRef.current.stop()
        speechRef.current = null
      } else {
        stopAllSpeech()
      }
      try {
        window.screen?.orientation?.unlock?.()
      } catch {
        // ignore orientation unlock error
      }
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        try {
          if (document.exitFullscreen) {
            document.exitFullscreen()
          } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen()
          }
        } catch {
          // ignore fullscreen exit error
        }
      }
    }
  }, [])

  const stopSpeech = useCallback(() => {
    if (speechRef.current) {
      speechRef.current.stop()
      speechRef.current = null
    } else {
      stopAllSpeech()
    }
    setIsSpeaking(false)
    setIsPaused(false)
    setSpeakingChunkIdx(-1)
  }, [])

  useEffect(() => {
    return () => {
      stopSpeech()
    }
  }, [docUrl, docType, stopSpeech])

  const handlePdfMetrics = useCallback((info) => {
    setPdfPageInfo((prev) =>
      prev.current === info.current && prev.total === info.total ? prev : info,
    )
  }, [])

  const handleCyclePdfFilter = () => {
    const order = ['normal', 'sepia', 'dark']
    const next = order[(order.indexOf(pdfFilterMode) + 1) % order.length]
    setPdfFilterMode(next)
    try {
      localStorage.setItem('swadhyay_pdf_read_filter', next)
    } catch {
      // ignore storage errors
    }
    const labels = {
      normal: 'रीडिंग मोड: सामान्य',
      sepia: 'रीडिंग मोड: आई-कम्फर्ट (Sepia)',
      dark: 'रीडिंग मोड: नाइट मोड',
    }
    window.dispatchEvent(new CustomEvent('swadhyay:toast', { detail: labels[next] }))
  }

  const handlePageJumpSubmit = (e) => {
    e.preventDefault()
    const num = Number(pageJumpVal)
    if (Number.isFinite(num) && num >= 1) {
      pdfJumpRef.current?.scrollToPage?.(num)
    }
    setPageJumpOpen(false)
    setTopJumpOpen(false)
    setPageJumpVal('')
  }

  const handleToggleTopJump = () => {
    setHeaderHidden(false)
    setSearchOpen(false)
    setTopJumpOpen((prev) => {
      const next = !prev
      if (next) {
        setPageJumpVal(String(pdfPageInfo.current || 1))
      } else {
        setPageJumpVal('')
      }
      return next
    })
  }

  const handleToggleSearch = () => {
    setHeaderHidden(false)
    setTopJumpOpen(false)
    setSearchOpen((prev) => {
      const next = !prev
      if (!next) {
        setSearchMatches([])
        setSearchIdx(-1)
        setSearchSearched(false)
      }
      return next
    })
  }

  const handleSearchSubmit = async (e) => {
    e?.preventDefault?.()
    const q = searchQuery.trim()
    if (!q || !pdfJumpRef.current?.searchText) return
    setSearchBusy(true)
    setSearchSearched(true)
    try {
      const pages = await pdfJumpRef.current.searchText(q)
      setSearchMatches(pages)
      if (pages.length > 0) {
        setSearchIdx(0)
        pdfJumpRef.current.scrollToPage?.(pages[0])
      } else {
        setSearchIdx(-1)
      }
    } finally {
      setSearchBusy(false)
    }
  }

  const handleStepSearchMatch = (delta) => {
    if (!searchMatches.length) return
    const nextIdx = (searchIdx + delta + searchMatches.length) % searchMatches.length
    setSearchIdx(nextIdx)
    pdfJumpRef.current?.scrollToPage?.(searchMatches[nextIdx])
  }

  const handlePdfFallback = useCallback(() => {
    setPdfFallbackIframe(true)
  }, [])

  const handleInnerScroll = useCallback(
    (e) => {
      if (useMobilePageFlow) return
      const y = e?.currentTarget?.scrollTop || 0
      const lastY = lastScrollYRef.current
      if (y > lastY + 4 && y > 48) {
        setHeaderHidden(true)
      } else if (y < lastY - 6 || y <= 20) {
        setHeaderHidden(false)
      }
      lastScrollYRef.current = y
    },
    [useMobilePageFlow],
  )

  const getDocumentSpeechChunks = useCallback(async () => {
    if (docType === 'docx') {
      return splitHtmlIntoSpeechChunks('', docHtml || '')
    }
    if (docType === 'xlsx' || docType === 'xls' || docType === 'csv') {
      const sheet = sheets[activeSheetIdx] || sheets[0]
      if (!sheet?.rows?.length) return []
      return sheet.rows
        .map((row) =>
          cleanTextForSpeech(
            (Array.isArray(row) ? row : [])
              .map((cell) => String(cell ?? '').trim())
              .filter(Boolean)
              .join(', '),
          ),
        )
        .filter(Boolean)
    }
    return []
  }, [docType, docHtml, sheets, activeSheetIdx])

  const startSpeechWithChunks = useCallback(
    (chunks, startIdx = 0, overrideSettings = ttsSettings) => {
      if (!Array.isArray(chunks) || chunks.length === 0) return
      if (speechRef.current) {
        speechRef.current.stop()
        speechRef.current = null
      }
      setTtsChunksState({ url: docUrl, chunks })
      setIsSpeaking(true)
      setIsPaused(false)
      speechRef.current = speakTextChunks({
        chunks,
        startIndex: startIdx,
        voiceId: overrideSettings.voiceId,
        rate: overrideSettings.rate,
        onChunkStart: (idx) => {
          setSpeakingChunkIdx(idx)
        },
        onEnd: () => {
          setIsSpeaking(false)
          setIsPaused(false)
          setSpeakingChunkIdx(-1)
          speechRef.current = null
        },
        onError: () => {
          setIsSpeaking(false)
          setIsPaused(false)
          setSpeakingChunkIdx(-1)
          speechRef.current = null
        },
      })
    },
    [docUrl, ttsSettings],
  )

  const handleToggleSpeech = async () => {
    if (isSpeaking) {
      stopSpeech()
      return
    }
    if (ttsExtracting || !docUrl) return
    setTtsExtracting(true)
    try {
      const chunks = ttsChunks.length > 0 ? ttsChunks : await getDocumentSpeechChunks()
      if (!chunks || chunks.length === 0) {
        window.dispatchEvent(
          new CustomEvent('swadhyay:toast', {
            detail: 'इस दस्तावेज़ में पढ़ने योग्य ऊपरी टेक्स्ट उपलब्ध नहीं है।',
          }),
        )
        return
      }
      startSpeechWithChunks(chunks, 0, ttsSettings)
    } catch (err) {
      console.warn('[DocumentViewer] TTS extraction error:', err)
      window.dispatchEvent(
        new CustomEvent('swadhyay:toast', {
          detail: 'दस्तावेज़ का टेक्स्ट पढ़ने में समस्या आई।',
        }),
      )
    } finally {
      setTtsExtracting(false)
    }
  }

  const handlePauseResumeSpeech = () => {
    if (!isSpeaking || !speechRef.current) return
    if (isPaused) {
      speechRef.current.resume?.()
      setIsPaused(false)
    } else {
      speechRef.current.pause?.()
      setIsPaused(true)
    }
  }

  const handlePrevSpeechChunk = () => {
    if (ttsChunks.length === 0) return
    const prevIdx = Math.max(0, (speakingChunkIdx >= 0 ? speakingChunkIdx : 0) - 1)
    startSpeechWithChunks(ttsChunks, prevIdx, ttsSettings)
  }

  const handleNextSpeechChunk = () => {
    if (ttsChunks.length === 0) return
    const nextIdx = Math.min(
      ttsChunks.length - 1,
      (speakingChunkIdx >= 0 ? speakingChunkIdx : 0) + 1,
    )
    startSpeechWithChunks(ttsChunks, nextIdx, ttsSettings)
  }

  const handleUpdateTtsSettings = (patch) => {
    const next = { ...ttsSettings, ...patch }
    setTtsSettings(next)
    saveTtsSettings(next)
    if (isSpeaking && ttsChunks.length > 0) {
      if (patch.voiceId !== undefined && patch.voiceId !== ttsSettings.voiceId) {
        const resumeIdx = speakingChunkIdx >= 0 ? speakingChunkIdx : 0
        startSpeechWithChunks(ttsChunks, resumeIdx, next)
      } else if (patch.rate !== undefined && speechRef.current?.setRate) {
        speechRef.current.setRate(next.rate)
      }
    }
  }

  const handleTestVoice = () => {
    if (ttsChunks.length === 0) return
    const targetIdx = speakingChunkIdx >= 0 ? speakingChunkIdx : 0
    startSpeechWithChunks(ttsChunks, targetIdx, ttsSettings)
  }

  const handleToggleOrientation = async () => {
    const nextMode = orientationMode === 'landscape' ? 'portrait' : 'landscape'
    setOrientationMode(nextMode)

    const isMobileDevice =
      typeof window !== 'undefined' &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 900)

    if (nextMode === 'landscape') {
      let lockedNative = false
      try {
        const el = containerRef.current || document.documentElement
        if (el.requestFullscreen && !document.fullscreenElement) {
          await el.requestFullscreen()
        } else if (el.webkitRequestFullscreen && !document.webkitFullscreenElement) {
          await el.webkitRequestFullscreen()
        }
        if (window.screen?.orientation?.lock) {
          await window.screen.orientation.lock('landscape')
          lockedNative = true
        }
      } catch {
        lockedNative = false
      }
      setIsCssLandscape(isMobileDevice && !lockedNative)
    } else {
      setIsCssLandscape(false)
      setHeaderHidden(false)
      try {
        window.screen?.orientation?.unlock?.()
      } catch {
        // ignore orientation unlock error
      }
      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          if (document.exitFullscreen) {
            await document.exitFullscreen()
          } else if (document.webkitExitFullscreen) {
            await document.webkitExitFullscreen()
          }
        }
      } catch {
        // ignore fullscreen exit error
      }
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
    setTopJumpOpen(false)
    setSearchOpen(false)
    setSearchQuery('')
    setSearchMatches([])
    setSearchIdx(-1)
    setSearchSearched(false)

    if (docType === 'pdf') {
      // Pre-warm PDF.js module & worker immediately while container mounts
      void preloadPdfJs().catch(() => {})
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
    if (!docUrl) return
    onTrackDownload?.(docItem)
    const defaultExt = docType && docType !== 'pdf' ? `.${docType}` : '.pdf'
    const fallbackName =
      docTitle && docTitle !== 'Document' ? `${docTitle}${defaultExt}` : `document${defaultExt}`
    triggerSingleClickDownload(docUrl, fallbackName, explicitFileName, defaultExt)
  }

  const handleOpenExternal = () => {
    onTrackDownload?.(docItem)
    window.open(docUrl, '_blank', 'noopener,noreferrer')
  }

  const handlePrintDocument = async () => {
    if (isPrinting) return
    if (docType === 'pdf' && docUrl) {
      setIsPrinting(true)
      try {
        let res = null
        if (typeof caches !== 'undefined') {
          try {
            const cache = await caches.open('swadhyay-pdf-cache-v1')
            res = await cache.match(docUrl)
          } catch {
            res = null
          }
        }
        if (!res) {
          res = await fetch(docUrl)
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buf = await res.arrayBuffer()
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }))
        const iframe = document.createElement('iframe')
        iframe.style.position = 'fixed'
        iframe.style.right = '0'
        iframe.style.bottom = '0'
        iframe.style.width = '1px'
        iframe.style.height = '1px'
        iframe.style.border = '0'
        iframe.style.opacity = '0'
        iframe.style.pointerEvents = 'none'
        iframe.setAttribute('aria-hidden', 'true')
        const cleanup = () => {
          try {
            iframe.remove()
          } catch {
            // ignore
          }
          try {
            URL.revokeObjectURL(blobUrl)
          } catch {
            // ignore
          }
        }
        iframe.onload = () => {
          try {
            iframe.contentWindow?.focus?.()
            iframe.contentWindow?.print?.()
          } catch {
            window.open(blobUrl, '_blank', 'noopener,noreferrer')
          }
          setTimeout(cleanup, 60000)
        }
        iframe.onerror = () => {
          cleanup()
          window.open(docUrl, '_blank', 'noopener,noreferrer')
        }
        document.body.appendChild(iframe)
        iframe.src = blobUrl
      } catch {
        window.open(docUrl, '_blank', 'noopener,noreferrer')
      } finally {
        setIsPrinting(false)
      }
      return
    }

    if (typeof document !== 'undefined') {
      document.body.classList.add('sw-doc-printing')
      const clearPrintClass = () => {
        document.body.classList.remove('sw-doc-printing')
        window.removeEventListener('afterprint', clearPrintClass)
      }
      window.addEventListener('afterprint', clearPrintClass)
      setTimeout(() => {
        try {
          window.print()
        } finally {
          setTimeout(clearPrintClass, 1000)
        }
      }, 60)
    }
  }

  const activeSheet = sheets[activeSheetIdx] || sheets[0]

  const modalNode = (
    <div
      className={`sw-doc-modal-overlay ${barsHidden ? 'has-fullscreen' : ''} ${useMobilePageFlow ? 'is-mobile-page-flow' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={docTitle}
      data-theme={theme}
      onClick={(e) => {
        if (e.target === e.currentTarget && !barsHidden) onClose?.()
      }}
    >
      <div
        className={`sw-doc-modal-container ${barsHidden ? 'bars-hidden' : ''} ${orientationMode === 'landscape' ? 'is-view-landscape' : 'is-view-portrait'} ${isCssLandscape ? 'is-css-landscape' : ''}`}
        ref={containerRef}
      >
        {/* Sticky Header Toolbar (One-Liner style) */}
        <header className={`sw-doc-modal-header mqp-oneliner-header${headerHidden ? ' is-scroll-hidden' : ''}`}>
          {docType !== 'pdf' && <div className="sw-doc-header-left" />}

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

          {/* Action Buttons (Left-to-Right justified for PDF) */}
          <div className={`sw-doc-header-right${docType === 'pdf' ? ' is-justified' : ''}`}>
            {docType === 'pdf' ? (
              <>
                <button
                  type="button"
                  className={`sw-doc-btn sw-doc-search-btn${searchOpen ? ' is-active' : ''}`}
                  onClick={handleToggleSearch}
                  title="PDF में खोजें (Search)"
                  aria-label="Search in PDF"
                >
                  <Search size={15} strokeWidth={2.3} />
                </button>

                <button
                  type="button"
                  className={`sw-doc-btn sw-doc-gotopage-btn${topJumpOpen ? ' is-active' : ''}`}
                  onClick={handleToggleTopJump}
                  title="पेज नंबर पर जाएँ (Go to Page)"
                  aria-label="Go to page number"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <path d="M6.5 15h4.8" />
                    <polyline points="9.3 12.8 11.5 15 9.3 17.2" />
                    <path d="M13.4 11.8h4.4l-2.6 6.4" />
                  </svg>
                </button>

                <button
                  type="button"
                  className={`sw-doc-btn sw-doc-filter-btn${pdfFilterMode !== 'normal' ? ` is-filter-${pdfFilterMode}` : ''}`}
                  onClick={handleCyclePdfFilter}
                  title={
                    pdfFilterMode === 'sepia'
                      ? 'आई-कम्फर्ट मोड (नाइट मोड के लिए दबाएँ)'
                      : pdfFilterMode === 'dark'
                        ? 'नाइट मोड (सामान्य के लिए दबाएँ)'
                        : 'रीडिंग मोड बदलें (आई-कम्फर्ट / नाइट)'
                  }
                  aria-label="Toggle PDF reading filter"
                >
                  {pdfFilterMode === 'dark' ? (
                    <Moon size={15} strokeWidth={2.3} />
                  ) : pdfFilterMode === 'sepia' ? (
                    <Eye size={15} strokeWidth={2.3} />
                  ) : (
                    <Sun size={15} strokeWidth={2.3} />
                  )}
                </button>
              </>
            ) : null}

            {docType !== 'pdf' && docType !== 'doc' ? (
              <button
                type="button"
                className={`sw-doc-btn sw-doc-tts-btn mqp-oneliner-tts-btn ${isSpeaking ? 'is-speaking' : ''}`}
                onClick={handleToggleSpeech}
                disabled={ttsExtracting || loading || Boolean(error)}
                title={
                  ttsExtracting
                    ? 'टेक्स्ट तैयार हो रहा है...'
                    : isSpeaking
                      ? 'पढ़ना बंद करें'
                      : 'सुनें (हिंदी आवाज़)'
                }
                aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
              >
                {ttsExtracting ? (
                  <Loader2 size={15} className="mqp-spin" />
                ) : isSpeaking ? (
                  <VolumeX size={15} strokeWidth={2.3} />
                ) : (
                  <Volume2 size={15} strokeWidth={2.3} />
                )}
              </button>
            ) : null}

            <button
              type="button"
              className={`sw-doc-btn sw-doc-orient-btn ${orientationMode === 'landscape' ? 'is-active' : ''}`}
              onClick={handleToggleOrientation}
              title={
                orientationMode === 'landscape'
                  ? 'पोर्ट्रेट व्यू में देखें (Portrait)'
                  : 'लैंडस्केप व्यू में देखें (Landscape)'
              }
              aria-label={
                orientationMode === 'landscape'
                  ? 'Switch to Portrait view'
                  : 'Switch to Landscape view'
              }
            >
              {orientationMode === 'landscape' ? (
                <RectangleVertical size={15} strokeWidth={2.3} />
              ) : (
                <RectangleHorizontal size={15} strokeWidth={2.3} />
              )}
            </button>

            <button
              type="button"
              className="sw-doc-btn sw-doc-action-btn sw-doc-download-btn"
              onClick={handleDownload}
              title="डाउनलोड करें (Download)"
              aria-label="Download file"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span className="sw-doc-btn-label">डाउनलोड</span>
            </button>

            <button
              type="button"
              className="sw-doc-btn sw-doc-print-btn"
              onClick={handlePrintDocument}
              disabled={isPrinting}
              title="प्रिंट करें (Print)"
              aria-label="Print document"
            >
              {isPrinting ? (
                <Loader2 size={15} className="mqp-spin" />
              ) : (
                <Printer size={15} strokeWidth={2.3} />
              )}
            </button>

            <button
              type="button"
              className="sw-doc-btn sw-doc-close-btn"
              onClick={() => {
                stopSpeech()
                onClose?.()
              }}
              title="बंद करें (Close)"
              aria-label="Close"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </header>

        {/* Compact Top Popover Bar: Search or Go to Page Number (PDF) */}
        {docType === 'pdf' && (searchOpen || topJumpOpen) ? (
          <div
            className={`sw-doc-top-subbar${useMobilePageFlow ? ' is-fixed-subbar' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {searchOpen ? (
              <form className="sw-doc-search-form" onSubmit={handleSearchSubmit}>
                <Search size={14} className="sw-doc-subbar-icon" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    if (!e.target.value.trim()) {
                      setSearchMatches([])
                      setSearchIdx(-1)
                      setSearchSearched(false)
                    }
                  }}
                  placeholder="PDF में शब्द खोजें…"
                  className="sw-doc-subbar-input"
                  autoFocus
                  aria-label="Search text in PDF"
                />
                {searchBusy ? (
                  <Loader2 size={15} className="mqp-spin sw-doc-subbar-spinner" />
                ) : (
                  <button type="submit" className="sw-doc-subbar-go">
                    खोजें
                  </button>
                )}
                {searchSearched ? (
                  <span className="sw-doc-search-count">
                    {searchMatches.length > 0
                      ? `${searchIdx + 1}/${searchMatches.length} (P.${searchMatches[searchIdx]})`
                      : 'नहीं मिला'}
                  </span>
                ) : null}
                {searchMatches.length > 1 ? (
                  <div className="sw-doc-search-nav">
                    <button
                      type="button"
                      className="sw-doc-subbar-step"
                      onClick={() => handleStepSearchMatch(-1)}
                      title="पिछला परिणाम"
                      aria-label="Previous search match"
                    >
                      <ChevronUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="sw-doc-subbar-step"
                      onClick={() => handleStepSearchMatch(1)}
                      title="अगला परिणाम"
                      aria-label="Next search match"
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="sw-doc-subbar-close"
                  onClick={handleToggleSearch}
                  aria-label="Close search bar"
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <form className="sw-doc-jump-top-form" onSubmit={handlePageJumpSubmit}>
                <span className="sw-doc-jump-top-label">
                  पेज (1{pdfPageInfo.total > 0 ? `–${pdfPageInfo.total}` : ''}):
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={pdfPageInfo.total || 9999}
                  value={pageJumpVal}
                  onChange={(e) => setPageJumpVal(e.target.value)}
                  placeholder={`1-${pdfPageInfo.total || 1}`}
                  className="sw-doc-subbar-input is-num"
                  autoFocus
                  aria-label="Enter page number"
                />
                <button type="submit" className="sw-doc-subbar-go">
                  जाएँ
                </button>
                <button
                  type="button"
                  className="sw-doc-subbar-close"
                  onClick={handleToggleTopJump}
                  aria-label="Close go to page"
                >
                  <X size={14} />
                </button>
              </form>
            )}
          </div>
        ) : null}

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
        <div
          className="sw-doc-modal-body"
          ref={contentRef}
          onScroll={handleInnerScroll}
        >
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
              {!pdfFallbackIframe ? (
                <PdfCanvasViewer
                  key={docUrl}
                  docUrl={docUrl}
                  scrollRootRef={contentRef}
                  useWindowScroll={useMobilePageFlow}
                  orientationMode={orientationMode}
                  filterMode={pdfFilterMode}
                  jumpApiRef={pdfJumpRef}
                  highlightedPage={
                    searchOpen && searchIdx >= 0 ? searchMatches[searchIdx] : null
                  }
                  onPageMetrics={handlePdfMetrics}
                  onFallback={handlePdfFallback}
                />
              ) : (
                <iframe
                  title={docTitle}
                  src={
                    typeof window !== 'undefined' &&
                    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
                      window.innerWidth <= 768)
                      ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(docUrl)}`
                      : `${docUrl}#toolbar=1&navpanes=0&view=${orientationMode === 'portrait' ? 'Fit' : 'FitH'}`
                  }
                  className="sw-doc-full-frame"
                />
              )}
            </div>
          )}
        </div>

        {docType === 'pdf' && !pdfFallbackIframe && pdfPageInfo.total > 0 ? (
          <div
            className="sw-doc-page-pill-wrap"
            onClick={(e) => e.stopPropagation()}
          >
            {pageJumpOpen ? (
              <form className="sw-doc-page-jump-form" onSubmit={handlePageJumpSubmit}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={pdfPageInfo.total}
                  value={pageJumpVal}
                  onChange={(e) => setPageJumpVal(e.target.value)}
                  placeholder={`1-${pdfPageInfo.total}`}
                  className="sw-doc-page-jump-input"
                  autoFocus
                  aria-label="Go to page number"
                />
                <button type="submit" className="sw-doc-page-jump-go">
                  जाएँ
                </button>
                <button
                  type="button"
                  className="sw-doc-page-jump-cancel"
                  onClick={() => {
                    setPageJumpOpen(false)
                    setPageJumpVal('')
                  }}
                  aria-label="Cancel page jump"
                >
                  ✕
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="sw-doc-page-pill"
                onClick={() => {
                  setPageJumpVal(String(pdfPageInfo.current || 1))
                  setPageJumpOpen(true)
                }}
                title="किसी पृष्ठ पर जाने के लिए टैप करें"
                aria-label={`Page ${pdfPageInfo.current} of ${pdfPageInfo.total}, tap to jump`}
              >
                <span>{pdfPageInfo.current}</span>
                <span className="sw-doc-page-sep">/</span>
                <span>{pdfPageInfo.total}</span>
              </button>
            )}
          </div>
        ) : null}

        {docType !== 'pdf' ? (
          <TtsFloatingBar
            isSpeaking={isSpeaking}
            isPaused={isPaused}
            currentIndex={speakingChunkIdx}
            totalCount={ttsChunks.length}
            ttsSettings={ttsSettings}
            onPrev={handlePrevSpeechChunk}
            onPauseResume={handlePauseResumeSpeech}
            onNext={handleNextSpeechChunk}
            onUpdateSettings={handleUpdateTtsSettings}
            onTestVoice={handleTestVoice}
            onClose={stopSpeech}
          />
        ) : null}

      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode
}
