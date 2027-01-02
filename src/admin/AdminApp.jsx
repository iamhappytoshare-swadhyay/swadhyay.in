import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardList,
  Clock,
  ExternalLink,
  FileCode2,
  FileText,
  FolderTree,
  HelpCircle,
  History,
  Image,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Newspaper,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Rss,
  Search,
  SearchCheck,
  Settings,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { ROLE_LABELS } from '../config/constants.js'
import { navigateToPath, pathForAdmin } from '../routes.js'
import { ADMIN_NAV_GROUPS, getAdminSection } from './adminNav.js'
import { AdminDialogHost } from './adminDialog.jsx'
import AdminDashboard from './AdminDashboard.jsx'
import AnalyticsManager from './AnalyticsManager.jsx'
import CategoriesManager from './CategoriesManager.jsx'
import CommentsManager from './CommentsManager.jsx'
import CurrentAffairsUpdatesManager from './CurrentAffairsUpdatesManager.jsx'
import ExamRssFeedManager from './ExamRssFeedManager.jsx'
import LogsBackupManager from './LogsBackupManager.jsx'
import MediaLibrary from './MediaLibrary.jsx'
import NcertManager from './NcertManager.jsx'
import NotesManager from './NotesManager.jsx'
import NotificationsManager from './NotificationsManager.jsx'
import PagesNavManager from './PagesNavManager.jsx'
import PermissionsManager from './PermissionsManager.jsx'
import PostsManager from './PostsManager.jsx'
import PyqManager from './PyqManager.jsx'
import QuizManager from './QuizManager.jsx'
import ExamDatesManager from './ExamDatesManager.jsx'
import QuestionReportsManager from './QuestionReportsManager.jsx'
import SeoManager from './SeoManager.jsx'
import SettingsManager from './SettingsManager.jsx'
import UsersManager from './UsersManager.jsx'
import LeaderboardManager from './LeaderboardManager.jsx'
import { subscribePendingComments } from '../services/commentService.js'
import { getCaMonitorState } from '../services/adminApi.js'
import {
  DEFAULT_PERMISSION_MATRIX,
  canAccessModule,
  getPermissionMatrix,
} from '../services/permissionService.js'
import './admin.css'

const ICON_MAP = {
  LayoutDashboard,
  FileText,
  FileCode2,
  FolderTree,
  Image,
  MessageSquare,
  BookOpen,
  ClipboardList,
  Newspaper,
  NotebookPen,
  HelpCircle,
  Clock,
  Trophy,
  Users,
  Bell,
  BarChart3,
  RefreshCw,
  Rss,
  SearchCheck,
  Menu,
  Megaphone,
  Settings,
  ShieldCheck,
  History,
}

function getInitials(user) {
  const src = user?.displayName || user?.email || 'A'
  const parts = src.trim().split(/\s+/)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return src.slice(0, 2).toUpperCase()
}

