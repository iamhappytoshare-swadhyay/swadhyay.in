import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import {
  DEFAULT_COMMENT_SETTINGS,
  getCommentSettings,
  listPublishedCommentsForPost,
  submitComment,
} from '../services/commentService.js'
import { formatDate, toMillis } from '../utils/slugify.js'
import {
  getStoredStudentCode,
  getStoredStudentName,
  saveStudentName,
} from '../utils/studentCode.js'

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
  'linear-gradient(135deg, #6366f1 0%, #818cf8 100%)',
  'linear-gradient(135deg, #0ea5e9 0%, #7dd3fc 100%)',
  'linear-gradient(135deg, #0369a1 0%, #60a5fa 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%)',
  'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #93c5fd 100%)',
  'linear-gradient(135deg, #0284c7 0%, #bae6fd 100%)',
]

function getAvatarGradient(name = '') {
  let hash = 0
  const str = String(name || 'Reader')
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  const index = Math.abs(hash) % AVATAR_GRADIENTS.length
  return AVATAR_GRADIENTS[index]
}

function getInitials(name = 'Reader') {
  const parts = String(name || 'Reader').trim().split(/\s+/)
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return (String(name).trim()[0] || 'R').toUpperCase()
}

function formatCommentDate(value) {
  if (!value) return ''
  const ms = typeof value === 'string' ? Date.parse(value) : toMillis(value)
  if (!ms || Number.isNaN(ms)) return formatDate(value)
  return formatDate(ms)
}

