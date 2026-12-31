import { forwardRef, lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Calendar, ClipboardPaste, FileUp, GripVertical, HelpCircle, Link2, Minus, Plus, Sparkles, Table2, X } from 'lucide-react'
import { WORKER_API_URL } from '../../config/constants.js'
import { auth } from '../../firebase.js'

const LazyQuizManager = lazy(() => import('../QuizManager.jsx'))

const THEME_OPTIONS = [
  { value: 'indigo', label: 'इंडिगो-पर्पल (Indigo Glow)' },
  { value: 'emerald', label: 'हरा-टीयल (Emerald Fresh)' },
  { value: 'royal', label: 'रॉयल नीला (Royal Blue)' },
  { value: 'ocean', label: 'गहरा ओशन (Ocean Cyan)' },
  { value: 'sunset', label: 'नारंगी-गुलाबी (Sunset Warm)' },
  { value: 'amber', label: 'सुनहरा-एम्बर (Golden Amber)' },
  { value: 'rose', label: 'रूबी-गुलाबी (Ruby Rose)' },
  { value: 'purple', label: 'शाही बैंगनी (Royal Purple)' },
  { value: 'teal', label: 'मिंट-टीयल (Mint Teal)' },
  { value: 'slate', label: 'चारकोल-स्लेट (Charcoal Slate)' },
]

const DEFAULT_CARD = {
  enabled: false,
  cardStyle: 'indigo',
  title: '',
  badge: '',
  subtitle: '',
  dates: [],
  buttons: [],
  tables: [],
}

function reorderList(list, fromIdx, toIdx) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return list
  }
  const next = [...list]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved)
  return next
}

function BreakRowEditor({ item, idx, total, onUpdate, onMove, onDelete, onDragStart, onDrop }) {
  return (
    <div
      draggable
      onDragStart={() => onDragStart(idx)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={() => onDrop(idx)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '8px 10px',
        borderRadius: 8,
        border: '1.5px dashed var(--border, #94a3b8)',
        background: 'rgba(148, 163, 184, 0.08)',
        cursor: 'grab',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <GripVertical size={15} style={{ opacity: 0.65, flexShrink: 0 }} />
        <span style={{ fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
          ✂️ पेज ब्रेक / नया कार्ड
        </span>
        <input
          type="text"
          placeholder="नए कार्ड का शीर्षक (जैसे: UPPSC / सिलेबस)"
          value={item.label || ''}
          style={{ flex: '1 1 160px' }}
          onChange={(e) => onUpdate({ ...item, label: e.target.value })}
        />
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            className="admin-icon-btn"
            title="ऊपर ले जाएं"
            disabled={idx === 0}
            onClick={() => onMove(idx, idx - 1)}
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            className="admin-icon-btn"
            title="नीचे ले जाएं"
            disabled={idx === total - 1}
            onClick={() => onMove(idx, idx + 1)}
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            className="admin-icon-btn"
            title="हटाएं"
            onClick={() => onDelete(idx)}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: '0.78rem' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0 }}>
          <span>नए कार्ड की थीम:</span>
          <select
            value={item.cardStyle || 'emerald'}
            onChange={(e) => onUpdate({ ...item, cardStyle: e.target.value })}
            style={{ padding: '3px 6px' }}
          >
            {THEME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', margin: 0 }}>
          <input
            type="checkbox"
            checked={item.showLine !== false}
            onChange={(e) => onUpdate({ ...item, showLine: e.target.checked })}
            style={{ width: 'auto' }}
          />
          <span>लाइन दिखाएं (Show Line)</span>
        </label>

        {item.showLine !== false ? (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0 }}>
            <span>मोटाई (px):</span>
            <input
              type="number"
              min={1}
              max={16}
              value={item.thickness ?? 2}
              onChange={(e) => onUpdate({ ...item, thickness: Number(e.target.value || 1) })}
              style={{ width: 58, padding: '3px 6px' }}
            />
          </label>
        ) : null}

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0 }}>
          <span>ऊपर/नीचे गैप (px):</span>
          <input
            type="number"
            min={0}
            max={64}
            value={item.gapY ?? 10}
            onChange={(e) => onUpdate({ ...item, gapY: Number(e.target.value || 0) })}
            style={{ width: 62, padding: '3px 6px' }}
          />
        </label>
      </div>
    </div>
  )
}

