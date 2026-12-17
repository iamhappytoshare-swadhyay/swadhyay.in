import { useEffect, useRef, useState } from 'react'
import { FastForward, Pause, Play, Rewind, Settings, Volume2, X } from 'lucide-react'
import { TTS_VOICE_PRESETS } from '../utils/hindiTts.js'
import '../styles/ttsFloatingBar.css'

/**
 * Floating bottom TTS playback bar for articles/posts with Back, Play/Pause, Next,
 * Voice & Speed settings popover, and Close controls.
 */
export default function TtsFloatingBar({
  isSpeaking,
  isPaused,
  currentIndex,
  totalCount,
  ttsSettings,
  onPrev,
  onPauseResume,
  onNext,
  onUpdateSettings,
  onTestVoice,
  onClose,
}) {
  const [showSettings, setShowSettings] = useState(false)
  const barRef = useRef(null)

  useEffect(() => {
    if (!showSettings) return
    const handleOutside = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setShowSettings(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [showSettings])

  if (!isSpeaking) return null

  return (
    <div
      className="tts-floating-bar"
      ref={barRef}
      onClick={(e) => e.stopPropagation()}
      role="region"
      aria-label="TTS Playback Controls"
    >
      {showSettings ? (
        <div
          className="tts-bar-popover"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label="आवाज़ व स्पीड सेटिंग्स"
        >
          <div className="tts-bar-popover-header">
            <span>🎙️ आवाज़ व स्पीड सेटिंग्स</span>
            <div className="tts-bar-header-right">
              <button
                type="button"
                className="tts-bar-test-btn"
                onClick={onTestVoice}
                title="चुनी हुई आवाज़ टेस्ट करें"
              >
                <Volume2 size={13} />
                <span>टेस्ट</span>
              </button>
              <button
                type="button"
                className="tts-bar-close-sm"
                onClick={() => setShowSettings(false)}
                aria-label="Close voice settings"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="tts-bar-section">
            <div className="tts-bar-label-row">
              <span>वॉइस स्पीड</span>
              <strong>{Number(ttsSettings.rate).toFixed(2)}x</strong>
            </div>
            <input
              type="range"
              min="0.6"
              max="1.5"
              step="0.05"
              value={ttsSettings.rate}
              onChange={(e) => onUpdateSettings({ rate: Number(e.target.value) })}
              className="tts-bar-range"
              aria-label="Voice speed"
            />
            <div className="tts-bar-speed-presets">
              {[0.75, 1.0, 1.25, 1.45].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`tts-bar-speed-pill ${Math.abs(ttsSettings.rate - spd) < 0.03 ? 'is-selected' : ''}`}
                  onClick={() => onUpdateSettings({ rate: spd })}
                >
                  {spd === 1.0 ? 'सामान्य' : `${spd}x`}
                </button>
              ))}
            </div>
          </div>

          <div className="tts-bar-section">
            <div className="tts-bar-label-row">
              <span>आवाज़ चुनें (हिंदी)</span>
            </div>
            <div className="tts-bar-voice-grid">
              {TTS_VOICE_PRESETS.map((preset) => {
                const selected = ttsSettings.voiceId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`tts-bar-voice-btn ${selected ? 'is-selected' : ''}`}
                    onClick={() => onUpdateSettings({ voiceId: preset.id })}
                  >
                    <span className="tts-bar-voice-title">
                      {preset.gender === 'female' ? '👩 ' : '👨 '}
                      {preset.label}
                    </span>
                    <span className="tts-bar-voice-sub">{preset.subLabel}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        className="tts-bar-btn"
        onClick={onPrev}
        disabled={currentIndex <= 0}
        title="पिछला भाग पढ़ें"
        aria-label="Previous section"
      >
        <Rewind size={17} />
      </button>
      <button
        type="button"
        className="tts-bar-btn is-primary"
        onClick={onPauseResume}
        title={isPaused ? 'जारी रखें' : 'रोकें (Pause)'}
        aria-label={isPaused ? 'Resume reading' : 'Pause reading'}
      >
        {isPaused ? <Play size={17} /> : <Pause size={17} />}
      </button>
      <button
        type="button"
        className="tts-bar-btn"
        onClick={onNext}
        disabled={currentIndex >= totalCount - 1}
        title="अगला भाग पढ़ें"
        aria-label="Next section"
      >
        <FastForward size={17} />
      </button>
      <button
        type="button"
        className={`tts-bar-btn ${showSettings ? 'is-active' : ''}`}
        onClick={() => setShowSettings((prev) => !prev)}
        title="वॉइस स्पीड व आवाज़ सेटिंग्स"
        aria-label="Voice speed and selection settings"
      >
        <Settings size={17} />
      </button>
      <button
        type="button"
        className="tts-bar-btn is-close"
        onClick={() => {
          setShowSettings(false)
          onClose()
        }}
        title="TTS बंद करें"
        aria-label="Close TTS"
      >
        <X size={17} />
      </button>
    </div>
  )
}
