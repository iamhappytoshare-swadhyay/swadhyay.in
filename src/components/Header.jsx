import { useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import Icon from './Icon.jsx'
import WatchClockBadge from './WatchClockBadge.jsx'

function getInitials(user, fallback) {
  const source = user?.displayName || user?.email || fallback || 'S'
  const parts = source.trim().split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export default function Header({
  t,
  theme,
  lang,
  query,
  onQuery,
  onTheme,
  onLang,
  onHome,
  onLeaderboard,
  allIndiaRank,
  isLeaderboardActive,
  onTimer,
  isTimerActive,
  siteLogo,
}) {
  const { user, isAdmin } = useAuth()
  const [failedPhotoUrl, setFailedPhotoUrl] = useState('')
  const showAvatarImg = Boolean(user?.photoURL && failedPhotoUrl !== user.photoURL)

  return (
    <header className="header">
      <div className="header-inner">
        <button type="button" className="brand" onClick={onHome} aria-label={t.homeLink}>
          {siteLogo ? (
            <img src={siteLogo} alt="स्वाध्याय लोगो" className="brand-logo-img" />
          ) : (
            <span className="logo-mark" aria-hidden="true">
              S
            </span>
          )}
          <span className="brand-name">
            <span className="brand-hi" lang="hi">
              स्वाध्याय
            </span>
            <span className="brand-en" lang="en">
              - Swadhyay.in
            </span>
          </span>
        </button>

        <button
          type="button"
          className={`header-leaderboard-btn${isLeaderboardActive ? ' is-active' : ''}`}
          onClick={onLeaderboard}
          aria-current={isLeaderboardActive ? 'page' : undefined}
          aria-label={`${t.student?.leaderboard || 'Leaderboard'}${allIndiaRank && allIndiaRank !== '—' ? ` (AIR : ${allIndiaRank})` : ''}`}
          title={t.student?.leaderboard || 'Leaderboard'}
        >
          <Icon name="trophy" size={16} />
          <span>{t.student?.leaderboard || 'Leaderboard'}</span>
          {allIndiaRank && allIndiaRank !== '—' ? (
            <span className="header-leaderboard-air">AIR {allIndiaRank}</span>
          ) : null}
        </button>

        <div className="seg seg-theme" role="group" aria-label={`${t.themeLight} / ${t.themeDark}`}>
          <button
            type="button"
            aria-pressed={theme === 'light'}
            aria-label={t.themeLight}
            title={t.themeLight}
            onClick={() => onTheme('light')}
          >
            <Icon name="sun" size={18} />
          </button>
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            aria-label={t.themeDark}
            title={t.themeDark}
            onClick={() => onTheme('dark')}
          >
            <Icon name="moon" size={18} />
          </button>
        </div>

        <button
          type="button"
          className="mobile-single-toggle mobile-theme-toggle"
          aria-label={theme === 'light' ? t.themeDark : t.themeLight}
          title={theme === 'light' ? t.themeDark : t.themeLight}
          onClick={() => onTheme(theme === 'light' ? 'dark' : 'light')}
        >
          <Icon name={theme === 'light' ? 'sun' : 'moon'} size={17} />
        </button>

        <div className="seg seg-lang" role="group" aria-label={`${t.langEnglish} / ${t.langHindi}`}>
          <button
            type="button"
            aria-pressed={lang === 'en'}
            aria-label={t.langEnglish}
            title={t.langEnglish}
            onClick={() => onLang('en')}
          >
            E
          </button>
          <button
            type="button"
            aria-pressed={lang === 'hi'}
            aria-label={t.langHindi}
            title={t.langHindi}
            onClick={() => onLang('hi')}
          >
            हिं
          </button>
        </div>

        <button
          type="button"
          className="mobile-single-toggle mobile-lang-toggle"
          aria-label={lang === 'en' ? t.langHindi : t.langEnglish}
          title={lang === 'en' ? t.langHindi : t.langEnglish}
          onClick={() => onLang(lang === 'en' ? 'hi' : 'en')}
        >
          {lang === 'en' ? 'E' : 'हिं'}
        </button>

        <form className="search" role="search" onSubmit={(event) => event.preventDefault()}>
          <Icon name="search" size={18} />
          <input
            type="search"
            name="q"
            placeholder={t.searchPlaceholder}
            aria-label={t.searchLabel}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => onQuery('')}
              aria-label={t.clearSearch}
            >
              <Icon name="x" size={16} />
            </button>
          ) : null}
        </form>

        <button
          type="button"
          className={`header-watch-btn${isTimerActive ? ' is-active' : ''}`}
          onClick={onTimer}
          aria-current={isTimerActive ? 'page' : undefined}
          aria-label="परीक्षा तिथियाँ एवं लाइव समय (Exam Dates & Timer)"
          title="परीक्षा तिथियाँ एवं लाइव समय देखें"
        >
          <WatchClockBadge size={38} />
        </button>

        <div className="header-auth">
          {user ? (
            <div className="auth-user auth-user-compact" aria-label={t.authAccountLabel}>
              <a
                href="#/profile"
                className="auth-avatar-link"
                title={user.displayName || user.email || t.you}
                aria-label={user.displayName || user.email || t.you}
              >
                {showAvatarImg ? (
                  <img
                    className="auth-avatar"
                    src={user.photoURL}
                    alt={user.displayName || ''}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedPhotoUrl(user.photoURL)}
                  />
                ) : (
                  <span className="auth-avatar auth-avatar-fallback" aria-hidden="true">
                    {getInitials(user, t.you)}
                  </span>
                )}
              </a>
              {isAdmin ? (
                <a href="#/admin" className="auth-admin-link">
                  {t.adminPanel}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}
