import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  Globe,
  Link2,
  MessageSquare,
  RefreshCw,
  Search,
  Share2,
  Users,
} from 'lucide-react'
import { fetchAnalyticsSnapshot } from '../services/analyticsService.js'
import { downloadCsv } from '../utils/csvExport.js'

const PRESET_OPTIONS = [
  { value: 'now', label: 'Now' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '3m', label: 'Last 3 months' },
  { value: '6m', label: 'Last 6 months' },
  { value: '12m', label: 'Last 12 months' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range...' },
]

const PIE_COLORS = ['#06b6d4', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#10b981']

// Dark chart tooltip
function DarkTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="blg-tooltip">
        <p className="blg-tooltip-label">{label}</p>
        {payload.map((entry, index) => (
          <p key={`tooltip-${index}`} style={{ color: entry.color || '#22d3ee' }}>
            {entry.name}: <strong>{entry.value}</strong>
          </p>
        ))}
      </div>
    )
  }
  return null
}

const CHANNEL_TONES = {
  Direct: { bg: 'rgba(148, 163, 184, 0.14)', color: '#cbd5e1', bar: '#94a3b8' },
  'Organic Search': { bg: 'rgba(16, 185, 129, 0.16)', color: '#34d399', bar: '#10b981' },
  'Social & Messaging': { bg: 'rgba(59, 130, 246, 0.16)', color: '#60a5fa', bar: '#3b82f6' },
  'Campaign / UTM': { bg: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24', bar: '#f59e0b' },
  'External Referral': { bg: 'rgba(139, 92, 246, 0.16)', color: '#a78bfa', bar: '#8b5cf6' },
}

function formatTrafficDateTime(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '—'
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`
}

function formatSecShort(sec) {
  const s = Number(sec || 0)
  if (!s) return '—'
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  return rem ? `${m}m ${rem}s` : `${m}m`
}

export default function AnalyticsManager() {
  const [preset, setPreset] = useState('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [refChannelFilter, setRefChannelFilter] = useState('all')
  const [refSearch, setRefSearch] = useState('')
  const [expandedReferrer, setExpandedReferrer] = useState('')
  const [queryTypeFilter, setQueryTypeFilter] = useState('all')
  const [querySearch, setQuerySearch] = useState('')
  const [urlSearch, setUrlSearch] = useState('')
  const [copiedUrl, setCopiedUrl] = useState('')
  const dropdownRef = useRef(null)

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    setErrorMsg('')
    try {
      const snapshot = await fetchAnalyticsSnapshot({ preset, customStart, customEnd })
      setData(snapshot)
    } catch (error) {
      setErrorMsg(error?.message || 'Unable to load analytics.')
    } finally {
      setLoading(false)
    }
  }, [preset, customStart, customEnd])

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAnalytics()
    }, 0)
    return () => clearTimeout(id)
  }, [loadAnalytics])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function handleExportCsv() {
    if (!data) return
    if ((preset === 'today' || preset === 'yesterday') && data.hourlySeries?.length) {
      downloadCsv(
        `swadhyay-analytics-${preset}-hourly-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Hour', 'Visitors', 'Views', 'Quiz Attempts', 'PDF Views', 'PDF Downloads'],
        data.hourlySeries.map((r) => [
          r.label,
          r.visitors,
          r.views,
          r.quizAttempts,
          r.pdfViews,
          r.pdfDownloads,
        ]),
      )
      return
    }
    downloadCsv(
      `swadhyay-analytics-${preset}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Views', 'Quiz Attempts', 'PDF Views', 'PDF Downloads'],
      (data.dailySeries || []).map((r) => [
        r.date,
        r.views,
        r.quizAttempts,
        r.pdfViews,
        r.pdfDownloads,
      ]),
    )
  }

  const currentPresetLabel =
    PRESET_OPTIONS.find((opt) => opt.value === preset)?.label || 'Select period'

  const topCounters = data?.topCounters || {
    allTime: 0,
    today: 0,
    yesterday: 0,
    thisMonth: 0,
    lastMonth: 0,
  }

  const latestPost = data?.latestPost || null
  const postsList = data?.postsList || []
  const pagesList = data?.pagesList || []
  const quizzesList = data?.quizzesList || []
  const dailySeries = data?.dailySeries || []
  const hourlySeries = data?.hourlySeries || []
  const isHourlyPreset = preset === 'today' || preset === 'yesterday'
  const periodViews = data?.periodTotalViews ?? (data?.overview?.totalPageViews || 0)
  const commentsCount = data?.overview?.totalComments ?? 0

  const ov = data?.overview || {}
  const qz = data?.quiz || {}

  return (
    <div className="blg-analytics-root">
      {/* 1. Top blogger-style counter strip */}
      <div className="blg-top-counter-bar">
        <div className="blg-counter-item">
          <span className="blg-counter-label">All time</span>
          <span className="blg-counter-val">{topCounters.allTime.toLocaleString('en-IN')}</span>
          <Eye size={15} className="blg-eye-icon" />
        </div>
        <div className="blg-counter-sep" />
        <div className="blg-counter-item">
          <span className="blg-counter-label">Today</span>
          <span className="blg-counter-val">{topCounters.today.toLocaleString('en-IN')}</span>
          <Eye size={15} className="blg-eye-icon" />
        </div>
        <div className="blg-counter-sep" />
        <div className="blg-counter-item">
          <span className="blg-counter-label">Yesterday</span>
          <span className="blg-counter-val">{topCounters.yesterday.toLocaleString('en-IN')}</span>
          <Eye size={15} className="blg-eye-icon" />
        </div>
        <div className="blg-counter-sep" />
        <div className="blg-counter-item">
          <span className="blg-counter-label">This month</span>
          <span className="blg-counter-val">{topCounters.thisMonth.toLocaleString('en-IN')}</span>
          <Eye size={15} className="blg-eye-icon" />
        </div>
        <div className="blg-counter-sep" />
        <div className="blg-counter-item">
          <span className="blg-counter-label">Last month</span>
          <span className="blg-counter-val">{topCounters.lastMonth.toLocaleString('en-IN')}</span>
          <Eye size={15} className="blg-eye-icon" />
        </div>
      </div>

      {/* 2. Secondary action row (Refresh on left, Period dropdown on right) */}
      <div className="blg-action-bar">
        <button
          type="button"
          className="blg-refresh-btn"
          onClick={loadAnalytics}
          title="Refresh statistics"
          aria-label="Refresh"
        >
          <RefreshCw size={17} className={loading ? 'blg-spin' : ''} />
        </button>

        <div className="blg-dropdown-container" ref={dropdownRef}>
          <button
            type="button"
            className="blg-dropdown-trigger"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
          >
            <span>{currentPresetLabel}</span>
            <ChevronDown size={14} className={dropdownOpen ? 'blg-rotated' : ''} />
          </button>

          {dropdownOpen && (
            <div className="blg-dropdown-menu">
              {PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`blg-dropdown-item ${preset === opt.value ? 'is-active' : ''}`}
                  onClick={() => {
                    setPreset(opt.value)
                    setDropdownOpen(false)
                  }}
                >
                  <span>{opt.label}</span>
                  {preset === opt.value && <Check size={14} className="blg-check-icon" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="blg-custom-range-bar">
          <span className="blg-range-label">From:</span>
          <input
            type="date"
            className="blg-date-input"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
          />
          <span className="blg-range-label">To:</span>
          <input
            type="date"
            className="blg-date-input"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
          />
          <button type="button" className="blg-apply-btn" onClick={loadAnalytics}>
            Apply
          </button>
        </div>
      )}

      {errorMsg ? (
        <div className="admin-alert" role="alert" style={{ margin: '12px 0' }}>
          {errorMsg}
        </div>
      ) : null}

      {/* 3. Card: Latest Post / Quiz */}
      <div className="blg-card">
        <div className="blg-card-title">
          {latestPost?.kind ? `Latest ${latestPost.kind}` : 'Latest Post'}
        </div>

        {latestPost ? (
          <>
            <div className="blg-post-hero">
              <div className="blg-rank-box">1</div>
              <div className="blg-post-meta">
                <div className="blg-post-headline">{latestPost.title}</div>
                <div className="blg-post-byline">
                  by {latestPost.author} on {latestPost.date}
                </div>
              </div>
            </div>

            <div className="blg-views-subhead">Views</div>

            <div className="blg-chart-container">
              <ResponsiveContainer width="100%" height={170}>
                <LineChart
                  data={latestPost.dailySeries}
                  margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="0"
                    horizontal={true}
                    vertical={false}
                    stroke="rgba(255, 255, 255, 0.08)"
                  />
                  <XAxis
                    dataKey="date"
                    fontSize={11}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    fontSize={11}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<DarkTooltip />} />
                  <Line
                    type="linear"
                    dataKey="views"
                    name="Views"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: '#22d3ee', stroke: '#22d3ee' }}
                    activeDot={{ r: 5, fill: '#22d3ee' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="blg-empty-note">No posts published yet.</div>
        )}
      </div>

      {/* 4. Card: Swadhyay Overall Site Analytics */}
      <div className="blg-card">
        <div className="blg-card-header-row">
          <div>
            <div className="blg-card-title" style={{ marginBottom: 2 }}>
              Swadhyay
            </div>
            <div className="blg-views-subhead" style={{ marginTop: 0 }}>
              {preset === 'today'
                ? 'Visitors per Hour (Today)'
                : preset === 'yesterday'
                  ? 'Visitors per Hour (Yesterday)'
                  : 'Views'}
            </div>
          </div>
        </div>

        <div className="blg-swadhyay-body">
          <div className="blg-swadhyay-chart">
            <ResponsiveContainer width="100%" height={210}>
              {isHourlyPreset ? (
                <BarChart
                  data={hourlySeries}
                  margin={{ top: 10, right: 15, left: -20, bottom: 5 }}
                >
                  <CartesianGrid
                    strokeDasharray="0"
                    horizontal={true}
                    vertical={false}
                    stroke="rgba(255, 255, 255, 0.08)"
                  />
                  <XAxis
                    dataKey="label"
                    fontSize={10}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    fontSize={11}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    content={<DarkTooltip />}
                    cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
                  />
                  <Bar
                    dataKey="visitors"
                    name="Visitors"
                    fill="#22d3ee"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={22}
                  />
                </BarChart>
              ) : (
                <LineChart
                  data={dailySeries}
                  margin={{ top: 10, right: 15, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="0"
                    horizontal={true}
                    vertical={false}
                    stroke="rgba(255, 255, 255, 0.08)"
                  />
                  <XAxis
                    dataKey="date"
                    fontSize={11}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    fontSize={11}
                    stroke="#6b7280"
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<DarkTooltip />} />
                  <Line
                    type="linear"
                    dataKey="views"
                    name="Views"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: '#22d3ee', stroke: '#22d3ee' }}
                    activeDot={{ r: 5, fill: '#22d3ee' }}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="blg-swadhyay-stats">
            {isHourlyPreset && (
              <div
                className="blg-stat-display"
                title={preset === 'yesterday' ? 'Unique Visitors Yesterday' : 'Unique Visitors Today'}
              >
                <span className="blg-stat-num">{(ov.totalVisitors ?? 0).toLocaleString('en-IN')}</span>
                <Users size={20} className="blg-stat-icon" />
              </div>
            )}
            <div className="blg-stat-display" title="Views">
              <span className="blg-stat-num">{periodViews.toLocaleString('en-IN')}</span>
              <Eye size={22} className="blg-stat-icon" />
            </div>
            <div className="blg-stat-display" title="Comments">
              <span className="blg-stat-num">{commentsCount.toLocaleString('en-IN')}</span>
              <MessageSquare size={20} className="blg-stat-icon" />
            </div>
          </div>
        </div>

        <div className="blg-card-footer">
          <button
            type="button"
            className="blg-more-link"
            onClick={() => setShowMore((prev) => !prev)}
          >
            {showMore ? 'HIDE DETAILED DETAILS ▲' : 'MORE ABOUT THIS BLOG'}
          </button>
        </div>
      </div>

      {/* 6. Extended Section: "and some other required details" */}
      {showMore && (
        <div className="blg-extended-section">
          {/* Action Row for CSV export */}
          <div className="blg-extended-head">
            <div>
              <h3>Detailed Swadhyay Platform Analytics</h3>
              <p>Quizzes, Document Downloads, Audience Retention &amp; Category Engagement</p>
            </div>
            <button type="button" className="admin-btn-secondary" onClick={handleExportCsv}>
              <Download size={15} />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Quick Metrics Grid */}
          <div className="cmt-stats-grid" style={{ marginBottom: 16 }}>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-total">
                <Users size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">Unique Tracked Visitors</span>
                <strong className="cmt-stat-value">{ov.totalVisitors ?? 0}</strong>
              </div>
            </div>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-published">
                <Eye size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">Page Views in Period</span>
                <strong className="cmt-stat-value">{ov.totalPageViews ?? 0}</strong>
              </div>
            </div>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-total">
                <Users size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">DAU / MAU</span>
                <strong className="cmt-stat-value">
                  {ov.dau ?? 0} / {ov.mau ?? 0}
                </strong>
              </div>
            </div>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-pending">
                <ClipboardList size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">Total Quiz Attempts</span>
                <strong className="cmt-stat-value">{ov.totalQuizAttempts ?? 0}</strong>
              </div>
            </div>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-published">
                <FileDown size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">PDF Views / Downloads</span>
                <strong className="cmt-stat-value">
                  {ov.totalPdfViews ?? 0} / {ov.totalPdfDownloads ?? 0}
                </strong>
              </div>
            </div>
            <div className="cmt-stat-card">
              <span className="cmt-stat-icon is-total">
                <BookOpen size={18} />
              </span>
              <div>
                <span className="cmt-stat-label">Article / Content Views</span>
                <strong className="cmt-stat-value">{ov.totalContentViews ?? 0}</strong>
              </div>
            </div>
          </div>

          {/* Traffic Acquisition, Referrers, Referring URLs & Search Queries (Detailed) */}
          {(() => {
            const tov = data?.trafficOverview || {}
            const channels = data?.trafficChannels || []
            const allReferrers = data?.topReferrers || []
            const allQueries = data?.topSearchQueries || []
            const allUrls = data?.topReferringUrls || []

            const refSearchLower = refSearch.trim().toLowerCase()
            const filteredReferrers = allReferrers.filter((item) => {
              if (refChannelFilter !== 'all' && item.channel !== refChannelFilter) return false
              if (!refSearchLower) return true
              return (
                String(item.name || '').toLowerCase().includes(refSearchLower) ||
                String(item.channel || '').toLowerCase().includes(refSearchLower) ||
                String(item.topLandingPage || '').toLowerCase().includes(refSearchLower)
              )
            })

            const querySearchLower = querySearch.trim().toLowerCase()
            const filteredQueries = allQueries.filter((sq) => {
              if (queryTypeFilter !== 'all' && sq.type !== queryTypeFilter) return false
              if (!querySearchLower) return true
              return (
                String(sq.query || '').toLowerCase().includes(querySearchLower) ||
                String(sq.source || '').toLowerCase().includes(querySearchLower)
              )
            })

            const urlSearchLower = urlSearch.trim().toLowerCase()
            const filteredUrls = allUrls.filter((ru) => {
              if (!urlSearchLower) return true
              return (
                String(ru.url || '').toLowerCase().includes(urlSearchLower) ||
                String(ru.domain || '').toLowerCase().includes(urlSearchLower) ||
                String(ru.topLandingPage || '').toLowerCase().includes(urlSearchLower)
              )
            })

            const handleExportReferrers = () => {
              downloadCsv(
                `swadhyay-referrers-${preset}-${new Date().toISOString().slice(0, 10)}.csv`,
                [
                  'Source / Domain',
                  'Channel',
                  'Visits',
                  'Share %',
                  'Unique Visitors',
                  'Sessions',
                  'Page Views',
                  'Content Views',
                  'Quiz Attempts',
                  'PDF Actions',
                  'Avg Time (s)',
                  'Top Landing Page',
                  'Last Seen',
                ],
                filteredReferrers.map((r) => [
                  r.name,
                  r.channel,
                  r.count,
                  `${r.pct}%`,
                  r.uniqueVisitors ?? 0,
                  r.sessions ?? 0,
                  r.pageViews ?? 0,
                  r.contentViews ?? 0,
                  r.quizAttempts ?? 0,
                  r.pdfActions ?? 0,
                  r.avgDurationSec ?? 0,
                  r.topLandingPage || '',
                  formatTrafficDateTime(r.lastSeenMs),
                ]),
              )
            }

            const handleCopyUrl = async (urlText) => {
              try {
                await navigator.clipboard.writeText(urlText)
                setCopiedUrl(urlText)
                setTimeout(() => setCopiedUrl((prev) => (prev === urlText ? '' : prev)), 1600)
              } catch {
                /* ignore clipboard errors */
              }
            }

            return (
              <div className="trf-intelligence-wrap">
                {/* Summary Strip */}
                <div className="trf-kpi-strip">
                  <div className="trf-kpi-card">
                    <span className="trf-kpi-icon is-blue">
                      <Compass size={17} />
                    </span>
                    <div>
                      <span className="trf-kpi-label">Total Source Visits</span>
                      <strong className="trf-kpi-val">{tov.totalVisits ?? 0}</strong>
                      <span className="trf-kpi-sub">{tov.uniqueVisitors ?? 0} unique visitors</span>
                    </div>
                  </div>
                  <div className="trf-kpi-card">
                    <span className="trf-kpi-icon is-slate">
                      <Globe size={17} />
                    </span>
                    <div>
                      <span className="trf-kpi-label">Direct vs External</span>
                      <strong className="trf-kpi-val">
                        {tov.directPct ?? 0}% / {tov.externalPct ?? 0}%
                      </strong>
                      <span className="trf-kpi-sub">
                        {tov.directVisits ?? 0} Direct · {tov.externalVisits ?? 0} External
                      </span>
                    </div>
                  </div>
                  <div className="trf-kpi-card">
                    <span className="trf-kpi-icon is-emerald">
                      <Search size={17} />
                    </span>
                    <div>
                      <span className="trf-kpi-label">Organic Search</span>
                      <strong className="trf-kpi-val">{tov.searchEngineVisits ?? 0}</strong>
                      <span className="trf-kpi-sub">Google, Bing, AI Search</span>
                    </div>
                  </div>
                  <div className="trf-kpi-card">
                    <span className="trf-kpi-icon is-violet">
                      <Share2 size={17} />
                    </span>
                    <div>
                      <span className="trf-kpi-label">Social &amp; Messaging</span>
                      <strong className="trf-kpi-val">{tov.socialVisits ?? 0}</strong>
                      <span className="trf-kpi-sub">WhatsApp, Telegram, YouTube</span>
                    </div>
                  </div>
                  <div className="trf-kpi-card">
                    <span className="trf-kpi-icon is-amber">
                      <Link2 size={17} />
                    </span>
                    <div>
                      <span className="trf-kpi-label">Keywords &amp; Ref URLs</span>
                      <strong className="trf-kpi-val">
                        {tov.uniqueSearchTerms ?? 0} / {tov.uniqueReferringUrls ?? 0}
                      </strong>
                      <span className="trf-kpi-sub">{tov.totalSearchQueries ?? 0} total searches</span>
                    </div>
                  </div>
                </div>

                {/* Channel Breakdown */}
                {channels.length > 0 && (
                  <section className="admin-card" style={{ marginBottom: 16 }}>
                    <div className="cms-card-head">
                      <div>
                        <h2>Traffic Channels Breakdown (ट्रैफिक चैनल विश्लेषण)</h2>
                        <p className="cms-subtext">
                          Acquisition channels with engagement depth (unique visitors, sessions, quiz/PDF actions &amp; top landing page)
                        </p>
                      </div>
                    </div>
                    <div className="cms-table-wrap">
                      <table className="cms-table">
                        <thead>
                          <tr>
                            <th>Channel</th>
                            <th style={{ minWidth: 180 }}>Visits &amp; Share</th>
                            <th>Unique Visitors</th>
                            <th>Sessions</th>
                            <th>Quiz / PDF</th>
                            <th>Avg Time</th>
                            <th>Top Landing Page</th>
                          </tr>
                        </thead>
                        <tbody>
                          {channels.map((ch) => {
                            const tone = CHANNEL_TONES[ch.channel] || CHANNEL_TONES['External Referral']
                            return (
                              <tr key={ch.channel}>
                                <td>
                                  <span
                                    className="trf-channel-badge"
                                    style={{ background: tone.bg, color: tone.color }}
                                  >
                                    {ch.channel}
                                  </span>
                                </td>
                                <td>
                                  <div className="trf-bar-cell">
                                    <div className="trf-bar-head">
                                      <strong>{ch.visits}</strong>
                                      <span>{ch.pct}%</span>
                                    </div>
                                    <div className="trf-bar-track">
                                      <div
                                        className="trf-bar-fill"
                                        style={{ width: `${Math.max(ch.pct, 2)}%`, background: tone.bar }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                <td>{ch.uniqueVisitors}</td>
                                <td>{ch.sessions}</td>
                                <td>
                                  <span className="trf-muted-inline">
                                    {ch.quizAttempts}Q · {ch.pdfActions}P
                                  </span>
                                </td>
                                <td>{formatSecShort(ch.avgDurationSec)}</td>
                                <td className="trf-landing-cell" title={ch.topLandingPage}>
                                  {ch.topLandingPage}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Top Referrers (Detailed + Expandable Drill-down) */}
                <section className="admin-card" style={{ marginBottom: 16 }}>
                  <div className="cms-card-head trf-card-head-wrap">
                    <div>
                      <h2>Top Referrers (यूज़र कहाँ से आया — विस्तृत रिपोर्ट)</h2>
                      <p className="cms-subtext">
                        Click any row to inspect top landing pages, page vs content views, and exact referring URLs
                      </p>
                    </div>
                    <div className="trf-toolbar">
                      <input
                        type="search"
                        className="trf-search-input"
                        value={refSearch}
                        onChange={(e) => setRefSearch(e.target.value)}
                        placeholder="Filter source or landing page..."
                      />
                      <button type="button" className="admin-btn-secondary" onClick={handleExportReferrers}>
                        <Download size={14} />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>

                  <div className="trf-filter-pills">
                    {['all', 'Direct', 'Organic Search', 'Social & Messaging', 'Campaign / UTM', 'External Referral'].map(
                      (chName) => (
                        <button
                          key={chName}
                          type="button"
                          className={`trf-filter-pill ${refChannelFilter === chName ? 'is-active' : ''}`}
                          onClick={() => setRefChannelFilter(chName)}
                        >
                          {chName === 'all' ? `All (${allReferrers.length})` : chName}
                        </button>
                      ),
                    )}
                  </div>

                  {!filteredReferrers.length ? (
                    <p className="cms-muted">
                      No matching referrer data recorded for this filter/period.
                    </p>
                  ) : (
                    <div className="cms-table-wrap">
                      <table className="cms-table">
                        <thead>
                          <tr>
                            <th>Source / Domain</th>
                            <th>Channel</th>
                            <th style={{ minWidth: 160 }}>Visits &amp; Share</th>
                            <th>Visitors</th>
                            <th>Sessions</th>
                            <th>Engagement</th>
                            <th>Top Landing Page</th>
                            <th>Last Seen</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredReferrers.map((refItem) => {
                            const tone = CHANNEL_TONES[refItem.channel] || CHANNEL_TONES['External Referral']
                            const isExpanded = expandedReferrer === refItem.name
                            return (
                              <Fragment key={refItem.name}>
                                <tr
                                  className={`trf-expandable-row ${isExpanded ? 'is-expanded' : ''}`}
                                  onClick={() =>
                                    setExpandedReferrer((prev) => (prev === refItem.name ? '' : refItem.name))
                                  }
                                >
                                  <td>
                                    <div className="trf-source-cell">
                                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                      <strong>{refItem.name}</strong>
                                    </div>
                                  </td>
                                  <td>
                                    <span
                                      className="trf-channel-badge"
                                      style={{ background: tone.bg, color: tone.color }}
                                    >
                                      {refItem.channel}
                                    </span>
                                  </td>
                                  <td>
                                    <div className="trf-bar-cell">
                                      <div className="trf-bar-head">
                                        <strong>{refItem.count}</strong>
                                        <span>{refItem.pct}%</span>
                                      </div>
                                      <div className="trf-bar-track">
                                        <div
                                          className="trf-bar-fill"
                                          style={{ width: `${Math.max(refItem.pct, 2)}%`, background: tone.bar }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td>{refItem.uniqueVisitors ?? 0}</td>
                                  <td>{refItem.sessions ?? 0}</td>
                                  <td>
                                    <span className="trf-muted-inline">
                                      {refItem.quizAttempts ?? 0}Q · {refItem.pdfActions ?? 0}P ·{' '}
                                      {formatSecShort(refItem.avgDurationSec)}
                                    </span>
                                  </td>
                                  <td className="trf-landing-cell" title={refItem.topLandingPage}>
                                    {refItem.topLandingPage || '—'}
                                  </td>
                                  <td className="trf-date-cell">{formatTrafficDateTime(refItem.lastSeenMs)}</td>
                                </tr>
                                {isExpanded && (
                                  <tr key={`${refItem.name}-detail`} className="trf-detail-row">
                                    <td colSpan={8}>
                                      <div className="trf-detail-drawer">
                                        <div className="trf-detail-col">
                                          <h4>Traffic Mix</h4>
                                          <div className="trf-detail-stats">
                                            <span>Page Views: <strong>{refItem.pageViews ?? 0}</strong></span>
                                            <span>Content Views: <strong>{refItem.contentViews ?? 0}</strong></span>
                                            <span>Quiz Attempts: <strong>{refItem.quizAttempts ?? 0}</strong></span>
                                            <span>PDF Views/DL: <strong>{refItem.pdfActions ?? 0}</strong></span>
                                            <span>Avg Read Time: <strong>{formatSecShort(refItem.avgDurationSec)}</strong></span>
                                          </div>
                                        </div>
                                        <div className="trf-detail-col">
                                          <h4>Top Landing Pages from {refItem.name}</h4>
                                          {refItem.topLandingPages?.length ? (
                                            <ul className="trf-detail-list">
                                              {refItem.topLandingPages.map((lp, i) => (
                                                <li key={`${lp.title}-${i}`}>
                                                  <span>{lp.title}</span>
                                                  <strong>{lp.count}</strong>
                                                </li>
                                              ))}
                                            </ul>
                                          ) : (
                                            <p className="cms-muted">No landing page details.</p>
                                          )}
                                        </div>
                                        <div className="trf-detail-col">
                                          <h4>Exact Referring URLs</h4>
                                          {refItem.referringUrls?.length ? (
                                            <ul className="trf-detail-list">
                                              {refItem.referringUrls.map((u, i) => (
                                                <li key={`${u.url}-${i}`}>
                                                  <span className="trf-url-truncate" title={u.url}>{u.url}</span>
                                                  <strong>{u.count}</strong>
                                                </li>
                                              ))}
                                            </ul>
                                          ) : (
                                            <p className="cms-muted">Direct / no external URL header.</p>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Search Queries & Top Referring URLs */}
                <div className="anl-charts-grid" style={{ marginBottom: 16 }}>
                  <section className="admin-card">
                    <div className="cms-card-head trf-card-head-wrap">
                      <div>
                        <h2>Search Queries (यूज़र ने क्या सर्च किया)</h2>
                        <p className="cms-subtext">
                          Keywords from Swadhyay site search, search engines &amp; UTM terms
                        </p>
                      </div>
                      <input
                        type="search"
                        className="trf-search-input"
                        value={querySearch}
                        onChange={(e) => setQuerySearch(e.target.value)}
                        placeholder="Filter keyword..."
                      />
                    </div>
                    <div className="trf-filter-pills">
                      {['all', 'Site Search', 'External / UTM'].map((qt) => (
                        <button
                          key={qt}
                          type="button"
                          className={`trf-filter-pill ${queryTypeFilter === qt ? 'is-active' : ''}`}
                          onClick={() => setQueryTypeFilter(qt)}
                        >
                          {qt === 'all' ? `All (${allQueries.length})` : qt}
                        </button>
                      ))}
                    </div>
                    {!filteredQueries.length ? (
                      <div className="trf-empty-box">
                        <p className="cms-muted" style={{ margin: 0 }}>
                          No search keywords recorded yet for this period.
                        </p>
                        <small>
                          Site search bar queries (3+ chars), search engine query params (<code>?q=</code>), and UTM{' '}
                          <code>utm_term</code> links appear here automatically.
                        </small>
                      </div>
                    ) : (
                      <div className="cms-table-wrap">
                        <table className="cms-table">
                          <thead>
                            <tr>
                              <th>Search Query</th>
                              <th>Source</th>
                              <th>Searches</th>
                              <th>Users</th>
                              <th>Last Searched</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredQueries.map((sq, idx) => (
                              <tr key={`${sq.query}_${sq.source}_${idx}`}>
                                <td>
                                  <strong>{sq.query}</strong>
                                </td>
                                <td>
                                  <span className="trf-source-pill">{sq.source}</span>
                                </td>
                                <td>
                                  <strong>{sq.count}</strong>
                                </td>
                                <td>{sq.uniqueUsers ?? 0}</td>
                                <td className="trf-date-cell">{formatTrafficDateTime(sq.lastSearchedMs)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className="admin-card">
                    <div className="cms-card-head trf-card-head-wrap">
                      <div>
                        <h2>Top Referring URLs (पूरा लिंक जहाँ से यूज़र आया)</h2>
                        <p className="cms-subtext">
                          Exact external URLs, UTM parameters &amp; landing pages on Swadhyay
                        </p>
                      </div>
                      <input
                        type="search"
                        className="trf-search-input"
                        value={urlSearch}
                        onChange={(e) => setUrlSearch(e.target.value)}
                        placeholder="Filter URL, source or page..."
                      />
                    </div>
                    {!filteredUrls.length ? (
                      <p className="cms-muted">No external referring URLs recorded yet for this period.</p>
                    ) : (
                      <div className="cms-table-wrap">
                        <table className="cms-table">
                          <thead>
                            <tr>
                              <th>Referring URL</th>
                              <th>Source</th>
                              <th>Visits</th>
                              <th>Visitors</th>
                              <th>Landing Page</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredUrls.map((ru) => (
                              <tr key={ru.url}>
                                <td style={{ maxWidth: 320 }}>
                                  <div className="trf-url-cell">
                                    <span className="trf-url-text" title={ru.url}>
                                      {ru.url}
                                    </span>
                                    <div className="trf-url-actions">
                                      {ru.url.startsWith('http') && (
                                        <a
                                          href={ru.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="trf-icon-btn"
                                          title="Open referring URL"
                                        >
                                          <ExternalLink size={12} />
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        className="trf-icon-btn"
                                        title="Copy URL"
                                        onClick={() => handleCopyUrl(ru.url)}
                                      >
                                        {copiedUrl === ru.url ? <Check size={12} /> : <Copy size={12} />}
                                      </button>
                                    </div>
                                  </div>
                                  {(ru.utmCampaign || ru.utmMedium) && (
                                    <div className="trf-utm-tags">
                                      {ru.utmMedium && <span>medium: {ru.utmMedium}</span>}
                                      {ru.utmCampaign && <span>campaign: {ru.utmCampaign}</span>}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <span className="trf-source-pill">{ru.domain}</span>
                                </td>
                                <td>
                                  <strong>{ru.count}</strong>{' '}
                                  <span className="trf-muted-inline">({ru.pct ?? 0}%)</span>
                                </td>
                                <td>{ru.uniqueVisitors ?? 0}</td>
                                <td className="trf-landing-cell" title={ru.topLandingPage}>
                                  {ru.topLandingPage || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            )
          })()}

          {/* Additional Visual Charts */}
          <div className="anl-charts-grid" style={{ marginBottom: 16 }}>
            <section className="admin-card">
              <div className="cms-card-head">
                <div>
                  <h2>Quiz Performance Overview</h2>
                  <p className="cms-subtext">
                    Participants: {qz.uniqueParticipants ?? 0} · Avg Score: {qz.avgScore ?? 0}%
                    · Avg Time: {qz.avgCompletionSec ?? 0}s
                  </p>
                </div>
              </div>
              {!qz.mostAttempted?.length ? (
                <p className="cms-muted">No quiz attempts recorded in this period.</p>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer>
                    <BarChart data={qz.mostAttempted} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis type="number" allowDecimals={false} fontSize={12} />
                      <YAxis dataKey="name" type="category" width={130} fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="attempts" name="Attempts" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="admin-card">
              <div className="cms-card-head">
                <div>
                  <h2>Category Engagement Breakdown</h2>
                  <p className="cms-subtext">
                    Avg Reading Time: {ov.avgReadingTimeSec ?? 0}s · Comments: {ov.totalComments ?? 0}
                  </p>
                </div>
              </div>
              {!data?.categoryEngagement?.length ? (
                <p className="cms-muted">No category engagement events tracked yet.</p>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={data.categoryEngagement}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={88}
                        label
                      >
                        {data.categoryEngagement.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Document Views & Downloads Table */}
          <section className="admin-card">
            <div className="cms-card-head">
              <h2>
                <BarChart3 size={16} style={{ marginRight: 6, verticalAlign: '-2px' }} />
                Document &amp; PDF Download Statistics
              </h2>
            </div>
            {!data?.documentStats?.length ? (
              <p className="cms-muted">No document preview or download events recorded yet.</p>
            ) : (
              <div className="cms-table-wrap">
                <table className="cms-table">
                  <thead>
                    <tr>
                      <th>Document Title</th>
                      <th>Class</th>
                      <th>Subject</th>
                      <th>Preview Views</th>
                      <th>Actual Downloads</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.documentStats.map((docItem) => (
                      <tr key={docItem.title}>
                        <td>
                          <strong>{docItem.title}</strong>
                        </td>
                        <td>{docItem.className}</td>
                        <td>{docItem.subject}</td>
                        <td>{docItem.views}</td>
                        <td>
                          <strong style={{ color: '#06b6d4' }}>{docItem.downloads}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 5. Card: Posts Breakdown List (Postwise) */}
      <div className="blg-card">
        <div className="blg-card-title" style={{ marginBottom: 14 }}>
          Posts (Postwise Views &amp; Unique Users)
        </div>

        {postsList.length === 0 ? (
          <div className="blg-empty-note">No posts found.</div>
        ) : (
          <div className="blg-posts-list">
            {postsList.map((post) => (
              <div key={post.id} className="blg-post-row">
                <div className="blg-post-icon-box">{post.initial}</div>
                <div className="blg-post-details">
                  <div className="blg-post-title" title={post.title}>
                    {post.title}
                  </div>
                  <div className="blg-post-author">
                    Posted by {post.author}
                    {post.date ? ` · ${post.date}` : ''}
                  </div>
                </div>
                <div className="blg-post-views" style={{ gap: 12 }}>
                  <span title="Unique Users" style={{ fontSize: '0.82rem', opacity: 0.8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={13} /> {(post.uniqueUsers || 0).toLocaleString('en-IN')}
                  </span>
                  <span title="Total Views" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    {post.views.toLocaleString('en-IN')}
                    <Eye size={15} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5b. Card: Pages Breakdown List (Pagewise) */}
      <div className="blg-card">
        <div className="blg-card-title" style={{ marginBottom: 14 }}>
          Pages (Pagewise Views &amp; Unique Users)
        </div>

        {pagesList.length === 0 ? (
          <div className="blg-empty-note">No page views recorded in this period.</div>
        ) : (
          <div className="blg-posts-list">
            {pagesList.map((pg) => (
              <div key={pg.id || pg.path} className="blg-post-row">
                <div className="blg-post-icon-box">{String(pg.title || 'P').charAt(0).toUpperCase()}</div>
                <div className="blg-post-details">
                  <div className="blg-post-title" title={pg.title}>
                    {pg.title}
                  </div>
                  <div className="blg-post-author">{pg.path}</div>
                </div>
                <div className="blg-post-views" style={{ gap: 12 }}>
                  <span title="Unique Users" style={{ fontSize: '0.82rem', opacity: 0.8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={13} /> {(pg.uniqueUsers || 0).toLocaleString('en-IN')}
                  </span>
                  <span title="Total Views" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    {(pg.views || 0).toLocaleString('en-IN')}
                    <Eye size={15} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5c. Card: Quizzes Breakdown List (Quizwise) */}
      <div className="blg-card">
        <div className="blg-card-title" style={{ marginBottom: 14 }}>
          Quizzes (Quizwise Views, Attempts &amp; Unique Users)
        </div>

        {quizzesList.length === 0 ? (
          <div className="blg-empty-note">No quiz activity recorded in this period.</div>
        ) : (
          <div className="blg-posts-list">
            {quizzesList.map((qzItem) => (
              <div key={qzItem.id || qzItem.name} className="blg-post-row">
                <div className="blg-post-icon-box">Q</div>
                <div className="blg-post-details">
                  <div className="blg-post-title" title={qzItem.name}>
                    {qzItem.name}
                  </div>
                  <div className="blg-post-author">
                    Attempts: {qzItem.attempts} · Avg Score: {qzItem.avgScore}%
                  </div>
                </div>
                <div className="blg-post-views" style={{ gap: 12 }}>
                  <span title="Unique Users" style={{ fontSize: '0.82rem', opacity: 0.8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={13} /> {(qzItem.uniqueUsers || 0).toLocaleString('en-IN')}
                  </span>
                  <span title="Total Views" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    {(qzItem.views || 0).toLocaleString('en-IN')}
                    <Eye size={15} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  )
}
