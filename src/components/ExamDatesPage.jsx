import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, ChevronLeft, ChevronRight, Clock, ExternalLink, FileText, Search, Star } from 'lucide-react'
import {
  getCachedExamCountdownRows,
  getCachedPublishedExamDates,
  subscribeExamCountdownRows,
  subscribePublishedExamDates,
} from '../services/examDatesService.js'
import WatchClockBadge from './WatchClockBadge.jsx'

const MONTHS_HI = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
]

const WEEKDAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार']
const WEEKDAYS_SHORT_HI = ['सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि', 'रवि']

function parseLocalDate(dateStr) {
  if (!dateStr) return null
  const m = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
}

function getTodayMidnight() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
}

function diffDaysFromToday(dateStr) {
  const target = parseLocalDate(dateStr)
  if (!target) return null
  const today = getTodayMidnight()
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function formatDateDisplay(dateStr) {
  const d = parseLocalDate(dateStr)
  if (!d) return 'घोषित होने वाली है'
  return formatDdMmYyyy(d)
}

function formatDdMmYyyy(date) {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yyyy = date.getFullYear()
  return `${dd}-${mm}-${yyyy}`
}

function toYmdKey(year, monthIdx, day) {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getNearestExamDiff(item) {
  const list =
    Array.isArray(item.examDates) && item.examDates.length > 0
      ? item.examDates
      : item.examDate
        ? [item.examDate]
        : []
  const diffs = list.map((d) => diffDaysFromToday(d)).filter((n) => n !== null)
  if (diffs.length === 0) return null
  const upcoming = diffs.filter((d) => d >= 0)
  return upcoming.length > 0 ? Math.min(...upcoming) : Math.max(...diffs)
}

function getExamStatus(item) {
  const startDiff = diffDaysFromToday(item.applyStartDate)
  const lastDiff = diffDaysFromToday(item.lastDate)
  const examDiff = getNearestExamDiff(item)

  if (lastDiff !== null && lastDiff >= 0 && lastDiff <= 5 && (startDiff === null || startDiff <= 0)) {
    return {
      key: 'closing',
      label: lastDiff === 0 ? '🔥 आज अंतिम दिन!' : `🟠 अंतिम ${lastDiff} दिन शेष`,
      tone: 'urgent',
    }
  }
  if (lastDiff !== null && lastDiff >= 0 && (startDiff === null || startDiff <= 0)) {
    return { key: 'open', label: '🟢 आवेदन चालू', tone: 'open' }
  }
  if (startDiff !== null && startDiff > 0) {
    return { key: 'upcoming', label: `🔵 ${startDiff} दिन में आवेदन शुरू`, tone: 'upcoming' }
  }
  if (examDiff !== null && examDiff >= 0) {
    return {
      key: 'upcoming',
      label: examDiff === 0 ? '🎯 आज परीक्षा' : `🎯 परीक्षा में शेष दिन : ${examDiff}`,
      tone: 'exam',
    }
  }
  return { key: 'closed', label: '⚪ आवेदन समाप्त', tone: 'closed' }
}

function getApplyProgressPercent(applyStartDate, lastDate) {
  const start = parseLocalDate(applyStartDate)
  const end = parseLocalDate(lastDate)
  if (!start || !end || end.getTime() <= start.getTime()) return null
  const today = getTodayMidnight()
  const total = end.getTime() - start.getTime()
  const elapsed = today.getTime() - start.getTime()
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)))
}

function ExamTodayDatetime() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const hours24 = now.getHours()
  const hours12 = hours24 % 12 || 12
  const timeStr = `${String(hours12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${hours24 >= 12 ? 'PM' : 'AM'}`
  return (
    <div className="exam-today-datetime">
      <span className="exam-today-date-val">{formatDdMmYyyy(now)}</span>
      <span className="exam-today-weekday">{WEEKDAYS_HI[now.getDay()]}</span>
      <span className="exam-today-time-val">{timeStr}</span>
    </div>
  )
}

