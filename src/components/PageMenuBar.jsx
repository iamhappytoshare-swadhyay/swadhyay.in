import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { isExternalUrl, normalizeMenuPath } from '../services/menuService.js'
import { resolveInternalPath } from '../routes.js'
import { adjustNarrowFloatedImages, renderMathInHtml } from '../utils/renderMathHtml.js'
import { slugify } from '../utils/slugify.js'
import { hasDevanagari, translatePostToEnglish, translateTextsToEnglish } from '../utils/translateHtml.js'
import { decodeUtf8B64 } from '../utils/swCodec.js'
import { hasMeaningfulHtml } from '../utils/swEffects.js'
import { clearSwDocParam, getEnclosingContainerTitle, handleTemplateCardClick } from '../utils/templateActionHandler.js'
import { formatPostShareBreadcrumbs } from '../utils/postShareContext.js'
import InteractiveInfoCard from './InteractiveInfoCard.jsx'
import SwHtmlViewerModal from './SwHtmlViewerModal.jsx'

function hasTextContent(html) {
  return hasMeaningfulHtml(html)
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

function pageSlugMatchesSegment(page, seg) {
  const s = String(page?.slug || '').trim().toLowerCase()
  const target = String(seg || '').trim().toLowerCase()
  if (!s || !target) return false
  if (s === target) return true
  if ((s === 'kvs-nvs' || s === 'kvs' || s === 'kvs_nvs') && (target === 'kvs-nvs' || target === 'kvs' || target === 'kvs_nvs')) return true
  if ((s === 'emrs' || s === 'emrs-portal') && (target === 'emrs' || target === 'emrs-portal')) return true
  if ((s === 'upessc' || s === 'upessc-desk') && (target === 'upessc' || target === 'upessc-desk')) return true
  return false
}

function isUrlOwnedByPage(page) {
  if (typeof window === 'undefined' || !page) return false
  const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/'
  const parts = pathname.split('/').filter(Boolean)
  const slug = String(page?.slug || '').trim().toLowerCase()
  if (parts.length === 0) return slug === 'home' || !slug
  if (parts[0]?.toLowerCase() === 'page' && parts[1]) {
    return pageSlugMatchesSegment(page, parts[1])
  }
  return pageSlugMatchesSegment(page, parts[0])
}

function getPageBasePath(page) {
  const slug = String(page?.slug || '').trim()
  if (typeof window !== 'undefined' && isUrlOwnedByPage(page)) {
    const pathname = (window.location.pathname || '/').replace(/\/+$/, '') || '/'
    const parts = pathname.split('/').filter(Boolean)
    if (parts[0]?.toLowerCase() === 'page' && parts[1]) {
      return `/page/${parts[1]}`
    }
    if (parts[0]) {
      return `/${parts[0]}`
    }
  }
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
    const preservedHash =
      replace && window.location.hash && !window.location.hash.startsWith('#/')
        ? window.location.hash
        : ''
    const nextUrl = `${nextPath}${qs ? `?${qs}` : ''}${preservedHash}`
    const currentUrl = `${window.location.pathname || '/'}${window.location.search || ''}${preservedHash ? window.location.hash : ''}`
    if (nextUrl !== currentUrl) {
      if (replace) window.history.replaceState(null, '', nextUrl)
      else window.history.pushState(null, '', nextUrl)
    }
  } catch {}
}

