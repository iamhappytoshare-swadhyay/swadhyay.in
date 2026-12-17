import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import Icon from './Icon.jsx'
import {
  DEFAULT_MENU_ITEMS,
  buildMenuTree,
  isExternalUrl,
  normalizeMenuPath,
} from '../services/menuService.js'

function isExamUpdateMenuItem(item) {
  if (!item) return false
  const en = String(item.labelEn || '').trim().toLowerCase()
  const hi = String(item.labelHi || '').trim().toLowerCase()
  const target = normalizeMenuPath(item.url)
  return (
    en === 'exam update' ||
    en === 'exam updates' ||
    hi === 'exam update' ||
    hi === 'exam updates' ||
    hi === 'एग्जाम अपडेट' ||
    hi === 'परीक्षा अपडेट' ||
    target === '/exam-update' ||
    target === '/exam-updates' ||
    target === '/page/exam-update' ||
    target === '/page/exam-updates' ||
    target === '/exam-dates'
  )
}

function isItemActive(item, view, routeSlug) {
  if (isExternalUrl(item.url)) return false
  if (item.routeId && view === item.routeId) return true
  const target = normalizeMenuPath(item.url)
  if (target === `/${view}`) return true
  if (view === 'kvs' && (target === '/kvs-nvs' || target === '/kvs')) return true
  if (view === 'emrs' && target === '/emrs') return true
  if (view === 'upessc' && target === '/upessc') return true
  if (view === 'ncert' && (target === '/ncert' || target === '/page/ncert')) return true
  if (
    view === 'timer' &&
    (target === '/timer' ||
      target === '/page/timer' ||
      target === '/exam-dates' ||
      isExamUpdateMenuItem(item) ||
      String(item.labelEn || '').trim().toLowerCase() === 'timer' ||
      String(item.labelHi || '').trim().toLowerCase() === 'timer')
  ) {
    return true
  }
  if (view === 'post' && target === `/post/${routeSlug}`) return true
  if (view === 'page' && target === `/page/${routeSlug}`) return true
  if (view === 'category' && target === `/category/${routeSlug}`) return true
  return false
}

function isProtectedTarget(_target) {
  return false
}