function ResizablePastedTablePreview({ rawHtml, colWidths, onChangeHtml, onChangeColWidths }) {
  const wrapRef = useRef(null)
  const editableRef = useRef(null)
  const [handles, setHandles] = useState([])
  const [activeDragIdx, setActiveDragIdx] = useState(-1)
  const latestWidthsRef = useRef(colWidths)
  latestWidthsRef.current = colWidths

  const syncColGroup = useCallback((widths) => {
    const root = editableRef.current
    if (!root) return
    const table = root.querySelector('table')
    if (!table) return
    const list = Array.isArray(widths) ? widths.map((w) => String(w || '').trim()) : []
    const hasAny = list.some(Boolean)
    table.querySelectorAll('colgroup').forEach((cg) => cg.remove())
    if (hasAny) {
      const cg = document.createElement('colgroup')
      list.forEach((w) => {
        const col = document.createElement('col')
        if (w) col.style.width = w
        cg.appendChild(col)
      })
      table.insertBefore(cg, table.firstChild)
      table.style.tableLayout = 'fixed'
      table.style.width = '100%'
    } else {
      table.style.tableLayout = ''
    }
  }, [])

  const measureHandles = useCallback(() => {
    const wrap = wrapRef.current
    const root = editableRef.current
    if (!wrap || !root) return
    const table = root.querySelector('table')
    const firstRow = table?.querySelector('tr')
    if (!table || !firstRow) {
      setHandles([])
      return
    }
    const cells = Array.from(firstRow.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD')
    if (cells.length < 2) {
      setHandles([])
      return
    }
    const wrapRect = wrap.getBoundingClientRect()
    const tableRect = table.getBoundingClientRect()
    const next = []
    for (let i = 0; i < cells.length; i++) {
      const rect = cells[i].getBoundingClientRect()
      next.push({
        idx: i,
        left: rect.right - wrapRect.left,
        top: tableRect.top - wrapRect.top,
        height: tableRect.height,
        isLast: i === cells.length - 1,
      })
    }
    setHandles(next)
  }, [])

  useEffect(() => {
    const root = editableRef.current
    if (!root) return
    if (document.activeElement !== root && root.innerHTML !== (rawHtml || '')) {
      root.innerHTML = rawHtml || ''
    }
    syncColGroup(colWidths)
    const raf = requestAnimationFrame(measureHandles)
    return () => cancelAnimationFrame(raf)
  }, [rawHtml, colWidths, syncColGroup, measureHandles])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => measureHandles())
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [measureHandles])

  const startResize = (e, colIdx) => {
    e.preventDefault()
    e.stopPropagation()
    const root = editableRef.current
    const table = root?.querySelector('table')
    const firstRow = table?.querySelector('tr')
    if (!table || !firstRow) return
    const cells = Array.from(firstRow.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD')
    if (colIdx < 0 || colIdx >= cells.length) return

    const totalW = table.getBoundingClientRect().width || 1
    const startWidths = cells.map((c) => c.getBoundingClientRect().width)
    const startX = e.clientX
    const minPx = Math.max(36, totalW * 0.06)
    const isLastCol = colIdx === cells.length - 1
    let latestPcts = latestWidthsRef.current

    setActiveDragIdx(colIdx)

    const onMove = (moveEv) => {
      const dx = moveEv.clientX - startX
      let nextPx
      if (isLastCol) {
        nextPx = startWidths.map((w, i) => (i === colIdx ? Math.max(minPx, w + dx) : w))
      } else {
        const maxGrow = startWidths[colIdx + 1] - minPx
        const maxShrink = -(startWidths[colIdx] - minPx)
        const clampedDx = Math.max(maxShrink, Math.min(maxGrow, dx))
        nextPx = startWidths.map((w, i) => {
          if (i === colIdx) return w + clampedDx
          if (i === colIdx + 1) return w - clampedDx
          return w
        })
      }
      const nextTotalW = nextPx.reduce((a, b) => a + b, 0) || 1
      latestPcts = nextPx.map((px) => `${Math.round((px / nextTotalW) * 1000) / 10}%`)
      syncColGroup(latestPcts)
      measureHandles()
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setActiveDragIdx(-1)
      if (Array.isArray(latestPcts) && latestPcts.length > 0) {
        onChangeColWidths(latestPcts)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: '0.73rem', opacity: 0.78 }}>
        💡 कॉलम की चौड़ाई बदलने के लिए कॉलम के बीच की नीली लाइन को पकड़कर बाएँ/दाएँ खींचें
      </div>
      <div ref={wrapRef} style={{ position: 'relative' }}>
        <div
          ref={editableRef}
          className="admin-pasted-table-preview"
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => onChangeHtml(e.currentTarget.innerHTML)}
        />
        {handles.map((h) => (
          <div
            key={h.idx}
            role="separator"
            aria-orientation="vertical"
            title={
              h.isLast
                ? `अंतिम कॉलम (${h.idx + 1}) की चौड़ाई बदलें`
                : `कॉलम ${h.idx + 1} और ${h.idx + 2} के बीच की चौड़ाई बदलें`
            }
            onPointerDown={(e) => startResize(e, h.idx)}
            style={{
              position: 'absolute',
              left: `${h.left - 5}px`,
              top: `${Math.max(0, h.top)}px`,
              height: `${Math.max(24, h.height)}px`,
              width: 10,
              cursor: 'col-resize',
              zIndex: 5,
              display: 'flex',
              justifyContent: 'center',
              touchAction: 'none',
            }}
          >
            <span
              style={{
                width: activeDragIdx === h.idx ? 3 : 2,
                height: '100%',
                background: activeDragIdx === h.idx ? '#3b82f6' : 'rgba(59, 130, 246, 0.45)',
                borderRadius: 2,
                transition: 'background 0.12s ease',
              }}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

const InteractiveCardBuilder = forwardRef(function InteractiveCardBuilder(
  {
    value,
    onChange,
    allowPdfUpload = false,
    canvasMode = false,
    onQuizSavedOverride = null,
    quizDefaults = null,
    hideUi = false,
  },
  ref,
) {
  const card = value && typeof value === 'object' ? { ...DEFAULT_CARD, ...value } : { ...DEFAULT_CARD }
  const dates = Array.isArray(card.dates) ? card.dates : []
  const buttons = Array.isArray(card.buttons) ? card.buttons : []
  const tables = Array.isArray(card.tables) ? card.tables : []

  const [dragDateIdx, setDragDateIdx] = useState(null)
  const [dragBtnIdx, setDragBtnIdx] = useState(null)
  const [pasteTableOpen, setPasteTableOpen] = useState(false)
  const [pdfUploading, setPdfUploading] = useState(false)
  const [pdfUploadError, setPdfUploadError] = useState('')
  const [quizModalOpen, setQuizModalOpen] = useState(false)
  const pdfInputRef = useRef(null)

  const handleD1PdfFilesSelected = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    if (!WORKER_API_URL) {
      setPdfUploadError('Worker API URL कॉन्फ़िगर नहीं है।')
      return
    }
    setPdfUploading(true)
    setPdfUploadError('')
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) {
        throw new Error('कृपया एडमिन के रूप में पुनः लॉगिन करें।')
      }
      const addedButtons = []
      for (const file of files) {
        const fd = new FormData()
        fd.append('file', file)
        const res = await fetch(`${WORKER_API_URL}/api/d1/pdf/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.ok || !data?.url) {
          throw new Error(data?.error || `${file.name} अपलोड करने में त्रुटि हुई।`)
        }
        addedButtons.push({
          label: String(data.name || file.name || 'PDF File').replace(/\.pdf$/i, ''),
          url: data.url,
          fileName: data.name || file.name || '',
          description: `PDF (${Math.max(1, Math.round((data.size || file.size || 0) / 1024))} KB • D1)`,
          icon: 'download',
          tone: 'indigo',
          styleVariant: 'solid',
          d1FileId: data.id,
        })
      }
      if (addedButtons.length > 0) {
        update({ buttons: [...buttons, ...addedButtons] })
      }
    } catch (err) {
      setPdfUploadError(err?.message || 'PDF अपलोड विफल रहा।')
    } finally {
      setPdfUploading(false)
    }
  }

  function update(patch) {
    onChange({ ...card, ...patch })
  }

  useImperativeHandle(
    ref,
    () => ({
      addTitle: () => {
        update({
          enabled: true,
          buttons: [...buttons, { isHeading: true, headingType: 'title', label: '' }],
        })
      },
      addSubtitle: () => {
        update({
          enabled: true,
          buttons: [...buttons, { isHeading: true, headingType: 'subtitle', label: '' }],
        })
      },
      addButton: () => {
        update({
          enabled: true,
          buttons: [
            ...buttons,
            {
              isBreak: false,
              isHeading: false,
              label: '',
              url: '',
              description: '',
              tone: 'primary',
              styleVariant: 'solid',
              icon: 'download',
            },
          ],
        })
      },
      openQuizModal: () => {
        if (!onQuizSavedOverride && !card.enabled) {
          update({ enabled: true })
        }
        setQuizModalOpen(true)
      },
      addPageBreak: () => {
        update({
          enabled: true,
          buttons: [...buttons, { isBreak: true, label: '', showLine: true, thickness: 2, gapY: 10 }],
        })
      },
      addTable: () => {
        update({
          enabled: true,
          tables: [
            ...tables,
            {
              id: `tbl_${Date.now().toString(36)}`,
              mode: 'grid',
              rawHtml: '',
              colWidths: ['', ''],
              title: '',
              headers: ['विषय / टॉपिक', 'मुख्य बिंदु'],
              rows: [
                ['', ''],
                ['', ''],
              ],
              striped: true,
              bordered: true,
              compact: false,
              align: 'left',
              headerBg: 'indigo',
              fontSize: 'md',
              wrapText: true,
            },
          ],
        })
      },
      togglePasteTable: () => {
        if (!card.enabled) {
          update({ enabled: true })
        }
        setPasteTableOpen((prev) => !prev)
      },
    }),
    [card, buttons, tables],
  )

  const hasAnyCanvasItems =
    dates.length > 0 || buttons.length > 0 || tables.length > 0 || pasteTableOpen

  if ((hideUi || (canvasMode && !hasAnyCanvasItems)) && !quizModalOpen) {
    return null
  }

  return (
    <div
      style={
        canvasMode
          ? {
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              color: 'var(--text, #0f172a)',
            }
          : {
              border: '1.5px solid var(--border, #cbd5e1)',
              borderRadius: 12,
              padding: 14,
              marginBottom: 14,
              background: 'var(--surface-2, #f8fafc)',
              color: 'var(--text, #0f172a)',
            }
      }
    >
      {!canvasMode ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 700,
              fontSize: '0.94rem',
              cursor: 'pointer',
              margin: 0,
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(card.enabled)}
              onChange={(e) => update({ enabled: e.target.checked })}
              style={{ width: 'auto' }}
            />
            <Sparkles size={16} />
            <span>इंटरैक्टिव कार्ड मोड (Interactive Exam / Info Card)</span>
          </label>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted, #64748b)' }}>
            तिथियाँ, शेष दिन, पेज ब्रेक और रंगीन बटन बॉक्स बनाने के लिए चालू करें
          </span>
        </div>
      ) : null}

      {card.enabled || canvasMode ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: canvasMode ? 0 : 12 }}>
          {!canvasMode ? (
            <div className="qz-form-grid">
              <div className="cms-field">
                <label>कार्ड शीर्षक (Title — टॉप लेफ्ट में दिखेगा)</label>
                <input
                  type="text"
                  placeholder="उदा. UPESSC या मुख्य शीर्षक (खाली छोड़ने पर नहीं दिखेगा)"
                  value={card.title || ''}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </div>
              <div className="cms-field">
                <label>हाइलाइट बैज (जैसे: UPTET 2.0 2026)</label>
                <input
                  type="text"
                  placeholder="उदा. विज्ञापन संख्या 10/2026"
                  value={card.badge || ''}
                  onChange={(e) => update({ badge: e.target.value })}
                />
              </div>
              <div className="cms-field">
                <label>उपशीर्षक / विज्ञापन विवरण</label>
                <input
                  type="text"
                  placeholder="उदा. विज्ञापन संख्या 10/2026 उ.प्र. शिक्षक पात्रता परीक्षा"
                  value={card.subtitle || ''}
                  onChange={(e) => update({ subtitle: e.target.value })}
                />
              </div>
              <div className="cms-field">
                <label>कार्ड थीम / स्टाइल (Card Style)</label>
                <select
                  value={card.cardStyle || 'indigo'}
                  onChange={(e) => update({ cardStyle: e.target.value })}
                >
                  {THEME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {/* Dates list */}
          {!canvasMode || dates.length > 0 ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                <Calendar size={14} /> महत्वपूर्ण तिथियाँ ({dates.length})
              </strong>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => update({ dates: [...dates, { isBreak: false, label: '', dates: [''], note: '' }] })}
                >
                  <Plus size={13} />
                  <span>तिथि जोड़ें</span>
                </button>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() =>
                    update({
                      dates: [...dates, { isBreak: true, label: '', showLine: true, thickness: 2, gapY: 10 }],
                    })
                  }
                >
                  <Minus size={13} />
                  <span>पेज ब्रेक</span>
                </button>
              </div>
            </div>

            {dates.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                &quot;+ तिथि जोड़ें&quot; पर क्लिक करें (एक ही बॉक्स में कई तिथियाँ जोड़ने के लिए + आइकन मिलेगा)।
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {dates.map((d, idx) => {
                  if (d.isBreak) {
                    return (
                      <BreakRowEditor
                        key={idx}
                        item={d}
                        idx={idx}
                        total={dates.length}
                        onUpdate={(updated) => {
                          const next = [...dates]
                          next[idx] = updated
                          update({ dates: next })
                        }}
                        onMove={(from, to) => update({ dates: reorderList(dates, from, to) })}
                        onDelete={(i) => update({ dates: dates.filter((_, j) => j !== i) })}
                        onDragStart={setDragDateIdx}
                        onDrop={(toIdx) => {
                          if (dragDateIdx !== null) {
                            update({ dates: reorderList(dates, dragDateIdx, toIdx) })
                            setDragDateIdx(null)
                          }
                        }}
                      />
                    )
                  }

                  const rowDates =
                    Array.isArray(d.dates) && d.dates.length > 0
                      ? d.dates
                      : [d.date || '']

                  return (
                    <div
                      key={idx}
                      draggable
                      onDragStart={() => setDragDateIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragDateIdx !== null) {
                          update({ dates: reorderList(dates, dragDateIdx, idx) })
                          setDragDateIdx(null)
                        }
                      }}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'auto 1.15fr 1.1fr 0.9fr auto',
                        gap: 6,
                        alignItems: 'start',
                        padding: 6,
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                      }}
                    >
                      <span title="ऊपर/नीचे ड्रैग करें" style={{ cursor: 'grab', paddingTop: 6, opacity: 0.55 }}>
                        <GripVertical size={15} />
                      </span>
                      <input
                        type="text"
                        placeholder="लेबल (उदा. परीक्षा तिथि)"
                        value={d.label || ''}
                        onChange={(e) => {
                          const next = [...dates]
                          next[idx] = { ...d, label: e.target.value }
                          update({ dates: next })
                        }}
                      />

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {rowDates.map((dtVal, dtIdx) => (
                          <div key={dtIdx} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="date"
                              value={dtVal}
                              style={{ flex: 1 }}
                              onChange={(e) => {
                                const nextRowDates = [...rowDates]
                                nextRowDates[dtIdx] = e.target.value
                                const next = [...dates]
                                next[idx] = { ...d, date: nextRowDates[0] || '', dates: nextRowDates }
                                update({ dates: next })
                              }}
                            />
                            {dtIdx === 0 ? (
                              <button
                                type="button"
                                className="admin-icon-btn"
                                title="इसी बॉक्स में एक और तिथि जोड़ें"
                                onClick={() => {
                                  const next = [...dates]
                                  next[idx] = { ...d, dates: [...rowDates, ''] }
                                  update({ dates: next })
                                }}
                              >
                                <Plus size={13} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="admin-icon-btn"
                                title="यह तिथि हटाएं"
                                onClick={() => {
                                  const nextRowDates = rowDates.filter((_, i) => i !== dtIdx)
                                  const next = [...dates]
                                  next[idx] = { ...d, date: nextRowDates[0] || '', dates: nextRowDates }
                                  update({ dates: next })
                                }}
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      <input
                        type="text"
                        placeholder="नोट (वैकल्पिक)"
                        value={d.note || ''}
                        onChange={(e) => {
                          const next = [...dates]
                          next[idx] = { ...d, note: e.target.value }
                          update({ dates: next })
                        }}
                      />

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          title="ऊपर ले जाएं"
                          disabled={idx === 0}
                          onClick={() => update({ dates: reorderList(dates, idx, idx - 1) })}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          title="नीचे ले जाएं"
                          disabled={idx === dates.length - 1}
                          onClick={() => update({ dates: reorderList(dates, idx, idx + 1) })}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          title="बॉक्स हटाएं"
                          onClick={() => update({ dates: dates.filter((_, i) => i !== idx) })}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          ) : null}

          {/* Buttons list */}
          {(() => {
            const insertButtonItem = (newItem, position) => {
              update({
                buttons: position === 'top' ? [newItem, ...buttons] : [...buttons, newItem],
              })
            }

            const renderButtonsToolbar = (position) => (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() =>
                    insertButtonItem(
                      {
                        isBreak: false,
                        isHeading: false,
                        label: '',
                        url: '',
                        description: '',
                        tone: 'primary',
                        styleVariant: 'solid',
                        icon: 'download',
                      },
                      position,
                    )
                  }
                >
                  <Plus size={13} />
                  <span>बटन जोड़ें</span>
                </button>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => setQuizModalOpen(true)}
                  title="Quiz / Practice जैसा क्विज बनाकर कार्ड में जोड़ें"
                >
                  <HelpCircle size={13} />
                  <span>क्विज जोड़ें</span>
                </button>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() =>
                    insertButtonItem({ isHeading: true, headingType: 'title', label: '' }, position)
                  }
                >
                  <Plus size={13} />
                  <span>Add Title</span>
                </button>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() =>
                    insertButtonItem(
                      { isHeading: true, headingType: 'subtitle', label: '' },
                      position,
                    )
                  }
                >
                  <Plus size={13} />
                  <span>Add Subtitle</span>
                </button>
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() =>
                    insertButtonItem(
                      { isBreak: true, label: '', showLine: true, thickness: 2, gapY: 10 },
                      position,
                    )
                  }
                >
                  <Minus size={13} />
                  <span>पेज ब्रेक</span>
                </button>
              </div>
            )

            return (
              !canvasMode || buttons.length > 0 ? (
              <div>
                {!canvasMode ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                    <Link2 size={14} /> एक्शन / सिलेबस बटन ({buttons.length})
                  </strong>
                  {renderButtonsToolbar('top')}
                </div>
                ) : null}

            {buttons.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                &quot;+ बटन जोड़ें&quot; से Notice, Notification, OTR/Apply, Syllabus के बटन जोड़ें।
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {buttons.map((b, idx) => {
                  if (b.isBreak) {
                    return (
                      <BreakRowEditor
                        key={idx}
                        item={b}
                        idx={idx}
                        total={buttons.length}
                        onUpdate={(updated) => {
                          const next = [...buttons]
                          next[idx] = updated
                          update({ buttons: next })
                        }}
                        onMove={(from, to) => update({ buttons: reorderList(buttons, from, to) })}
                        onDelete={(i) => update({ buttons: buttons.filter((_, j) => j !== i) })}
                        onDragStart={setDragBtnIdx}
                        onDrop={(toIdx) => {
                          if (dragBtnIdx !== null) {
                            update({ buttons: reorderList(buttons, dragBtnIdx, toIdx) })
                            setDragBtnIdx(null)
                          }
                        }}
                      />
                    )
                  }

                  if (b.isHeading) {
                    const isSub = b.headingType === 'subtitle'
                    return (
                      <div
                        key={idx}
                        draggable
                        onDragStart={() => setDragBtnIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragBtnIdx !== null) {
                            update({ buttons: reorderList(buttons, dragBtnIdx, idx) })
                            setDragBtnIdx(null)
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border, #cbd5e1)',
                          background: isSub ? 'rgba(99, 102, 241, 0.05)' : 'rgba(99, 102, 241, 0.1)',
                          cursor: 'grab',
                        }}
                      >
                        <GripVertical size={15} style={{ opacity: 0.65, flexShrink: 0 }} />
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {isSub ? '📝 Subtitle' : '📌 Title'}
                        </span>
                        <input
                          type="text"
                          placeholder={isSub ? 'उपशीर्षक लिखें...' : 'सेक्शन शीर्षक (Title) लिखें...'}
                          value={b.label || ''}
                          style={{ flex: 1, fontWeight: isSub ? 500 : 700 }}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, label: e.target.value }
                            update({ buttons: next })
                          }}
                        />
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="ऊपर ले जाएं"
                            disabled={idx === 0}
                            onClick={() => update({ buttons: reorderList(buttons, idx, idx - 1) })}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="नीचे ले जाएं"
                            disabled={idx === buttons.length - 1}
                            onClick={() => update({ buttons: reorderList(buttons, idx, idx + 1) })}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="हटाएं"
                            onClick={() => update({ buttons: buttons.filter((_, i) => i !== idx) })}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div
                      key={idx}
                      draggable
                      onDragStart={() => setDragBtnIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragBtnIdx !== null) {
                          update({ buttons: reorderList(buttons, dragBtnIdx, idx) })
                          setDragBtnIdx(null)
                        }
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                        padding: 6,
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                      }}
                    >
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'auto 1fr 1.1fr 0.7fr 0.7fr 0.7fr auto',
                          gap: 5,
                          alignItems: 'center',
                        }}
                      >
                        <span title="ऊपर/नीचे ड्रैग करें" style={{ cursor: 'grab', opacity: 0.55 }}>
                          <GripVertical size={15} />
                        </span>
                        <input
                          type="text"
                          placeholder="बटन का नाम"
                          value={b.label || ''}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, label: e.target.value }
                            update({ buttons: next })
                          }}
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={b.url || ''}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, url: e.target.value }
                            update({ buttons: next })
                          }}
                        />
                        <select
                          title="बटन के आगे का आइकन"
                          value={b.icon || 'external'}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, icon: e.target.value }
                            update({ buttons: next })
                          }}
                        >
                          <option value="download">⬇ डाउनलोड</option>
                          <option value="external">↗ लिंक</option>
                          <option value="file">📄 PDF / फाइल</option>
                          <option value="check">✓ आवेदन / OTR</option>
                          <option value="book">📖 सिलेबस</option>
                          <option value="calendar">📅 तिथि</option>
                          <option value="sparkles">✨ नया / स्टार</option>
                          <option value="link">🔗 URL</option>
                          <option value="none">कोई आइकन नहीं</option>
                        </select>
                        <select
                          title="बटन का रंग"
                          value={b.tone === 'primary' ? 'indigo' : b.tone === 'success' ? 'emerald' : (b.tone || 'indigo')}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, tone: e.target.value }
                            update({ buttons: next })
                          }}
                        >
                          {THEME_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                          <option value="secondary">ग्लास (Glass)</option>
                        </select>
                        <select
                          title="बटन की स्टाइल"
                          value={b.styleVariant || 'solid'}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, styleVariant: e.target.value }
                            update({ buttons: next })
                          }}
                        >
                          <option value="solid">सॉलिड</option>
                          <option value="outline">आउटलाइन</option>
                          <option value="pill">गोल पिल</option>
                          <option value="glass">ग्लास</option>
                          <option value="aurora">✨ ऑरोरा Live</option>
                        </select>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="ऊपर ले जाएं"
                            disabled={idx === 0}
                            onClick={() => update({ buttons: reorderList(buttons, idx, idx - 1) })}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="नीचे ले जाएं"
                            disabled={idx === buttons.length - 1}
                            onClick={() => update({ buttons: reorderList(buttons, idx, idx + 1) })}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            title="हटाएं"
                            onClick={() => update({ buttons: buttons.filter((_, i) => i !== idx) })}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        placeholder="बटन का संक्षिप्त विवरण (वैकल्पिक — बटन के नीचे दिखेगा)..."
                        value={b.description || ''}
                        style={{ fontSize: '0.8rem', padding: '5px 8px', marginLeft: 20 }}
                        onChange={(e) => {
                          const next = [...buttons]
                          next[idx] = { ...b, description: e.target.value }
                          update({ buttons: next })
                        }}
                      />
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 14,
                          marginLeft: 20,
                          fontSize: '0.78rem',
                        }}
                      >
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={Boolean(b.shimmer)}
                            onChange={(e) => {
                              const next = [...buttons]
                              next[idx] = { ...b, shimmer: e.target.checked }
                              update({ buttons: next })
                            }}
                          />
                          <span>✨ शिमर (Shimmer)</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={Boolean(b.liveDot)}
                            onChange={(e) => {
                              const next = [...buttons]
                              next[idx] = { ...b, liveDot: e.target.checked }
                              update({ buttons: next })
                            }}
                          />
                          <span>🟢 ब्लिंक डॉट (Blink Dot)</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={Boolean(b.liveBadge)}
                            onChange={(e) => {
                              const next = [...buttons]
                              next[idx] = { ...b, liveBadge: e.target.checked }
                              update({ buttons: next })
                            }}
                          />
                          <span>Live बैज</span>
                        </label>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
                {!canvasMode && buttons.length > 0 ? (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                    {renderButtonsToolbar('bottom')}
                  </div>
                ) : null}
              </div>
              ) : null
            )
          })()}

          {/* Tables Builder */}
          {!canvasMode || tables.length > 0 || pasteTableOpen ? (
          <div
            style={{
              borderTop: canvasMode ? 'none' : '1px solid var(--border, #cbd5e1)',
              paddingTop: canvasMode ? 0 : 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {!canvasMode ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                <Table2 size={15} /> टेबल / तालिकाएं ({tables.length})
              </strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={() =>
                    update({
                      tables: [
                        ...tables,
                        {
                          id: `tbl_${Date.now().toString(36)}`,
                          mode: 'grid',
                          rawHtml: '',
                          colWidths: ['', ''],
                          title: '',
                          headers: ['विषय / टॉपिक', 'मुख्य बिंदु'],
                          rows: [
                            ['', ''],
                            ['', ''],
                          ],
                          striped: true,
                          bordered: true,
                          compact: false,
                          align: 'left',
                          headerBg: 'indigo',
                          fontSize: 'md',
                          wrapText: true,
                        },
                      ],
                    })
                  }
                >
                  <Plus size={14} /> टेबल जोड़ें
                </button>
                <button
                  type="button"
                  className="admin-secondary-btn"
                  onClick={() => setPasteTableOpen((prev) => !prev)}
                  style={{
                    borderColor: pasteTableOpen ? '#3b82f6' : undefined,
                    color: pasteTableOpen ? '#2563eb' : undefined,
                  }}
                >
                  <ClipboardPaste size={14} /> टेबल पेस्ट करें
                </button>
                {allowPdfUpload ? (
                  <>
                    <input
                      ref={pdfInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      multiple
                      style={{ display: 'none' }}
                      onChange={handleD1PdfFilesSelected}
                    />
                    <button
                      type="button"
                      className="admin-secondary-btn"
                      disabled={pdfUploading}
                      onClick={() => pdfInputRef.current?.click()}
                      title="PDF फाइल अपलोड करें (Cloudflare D1 स्टोरेज में सेव होगी)"
                    >
                      <FileUp size={14} /> {pdfUploading ? 'अपलोड हो रहा है...' : 'अपलोड फाइल'}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            ) : null}
            {pdfUploadError ? (
              <div style={{ fontSize: '0.78rem', color: '#ef4444', fontWeight: 600 }}>
                {pdfUploadError}
              </div>
            ) : null}

            {pasteTableOpen ? (
              <div
                style={{
                  border: '1.5px dashed #3b82f6',
                  borderRadius: 10,
                  padding: 12,
                  background: 'rgba(59, 130, 246, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    Word, Excel, Google Docs या किसी वेबसाइट से कॉपी की गई टेबल यहाँ पेस्ट करें (Ctrl+V):
                  </span>
                  <button
                    type="button"
                    className="admin-icon-btn"
                    onClick={() => setPasteTableOpen(false)}
                    title="बंद करें"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div
                  contentEditable
                  suppressContentEditableWarning
                  onPaste={(e) => {
                    e.preventDefault()
                    const htmlData = e.clipboardData?.getData('text/html') || ''
                    const plainData = e.clipboardData?.getData('text/plain') || ''
                    let tableHtml = ''
                    let colCount = 2

                    if (htmlData) {
                      const doc = new DOMParser().parseFromString(htmlData, 'text/html')
                      const foundTable = doc.querySelector('table')
                      if (foundTable) {
                        foundTable.querySelectorAll('script, style').forEach((el) => el.remove())
                        foundTable.querySelectorAll('tr').forEach((tr) => {
                          const txt = (tr.textContent || '').replace(/\u00a0/g, ' ').trim()
                          if (!txt && !tr.querySelector('img')) tr.remove()
                        })
                        const firstRow = foundTable.querySelector('tr')
                        if (firstRow) {
                          colCount = Math.max(1, firstRow.querySelectorAll('th, td').length)
                        }
                        tableHtml = foundTable.outerHTML
                      }
                    }

                    if (!tableHtml && plainData.trim()) {
                      const lines = plainData
                        .trim()
                        .split(/\r?\n/)
                        .map((ln) => ln.split('\t'))
                      colCount = Math.max(1, ...lines.map((r) => r.length))
                      const trs = lines
                        .map(
                          (r, rIdx) =>
                            `<tr>${r
                              .map((cell) => {
                                const tag = rIdx === 0 ? 'th' : 'td'
                                const esc = cell
                                  .replace(/&/g, '&amp;')
                                  .replace(/</g, '&lt;')
                                  .replace(/>/g, '&gt;')
                                return `<${tag}>${esc}</${tag}>`
                              })
                              .join('')}</tr>`,
                        )
                        .join('')
                      tableHtml = `<table>${trs}</table>`
                    }

                    if (!tableHtml) return
                    update({
                      tables: [
                        ...tables,
                        {
                          id: `tbl_${Date.now().toString(36)}`,
                          mode: 'html',
                          rawHtml: tableHtml,
                          colWidths: Array(colCount).fill(''),
                          title: '',
                          headers: Array.from({ length: colCount }, (_, i) => `कॉलम ${i + 1}`),
                          rows: [],
                          striped: true,
                          bordered: true,
                          compact: false,
                          align: 'left',
                          headerBg: 'indigo',
                          fontSize: 'md',
                          wrapText: true,
                        },
                      ],
                    })
                    setPasteTableOpen(false)
                  }}
                  style={{
                    minHeight: 76,
                    padding: '12px 14px',
                    borderRadius: 8,
                    border: '1px solid var(--border, #cbd5e1)',
                    background: 'var(--input-bg, #ffffff)',
                    color: 'var(--text, #64748b)',
                    fontSize: '0.84rem',
                    outline: 'none',
                  }}
                >
                  यहाँ क्लिक करें और टेबल पेस्ट करें (Ctrl+V)... फॉर्मेटिंग सहित अपने आप जुड़ जाएगी।
                </div>
              </div>
            ) : null}

            {tables.map((tbl, tIdx) => {
              const isHtmlTable = tbl.mode === 'html' && Boolean(tbl.rawHtml)
              const headers = Array.isArray(tbl.headers) ? tbl.headers : ['कॉलम 1', 'कॉलम 2']
              const rows = (Array.isArray(tbl.rows) ? tbl.rows : []).map((r) =>
                Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : [],
              )
              const colCount = Math.max(1, isHtmlTable ? (Array.isArray(tbl.colWidths) && tbl.colWidths.length > 0 ? tbl.colWidths.length : headers.length) : headers.length)
              const colWidths = Array.from({ length: colCount }, (_, i) => (Array.isArray(tbl.colWidths) ? tbl.colWidths[i] || '' : ''))
              const updateTable = (patch) => {
                const next = tables.map((item, i) => (i === tIdx ? { ...item, ...patch } : item))
                update({ tables: next })
              }
              const addCol = () => {
                const nextHeaders = [...headers, `कॉलम ${headers.length + 1}`]
                const nextRows = rows.map((r) => [...r, ''])
                updateTable({ headers: nextHeaders, rows: nextRows, colWidths: [...colWidths, ''] })
              }
              const removeCol = (colIdx) => {
                if (headers.length <= 1) return
                const nextHeaders = headers.filter((_, i) => i !== colIdx)
                const nextRows = rows.map((r) => r.filter((_, i) => i !== colIdx))
                const nextWidths = colWidths.filter((_, i) => i !== colIdx)
                updateTable({ headers: nextHeaders, rows: nextRows, colWidths: nextWidths })
              }
              const addRow = () => {
                updateTable({ rows: [...rows, headers.map(() => '')] })
              }
              const removeRow = (rowIdx) => {
                updateTable({ rows: rows.filter((_, i) => i !== rowIdx) })
              }

              return (
                <div
                  key={tbl.id || tIdx}
                  style={{
                    border: '1px solid var(--border, #cbd5e1)',
                    borderRadius: 10,
                    padding: 10,
                    background: 'var(--surface-2, rgba(148, 163, 184, 0.05))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {/* Left-to-Right Table Formatting Toolbar */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      overflowX: 'auto',
                      flexWrap: 'wrap',
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border, #cbd5e1)',
                      background: 'var(--card-bg, #ffffff)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                      {isHtmlTable ? `पेस्ट टेबल #${tIdx + 1}` : `टेबल #${tIdx + 1}`}
                    </strong>
                    {!isHtmlTable ? (
                      <>
                        <button type="button" className="admin-secondary-btn" style={{ padding: '3px 8px', fontSize: '0.75rem' }} onClick={addCol}>
                          + कॉलम
                        </button>
                        <button type="button" className="admin-secondary-btn" style={{ padding: '3px 8px', fontSize: '0.75rem' }} onClick={addRow}>
                          + पंक्ति
                        </button>
                      </>
                    ) : null}
                    <select
                      title="टेबल थीम (Table Theme)"
                      value={tbl.tableTheme || 'none'}
                      onChange={(e) => updateTable({ tableTheme: e.target.value })}
                      style={{ padding: '3px 6px', fontSize: '0.75rem' }}
                    >
                      <option value="none">थीम: डिफ़ॉल्ट</option>
                      {THEME_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <select
                      title="हेडर रंग"
                      value={tbl.headerBg || 'indigo'}
                      onChange={(e) => updateTable({ headerBg: e.target.value })}
                      style={{ padding: '3px 6px', fontSize: '0.75rem' }}
                    >
                      <option value="indigo">हेडर: इंडिगो</option>
                      <option value="emerald">हेडर: हरा</option>
                      <option value="amber">हेडर: सुनहरा</option>
                      <option value="rose">हेडर: गुलाबी</option>
                      <option value="slate">हेडर: स्लेट</option>
                    </select>
                    <select
                      title="टेक्स्ट अलाइन"
                      value={tbl.align || 'left'}
                      onChange={(e) => updateTable({ align: e.target.value })}
                      style={{ padding: '3px 6px', fontSize: '0.75rem' }}
                    >
                      <option value="left">अलाइन: बाएँ</option>
                      <option value="center">अलाइन: बीच में</option>
                      <option value="right">अलाइन: दाएँ</option>
                    </select>
                    <select
                      title="फ़ॉन्ट साइज"
                      value={tbl.fontSize || 'md'}
                      onChange={(e) => updateTable({ fontSize: e.target.value })}
                      style={{ padding: '3px 6px', fontSize: '0.75rem' }}
                    >
                      <option value="sm">साइज: छोटा</option>
                      <option value="md">साइज: सामान्य</option>
                      <option value="lg">साइज: बड़ा</option>
                    </select>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={tbl.striped !== false} onChange={(e) => updateTable({ striped: e.target.checked })} />
                      <span>Striped</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={tbl.bordered !== false} onChange={(e) => updateTable({ bordered: e.target.checked })} />
                      <span>Border</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={Boolean(tbl.compact)} onChange={(e) => updateTable({ compact: e.target.checked })} />
                      <span>Compact</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={tbl.wrapText !== false} onChange={(e) => updateTable({ wrapText: e.target.checked })} />
                      <span>Wrap</span>
                    </label>
                    <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <button
                        type="button"
                        className="admin-icon-btn"
                        disabled={tIdx === 0}
                        title="ऊपर"
                        onClick={() => update({ tables: reorderList(tables, tIdx, tIdx - 1) })}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn"
                        disabled={tIdx === tables.length - 1}
                        title="नीचे"
                        onClick={() => update({ tables: reorderList(tables, tIdx, tIdx + 1) })}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn"
                        title="टेबल हटाएं"
                        onClick={() => update({ tables: tables.filter((_, i) => i !== tIdx) })}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Column Widths Adjuster */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      fontSize: '0.76rem',
                      padding: '5px 8px',
                      borderRadius: 7,
                      background: 'rgba(59, 130, 246, 0.05)',
                      border: '1px solid var(--border, #cbd5e1)',
                    }}
                  >
                    <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>कॉलम विड्थ:</span>
                    {colWidths.map((w, cIdx) => (
                      <label key={cIdx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0 }}>
                        <span>Col {cIdx + 1}:</span>
                        <input
                          type="text"
                          value={w}
                          placeholder="auto / 25% / 140px"
                          onChange={(e) => {
                            const nextW = colWidths.map((val, wi) => (wi === cIdx ? e.target.value : val))
                            updateTable({ colWidths: nextW })
                          }}
                          style={{ width: 92, padding: '2px 6px', fontSize: '0.75rem' }}
                        />
                      </label>
                    ))}
                  </div>

                  {/* Table Title */}
                  <input
                    type="text"
                    placeholder="टेबल का शीर्षक (वैकल्पिक — जैसे: दिसंबर 2026 प्रमुख नियुक्तियां)"
                    value={tbl.title || ''}
                    onChange={(e) => updateTable({ title: e.target.value })}
                    style={{ fontSize: '0.84rem', padding: '6px 9px' }}
                  />

                  {/* Pasted HTML Table OR Editable Grid */}
                  {isHtmlTable ? (
                    <ResizablePastedTablePreview
                      rawHtml={tbl.rawHtml}
                      colWidths={colWidths}
                      onChangeHtml={(nextHtml) => updateTable({ rawHtml: nextHtml })}
                      onChangeColWidths={(nextWidths) => updateTable({ colWidths: nextWidths })}
                    />
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 320 }}>
                      <thead>
                        <tr>
                          {headers.map((h, cIdx) => (
                            <th key={cIdx} style={{ padding: 3, border: '1px solid var(--border, #cbd5e1)', background: 'rgba(59, 130, 246, 0.1)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                <input
                                  type="text"
                                  value={h}
                                  placeholder={`कॉलम ${cIdx + 1}`}
                                  onChange={(e) => {
                                    const nextH = headers.map((v, i) => (i === cIdx ? e.target.value : v))
                                    updateTable({ headers: nextH })
                                  }}
                                  style={{ width: '100%', fontWeight: 700, fontSize: '0.8rem', padding: '4px 6px' }}
                                />
                                {headers.length > 1 ? (
                                  <button
                                    type="button"
                                    className="admin-icon-btn"
                                    title="कॉलम हटाएं"
                                    onClick={() => removeCol(cIdx)}
                                    style={{ padding: 2 }}
                                  >
                                    <X size={12} />
                                  </button>
                                ) : null}
                              </div>
                            </th>
                          ))}
                          <th style={{ width: 28 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {headers.map((_, cIdx) => (
                              <td key={cIdx} style={{ padding: 3, border: '1px solid var(--border, #cbd5e1)' }}>
                                <input
                                  type="text"
                                  value={row[cIdx] ?? ''}
                                  placeholder="..."
                                  onChange={(e) => {
                                    const nextRows = rows.map((r, ri) =>
                                      ri === rIdx ? r.map((cell, ci) => (ci === cIdx ? e.target.value : cell)) : r,
                                    )
                                    updateTable({ rows: nextRows })
                                  }}
                                  style={{ width: '100%', fontSize: '0.8rem', padding: '4px 6px' }}
                                />
                              </td>
                            ))}
                            <td style={{ textAlign: 'center', padding: 2 }}>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                title="पंक्ति हटाएं"
                                onClick={() => removeRow(rIdx)}
                              >
                                <X size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  )}

                  {/* Buttons Below Table */}
                  {(() => {
                    const tblButtons = Array.isArray(tbl.buttons) ? tbl.buttons : []
                    return (
                      <div
                        style={{
                          borderTop: '1px dashed var(--border, #cbd5e1)',
                          paddingTop: 8,
                          marginTop: 4,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Link2 size={13} /> टेबल के नीचे के बटन ({tblButtons.length})
                          </span>
                          <button
                            type="button"
                            className="admin-secondary-btn"
                            style={{ padding: '3px 9px', fontSize: '0.76rem' }}
                            onClick={() =>
                              updateTable({
                                buttons: [
                                  ...tblButtons,
                                  {
                                    label: '',
                                    url: '',
                                    description: '',
                                    tone: 'primary',
                                    styleVariant: 'solid',
                                    icon: 'external',
                                    shimmer: false,
                                    liveDot: false,
                                    liveBadge: false,
                                  },
                                ],
                              })
                            }
                          >
                            <Plus size={13} /> बटन जोड़ें
                          </button>
                        </div>
                        {tblButtons.map((tb, bIdx) => (
                          <div
                            key={bIdx}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 5,
                              padding: 6,
                              borderRadius: 8,
                              border: '1px solid var(--border, #cbd5e1)',
                              background: 'var(--card-bg, #ffffff)',
                            }}
                          >
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1.1fr 0.7fr 0.7fr 0.7fr auto',
                                gap: 5,
                                alignItems: 'center',
                              }}
                            >
                              <input
                                type="text"
                                placeholder="बटन का नाम"
                                value={tb.label || ''}
                                onChange={(e) => {
                                  const next = [...tblButtons]
                                  next[bIdx] = { ...tb, label: e.target.value }
                                  updateTable({ buttons: next })
                                }}
                              />
                              <input
                                type="url"
                                placeholder="https://..."
                                value={tb.url || ''}
                                onChange={(e) => {
                                  const next = [...tblButtons]
                                  next[bIdx] = { ...tb, url: e.target.value }
                                  updateTable({ buttons: next })
                                }}
                              />
                              <select
                                value={tb.icon || 'external'}
                                onChange={(e) => {
                                  const next = [...tblButtons]
                                  next[bIdx] = { ...tb, icon: e.target.value }
                                  updateTable({ buttons: next })
                                }}
                              >
                                <option value="download">⬇ डाउनलोड</option>
                                <option value="external">↗ लिंक</option>
                                <option value="file">📄 PDF</option>
                                <option value="check">✓ आवेदन</option>
                                <option value="book">📖 सिलेबस</option>
                                <option value="sparkles">✨ नया</option>
                                <option value="link">🔗 URL</option>
                                <option value="none">कोई नहीं</option>
                              </select>
                              <select
                                value={tb.tone === 'primary' ? 'indigo' : tb.tone === 'success' ? 'emerald' : (tb.tone || 'indigo')}
                                onChange={(e) => {
                                  const next = [...tblButtons]
                                  next[bIdx] = { ...tb, tone: e.target.value }
                                  updateTable({ buttons: next })
                                }}
                              >
                                {THEME_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                                <option value="secondary">ग्लास (Glass)</option>
                              </select>
                              <select
                                value={tb.styleVariant || 'solid'}
                                onChange={(e) => {
                                  const next = [...tblButtons]
                                  next[bIdx] = { ...tb, styleVariant: e.target.value }
                                  updateTable({ buttons: next })
                                }}
                              >
                                <option value="solid">सॉलिड</option>
                                <option value="outline">आउटलाइन</option>
                                <option value="pill">गोल पिल</option>
                                <option value="glass">ग्लास</option>
                                <option value="aurora">✨ ऑरोरा Live</option>
                              </select>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                <button
                                  type="button"
                                  className="admin-icon-btn"
                                  disabled={bIdx === 0}
                                  onClick={() => updateTable({ buttons: reorderList(tblButtons, bIdx, bIdx - 1) })}
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-btn"
                                  disabled={bIdx === tblButtons.length - 1}
                                  onClick={() => updateTable({ buttons: reorderList(tblButtons, bIdx, bIdx + 1) })}
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-btn"
                                  onClick={() => updateTable({ buttons: tblButtons.filter((_, i) => i !== bIdx) })}
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            </div>
                            <input
                              type="text"
                              placeholder="बटन का संक्षिप्त विवरण (वैकल्पिक)..."
                              value={tb.description || ''}
                              style={{ fontSize: '0.78rem', padding: '4px 7px' }}
                              onChange={(e) => {
                                const next = [...tblButtons]
                                next[bIdx] = { ...tb, description: e.target.value }
                                updateTable({ buttons: next })
                              }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, fontSize: '0.75rem' }}>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', margin: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(tb.shimmer)}
                                  onChange={(e) => {
                                    const next = [...tblButtons]
                                    next[bIdx] = { ...tb, shimmer: e.target.checked }
                                    updateTable({ buttons: next })
                                  }}
                                />
                                <span>✨ शिमर</span>
                              </label>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', margin: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(tb.liveDot)}
                                  onChange={(e) => {
                                    const next = [...tblButtons]
                                    next[bIdx] = { ...tb, liveDot: e.target.checked }
                                    updateTable({ buttons: next })
                                  }}
                                />
                                <span>🟢 ब्लिंक डॉट</span>
                              </label>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', margin: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(tb.liveBadge)}
                                  onChange={(e) => {
                                    const next = [...tblButtons]
                                    next[bIdx] = { ...tb, liveBadge: e.target.checked }
                                    updateTable({ buttons: next })
                                  }}
                                />
                                <span>Live बैज</span>
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )
            })}
          </div>
          ) : null}
        </div>
      ) : null}

      {quizModalOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1400,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 14,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuizModalOpen(false)
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 1180,
              maxHeight: '94vh',
              overflowY: 'auto',
              background: 'var(--card-bg, #0f172a)',
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border, #334155)',
              borderRadius: 14,
              padding: 16,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                paddingBottom: 10,
                marginBottom: 12,
                borderBottom: '1px solid var(--border, #334155)',
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '1rem' }}>
                <HelpCircle size={17} /> नया क्विज जोड़ें (Quiz / Practice इंटरफ़ेस)
              </strong>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setQuizModalOpen(false)}
                title="बंद करें"
              >
                <X size={18} />
              </button>
            </div>
            <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>क्विज इंटरफ़ेस लोड हो रहा है...</div>}>
              <LazyQuizManager
                mode={quizDefaults?.itemType || (allowPdfUpload ? 'ncert' : 'quizzes')}
                hideCategory={allowPdfUpload && quizDefaults?.itemType !== 'ncert_books'}
                defaultItemType={quizDefaults?.itemType || ''}
                defaultCategory={quizDefaults?.category || ''}
                defaultSubCategory={quizDefaults?.subCategory || ''}
                onQuizSaved={(quizInfo) => {
                  if (typeof onQuizSavedOverride === 'function') {
                    onQuizSavedOverride(quizInfo)
                    setQuizModalOpen(false)
                    return
                  }
                  update({
                    buttons: [
                      ...buttons,
                      {
                        isBreak: false,
                        isHeading: false,
                        label: quizInfo.title || 'Quiz',
                        url: quizInfo.url,
                        description: quizInfo.questionCount ? `${quizInfo.questionCount} प्रश्न` : '',
                        tone: 'emerald',
                        styleVariant: 'solid',
                        icon: 'quiz',
                      },
                    ],
                  })
                  setQuizModalOpen(false)
                }}
              />
            </Suspense>
          </div>
        </div>
      ) : null}
    </div>
  )
})

export default InteractiveCardBuilder