export default function PageMenuBar({ page, lang = 'hi', onOpenPath, showPageCard = true, mainPageContentNode = null }) {
  const menus = useMemo(() => sortByOrder(page?.pageMenus), [page?.pageMenus])
  const canShowMainContent = page?.showMainContent !== false
  const showMainAbove =
    canShowMainContent &&
    (page?.showMainContentAbove !== undefined
      ? page.showMainContentAbove !== false
      : true)
  const hasMainBody =
    hasMeaningfulHtml(page?.content) || Boolean(page?.interactiveCard?.enabled)
  const showMainAsMenuTab = canShowMainContent && !showMainAbove && hasMainBody
  const [activeMenuId, setActiveMenuId] = useState('')
  const [activeSubmenuId, setActiveSubmenuId] = useState('')

  const syncFromUrlOrDefault = useCallback(() => {
    if (!isUrlOwnedByPage(page)) return
    const { menuParam, subParam } = readUrlMenuParams(page)
    if (menuParam) {
      if (
        showMainAsMenuTab &&
        (menuParam.toLowerCase() === 'main-menu' || menuParam === '__main__')
      ) {
        setActiveMenuId('__main__')
        setActiveSubmenuId('')
        return
      }
      const matchedMenu = menus.find((m) => matchesItemParam(m, menuParam))
      if (matchedMenu) {
        setActiveMenuId(matchedMenu.id)
        const subs = sortByOrder(matchedMenu.submenus)
        const matchedSub = subParam
          ? subs.find((s) => matchesItemParam(s, subParam))
          : subs[0] || null
        setActiveSubmenuId(matchedSub ? matchedSub.id : '')
        return
      }
    }

    const defMenuId = String(page?.defaultPageMenuId || '').trim()
    const defSubId = String(page?.defaultPageSubmenuId || '').trim()
    const firstOpenableMenu =
      menus.find((m) => sortByOrder(m.submenus).length > 0 || hasItemContent(m)) || null
    const targetMenu = defMenuId
      ? menus.find((m) => m.id === defMenuId) || firstOpenableMenu
      : firstOpenableMenu
    if (targetMenu) {
      setActiveMenuId(targetMenu.id)
      const subs = sortByOrder(targetMenu.submenus)
      const targetSub = (defSubId ? subs.find((s) => s.id === defSubId) : null) || subs[0] || null
      setActiveSubmenuId(targetSub ? targetSub.id : '')
      syncUrlMenuParams(page, targetMenu, targetSub, { replace: true })
    } else {
      setActiveMenuId('')
      setActiveSubmenuId('')
    }
  }, [page, menus, showMainAsMenuTab])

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

  const activeMenu = menus.find((m) => m.id === activeMenuId) || null
  const activeSubmenus = activeMenu ? sortByOrder(activeMenu.submenus) : []
  const activeSubmenu = activeSubmenus.find((s) => s.id === activeSubmenuId) || null

  const activeContentItem = activeSubmenu
    ? hasItemContent(activeSubmenu)
      ? activeSubmenu
      : null
    : activeMenu && hasItemContent(activeMenu)
      ? activeMenu
      : null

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

  const handleCloseHtmlPopup = useCallback(() => {
    setActiveHtmlPopup(null)
    clearSwDocParam()
  }, [])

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

  function handleMainMenuTabClick() {
    if (activeMenuId === '__main__') {
      setActiveMenuId('')
      setActiveSubmenuId('')
      syncUrlMenuParams(page, null, null)
      return
    }
    setActiveMenuId('__main__')
    setActiveSubmenuId('')
    syncUrlMenuParams(page, { id: '__main__', labelEn: 'main-menu' }, null)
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
    if (subs.length > 0) {
      const firstSub = subs[0] || null
      setActiveSubmenuId(firstSub ? firstSub.id : '')
      syncUrlMenuParams(page, menu, firstSub)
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

  if (menus.length === 0) return null

  return (
    <div className="page-menus-wrapper">
      <div className="page-menus-strip">
        {/* Top Bar Menu */}
        <nav className="page-top-menu-bar" aria-label="Page Menu">
        {showMainAsMenuTab ? (
          <button
            type="button"
            className={`page-top-menu-btn${activeMenuId === '__main__' ? ' is-active' : ''}`}
            aria-pressed={activeMenuId === '__main__'}
            onClick={handleMainMenuTabClick}
          >
            <span>{lang === 'hi' ? 'मुख्य मेन्यू' : 'Main Menu'}</span>
          </button>
        ) : null}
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
      </div>

      {/* Page's own Interactive Card & Main Menu content (pinned above if चालू, or when मुख्य मेन्यू tab is active) */}
      {(() => {
        const isUpessc = ['upessc', 'upessc-desk'].includes(String(page?.slug || '').trim().toLowerCase())
        const shouldRenderMainContent =
          canShowMainContent && (showMainAbove || (showMainAsMenuTab && activeMenuId === '__main__'))
        return (
          <>
            {shouldRenderMainContent && !isUpessc && showPageCard && page?.interactiveCard?.enabled ? (
              <InteractiveInfoCard card={page.interactiveCard} />
            ) : null}

            {shouldRenderMainContent ? mainPageContentNode : null}

            {/* Selected Menu / Submenu Content */}
            {activeContentItem ? (
              <>
                {!isUpessc && activeContentItem.interactiveCard?.enabled ? (
                  <InteractiveInfoCard card={activeContentItem.interactiveCard} />
                ) : null}
          {hasTextContent(activeContentItem.content) ? (
            <section className="panel article-panel page-menu-content-panel">
              {activeContentItem.url ? (
                <div className="page-menu-content-actions" style={{ justifyContent: 'flex-end', marginBottom: 6 }}>
                  <button
                    type="button"
                    className="page-menu-link-btn"
                    onClick={() => navigateToUrl(activeContentItem.url)}
                  >
                    <span>{lang === 'hi' ? 'लिंक खोलें' : 'Open Link'}</span>
                    <ExternalLink size={13} />
                  </button>
                </div>
              ) : null}
              <div
                ref={(el) => {
                  if (el) adjustNarrowFloatedImages(el)
                }}
                className="article-prose"
                onClick={(e) => {
                  const menuShareContext = [
                    page?.title,
                    activeMenu ? getLabel(activeMenu) : '',
                    activeSubmenu ? getLabel(activeSubmenu) : '',
                  ].filter(Boolean)
                  if (
                    handleTemplateCardClick(e, {
                      onOpenHtmlPopup: setActiveHtmlPopup,
                      shareContext: menuShareContext,
                    })
                  ) {
                    return
                  }
                  const htmlBtn = e.target.closest('[data-sw-html-toggle]')
                  if (htmlBtn) {
                    e.preventDefault()
                    const containerTitle = getEnclosingContainerTitle(htmlBtn)
                    setActiveHtmlPopup({
                      title: containerTitle || htmlBtn.getAttribute('data-title') || 'HTML',
                      html:
                        decodeUtf8B64(htmlBtn.getAttribute('data-raw-html-b64')) ||
                        htmlBtn.getAttribute('data-raw-html') ||
                        '',
                    })
                    return
                  }
                  const link = e.target.closest('a')
                  if (!link) return
                  const rawHref = link.getAttribute('href') || ''
                  if (e.ctrlKey || e.metaKey || e.shiftKey) return
                  const internalPath = resolveInternalPath(rawHref)
                  if (internalPath && onOpenPath) {
                    e.preventDefault()
                    const containerTitle = getEnclosingContainerTitle(link)
                    const btnLabel = link.textContent?.replace(/\s+/g, ' ').trim() || ''
                    const postShareTitle = formatPostShareBreadcrumbs([
                      ...menuShareContext,
                      containerTitle,
                      btnLabel,
                    ])
                    onOpenPath(
                      internalPath,
                      containerTitle || postShareTitle
                        ? { state: { containerTitle, postShareTitle } }
                        : undefined,
                    )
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
          </>
        )
      })()}
      <SwHtmlViewerModal item={activeHtmlPopup} onClose={handleCloseHtmlPopup} />
    </div>
  )
}
