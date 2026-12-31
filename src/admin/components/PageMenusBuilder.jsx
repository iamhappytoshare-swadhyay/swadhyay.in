import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderTree,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import RichTextEditor from './RichTextEditor.jsx'
import InteractiveCardBuilder from './InteractiveCardBuilder.jsx'

function resolveNcertBooksDefaults(menu, sub) {
  const menuText = `${menu?.labelHi || ''} ${menu?.labelEn || ''}`.toLowerCase()
  const classMatch = menuText.match(/\b(6|7|8|9|10|11|12)\b/)
  const category = classMatch ? `class-${classMatch[1]}` : ''
  let subCategory = ''
  if (category && sub) {
    const subText = `${sub?.labelHi || ''} ${sub?.labelEn || ''}`.toLowerCase()
    if (subText.includes('सामाजिक') || subText.includes('social')) {
      subCategory = `${category}-social-science`
    } else if (subText.includes('विज्ञान') || subText.includes('science')) {
      subCategory = `${category}-science`
    } else if (subText.includes('इतिहास') || subText.includes('history')) {
      subCategory = `${category}-history`
    } else if (subText.includes('भूगोल') || subText.includes('geography')) {
      subCategory = `${category}-geography`
    } else if (subText.includes('नागरिक') || subText.includes('civic') || subText.includes('political')) {
      subCategory = `${category}-civics`
    } else {
      const slug = String(sub?.labelEn || sub?.labelHi || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
      if (slug) subCategory = `${category}-${slug}`
    }
  }
  return { itemType: 'ncert_books', category, subCategory }
}

function createId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

function reorderList(list, fromIdx, toIdx) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return list
  }
  const next = [...list]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved)
  return next.map((item, idx) => ({ ...item, order: (idx + 1) * 10 }))
}

function hasTextContent(html) {
  if (!html) return false
  const s = String(html)
  if (/data-sw-|<(?:img|iframe|video|audio|svg|table|hr)\b/i.test(s)) return true
  return Boolean(s.replace(/<[^>]+>/g, '').trim())
}

function hasItemContent(item) {
  return hasTextContent(item?.content) || Boolean(item?.interactiveCard?.enabled)
}

