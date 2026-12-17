import { useEffect, useState } from 'react'
import { collection, getCountFromServer, query, where } from 'firebase/firestore'
import {
  AlertTriangle,
  BookOpen,
  ClipboardList,
  Eye,
  FileText,
  FolderTree,
  HelpCircle,
  Image,
  Mail,
  MessageSquare,
  NotebookPen,
  Users,
} from 'lucide-react'
import { db } from '../firebase.js'
import { callWorkerApi } from '../services/adminApi.js'
import { fetchDashboardAnalyticsSummary } from '../services/analyticsService.js'

const STAT_DEFINITIONS = [
  { key: 'users', label: 'Registered Users', subtext: 'Unique IDs (6/8-digit)', section: 'users', icon: Users, tone: 'blue' },
  { key: 'pageViews', label: 'Total Pageviews', subtext: 'All Time · Website Views', section: 'analytics', icon: Eye, tone: 'teal' },
  { key: 'quizzes', label: 'Total Quizzes', collection: 'quizzes', section: 'quizzes', icon: HelpCircle, tone: 'violet' },
  { key: 'quizAttempts', label: 'Quiz Attempts', collection: 'quiz_attempts', section: 'analytics', icon: ClipboardList, tone: 'red' },
  { key: 'posts', label: 'Total Posts', collection: 'posts', section: 'posts', icon: FileText, tone: 'red' },
  { key: 'publishedPosts', label: 'Published Posts', collection: 'posts', status: 'published', section: 'posts', icon: FileText, tone: 'teal' },
  { key: 'draftPosts', label: 'Draft Posts', collection: 'posts', status: 'draft', section: 'posts', icon: FileText, tone: 'amber' },
  { key: 'pages', label: 'Static Pages', collection: 'pages', section: 'pages', icon: FileText, tone: 'navy' },
  { key: 'categories', label: 'Categories', collection: 'categories', section: 'categories', icon: FolderTree, tone: 'violet' },
  { key: 'notes', label: 'Notes & Materials', collection: 'notes', section: 'notes', icon: NotebookPen, tone: 'teal' },
  { key: 'ncertBooks', label: 'NCERT Books', collection: 'ncert_books', section: 'ncert', icon: BookOpen, tone: 'amber' },
  { key: 'pyq', label: 'PYQ Papers', collection: 'pyq', section: 'pyq', icon: ClipboardList, tone: 'navy' },
  { key: 'media', label: 'Media Files (R2)', collection: 'media', section: 'media', icon: Image, tone: 'blue' },
  { key: 'comments', label: 'Comments', collection: 'comments', section: 'comments', icon: MessageSquare, tone: 'violet', hasUnread: true },
  { key: 'reportedQuestions', label: 'Reported Questions', collection: 'question_reports', section: 'reports', sectionOptions: { typeFilter: 'questions' }, icon: AlertTriangle, tone: 'amber', hasUnread: true },
  { key: 'userMessages', label: 'User Messages', subtext: 'Collection: question_reports', section: 'reports', sectionOptions: { typeFilter: 'messages' }, icon: Mail, tone: 'teal', hasUnread: true },
]

const CARD_ORDER_STORAGE_KEY = 'swadhyay-admin-dashboard-order'

function loadSavedCardOrder() {
  const defaultOrder = STAT_DEFINITIONS.map((d) => d.key)
  try {
    const raw = localStorage.getItem(CARD_ORDER_STORAGE_KEY)
    if (!raw) return defaultOrder
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return defaultOrder
    const validSet = new Set(defaultOrder)
    const filtered = parsed.filter((k) => validSet.has(k))
    const missing = defaultOrder.filter((k) => !filtered.includes(k))
    return [...filtered, ...missing]
  } catch {
    return defaultOrder
  }
}

