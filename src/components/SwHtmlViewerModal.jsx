import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Loader2, Moon, Sun, Volume2, VolumeX, X } from 'lucide-react'
import UniversalPostRenderer from './UniversalPostRenderer.jsx'
import { adjustNarrowFloatedImages, renderMathInHtml } from '../utils/renderMathHtml.js'
import { hasDevanagari, translatePostToEnglish } from '../utils/translateHtml.js'
import { useArticleReader } from '../utils/useArticleReader.jsx'
import '../styles/modernQuizPlayer.css'

export default function SwHtmlViewerModal({ item, onClose }) {
  const [viewerLang, setViewerLang] = useState('hi')
  const [isTranslating, setIsTranslating] = useState(false)
  const [translatedData, setTranslatedData] = useState(null)
  const [headerHidden, setHeaderHidden] = useState(false)
  const proseRef = useRef(null)
  const bodyRef = useRef(null)
  const [viewerTheme, setViewerTheme] = useState(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') || 'light'
    }
    return 'light'
  })

  const rawTitle = item?.title || 'विवरण'
  const rawHtml = item?.html || ''
  const displayTitle =
    viewerLang === 'en' && translatedData?.title ? translatedData.title : rawTitle
  const displayHtml =
    viewerLang === 'en' && translatedData?.html ? translatedData.html : rawHtml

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
    contentKey: `${rawTitle}:${viewerLang}`,
    ttsEnabled: Boolean(item),
  })

  const stopTtsRef = useRef(stopSpeech)
  stopTtsRef.current = stopSpeech

  useEffect(() => {
    stopTtsRef.current?.()
    setViewerLang('hi')
    setTranslatedData(null)
    setHeaderHidden(false)
    return () => stopTtsRef.current?.()
  }, [item])

  useEffect(() => {
    if (!item || typeof document === 'undefined') return undefined
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 760
    const prevOverflow = document.body.style.overflow
    const prevScrollY = typeof window !== 'undefined' ? window.scrollY : 0

    if (isMobileViewport) {
      document.body.classList.add('sw-html-viewer-open')
      window.scrollTo(0, 0)
    } else {
      document.body.style.overflow = 'hidden'
    }

    let lastY = 0
    const handleScroll = () => {
      const y = isMobileViewport ? window.scrollY : (bodyRef.current?.scrollTop || 0)
      if (y > lastY + 4 && y > 48) {
        setHeaderHidden(true)
      } else if (y < lastY - 6 || y <= 20) {
        setHeaderHidden(false)
      }
      lastY = y
    }

    const scrollTarget = isMobileViewport ? window : bodyRef.current
    scrollTarget?.addEventListener('scroll', handleScroll, { passive: true })

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        stopTtsRef.current?.()
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      scrollTarget?.removeEventListener('scroll', handleScroll)
      document.body.classList.remove('sw-html-viewer-open')
      document.body.style.overflow = prevOverflow
      if (isMobileViewport) {
        window.scrollTo(0, prevScrollY)
      }
      window.removeEventListener('keydown', handleKey)
    }
  }, [item, onClose])

  useEffect(() => {
    if (!item || !proseRef.current) return undefined
    return adjustNarrowFloatedImages(proseRef.current)
  }, [item, viewerLang, translatedData])

  if (!item) return null

  const minH = typeof window !== 'undefined' ? Math.max(460, window.innerHeight - 64) : 600
  const isRawHtmlApp = /<(?:script|style|html|body)\b/i.test(displayHtml)
  const isOneLinerDoc = /वन\s*लाइनर|one[\s-]*liner/i.test(rawTitle)

  async function handleToggleLang() {
    stopTtsRef.current?.()
    if (viewerLang === 'en') {
      setViewerLang('hi')
      return
    }
    setViewerLang('en')
    if (translatedData || (!hasDevanagari(rawTitle) && !hasDevanagari(rawHtml))) {
      return
    }
    setIsTranslating(true)
    try {
      const res = await translatePostToEnglish({
        id: `html_popup_${rawTitle}`,
        title: rawTitle,
        html: rawHtml,
      })
      if (res) setTranslatedData(res)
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
        } catch {}
      }
      return next
    })
  }

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      className={`modern-quiz-player sw-html-viewer-modal theme-${viewerTheme}${isOneLinerDoc ? ' is-oneliner-doc' : ''}`}
      data-theme={viewerTheme}
      style={{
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
      }}
    >
      <header className={`mqp-oneliner-header${headerHidden ? ' is-scroll-hidden' : ''}`}>
        <div className="mqp-oneliner-header-left">
          <div className="mqp-oneliner-title-row">
            <BookOpen size={18} className="mqp-oneliner-icon" />
            <h2 className="mqp-oneliner-title">{displayTitle}</h2>
          </div>
        </div>
        <div className="mqp-oneliner-header-actions">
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
        style={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          width: '100%',
          padding: isRawHtmlApp ? '8px 10px' : '14px 16px 28px',
        }}
      >
        {isRawHtmlApp ? (
          <UniversalPostRenderer
            html={displayHtml}
            interactiveTool
            title={displayTitle}
            minHeight={minH}
          />
        ) : (
          <div
            ref={(el) => {
              proseRef.current = el
              articleRef.current = el
            }}
            onDoubleClick={handleDoubleClick}
            className="article-prose"
            style={{ maxWidth: 860, margin: '0 auto' }}
            dangerouslySetInnerHTML={{ __html: renderMathInHtml(displayHtml) }}
          />
        )}
      </div>
      {floatingBar}
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode
}