export default function PageMenusBuilder({
  value = [],
  onChange,
  defaultMenuId = '',
  defaultSubmenuId = '',
  onChangeDefault,
  allowPdfUpload = false,
  canvasMode = false,
  onEditorActivate,
  onSelectTarget,
  showMainContent = true,
  onToggleMainContent,
  showMainContentAbove = true,
  onToggleMainContentAbove,
  mainPageSelected = false,
  onSelectMainPage,
  showLeftSidebarRestore = false,
  onRestoreLeftSidebar,
}) {
  const menus = Array.isArray(value) ? value : []
  const [expanded, setExpanded] = useState(!canvasMode && menus.length > 0)
  const [openContentKey, setOpenContentKey] = useState('')
  const [targetMenuIdx, setTargetMenuIdx] = useState(0)
  const [targetSubIdx, setTargetSubIdx] = useState(0)

  function selectTarget(nextMenuIdx, nextSubIdx = 0) {
    setTargetMenuIdx(nextMenuIdx)
    setTargetSubIdx(nextSubIdx)
    onSelectTarget?.({ menuIdx: nextMenuIdx, subIdx: nextSubIdx })
  }
  const [dragMenuIdx, setDragMenuIdx] = useState(-1)
  const [dragSub, setDragSub] = useState(null)
  const editorRefs = useRef({})
  const menuInputRefs = useRef({})
  const subInputRefs = useRef({})

  function focusAndScrollTo(refMap, key) {
    setExpanded(true)
    setTimeout(() => {
      const el = refMap.current[key]
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.focus()
      }
    }, 40)
  }

  function emit(nextMenus) {
    onChange(nextMenus)
  }

  function handleAddMenu() {
    setExpanded(true)
    const nextMenu = {
      id: createId('pm'),
      labelEn: '',
      labelHi: '',
      url: '',
      content: '',
      interactiveCard: null,
      order: (menus.length + 1) * 10,
      submenus: [],
    }
    emit([...menus, nextMenu])
    selectTarget(menus.length, 0)
  }

  function handleUpdateMenu(menuIdx, patch) {
    const next = menus.map((m, idx) => (idx === menuIdx ? { ...m, ...patch } : m))
    emit(next)
  }

  function handleDeleteMenu(menuIdx) {
    const removed = menus[menuIdx]
    const next = menus
      .filter((_, idx) => idx !== menuIdx)
      .map((m, idx) => ({ ...m, order: (idx + 1) * 10 }))
    emit(next)
    if (onChangeDefault && removed?.id && removed.id === defaultMenuId) {
      onChangeDefault({ menuId: '', submenuId: '' })
    }
    if (targetMenuIdx >= next.length) {
      selectTarget(Math.max(0, next.length - 1), 0)
    }
  }

  function handleMoveMenu(menuIdx, toIdx) {
    if (toIdx < 0 || toIdx >= menus.length) return
    emit(reorderList(menus, menuIdx, toIdx))
    if (menuIdx === targetMenuIdx) {
      selectTarget(toIdx, targetSubIdx)
    }
  }

  function handleAddSubmenu(menuIdx) {
    const parent = menus[menuIdx]
    const currentSubs = Array.isArray(parent?.submenus) ? parent.submenus : []
    const nextSub = {
      id: createId('psm'),
      labelEn: '',
      labelHi: '',
      url: '',
      content: '',
      interactiveCard: null,
      order: (currentSubs.length + 1) * 10,
    }
    handleUpdateMenu(menuIdx, { submenus: [...currentSubs, nextSub] })
    if (menuIdx === targetMenuIdx) {
      selectTarget(menuIdx, currentSubs.length)
    }
  }

  function handleUpdateSubmenu(menuIdx, subIdx, patch) {
    const parent = menus[menuIdx]
    const currentSubs = Array.isArray(parent?.submenus) ? parent.submenus : []
    const nextSubs = currentSubs.map((s, idx) => (idx === subIdx ? { ...s, ...patch } : s))
    handleUpdateMenu(menuIdx, { submenus: nextSubs })
  }

  function handleDeleteSubmenu(menuIdx, subIdx) {
    const parent = menus[menuIdx]
    const currentSubs = Array.isArray(parent?.submenus) ? parent.submenus : []
    const removed = currentSubs[subIdx]
    const nextSubs = currentSubs
      .filter((_, idx) => idx !== subIdx)
      .map((s, idx) => ({ ...s, order: (idx + 1) * 10 }))
    handleUpdateMenu(menuIdx, { submenus: nextSubs })
    if (onChangeDefault && removed?.id && removed.id === defaultSubmenuId) {
      onChangeDefault({ menuId: defaultMenuId, submenuId: '' })
    }
  }

  function handleMoveSubmenu(menuIdx, subIdx, toIdx) {
    const parent = menus[menuIdx]
    const currentSubs = Array.isArray(parent?.submenus) ? parent.submenus : []
    handleUpdateMenu(menuIdx, { submenus: reorderList(currentSubs, subIdx, toIdx) })
  }

  const totalSubmenus = menus.reduce(
    (sum, m) => sum + (Array.isArray(m.submenus) ? m.submenus.length : 0),
    0,
  )

  return (
    <div
      style={
        canvasMode
          ? { marginBottom: 12 }
          : {
              border: '1px solid var(--border, #cbd5e1)',
              borderRadius: 12,
              padding: '12px 14px',
              marginBottom: 14,
              background: 'var(--surface-2, rgba(148, 163, 184, 0.06))',
            }
      }
    >
      {!canvasMode ? (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: 'inherit',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.94rem',
                textAlign: 'left',
              }}
            >
              {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
              <FolderTree size={17} style={{ color: '#3b82f6' }} />
              <span>पेज मेन्यू एवं सबमेन्यू (Page Top Menu &amp; Submenu Bar)</span>
              {menus.length > 0 ? (
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(59, 130, 246, 0.14)',
                    color: '#3b82f6',
                  }}
                >
                  {menus.length} मेन्यू{totalSubmenus > 0 ? ` · ${totalSubmenus} सबमेन्यू` : ''}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              className="adm-btn-secondary"
              onClick={handleAddMenu}
              style={{ padding: '5px 10px', fontSize: '0.8rem' }}
            >
              <Plus size={14} />
              <span>नया मेन्यू जोड़ें</span>
            </button>
          </div>

          <p style={{ margin: '6px 0 0', fontSize: '0.8rem', opacity: 0.78 }}>
            यहाँ जो मेन्यू जोड़ेंगे वे इस पेज के <strong>टॉप बार</strong> में दिखेंगे, और उनके सबमेन्यू <strong>मेन्यू बार के ठीक नीचे</strong> दिखेंगे।
          </p>
        </>
      ) : null}

      {/* Stacked Quick Controls: मेन्यू जोड़ें -> सब मेन्यू जोड़ें */}
      <div style={{ marginTop: canvasMode ? 0 : 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {canvasMode && showLeftSidebarRestore && onRestoreLeftSidebar ? (
            <button
              type="button"
              className="adm-btn-secondary"
              onClick={onRestoreLeftSidebar}
              title="बायाँ साइडबार वापस दिखाएं"
              aria-label="बायाँ साइडबार वापस दिखाएं"
              style={{
                padding: '6px 9px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 7,
              }}
            >
              <Plus size={14} />
            </button>
          ) : null}
          {canvasMode && onSelectMainPage ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 7px 4px 8px',
                borderRadius: 7,
                border: mainPageSelected
                  ? '1.5px solid #2563eb'
                  : '1px solid var(--border, #cbd5e1)',
                background: mainPageSelected
                  ? 'rgba(59, 130, 246, 0.14)'
                  : 'var(--input-bg, #ffffff)',
                color: 'var(--text, #0f172a)',
                opacity: showMainContent ? 1 : 0.72,
              }}
            >
              {onToggleMainContent ? (
                <input
                  type="checkbox"
                  checked={Boolean(showMainContent)}
                  onChange={(e) => {
                    e.stopPropagation()
                    onToggleMainContent(e.target.checked)
                  }}
                  onClick={(e) => e.stopPropagation()}
                  title={
                    showMainContent
                      ? 'मुख्य मेन्यू इनेबल है — इसका कंटेंट छिपाने के लिए अनचेक करें'
                      : 'मुख्य मेन्यू डिसेबल है — इसका कंटेंट दिखाने के लिए चेक करें'
                  }
                  aria-label="मुख्य मेन्यू का कंटेंट दिखाएँ या छिपाएँ"
                  style={{
                    width: 15,
                    height: 15,
                    margin: 0,
                    cursor: 'pointer',
                    accentColor: '#16a34a',
                    flexShrink: 0,
                  }}
                />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setExpanded(false)
                  onSelectMainPage()
                }}
                title="मुख्य मेन्यू का विवरण व एलिमेंट एडिट करें"
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: '2px 0',
                  color: 'inherit',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <FileText size={13} />
                <span>मुख्य मेन्यू</span>
              </button>
              {onToggleMainContentAbove ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleMainContentAbove(!showMainContentAbove)
                  }}
                  title={
                    showMainContentAbove
                      ? 'अन्य मेन्यू के ऊपर मुख्य मेन्यू का विवरण दिख रहा है — बंद करने के लिए क्लिक करें'
                      : 'अन्य मेन्यू के ऊपर मुख्य मेन्यू का विवरण बंद है — ऊपर दिखाने के लिए क्लिक करें'
                  }
                  style={{
                    padding: '2px 7px',
                    borderRadius: 5,
                    border: 'none',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: showMainContentAbove ? '#16a34a' : '#64748b',
                    color: '#ffffff',
                    opacity: showMainContent ? 1 : 0.65,
                  }}
                >
                  {showMainContentAbove ? 'चालू' : 'बंद'}
                </button>
              ) : null}
            </div>
          ) : null}
          {menus.map((m, idx) => {
            const label = m.labelHi || m.labelEn || `मेन्यू #${idx + 1}`
            const isSelected = !mainPageSelected && idx === (targetMenuIdx >= 0 && targetMenuIdx < menus.length ? targetMenuIdx : 0)
            return (
              <div
                key={m.id || idx}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 6px 4px 10px',
                  borderRadius: 7,
                  border: isSelected ? '1.5px solid #2563eb' : '1px solid var(--border, #cbd5e1)',
                  background: isSelected ? 'rgba(59, 130, 246, 0.14)' : 'var(--input-bg, #ffffff)',
                  color: 'var(--text, #0f172a)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!canvasMode) setExpanded(true)
                    selectTarget(idx, 0)
                  }}
                  title={label}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: '2px 0',
                    color: 'inherit',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    selectTarget(idx, 0)
                    focusAndScrollTo(menuInputRefs, idx)
                  }}
                  title={`"${label}" को एडिट करें`}
                  aria-label={`"${label}" को एडिट करें`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 5,
                    border: '1px solid transparent',
                    background: 'transparent',
                    color: 'inherit',
                    opacity: 0.72,
                    cursor: 'pointer',
                  }}
                >
                  <Pencil size={12} />
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="adm-btn-secondary"
            onClick={handleAddMenu}
            style={{ padding: '6px 12px', fontSize: '0.82rem', fontWeight: 600 }}
          >
            <Plus size={14} />
            <span>मेन्यू जोड़ें</span>
          </button>
          <span style={{ fontSize: '0.76rem', opacity: 0.72 }}>
            पेज के टॉप बार में नया मेन्यू टैब जोड़ने के लिए
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {(() => {
            const safeIdx = targetMenuIdx >= 0 && targetMenuIdx < menus.length ? targetMenuIdx : 0
            const activeSubs = Array.isArray(menus[safeIdx]?.submenus) ? menus[safeIdx].submenus : []
            return activeSubs.map((sub, sIdx) => {
              const subLabel = sub?.labelHi || sub?.labelEn || `सबमेन्यू #${sIdx + 1}`
              const isSubSelected = sIdx === targetSubIdx
              return (
                <div
                  key={sub?.id || sIdx}
                  title={subLabel}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 6px 4px 10px',
                    borderRadius: 7,
                    border: isSubSelected ? '1.5px solid #2563eb' : '1px solid var(--border, #cbd5e1)',
                    background: isSubSelected ? 'rgba(59, 130, 246, 0.14)' : 'var(--input-bg, #ffffff)',
                    color: 'var(--text, #0f172a)',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => selectTarget(safeIdx, sIdx)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: '1px 0',
                      color: 'inherit',
                      fontSize: 'inherit',
                      fontWeight: isSubSelected ? 600 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {subLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      selectTarget(safeIdx, sIdx)
                      focusAndScrollTo(subInputRefs, `${safeIdx}_${sIdx}`)
                    }}
                    title={`"${subLabel}" को एडिट करें`}
                    aria-label={`"${subLabel}" को एडिट करें`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 20,
                      height: 20,
                      padding: 0,
                      borderRadius: 5,
                      border: '1px solid transparent',
                      background: 'transparent',
                      color: 'inherit',
                      opacity: 0.72,
                      cursor: 'pointer',
                    }}
                  >
                    <Pencil size={11} />
                  </button>
                </div>
              )
            })
          })()}
          <button
            type="button"
            className="adm-btn-secondary"
            onClick={() => {
              setExpanded(true)
              if (menus.length === 0) {
                const newMenuId = createId('pm')
                const newSub = {
                  id: createId('psm'),
                  labelEn: '',
                  labelHi: '',
                  url: '',
                  content: '',
                  interactiveCard: null,
                  order: 10,
                }
                emit([
                  {
                    id: newMenuId,
                    labelEn: '',
                    labelHi: '',
                    url: '',
                    content: '',
                    interactiveCard: null,
                    order: 10,
                    submenus: [newSub],
                  },
                ])
                return
              }
              const safeIdx = targetMenuIdx >= 0 && targetMenuIdx < menus.length ? targetMenuIdx : 0
              handleAddSubmenu(safeIdx)
            }}
            style={{ padding: '6px 12px', fontSize: '0.82rem', fontWeight: 600 }}
          >
            <Plus size={14} />
            <span>सब मेन्यू जोड़ें</span>
          </button>
          {menus.length > 1 ? (
            <select
              value={targetMenuIdx >= 0 && targetMenuIdx < menus.length ? targetMenuIdx : 0}
              onChange={(e) => selectTarget(Number(e.target.value) || 0, 0)}
              style={{
                padding: '5px 8px',
                borderRadius: 7,
                border: '1px solid var(--border, #cbd5e1)',
                background: 'var(--input-bg, #ffffff)',
                color: 'var(--text, #0f172a)',
                fontSize: '0.78rem',
              }}
              title="किस मेन्यू में सबमेन्यू जोड़ना है चुनें"
            >
              {menus.map((m, idx) => (
                <option key={m.id || idx} value={idx}>
                  {m.labelHi || m.labelEn || `मेन्यू #${idx + 1}`} में जोड़ें
                </option>
              ))}
            </select>
          ) : (
            <span style={{ fontSize: '0.76rem', opacity: 0.72 }}>
              {menus.length === 1
                ? `"${menus[0].labelHi || menus[0].labelEn || 'मेन्यू #1'}" के नीचे सबमेन्यू जोड़ने के लिए`
                : 'मेन्यू के अंदर नया सबमेन्यू जोड़ने के लिए'}
            </span>
          )}
        </div>
      </div>

      {expanded && (!canvasMode || menus.length > 0) ? (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {canvasMode ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="adm-btn-secondary"
                onClick={() => setExpanded(false)}
                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
              >
                ✕ बंद करें
              </button>
            </div>
          ) : null}
          {menus.length > 0 && onChangeDefault ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(59, 130, 246, 0.3)',
                background: 'rgba(59, 130, 246, 0.06)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 10,
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                  बाई डिफॉल्ट खुलने वाला मेन्यू (Default Menu)
                </span>
                <select
                  value={defaultMenuId}
                  onChange={(e) =>
                    onChangeDefault({ menuId: e.target.value, submenuId: '' })
                  }
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--border, #cbd5e1)',
                    background: 'var(--input-bg, #ffffff)',
                    color: 'var(--text, #0f172a)',
                    fontSize: '0.84rem',
                  }}
                >
                  <option value="">स्वतः पहला मेन्यू (बाई डिफॉल्ट)</option>
                  {menus.map((m, idx) => (
                    <option key={m.id || idx} value={m.id}>
                      {m.labelHi || m.labelEn || `मेन्यू #${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>

              {(() => {
                const selectedDefMenu = menus.find((m) => m.id === defaultMenuId)
                const defSubs = Array.isArray(selectedDefMenu?.submenus)
                  ? selectedDefMenu.submenus
                  : []
                return (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                      बाई डिफॉल्ट खुलने वाला सबमेन्यू (Default Submenu)
                    </span>
                    <select
                      value={defaultSubmenuId}
                      disabled={!selectedDefMenu || defSubs.length === 0}
                      onChange={(e) =>
                        onChangeDefault({
                          menuId: defaultMenuId,
                          submenuId: e.target.value,
                        })
                      }
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border, #cbd5e1)',
                        background: 'var(--input-bg, #ffffff)',
                        color: 'var(--text, #0f172a)',
                        fontSize: '0.84rem',
                        opacity: !selectedDefMenu || defSubs.length === 0 ? 0.6 : 1,
                      }}
                    >
                      <option value="">
                        {!selectedDefMenu
                          ? 'पहले डिफॉल्ट मेन्यू चुनें'
                          : defSubs.length === 0
                            ? 'इस मेन्यू में कोई सबमेन्यू नहीं'
                            : 'स्वतः पहला सबमेन्यू (यदि हो)'}
                      </option>
                      {defSubs.map((s, sIdx) => (
                        <option key={s.id || sIdx} value={s.id}>
                          {s.labelHi || s.labelEn || `सबमेन्यू #${sIdx + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              })()}
            </div>
          ) : null}

          {menus.length === 0 ? (
            <div
              style={{
                padding: '14px 12px',
                borderRadius: 8,
                border: '1px dashed var(--border, #94a3b8)',
                textAlign: 'center',
                fontSize: '0.84rem',
                opacity: 0.8,
              }}
            >
              अभी कोई पेज मेन्यू नहीं जोड़ा गया है। ऊपर <strong>"+ नया मेन्यू जोड़ें"</strong> पर क्लिक करें।
            </div>
          ) : (
            menus.map((menu, mIdx) => {
              const activeMenuIdx = targetMenuIdx >= 0 && targetMenuIdx < menus.length ? targetMenuIdx : 0
              if (canvasMode && mIdx !== activeMenuIdx) return null
              const subs = Array.isArray(menu.submenus) ? menu.submenus : []
              const menuContentKey = `menu_${menu.id || mIdx}`
              const isMenuContentOpen = openContentKey === menuContentKey
              const menuHasBody = hasItemContent(menu)

              return (
                <div
                  key={menu.id || mIdx}
                  draggable
                  onDragStart={(e) => {
                    setDragMenuIdx(mIdx)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragOver={(e) => {
                    if (dragMenuIdx >= 0 && dragMenuIdx !== mIdx) e.preventDefault()
                  }}
                  onDrop={(e) => {
                    if (dragMenuIdx >= 0 && dragMenuIdx !== mIdx) {
                      e.preventDefault()
                      handleMoveMenu(dragMenuIdx, mIdx)
                    }
                    setDragMenuIdx(-1)
                  }}
                  onDragEnd={() => setDragMenuIdx(-1)}
                  style={{
                    border: dragMenuIdx === mIdx ? '1.5px dashed #2563eb' : '1px solid var(--border, #cbd5e1)',
                    borderRadius: 10,
                    padding: 12,
                    background: 'var(--card-bg, #ffffff)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {/* Menu Header Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      title="खींचकर क्रम बदलें"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: 'rgba(59, 130, 246, 0.12)',
                        color: '#2563eb',
                        cursor: 'grab',
                      }}
                    >
                      <GripVertical size={13} />
                      मेन्यू #{mIdx + 1}
                    </span>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="mnu-icon-btn"
                        title="विवरण / Content जोड़ें या संपादित करें"
                        onClick={() => {
                          const opening = openContentKey !== menuContentKey
                          setOpenContentKey(opening ? menuContentKey : '')
                          if (opening) {
                            const label = `मेन्यू: ${menu.labelHi || menu.labelEn || `#${mIdx + 1}`}`
                            setTimeout(() => {
                              if (editorRefs.current[menuContentKey]) {
                                onEditorActivate?.(editorRefs.current[menuContentKey], label)
                              }
                            }, 0)
                          } else {
                            onEditorActivate?.(null, '')
                          }
                        }}
                        style={{
                          width: 'auto',
                          padding: '4px 8px',
                          gap: 4,
                          fontSize: '0.76rem',
                          borderColor: menuHasBody || isMenuContentOpen ? '#3b82f6' : undefined,
                          color: menuHasBody || isMenuContentOpen ? '#2563eb' : undefined,
                        }}
                      >
                        <FileText size={13} />
                        <span>{menuHasBody ? 'विवरण संपादित करें ✓' : 'विवरण लिखें'}</span>
                      </button>
                      <button
                        type="button"
                        className="mnu-icon-btn"
                        disabled={mIdx === 0}
                        onClick={() => handleMoveMenu(mIdx, mIdx - 1)}
                        title="ऊपर ले जाएं"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="mnu-icon-btn"
                        disabled={mIdx === menus.length - 1}
                        onClick={() => handleMoveMenu(mIdx, mIdx + 1)}
                        title="नीचे ले जाएं"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="mnu-icon-btn mnu-icon-danger"
                        onClick={() => handleDeleteMenu(mIdx)}
                        title="मेन्यू हटाएं"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Menu Inputs */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                      gap: 8,
                    }}
                  >
                    <input
                      type="text"
                      value={menu.labelEn || ''}
                      onChange={(e) => handleUpdateMenu(mIdx, { labelEn: e.target.value })}
                      placeholder="मेन्यू नाम (English) *"
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border, #cbd5e1)',
                        background: 'var(--input-bg, #ffffff)',
                        color: 'var(--text, #0f172a)',
                        fontSize: '0.85rem',
                      }}
                    />
                    <input
                      ref={(el) => {
                        menuInputRefs.current[mIdx] = el
                      }}
                      type="text"
                      value={menu.labelHi || ''}
                      onChange={(e) => handleUpdateMenu(mIdx, { labelHi: e.target.value })}
                      placeholder="मेन्यू नाम (हिंदी में)"
                      style={{
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border, #cbd5e1)',
                        background: 'var(--input-bg, #ffffff)',
                        color: 'var(--text, #0f172a)',
                        fontSize: '0.85rem',
                      }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Link2 size={14} style={{ opacity: 0.6, flexShrink: 0 }} />
                      <input
                        type="text"
                        value={menu.url || ''}
                        onChange={(e) => handleUpdateMenu(mIdx, { url: e.target.value })}
                        placeholder="URL / पाथ (Optional: /page/... या https://...)"
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border, #cbd5e1)',
                          background: 'var(--input-bg, #ffffff)',
                          color: 'var(--text, #0f172a)',
                          fontSize: '0.85rem',
                        }}
                      />
                    </div>
                  </div>

                  {/* Optional Menu Content Editor */}
                  {isMenuContentOpen ? (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        background: 'var(--surface-2, rgba(59, 130, 246, 0.04))',
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                        मेन्यू "{menu.labelHi || menu.labelEn || `#${mIdx + 1}`}" का विवरण (क्लिक करने पर दिखेगा):
                      </div>
                      <InteractiveCardBuilder
                        value={menu.interactiveCard || null}
                        onChange={(val) => handleUpdateMenu(mIdx, { interactiveCard: val })}
                        allowPdfUpload={allowPdfUpload}
                        quizDefaults={allowPdfUpload ? resolveNcertBooksDefaults(menu, null) : null}
                      />
                      <RichTextEditor
                        ref={(el) => {
                          editorRefs.current[menuContentKey] = el
                        }}
                        collapsible={false}
                        quizDefaults={allowPdfUpload ? resolveNcertBooksDefaults(menu, null) : null}
                        value={menu.content || ''}
                        onChange={(val) => handleUpdateMenu(mIdx, { content: val })}
                        onActivate={() =>
                          onEditorActivate?.(
                            editorRefs.current[menuContentKey],
                            `मेन्यू: ${menu.labelHi || menu.labelEn || `#${mIdx + 1}`}`,
                          )
                        }
                        placeholder="इस मेन्यू पर क्लिक करने पर दिखने वाली सामग्री यहाँ लिखें..."
                      />
                    </div>
                  ) : null}

                  {/* Submenus Section */}
                  <div
                    style={{
                      marginLeft: 12,
                      paddingLeft: 12,
                      borderLeft: '2px solid rgba(59, 130, 246, 0.3)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, opacity: 0.85 }}>
                        सबमेन्यू ({subs.length}) — मेन्यू बार के नीचे दिखेंगे
                      </span>
                      <button
                        type="button"
                        className="adm-btn-secondary"
                        onClick={() => handleAddSubmenu(mIdx)}
                        style={{ padding: '4px 9px', fontSize: '0.76rem' }}
                      >
                        <Plus size={13} />
                        <span>सबमेन्यू जोड़ें</span>
                      </button>
                    </div>

                    {subs.map((sub, sIdx) => {
                      const subContentKey = `sub_${sub.id || `${mIdx}_${sIdx}`}`
                      const isSubContentOpen = openContentKey === subContentKey
                      const subHasBody = hasItemContent(sub)

                      return (
                        <div
                          key={sub.id || sIdx}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation()
                            setDragSub({ menuIdx: mIdx, subIdx: sIdx })
                            e.dataTransfer.effectAllowed = 'move'
                          }}
                          onDragOver={(e) => {
                            if (dragSub && dragSub.menuIdx === mIdx && dragSub.subIdx !== sIdx) {
                              e.preventDefault()
                              e.stopPropagation()
                            }
                          }}
                          onDrop={(e) => {
                            if (dragSub && dragSub.menuIdx === mIdx && dragSub.subIdx !== sIdx) {
                              e.preventDefault()
                              e.stopPropagation()
                              handleMoveSubmenu(mIdx, dragSub.subIdx, sIdx)
                            }
                            setDragSub(null)
                          }}
                          onDragEnd={() => setDragSub(null)}
                          style={{
                            border:
                              dragSub && dragSub.menuIdx === mIdx && dragSub.subIdx === sIdx
                                ? '1.5px dashed #2563eb'
                                : '1px solid var(--border, #cbd5e1)',
                            borderRadius: 8,
                            padding: 9,
                            background: 'var(--surface-2, rgba(148, 163, 184, 0.05))',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              title="खींचकर क्रम बदलें"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                opacity: 0.82,
                                cursor: 'grab',
                              }}
                            >
                              <GripVertical size={12} />
                              सबमेन्यू #{sIdx + 1}
                            </span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <button
                                type="button"
                                className="mnu-icon-btn"
                                title="सबमेन्यू का विवरण लिखें"
                                onClick={() => {
                                  const opening = openContentKey !== subContentKey
                                  setOpenContentKey(opening ? subContentKey : '')
                                  if (opening) {
                                    const label = `सबमेन्यू: ${sub.labelHi || sub.labelEn || `#${sIdx + 1}`}`
                                    setTimeout(() => {
                                      if (editorRefs.current[subContentKey]) {
                                        onEditorActivate?.(editorRefs.current[subContentKey], label)
                                      }
                                    }, 0)
                                  } else {
                                    onEditorActivate?.(null, '')
                                  }
                                }}
                                style={{
                                  width: 'auto',
                                  padding: '3px 7px',
                                  gap: 4,
                                  fontSize: '0.74rem',
                                  borderColor: subHasBody || isSubContentOpen ? '#3b82f6' : undefined,
                                  color: subHasBody || isSubContentOpen ? '#2563eb' : undefined,
                                }}
                              >
                                <FileText size={12} />
                                <span>{subHasBody ? 'विवरण ✓' : 'विवरण'}</span>
                              </button>
                              <button
                                type="button"
                                className="mnu-icon-btn"
                                disabled={sIdx === 0}
                                onClick={() => handleMoveSubmenu(mIdx, sIdx, sIdx - 1)}
                                title="ऊपर"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="mnu-icon-btn"
                                disabled={sIdx === subs.length - 1}
                                onClick={() => handleMoveSubmenu(mIdx, sIdx, sIdx + 1)}
                                title="नीचे"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="mnu-icon-btn mnu-icon-danger"
                                onClick={() => handleDeleteSubmenu(mIdx, sIdx)}
                                title="हटाएं"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                              gap: 7,
                            }}
                          >
                            <input
                              type="text"
                              value={sub.labelEn || ''}
                              onChange={(e) =>
                                handleUpdateSubmenu(mIdx, sIdx, { labelEn: e.target.value })
                              }
                              placeholder="सबमेन्यू नाम (English) *"
                              style={{
                                padding: '6px 9px',
                                borderRadius: 7,
                                border: '1px solid var(--border, #cbd5e1)',
                                background: 'var(--input-bg, #ffffff)',
                                color: 'var(--text, #0f172a)',
                                fontSize: '0.82rem',
                              }}
                            />
                            <input
                              ref={(el) => {
                                subInputRefs.current[`${mIdx}_${sIdx}`] = el
                              }}
                              type="text"
                              value={sub.labelHi || ''}
                              onChange={(e) =>
                                handleUpdateSubmenu(mIdx, sIdx, { labelHi: e.target.value })
                              }
                              placeholder="सबमेन्यू नाम (हिंदी में)"
                              style={{
                                padding: '6px 9px',
                                borderRadius: 7,
                                border: '1px solid var(--border, #cbd5e1)',
                                background: 'var(--input-bg, #ffffff)',
                                color: 'var(--text, #0f172a)',
                                fontSize: '0.82rem',
                              }}
                            />
                            <input
                              type="text"
                              value={sub.url || ''}
                              onChange={(e) =>
                                handleUpdateSubmenu(mIdx, sIdx, { url: e.target.value })
                              }
                              placeholder="URL / पाथ (Optional)"
                              style={{
                                padding: '6px 9px',
                                borderRadius: 7,
                                border: '1px solid var(--border, #cbd5e1)',
                                background: 'var(--input-bg, #ffffff)',
                                color: 'var(--text, #0f172a)',
                                fontSize: '0.82rem',
                              }}
                            />
                          </div>

                          {isSubContentOpen ? (
                            <div
                              style={{
                                padding: 8,
                                borderRadius: 8,
                                border: '1px solid rgba(59, 130, 246, 0.35)',
                                background: 'var(--card-bg, #ffffff)',
                              }}
                            >
                              <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: 6 }}>
                                सबमेन्यू "{sub.labelHi || sub.labelEn || `#${sIdx + 1}`}" का विवरण:
                              </div>
                              <InteractiveCardBuilder
                                value={sub.interactiveCard || null}
                                onChange={(val) =>
                                  handleUpdateSubmenu(mIdx, sIdx, { interactiveCard: val })
                                }
                                allowPdfUpload={allowPdfUpload}
                                quizDefaults={allowPdfUpload ? resolveNcertBooksDefaults(menu, sub) : null}
                              />
                              <RichTextEditor
                                ref={(el) => {
                                  editorRefs.current[subContentKey] = el
                                }}
                                collapsible={false}
                                quizDefaults={allowPdfUpload ? resolveNcertBooksDefaults(menu, sub) : null}
                                value={sub.content || ''}
                                onChange={(val) =>
                                  handleUpdateSubmenu(mIdx, sIdx, { content: val })
                                }
                                onActivate={() =>
                                  onEditorActivate?.(
                                    editorRefs.current[subContentKey],
                                    `सबमेन्यू: ${sub.labelHi || sub.labelEn || `#${sIdx + 1}`}`,
                                  )
                                }
                                placeholder="इस सबमेन्यू पर क्लिक करने पर दिखने वाली सामग्री यहाँ लिखें..."
                              />
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}