export default function PostCommentsSection({ post }) {
  const { user, profile } = useAuth()
  const [settings, setSettings] = useState(DEFAULT_COMMENT_SETTINGS)
  const [comments, setComments] = useState([])

  const resolvedDefaultName = useMemo(() => {
    return (
      getStoredStudentName() ||
      profile?.displayName ||
      user?.displayName ||
      user?.email?.split('@')[0] ||
      ''
    )
  }, [profile?.displayName, user?.displayName, user?.email])

  const [authorNameInput, setAuthorNameInput] = useState(resolvedDefaultName)
  const [nameEditedManually, setNameEditedManually] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const [replyingToId, setReplyingToId] = useState('')
  const [replyText, setReplyText] = useState('')
  const [replySubmitting, setReplySubmitting] = useState(false)

  useEffect(() => {
    if (!nameEditedManually) {
      setAuthorNameInput(resolvedDefaultName)
    }
  }, [resolvedDefaultName, nameEditedManually])

  useEffect(() => {
    const syncStudentName = () => {
      const next = getStoredStudentName()
      if (next) {
        setAuthorNameInput(next)
        setNameEditedManually(false)
      }
    }
    window.addEventListener('swadhyay_student_name_changed', syncStudentName)
    return () => window.removeEventListener('swadhyay_student_name_changed', syncStudentName)
  }, [])

  const loadCommentsAndSettings = useCallback(async () => {
    if (!post?.id) return
    try {
      const [loadedSettings, published] = await Promise.all([
        getCommentSettings(),
        listPublishedCommentsForPost(post.id),
      ])
      setSettings(loadedSettings)
      setComments(published)
    } catch {
      // ignore transient load error
    }
  }, [post?.id])

  useEffect(() => {
    const id = setTimeout(() => {
      void loadCommentsAndSettings()
    }, 0)
    return () => clearTimeout(id)
  }, [loadCommentsAndSettings])

  const { topLevelComments, repliesByParent } = useMemo(() => {
    const top = []
    const byParent = new Map()
    for (const c of comments) {
      const pid = String(c?.parentId || '').trim()
      if (pid) {
        if (!byParent.has(pid)) byParent.set(pid, [])
        byParent.get(pid).push(c)
      } else {
        top.push(c)
      }
    }
    top.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
    for (const list of byParent.values()) {
      list.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt))
    }
    return { topLevelComments: top, repliesByParent: byParent }
  }, [comments])

  const globallyEnabled = settings.commentsEnabledGlobally !== false
  const postEnabled = post?.commentsEnabled !== false

  if (!globallyEnabled || !postEnabled) {
    return (
      <section className="post-comments-section" aria-label="Comments">
        <h2 className="post-comments-title">टिप्पणियाँ (Comments)</h2>
        <p className="post-comments-muted">इस लेख के लिए टिप्पणियाँ बंद हैं।</p>
      </section>
    )
  }

  function resolveEffectiveIdentity() {
    const cleanName = authorNameInput.trim() || resolvedDefaultName.trim()
    if (!cleanName) return null
    if (cleanName !== getStoredStudentName()) {
      saveStudentName(cleanName)
    }
    const studentCode = getStoredStudentCode()
    const uid = user?.uid || (studentCode ? `code_${studentCode}` : '')
    return {
      authorName: cleanName,
      authorEmail: user?.email || '',
      uid,
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setFeedback(null)

    const identity = resolveEffectiveIdentity()
    if (!identity) {
      setFeedback({ type: 'error', text: 'कृपया पहले अपना नाम लिखें (Name is required).' })
      return
    }

    if (!commentText.trim()) {
      setFeedback({ type: 'error', text: 'कृपया टिप्पणी दर्ज करें (Please write a comment).' })
      return
    }

    const { authorName, authorEmail, uid } = identity
    setSubmitting(true)
    try {
      const result = await submitComment({
        post,
        authorName,
        authorEmail,
        uid,
        content: commentText,
        settings,
      })

      setCommentText('')
      if (result.status === 'published') {
        setFeedback({ type: 'success', text: 'आपकी टिप्पणी प्रकाशित हो गई है!' })
        setTimeout(() => setFeedback(null), 4000)
        await loadCommentsAndSettings()
      } else if (result.status === 'spam') {
        setFeedback({
          type: 'info',
          text: 'आपकी टिप्पणी समीक्षा के लिए रोक ली गई है (Held for moderation).',
        })
        setTimeout(() => setFeedback(null), 5000)
      } else {
        setFeedback({
          type: 'info',
          text: 'धन्यवाद! आपकी टिप्पणी सबमिट हो गई है और अनुमोदन की प्रतीक्षा कर रही है।',
        })
        setTimeout(() => setFeedback(null), 5000)
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error?.message || 'टिप्पणी सबमिट नहीं हो सकी। कृपया पुनः प्रयास करें।',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReplySubmit(event, parentId) {
    event.preventDefault()
    setFeedback(null)
    const identity = resolveEffectiveIdentity()
    if (!identity) {
      setFeedback({ type: 'error', text: 'रिप्लाई करने के लिए कृपया ऊपर अपना नाम लिखें (Name is required).' })
      return
    }
    if (!replyText.trim()) return

    const { authorName, authorEmail, uid } = identity
    setReplySubmitting(true)
    try {
      const result = await submitComment({
        post,
        authorName,
        authorEmail,
        uid,
        content: replyText,
        settings,
        parentId,
      })
      setReplyText('')
      setReplyingToId('')
      if (result.status === 'published') {
        setFeedback({ type: 'success', text: 'आपका रिप्लाई प्रकाशित हो गया है!' })
        setTimeout(() => setFeedback(null), 4000)
        await loadCommentsAndSettings()
      } else {
        setFeedback({
          type: 'info',
          text: 'आपका रिप्लाई सबमिट हो गया है और अनुमोदन की प्रतीक्षा कर रहा है।',
        })
        setTimeout(() => setFeedback(null), 5000)
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error?.message || 'रिप्लाई सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।',
      })
    } finally {
      setReplySubmitting(false)
    }
  }

  function renderNamePill(inputId) {
    return (
      <label className="post-comment-name-pill" htmlFor={inputId} title="नाम बदलने के लिए क्लिक करें">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        <input
          id={inputId}
          type="text"
          className="post-comment-name-input"
          value={authorNameInput}
          onChange={(e) => {
            setNameEditedManually(true)
            setAuthorNameInput(e.target.value)
          }}
          onBlur={() => {
            const trimmed = authorNameInput.trim()
            if (trimmed) saveStudentName(trimmed)
          }}
          placeholder="आपका नाम *"
          aria-label="Your Name"
          maxLength={60}
          required
        />
        <svg
          className="post-comment-name-edit-icon"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
      </label>
    )
  }

  return (
    <section className="post-comments-section" aria-label="Reader Comments">
      <form className="post-comment-card" onSubmit={handleSubmit}>
        <div className="post-comment-textarea-wrap">
          <textarea
            rows={2}
            placeholder="यहाँ अपनी टिप्पणी या प्रश्न लिखें..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            required
          />
        </div>

        {feedback ? (
          <div className={`post-comment-feedback is-${feedback.type}`} role="status">
            <span className="post-comment-feedback-icon">
              {feedback.type === 'success' ? '✓' : feedback.type === 'error' ? '⚠' : 'ℹ'}
            </span>
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <div className="post-comment-actions">
          {renderNamePill('post-comment-main-name')}

          <button
            type="submit"
            className="post-comment-submit-pill"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <span className="post-comment-btn-spinner" />
                <span>Posting…</span>
              </>
            ) : (
              <>
                <span>Post Comment</span>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </>
            )}
          </button>
        </div>
      </form>

      {topLevelComments.length > 0 ? (
        <div className="post-comments-list">
          {topLevelComments.map((comment) => {
            const childReplies = repliesByParent.get(comment.id) || []
            const isReplyingHere = replyingToId === comment.id
            return (
              <div key={comment.id} className="post-comment-item">
                <div className="post-comment-item-header">
                  <div
                    className="post-comment-avatar"
                    style={{ background: getAvatarGradient(comment.authorName) }}
                  >
                    {getInitials(comment.authorName)}
                  </div>
                  <div className="post-comment-meta">
                    <strong className="post-comment-author">{comment.authorName || 'अतिथि पाठक'}</strong>
                    <span className="post-comment-date">{formatCommentDate(comment.createdAt)}</span>
                  </div>
                </div>

                <div className="post-comment-body">
                  {comment.content}
                </div>

                {comment.adminReply?.text ? (
                  <div className="post-comment-admin-reply">
                    <div className="post-comment-admin-reply-head">
                      <span className="post-comment-admin-badge">⚡ Swadhyay</span>
                      <span className="post-comment-admin-date">
                        {formatCommentDate(
                          comment.adminReply.updatedAt ||
                            comment.adminReply.createdAt ||
                            comment.adminReply.repliedAt,
                        )}
                      </span>
                    </div>
                    <p>{comment.adminReply.text}</p>
                  </div>
                ) : null}

                {childReplies.length > 0 ? (
                  <div className="post-comment-replies-list">
                    {childReplies.map((reply) => (
                      <div key={reply.id} className="post-comment-reply-item">
                        <div className="post-comment-item-header">
                          <div
                            className="post-comment-avatar is-reply"
                            style={{ background: getAvatarGradient(reply.authorName) }}
                          >
                            {getInitials(reply.authorName)}
                          </div>
                          <div className="post-comment-meta">
                            <strong className="post-comment-author">{reply.authorName || 'पाठक'}</strong>
                            <span className="post-comment-date">{formatCommentDate(reply.createdAt)}</span>
                          </div>
                        </div>
                        <div className="post-comment-body">{reply.content}</div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="post-comment-item-footer">
                  <button
                    type="button"
                    className="post-comment-reply-btn"
                    onClick={() => {
                      if (isReplyingHere) {
                        setReplyingToId('')
                        setReplyText('')
                      } else {
                        setReplyingToId(comment.id)
                        setReplyText('')
                      }
                    }}
                  >
                    {isReplyingHere ? 'Cancel' : '↩ Reply'}
                  </button>
                </div>

                {isReplyingHere ? (
                  <form
                    className="post-comment-reply-form"
                    onSubmit={(e) => handleReplySubmit(e, comment.id)}
                  >
                    <textarea
                      rows={2}
                      placeholder="अपना रिप्लाई लिखें..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      required
                      autoFocus
                    />
                    <div className="post-comment-reply-form-actions">
                      {renderNamePill(`post-comment-reply-name-${comment.id}`)}
                      <button
                        type="submit"
                        className="post-comment-reply-submit"
                        disabled={replySubmitting}
                      >
                        {replySubmitting ? 'Sending…' : 'Post Reply'}
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
