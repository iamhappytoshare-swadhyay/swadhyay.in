import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { getQuizLeaderboardEntries } from '../services/studentService.js'
import { PAUSE_AIR_LEADERBOARD } from '../config/featureFlags.js'

export default function QuizLeaderboardModal({ quiz, onClose, onStartQuiz }) {
  const { user, profile } = useAuth()
  const [loading, setLoading] = useState(!PAUSE_AIR_LEADERBOARD)
  const [error, setError] = useState(false)
  const [entries, setEntries] = useState([])

  useEffect(() => {
    if (!quiz || PAUSE_AIR_LEADERBOARD) {
      setLoading(false)
      setEntries([])
      return
    }
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(false)
      try {
        const list = await getQuizLeaderboardEntries(quiz)

        let guestUid = ''
        try {
          guestUid = localStorage.getItem('swadhyay_guest_uid') || ''
        } catch {
          // ignore
        }
        const currentUid = user?.uid || guestUid
        const currentName = profile?.displayName || user?.displayName || ''

        const normalized = list.map((x) => {
          const isMe = Boolean(currentUid && (x.userId === currentUid || x.uid === currentUid))
          const serverName = String(x.name || '').trim()
          const resolvedName =
            serverName && serverName !== 'Student'
              ? serverName
              : isMe && currentName
                ? currentName
                : 'Student'
          return {
            ...x,
            name: resolvedName,
            isMe,
          }
        })

        if (!cancelled) {
          setEntries(normalized.slice(0, 100))
        }
      } catch (err) {
        console.warn('Failed to load quiz leaderboard:', err)
        if (!cancelled) {
          setError(true)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [quiz, user?.uid, user?.displayName, profile?.displayName])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  if (!quiz) return null

  return createPortal(
    <div
      className="quiz-lb-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${quiz.title} लीडरबोर्ड`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="quiz-lb-modal">
        <div className="quiz-lb-header">
          <div className="quiz-lb-title-wrap">
            <span className="quiz-lb-trophy" aria-hidden="true">
              🏆
            </span>
            <div>
              <h3 className="quiz-lb-title">{quiz.title}</h3>
              <p className="quiz-lb-subtitle">
                लाइव लीडरबोर्ड (All India Rank) • {loading ? '...' : `${entries.length} प्रतिभागी`}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="quiz-lb-close-btn"
            onClick={onClose}
            aria-label="लीडरबोर्ड बंद करें"
          >
            ✕
          </button>
        </div>

        <div className="quiz-lb-body">
          {loading ? (
            <div className="quiz-lb-status">⏳ लीडरबोर्ड लोड हो रहा है...</div>
          ) : error ? (
            <div className="quiz-lb-status is-error">⚠️ लीडरबोर्ड लोड नहीं हो सका।</div>
          ) : entries.length === 0 ? (
            <div className="quiz-lb-status">
              🌟 अभी तक किसी ने यह क्विज़ अटेम्प्ट नहीं की है। आप पहले प्रतिभागी बन सकते हैं!
            </div>
          ) : (
            <div className="quiz-lb-table-wrap">
              <table className="quiz-lb-table">
                <thead>
                  <tr>
                    <th style={{ width: '40px', textAlign: 'center' }}>रैंक</th>
                    <th>नाम</th>
                    <th style={{ width: '54px', textAlign: 'center' }}>अंक</th>
                    <th style={{ width: '64px', textAlign: 'right' }}>समय</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, idx) => {
                    const rankBadges = {
                      1: '👑',
                      2: '🏆',
                      3: '💎',
                      4: '🥇',
                      5: '🥈',
                      6: '🥉',
                      7: '🌟',
                      8: '⭐',
                      9: '✨',
                      10: '★',
                    }
                    const medal = rankBadges[idx + 1] || ''
                    return (
                      <tr key={entry.id || idx} className={entry.isMe ? 'is-me' : ''}>
                        <td className="quiz-lb-rank" style={{ textAlign: 'center' }}>{idx + 1}</td>
                        <td className="quiz-lb-name">
                          <div className="leaderboard-name-cell">
                            {medal ? <span className="leaderboard-name-medal" aria-hidden="true">{medal}</span> : null}
                            <span className="leaderboard-name-text">
                              {entry.name}
                              {entry.isMe && <span className="quiz-lb-me-badge">आप</span>}
                            </span>
                          </div>
                        </td>
                        <td className="quiz-lb-score" style={{ textAlign: 'center' }}>{entry.score}</td>
                        <td className="quiz-lb-time" style={{ textAlign: 'right' }}>{entry.timeTakenStr}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="quiz-lb-footer">
          {onStartQuiz && (
            <button
              type="button"
              className="quiz-lb-start-btn"
              onClick={() => {
                onClose()
                onStartQuiz(quiz)
              }}
            >
              ▶ क्विज़ शुरू करें
            </button>
          )}
          <button type="button" className="quiz-lb-done-btn" onClick={onClose}>
            बंद करें
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
