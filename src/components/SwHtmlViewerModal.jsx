import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Loader2, Moon, Share2, Sun, Volume2, VolumeX, X } from 'lucide-react'
import UniversalPostRenderer from './UniversalPostRenderer.jsx'
import { adjustNarrowFloatedImages, renderMathInHtml } from '../utils/renderMathHtml.js'
import { hasDevanagari, translatePostToEnglish } from '../utils/translateHtml.js'
import { useArticleReader } from '../utils/useArticleReader.jsx'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scrollLock.js'
import { handleTemplateCardClick } from '../utils/templateActionHandler.js'
import '../styles/modernQuizPlayer.css'

export default function SwHtmlViewerModal({
  item,
  onClose,
  loading = false,
  loadingText = 'सामग्री लोड हो रही है…',
  initialLang = 'hi',
  initialTheme = null,
  onLangChange,
  onThemeChange,
  onShare = null,
  onContentClick,
  afterContent = null,
}) {
  const [viewerLang, setViewerLang] = useState(() => (initialLang === 'en' ? 'en' : 'hi'))
  const [isTranslating, setIsTranslating] = useState(false)
  const [translatedData, setTranslatedData] = useState(null)
  const [headerHidden, setHeaderHidden] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const shareTimerRef = useRef(null)
  const proseRef = useRef(null)
  const bodyRef = useRef(null)
  const contentWrapRef = useRef(null)
  const [pinchZoom, setPinchZoom] = useState(1)
  const [isPinching, setIsPinching] = useState(false)
  const pinchZoomRef = useRef(1)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  const [viewerTheme, setViewerTheme] = useState(() => {
    if (initialTheme === 'dark' || initialTheme === 'light') return initialTheme
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') || 'light'
    }
    return 'light'
  })

  const rawTitle = item?.title || 'विवरण'
  const rawHtml = item?.html || ''
  const itemIdentity = `${item?.id || ''}:${rawTitle}:${rawHtml}`
  const activeTranslated =
    translatedData && translatedData.identity === itemIdentity ? translatedData : null
  const displayTitle =
    viewerLang === 'en' && activeTranslated?.title ? activeTranslated.title : rawTitle
  const displayHtml =
    viewerLang === 'en' && activeTranslated?.html ? activeTranslated.html : rawHtml

  const {
    articleRef,
    handleDoubleClick,
    floatingBar,
    isSpeaking,
    handleToggleSpeech,
    stopSpeech,
  } = useArticleReader({
    title: displayTitle,
    html: displayHtml,
    contentKey: `${item?.id || rawTitle}:${viewerLang}`,
    ttsEnabled: Boolean(item) && !loading,
  })

  const stopTtsRef = useRef(stopSpeech)
  useEffect(() => {
    stopTtsRef.current = stopSpeech
  }, [stopSpeech])

  useEffect(() => {
    stopTtsRef.current?.()
    pinchZoomRef.current = 1
    setPinchZoom(1)
    if (contentWrapRef.current) {
      contentWrapRef.current.style.zoom = String(fontScaleRef.current || 1)
    }
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0
    }
    return () => {
      stopTtsRef.current?.()
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current)
    }
  }, [itemIdentity])

  useEffect(() => {
    if (!item || loading || viewerLang !== 'en' || item?.interactiveTool) return undefined
    if (activeTranslated || (!hasDevanagari(rawTitle) && !hasDevanagari(rawHtml))) {
      return undefined
    }
    let cancelled = false
    const id = window.setTimeout(() => {
      if (!cancelled) setIsTranslating(true)
    }, 0)
    translatePostToEnglish({
      id: item?.id ? `post_${item.id}` : `html_popup_${rawTitle}`,
      title: rawTitle,
      html: rawHtml,
    })
      .then((res) => {
        if (!cancelled && res) setTranslatedData({ ...res, identity: itemIdentity })
      })
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(id)
        if (!cancelled) setIsTranslating(false)
      })
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [item, loading, viewerLang, rawTitle, rawHtml, activeTranslated, itemIdentity])

  const hasItem = Boolean(item)
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false,
  )
  const isMobileViewportRef = useRef(isMobileViewport)
  useEffect(() => {
    isMobileViewportRef.current = isMobileViewport
  }, [isMobileViewport])

  useEffect(() => {
    if (!hasItem) return undefined
    const targetEl = bodyRef.current
    if (!targetEl) return undefined

    let startDist = 0
    let startScale = 1
    let activeScale = pinchZoomRef.current
    let rafId = 0
    let pendingScale = null
    let pendingMidY = 0

    const getTouchDist = (touches) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

    const getScrollTop = () =>
      isMobileViewportRef.current ? window.scrollY : (bodyRef.current?.scrollTop || 0)

    const setScrollTop = (y) => {
      const clamped = Math.max(0, y)
      if (isMobileViewportRef.current) {
        window.scrollTo(0, clamped)
      } else if (bodyRef.current) {
        bodyRef.current.scrollTop = clamped
      }
    }

    const applyZoomFrame = () => {
      rafId = 0
      if (pendingScale === null) return
      const nextScale = pendingScale
      const midY = pendingMidY
      pendingScale = null
      const wrapEl = contentWrapRef.current
      if (!wrapEl) return
      const prevScale = activeScale
      if (Math.abs(nextScale - prevScale) < 0.002) return

      const rect = wrapEl.getBoundingClientRect()
      const pointInContent = (midY - rect.top) / prevScale
      const appliedZoom = Math.min(2.5, Math.max(0.75, Math.round(fontScaleRef.current * nextScale * 1000) / 1000))
      wrapEl.style.zoom = String(appliedZoom)
      activeScale = nextScale
      pinchZoomRef.current = nextScale
      if (Number.isFinite(pointInContent)) {
        setScrollTop(getScrollTop() + pointInContent * (nextScale - prevScale))
      }
    }

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 2) {
        startDist = getTouchDist(e.touches)
        startScale = pinchZoomRef.current || 1
        activeScale = startScale
        setIsPinching(true)
      }
    }

    const onTouchMove = (e) => {
      if (e.touches && e.touches.length === 2 && startDist > 0) {
        e.preventDefault()
        const currDist = getTouchDist(e.touches)
        const rawNext = startScale * (currDist / startDist)
        pendingScale = Math.min(2.5, Math.max(0.85, Math.round(rawNext * 100) / 100))
        pendingMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2
        if (!rafId) {
          rafId = window.requestAnimationFrame(applyZoomFrame)
        }
      }
    }

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        if (startDist > 0) {
          startDist = 0
          if (rafId) {
            window.cancelAnimationFrame(rafId)
            applyZoomFrame()
          }
          setIsPinching(false)
          setPinchZoom(pinchZoomRef.current)
        }
      }
    }

    targetEl.addEventListener('touchstart', onTouchStart, { passive: true })
    targetEl.addEventListener('touchmove', onTouchMove, { passive: false })
    targetEl.addEventListener('touchend', onTouchEnd, { passive: true })
    targetEl.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      targetEl.removeEventListener('touchstart', onTouchStart)
      targetEl.removeEventListener('touchmove', onTouchMove)
      targetEl.removeEventListener('touchend', onTouchEnd)
      targetEl.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [hasItem])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const checkViewport = () => setIsMobileViewport(window.innerWidth <= 900)
    checkViewport()
    window.addEventListener('resize', checkViewport)
    return () => window.removeEventListener('resize', checkViewport)
  }, [])

  useEffect(() => {
    if (!hasItem || typeof document === 'undefined') return undefined
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 900
    const prevScrollY = typeof window !== 'undefined' ? window.scrollY : 0

    if (mobile) {
      document.documentElement.classList.add('sw-html-viewer-open')
      document.body.classList.add('sw-html-viewer-open')
      document.documentElement.style.overflow = ''
      document.body.style.overflow = ''
      const hashStr = typeof window !== 'undefined' ? window.location.hash || '' : ''
      if (!hashStr || hashStr.startsWith('#/')) {
        window.scrollTo(0, 0)
      }
    } else {
      lockBodyScroll()
    }

    let lastY = 0
    const handleScroll = () => {
      const y = mobile ? window.scrollY : (bodyRef.current?.scrollTop || 0)
      if (y > lastY + 4 && y > 48) {
        setHeaderHidden(true)
      } else if (y < lastY - 6 || y <= 20) {
        setHeaderHidden(false)
      }
      lastY = y
    }

    const scrollTarget = mobile ? window : bodyRef.current
    scrollTarget?.addEventListener('scroll', handleScroll, { passive: true })

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        stopTtsRef.current?.()
        onCloseRef.current?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      scrollTarget?.removeEventListener('scroll', handleScroll)
      document.documentElement.classList.remove('sw-html-viewer-open')
      document.body.classList.remove('sw-html-viewer-open')
      if (!mobile) {
        unlockBodyScroll()
      }
      if (mobile && prevScrollY > 0) {
        window.scrollTo(0, prevScrollY)
      }
      window.removeEventListener('keydown', handleKey)
    }
  }, [hasItem, isMobileViewport])

  useEffect(() => {
    if (!item || loading || !proseRef.current) return undefined
    return adjustNarrowFloatedImages(proseRef.current)
  }, [item, loading, viewerLang, translatedData, displayHtml])

  if (!item) return null

  const minH = typeof window !== 'undefined' ? Math.max(460, window.innerHeight - 64) : 600
  const isRawHtmlApp =
    Boolean(item?.interactiveTool) ||
    Boolean(item?.customCss) ||
    /<(?:script|style|html|body)\b/i.test(displayHtml)
  const isOneLinerDoc =
    Boolean(item?.isOneLiner) || /वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner/i.test(rawTitle)

  async function handleToggleLang() {
    stopTtsRef.current?.()
    if (viewerLang === 'en') {
      setViewerLang('hi')
      onLangChange?.('hi')
      return
    }
    setViewerLang('en')
    onLangChange?.('en')
    if (activeTranslated || (!hasDevanagari(rawTitle) && !hasDevanagari(rawHtml))) {
      return
    }
    setIsTranslating(true)
    try {
      const res = await translatePostToEnglish({
        id: item?.id ? `post_${item.id}` : `html_popup_${rawTitle}`,
        title: rawTitle,
        html: rawHtml,
      })
      if (res) setTranslatedData({ ...res, identity: itemIdentity })
    } finally {
      setIsTranslating(false)
    }
  }

  function handleToggleTheme() {
    setViewerTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', next)
        try {
          localStorage.setItem('swadhyay_theme', next)
          localStorage.setItem('swadhyay-theme', next)
        } catch {
          // ignore storage errors
        }
      }
      onThemeChange?.(next)
      return next
    })
  }

  const defaultFontSize =
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 18 : 16
  const [fontSize, setFontSize] = useState(() => {
    if (typeof window === 'undefined') return 16
    try {
      const saved = Number(localStorage.getItem('swadhyay_post_font_size') || 0)
      if (Number.isFinite(saved) && saved >= 12 && saved <= 32) return saved
    } catch {}
    return window.innerWidth >= 1024 ? 18 : 16
  })
  const fontScale = fontSize / defaultFontSize
  const effectiveZoom = Math.min(2.5, Math.max(0.75, Math.round(fontScale * pinchZoom * 1000) / 1000))
  const fontScaleRef = useRef(fontScale)
  fontScaleRef.current = fontScale

  const updateFontSize = (nextVal) => {
    const clamped = Math.min(32, Math.max(12, nextVal))
    setFontSize(clamped)
    try {
      localStorage.setItem('swadhyay_post_font_size', String(clamped))
    } catch {}
  }

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      className={`modern-quiz-player sw-html-viewer-modal theme-${viewerTheme}${isOneLinerDoc ? ' is-oneliner-doc' : ''}`}
      data-theme={viewerTheme}
      style={
        isMobileViewport
          ? {
              position: 'relative',
              width: '100%',
              minHeight: '100dvh',
              display: 'flex',
              flexDirection: 'column',
              background: viewerTheme === 'dark' ? '#0b1120' : '#ffffff',
              color: viewerTheme === 'dark' ? '#f8fafc' : '#0f172a',
              overflowX: 'clip',
              overflowY: 'visible',
            }
          : {
              position: 'fixed',
              inset: 0,
              zIndex: 99999,
              width: '100vw',
              height: '100dvh',
              display: 'flex',
              flexDirection: 'column',
              background: viewerTheme === 'dark' ? '#0b1120' : '#ffffff',
              color: viewerTheme === 'dark' ? '#f8fafc' : '#0f172a',
              overflow: 'hidden',
            }
      }
    >
      <header className={`mqp-oneliner-header${headerHidden ? ' is-scroll-hidden' : ''}`}>
        <div className="mqp-oneliner-header-left">
          <div className="sw-font-stepper" role="group" aria-label="फॉन्ट साइज नियंत्रण">
            <button
              type="button"
              className="sw-font-step-btn is-minus"
              onClick={() => updateFontSize(fontSize - 2)}
              disabled={fontSize <= 12}
              title="फॉन्ट छोटा करें (-2)"
              aria-label="Decrease font size by 2"
            >
              −
            </button>
            <button
              type="button"
              className="sw-font-step-val"
              onClick={() => updateFontSize(defaultFontSize)}
              title={`फॉन्ट साइज: ${fontSize} (डिफ़ॉल्ट ${defaultFontSize} पर रीसेट करें)`}
              aria-label={`Current font size ${fontSize}, click to reset`}
            >
              {fontSize}
            </button>
            <button
              type="button"
              className="sw-font-step-btn is-plus"
              onClick={() => updateFontSize(fontSize + 2)}
              disabled={fontSize >= 32}
              title="फॉन्ट बड़ा करें (+2)"
              aria-label="Increase font size by 2"
            >
              +
            </button>
          </div>
        </div>
        <div className="mqp-oneliner-header-actions">
          {typeof onShare === 'function' ? (
            <button
              type="button"
              className={`mqp-topbar-toggle-btn mqp-oneliner-share-btn${shareCopied ? ' is-copied' : ''}`}
              onClick={() => {
                onShare()
                setShareCopied(true)
                if (shareTimerRef.current) clearTimeout(shareTimerRef.current)
                shareTimerRef.current = setTimeout(() => setShareCopied(false), 1800)
              }}
              title="लिंक कॉपी करें"
              aria-label="लिंक कॉपी करें"
            >
              {shareCopied ? <Check size={15} /> : <Share2 size={15} />}
            </button>
          ) : null}
          <button
            type="button"
            className={`mqp-topbar-toggle-btn mqp-oneliner-tts-btn ${isSpeaking ? 'is-speaking' : ''}`}
            onClick={handleToggleSpeech}
            title={isSpeaking ? 'पढ़ना बंद करें' : 'सुनें (TTS)'}
            aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
          >
            {isSpeaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button
            type="button"
            className={`mqp-topbar-toggle-btn mqp-lang-toggle-btn ${isTranslating ? 'is-translating' : ''}`}
            onClick={handleToggleLang}
            title={viewerLang === 'en' ? 'हिंदी में बदलें' : 'Switch to English'}
            aria-label="Toggle Language"
            disabled={isTranslating}
          >
            {isTranslating ? (
              <Loader2 size={15} className="mqp-spin" />
            ) : (
              viewerLang === 'en' ? 'हिं' : 'E'
            )}
          </button>
          <button
            type="button"
            className="mqp-topbar-toggle-btn mqp-theme-toggle-btn"
            onClick={handleToggleTheme}
            title={viewerTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            aria-label="Toggle Theme"
          >
            {viewerTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            className="mqp-topbar-toggle-btn mqp-oneliner-close-btn"
            onClick={() => {
              stopTtsRef.current?.()
              onClose?.()
            }}
            title="बंद करें"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div
        ref={bodyRef}
        className="sw-html-viewer-body"
        style={
          isMobileViewport
            ? {
                flex: '1 0 auto',
                overflow: 'visible',
                width: '100%',
                touchAction: 'pan-y',
                padding: isRawHtmlApp ? '8px 4px 24px 3px' : '8px 4px 24px 3px',
              }
            : {
                flex: 1,
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                width: '100%',
                touchAction: 'pan-y',
                padding: isRawHtmlApp ? '8px 10px' : '14px 16px 28px',
              }
        }
      >
        {loading ? (
          <div style={{ maxWidth: 1080, margin: '24px auto', textAlign: 'center', padding: '32px 16px' }}>
            <div className="skeleton-line" style={{ width: '50%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
            <div className="skeleton-line" style={{ width: '85%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
            <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>{loadingText}</p>
          </div>
        ) : (
          <div
            ref={contentWrapRef}
            onClick={(e) => {
              if (handleTemplateCardClick(e)) return
              onContentClick?.(e)
            }}
            style={{
              zoom: effectiveZoom,
              touchAction: 'pan-y',
              transition: isPinching ? 'none' : 'zoom 0.12s ease-out',
            }}
          >
            {item?.featuredImage ? (
              <img
                src={item.featuredImage}
                alt=""
                className="article-cover"
                style={{ maxWidth: 1080, margin: '0 auto 14px', display: 'block' }}
              />
            ) : null}
            {isRawHtmlApp ? (
              <UniversalPostRenderer
                html={displayHtml}
                customCss={item?.customCss || ''}
                interactiveTool={Boolean(item?.interactiveTool)}
                title={displayTitle}
                minHeight={minH}
                theme={viewerTheme}
              />
            ) : (
              <div
                ref={(el) => {
                  proseRef.current = el
                  articleRef.current = el
                }}
                onDoubleClick={handleDoubleClick}
                className="article-prose"
                style={{ maxWidth: 1080, margin: '0 auto' }}
                dangerouslySetInnerHTML={{ __html: renderMathInHtml(displayHtml) }}
              />
            )}
          </div>
        )}
        {afterContent ? (
          <div style={{ maxWidth: 1080, margin: '18px auto 0' }}>
            {afterContent}
          </div>
        ) : null}
      </div>
      {floatingBar}
      {Math.abs(pinchZoom - 1) >= 0.04 ? (
        <button
          type="button"
          onClick={() => {
            pinchZoomRef.current = 1
            if (contentWrapRef.current) contentWrapRef.current.style.zoom = String(fontScaleRef.current || 1)
            setPinchZoom(1)
          }}
          title="सामान्य ज़ूम (1.0×) पर वापस जाएँ"
          aria-label="Reset zoom"
          style={{
            position: 'fixed',
            bottom: 'max(16px, env(safe-area-inset-bottom))',
            right: 14,
            zIndex: 100020,
            padding: '6px 12px',
            borderRadius: 999,
            border: '1px solid rgba(148, 163, 184, 0.35)',
            background: 'rgba(15, 23, 42, 0.84)',
            color: '#f8fafc',
            fontSize: '0.78rem',
            fontWeight: 700,
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
            cursor: 'pointer',
          }}
        >
          {Math.round(pinchZoom * 100)}% · रीसेट ↺
        </button>
      ) : null}
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode
}
