import Icon from './Icon.jsx'
import { CATEGORY_ITEMS } from '../routes.js'

const VALID_TONES = ['red', 'amber', 'teal', 'violet', 'blue', 'navy']

export default function LeftSidebar({
  t,
  category,
  dynamicCategories = [],
  catsLoaded = true,
  open,
  user = null,
  onSelect,
  onSelectDynamic,
}) {
  const publicCategories = (dynamicCategories || [])
    .filter((item) => {
      if (item.showOnPublic === false) return false
      const s = String(item.slug || item.id || '').toLowerCase()
      if (!s) return false
      return true
    })
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))

  const isWaitingForCats = !catsLoaded && publicCategories.length === 0

  const itemsToRender =
    publicCategories.length > 0
      ? publicCategories
      : CATEGORY_ITEMS.map((item) => ({
          id: item.id,
          slug: item.id,
          name: t?.category?.[item.id] || item.id,
          icon: item.icon,
          tone: item.tone,
        }))

  return (
    <aside
      id="study-categories"
      className={open ? 'sidebar is-open' : 'sidebar'}
      aria-label={t?.categoriesTitle || 'Study Categories'}
    >
      <div className="sidebar-card">
        <p className="sidebar-title">{t?.categoriesTitle || 'Study Categories'}</p>
        {isWaitingForCats ? (
          <ul className="side-list" aria-busy="true" aria-label="श्रेणियाँ लोड हो रही हैं">
            {[78, 86, 68, 74].map((width, idx) => (
              <li key={idx} aria-hidden="true">
                <div className="side-skeleton-row">
                  <span className="side-skeleton-icon" />
                  <span className="skeleton-line" style={{ width: `${width}%`, height: 14, borderRadius: 6 }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
        <ul className="side-list">
          {itemsToRender.map((item) => {
            const slug = item.slug || item.id
            const active = category === slug || category === item.id
            const tone = VALID_TONES.includes(item.tone) ? item.tone : 'navy'
            const isUrlIcon = typeof item.icon === 'string' && /^https?:\/\//i.test(item.icon)
            const displayName =
              item.name || t?.category?.[slug] || t?.category?.[item.id] || slug

            function handleClick() {
              const customUrl = (item.targetUrl || item.url || '').trim()
              if (customUrl) {
                if (onSelectDynamic) {
                  onSelectDynamic(item)
                } else if (/^https?:\/\//i.test(customUrl)) {
                  window.open(customUrl, '_blank', 'noopener,noreferrer')
                } else {
                  const target = customUrl.startsWith('#') ? customUrl.slice(1) : customUrl
                  window.history.pushState(null, '', target.startsWith('/') ? target : `/${target}`)
                  window.dispatchEvent(new CustomEvent('swadhyay_route_change'))
                }
                return
              }

              if (slug === 'history' || slug === 'geography') {
                onSelect(slug)
              } else if (onSelectDynamic) {
                onSelectDynamic(slug)
              } else {
                onSelect(slug)
              }
            }

            const isQuizItem =
              String(slug || '').toLowerCase() === 'quiz' ||
              String(item.id || '').toLowerCase() === 'quiz' ||
              String(item.targetUrl || item.url || '').trim().toLowerCase().replace(/^#/, '') === '/quiz'

            return (
              <li key={item.id || slug}>
                <button
                  type="button"
                  className={`${active ? 'side-link is-active' : 'side-link'}${isQuizItem ? ' is-quiz-highlight' : ''}`}
                  aria-current={active ? 'true' : undefined}
                  onClick={handleClick}
                >
                  <span className={`tone tone-${tone}`}>
                    {isUrlIcon ? (
                      <img
                        src={item.icon}
                        alt=""
                        width={18}
                        height={18}
                        style={{ borderRadius: 4, objectFit: 'contain' }}
                      />
                    ) : (
                      <Icon name={item.icon || 'book'} size={18} />
                    )}
                  </span>
                  <span>{displayName}</span>
                </button>
              </li>
            )
          })}
        </ul>
        )}
      </div>
    </aside>
  )
}