function AdminSectionPlaceholder({ section, isSuperAdmin }) {
  const locked = Boolean(section.superAdminOnly && !isSuperAdmin)

  return (
    <>
      <section className="admin-page-head">
        <div>
          <h1>{section.label}</h1>
          <p>{section.description}</p>
        </div>
        {section.superAdminOnly ? (
          <span className="admin-nav-badge">Super Admin Only</span>
        ) : null}
      </section>

      {locked ? (
        <div className="admin-alert" role="alert">
          Only a Super Admin can manage administrator roles and permissions.
        </div>
      ) : (
        <section className="admin-card">
          <h2>Module Ready for Implementation</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            The navigation route (<code>#{pathForAdmin(section.id)}</code>), role guard, and
            light/dark theme shell for <strong>{section.label}</strong> are in place. CRUD
            workflows and Cloudflare Worker / Firestore integrations for this module will be built
            in the upcoming module phases.
          </p>
        </section>
      )}
    </>
  )
}

export default function AdminApp({ sectionId, theme, onTheme }) {
  const { user, role, isSuperAdmin, signOutUser } = useAuth()
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('swadhyay-admin-sidebar') === 'collapsed'
    } catch {
      return false
    }
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [pageEditorActive, setPageEditorActive] = useState(false)
  const [navSearch, setNavSearch] = useState('')
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [pendingComments, setPendingComments] = useState([])
  const [pendingCaAlerts, setPendingCaAlerts] = useState([])
  const [notifOpen, setNotifOpen] = useState(false)
  const [reportsTypeFilter, setReportsTypeFilter] = useState('all')
  const [dashboardRefreshTick, setDashboardRefreshTick] = useState(0)
  const [sectionRefreshKey, setSectionRefreshKey] = useState(0)
  const [permissionMatrix, setPermissionMatrix] = useState(DEFAULT_PERMISSION_MATRIX)
  const [adminLogo, setAdminLogo] = useState(() => {
    try {
      const cached = localStorage.getItem('swadhyay_site_settings')
      if (cached) {
        const parsed = JSON.parse(cached)
        return parsed.adminLogo || parsed.siteLogo || '/logo.png'
      }
    } catch {}
    return '/logo.png'
  })
  const notifRef = useRef(null)

  const currentSection = useMemo(() => getAdminSection(sectionId), [sectionId])

  useEffect(() => {
    const unsubscribe = subscribePendingComments(setPendingComments)
    getPermissionMatrix().then(setPermissionMatrix).catch(() => {})
    getCaMonitorState()
      .then((res) => {
        const list = Array.isArray(res?.alerts) ? res.alerts : []
        setPendingCaAlerts(list.filter((a) => a.status === 'pending'))
      })
      .catch(() => {})
    const onCaUpdated = (ev) => {
      const list = Array.isArray(ev?.detail?.alerts) ? ev.detail.alerts : []
      setPendingCaAlerts(list.filter((a) => a.status === 'pending'))
    }
    window.addEventListener('swadhyay:ca-alerts-updated', onCaUpdated)
    return () => {
      unsubscribe()
      window.removeEventListener('swadhyay:ca-alerts-updated', onCaUpdated)
    }
  }, [])

  useEffect(() => {
    function handleOutside(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('swadhyay-admin-sidebar', collapsed ? 'collapsed' : 'expanded')
    } catch {
      /* Ignore storage failures in restricted browsing modes. */
    }
  }, [collapsed])

  useEffect(() => {
    document.title = `Swadhyay Admin · ${currentSection.label}`
  }, [currentSection])

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function selectSection(id, options) {
    setMobileOpen(false)
    if (id === 'reports') {
      setReportsTypeFilter(options?.typeFilter || 'all')
    }
    const nextPath = pathForAdmin(id)
    if (window.location.pathname !== nextPath) {
      navigateToPath(nextPath)
    }
  }

  async function handleLogout() {
    await signOutUser()
    navigateToPath('/home')
  }

  const filteredGroups = useMemo(() => {
    const needle = navSearch.trim().toLowerCase()
    return ADMIN_NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!canAccessModule(role, item.id, permissionMatrix)) return false
        if (item.superAdminOnly && !isSuperAdmin) return false
        if (!needle) return true
        return (
          item.label.toLowerCase().includes(needle) ||
          item.description.toLowerCase().includes(needle)
        )
      }),
    })).filter((group) => group.items.length > 0)
  }, [navSearch, role, isSuperAdmin, permissionMatrix])

  const hasSectionAccess =
    canAccessModule(role, currentSection.id, permissionMatrix) &&
    (!currentSection.superAdminOnly || isSuperAdmin)

  return (
    <div
      className={[
        'admin-shell',
        collapsed ? 'is-collapsed' : '',
        pageEditorActive ? 'is-page-editing' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <header className="admin-topbar">
        <button
          type="button"
          className="admin-icon-btn admin-desktop-toggle"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>

        <button
          type="button"
          className="admin-icon-btn admin-mobile-toggle"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle admin menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <a href="#/admin" className="admin-brand">
          {adminLogo ? (
            <img src={adminLogo} alt="स्वाध्याय एडमिन" className="admin-brand-logo-img" />
          ) : (
            <span className="logo-mark" aria-hidden="true">
              S
            </span>
          )}
          <span className="admin-brand-copy">
            <span className="admin-brand-title">स्वाध्याय CMS</span>
            <span className="admin-brand-sub">Admin Console</span>
          </span>
        </a>

        <nav className="admin-breadcrumb" aria-label="Breadcrumb">
          <span>Swadhyay</span>
          <span>/</span>
          <span>Admin</span>
          <span>/</span>
          <strong>{currentSection.label}</strong>
        </nav>

        <div className="admin-topbar-spacer" />

        {!pageEditorActive ? (
          <label className="admin-search" aria-label="Search admin modules">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Filter menu…"
              value={navSearch}
              onChange={(event) => setNavSearch(event.target.value)}
              autoComplete="off"
            />
          </label>
        ) : null}

        <div className="admin-topbar-actions">
          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => {
              if (currentSection.id === 'dashboard') {
                setDashboardRefreshTick((t) => t + 1)
              } else {
                setSectionRefreshKey((k) => k + 1)
              }
            }}
            aria-label="Refresh current view"
            title="Refresh"
          >
            <RefreshCw size={18} />
          </button>

          <div className="admin-notif-wrap" ref={notifRef}>
            <button
              type="button"
              className="admin-icon-btn admin-notif-btn"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={`Notifications (${pendingComments.length + pendingCaAlerts.length} pending)`}
              aria-expanded={notifOpen}
              title="Notifications"
            >
              <Bell size={18} />
              {pendingComments.length + pendingCaAlerts.length > 0 ? (
                <span className="admin-notif-badge">
                  {pendingComments.length + pendingCaAlerts.length > 99
                    ? '99+'
                    : pendingComments.length + pendingCaAlerts.length}
                </span>
              ) : null}
            </button>

            {notifOpen ? (
              <div className="admin-notif-dropdown" role="dialog" aria-label="Notifications">
                {pendingCaAlerts.length > 0 ? (
                  <>
                    <div className="admin-notif-head">
                      <strong>⚠️ समसामयिकी अपडेट ({pendingCaAlerts.length})</strong>
                      <button
                        type="button"
                        className="cmt-inline-link"
                        onClick={() => {
                          setNotifOpen(false)
                          selectSection('current_affairs_updates')
                        }}
                      >
                        सभी देखें
                      </button>
                    </div>
                    <ul className="admin-notif-list" style={{ marginBottom: 8 }}>
                      {pendingCaAlerts.slice(0, 4).map((al) => (
                        <li key={al.id}>
                          <button
                            type="button"
                            className="admin-notif-item"
                            onClick={() => {
                              setNotifOpen(false)
                              selectSection('current_affairs_updates')
                            }}
                          >
                            <div className="admin-notif-item-head">
                              <strong>{al.topicTitle}</strong>
                              <span className="cmt-new-badge" style={{ background: '#ef4444' }}>
                                UPDATE
                              </span>
                            </div>
                            <span className="admin-notif-item-post">{al.sourceTitle}</span>
                            <span className="admin-notif-item-text">{al.latestUpdate}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <div className="admin-notif-head">
                  <strong>Pending Comments ({pendingComments.length})</strong>
                  <button
                    type="button"
                    className="cmt-inline-link"
                    onClick={() => {
                      setNotifOpen(false)
                      selectSection('comments')
                    }}
                  >
                    Manage All
                  </button>
                </div>
                {pendingComments.length === 0 ? (
                  <p className="admin-notif-empty">No new comments waiting for approval.</p>
                ) : (
                  <ul className="admin-notif-list">
                    {pendingComments.slice(0, 5).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="admin-notif-item"
                          onClick={() => {
                            setNotifOpen(false)
                            selectSection('comments')
                          }}
                        >
                          <div className="admin-notif-item-head">
                            <strong>{item.authorName || 'Reader'}</strong>
                            <span className="cmt-new-badge">NEW</span>
                          </div>
                          <span className="admin-notif-item-post">{item.postTitle}</span>
                          <span className="admin-notif-item-text">{item.content}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <a href="#/home" className="admin-pill-link">
            <ExternalLink size={15} />
            <span className="admin-pill-label">Visit Website</span>
          </a>

          <div className="admin-profile-chip">
            {user?.photoURL && !avatarFailed ? (
              <img
                className="auth-avatar"
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="auth-avatar auth-avatar-fallback" aria-hidden="true">
                {getInitials(user)}
              </span>
            )}
            <div className="admin-profile-meta">
              <span className="admin-profile-name">{user?.displayName || user?.email}</span>
              <span className="admin-profile-role">{ROLE_LABELS[role] || role}</span>
            </div>
          </div>

          <button
            type="button"
            className="admin-pill-link"
            onClick={handleLogout}
            aria-label="Logout"
            title="Logout"
          >
            <LogOut size={15} />
            <span className="admin-pill-label">Logout</span>
          </button>
        </div>
      </header>

      <div
        className={mobileOpen ? 'admin-backdrop is-visible' : 'admin-backdrop'}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {(() => {
        const rightGroupIds = new Set(['overview', 'growth', 'system'])
        const leftGroups = filteredGroups.filter((g) => !rightGroupIds.has(g.id))
        const rightGroups = filteredGroups.filter((g) => rightGroupIds.has(g.id))

        const renderNavGroup = (group) => (
          <div key={group.id}>
            <p className="admin-nav-group-title">{group.label}</p>
            <ul className="admin-nav-list">
              {group.items.map((item) => {
                const NavIcon = ICON_MAP[item.icon] || LayoutDashboard
                const isActive = currentSection.id === item.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={isActive ? 'admin-nav-item is-active' : 'admin-nav-item'}
                      aria-current={isActive ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      onClick={() => selectSection(item.id)}
                    >
                      <NavIcon size={16} />
                      <span className="admin-nav-item-label">{item.label}</span>
                      {item.id === 'comments' && pendingComments.length > 0 ? (
                        <span className="admin-nav-badge is-count">
                          {pendingComments.length > 99 ? '99+' : pendingComments.length}
                        </span>
                      ) : null}
                      {item.id === 'current_affairs_updates' && pendingCaAlerts.length > 0 ? (
                        <span className="admin-nav-badge is-count">
                          {pendingCaAlerts.length > 99 ? '99+' : pendingCaAlerts.length}
                        </span>
                      ) : null}
                      {item.superAdminOnly ? (
                        <span className="admin-nav-badge">SA</span>
                      ) : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )

        return (
          <>
            <aside
              className={mobileOpen ? 'admin-sidebar is-mobile-open' : 'admin-sidebar'}
              aria-label="Admin navigation"
            >
              {leftGroups.map(renderNavGroup)}
              {rightGroups.length > 0 ? (
                <div className="admin-mobile-only-groups">
                  {rightGroups.map(renderNavGroup)}
                </div>
              ) : null}
            </aside>

            {rightGroups.length > 0 ? (
              <aside
                className="admin-right-sidebar"
                aria-label="Admin growth and system navigation"
              >
                {rightGroups.map(renderNavGroup)}
              </aside>
            ) : null}
          </>
        )
      })()}

      <main className="admin-main" id="admin-content" key={sectionRefreshKey}>
        {!hasSectionAccess ? (
          <section className="admin-card">
            <div className="admin-alert" role="alert">
              Access Denied: Your role (<strong>{ROLE_LABELS[role] || role}</strong>) does not
              have permission to open <strong>{currentSection.label}</strong>.
            </div>
          </section>
        ) : currentSection.id === 'dashboard' ? (
          <AdminDashboard onSelectSection={selectSection} refreshTick={dashboardRefreshTick} />
        ) : currentSection.id === 'posts' ? (
          <PostsManager onEditorOpenChange={setPageEditorActive} />
        ) : currentSection.id === 'pages' ? (
          <PagesNavManager initialTab="pages" onEditorOpenChange={setPageEditorActive} />
        ) : currentSection.id === 'categories' ? (
          <CategoriesManager />
        ) : currentSection.id === 'comments' ? (
          <CommentsManager />
        ) : currentSection.id === 'media' ? (
          <MediaLibrary />
        ) : currentSection.id === 'ncert' ? (
          <QuizManager key="ncert" mode="ncert" />
        ) : currentSection.id === 'ncert_books' ? (
          <QuizManager key="ncert_books" mode="ncert_books" />
        ) : currentSection.id === 'pyq' ? (
          <PyqManager />
        ) : currentSection.id === 'notes' ? (
          <NotesManager />
        ) : currentSection.id === 'quizzes' ? (
          <QuizManager key="quizzes" mode="quizzes" />
        ) : currentSection.id === 'practice' ? (
          <QuizManager key="practice" mode="practice" />
        ) : currentSection.id === 'current_affairs' ? (
          <QuizManager key="current_affairs" mode="current_affairs" hideCategory />
        ) : currentSection.id === 'current_affairs_updates' ? (
          <CurrentAffairsUpdatesManager />
        ) : currentSection.id === 'exam_rss_feed' ? (
          <ExamRssFeedManager />
        ) : currentSection.id === 'exam_dates' ? (
          <ExamDatesManager />
        ) : currentSection.id === 'reports' ? (
          <QuestionReportsManager initialTypeFilter={reportsTypeFilter} />
        ) : currentSection.id === 'navigation' ? (
          <PagesNavManager initialTab="navigation" onEditorOpenChange={setPageEditorActive} />
        ) : currentSection.id === 'users' ? (
          <UsersManager />
        ) : currentSection.id === 'leaderboard' ? (
          <LeaderboardManager />
        ) : currentSection.id === 'notifications' ? (
          <NotificationsManager />
        ) : currentSection.id === 'analytics' ? (
          <AnalyticsManager />
        ) : currentSection.id === 'seo' ? (
          <SeoManager />
        ) : currentSection.id === 'settings' ? (
          <SettingsManager />
        ) : currentSection.id === 'permissions' ? (
          <PermissionsManager />
        ) : currentSection.id === 'logs' ? (
          <LogsBackupManager />
        ) : (
          <AdminSectionPlaceholder section={currentSection} isSuperAdmin={isSuperAdmin} />
        )}
      </main>
      <AdminDialogHost />
    </div>
  )
}
