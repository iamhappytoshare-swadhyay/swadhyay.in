import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ExternalLink, X } from 'lucide-react'
import { isExternalUrl, normalizeMenuPath } from '../services/menuService.js'
import { renderMathInHtml } from '../utils/renderMathHtml.js'
import { slugify } from '../utils/slugify.js'
import { hasDevanagari, translatePostToEnglish, translateTextsToEnglish } from '../utils/translateHtml.js'
import { decodeUtf8B64 } from '../utils/swCodec.js'
import InteractiveInfoCard from './InteractiveInfoCard.jsx'
import SwHtmlViewerModal from './SwHtmlViewerModal.jsx'

function hasTextContent(html) {
  return Boolean(html && String(html).replace(/<[^>]+>/g, '').trim())
}

function hasItemContent(item) {
  return hasTextContent(item?.content) || Boolean(item?.interactiveCard?.enabled)
}

function sortByOrder(list) {
  if (!Array.isArray(list)) return []
  return [...list].sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0))
}

function getItemParamKey(item) {
  if (!item) return ''
  const base = item.labelEn || item.labelHi || item.id || ''
  return slugify(base, item.id || 'item')
}

function matchesItemParam(item, param) {
  if (!item || !param) return false
  const p = String(param).trim().toLowerCase()
  const key = getItemParamKey(item).toLowerCase()
  const compactKey = key.replace(/-/g, '')
  return key === p || compactKey === p.replace(/-/g, '') || String(item.id || '').toLowerCase() === p
}

function getPageBasePath(page) {
  if (typeof window === 'undefined') return '/home'
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/'
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0]?.toLowerCase() === 'page' && parts[1]) {
    return `/page/${parts[1]}`
  }
  if (parts[0]) {
    return `/${parts[0]}`
  }
  const slug = String(page?.slug || '').trim()
  if (slug === 'upessc' || slug === 'emrs' || slug === 'kvs-nvs') return `/${slug}`
  return slug ? `/page/${slug}` : '/home'
}

function readUrlMenuParams(page) {
  if (typeof window === 'undefined') return { menuParam: '', subParam: '' }
  try {
    const basePath = getPageBasePath(page)
    const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/'
    if (pathname.toLowerCase().startsWith(basePath.toLowerCase() + '/')) {
      const rest = pathname.slice(basePath.length + 1).split('/').filter(Boolean)
      return {
        menuParam: decodeURIComponent(rest[0] || '').trim(),
        subParam: decodeURIComponent(rest[1] || '').trim(),
      }
    }

    let search = window.location.search || ''
    if (!search && window.location.hash && window.location.hash.includes('?')) {
      search = window.location.hash.slice(window.location.hash.indexOf('?'))
    }
    const params = new URLSearchParams(search)
    return {
      menuParam: String(params.get('menu') || '').trim(),
      subParam: String(params.get('sub') || '').trim(),
    }
  } catch {
    return { menuParam: '', subParam: '' }
  }
}

function syncUrlMenuParams(page, menuObj, subObj, { replace = false } = {}) {
  if (typeof window === 'undefined') return
  try {
    const basePath = getPageBasePath(page)
    const menuKey = menuObj ? getItemParamKey(menuObj) : ''
    const subKey = subObj ? getItemParamKey(subObj) : ''
    let nextPath = basePath
    if (menuKey) {
      nextPath += `/${encodeURIComponent(menuKey)}`
      if (subKey) {
        nextPath += `/${encodeURIComponent(subKey)}`
      }
    }
    const params = new URLSearchParams(window.location.search || '')
    params.delete('menu')
    params.delete('sub')
    const qs = params.toString()
    const nextUrl = `${nextPath}${qs ? `?${qs}` : ''}`
    const currentUrl = `${window.location.pathname || '/'}${window.location.search || ''}`
    if (nextUrl !== currentUrl) {
      if (replace) window.history.replaceState(null, '', nextUrl)
      else window.history.pushState(null, '', nextUrl)
    }
  } catch {}
}