export default function Navigation({
  t,
  lang = 'en',
  view,
  routeSlug = '',
  menuItems = [],
  publishedPages = [],
  publishedPosts = [],
  user = null,
  onNavigate,
}) {
  const [openDropdownId, setOpenDropdownId] = useState('')
  const navRef = useRef(null)

  const headerTree = useMemo(() => {
    const sourceItems = menuItems.length > 0 ? menuItems : DEFAULT_MENU_ITEMS
    const enabledHeaderItems = sourceItems.filter((item) => {
      // 1. Explicitly disabled or not in header
      if (item.enabled === false) return false
      if ((item.location || 'header') !== 'header') return false

      const norm = normalizeMenuPath(item.url)
      const isExamUpdate = isExamUpdateMenuItem(item)

      // 1b. Hide standalone Timer (Watch is now in the title bar) menu items
      if (
        !isExamUpdate &&
        (item.id === 'timer' ||
          item.routeId === 'timer' ||
          norm === '/timer' ||
          norm === '/page/timer' ||
          String(item.labelEn || '').trim().toLowerCase() === 'timer' ||
          String(item.labelHi || '').trim().toLowerCase() === 'timer')
      ) {
        return false
      }

      // 2. If the link points to a CMS page, hide if page is draft or not in published list
      // (built-in views like /page/ncert and /page/practice stay visible)
      if (!isExamUpdate && norm.startsWith('/page/') && norm !== '/page/ncert' && norm !== '/page/practice') {
        const slug = norm.replace(/^\/page\//, '').split('/')[0].toLowerCase()
        const page = publishedPages.find(
          (p) => String(p.slug || p.id || '').toLowerCase() === slug,
        )
        // If publishedPages is hydrated, hide if page not found or not published
        if (publishedPages.length > 0) {
          if (!page || page.status !== 'published') return false
        }
      }

      // 3. If the link points to a post, hide if post is draft
      if (norm.startsWith('/post/')) {
        const slug = norm.replace(/^\/post\//, '').split('/')[0].toLowerCase()
        const post = publishedPosts.find(
          (p) => String(p.slug || p.id || '').toLowerCase() === slug,
        )
        if (post && post.status === 'draft') return false
      }

      return true
    })

    // Ensure NCERT built-in page is visible in the header navigation
    const hasNcert = enabledHeaderItems.some((item) => {
      const norm = normalizeMenuPath(item.url)
      return (
        item.id === 'ncert' ||
        item.routeId === 'ncert' ||
        norm === '/ncert' ||
        norm === '/page/ncert'
      )
    })
    if (!hasNcert) {
      const practiceOrQuiz =
        enabledHeaderItems.find((item) => {
          const norm = normalizeMenuPath(item.url)
          return item.routeId === 'practice' || norm === '/practice' || norm === '/page/practice'
        }) ||
        enabledHeaderItems.find((item) => {
          const norm = normalizeMenuPath(item.url)
          return item.routeId === 'quiz' || norm === '/quiz'
        })
      enabledHeaderItems.push({
        id: 'ncert',
        routeId: 'ncert',
        labelEn: 'NCERT',
        labelHi: 'एनसीईआरटी',
        url: '/ncert',
        icon: '',
        parentId: '',
        location: 'header',
        openInNewTab: false,
        enabled: true,
        order: practiceOrQuiz ? Number(practiceOrQuiz.order ?? 2) + 0.5 : 3,
      })
    }

    return buildMenuTree(enabledHeaderItems, 'header')
  }, [menuItems, publishedPages, publishedPosts])

  useEffect(() => {
    function onDocClick(event) {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenDropdownId('')
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpenDropdownId('')
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  function getLabel(item) {
    const label = lang === 'hi' ? item.labelHi || item.labelEn : item.labelEn
    const normTarget = normalizeMenuPath(item?.url)
    const isQuizNav =
      item?.routeId === 'quiz' ||
      String(item?.id || '').toLowerCase() === 'quiz' ||
      normTarget === '/quiz'
    if (isQuizNav) {
      const normalizedLabel = String(label || '').trim().toLowerCase()
      if (!normalizedLabel || normalizedLabel === 'pyq quiz') {
        return t.nav?.quiz || 'Quiz'
      }
    }
    return label || t.nav?.[item.routeId || item.id] || item.id
  }

  function renderLink(item, isSubItem = false) {
    const displayLabel = getLabel(item)
    const isExamUpdate = isExamUpdateMenuItem(item)
    const external = !isExamUpdate && isExternalUrl(item.url)
    const active = isItemActive(item, view, routeSlug)
    const target = isExamUpdate ? '/timer' : normalizeMenuPath(item.url)
    const isQuizItem =
      item.routeId === 'quiz' ||
      String(item.id || '').toLowerCase() === 'quiz' ||
      target === '/quiz'
    const baseClass = `${isSubItem ? 'nav-dropdown-link' : 'nav-link'}${isQuizItem ? ' is-quiz-highlight' : ''}`

    if (external) {
      return (
        <a
          className={baseClass}
          href={item.url}
          target={item.openInNewTab === false ? undefined : '_blank'}
          rel={item.openInNewTab === false ? undefined : 'noopener noreferrer'}
          onClick={() => setOpenDropdownId('')}
        >
          {item.icon && !isQuizItem ? <Icon name={item.icon} size={14} /> : null}
          <span>{displayLabel}</span>
        </a>
      )
    }

    return (
      <a
        className={active ? `${baseClass} is-active` : baseClass}
        aria-current={active ? 'page' : undefined}
        href={`#${target}`}
        onClick={(e) => {
          e.preventDefault()
          setOpenDropdownId('')
          onNavigate(target)
        }}
      >
        {item.icon && !isQuizItem ? <Icon name={item.icon} size={14} /> : null}
        <span>{displayLabel}</span>
      </a>
    )
  }

  return (
    <nav
      className="nav"
      ref={navRef}
      aria-label={t.mainMenu}
    >
      <ul className="nav-list">
        {headerTree.map((item) => {
          const hasChildren = Array.isArray(item.children) && item.children.length > 0
          const isOpen = openDropdownId === item.id
          const active =
            isItemActive(item, view, routeSlug) ||
            (hasChildren && item.children.some((c) => isItemActive(c, view, routeSlug)))

          if (!hasChildren) {
            return <li key={item.id}>{renderLink(item)}</li>
          }

          return (
            <li
              key={item.id}
              className={isOpen ? 'nav-has-dropdown is-open' : 'nav-has-dropdown'}
            >
              <div className="nav-dropdown-trigger-group">
                {renderLink(item)}
                <button
                  type="button"
                  className={active ? 'nav-dropdown-toggle is-active' : 'nav-dropdown-toggle'}
                  aria-label={`Toggle ${getLabel(item)} submenu`}
                  aria-expanded={isOpen}
                  onClick={() => setOpenDropdownId((prev) => (prev === item.id ? '' : item.id))}
                >
                  <ChevronDown size={14} />
                </button>
              </div>
              <ul className="nav-dropdown" aria-label={`${getLabel(item)} submenu`}>
                {item.children.map((child) => (
                  <li key={child.id}>{renderLink(child, true)}</li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