async function fetchCollectionCount(def) {
  if (!db) return { key: def.key, value: null, error: true }
  try {
    const colRef = collection(db, def.collection)
    const target = def.status ? query(colRef, where('status', '==', def.status)) : colRef
    const snap = await getCountFromServer(target)
    return { key: def.key, value: snap.data().count, error: false }
  } catch {
    return { key: def.key, value: null, error: true }
  }
}

export default function AdminDashboard({ onSelectSection, refreshTick = 0 }) {
  const [counts, setCounts] = useState({})
  const [unreadCounts, setUnreadCounts] = useState({})
  const [topQuizzes, setTopQuizzes] = useState([])
  const [topPosts, setTopPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasPermissionNotice, setHasPermissionNotice] = useState(false)
  const [cardOrder, setCardOrder] = useState(loadSavedCardOrder)
  const [draggedKey, setDraggedKey] = useState('')
  const [dragOverKey, setDragOverKey] = useState('')

  useEffect(() => {
    let active = true

    async function loadCounts() {
      setLoading(true)
      const standardDefs = STAT_DEFINITIONS.filter(
        (d) =>
          !['users', 'pageViews', 'reportedQuestions', 'userMessages', 'quizAttempts', 'comments'].includes(
            d.key,
          ),
      )

      const [standardResults, d1StatsRes, analyticsRes] = await Promise.all([
        Promise.all(standardDefs.map(fetchCollectionCount)),
        callWorkerApi('/api/admin/dashboard/d1-stats').catch(() => null),
        fetchDashboardAnalyticsSummary()
          .then((summary) => ({ summary, error: false }))
          .catch(() => ({ summary: null, error: true })),
      ])

      if (!active) return

      const nextCounts = {}
      const nextUnread = {}
      let anyError = false

      for (const res of standardResults) {
        nextCounts[res.key] = res.value
        if (res.error) anyError = true
      }

      if (d1StatsRes?.ok) {
        nextCounts.users = d1StatsRes.uniqueStudentsCount ?? 0
        nextCounts.quizAttempts = d1StatsRes.quizAttemptsCount ?? 0
        nextCounts.comments = d1StatsRes.commentsCount ?? 0
        nextCounts.reportedQuestions = d1StatsRes.reportedQuestionsCount ?? 0
        nextCounts.userMessages = d1StatsRes.userMessagesCount ?? 0
        nextUnread.comments = d1StatsRes.pendingCommentsCount ?? 0
        nextUnread.reportedQuestions = d1StatsRes.unreadReportsCount ?? 0
        nextUnread.userMessages = d1StatsRes.unreadMessagesCount ?? 0
      } else {
        anyError = true
        nextCounts.users = null
        nextCounts.quizAttempts = null
        nextCounts.comments = null
        nextCounts.reportedQuestions = null
        nextCounts.userMessages = null
      }

      nextCounts.pageViews = analyticsRes.summary ? analyticsRes.summary.allTimePageViews : null
      if (analyticsRes.error) anyError = true
      setTopQuizzes(analyticsRes.summary?.topQuizzes || [])
      setTopPosts(analyticsRes.summary?.topPosts || [])

      setCounts(nextCounts)
      setUnreadCounts(nextUnread)
      setHasPermissionNotice(anyError)
      setLoading(false)
    }

    loadCounts()
    return () => {
      active = false
    }
  }, [refreshTick])

  const orderedDefs = cardOrder
    .map((key) => STAT_DEFINITIONS.find((d) => d.key === key))
    .filter(Boolean)

  function handleDragStart(event, key) {
    setDraggedKey(key)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', key)
  }

  function handleDragOver(event, key) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (dragOverKey !== key) {
      setDragOverKey(key)
    }
  }

  function handleDragLeave(key) {
    if (dragOverKey === key) {
      setDragOverKey('')
    }
  }

  function handleDrop(event, targetKey) {
    event.preventDefault()
    const sourceKey = draggedKey || event.dataTransfer.getData('text/plain')
    setDraggedKey('')
    setDragOverKey('')
    if (!sourceKey || sourceKey === targetKey) return

    setCardOrder((prev) => {
      const next = [...prev]
      const fromIndex = next.indexOf(sourceKey)
      const toIndex = next.indexOf(targetKey)
      if (fromIndex === -1 || toIndex === -1) return prev
      const [moved] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, moved)
      try {
        localStorage.setItem(CARD_ORDER_STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* Ignore storage failures */
      }
      return next
    })
  }

  function handleDragEnd() {
    setDraggedKey('')
    setDragOverKey('')
  }

  return (
    <>
      {hasPermissionNotice ? (
        <div className="admin-alert" role="status">
          Some Firestore counts returned unavailable. Deploy the updated{' '}
          <code>firestore.rules</code> to your Firebase project so admin aggregation queries are
          authorized for all CMS collections.
        </div>
      ) : null}

      <section className="admin-stats-grid" aria-label="Website statistics">
        {orderedDefs.map((def) => {
          const IconComponent = def.icon
          const raw = counts[def.key]
          const display = loading ? '…' : raw === null || raw === undefined ? '—' : raw.toLocaleString()
          const unread = def.hasUnread ? Number(unreadCounts[def.key] || 0) : 0
          const subLabel = def.subtext || `Collection: ${def.collection}`
          const isDragging = draggedKey === def.key
          const isDragOver = dragOverKey === def.key && draggedKey !== def.key

          return (
            <button
              key={def.key}
              type="button"
              draggable
              onDragStart={(e) => handleDragStart(e, def.key)}
              onDragOver={(e) => handleDragOver(e, def.key)}
              onDragLeave={() => handleDragLeave(def.key)}
              onDrop={(e) => handleDrop(e, def.key)}
              onDragEnd={handleDragEnd}
              className={`admin-stat-card is-clickable is-draggable${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
              onClick={() => onSelectSection(def.section, def.sectionOptions)}
              title={`Drag to reorder · Click to open ${def.label}`}
            >
              {unread > 0 ? (
                <span
                  className="admin-stat-unread-badge"
                  aria-label={`${unread} unseen or unresolved`}
                  title={`${unread} unseen / unresolved`}
                >
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
              <div className="admin-stat-body">
                <span className="admin-stat-label">{def.label}</span>
                <strong className="admin-stat-value">{display}</strong>
                <span className="admin-stat-sub">{subLabel}</span>
              </div>
              <span className={`tone tone-${def.tone}`} aria-hidden="true">
                <IconComponent size={18} />
              </span>
            </button>
          )
        })}
      </section>

      <div className="admin-grid-2 is-equal">
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Top 5 Most Attempted Quizzes</h2>
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => onSelectSection('analytics')}
            >
              View All
            </button>
          </div>
          {loading ? (
            <p className="admin-muted-note">Loading top quizzes…</p>
          ) : topQuizzes.length === 0 ? (
            <p className="admin-muted-note">No quiz attempts recorded yet.</p>
          ) : (
            <ul className="admin-info-list">
              {topQuizzes.map((quiz, idx) => (
                <li key={quiz.id || idx} className="admin-info-row">
                  <span className="admin-rank-title">
                    <span className="admin-rank-num">#{idx + 1}</span>
                    <span>{quiz.name}</span>
                  </span>
                  <strong>{quiz.attempts.toLocaleString()} attempts</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-card-head">
            <h2>Top 5 Most Viewed Posts</h2>
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => onSelectSection('posts')}
            >
              View All
            </button>
          </div>
          {loading ? (
            <p className="admin-muted-note">Loading top posts…</p>
          ) : topPosts.length === 0 ? (
            <p className="admin-muted-note">No post views recorded yet.</p>
          ) : (
            <ul className="admin-info-list">
              {topPosts.map((post, idx) => (
                <li key={post.id || idx} className="admin-info-row">
                  <span className="admin-rank-title">
                    <span className="admin-rank-num">#{idx + 1}</span>
                    <span>{post.title}</span>
                  </span>
                  <strong>{post.views.toLocaleString()} views</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
