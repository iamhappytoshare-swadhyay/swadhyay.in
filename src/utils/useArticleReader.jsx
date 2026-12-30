import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Monitor, Smartphone, Volume2, VolumeX } from 'lucide-react'
import TtsFloatingBar from '../components/TtsFloatingBar.jsx'
import {
  cleanTextForSpeech,
  clearWordHighlight,
  createWordHighlighter,
  loadTtsSettings,
  saveTtsSettings,
  speakTextChunks,
  splitHtmlIntoSpeechChunks,
  stopAllSpeech,
} from './hindiTts.js'

/**
 * Shared hook providing Mobile/PC view toggle (1.2x default zoom + 2-finger pinch reflow)
 * and Studio Hindi TTS playback (top-right speaker, double-click-to-read, floating bar,
 * live word highlighting, and full-page scroll) for Posts, Pages, and Featured Articles.
 */
export function useArticleReader({ title = '', html = '', contentKey = '', ttsEnabled = true }) {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [speakingChunkIdx, setSpeakingChunkIdx] = useState(-1)
  const [ttsSettings, setTtsSettings] = useState(() => loadTtsSettings())
  const [viewMode, setViewMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'mobile' : 'pc',
  )
  const [mobileZoomScale, setMobileZoomScale] = useState(1.2)
  const mobileZoomScaleRef = useRef(1.2)
  mobileZoomScaleRef.current = mobileZoomScale

  const speechRef = useRef(null)
  const articleRef = useRef(null)
  const wordHighlighterRef = useRef(null)
  const jumpTargetElRef = useRef(null)
  const scrollLockUntilRef = useRef(0)
  const lastDoubleTriggerAtRef = useRef(0)
  const doubleTriggerHandlerRef = useRef(null)

  const speechChunks = useMemo(
    () => splitHtmlIntoSpeechChunks(title || '', html || ''),
    [title, html],
  )

  const scrollRangeIfOffscreen = useCallback((range) => {
    if (!range || typeof range.getBoundingClientRect !== 'function') return
    if (Date.now() < scrollLockUntilRef.current) return
    const rect = range.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) return
    let topBound = 16
    const headerEl = document.querySelector('.site-header, .topbar, header')
    if (headerEl) {
      const style = window.getComputedStyle(headerEl)
      if (style.position === 'sticky' || style.position === 'fixed') {
        const hRect = headerEl.getBoundingClientRect()
        if (hRect.bottom > 0 && hRect.bottom < 160) {
          topBound = Math.max(topBound, Math.round(hRect.bottom + 10))
        }
      }
    }
    const bottomBound = (window.innerHeight || 700) - 82
    const isFullyVisible = rect.top >= topBound && rect.bottom <= bottomBound
    if (!isFullyVisible) {
      scrollLockUntilRef.current = Date.now() + 550
      const targetTop = Math.max(0, window.scrollY + rect.top - topBound)
      window.scrollTo({ top: targetTop, behavior: 'smooth' })
    }
  }, [])

  const stopSpeech = useCallback(() => {
    if (speechRef.current) {
      speechRef.current.stop()
      speechRef.current = null
    } else {
      stopAllSpeech()
    }
    wordHighlighterRef.current?.clear()
    wordHighlighterRef.current = null
    clearWordHighlight()
    setIsSpeaking(false)
    setIsPaused(false)
    setSpeakingChunkIdx(-1)
  }, [])

  useEffect(() => {
    stopSpeech()
    setMobileZoomScale(1.2)
  }, [contentKey, stopSpeech])

  useEffect(() => () => stopSpeech(), [stopSpeech])

  useEffect(() => {
    const el = articleRef.current
    if (!el || viewMode !== 'mobile') return undefined

    let startDist = 0
    let startScale = mobileZoomScaleRef.current
    let activeScale = mobileZoomScaleRef.current
    let rafId = 0
    let pendingScale = null

    const getTouchDist = (touches) => {
      const dx = touches[0].clientX - touches[1].clientX
      const dy = touches[0].clientY - touches[1].clientY
      return Math.hypot(dx, dy)
    }

    const applyFrame = () => {
      rafId = 0
      if (pendingScale === null) return
      const nextScale = pendingScale
      pendingScale = null
      activeScale = nextScale
      mobileZoomScaleRef.current = nextScale
      const panel = el.closest('.article-panel') || el
      panel.style.setProperty('--post-mobile-zoom', String(nextScale))
    }

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 2) {
        startDist = getTouchDist(e.touches)
        startScale = mobileZoomScaleRef.current
        activeScale = startScale
      }
    }

    const onTouchMove = (e) => {
      if (e.touches && e.touches.length === 2 && startDist > 0) {
        e.preventDefault()
        const currDist = getTouchDist(e.touches)
        pendingScale = Math.min(2.4, Math.max(0.85, Math.round(startScale * (currDist / startDist) * 100) / 100))
        if (!rafId) {
          rafId = window.requestAnimationFrame(applyFrame)
        }
      }
    }

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        if (startDist > 0) {
          startDist = 0
          if (rafId) {
            window.cancelAnimationFrame(rafId)
            applyFrame()
          }
          setMobileZoomScale(activeScale)
        }
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [viewMode])

  const startSpeech = (startIdx = 0, overrideSettings = ttsSettings) => {
    if (speechChunks.length === 0) return
    if (speechRef.current) {
      speechRef.current.stop()
      speechRef.current = null
    }
    setIsSpeaking(true)
    setIsPaused(false)
    if (!wordHighlighterRef.current && articleRef.current) {
      wordHighlighterRef.current = createWordHighlighter(articleRef.current, speechChunks)
    }
    speechRef.current = speakTextChunks({
      chunks: speechChunks,
      startIndex: startIdx,
      voiceId: overrideSettings.voiceId,
      rate: overrideSettings.rate,
      onChunkStart: (idx) => {
        setSpeakingChunkIdx(idx)
        if (!wordHighlighterRef.current && articleRef.current) {
          wordHighlighterRef.current = createWordHighlighter(articleRef.current, speechChunks)
        }
        let chunkRange = null
        if (jumpTargetElRef.current) {
          chunkRange = wordHighlighterRef.current?.seekToNode?.(jumpTargetElRef.current) || null
          jumpTargetElRef.current = null
        }
        if (!chunkRange) {
          chunkRange = wordHighlighterRef.current?.seekToChunk?.(idx)
        }
        if (chunkRange) {
          scrollRangeIfOffscreen(chunkRange)
        }
      },
      onWordProgress: (wordText) => {
        if (!wordHighlighterRef.current && articleRef.current) {
          wordHighlighterRef.current = createWordHighlighter(articleRef.current, speechChunks)
        }
        const activeRange = wordHighlighterRef.current?.highlightWord(wordText)
        if (activeRange) {
          scrollRangeIfOffscreen(activeRange)
        }
      },
      onEnd: () => {
        wordHighlighterRef.current?.clear()
        wordHighlighterRef.current = null
        setIsSpeaking(false)
        setIsPaused(false)
        setSpeakingChunkIdx(-1)
        speechRef.current = null
      },
      onError: () => {
        wordHighlighterRef.current?.clear()
        wordHighlighterRef.current = null
        setIsSpeaking(false)
        setIsPaused(false)
        setSpeakingChunkIdx(-1)
        speechRef.current = null
      },
    })
  }

  const handleToggleSpeech = () => {
    if (isSpeaking) {
      stopSpeech()
      return
    }
    startSpeech(0, ttsSettings)
  }

  const handlePauseResume = () => {
    if (!isSpeaking || !speechRef.current) return
    if (isPaused) {
      speechRef.current.resume?.()
      setIsPaused(false)
    } else {
      speechRef.current.pause?.()
      setIsPaused(true)
    }
  }

  const handlePrevChunk = () => {
    const prevIdx = Math.max(0, (speakingChunkIdx >= 0 ? speakingChunkIdx : 0) - 1)
    startSpeech(prevIdx, ttsSettings)
  }

  const handleNextChunk = () => {
    const nextIdx = Math.min(
      speechChunks.length - 1,
      (speakingChunkIdx >= 0 ? speakingChunkIdx : 0) + 1,
    )
    startSpeech(nextIdx, ttsSettings)
  }

  const handleUpdateSettings = (patch) => {
    const next = { ...ttsSettings, ...patch }
    setTtsSettings(next)
    saveTtsSettings(next)
    if (isSpeaking) {
      if (patch.voiceId !== undefined && patch.voiceId !== ttsSettings.voiceId) {
        const resumeIdx = speakingChunkIdx >= 0 ? speakingChunkIdx : 0
        startSpeech(resumeIdx, next)
      } else if (patch.rate !== undefined && speechRef.current?.setRate) {
        speechRef.current.setRate(next.rate)
      }
    }
  }

  const handleTestVoice = () => {
    const targetIdx = speakingChunkIdx >= 0 ? speakingChunkIdx : 0
    startSpeech(targetIdx, ttsSettings)
  }

  const getCaretContextAtPoint = (clientX, clientY) => {
    if (typeof clientX !== 'number' || typeof clientY !== 'number') {
      return { clickedWord: '', snippetText: '' }
    }
    try {
      let textNode = null
      let offset = 0
      if (typeof document.caretPositionFromPoint === 'function') {
        const pos = document.caretPositionFromPoint(clientX, clientY)
        if (pos?.offsetNode?.nodeType === Node.TEXT_NODE) {
          textNode = pos.offsetNode
          offset = pos.offset || 0
        }
      } else if (typeof document.caretRangeFromPoint === 'function') {
        const range = document.caretRangeFromPoint(clientX, clientY)
        if (range?.startContainer?.nodeType === Node.TEXT_NODE) {
          textNode = range.startContainer
          offset = range.startOffset || 0
        }
      }
      if (!textNode) return { clickedWord: '', snippetText: '' }
      const raw = textNode.textContent || ''
      if (!raw.trim()) return { clickedWord: '', snippetText: '' }

      let start = offset
      let end = offset
      while (start > 0 && !/\s/.test(raw[start - 1])) start -= 1
      while (end < raw.length && !/\s/.test(raw[end])) end += 1
      const clickedWord = cleanTextForSpeech(raw.slice(start, end)).toLowerCase()

      const snipStart = Math.max(0, start - 20)
      const snipEnd = Math.min(raw.length, end + 60)
      const snippetText = cleanTextForSpeech(raw.slice(snipStart, snipEnd)).toLowerCase()
      return { clickedWord, snippetText }
    } catch {
      return { clickedWord: '', snippetText: '' }
    }
  }

  const jumpToTextAndSpeak = ({ blockEl = null, blockText = '', clickedWord = '', snippetText = '' }) => {
    if (speechChunks.length === 0) return
    const normBlock = cleanTextForSpeech(blockText).toLowerCase()
    const normWord = cleanTextForSpeech(clickedWord).toLowerCase()
    const normSnippet = cleanTextForSpeech(snippetText).toLowerCase()
    if (!normBlock && !normSnippet && !normWord) return

    let targetIdx = -1

    // Prefer exact multi-word snippet around the tapped/clicked caret when available
    if (normSnippet) {
      const snipWords = normSnippet.split(/\s+/).filter(Boolean)
      const searchPhrase = snipWords.slice(0, Math.min(5, snipWords.length)).join(' ')
      if (searchPhrase.length >= 4) {
        targetIdx = speechChunks.findIndex((c) => c.toLowerCase().includes(searchPhrase))
      }
    }

    if (targetIdx === -1 && normBlock) {
      const matches = []
      for (let i = 0; i < speechChunks.length; i += 1) {
        const normChunk = speechChunks[i].toLowerCase()
        if (normChunk.includes(normBlock) || normBlock.includes(normChunk)) {
          matches.push(i)
        }
      }

      if (matches.length === 1) {
        targetIdx = matches[0]
      } else if (matches.length > 1) {
        targetIdx =
          (normSnippet && matches.find((i) => speechChunks[i].toLowerCase().includes(normSnippet))) ??
          (normWord && matches.find((i) => speechChunks[i].toLowerCase().includes(normWord))) ??
          matches[0]
      } else {
        const prefix = normBlock.split(/\s+/).slice(0, 4).join(' ')
        if (prefix) {
          targetIdx = speechChunks.findIndex((c) => c.toLowerCase().includes(prefix))
        }
        if (targetIdx === -1 && normWord) {
          targetIdx = speechChunks.findIndex((c) => c.toLowerCase().includes(normWord))
        }
      }
    }

    if (targetIdx === -1 && normWord) {
      targetIdx = speechChunks.findIndex((c) => c.toLowerCase().includes(normWord))
    }

    if (targetIdx >= 0) {
      try {
        window.getSelection?.()?.removeAllRanges?.()
      } catch {}
      jumpTargetElRef.current = blockEl
      startSpeech(targetIdx, ttsSettings)
    }
  }

  const handleDoubleTriggerFromEvent = (e, clientX, clientY) => {
    if (speechChunks.length === 0) return
    if (!ttsEnabled || speechChunks.length === 0) return
    if (e.target?.closest?.('button, a, input, textarea, select, .tts-floating-bar, .post-comments-section')) {
      return
    }
    const now = Date.now()
    if (now - lastDoubleTriggerAtRef.current < 450) return
    lastDoubleTriggerAtRef.current = now

    const blockEl = e.target?.closest?.('h1, h2, h3, h4, h5, h6, p, li, blockquote, td, th') || e.target
    const blockText = cleanTextForSpeech(blockEl?.textContent || '')
    const selectedWord = cleanTextForSpeech(window.getSelection?.()?.toString() || '').toLowerCase()
    const caret = getCaretContextAtPoint(clientX, clientY)
    const clickedWord = selectedWord || caret.clickedWord
    const snippetText = caret.snippetText

    jumpToTextAndSpeak({
      blockEl: blockEl || e.target,
      blockText,
      clickedWord,
      snippetText,
    })
  }

  doubleTriggerHandlerRef.current = {
    fromDomEvent: handleDoubleTriggerFromEvent,
    fromIframeMessage: (detail) => {
      if (!ttsEnabled || speechChunks.length === 0 || !detail) return
      const now = Date.now()
      if (now - lastDoubleTriggerAtRef.current < 450) return
      lastDoubleTriggerAtRef.current = now
      jumpToTextAndSpeak({
        blockEl: null,
        blockText: detail.blockText || '',
        clickedWord: detail.clickedWord || '',
        snippetText: detail.snippetText || '',
      })
    },
  }

  useEffect(() => {
    const el = articleRef.current
    if (!el) return undefined

    let touchStartX = 0
    let touchStartY = 0
    let touchMoved = false
    let lastTapTime = 0
    let lastTapX = 0
    let lastTapY = 0

    const onTouchStart = (e) => {
      if (!e.touches || e.touches.length !== 1) {
        touchMoved = true
        return
      }
      touchStartX = e.touches[0].clientX
      touchStartY = e.touches[0].clientY
      touchMoved = false
    }

    const onTouchMove = (e) => {
      if (!e.touches || e.touches.length !== 1) {
        touchMoved = true
        return
      }
      const dx = Math.abs(e.touches[0].clientX - touchStartX)
      const dy = Math.abs(e.touches[0].clientY - touchStartY)
      if (dx > 16 || dy > 16) {
        touchMoved = true
      }
    }

    const onTouchEnd = (e) => {
      if (touchMoved) return
      if (!e.changedTouches || e.changedTouches.length !== 1) return
      if (e.touches && e.touches.length > 0) return
      const t = e.changedTouches[0]
      const now = Date.now()
      const dist = Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY)
      if (lastTapTime > 0 && now - lastTapTime <= 360 && dist <= 32) {
        lastTapTime = 0
        doubleTriggerHandlerRef.current?.fromDomEvent?.(e, t.clientX, t.clientY)
      } else {
        lastTapTime = now
        lastTapX = t.clientX
        lastTapY = t.clientY
      }
    }

    const onIframeDoubleTap = (e) => {
      doubleTriggerHandlerRef.current?.fromIframeMessage?.(e?.detail)
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('swadhyay_tts_double_tap', onIframeDoubleTap)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('swadhyay_tts_double_tap', onIframeDoubleTap)
    }
  }, [contentKey])

  const handleDoubleClick = (e) => {
    handleDoubleTriggerFromEvent(e, e.clientX, e.clientY)
  }

  const headerActions = (
    <div className="article-head-actions">
      <button
        type="button"
        className={`article-view-toggle-btn ${viewMode === 'mobile' ? 'is-mobile' : 'is-pc'}`}
        onClick={() => setViewMode((prev) => (prev === 'mobile' ? 'pc' : 'mobile'))}
        title={viewMode === 'mobile' ? 'पीसी व्यू में देखें' : 'मोबाइल व्यू में देखें'}
        aria-label={viewMode === 'mobile' ? 'Switch to PC view' : 'Switch to Mobile view'}
      >
        {viewMode === 'mobile' ? <Smartphone size={17} /> : <Monitor size={17} />}
      </button>
      {ttsEnabled && speechChunks.length > 0 ? (
        <button
          type="button"
          className={`article-tts-btn ${isSpeaking ? 'is-speaking' : ''}`}
          onClick={handleToggleSpeech}
          title={isSpeaking ? 'पढ़ना बंद करें' : 'पोस्ट सुनें (हिंदी आवाज़)'}
          aria-label={isSpeaking ? 'Stop reading' : 'Listen aloud'}
        >
          {isSpeaking ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
      ) : null}
    </div>
  )

  const floatingBar = (
    <TtsFloatingBar
      isSpeaking={isSpeaking}
      isPaused={isPaused}
      currentIndex={speakingChunkIdx}
      totalCount={speechChunks.length}
      ttsSettings={ttsSettings}
      onPrev={handlePrevChunk}
      onPauseResume={handlePauseResume}
      onNext={handleNextChunk}
      onUpdateSettings={handleUpdateSettings}
      onTestVoice={handleTestVoice}
      onClose={stopSpeech}
    />
  )

  return {
    viewMode,
    mobileZoomScale,
    articleRef,
    handleDoubleClick,
    headerActions,
    floatingBar: ttsEnabled ? floatingBar : null,
    isSpeaking,
    handleToggleSpeech,
    stopSpeech,
  }
}
