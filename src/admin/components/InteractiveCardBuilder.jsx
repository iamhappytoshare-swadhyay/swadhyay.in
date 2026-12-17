import { useState } from 'react'
import { ArrowDown, ArrowUp, Calendar, GripVertical, Link2, Minus, Plus, Sparkles, X } from 'lucide-react'

const DEFAULT_CARD = {
  enabled: false,
  cardStyle: 'indigo',
  badge: '',
  subtitle: '',
  dates: [],
  buttons: [],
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
            <option value="indigo">इंडिगो-पर्पल (Indigo)</option>
            <option value="emerald">हरा-टीयल (Emerald)</option>
            <option value="sunset">नारंगी-गुलाबी (Sunset)</option>
            <option value="royal">रॉयल नीला (Royal)</option>
            <option value="ocean">गहरा ओशन (Ocean)</option>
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

export default function InteractiveCardBuilder({ value, onChange }) {
  const card = value && typeof value === 'object' ? { ...DEFAULT_CARD, ...value } : { ...DEFAULT_CARD }
  const dates = Array.isArray(card.dates) ? card.dates : []
  const buttons = Array.isArray(card.buttons) ? card.buttons : []

  const [dragDateIdx, setDragDateIdx] = useState(null)
  const [dragBtnIdx, setDragBtnIdx] = useState(null)

  function update(patch) {
    onChange({ ...card, ...patch })
  }

  return (
    <div
      style={{
        border: '1.5px solid var(--border, #cbd5e1)',
        borderRadius: 12,
        padding: 14,
        marginBottom: 14,
        background: 'var(--surface-2, #f8fafc)',
        color: 'var(--text, #0f172a)',
      }}
    >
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

      {card.enabled ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 12 }}>
          <div className="qz-form-grid">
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
                <option value="indigo">इंडिगो-पर्पल (Indigo Glow)</option>
                <option value="emerald">हरा-टीयल (Emerald Fresh)</option>
                <option value="sunset">नारंगी-गुलाबी (Sunset Warm)</option>
                <option value="royal">रॉयल नीला (Royal Blue)</option>
                <option value="ocean">गहरा ओशन (Ocean Cyan)</option>
              </select>
            </div>
          </div>

          {/* Dates list */}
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
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                    <Link2 size={14} /> एक्शन / सिलेबस बटन ({buttons.length})
                  </strong>
                  {renderButtonsToolbar('top')}
                </div>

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
                          value={b.tone || 'primary'}
                          onChange={(e) => {
                            const next = [...buttons]
                            next[idx] = { ...b, tone: e.target.value }
                            update({ buttons: next })
                          }}
                        >
                          <option value="primary">नीला</option>
                          <option value="success">हरा</option>
                          <option value="amber">सुनहरा</option>
                          <option value="rose">गुलाबी/लाल</option>
                          <option value="purple">बैंगनी</option>
                          <option value="teal">टीयल</option>
                          <option value="secondary">ग्लास</option>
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
                    </div>
                  )
                })}
              </div>
            )}
                {buttons.length > 0 ? (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                    {renderButtonsToolbar('bottom')}
                  </div>
                ) : null}
              </div>
            )
          })()}
        </div>
      ) : null}
    </div>
  )
}