export default function PageMenuBar({ page, lang = 'hi', onOpenPath, showPageCard = true }) {
  const menus = useMemo(() => sortByOrder(page?.pageMenus), [page?.pageMenus])
  const [activeMenuId, setActiveMenuId] = useState('')
  const [activeSubmenuId, setActiveSubmenuId] = useState('')

  const syncFromUrlOrDefault = useCallback(() => {
    const { menuParam, subParam } = readUrlMenuParams(page)
    if (menuParam) {
      const matchedMenu = menus.find((m) => matchesItemParam(m, menuParam))
      if (matchedMenu) {
        setActiveMenuId(matchedMenu.id)
        const subs = sortByOrder(matchedMenu.submenus)
        const matchedSub = subParam
          ? subs.find((s) => matchesItemParam(s, subParam))
          : null
        setActiveSubmenuId(matchedSub ? matchedSub.id : '')
        return
      }
    }

    const defMenuId = String(page?.defaultPageMenuId || '').trim()
    const defSubId = String(page?.defaultPageSubmenuId || '').trim()
    const matchedDefMenu = defMenuId ? menus.find((m) => m.id === defMenuId) : null
    if (matchedDefMenu) {
      setActiveMenuId(matchedDefMenu.id)
      const subs = sortByOrder(matchedDefMenu.submenus)
      const matchedDefSub = defSubId ? subs.find((s) => s.id === defSubId) : null
      setActiveSubmenuId(matchedDefSub ? matchedDefSub.id : '')
      syncUrlMenuParams(page, matchedDefMenu, matchedDefSub, { replace: true })
    } else {
      setActiveMenuId('')
      setActiveSubmenuId('')
    }
  }, [page, menus])

  useEffect(() => {
    syncFromUrlOrDefault()
  }, [page?.id, page?.slug, syncFromUrlOrDefault])

  useEffect(() => {
    const onPopOrRoute = () => syncFromUrlOrDefault()
    window.addEventListener('popstate', onPopOrRoute)
    window.addEventListener('swadhyay_route_change', onPopOrRoute)
    return () => {
      window.removeEventListener('popstate', onPopOrRoute)
      window.removeEventListener('swadhyay_route_change', onPopOrRoute)
    }
  }, [syncFromUrlOrDefault])

  if (menus.length === 0) return null

  const activeMenu = menus.find((m) => m.id === activeMenuId) || null
  const activeSubmenus = activeMenu ? sortByOrder(activeMenu.submenus) : []
  const activeSubmenu = activeSubmenus.find((s) => s.id === activeSubmenuId) || null

  const activeContentItem =
    (activeSubmenu && hasItemContent(activeSubmenu) ? activeSubmenu : null) ||
    (activeMenu && hasItemContent(activeMenu) ? activeMenu : null)

  const [translatedLabels, setTranslatedLabels] = useState({})

  useEffect(() => {
    if (lang !== 'en' || menus.length === 0) {
      setTranslatedLabels({})
      return undefined
    }
    const pending = []
    menus.forEach((m) => {
      const mRaw = m.labelEn || m.labelHi || ''
      if (m.id && hasDevanagari(mRaw)) pending.push({ id: m.id, text: mRaw })
      ;(Array.isArray(m.submenus) ? m.submenus : []).forEach((s) => {
        const sRaw = s.labelEn || s.labelHi || ''
        if (s.id && hasDevanagari(sRaw)) pending.push({ id: s.id, text: sRaw })
      })
    })
    if (pending.length === 0) return undefined
    let cancelled = false
    translateTextsToEnglish(pending.map((p) => p.text))
      .then((results) => {
        if (cancelled || !Array.isArray(results)) return
        const nextMap = {}
        pending.forEach((p, idx) => {
          if (results[idx]) nextMap[p.id] = results[idx]
        })
        setTranslatedLabels(nextMap)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [lang, menus])

  function getLabel(item) {
    if (!item) return ''
    if (lang === 'hi') {
      return item.labelHi || item.labelEn || ''
    }
    if (item.id && translatedLabels[item.id]) {
      return translatedLabels[item.id]
    }
    return item.labelEn || item.labelHi || ''
  }

  const [translatedMenuItem, setTranslatedMenuItem] = useState(null)
  const [activeHtmlPopup, setActiveHtmlPopup] = useState(null)

  useEffect(() => {
    if (lang !== 'en' || !activeContentItem || !hasTextContent(activeContentItem.content)) {
      setTranslatedMenuItem(null)
      return undefined
    }
    let cancelled = false
    const rawTitle = activeContentItem.labelEn || activeContentItem.labelHi || ''
    translatePostToEnglish({
      id: `page_menu_${page?.id || page?.slug || 'page'}_${activeContentItem.id || 'item'}`,
      title: rawTitle,
      html: activeContentItem.content || '',
    })
      .then((res) => {
        if (!cancelled && res) {
          setTranslatedMenuItem({
            id: activeContentItem.id,
            title: res.title || rawTitle,
            html: res.html || activeContentItem.content || '',
          })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [
    lang,
    page?.id,
    page?.slug,
    activeContentItem?.id,
    activeContentItem?.content,
    activeContentItem?.labelHi,
    activeContentItem?.labelEn,
  ])

  function navigateToUrl(rawUrl) {
    const url = String(rawUrl || '').trim()
    if (!url) return
    if (isExternalUrl(url)) {
      window.open(url, '_blank', 'noopener,noreferrer')
      return
    }
    const target = normalizeMenuPath(url)
    if (onOpenPath) {
      onOpenPath(target)
    } else if (typeof window !== 'undefined') {
      window.location.hash = `#${target}`
    }
  }

  function handleMenuClick(menu) {
    const subs = sortByOrder(menu.submenus)
    const menuHasBody = hasItemContent(menu)

    if (subs.length === 0 && !menuHasBody && menu.url) {
      navigateToUrl(menu.url)
      return
    }

    if (activeMenuId === menu.id) {
      setActiveMenuId('')
      setActiveSubmenuId('')
      syncUrlMenuParams(page, null, null)
      return
    }

    setActiveMenuId(menu.id)
    if (!menuHasBody && subs.length > 0) {
      const firstWithContent = subs.find((s) => hasItemContent(s)) || null
      setActiveSubmenuId(firstWithContent ? firstWithContent.id : '')
      syncUrlMenuParams(page, menu, firstWithContent)
    } else {
      setActiveSubmenuId('')
      syncUrlMenuParams(page, menu, null)
    }
  }

  function handleSubmenuClick(sub) {
    const subHasBody = hasItemContent(sub)
    if (!subHasBody && sub.url) {
      navigateToUrl(sub.url)
      return
    }
    const nextSub = activeSubmenuId === sub.id ? null : sub
    setActiveSubmenuId(nextSub ? nextSub.id : '')
    syncUrlMenuParams(page, activeMenu, nextSub)
  }

  return (
    <div className="page-menus-wrapper">
      {/* Top Bar Menu */}
      <nav className="page-top-menu-bar" aria-label="Page Menu">
        {menus.map((menu) => {
          const subs = sortByOrder(menu.submenus)
          const isActive = activeMenuId === menu.id
          const isPureExternal = subs.length === 0 && !hasItemContent(menu) && isExternalUrl(menu.url)
          return (
            <button
              key={menu.id}
              type="button"
              className={`page-top-menu-btn${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => handleMenuClick(menu)}
            >
              <span>{getLabel(menu)}</span>
              {subs.length > 0 ? <ChevronDown size={14} className="page-top-menu-chevron" /> : null}
              {isPureExternal ? <ExternalLink size={12} /> : null}
            </button>
          )
        })}
      </nav>

      {/* Submenu Bar (appears directly below the Menu Bar) */}
      {activeSubmenus.length > 0 ? (
        <nav className="page-submenu-bar" aria-label="Page Submenu">
          {activeSubmenus.map((sub) => {
            const isActive = activeSubmenuId === sub.id
            const isPureExternal = !hasItemContent(sub) && isExternalUrl(sub.url)
            return (
              <button
                key={sub.id}
                type="button"
                className={`page-submenu-btn${isActive ? ' is-active' : ''}`}
                aria-pressed={isActive}
                onClick={() => handleSubmenuClick(sub)}
              >
                <span>{getLabel(sub)}</span>
                {isPureExternal ? <ExternalLink size={12} /> : null}
              </button>
            )
          })}
        </nav>
      ) : null}

      {/* Page's own Interactive Card (right below Menu/Submenu bar, before selected Menu/Submenu data) */}
      {showPageCard && page?.interactiveCard?.enabled ? (
        <InteractiveInfoCard card={page.interactiveCard} />
      ) : null}

      {/* Selected Menu / Submenu Content */}
      {activeContentItem ? (
        <>
          {activeContentItem.interactiveCard?.enabled ? (
            <InteractiveInfoCard card={activeContentItem.interactiveCard} />
          ) : null}
          {hasTextContent(activeContentItem.content) ? (
            <section className="panel article-panel page-menu-content-panel">
              <div className="page-menu-content-head">
                <h2 className="page-menu-content-title">
                  {lang === 'en' && translatedMenuItem?.id === activeContentItem.id && translatedMenuItem.title
                    ? translatedMenuItem.title
                    : getLabel(activeContentItem)}
                </h2>
                <div className="page-menu-content-actions">
                  {activeContentItem.url ? (
                    <button
                      type="button"
                      className="page-menu-link-btn"
                      onClick={() => navigateToUrl(activeContentItem.url)}
                    >
                      <span>{lang === 'hi' ? 'लिंक खोलें' : 'Open Link'}</span>
                      <ExternalLink size={13} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="page-menu-close-btn"
                    onClick={() => {
                      setActiveMenuId('')
                      setActiveSubmenuId('')
                      syncUrlMenuParams(page, null, null)
                    }}
                    title={lang === 'hi' ? 'बंद करें' : 'Close'}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
              <div
                className="article-prose"
                onClick={(e) => {
                  const htmlBtn = e.target.closest('[data-sw-html-toggle]')
                  if (htmlBtn) {
                    e.preventDefault()
                    setActiveHtmlPopup({
                      title: htmlBtn.getAttribute('data-title') || 'HTML',
                      html:
                        decodeUtf8B64(htmlBtn.getAttribute('data-raw-html-b64')) ||
                        htmlBtn.getAttribute('data-raw-html') ||
                        '',
                    })
                  }
                }}
                dangerouslySetInnerHTML={{
                  __html: renderMathInHtml(
                    lang === 'en' && translatedMenuItem?.id === activeContentItem.id && translatedMenuItem.html
                      ? translatedMenuItem.html
                      : activeContentItem.content || '',
                  ),
                }}
              />
            </section>
          ) : null}
        </>
      ) : null}
      <SwHtmlViewerModal item={activeHtmlPopup} onClose={() => setActiveHtmlPopup(null)} />
    </div>
  )
}
