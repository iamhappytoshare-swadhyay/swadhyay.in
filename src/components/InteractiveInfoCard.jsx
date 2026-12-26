import { useEffect, useState } from 'react'
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Sparkles,
} from 'lucide-react'
import { renderMathInHtml } from '../utils/renderMathHtml.js'
import { hasDevanagari, translateInteractiveCardToEnglish } from '../utils/translateHtml.js'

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

function parseLocalDate(dateStr) {
  if (!dateStr) return null
  const m = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
}

function diffDaysFromToday(dateStr) {
  const target = parseLocalDate(dateStr)
  if (!target) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function formatDateHi(dateStr) {
  const d = parseLocalDate(dateStr)
  if (!d) return ''
  return `${d.getDate()} ${MONTHS_HI[d.getMonth()]} ${d.getFullYear()}`
}

function getNearestDiff(datesList) {
  const diffs = datesList.map((dt) => diffDaysFromToday(dt)).filter((n) => n !== null)
  if (diffs.length === 0) return null
  const upcoming = diffs.filter((n) => n >= 0)
  return upcoming.length > 0 ? Math.min(...upcoming) : Math.max(...diffs)
}

function renderButtonIcon(iconName) {
  switch (iconName) {
    case 'none':
      return null
    case 'download':
      return <Download size={16} aria-hidden="true" />
    case 'file':
      return <FileText size={16} aria-hidden="true" />
    case 'check':
      return <CheckCircle2 size={16} aria-hidden="true" />
    case 'book':
      return <BookOpen size={16} aria-hidden="true" />
    case 'calendar':
      return <Calendar size={16} aria-hidden="true" />
    case 'sparkles':
      return <Sparkles size={16} aria-hidden="true" />
    case 'link':
      return <Link2 size={16} aria-hidden="true" />
    case 'external':
    default:
      return <ExternalLink size={15} aria-hidden="true" />
  }
}

function DateItemsList({ dates }) {
  if (!dates || dates.length === 0) return null
  return (
    <div className="interactive-info-dates-col">
      {dates.map((d, idx) => {
        if (d.isBreak) {
          const showLine = d.showLine !== false
          const thickness = Math.max(1, Math.min(16, Number(d.thickness) || 2))
          const gapY = Math.max(0, Math.min(64, Number.isFinite(Number(d.gapY)) ? Number(d.gapY) : 10))
          return (
            <div
              key={idx}
              className={`interactive-info-break${showLine ? '' : ' is-hidden-line'}`}
              style={{
                marginTop: `${gapY}px`,
                marginBottom: `${gapY}px`,
                '--break-thickness': `${thickness}px`,
              }}
              role="separator"
            >
              {d.label ? <span>{d.label}</span> : null}
            </div>
          )
        }

        const dateList =
          Array.isArray(d.dates) && d.dates.length > 0
            ? d.dates.filter(Boolean)
            : d.date
              ? [d.date]
              : []
        const formattedStr = dateList.map((dt) => formatDateHi(dt)).filter(Boolean).join(' , ')
        const diff = getNearestDiff(dateList)
        const isUrgent = diff !== null && diff >= 0 && diff <= 5

        return (
          <div
            key={idx}
            className={`exam-date-box interactive-info-date-box${isUrgent ? ' is-urgent' : ''}`}
          >
            <div className="interactive-info-date-top">
              {d.label ? (
                <span className="interactive-info-date-label">
                  <Calendar size={14} aria-hidden="true" /> {d.label}
                </span>
              ) : null}
              {diff !== null && diff >= 0 ? (
                <span className="interactive-info-countdown">
                  {diff === 0 ? '🔥 आज!' : `⏳ शेष दिन : ${diff}`}
                </span>
              ) : null}
            </div>
            <strong className="interactive-info-date-value">
              {d.note || formattedStr || '—'}
            </strong>
            {d.note && formattedStr ? (
              <span className="interactive-info-date-sub">{formattedStr}</span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function ButtonItemsList({ buttons }) {
  if (!buttons || buttons.length === 0) return null
  return (
    <div className="interactive-info-btns">
      {buttons.map((b, idx) => {
        if (b.isHeading) {
          return b.headingType === 'subtitle' ? (
            <p key={idx} className="interactive-info-block-subtitle">
              {b.label}
            </p>
          ) : (
            <h3 key={idx} className="interactive-info-block-title">
              {b.label}
            </h3>
          )
        }
        const isAurora = b.styleVariant === 'aurora'
        const hasShimmer = Boolean(b.shimmer) || isAurora
        const hasLiveDot = Boolean(b.liveDot) || isAurora
        const hasLiveBadge = Boolean(b.liveBadge) || isAurora
        return (
          <a
            key={idx}
            href={b.url}
            target={String(b.url || '').startsWith('#') ? undefined : '_blank'}
            rel={String(b.url || '').startsWith('#') ? undefined : 'noopener noreferrer'}
            className={`interactive-info-btn is-${b.tone || 'primary'} is-variant-${b.styleVariant || 'solid'}${hasShimmer ? ' is-shimmer' : ''}${b.description ? ' has-desc' : ''}`}
          >
            <span className="interactive-info-btn-main">
              {hasLiveDot ? <span className="interactive-btn-live-dot" aria-hidden="true" /> : null}
              {renderButtonIcon(b.icon)}
              <span>{b.label}</span>
              {hasLiveBadge ? <span className="interactive-btn-live-pill">Live</span> : null}
            </span>
            {b.description ? (
              <span className="interactive-info-btn-desc">{b.description}</span>
            ) : null}
          </a>
        )
      })}
    </div>
  )
}

function applyColWidthsToHtmlTable(rawHtml, colWidths = []) {
  const html = renderMathInHtml(rawHtml || '')
  const widths = Array.isArray(colWidths) ? colWidths.map((w) => String(w || '').trim()) : []
  const hasWidths = widths.some(Boolean)
  if (typeof DOMParser === 'undefined') return html
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const table = doc.querySelector('table')
    if (!table) return html
    // Remove empty rows (e.g. blank top row from Word/web paste)
    table.querySelectorAll('tr').forEach((tr) => {
      const txt = (tr.textContent || '').replace(/\u00a0/g, ' ').trim()
      if (!txt && !tr.querySelector('img')) tr.remove()
    })
    table.querySelectorAll('caption').forEach((cap) => {
      if (!(cap.textContent || '').replace(/\u00a0/g, ' ').trim()) cap.remove()
    })
    const firstTr = table.querySelector('tr')
    if (firstTr) {
      firstTr.classList.add('is-table-head-row')
    }
    if (hasWidths) {
      table.querySelectorAll('colgroup').forEach((cg) => cg.remove())
      const cg = doc.createElement('colgroup')
      widths.forEach((w) => {
        const col = doc.createElement('col')
        if (w) col.style.width = w
        cg.appendChild(col)
      })
      table.insertBefore(cg, table.firstChild)
      table.style.tableLayout = 'fixed'
      if (!table.style.width) table.style.width = '100%'
    }
    return doc.body.innerHTML
  } catch {
    return html
  }
}

function TableItemsList({ tables }) {
  if (!tables || tables.length === 0) return null
  return (
    <div className="interactive-info-tables">
      {tables.map((tbl, tIdx) => {
        const colWidths = Array.isArray(tbl.colWidths) ? tbl.colWidths : []
        const hasCustomWidths = colWidths.some((w) => String(w || '').trim() !== '')
        const themeClass = tbl.tableTheme && tbl.tableTheme !== 'none' ? ` is-table-theme-${tbl.tableTheme}` : ''
        if (tbl.mode === 'html' && tbl.rawHtml) {
          const renderedTable = applyColWidthsToHtmlTable(tbl.rawHtml, colWidths)
          return (
            <div key={tbl.id || tIdx} className="interactive-info-table-block">
              {tbl.title ? <h3 className="interactive-info-table-title">{tbl.title}</h3> : null}
              <div
                className={`interactive-info-table-scroll interactive-info-pasted-table is-align-${tbl.align || 'left'}${hasCustomWidths ? ' has-custom-col-widths' : ''}${themeClass}`}
                dangerouslySetInnerHTML={{ __html: renderedTable }}
              />
              {Array.isArray(tbl.buttons) && tbl.buttons.length > 0 ? (
                <div style={{ marginTop: 10 }}>
                  <ButtonItemsList buttons={tbl.buttons} />
                </div>
              ) : null}
            </div>
          )
        }
        const headers = Array.isArray(tbl.headers) ? tbl.headers : []
        const rows = Array.isArray(tbl.rows) ? tbl.rows : []
        const classes = [
          'interactive-info-table',
          `is-header-${tbl.headerBg || 'indigo'}`,
          `is-align-${tbl.align || 'left'}`,
          `is-size-${tbl.fontSize || 'md'}`,
          tbl.striped !== false ? 'is-striped' : '',
          tbl.bordered !== false ? 'is-bordered' : '',
          tbl.compact ? 'is-compact' : '',
          tbl.wrapText === false ? 'is-nowrap' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <div key={tbl.id || tIdx} className="interactive-info-table-block">
            {tbl.title ? <h3 className="interactive-info-table-title">{tbl.title}</h3> : null}
            <div className={`interactive-info-table-scroll${hasCustomWidths ? ' has-custom-col-widths' : ''}${themeClass}`}>
              <table className={classes} style={hasCustomWidths ? { tableLayout: 'fixed', width: '100%' } : undefined}>
                {hasCustomWidths ? (
                  <colgroup>
                    {headers.map((_, cIdx) => (
                      <col key={cIdx} style={colWidths[cIdx] ? { width: colWidths[cIdx] } : undefined} />
                    ))}
                  </colgroup>
                ) : null}
                {headers.length > 0 ? (
                  <thead>
                    <tr>
                      {headers.map((h, cIdx) => (
                        <th key={cIdx}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {headers.map((_, cIdx) => (
                        <td key={cIdx}>{row?.[cIdx] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {Array.isArray(tbl.buttons) && tbl.buttons.length > 0 ? (
              <div style={{ marginTop: 10 }}>
                <ButtonItemsList buttons={tbl.buttons} />
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export default function InteractiveInfoCard({ title = '', card: rawCard, lang: langProp = '' }) {
  const [domLang, setDomLang] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en',
  )
  useEffect(() => {
    if (langProp || typeof document === 'undefined') return undefined
    const sync = () => setDomLang(document.documentElement.lang || 'en')
    sync()
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    return () => obs.disconnect()
  }, [langProp])

  const activeLang = (langProp || domLang || 'en').toLowerCase()
  const isEnglish = activeLang === 'en'
  const [translatedCard, setTranslatedCard] = useState(null)
  const [translatingCard, setTranslatingCard] = useState(false)

  useEffect(() => {
    if (!isEnglish || !rawCard || !rawCard.enabled || !hasDevanagari(JSON.stringify(rawCard))) {
      setTranslatedCard(null)
      setTranslatingCard(false)
      return undefined
    }
    let cancelled = false
    setTranslatingCard(true)
    translateInteractiveCardToEnglish(rawCard, rawCard.title || title || 'card')
      .then((res) => {
        if (!cancelled && res) setTranslatedCard(res)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingCard(false)
      })
    return () => {
      cancelled = true
    }
  }, [isEnglish, rawCard, title])

  const card = isEnglish && translatedCard ? translatedCard : rawCard
  if (!card || !card.enabled) return null
  const dates = Array.isArray(card.dates) ? card.dates : []
  const buttons = Array.isArray(card.buttons) ? card.buttons : []
  const tables = Array.isArray(card.tables) ? card.tables : []
  const primaryTitle = String(card.title || title || '').trim()

  // Split buttons into separate cards whenever an `isBreak` item appears
  const segments = []
  let current = {
    isPrimary: true,
    cardStyle: card.cardStyle || 'indigo',
    title: primaryTitle,
    badge: card.badge || '',
    subtitle: card.subtitle || '',
    dates,
    tables,
    buttons: [],
    gapTop: 0,
    showLine: false,
    thickness: 2,
  }

  for (const b of buttons) {
    if (b?.isBreak) {
      // Push current card if it has any content (or is primary with title/badge/subtitle/dates)
      const hasPrimaryHeader =
        current.isPrimary && (current.title || current.badge || current.subtitle || current.dates.length > 0)
      if (hasPrimaryHeader || current.buttons.length > 0 || current.title) {
        segments.push(current)
      }
      const gapY = Math.max(4, Math.min(64, Number.isFinite(Number(b.gapY)) ? Number(b.gapY) : 14))
      current = {
        isPrimary: false,
        cardStyle: b.cardStyle || 'emerald',
        title: b.label || '',
        badge: '',
        subtitle: '',
        dates: [],
        buttons: [],
        gapTop: gapY,
        showLine: b.showLine !== false,
        thickness: Math.max(1, Math.min(16, Number(b.thickness) || 2)),
      }
    } else {
      current.buttons.push(b)
    }
  }

  if (
    current.buttons.length > 0 ||
    current.title ||
    current.badge ||
    current.subtitle ||
    current.dates.length > 0 ||
    (current.tables && current.tables.length > 0)
  ) {
    segments.push(current)
  }

  return (
    <div className="interactive-cards-stack">
      {segments.map((seg, segIdx) => (
        <div
          key={segIdx}
          style={segIdx > 0 ? { marginTop: `${seg.gapTop}px` } : undefined}
        >
          {segIdx > 0 && seg.showLine ? (
            <div
              className="interactive-card-split-line"
              style={{ height: `${seg.thickness}px`, marginBottom: `${Math.max(6, Math.round(seg.gapTop / 2))}px` }}
              aria-hidden="true"
            />
          ) : null}
          <section
            className={`exam-timer-card interactive-info-card is-card-${seg.cardStyle}`}
            aria-label={seg.title || 'Interactive Info'}
          >
            {(seg.title || seg.badge || (seg.isPrimary && translatingCard)) && (
              <div className="exam-timer-card-head">
                {seg.title ? <h2 className="interactive-info-title">{seg.title}</h2> : null}
                {seg.isPrimary && translatingCard ? (
                  <span className="exam-timer-status-badge is-exam interactive-info-badge">
                    Loading English...
                  </span>
                ) : seg.badge ? (
                  <span className="exam-timer-status-badge is-exam interactive-info-badge">
                    {seg.badge}
                  </span>
                ) : null}
              </div>
            )}

            {seg.subtitle ? <p className="interactive-info-subtitle">{seg.subtitle}</p> : null}

            <DateItemsList dates={seg.dates} />
            <ButtonItemsList buttons={seg.buttons} />
            <TableItemsList tables={seg.tables} />
          </section>
        </div>
      ))}
    </div>
  )
}
