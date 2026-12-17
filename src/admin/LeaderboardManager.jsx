import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Download,
  Edit3,
  ListOrdered,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { listNcertItems, listQuizzes } from '../services/eduService.js'
import {
  getQuizLeaderboardEntries,
  invalidateLeaderboardCache,
  listLeaderboardEntries,
} from '../services/studentService.js'
import { updateUserDetails } from '../services/userService.js'
import { downloadCsv } from '../utils/csvExport.js'

function extractStudentCode(entry = {}) {
  const direct = String(entry.studentCode || '').trim().replace(/\D/g, '').slice(0, 8)
  if (/^(?:\d{6}|\d{8})$/.test(direct)) return direct
  const rawUid = String(entry.uid || entry.userId || '').trim()
  if (rawUid.startsWith('code_') && /^(?:\d{6}|\d{8})$/.test(rawUid.slice(5))) {
    return rawUid.slice(5)
  }
  return ''
}

export default function LeaderboardManager() {
  const { user: currentUser, role: currentRole } = useAuth()
  const [activeTab, setActiveTab] = useState('global') // 'global' | 'quiz'
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState(null)
  const [search, setSearch] = useState('')

  // Global leaderboard state
  const [globalEntries, setGlobalEntries] = useState([])

  // Per-quiz leaderboard state
  const [quizOptions, setQuizOptions] = useState([])
  const [selectedQuizId, setSelectedQuizId] = useState('')
  const [quizEntries, setQuizEntries] = useState([])
  const [loadingQuizLb, setLoadingQuizLb] = useState(false)

  // Inline name edit state
  const [editKey, setEditKey] = useState('')
  const [editName, setEditName] = useState('')
  const [busyKey, setBusyKey] = useState('')

  const loadGlobal = useCallback(async () => {
    setLoading(true)
    setBanner(null)
    try {
      invalidateLeaderboardCache()
      const list = await listLeaderboardEntries(null, null, true)
      setGlobalEntries(Array.isArray(list) ? list : [])
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to load global leaderboard.' })
    } finally {
      setLoading(false)
    }
  }, [])

  const loadQuizList = useCallback(async () => {
    try {
      const [quizzes, practice, ncert] = await Promise.all([
        listQuizzes('quizzes', 'quiz').catch(() => []),
        listQuizzes('quizzes', 'practice').catch(() => []),
        listNcertItems().catch(() => []),
      ])
      const combined = []
      const seen = new Set()
      ;[...quizzes, ...practice, ...ncert].forEach((q) => {
        if (!q || !q.id) return
        const key = String(q.id)
        if (seen.has(key)) return
        seen.add(key)
        combined.push({
          ...q,
          label: q.title || q.name || q.slug || q.id,
        })
      })
      combined.sort((a, b) => String(a.label).localeCompare(String(b.label)))
      setQuizOptions(combined)
      if (combined.length > 0) {
        setSelectedQuizId((prev) => prev || combined[0].id)
      }
    } catch {
      // ignore
    }
  }, [])

  const selectedQuiz = useMemo(
    () => quizOptions.find((q) => q.id === selectedQuizId) || null,
    [quizOptions, selectedQuizId],
  )

  const loadQuizLeaderboard = useCallback(async (quiz) => {
    if (!quiz) {
      setQuizEntries([])
      return
    }
    setLoadingQuizLb(true)
    setBanner(null)
    try {
      const list = await getQuizLeaderboardEntries(quiz, { forceRefresh: true })
      setQuizEntries(Array.isArray(list) ? list : [])
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to load quiz leaderboard.' })
    } finally {
      setLoadingQuizLb(false)
    }
  }, [])

  useEffect(() => {
    void loadGlobal()
    void loadQuizList()
  }, [loadGlobal, loadQuizList])

  useEffect(() => {
    if (activeTab === 'quiz' && selectedQuiz) {
      void loadQuizLeaderboard(selectedQuiz)
    }
  }, [activeTab, selectedQuiz, loadQuizLeaderboard])

  const filteredGlobal = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return globalEntries
    return globalEntries.filter((e) => {
      const code = extractStudentCode(e)
      return `${code} ${e.name || ''}`.toLowerCase().includes(q)
    })
  }, [globalEntries, search])

  const filteredQuizEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return quizEntries
    return quizEntries.filter((e) => {
      const code = extractStudentCode(e)
      return `${code} ${e.name || ''}`.toLowerCase().includes(q)
    })
  }, [quizEntries, search])

  function startEdit(rowKey, currentName) {
    setEditKey(rowKey)
    setEditName(currentName || '')
  }

  function cancelEdit() {
    setEditKey('')
    setEditName('')
  }

  async function saveEdit(event, rowKey, entry) {
    event.preventDefault()
    const trimmed = editName.trim()
    if (!trimmed) {
      setBanner({ type: 'error', text: 'User name cannot be empty.' })
      return
    }
    const code = extractStudentCode(entry)
    if (!code) {
      setBanner({ type: 'error', text: 'Cannot edit name: Unique ID not found for this entry.' })
      return
    }
    if (trimmed === String(entry.name || '').trim()) {
      cancelEdit()
      return
    }
    setBusyKey(rowKey)
    setBanner(null)
    try {
      await updateUserDetails(
        entry.uid || `code_${code}`,
        {
          studentCode: code,
          displayName: trimmed,
        },
        { ...currentUser, role: currentRole },
      )
      invalidateLeaderboardCache()
      setGlobalEntries((prev) =>
        prev.map((item) => (extractStudentCode(item) === code ? { ...item, name: trimmed } : item)),
      )
      setQuizEntries((prev) =>
        prev.map((item) => (extractStudentCode(item) === code ? { ...item, name: trimmed } : item)),
      )
      cancelEdit()
      setBanner({ type: 'success', text: `Name updated to "${trimmed}" & synced across leaderboards.` })
    } catch (error) {
      setBanner({ type: 'error', text: error?.message || 'Unable to update name.' })
    } finally {
      setBusyKey('')
    }
  }

  function handleExportCsv() {
    if (activeTab === 'global') {
      downloadCsv(
        `swadhyay-global-leaderboard-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Rank', 'Unique ID', 'Name', 'Total Score', 'Quizzes Attempted'],
        filteredGlobal.map((e, idx) => [
          e.rank || idx + 1,
          extractStudentCode(e),
          e.name || 'Student',
          e.score ?? 0,
          e.totalQuizzes ?? 0,
        ]),
      )
      return
    }
    downloadCsv(
      `swadhyay-quiz-leaderboard-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Rank', 'Unique ID', 'Name', 'Score', 'Time Taken'],
      filteredQuizEntries.map((e, idx) => [
        idx + 1,
        extractStudentCode(e),
        e.name || 'Student',
        e.score ?? 0,
        e.timeTakenStr || '',
      ]),
    )
  }

  return (
    <div className="users-manager">
      <section className="admin-page-head">
        <div>
          <h1>Leaderboard</h1>
          <p>View Global &amp; Quiz-wise rankings and update participant names across all leaderboards.</p>
        </div>
        <div className="cms-head-left">
          <div className="cms-filter-group" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'global'}
              className={activeTab === 'global' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
              onClick={() => setActiveTab('global')}
            >
              <Trophy size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Global Leaderboard ({globalEntries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'quiz'}
              className={activeTab === 'quiz' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
              onClick={() => setActiveTab('quiz')}
            >
              <ListOrdered size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Quiz-Wise Leaderboard
            </button>
          </div>
          <button type="button" className="admin-btn-secondary" onClick={handleExportCsv}>
            <Download size={15} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            className="admin-btn-secondary"
            onClick={() => (activeTab === 'global' ? loadGlobal() : loadQuizLeaderboard(selectedQuiz))}
          >
            <RefreshCw size={15} className={loading || loadingQuizLb ? 'spin-icon' : ''} />
            <span>Refresh</span>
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

      <section className="admin-card">
        <div className="cmt-toolbar">
          <label className="cmt-search-box">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search by Unique ID or participant name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>

          {activeTab === 'quiz' ? (
            <select
              className="cmt-filter-select"
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              style={{ maxWidth: 360 }}
            >
              {quizOptions.length === 0 ? (
                <option value="">No quizzes found</option>
              ) : (
                quizOptions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))
              )}
            </select>
          ) : null}
        </div>

        {activeTab === 'global' ? (
          loading ? (
            <p className="cms-muted">Loading global leaderboard…</p>
          ) : (
            <div className="cms-table-wrap">
              <table className="cms-table">
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>Rank</th>
                    <th style={{ width: 120 }}>Unique ID</th>
                    <th>Participant Name</th>
                    <th style={{ width: 120 }}>Total Score</th>
                    <th style={{ width: 140 }}>Quizzes Attempted</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGlobal.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="cms-muted">
                        No leaderboard entries found.
                      </td>
                    </tr>
                  ) : (
                    filteredGlobal.map((entry, idx) => {
                      const code = extractStudentCode(entry)
                      const rowKey = `g_${entry.uid || code || idx}`
                      return (
                        <tr key={rowKey}>
                          <td>
                            <strong>#{entry.rank || idx + 1}</strong>
                          </td>
                          <td>
                            {code ? (
                              <span
                                className="cms-badge is-published"
                                style={{ fontFamily: 'monospace', fontWeight: 800 }}
                              >
                                #{code}
                              </span>
                            ) : (
                              <span className="cms-muted">—</span>
                            )}
                          </td>
                          <td>
                            {editKey === rowKey ? (
                              <form
                                onSubmit={(e) => saveEdit(e, rowKey, entry)}
                                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                              >
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault()
                                      cancelEdit()
                                    }
                                  }}
                                  autoFocus
                                  disabled={busyKey === rowKey}
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: 6,
                                    border: '1px solid var(--accent, #2563eb)',
                                    background: 'var(--input-bg, #fff)',
                                    color: 'var(--text, inherit)',
                                    fontSize: '0.88rem',
                                    minWidth: 160,
                                  }}
                                />
                                <button
                                  type="submit"
                                  className="cmt-action-btn is-approve"
                                  title="Save Name"
                                  disabled={busyKey === rowKey}
                                >
                                  <Check size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="cmt-action-btn is-reject"
                                  title="Cancel"
                                  onClick={cancelEdit}
                                  disabled={busyKey === rowKey}
                                >
                                  <X size={14} />
                                </button>
                              </form>
                            ) : (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <strong>{entry.name || 'Student'}</strong>
                                {code ? (
                                  <button
                                    type="button"
                                    className="cmt-action-btn"
                                    title="Edit Name"
                                    onClick={() => startEdit(rowKey, entry.name)}
                                    style={{ width: 24, height: 24, borderRadius: 6 }}
                                  >
                                    <Edit3 size={12} />
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </td>
                          <td>
                            <strong>{entry.score ?? 0}</strong>
                          </td>
                          <td>{entry.totalQuizzes ?? 0}</td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          )
        ) : loadingQuizLb ? (
          <p className="cms-muted">Loading quiz leaderboard…</p>
        ) : (
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Rank</th>
                  <th style={{ width: 120 }}>Unique ID</th>
                  <th>Participant Name</th>
                  <th style={{ width: 120 }}>Score</th>
                  <th style={{ width: 120 }}>Time Taken</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuizEntries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="cms-muted">
                      No participants recorded for this quiz yet.
                    </td>
                  </tr>
                ) : (
                  filteredQuizEntries.map((entry, idx) => {
                    const code = extractStudentCode(entry)
                    const rowKey = `q_${entry.id || code || idx}`
                    return (
                      <tr key={rowKey}>
                        <td>
                          <strong>#{idx + 1}</strong>
                        </td>
                        <td>
                          {code ? (
                            <span
                              className="cms-badge is-published"
                              style={{ fontFamily: 'monospace', fontWeight: 800 }}
                            >
                              #{code}
                            </span>
                          ) : (
                            <span className="cms-muted">—</span>
                          )}
                        </td>
                        <td>
                          {editKey === rowKey ? (
                            <form
                              onSubmit={(e) => saveEdit(e, rowKey, entry)}
                              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                            >
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault()
                                    cancelEdit()
                                  }
                                }}
                                autoFocus
                                disabled={busyKey === rowKey}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: 6,
                                  border: '1px solid var(--accent, #2563eb)',
                                  background: 'var(--input-bg, #fff)',
                                  color: 'var(--text, inherit)',
                                  fontSize: '0.88rem',
                                  minWidth: 160,
                                }}
                              />
                              <button
                                type="submit"
                                className="cmt-action-btn is-approve"
                                title="Save Name"
                                disabled={busyKey === rowKey}
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="cmt-action-btn is-reject"
                                title="Cancel"
                                onClick={cancelEdit}
                                disabled={busyKey === rowKey}
                              >
                                <X size={14} />
                              </button>
                            </form>
                          ) : (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <strong>{entry.name || 'Student'}</strong>
                              {code ? (
                                <button
                                  type="button"
                                  className="cmt-action-btn"
                                  title="Edit Name"
                                  onClick={() => startEdit(rowKey, entry.name)}
                                  style={{ width: 24, height: 24, borderRadius: 6 }}
                                >
                                  <Edit3 size={12} />
                                </button>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td>
                          <strong>{entry.score ?? 0}</strong>
                        </td>
                        <td>{entry.timeTakenStr || '—'}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
