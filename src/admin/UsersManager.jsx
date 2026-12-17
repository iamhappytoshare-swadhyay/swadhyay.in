import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import {
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { SUPER_ADMIN_EMAIL } from '../config/constants.js'
import {
  deleteUserAccountDoc,
  listLiveUserPresence,
  listRegisteredUsersWithStats,
  syncGlobalLeaderboardFromUsers,
  updateUserAccountStatus,
  updateUserDetails,
} from '../services/userService.js'
import { invalidateLeaderboardCache } from '../services/studentService.js'
import { downloadCsv } from '../utils/csvExport.js'
import { formatDate, toMillis } from '../utils/slugify.js'

const PAGE_SIZE = 30

function formatDateTime(value) {
  const ms = toMillis(value)
  if (!ms) return '—'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return formatDate(value)
  }
}

function getInitials(user) {
  const src = user?.displayName || user?.email || 'U'
  const parts = src.trim().split(/\s+/)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return src.slice(0, 2).toUpperCase()
}

export default function UsersManager() {
  const { user: currentUser, role: currentRole, isSuperAdmin } = useAuth()
  const [activeTab, setActiveTab] = useState('users') // 'users' | 'quiz_report' | 'oneliner_report'
  const [users, setUsers] = useState([])
  const [presenceMap, setPresenceMap] = useState(() => new Map())
  const [liveOnly, setLiveOnly] = useState(true)
  const [liveOneLinerOnly, setLiveOneLinerOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [banner, setBanner] = useState(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [groupFilter, setGroupFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState([])

  // Profile modal + editing
  const [profileUser, setProfileUser] = useState(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [inlineEditUid, setInlineEditUid] = useState('')
  const [inlineEditName, setInlineEditName] = useState('')
  const [editForm, setEditForm] = useState({
    studentCode: '',
    displayName: '',
    studyClass: '',
    targetExam: '',
    phone: '',
    bio: '',
    userGroup: 'General',
  })

  const loadUsers = useCallback(async () => {
    setLoading(true)
    setBanner(null)
    try {
      const [rows, pMap] = await Promise.all([
        listRegisteredUsersWithStats(),
        listLiveUserPresence(),
      ])
      setUsers(rows)
      setPresenceMap(pMap)
      // Keep Cloudflare Global Leaderboard synced with all deduplicated quiz participants (at most once per 30 mins per session)
      try {
        const lastSync = Number(sessionStorage.getItem('swadhyay_lb_sync_ts') || 0)
        if (Date.now() - lastSync > 30 * 60 * 1000) {
          sessionStorage.setItem('swadhyay_lb_sync_ts', String(Date.now()))
          void syncGlobalLeaderboardFromUsers(rows)
        }
      } catch {
        void syncGlobalLeaderboardFromUsers(rows)
      }
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to load users.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const id = setTimeout(() => {
      void loadUsers()
    }, 0)
    return () => clearTimeout(id)
  }, [loadUsers])

  useEffect(() => {
    if (activeTab !== 'users') return undefined
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      listLiveUserPresence()
        .then((pMap) => setPresenceMap(pMap))
        .catch(() => {})
    }, 45000)
    return () => clearInterval(timer)
  }, [activeTab])

  const summary = useMemo(() => {
    const now = new Date()
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime()

    let active = 0
    let inactive = 0
    let suspended = 0
    let newToday = 0
    let newMonth = 0
    let quizParticipants = 0

    users.forEach((u) => {
      if (u.accountStatus === 'suspended') suspended += 1
      else if (u.accountStatus === 'inactive') inactive += 1
      else active += 1

      const regMs = toMillis(u.createdAt)
      if (regMs >= startToday) newToday += 1
      if (regMs >= startMonth) newMonth += 1
      if (u.quizAttemptsCount > 0) quizParticipants += 1
    })

    return {
      total: users.length,
      active,
      inactive,
      suspended,
      newToday,
      newMonth,
      quizParticipants,
    }
  }, [users])

  const groups = useMemo(() => {
    const set = new Set(['General'])
    users.forEach((u) => {
      if (u.userGroup) set.add(u.userGroup)
    })
    return Array.from(set)
  }, [users])

  const liveUsersCount = useMemo(() => {
    const now = Date.now()
    let count = 0
    presenceMap.forEach((p) => {
      if (p && now - p.updatedAtMs < 120000) count += 1
    })
    return count
  }, [presenceMap])

  const liveOneLinerCount = useMemo(() => {
    const now = Date.now()
    let count = 0
    presenceMap.forEach((p) => {
      if (p && now - p.updatedAtMs < 120000 && p.pageType === 'oneliner') count += 1
    })
    return count
  }, [presenceMap])

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase()
    const now = Date.now()
    const seenAllCodes = new Set(users.map((u) => String(u.studentCode || '').trim()).filter(Boolean))
    const allWithVisitors = [...users]
    presenceMap.forEach((p, code) => {
      if (p && code && !seenAllCodes.has(code)) {
        seenAllCodes.add(code)
        allWithVisitors.push({
          id: code,
          uid: `code_${code}`,
          studentCode: code,
          displayName: p.name || `Student #${code}`,
          accountStatus: 'active',
          userGroup: 'General',
          firstLoginAt: p.updatedAtMs,
          lastLoginAt: p.updatedAtMs,
          quizAttemptsCount: 0,
          bookmarksCount: 0,
          downloadsCount: 0,
          quizHistory: [],
          bookmarks: [],
          downloads: [],
          oneLinerReads: [],
        })
      }
    })

    let baseList = allWithVisitors
    if (liveOnly || liveOneLinerOnly) {
      const liveRows = []
      allWithVisitors.forEach((u) => {
        const code = String(u.studentCode || '').trim()
        const p = presenceMap.get(code)
        if (p && now - p.updatedAtMs < 120000) {
          if (liveOneLinerOnly && p.pageType !== 'oneliner') return
          liveRows.push(u)
        }
      })
      baseList = liveRows
    }

    return baseList.filter((u) => {
      if (!liveOnly && !liveOneLinerOnly && statusFilter !== 'all' && u.accountStatus !== statusFilter) return false
      if (!liveOnly && !liveOneLinerOnly && groupFilter !== 'all' && u.userGroup !== groupFilter) return false
      if (q) {
        const p = presenceMap.get(String(u.studentCode || '').trim())
        const pageTag =
          p?.pageType === 'timer'
            ? 'exam updates timer'
            : p?.pageType === 'oneliner'
              ? '1-liner oneliner'
              : p?.pageType || ''
        const hay = `${u.studentCode || ''} ${u.displayName || ''} ${u.studyClass || ''} ${u.targetExam || ''} ${u.phone || ''} ${u.userGroup || ''} ${pageTag} ${p?.pageTitle || ''} ${p?.pagePath || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [users, presenceMap, liveOnly, liveOneLinerOnly, search, statusFilter, groupFilter])

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginatedUsers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredUsers.slice(start, start + PAGE_SIZE)
  }, [filteredUsers, safePage])

  const quizReportRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = []
    users.forEach((u) => {
      u.quizHistory.forEach((attempt) => {
        if (q) {
          const hay = `${u.studentCode || ''} ${u.displayName} ${attempt.quizTitle || ''}`.toLowerCase()
          if (!hay.includes(q)) return
        }
        rows.push({
          id: `${u.uid}-${attempt.id}`,
          studentCode: u.studentCode || '',
          userName: u.displayName,
          userEmail: u.studentCode ? `Unique ID: ${u.studentCode}` : '—',
          quizName: attempt.quizTitle || attempt.quizName || attempt.quizId || 'Quiz',
          attemptDate: attempt.submittedAt || attempt.createdAt || attempt.date,
          score: attempt.score ?? attempt.marksObtained ?? 0,
          totalMarks: attempt.maxScore ?? attempt.totalMarks ?? attempt.totalQuestions ?? 0,
          percentage: attempt.percentage ?? attempt.accuracy ?? 0,
          durationSeconds: attempt.durationSeconds ?? attempt.timeTakenSec ?? attempt.timeTakenSeconds ?? 0,
          status: 'Completed',
        })
      })
    })
    return rows.sort((a, b) => toMillis(b.attemptDate) - toMillis(a.attemptDate))
  }, [users, search])

  const oneLinerReportRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = []
    users.forEach((u) => {
      const olBookmarks = (u.bookmarks || []).filter((b) => b && b.type === 'oneliner')
      const totalOneLinerBookmarks = olBookmarks.length
      const byQuizIdCount = new Map()
      const byQuizTitleCount = new Map()
      const inferredTopics = new Map()

      olBookmarks.forEach((b) => {
        const bQuizId = String(b.quizId || '').trim()
        const bQuizTitle = String(b.quizTitle || '').trim()
        if (bQuizId) {
          byQuizIdCount.set(bQuizId, (byQuizIdCount.get(bQuizId) || 0) + 1)
        }
        if (bQuizTitle) {
          const titleKey = bQuizTitle.toLowerCase()
          byQuizTitleCount.set(titleKey, (byQuizTitleCount.get(titleKey) || 0) + 1)
        }
        const topicKey = bQuizId || bQuizTitle.toLowerCase()
        if (topicKey && !inferredTopics.has(topicKey)) {
          inferredTopics.set(topicKey, {
            quizId: bQuizId,
            quizTitle: bQuizTitle || bQuizId || '1-Liner Topic',
            category: String(b.category || '').trim(),
            readAt: b.savedAt || null,
            readCount: 1,
          })
        }
      })

      const seenTopicKeys = new Set()
      const readList = Array.isArray(u.oneLinerReadHistory) ? u.oneLinerReadHistory : []
      const combinedReads = [...readList]
      inferredTopics.forEach((topicItem, tKey) => {
        const alreadyRecorded = readList.some((r) => {
          const rId = String(r?.quizId || '').trim()
          const rTitle = String(r?.quizTitle || '').trim().toLowerCase()
          return (topicItem.quizId && rId === topicItem.quizId) || (rTitle && rTitle === topicItem.quizTitle.toLowerCase()) || tKey === rId || tKey === rTitle
        })
        if (!alreadyRecorded) {
          combinedReads.push(topicItem)
        }
      })

      combinedReads.forEach((readItem, idx) => {
        if (!readItem) return
        const rQuizId = String(readItem.quizId || '').trim()
        const rQuizTitle = String(readItem.quizTitle || readItem.quizId || '1-Liner Quiz').trim()
        const topicKey = rQuizId || rQuizTitle.toLowerCase()
        if (seenTopicKeys.has(topicKey)) return
        seenTopicKeys.add(topicKey)

        if (q) {
          const hay = `${u.studentCode || ''} ${u.displayName} ${rQuizTitle} ${readItem.category || ''}`.toLowerCase()
          if (!hay.includes(q)) return
        }

        const topicBookmarksCount =
          (rQuizId && byQuizIdCount.get(rQuizId)) ||
          byQuizTitleCount.get(rQuizTitle.toLowerCase()) ||
          0

        rows.push({
          id: `${u.uid}-ol-${rQuizId || idx}`,
          studentCode: u.studentCode || '',
          userName: u.displayName,
          quizTitle: rQuizTitle,
          category: readItem.category || '',
          readCount: Number(readItem.readCount || 1),
          readAt: readItem.readAt || null,
          topicBookmarksCount,
          totalOneLinerBookmarks,
        })
      })
    })
    return rows.sort((a, b) => toMillis(b.readAt) - toMillis(a.readAt))
  }, [users, search])

  function openProfile(u, startEditing = false) {
    setProfileUser(u)
    setEditingProfile(Boolean(startEditing))
    setEditForm({
      studentCode: u.studentCode || '',
      displayName: u.displayName || '',
      studyClass: u.studyClass || '',
      targetExam: u.targetExam || '',
      phone: u.phone || '',
      bio: u.bio || '',
      userGroup: u.userGroup || 'General',
    })
  }

  async function handleStatusChange(u, nextStatus) {
    if (u.email?.toLowerCase() === SUPER_ADMIN_EMAIL && !isSuperAdmin) return
    if (
      !(await adminConfirm(
        `Set account status to "${nextStatus}" for ${u.displayName || u.email}?`,
      ))
    ) {
      return
    }
    setBusyId(u.uid)
    setBanner(null)
    try {
      await updateUserAccountStatus(u.uid, nextStatus)
      setUsers((prev) =>
        prev.map((item) =>
          item.uid === u.uid ? { ...item, accountStatus: nextStatus } : item,
        ),
      )
      if (profileUser?.uid === u.uid) {
        setProfileUser((prev) => (prev ? { ...prev, accountStatus: nextStatus } : null))
      }
      setBanner({ type: 'success', text: `Account status updated to ${nextStatus}.` })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Status update failed.' })
    } finally {
      setBusyId('')
    }
  }

  async function handleBulkStatus(nextStatus) {
    if (!selectedIds.length) return
    if (
      !(await adminConfirm(`Update status to "${nextStatus}" for ${selectedIds.length} user(s)?`))
    ) {
      return
    }
    setBusyId('bulk')
    setBanner(null)
    try {
      for (const uid of selectedIds) {
        await updateUserAccountStatus(uid, nextStatus)
      }
      const set = new Set(selectedIds)
      setUsers((prev) =>
        prev.map((u) => (set.has(u.uid) ? { ...u, accountStatus: nextStatus } : u)),
      )
      setSelectedIds([])
      setBanner({
        type: 'success',
        text: `Updated ${set.size} account(s) to ${nextStatus}.`,
      })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Bulk status update failed.' })
    } finally {
      setBusyId('')
    }
  }

  async function handleDeleteUser(u) {
    if (u.email?.toLowerCase() === SUPER_ADMIN_EMAIL) {
      setBanner({ type: 'error', text: 'Bootstrap Super Admin cannot be deleted.' })
      return
    }
    if (
      !(await adminConfirm(
        `Permanently delete user profile for ${u.displayName || u.email}? This action cannot be undone.`,
      ))
    ) {
      return
    }
    setBusyId(u.uid)
    setBanner(null)
    try {
      await deleteUserAccountDoc(u.uid, u.email, { ...currentUser, role: currentRole })
      setUsers((prev) => prev.filter((item) => item.uid !== u.uid))
      setSelectedIds((prev) => prev.filter((id) => id !== u.uid))
      if (profileUser?.uid === u.uid) setProfileUser(null)
      setBanner({ type: 'success', text: 'User profile deleted.' })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Delete failed.' })
    } finally {
      setBusyId('')
    }
  }

  async function handleSaveEdit(event) {
    event.preventDefault()
    if (!profileUser) return
    setBusyId(profileUser.uid)
    setBanner(null)
    try {
      await updateUserDetails(profileUser.uid, { ...editForm, studentCode: profileUser.studentCode }, { ...currentUser, role: currentRole })
      invalidateLeaderboardCache()
      const updatedFields = {
        ...editForm,
        userGroup: editForm.targetExam || editForm.studyClass || editForm.userGroup || 'General',
      }
      setUsers((prev) =>
        prev.map((u) => (u.uid === profileUser.uid ? { ...u, ...updatedFields } : u)),
      )
      setProfileUser((prev) => (prev ? { ...prev, ...updatedFields } : null))
      setEditingProfile(false)
      setBanner({ type: 'success', text: 'User profile & leaderboards updated everywhere.' })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to update user.' })
    } finally {
      setBusyId('')
    }
  }

  function startInlineNameEdit(u) {
    setInlineEditUid(u.uid)
    setInlineEditName(u.displayName || '')
  }

  function cancelInlineNameEdit() {
    setInlineEditUid('')
    setInlineEditName('')
  }

  async function saveInlineNameEdit(event, u) {
    event.preventDefault()
    const trimmedName = inlineEditName.trim()
    if (!trimmedName) {
      setBanner({ type: 'error', text: 'User name cannot be empty.' })
      return
    }
    if (trimmedName === (u.displayName || '').trim()) {
      cancelInlineNameEdit()
      return
    }
    setBusyId(u.uid)
    setBanner(null)
    try {
      await updateUserDetails(
        u.uid,
        {
          studentCode: u.studentCode,
          displayName: trimmedName,
          studyClass: u.studyClass || '',
          targetExam: u.targetExam || '',
          phone: u.phone || '',
          bio: u.bio || '',
          userGroup: u.userGroup || 'General',
        },
        { ...currentUser, role: currentRole },
      )
      invalidateLeaderboardCache()
      setUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, displayName: trimmedName } : item)),
      )
      setProfileUser((prev) =>
        prev && prev.uid === u.uid ? { ...prev, displayName: trimmedName } : prev,
      )
      cancelInlineNameEdit()
      setBanner({ type: 'success', text: `Name updated to "${trimmedName}" & synced.` })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to update user name.' })
    } finally {
      setBusyId('')
    }
  }

  function handleExportCsv() {
    if (activeTab === 'oneliner_report') {
      downloadCsv(
        `swadhyay-oneliner-readers-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Unique ID', 'Learner', 'One-Liner Topic', 'Category', 'Times Read', 'Last Read', 'Topic 1-Liner Bookmarks', 'Total 1-Liner Bookmarks'],
        oneLinerReportRows.map((r) => [
          r.studentCode || '',
          r.userName,
          r.quizTitle,
          r.category || '',
          r.readCount,
          formatDateTime(r.readAt),
          r.topicBookmarksCount,
          r.totalOneLinerBookmarks,
        ]),
      )
      return
    }

    if (activeTab === 'quiz_report') {
      downloadCsv(
        `swadhyay-quiz-participation-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Unique ID', 'Learner', 'Quiz Name', 'Attempt Date', 'Score', 'Total Marks', 'Percentage', 'Time (s)', 'Status'],
        quizReportRows.map((r) => [
          r.studentCode || '',
          r.userName,
          r.quizName,
          formatDateTime(r.attemptDate),
          r.score,
          r.totalMarks,
          `${r.percentage}%`,
          r.durationSeconds,
          r.status,
        ]),
      )
      return
    }

    downloadCsv(
      `swadhyay-unique-id-users-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Unique ID',
        'Name',
        'Qualification',
        'Target Exam',
        'Phone',
        'Bio',
        'ID Allotted',
        'Last Activity',
        'Quiz Attempts',
        'Bookmarks',
        'PDF Downloads',
      ],
      filteredUsers.map((u) => [
        u.studentCode || '',
        u.displayName,
        u.studyClass || '',
        u.targetExam || '',
        u.phone || '',
        u.bio || '',
        formatDateTime(u.firstLoginAt || u.createdAt),
        formatDateTime(u.lastLoginAt),
        u.quizAttemptsCount,
        u.bookmarksCount ?? 0,
        u.downloadsCount ?? 0,
      ]),
    )
  }

  return (
    <div className="users-manager">
      <section className="admin-page-head">
        <div>
          <h1>Users Management</h1>
          <p>
            Monitor registered learners, quiz participation, PDF downloads, and account status.
          </p>
        </div>
        <div className="cms-head-left">
          <div className="cms-filter-group" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'users' && !liveOnly}
              className={activeTab === 'users' && !liveOnly ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
              onClick={() => {
                setLiveOnly(false)
                setLiveOneLinerOnly(false)
                setActiveTab('users')
              }}
            >
              <Users size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Unique ID Users ({users.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'quiz_report'}
              className={activeTab === 'quiz_report' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
              onClick={() => setActiveTab('quiz_report')}
            >
              <ClipboardList size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Quiz Participation ({quizReportRows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'oneliner_report'}
              className={activeTab === 'oneliner_report' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
              onClick={() => setActiveTab('oneliner_report')}
            >
              <BookOpen size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              One-Liner Readers ({oneLinerReportRows.length})
            </button>
          </div>
          <button type="button" className="admin-btn-secondary" onClick={handleExportCsv}>
            <Download size={15} />
            <span>Export CSV</span>
          </button>
          <button type="button" className="admin-btn-secondary" onClick={loadUsers}>
            <RefreshCw size={15} className={loading ? 'spin-icon' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const nextLive = activeTab !== 'users' ? true : !liveOnly
              setActiveTab('users')
              setLiveOnly(nextLive)
              setLiveOneLinerOnly(false)
              setPage(1)
              listLiveUserPresence()
                .then((pMap) => setPresenceMap(pMap))
                .catch(() => {})
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              border: liveOnly ? '2px solid #15803d' : '1px solid #64748b',
              background: liveOnly ? '#16a34a' : '#64748b',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.86rem',
              cursor: 'pointer',
              boxShadow: liveOnly ? '0 0 0 3px rgba(22, 163, 74, 0.25)' : 'none',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: liveOnly ? '#bbf7d0' : '#cbd5e1',
                display: 'inline-block',
              }}
            />
            <span>Live Users ({liveUsersCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = activeTab !== 'users' ? true : !liveOneLinerOnly
              setActiveTab('users')
              setLiveOneLinerOnly(next)
              setLiveOnly(false)
              setPage(1)
              listLiveUserPresence()
                .then((pMap) => setPresenceMap(pMap))
                .catch(() => {})
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              border: liveOneLinerOnly ? '2px solid #6d28d9' : '1px solid #7c3aed',
              background: liveOneLinerOnly ? '#6d28d9' : '#7c3aed',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.86rem',
              cursor: 'pointer',
              boxShadow: liveOneLinerOnly ? '0 0 0 3px rgba(124, 58, 237, 0.25)' : 'none',
            }}
            title="अभी वन लाइनर पढ़ रहे यूज़र्स देखें"
          >
            <BookOpen size={14} />
            <span>1-Liner Reading ({liveOneLinerCount})</span>
          </button>
        </div>
      </section>

      {banner ? (
        <div
          className={banner.type === 'error' ? 'admin-alert' : 'admin-alert cmt-alert-success'}
          role="status"
        >
          <span>{banner.text}</span>
          <button
            type="button"
            className="cmt-alert-close"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
          >
            <X size={15} />
          </button>
        </div>
      ) : null}

      {/* A. User Overview Summary Cards */}
      <section className="cmt-stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-total">
            <Users size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">Total Registered</span>
            <strong className="cmt-stat-value">{summary.total}</strong>
          </div>
        </div>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-published">
            <UserCheck size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">Active Accounts</span>
            <strong className="cmt-stat-value">{summary.active}</strong>
          </div>
        </div>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-rejected">
            <UserX size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">Inactive Accounts</span>
            <strong className="cmt-stat-value">{summary.inactive}</strong>
          </div>
        </div>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-pending">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">New (Today / Month)</span>
            <strong className="cmt-stat-value">
              {summary.newToday} / {summary.newMonth}
            </strong>
          </div>
        </div>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-spam">
            <Ban size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">Suspended</span>
            <strong className="cmt-stat-value">{summary.suspended}</strong>
          </div>
        </div>
        <div className="cmt-stat-card">
          <span className="cmt-stat-icon is-total">
            <ClipboardList size={18} />
          </span>
          <div>
            <span className="cmt-stat-label">Quiz Participants</span>
            <strong className="cmt-stat-value">{summary.quizParticipants}</strong>
          </div>
        </div>
      </section>

      <section className="admin-card">
        <div className="cmt-toolbar">
          <label className="cmt-search-box">
            <Search size={15} />
            <input
              type="search"
              placeholder={
                activeTab === 'users'
                  ? 'Search by Unique ID, name, qualification, exam, phone…'
                  : activeTab === 'oneliner_report'
                    ? 'Search by Unique ID, learner name, or 1-liner topic…'
                    : 'Search by Unique ID, learner, or quiz name…'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>

          {activeTab === 'users' ? (
            <>
              <select
                className="cmt-filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </select>
              <select
                className="cmt-filter-select"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
              >
                <option value="all">All Groups</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>

        {activeTab === 'users' && selectedIds.length > 0 ? (
          <div className="cms-bulk-bar">
            <span>{selectedIds.length} user(s) selected</span>
            <div className="cms-form-actions">
              <button
                type="button"
                className="admin-btn-secondary"
                onClick={() => handleBulkStatus('active')}
                disabled={busyId === 'bulk'}
              >
                Activate
              </button>
              <button
                type="button"
                className="admin-btn-secondary"
                onClick={() => handleBulkStatus('inactive')}
                disabled={busyId === 'bulk'}
              >
                Deactivate
              </button>
              <button
                type="button"
                className="admin-btn-secondary cmt-btn-danger"
                onClick={() => handleBulkStatus('suspended')}
                disabled={busyId === 'bulk'}
              >
                Suspend
              </button>
              <button
                type="button"
                className="admin-btn-secondary"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <p className="cms-muted">Loading user records…</p>
        ) : activeTab === 'users' ? (
          <>
            <div className="cms-table-wrap">
              <table className="cms-table">
                <thead>
                  <tr>
                    <th>Unique ID</th>
                    <th>User &amp; Details</th>
                    <th>Live Status &amp; Activity</th>
                    <th>ID Allotted</th>
                    <th>Last Activity</th>
                    <th>Quizzes</th>
                    <th>Bookmarks / Downloads</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.map((u) => {
                    const p = presenceMap.get(String(u.studentCode || '').trim())
                    const isLive = Boolean(p && Date.now() - p.updatedAtMs < 120000)
                    return (
                    <tr key={u.uid}>
                      <td>
                        <span
                          className="cms-badge is-published"
                          style={{ fontFamily: 'monospace', fontWeight: 800, letterSpacing: '0.5px' }}
                        >
                          #{u.studentCode}
                        </span>
                      </td>
                      <td>
                        <div className="usr-cell">
                          <span className="auth-avatar auth-avatar-fallback">
                            {getInitials(u)}
                          </span>
                          <div>
                            {inlineEditUid === u.uid ? (
                              <form
                                onSubmit={(e) => saveInlineNameEdit(e, u)}
                                style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                              >
                                <input
                                  type="text"
                                  value={inlineEditName}
                                  onChange={(e) => setInlineEditName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault()
                                      cancelInlineNameEdit()
                                    }
                                  }}
                                  autoFocus
                                  disabled={busyId === u.uid}
                                  aria-label="Edit user name"
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: 6,
                                    border: '1px solid var(--accent, #2563eb)',
                                    background: 'var(--input-bg, #fff)',
                                    color: 'var(--text, inherit)',
                                    fontSize: '0.88rem',
                                    minWidth: 150,
                                  }}
                                />
                                <button
                                  type="submit"
                                  className="cmt-action-btn is-approve"
                                  title="Save Name"
                                  aria-label="Save Name"
                                  disabled={busyId === u.uid}
                                >
                                  <Check size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="cmt-action-btn is-reject"
                                  title="Cancel"
                                  aria-label="Cancel"
                                  onClick={cancelInlineNameEdit}
                                  disabled={busyId === u.uid}
                                >
                                  <X size={14} />
                                </button>
                              </form>
                            ) : (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <strong>{u.displayName}</strong>
                                <button
                                  type="button"
                                  className="cmt-action-btn"
                                  title="Edit Name"
                                  aria-label={`Edit name for ${u.displayName}`}
                                  onClick={() => startInlineNameEdit(u)}
                                  style={{ width: 24, height: 24, borderRadius: 6 }}
                                >
                                  <Edit3 size={12} />
                                </button>
                              </div>
                            )}
                            <div className="cms-subtext">
                              {[u.studyClass, u.targetExam, u.phone].filter(Boolean).join(' · ') || 'No extra profile details'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {isLive ? (
                          <div>
                            <span
                              className="cms-badge is-published"
                              style={{ background: '#dcfce7', color: '#15803d', fontWeight: 700 }}
                            >
                              ● Live
                            </span>
                            <div className="cms-subtext" style={{ marginTop: 4, maxWidth: 220, whiteSpace: 'normal' }}>
                              {p.pageType && p.pageType !== 'notfound'
                                ? `[${p.pageType === 'timer' ? 'EXAM UPDATES' : p.pageType.toUpperCase()}] `
                                : ''}
                              {p.pageType === 'notfound'
                                ? p.pagePath && p.pagePath !== '/'
                                  ? `Browsing ${p.pagePath}`
                                  : 'Browsing Website'
                                : p.pageType === 'timer'
                                  ? 'Exam Updates'
                                  : p.pageTitle || p.pagePath || 'Browsing'}
                            </div>
                          </div>
                        ) : p ? (
                          <div>
                            <span className="cms-badge" style={{ opacity: 0.7 }}>
                              Offline
                            </span>
                            <div className="cms-subtext" style={{ marginTop: 4, maxWidth: 220, whiteSpace: 'normal' }}>
                              Last:{' '}
                              {p.pageType === 'notfound'
                                ? p.pagePath && p.pagePath !== '/'
                                  ? p.pagePath
                                  : 'Website'
                                : p.pageType === 'timer'
                                  ? 'Exam Updates'
                                  : p.pageTitle || p.pagePath || p.pageType || 'Website'}
                            </div>
                          </div>
                        ) : (
                          <span className="cms-muted">Offline</span>
                        )}
                      </td>
                      <td className="cmt-date-cell">{formatDateTime(u.firstLoginAt || u.createdAt)}</td>
                      <td className="cmt-date-cell">{formatDateTime(u.lastLoginAt)}</td>
                      <td>{u.quizAttemptsCount}</td>
                      <td>
                        {u.bookmarksCount ?? 0} / {u.downloadsCount ?? 0}
                      </td>
                      <td>
                        <div className="cms-row-actions">
                          <button
                            type="button"
                            className="cmt-action-btn"
                            title="View Details"
                            onClick={() => openProfile(u, false)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="cmt-action-btn"
                            title="Edit User Details"
                            onClick={() => openProfile(u, true)}
                          >
                            <Edit3 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="usr-pagination">
                <button
                  type="button"
                  className="admin-btn-secondary"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="cms-muted">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="admin-btn-secondary"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            ) : null}
          </>
        ) : activeTab === 'oneliner_report' ? (
          /* One-Liner Readers Report */
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>One-Liner Topic (Quiz)</th>
                  <th>Times Read</th>
                  <th>Last Read</th>
                  <th>1-Liner Bookmarks</th>
                </tr>
              </thead>
              <tbody>
                {oneLinerReportRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="cms-muted">
                      No one-liner reading records found yet.
                    </td>
                  </tr>
                ) : (
                  oneLinerReportRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.userName}</strong>
                        <div className="cms-subtext">
                          {row.studentCode ? `Unique ID: #${row.studentCode}` : '—'}
                        </div>
                      </td>
                      <td>
                        <strong>{row.quizTitle}</strong>
                        {row.category ? (
                          <div className="cms-subtext">{row.category}</div>
                        ) : null}
                      </td>
                      <td>{row.readCount} बार</td>
                      <td className="cmt-date-cell">{formatDateTime(row.readAt)}</td>
                      <td>
                        <span className="cms-badge is-published">
                          {row.topicBookmarksCount} (कुल: {row.totalOneLinerBookmarks})
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* E. Quiz Participation Report */
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Quiz Name</th>
                  <th>Attempt Date</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Time Taken</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {quizReportRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="cms-muted">
                      No quiz participation records found.
                    </td>
                  </tr>
                ) : (
                  quizReportRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.userName}</strong>
                        <div className="cms-subtext">{row.userEmail}</div>
                      </td>
                      <td>{row.quizName}</td>
                      <td className="cmt-date-cell">{formatDateTime(row.attemptDate)}</td>
                      <td>
                        {row.score} / {row.totalMarks}
                      </td>
                      <td>
                        <strong>{row.percentage}%</strong>
                      </td>
                      <td>{row.durationSeconds}s</td>
                      <td>
                        <span className="cms-badge is-published">{row.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* C. User Profile Details Modal */}
      {profileUser ? (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="cms-card-head">
              <div className="usr-cell">
                {profileUser.photoURL ? (
                  <img
                    src={profileUser.photoURL}
                    alt=""
                    className="auth-avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="auth-avatar auth-avatar-fallback">
                    {getInitials(profileUser)}
                  </span>
                )}
                <div>
                  <h2 style={{ margin: 0 }}>{profileUser.displayName}</h2>
                  <p className="cms-subtext">Unique ID: #{profileUser.studentCode}</p>
                </div>
              </div>
              <div className="cms-form-actions">
                <button
                  type="button"
                  className="admin-btn-secondary"
                  onClick={() => setEditingProfile((prev) => !prev)}
                  style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                >
                  <Edit3 size={14} />
                  <span>{editingProfile ? 'Cancel Edit' : 'Edit Profile'}</span>
                </button>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => setProfileUser(null)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {editingProfile ? (
              <form onSubmit={handleSaveEdit} style={{ marginTop: 14, marginBottom: 18 }}>
                <div className="usr-profile-grid" style={{ gap: 12 }}>
                  <div>
                    <label className="cms-subtext" htmlFor="edit-usr-name">Display Name *</label>
                    <input
                      id="edit-usr-name"
                      type="text"
                      required
                      value={editForm.displayName}
                      onChange={(e) => setEditForm((p) => ({ ...p, displayName: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border, #334155)', marginTop: 4 }}
                    />
                  </div>
                  <div>
                    <label className="cms-subtext" htmlFor="edit-usr-class">Qualification / Class</label>
                    <input
                      id="edit-usr-class"
                      type="text"
                      value={editForm.studyClass}
                      onChange={(e) => setEditForm((p) => ({ ...p, studyClass: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border, #334155)', marginTop: 4 }}
                    />
                  </div>
                  <div>
                    <label className="cms-subtext" htmlFor="edit-usr-exam">Target Exam</label>
                    <input
                      id="edit-usr-exam"
                      type="text"
                      value={editForm.targetExam}
                      onChange={(e) => setEditForm((p) => ({ ...p, targetExam: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border, #334155)', marginTop: 4 }}
                    />
                  </div>
                  <div>
                    <label className="cms-subtext" htmlFor="edit-usr-phone">Phone</label>
                    <input
                      id="edit-usr-phone"
                      type="text"
                      value={editForm.phone}
                      onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border, #334155)', marginTop: 4 }}
                    />
                  </div>
                </div>
                <div style={{ marginTop: 12 }}>
                  <label className="cms-subtext" htmlFor="edit-usr-bio">Bio</label>
                  <textarea
                    id="edit-usr-bio"
                    rows={2}
                    value={editForm.bio}
                    onChange={(e) => setEditForm((p) => ({ ...p, bio: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border, #334155)', marginTop: 4 }}
                  />
                </div>
                <div className="cms-form-actions" style={{ marginTop: 14, display: 'flex', gap: 10 }}>
                  <button
                    type="submit"
                    className="admin-btn-primary"
                    disabled={busyId === profileUser.uid}
                  >
                    {busyId === profileUser.uid ? 'Saving…' : 'Save & Sync Name Everywhere'}
                  </button>
                  <button
                    type="button"
                    className="admin-btn-secondary"
                    onClick={() => setEditingProfile(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="usr-profile-grid">
                  <div>
                    <span className="cms-subtext">Unique ID</span>
                    <strong>#{profileUser.studentCode}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Qualification</span>
                    <strong>{profileUser.studyClass || '—'}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Target Exam</span>
                    <strong>{profileUser.targetExam || '—'}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Phone</span>
                    <strong>{profileUser.phone || '—'}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">ID Allotted</span>
                    <strong>{formatDateTime(profileUser.firstLoginAt || profileUser.createdAt)}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Last Activity</span>
                    <strong>{formatDateTime(profileUser.lastLoginAt)}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Bookmarks</span>
                    <strong>
                      {profileUser.bookmarksCount ?? 0} (1-Liner: {profileUser.oneLinerBookmarksCount ?? 0})
                    </strong>
                  </div>
                  <div>
                    <span className="cms-subtext">1-Liner Topics Read</span>
                    <strong>{profileUser.oneLinerReadsCount ?? 0}</strong>
                  </div>
                  <div>
                    <span className="cms-subtext">Downloads</span>
                    <strong>{profileUser.downloadsCount ?? 0}</strong>
                  </div>
                </div>
                {profileUser.bio ? (
                  <div style={{ marginTop: 12 }}>
                    <span className="cms-subtext">Bio</span>
                    <p style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>{profileUser.bio}</p>
                  </div>
                ) : null}
              </>
            )}

                <h3 style={{ marginTop: 18, marginBottom: 8 }}>
                  Quiz Participation History ({profileUser.quizHistory.length})
                </h3>
                {profileUser.quizHistory.length === 0 ? (
                  <p className="cms-muted">No quiz attempts recorded.</p>
                ) : (
                  <div className="rbac-activity-list">
                    {profileUser.quizHistory.slice(0, 10).map((q) => (
                      <div key={q.id} className="rbac-activity-item">
                        <div>
                          <strong>{q.quizTitle || q.quizId}</strong>
                          <div className="cms-subtext">
                            Score: {q.score}/{q.maxScore} ({q.percentage}%) · {q.durationSeconds}s
                          </div>
                        </div>
                        <span className="cmt-date-cell">{formatDateTime(q.submittedAt)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <h3 style={{ marginTop: 18, marginBottom: 8 }}>
                  Download History ({profileUser.downloadHistory.length})
                </h3>
                {profileUser.downloadHistory.length === 0 ? (
                  <p className="cms-muted">No PDF downloads recorded.</p>
                ) : (
                  <div className="rbac-activity-list">
                    {profileUser.downloadHistory.slice(0, 10).map((d) => (
                      <div key={d.id} className="rbac-activity-item">
                        <div>
                          <strong>{d.targetTitle || d.targetId}</strong>
                          <div className="cms-subtext">{d.category || 'Document'}</div>
                        </div>
                        <span className="cmt-date-cell">{formatDateTime(d.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