export default function ExamDatesPage() {
  const [items, setItems] = useState(() => getCachedPublishedExamDates())
  const [countdownRows, setCountdownRows] = useState(() => getCachedExamCountdownRows())
  const [starredExamIds, setStarredExamIds] = useState(() => {
    try {
      const raw = localStorage.getItem('swadhyay_starred_countdown_exams')
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })
  const [loading, setLoading] = useState(() => getCachedPublishedExamDates().length === 0)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [showCalendar, setShowCalendar] = useState(false)
  const [selectedCalDate, setSelectedCalDate] = useState('')
  const calTouchStartRef = useRef(null)
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  useEffect(() => {
    const unsub = subscribePublishedExamDates(
      (list) => {
        setItems(list)
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )
    return () => unsub()
  }, [])

  useEffect(() => {
    const unsub = subscribeExamCountdownRows((rows) => {
      setCountdownRows(rows)
    })
    return () => unsub()
  }, [])

  const sortedCountdownRows = useMemo(() => {
    const starredSet = new Set(starredExamIds)
    return countdownRows
      .filter((row) => {
        const diff = diffDaysFromToday(row.examDate)
        return diff === null || diff >= 0
      })
      .sort((a, b) => {
        const aStar = starredSet.has(a.id) ? 0 : 1
        const bStar = starredSet.has(b.id) ? 0 : 1
        if (aStar !== bStar) return aStar - bStar
        return String(a.examDate || '').localeCompare(String(b.examDate || ''))
      })
  }, [countdownRows, starredExamIds])

  function toggleStarredExam(id) {
    setStarredExamIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem('swadhyay_starred_countdown_exams', JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const enriched = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        status: getExamStatus(item),
        startDiff: diffDaysFromToday(item.applyStartDate),
        lastDiff: diffDaysFromToday(item.lastDate),
        examDiff: getNearestExamDiff(item),
        progress: getApplyProgressPercent(item.applyStartDate, item.lastDate),
      })),
    [items],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enriched.filter((e) => {
      if (filter === 'open' && e.status.key !== 'open' && e.status.key !== 'closing') return false
      if (filter === 'closing' && e.status.key !== 'closing') return false
      if (filter === 'upcoming' && e.status.key !== 'upcoming') return false
      if (filter === 'closed' && e.status.key !== 'closed') return false
      if (!q) return true
      return (
        e.examName.toLowerCase().includes(q) ||
        e.organization.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      )
    })
  }, [enriched, filter, search])

  // Map YYYY-MM-DD -> array of exam events for calendar
  const calendarEventsMap = useMemo(() => {
    const map = new Map()
    const addEvt = (dateStr, type, examName, meta = null) => {
      const m = String(dateStr || '').trim().match(/^(\d{4}-\d{2}-\d{2})/)
      if (!m) return
      const key = m[1]
      if (!map.has(key)) map.set(key, [])
      const existing = map.get(key)
      if (existing.some((x) => x.type === type && x.examName === examName)) return
      existing.push({ type, examName, meta })
    }
    for (const row of countdownRows) {
      addEvt(row.examDate, 'exam', row.examName, { source: 'table' })
    }
    for (const item of items) {
      addEvt(item.applyStartDate, 'start', item.examName, item)
      addEvt(item.lastDate, 'last', item.examName, item)
    }
    return map
  }, [items, countdownRows])

  const calendarCells = useMemo(() => {
    // Monday-first week (0 = Mon ... 6 = Sun)
    const jsDay = new Date(calMonth.year, calMonth.month, 1).getDay()
    const firstDay = (jsDay + 6) % 7
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < firstDay; i += 1) {
      cells.push(null)
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(d)
    }
    return cells
  }, [calMonth])

  const todayDateObj = getTodayMidnight()
  const todayKey = toYmdKey(todayDateObj.getFullYear(), todayDateObj.getMonth(), todayDateObj.getDate())

  return (
    <div className="exam-timer-page">
      {/* Top Date / Day / Time (left) + Big Watch & Calendar (right) */}
      <section className="exam-today-banner">
        <ExamTodayDatetime />

        <div className="exam-today-right">
          <div className="exam-today-big-watch">
            <WatchClockBadge size={58} />
          </div>
          <button
            type="button"
            className={`exam-calendar-toggle-btn${showCalendar ? ' is-open' : ''}`}
            onClick={() => setShowCalendar((prev) => !prev)}
          >
            <Calendar size={15} />
            <span>{showCalendar ? 'कैलेंडर बंद करें' : 'कैलेंडर देखें'}</span>
          </button>
        </div>
      </section>

      {/* Expandable Monthly Calendar */}
      {showCalendar ? (
        <section
          className="exam-calendar-card"
          aria-label="मासिक कैलेंडर"
          onTouchStart={(e) => {
            const t = e.touches?.[0]
            if (t) calTouchStartRef.current = { x: t.clientX, y: t.clientY }
          }}
          onTouchEnd={(e) => {
            const start = calTouchStartRef.current
            calTouchStartRef.current = null
            const t = e.changedTouches?.[0]
            if (!start || !t) return
            const dx = t.clientX - start.x
            const dy = t.clientY - start.y
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              setSelectedCalDate('')
              if (dx < 0) {
                setCalMonth((prev) =>
                  prev.month === 11
                    ? { year: prev.year + 1, month: 0 }
                    : { year: prev.year, month: prev.month + 1 },
                )
              } else {
                setCalMonth((prev) =>
                  prev.month === 0
                    ? { year: prev.year - 1, month: 11 }
                    : { year: prev.year, month: prev.month - 1 },
                )
              }
            }
          }}
        >
          <div className="exam-calendar-head">
            <button
              type="button"
              className="exam-cal-nav-btn"
              aria-label="पिछला महीना"
              onClick={() =>
                setCalMonth((prev) =>
                  prev.month === 0
                    ? { year: prev.year - 1, month: 11 }
                    : { year: prev.year, month: prev.month - 1 },
                )
              }
            >
              <ChevronLeft size={16} />
            </button>
            <div className="exam-cal-title-group">
              <strong>
                {MONTHS_HI[calMonth.month]} {calMonth.year}
              </strong>
              <button
                type="button"
                className="exam-cal-today-btn"
                onClick={() => {
                  const d = new Date()
                  setCalMonth({ year: d.getFullYear(), month: d.getMonth() })
                }}
              >
                आज
              </button>
            </div>
            <button
              type="button"
              className="exam-cal-nav-btn"
              aria-label="अगला महीना"
              onClick={() =>
                setCalMonth((prev) =>
                  prev.month === 11
                    ? { year: prev.year + 1, month: 0 }
                    : { year: prev.year, month: prev.month + 1 },
                )
              }
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="exam-cal-grid">
            {WEEKDAYS_SHORT_HI.map((wd) => (
              <div key={wd} className="exam-cal-weekday">
                {wd}
              </div>
            ))}
            {calendarCells.map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} className="exam-cal-cell is-empty" />
              const key = toYmdKey(calMonth.year, calMonth.month, day)
              const evts = calendarEventsMap.get(key) || []
              const isToday = key === todayKey
              const hasVioletExam = evts.some((e) => e.type === 'exam')
              const isSelected = selectedCalDate === key
              const tooltip = evts
                .map(
                  (e) =>
                    `${e.type === 'start' ? 'आवेदन प्रारंभ' : e.type === 'last' ? 'अंतिम तिथि' : 'परीक्षा'}: ${e.examName}`,
                )
                .join(' | ')
              return (
                <div
                  key={key}
                  className={`exam-cal-cell${isToday ? ' is-today' : ''}${evts.length ? ' has-events' : ''}${hasVioletExam ? ' has-violet-exam' : ''}${isSelected ? ' is-selected' : ''}`}
                  title={tooltip || undefined}
                  role={evts.length ? 'button' : undefined}
                  tabIndex={evts.length ? 0 : undefined}
                  onClick={() => {
                    if (!evts.length) return
                    setSelectedCalDate((prev) => (prev === key ? '' : key))
                  }}
                  onKeyDown={(e) => {
                    if (!evts.length) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedCalDate((prev) => (prev === key ? '' : key))
                    }
                  }}
                >
                  <span>{day}</span>
                  {evts.length > 0 ? (
                    <div className="exam-cal-dots">
                      {evts.slice(0, 3).map((e, i) => (
                        <span key={i} className={`exam-cal-dot is-${e.type}`} />
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          {selectedCalDate && (calendarEventsMap.get(selectedCalDate) || []).length > 0 ? (
            <div className="exam-cal-selected-info" role="region" aria-label="चयनित तिथि परीक्षा जानकारी">
              <div className="exam-cal-selected-head">
                <strong>📅 {formatDateDisplay(selectedCalDate)}</strong>
                <button
                  type="button"
                  className="exam-cal-selected-close"
                  onClick={() => setSelectedCalDate('')}
                  aria-label="बंद करें"
                >
                  ✕
                </button>
              </div>
              <ul className="exam-cal-selected-list">
                {(calendarEventsMap.get(selectedCalDate) || []).map((ev, idx) => {
                  const typeLabel =
                    ev.type === 'start'
                      ? 'आवेदन प्रारंभ'
                      : ev.type === 'last'
                        ? 'अंतिम तिथि'
                        : 'परीक्षा तिथि'
                  const diff = diffDaysFromToday(selectedCalDate)
                  const diffBadge =
                    diff === null
                      ? ''
                      : diff > 0
                        ? `${diff} दिन शेष`
                        : diff === 0
                          ? 'आज'
                          : 'समाप्त'
                  return (
                    <li key={`${ev.type}_${ev.examName}_${idx}`} className="exam-cal-selected-item">
                      <span className={`exam-cal-dot is-${ev.type}`} />
                      <div className="exam-cal-selected-body">
                        <div className="exam-cal-selected-title">
                          <strong>{ev.examName}</strong>
                          {diffBadge ? (
                            <span className="exam-cal-selected-days">{diffBadge}</span>
                          ) : null}
                        </div>
                        <div className="exam-cal-selected-meta">
                          <span>{typeLabel}</span>
                          {ev.meta?.organization ? <span> · {ev.meta.organization}</span> : null}
                          {ev.meta?.examDateNote ? <span> · {ev.meta.examDateNote}</span> : null}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}

          <div className="exam-cal-legend">
            <span><i className="exam-cal-dot is-start" /> आवेदन प्रारंभ</span>
            <span><i className="exam-cal-dot is-last" /> अंतिम तिथि</span>
            <span><i className="exam-cal-dot is-exam" /> परीक्षा तिथि</span>
          </div>
        </section>
      ) : null}

      {/* Stylish 3-Column Exam Countdown Card Table (परीक्षा | दिनांक | शेष दिन) above Search Box */}
      {sortedCountdownRows.length > 0 ? (
        <section className="exam-countdown-card" aria-label="आगामी परीक्षा तालिका">
          <div className="exam-countdown-table-wrap">
            <table className="exam-countdown-table">
              <thead>
                <tr>
                  <th>परीक्षा</th>
                  <th>दिनांक</th>
                  <th>शेष दिन</th>
                </tr>
              </thead>
              <tbody>
                {sortedCountdownRows.map((row) => {
                  const isStarred = starredExamIds.includes(row.id)
                  const diff = diffDaysFromToday(row.examDate)
                  let daysText = '—'
                  let badgeClass = 'is-normal'
                  if (diff !== null) {
                    if (diff > 0) {
                      daysText = `${diff} दिन`
                      badgeClass = diff <= 7 ? 'is-urgent' : diff <= 30 ? 'is-soon' : 'is-normal'
                    } else if (diff === 0) {
                      daysText = 'आज'
                      badgeClass = 'is-today'
                    } else {
                      daysText = 'समाप्त'
                      badgeClass = 'is-past'
                    }
                  }
                  return (
                    <tr key={row.id} className={isStarred ? 'is-starred' : undefined}>
                      <td className="exam-countdown-name">
                        <div className="exam-countdown-name-wrap">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isStarred}
                            aria-label={`${row.examName} को स्टार करें`}
                            className={`exam-countdown-star-btn${isStarred ? ' is-starred' : ''}`}
                            onClick={() => toggleStarredExam(row.id)}
                            title={isStarred ? 'स्टार हटाएं' : 'सबसे ऊपर पिन करें'}
                          >
                            <Star
                              size={15}
                              fill={isStarred ? 'currentColor' : 'none'}
                            />
                          </button>
                          <span>{row.examName}</span>
                        </div>
                      </td>
                      <td className="exam-countdown-date">{formatDateDisplay(row.examDate)}</td>
                      <td className="exam-countdown-days">
                        <span className={`exam-countdown-pill ${badgeClass}`}>{daysText}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Compact Search Box + Filter Chips flowing right next to it */}
      <section className="exam-timer-controls">
        <div className="exam-timer-search-wrap">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="खोजें..."
            aria-label="परीक्षा खोजें"
          />
        </div>
        {[
          { id: 'all', label: 'सभी' },
          { id: 'open', label: 'आवेदन चालू' },
          { id: 'closing', label: 'अंतिम तिथि निकट' },
          { id: 'upcoming', label: 'आगामी' },
          { id: 'closed', label: 'पूर्ण / समाप्त' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`exam-timer-chip${filter === chip.id ? ' is-active' : ''}`}
            onClick={() => setFilter(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </section>

      {/* Cards Grid */}
      {loading ? (
        <div className="exam-timer-empty">⏳ परीक्षा तिथियाँ लोड हो रही हैं...</div>
      ) : filtered.length === 0 ? (
        <div className="exam-timer-empty">
          {items.length === 0
            ? '📅 अभी कोई परीक्षा तिथि उपलब्ध नहीं है।'
            : '🔍 आपकी खोज या फ़िल्टर से कोई परीक्षा नहीं मिली।'}
        </div>
      ) : (
        <div className="exam-timer-grid">
          {filtered.map((item) => {
            const isApplicationClosed = item.lastDiff !== null && item.lastDiff < 0

            const applyStartBox = (
              <div key="start" className="exam-date-box">
                <span className="exam-date-label">
                  <Calendar size={12} aria-hidden="true" /> आवेदन प्रारंभ
                </span>
                <strong className="exam-date-value">
                  {formatDateDisplay(item.applyStartDate)}
                </strong>
                {item.startDiff !== null && item.startDiff >= 0 ? (
                  <span className="exam-date-countdown">
                    {item.startDiff > 0 ? `${item.startDiff} दिन में शुरू` : 'आज से शुरू'}
                  </span>
                ) : null}
              </div>
            )

            const lastDateBox = (
              <div
                key="last"
                className={`exam-date-box${
                  item.lastDiff !== null && item.lastDiff >= 0 && item.lastDiff <= 5
                    ? ' is-urgent'
                    : ''
                }`}
              >
                <span className="exam-date-label">
                  <Clock size={12} aria-hidden="true" /> अंतिम तिथि
                </span>
                <strong className="exam-date-value">
                  {formatDateDisplay(item.lastDate)}
                </strong>
                {item.lastDiff !== null ? (
                  <span className="exam-date-countdown is-highlight">
                    {item.lastDiff > 0
                      ? `⏳ ${item.lastDiff} दिन शेष`
                      : item.lastDiff === 0
                        ? '🔥 आज अंतिम दिन!'
                        : 'समय समाप्त'}
                  </span>
                ) : null}
              </div>
            )

            const examDateBox = (
              <div key="exam" className="exam-date-box is-exam is-full">
                <span className="exam-date-label">🎯 परीक्षा तिथि</span>
                <strong className="exam-date-value">
                  {Array.isArray(item.examDates) && item.examDates.length > 0
                    ? item.examDates.map((d) => formatDateDisplay(d)).join(' , ')
                    : formatDateDisplay(item.examDate)}
                </strong>
                {item.examDiff === null && item.examDateNote ? (
                  <span className="exam-date-countdown">{item.examDateNote}</span>
                ) : item.examDiff === 0 ? (
                  <span className="exam-date-countdown">🎯 आज परीक्षा!</span>
                ) : null}
              </div>
            )

            return (
              <article key={item.id} className={`exam-timer-card is-${item.status.tone}`}>
                <div className="exam-timer-card-head">
                  <h2 className="exam-timer-card-title">{item.examName}</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {item.examDiff !== null && item.examDiff >= 0 && item.status.tone !== 'exam' ? (
                      <span className="exam-timer-status-badge is-exam">
                        {item.examDiff === 0
                          ? '🎯 आज परीक्षा'
                          : `🎯 परीक्षा में शेष दिन : ${item.examDiff}`}
                      </span>
                    ) : null}
                    <span className={`exam-timer-status-badge is-${item.status.tone}`}>
                      {item.status.label}
                    </span>
                  </div>
                </div>

                {(item.category || item.organization) && (
                  <div className="exam-timer-card-meta">
                    {item.category ? (
                      <span className="exam-timer-cat-badge">{item.category}</span>
                    ) : null}
                    {item.organization ? (
                      <span className="exam-timer-org">{item.organization}</span>
                    ) : null}
                  </div>
                )}

                {item.description ? (
                  <p className="exam-timer-card-desc">{item.description}</p>
                ) : null}

                <div className="exam-timer-dates-grid">
                  {isApplicationClosed
                    ? [examDateBox, applyStartBox, lastDateBox]
                    : [applyStartBox, lastDateBox, examDateBox]}
                </div>

                {!isApplicationClosed && item.progress !== null && (
                  <div className="exam-progress-wrap" aria-label="आवेदन समय प्रगति">
                    <div className="exam-progress-bar">
                      <div
                        className="exam-progress-fill"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    <span className="exam-progress-text">
                      आवेदन अवधि: {item.progress}% पूर्ण
                    </span>
                  </div>
                )}

                {(item.applyUrl || item.notificationUrl || item.pyqUrl) && (
                  <div className="exam-timer-card-actions">
                    <div className="exam-timer-left-actions">
                      {item.notificationUrl ? (
                        <a
                          href={item.notificationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="exam-timer-btn-secondary"
                        >
                          <FileText size={13} />
                          <span>Notification</span>
                        </a>
                      ) : null}
                      {item.pyqUrl ? (
                        <a
                          href={item.pyqUrl}
                          target={item.pyqUrl.startsWith('#') ? undefined : '_blank'}
                          rel={item.pyqUrl.startsWith('#') ? undefined : 'noopener noreferrer'}
                          className="exam-timer-btn-secondary"
                        >
                          <span>PYQ</span>
                        </a>
                      ) : null}
                    </div>
                    {item.applyUrl ? (
                      <a
                        href={item.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="exam-timer-btn-primary"
                      >
                        <span>
                          {isApplicationClosed ? 'आधिकारिक लिंक' : 'आवेदन / आधिकारिक लिंक'}
                        </span>
                        <ExternalLink size={13} />
                      </a>
                    ) : null}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
