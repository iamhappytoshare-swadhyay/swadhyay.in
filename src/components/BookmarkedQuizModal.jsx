import { useState, useMemo } from 'react'
import { Check, X } from 'lucide-react'
import QuizSpeakerIcon from './QuizSpeakerIcon.jsx'
import Icon from './Icon.jsx'
import {
  isQuizSoundMuted,
  launchCorrectConfetti,
  playCorrectSound,
  playWrongSound,
  setQuizSoundMuted,
  triggerErrorVibration,
} from '../utils/quizFeedback.js'
import { formatExplanationText, renderMathInHtml } from '../utils/renderMathHtml.js'
import { PAUSE_GLOBAL_LEADERBOARD } from '../config/featureFlags.js'
import { recordGlobalLeaderboardEntry } from '../services/studentService.js'
import { getOrCreateStudentCode, getStoredStudentCode, getStoredStudentName } from '../utils/studentCode.js'

export default function BookmarkedQuizModal({
  questions = [],
  title = 'बुकमार्क प्रश्नों की क्विज़',
  icon = 'bookmark',
  user = null,
  profile = null,
  studentName = '',
  studentCode = '',
  onClose,
}) {
  const [selectedAnswers, setSelectedAnswers] = useState({}) // { [qId]: optionIndex }
  const [submitted, setSubmitted] = useState(false)
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [soundMuted, setSoundMuted] = useState(() => isQuizSoundMuted())
  const [leaderboardStatus, setLeaderboardStatus] = useState('idle') // 'idle' | 'saving' | 'saved' | 'error'

  function handleToggleSound() {
    setSoundMuted((prev) => {
      const next = !prev
      setQuizSoundMuted(next)
      return next
    })
  }

  const totalQuestions = questions.length

  // Calculate stats
  const { correctCount, wrongCount, skippedCount, obtainedMarks, totalMarks, accuracy } = useMemo(() => {
    let correct = 0
    let wrong = 0
    let skipped = 0

    questions.forEach((q, idx) => {
      const qId = q.id || `q_${idx}`
      const userAns = selectedAnswers[qId]
      const correctOpt = Number(q.correctOption ?? 0)

      if (userAns === undefined || userAns === null) {
        skipped += 1
      } else if (Number(userAns) === correctOpt) {
        correct += 1
      } else {
        wrong += 1
      }
    })

    const totMarks = totalQuestions
    const obtMarks = correct
    const answered = correct + wrong
    const acc = answered > 0 ? Math.round((correct / answered) * 100) : 0

    return {
      correctCount: correct,
      wrongCount: wrong,
      skippedCount: skipped,
      obtainedMarks: obtMarks,
      totalMarks: totMarks,
      accuracy: acc,
    }
  }, [questions, selectedAnswers, totalQuestions])

  const answeredCount = Object.keys(selectedAnswers).length

  // Instant answer selection
  function handleSelectOption(qId, optIdx, q, event) {
    if (submitted) return
    if (selectedAnswers[qId] !== undefined && selectedAnswers[qId] !== null) return

    const isCorrect = Number(optIdx) === Number(q?.correctOption ?? 0)
    if (isCorrect) {
      playCorrectSound()
      launchCorrectConfetti(event?.currentTarget)
    } else {
      playWrongSound()
      triggerErrorVibration()
    }

    setSelectedAnswers((prev) => {
      if (prev[qId] !== undefined && prev[qId] !== null) return prev
      return {
        ...prev,
        [qId]: optIdx,
      }
    })
  }

  function finalizeSubmit() {
    setShowSubmitConfirm(false)
    setSubmitted(true)

    if (!PAUSE_GLOBAL_LEADERBOARD && obtainedMarks > 0) {
      const resolvedUid = user?.uid || ''
      const resolvedCode =
        String(studentCode || '').trim() ||
        getStoredStudentCode() ||
        (!resolvedUid ? getOrCreateStudentCode() : '')
      const resolvedName =
        String(studentName || '').trim() ||
        getStoredStudentName() ||
        profile?.displayName ||
        profile?.name ||
        user?.displayName ||
        user?.email?.split('@')[0] ||
        'Student'

      if (resolvedUid || resolvedCode) {
        setLeaderboardStatus('saving')
        recordGlobalLeaderboardEntry({
          uid: resolvedUid,
          studentCode: resolvedCode,
          name: resolvedName,
          scoreDelta: obtainedMarks,
        })
          .then((res) => {
            if (res) {
              setLeaderboardStatus('saved')
              try {
                window.dispatchEvent(new CustomEvent('swadhyay_quiz_completed'))
              } catch {}
            } else {
              setLeaderboardStatus('error')
            }
          })
          .catch(() => {
            setLeaderboardStatus('error')
          })
      }
    }

    // Scroll to top to see result card
    const bodyEl = document.querySelector('.bmq-body')
    if (bodyEl) {
      bodyEl.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  function handleSubmit() {
    if (answeredCount < totalQuestions) {
      setShowSubmitConfirm(true)
      return
    }
    finalizeSubmit()
  }

  function handleReattempt() {
    setSelectedAnswers({})
    setSubmitted(false)
    setLeaderboardStatus('idle')
    const bodyEl = document.querySelector('.bmq-body')
    if (bodyEl) {
      bodyEl.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <div className="bmq-overlay" role="dialog" aria-modal="true" aria-label="Bookmarked Quiz Modal">
      <div className="bmq-modal-card">
        {/* Header */}
        <div className="bmq-header">
          <div className="bmq-header-title-wrap">
            <span className="bmq-header-icon">
              <Icon name={icon} size={20} />
            </span>
            <div>
              <h2 className="bmq-header-title">{title}</h2>
              <span className="bmq-header-sub">
                कुल {totalQuestions} प्रश्न • हल किए गए: {answeredCount}/{totalQuestions}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="bmq-close-btn"
              onClick={handleToggleSound}
              title={soundMuted ? 'ध्वनि चालू करें' : 'ध्वनि बंद करें'}
              aria-label={soundMuted ? 'ध्वनि चालू करें' : 'ध्वनि बंद करें'}
            >
              <QuizSpeakerIcon muted={soundMuted} size={20} />
            </button>
            <button
              type="button"
              className="bmq-close-btn"
              onClick={onClose}
              aria-label="क्विज़ बंद करें"
            >
              <Icon name="x" size={20} />
            </button>
          </div>
        </div>

        {/* Modal Body - Single Down-Scrollable Page */}
        <div className="bmq-body bmq-down-scroll">
          {/* Result Card when submitted */}
          {submitted && (
            <div className="bmq-result-card" id="bmq-result-box">
              <div className="bmq-result-header">
                <span className="bmq-result-trophy">🎯</span>
                <div>
                  <h3 className="bmq-result-title">क्विज़ परिणाम (Result)</h3>
                  <span className="bmq-result-subtitle">बुकमार्क प्रश्नों का अभ्यास पूर्ण</span>
                </div>
              </div>

              <div className="bmq-result-stats-grid">
                <div className="bmq-stat-item is-total">
                  <span className="bmq-stat-label">पूर्णांक (Total Marks)</span>
                  <span className="bmq-stat-val">{totalMarks}</span>
                </div>
                <div className="bmq-stat-item is-obtained">
                  <span className="bmq-stat-label">प्राप्तांक (Marks Obtained)</span>
                  <span className="bmq-stat-val highlight">{obtainedMarks} / {totalMarks}</span>
                </div>
                <div className="bmq-stat-item is-correct">
                  <span className="bmq-stat-label">सही उत्तर (Correct)</span>
                  <span className="bmq-stat-val text-green">{correctCount}</span>
                </div>
                <div className="bmq-stat-item is-wrong">
                  <span className="bmq-stat-label">गलत उत्तर (Incorrect)</span>
                  <span className="bmq-stat-val text-red">{wrongCount}</span>
                </div>
                <div className="bmq-stat-item is-skipped">
                  <span className="bmq-stat-label">छोड़े गए (Skipped)</span>
                  <span className="bmq-stat-val text-gray">{skippedCount}</span>
                </div>
                <div className="bmq-stat-item is-accuracy">
                  <span className="bmq-stat-label">सटीकता (Accuracy)</span>
                  <span className="bmq-stat-val">{accuracy}%</span>
                </div>
              </div>

              {!PAUSE_GLOBAL_LEADERBOARD && obtainedMarks > 0 && leaderboardStatus !== 'idle' ? (
                <div
                  style={{
                    margin: '10px 0 4px',
                    padding: '8px 12px',
                    borderRadius: 8,
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    textAlign: 'center',
                    background:
                      leaderboardStatus === 'saved'
                        ? 'rgba(16, 185, 129, 0.12)'
                        : leaderboardStatus === 'error'
                          ? 'rgba(239, 68, 68, 0.1)'
                          : 'rgba(59, 130, 246, 0.1)',
                    color:
                      leaderboardStatus === 'saved'
                        ? '#047857'
                        : leaderboardStatus === 'error'
                          ? '#b91c1c'
                          : '#1d4ed8',
                  }}
                >
                  {leaderboardStatus === 'saving'
                    ? 'ग्लोबल लीडरबोर्ड में स्कोर जोड़ा जा रहा है...'
                    : leaderboardStatus === 'saved'
                      ? `✓ आपका +${obtainedMarks} स्कोर ग्लोबल लीडरबोर्ड में जुड़ गया है!`
                      : 'स्कोर लीडरबोर्ड में सेव नहीं हो सका। कृपया पुनः प्रयास करें।'}
                </div>
              ) : null}

              <div className="bmq-result-action-btns">
                <button
                  type="button"
                  className="btn-primary bmq-reattempt-btn"
                  onClick={handleReattempt}
                >
                  पुनः प्रयास करें (Re-attempt)
                </button>
                <button
                  type="button"
                  className="btn-secondary bmq-close-result-btn"
                  onClick={onClose}
                >
                  बंद करें (Close)
                </button>
              </div>
            </div>
          )}

          {/* Vertical Questions List - One below another */}
          <div className="bmq-vertical-list">
            {questions.map((q, idx) => {
              const qId = q.id || `q_${idx}`
              const userAns = selectedAnswers[qId]
              const isAnswered = userAns !== undefined && userAns !== null
              const correctOpt = Number(q.correctOption ?? 0)
              const isCorrect = isAnswered && Number(userAns) === correctOpt
              const isWrong = isAnswered && Number(userAns) !== correctOpt

              const correctOptLabel = ['A', 'B', 'C', 'D'][correctOpt] || String(correctOpt + 1)

              return (
                <div
                  key={qId}
                  className={`bmq-vertical-question-card ${
                    isAnswered ? (isCorrect ? 'is-answered-correct' : 'is-answered-wrong') : ''
                  }`}
                >
                  {/* Question Header */}
                  <div className="bmq-q-head">
                    <div className="bmq-q-head-left">
                      <span className="bmq-q-badge">प्रश्न {idx + 1}</span>
                      {q.quizTitle ? (
                        <span className="bmq-q-source">{q.quizTitle}</span>
                      ) : null}
                    </div>

                    {isAnswered && (
                      <span
                        className={`bmq-status-badge ${isCorrect ? 'is-green' : 'is-red'}`}
                      >
                        {isCorrect ? '✓ सही उत्तर (+1)' : '✗ गलत उत्तर'}
                      </span>
                    )}
                  </div>

                  {/* Question Text */}
                  <h3
                    className="bmq-q-text"
                    dangerouslySetInnerHTML={{
                      __html: renderMathInHtml(q.questionText || q.title || 'प्रश्न सामग्री उपलब्ध नहीं'),
                    }}
                  />

                  {/* Options List */}
                  <div className="bmq-options-grid">
                    {(Array.isArray(q.options) ? q.options : []).map((opt, optIdx) => {
                      const isCorrectChoice = optIdx === correctOpt
                      const isUserChoice = optIdx === Number(userAns)
                      const optLabel = ['A', 'B', 'C', 'D'][optIdx] || String(optIdx + 1)

                      let optStateClass = ''
                      if (isAnswered) {
                        if (isCorrectChoice) {
                          optStateClass = 'is-correct-ans'
                        } else if (isUserChoice && !isCorrect) {
                          optStateClass = 'is-user-wrong'
                        } else {
                          optStateClass = 'is-dimmed'
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered || submitted}
                          className={`bmq-opt-btn ${optStateClass}`}
                          onClick={(e) => handleSelectOption(qId, optIdx, q, e)}
                        >
                          <span className="bmq-opt-label">
                            {isAnswered && isCorrectChoice ? (
                              <Check size={15} />
                            ) : isAnswered && isUserChoice && !isCorrect ? (
                              <X size={15} />
                            ) : (
                              optLabel
                            )}
                          </span>
                          <span
                            className="bmq-opt-text"
                            dangerouslySetInnerHTML={{ __html: renderMathInHtml(opt) }}
                          />

                          {/* Instant Feedback Badge */}
                          {isAnswered && isCorrectChoice && (
                            <span className="bmq-tag-correct">✓ सही उत्तर</span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Instant Feedback Notice if user answered wrong */}
                  {isWrong && (
                    <div className="bmq-wrong-alert">
                      ⚠️ <strong>गलत उत्तर!</strong> सही उत्तर विकल्प <strong>({correctOptLabel})</strong> है।
                    </div>
                  )}

                  {/* Instant Explanation (व्याख्या) - Shown immediately when question is answered */}
                  {isAnswered && q.explanation ? (
                    <div className="bmq-explanation-box">
                      <strong>💡 व्याख्या:</strong>{' '}
                      <span
                        dangerouslySetInnerHTML={{
                          __html: renderMathInHtml(formatExplanationText(q.explanation)),
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          {/* Bottom Actions */}
          <div className="bmq-bottom-action-bar">
            {!submitted ? (
              <>
                <button
                  type="button"
                  className="btn-primary bmq-submit-btn"
                  onClick={handleSubmit}
                >
                  ✓ क्विज़ सबमिट करें एवं परिणाम देखें ({answeredCount}/{totalQuestions})
                </button>
                {answeredCount > 0 && (
                  <button
                    type="button"
                    className="btn-secondary bmq-reset-btn"
                    onClick={handleReattempt}
                  >
                    उत्तर रीसेट करें
                  </button>
                )}
              </>
            ) : (
              <div className="bmq-bottom-buttons">
                <button
                  type="button"
                  className="btn-primary bmq-reattempt-btn"
                  onClick={handleReattempt}
                >
                  पुनः प्रयास करें (Re-attempt)
                </button>
                <button
                  type="button"
                  className="btn-secondary bmq-close-result-btn"
                  onClick={onClose}
                >
                  बंद करें (Close)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {showSubmitConfirm ? (
        <div
          className="bmq-overlay"
          style={{ zIndex: 10005, background: 'rgba(15, 23, 42, 0.55)' }}
          onClick={() => setShowSubmitConfirm(false)}
        >
          <div
            className="bmq-modal-card"
            style={{
              maxWidth: 420,
              height: 'auto',
              maxHeight: '90vh',
              padding: 18,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>
              क्विज़ सबमिट करने की पुष्टि
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--text-muted, #64748b)' }}>
              आपने {totalQuestions} में से {answeredCount} प्रश्नों के उत्तर दिए हैं ({totalQuestions - answeredCount} प्रश्न अभी बाकी हैं)। क्या आप क्विज़ सबमिट करना चाहते हैं?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary bmq-reset-btn"
                onClick={() => setShowSubmitConfirm(false)}
              >
                वापस जाएँ
              </button>
              <button
                type="button"
                className="btn-primary bmq-submit-btn"
                style={{ marginLeft: 0 }}
                onClick={finalizeSubmit}
              >
                हाँ, सबमिट करें
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
