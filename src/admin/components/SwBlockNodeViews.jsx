import { useState } from 'react'
import { NodeViewWrapper } from '@tiptap/react'
import { Check, Code2, Plus, Trash2, X } from 'lucide-react'

export const SW_BLOCK_THEMES = [
  { value: 'royal', label: 'रॉयल नीला (Royal Blue)', border: '#6366f1', bg: 'rgba(99, 102, 241, 0.08)', header: '#4f46e5' },
  { value: 'indigo', label: 'इंडिगो (Indigo)', border: '#6366f1', bg: 'rgba(79, 70, 229, 0.08)', header: '#4338ca' },
  { value: 'emerald', label: 'हरा (Emerald)', border: '#10b981', bg: 'rgba(16, 185, 129, 0.08)', header: '#059669' },
  { value: 'ocean', label: 'ओशन (Ocean)', border: '#06b6d4', bg: 'rgba(6, 182, 212, 0.08)', header: '#0891b2' },
  { value: 'sunset', label: 'नारंगी (Sunset)', border: '#f97316', bg: 'rgba(249, 115, 22, 0.08)', header: '#ea580c' },
  { value: 'amber', label: 'सुनहरा (Amber)', border: '#f59e0b', bg: 'rgba(245, 158, 11, 0.08)', header: '#d97706' },
  { value: 'rose', label: 'रूबी (Rose)', border: '#f43f5e', bg: 'rgba(244, 63, 94, 0.08)', header: '#e11d48' },
  { value: 'purple', label: 'शाही बैंगनी (Purple)', border: '#7c3aed', bg: 'rgba(124, 58, 237, 0.08)', header: '#6d28d9' },
  { value: 'teal', label: 'टीयल (Teal)', border: '#14b8a6', bg: 'rgba(20, 184, 166, 0.08)', header: '#0d9488' },
  { value: 'slate', label: 'स्लेट (Slate)', border: '#64748b', bg: 'rgba(100, 116, 139, 0.08)', header: '#475569' },
]

function getThemeMeta(val) {
  return SW_BLOCK_THEMES.find((t) => t.value === val) || SW_BLOCK_THEMES[0]
}

function HtmlPasteModal({ open, initialHtml, onClose, onSave }) {
  const [draft, setDraft] = useState(initialHtml || '')
  if (!open) return null
  return (
    <div
      contentEditable={false}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.58)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(640px, 100%)',
          background: 'var(--card-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          borderRadius: 12,
          border: '1px solid var(--border, #cbd5e1)',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Code2 size={16} /> HTML कोड पेस्ट करें
          </strong>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '1px solid var(--border, #cbd5e1)',
              borderRadius: 6,
              width: 28,
              height: 28,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'inherit',
            }}
          >
            <X size={15} />
          </button>
        </div>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="यहाँ HTML कोड पेस्ट करें..."
          rows={10}
          spellCheck={false}
          style={{
            width: '100%',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.8rem',
            padding: 10,
            borderRadius: 8,
            border: '1px solid var(--border, #cbd5e1)',
            background: 'var(--input-bg, #f8fafc)',
            color: 'var(--text, #0f172a)',
            resize: 'vertical',
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'transparent',
              color: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            रद्द करें
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            style={{
              padding: '6px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            सेव करें
          </button>
        </div>
      </div>
    </div>
  )
}

function SwEffectCheckboxes({ shimmer = false, blinkDot = false, liveBadge = false, onChange }) {
  return (
    <div
      style={{
        flexBasis: '100%',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        paddingTop: 5,
        marginTop: 2,
        borderTop: '1px dashed rgba(148, 163, 184, 0.35)',
        fontSize: '0.78rem',
        fontWeight: 600,
      }}
    >
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={Boolean(shimmer)}
          onChange={(e) => onChange({ shimmer: e.target.checked })}
        />
        <span>✨ शिमर (Shimmer)</span>
      </label>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={Boolean(blinkDot)}
          onChange={(e) => onChange({ blinkDot: e.target.checked })}
        />
        <span>🟢 ब्लिंक डॉट (Blink Dot)</span>
      </label>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={Boolean(liveBadge)}
          onChange={(e) => onChange({ liveBadge: e.target.checked })}
        />
        <span>Live बैज</span>
      </label>
    </div>
  )
}

export function SwHtmlBlockView({ node, updateAttributes, deleteNode }) {
  const { title = '', theme = 'royal', rawHtml = '', shimmer = false, blinkDot = false, liveBadge = false } = node.attrs || {}
  const [modalOpen, setModalOpen] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const meta = getThemeMeta(theme)

  function handleSaveRow() {
    updateAttributes({
      title: title || '',
      theme: theme || 'royal',
      rawHtml: rawHtml || '',
      shimmer: Boolean(shimmer),
      blinkDot: Boolean(blinkDot),
      liveBadge: Boolean(liveBadge),
    })
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 1800)
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: '8px 10px',
        borderRadius: 10,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
      }}
    >
      <span
        style={{
          fontSize: '0.72rem',
          fontWeight: 800,
          color: '#ffffff',
          background: meta.header,
          padding: '3px 8px',
          borderRadius: 6,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <Code2 size={13} /> HTML
      </span>

      <input
        type="text"
        value={title}
        onChange={(e) => updateAttributes({ title: e.target.value })}
        placeholder="टाइटल लिखें..."
        style={{
          flex: '1 1 150px',
          minWidth: 120,
          padding: '5px 8px',
          borderRadius: 7,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.82rem',
        }}
      />

      <select
        value={theme}
        onChange={(e) => updateAttributes({ theme: e.target.value })}
        aria-label="HTML थीम चुनें"
        style={{
          padding: '5px 8px',
          borderRadius: 7,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.8rem',
        }}
      >
        {SW_BLOCK_THEMES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => setModalOpen(true)}
        style={{
          padding: '5px 11px',
          borderRadius: 7,
          border: `1px solid ${meta.border}`,
          background: rawHtml ? meta.header : 'var(--card-bg, #ffffff)',
          color: rawHtml ? '#ffffff' : 'var(--text, #0f172a)',
          fontSize: '0.8rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <Code2 size={13} />
        {rawHtml ? `पेस्ट HTML (${rawHtml.length} अक्षर)` : 'पेस्ट HTML'}
      </button>

      <button
        type="button"
        onClick={handleSaveRow}
        title="सेव करें"
        style={{
          padding: '5px 11px',
          borderRadius: 7,
          border: 'none',
          background: savedNotice ? '#16a34a' : '#2563eb',
          color: '#ffffff',
          fontSize: '0.8rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <Check size={13} />
        {savedNotice ? 'सेव्ड' : 'सेव'}
      </button>

      <button
        type="button"
        onClick={deleteNode}
        title="हटाएं"
        style={{
          padding: '5px 7px',
          borderRadius: 7,
          border: '1px solid rgba(220, 38, 38, 0.35)',
          background: 'transparent',
          color: '#dc2626',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
        }}
      >
        <Trash2 size={14} />
      </button>

      <SwEffectCheckboxes
        shimmer={shimmer}
        blinkDot={blinkDot}
        liveBadge={liveBadge}
        onChange={(patch) => updateAttributes(patch)}
      />

      <HtmlPasteModal
        key={modalOpen ? 'open' : 'closed'}
        open={modalOpen}
        initialHtml={rawHtml}
        onClose={() => setModalOpen(false)}
        onSave={(val) => {
          updateAttributes({ rawHtml: val })
          setModalOpen(false)
        }}
      />
    </NodeViewWrapper>
  )
}

export function SwContainerCardView({ node, updateAttributes, deleteNode }) {
  const { title = '', theme = 'royal', itemsJson = '[]' } = node.attrs || {}
  const [htmlModalIdx, setHtmlModalIdx] = useState(-1)
  const meta = getThemeMeta(theme)

  let items = []
  try {
    const parsed = JSON.parse(itemsJson || '[]')
    if (Array.isArray(parsed)) items = parsed
  } catch {
    items = []
  }

  function saveItems(next) {
    updateAttributes({ itemsJson: JSON.stringify(next) })
  }

  function addItem(kind) {
    if (!kind) return
    const id = `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    let newItem = { id, kind }
    if (kind === 'button') newItem = { ...newItem, label: '', url: '', tone: 'primary' }
    if (kind === 'html') newItem = { ...newItem, title: '', theme: theme || 'royal', rawHtml: '' }
    if (kind === 'date') newItem = { ...newItem, label: 'तिथि', value: '', sub: '' }
    if (kind === 'quiz') newItem = { ...newItem, label: 'क्विज शुरू करें', url: '/quiz' }
    if (kind === 'text') newItem = { ...newItem, text: '' }
    saveItems([...items, newItem])
  }

  function updateItem(idx, patch) {
    saveItems(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  function removeItem(idx) {
    saveItems(items.filter((_, i) => i !== idx))
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '10px 0',
        padding: 12,
        borderRadius: 12,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* Top Bar: Title Box on Top-Left, Theme + Delete on right */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          paddingBottom: 8,
          borderBottom: `1px dashed ${meta.border}`,
        }}
      >
        {/* Top-Left Title Box */}
        <input
          type="text"
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="कंटेनर टाइटल..."
          style={{
            flex: '1 1 200px',
            maxWidth: 320,
            textAlign: 'left',
            padding: '5px 9px',
            borderRadius: 7,
            border: `1px solid ${meta.border}`,
            background: 'var(--input-bg, #ffffff)',
            color: 'var(--text, #0f172a)',
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        />

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              color: '#ffffff',
              background: meta.header,
              padding: '3px 8px',
              borderRadius: 6,
            }}
          >
            कंटेनर कार्ड
          </span>
          <select
            value={theme}
            onChange={(e) => updateAttributes({ theme: e.target.value })}
            aria-label="कंटेनर थीम"
            style={{
              padding: '4px 7px',
              borderRadius: 6,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--input-bg, #ffffff)',
              color: 'var(--text, #0f172a)',
              fontSize: '0.76rem',
            }}
          >
            {SW_BLOCK_THEMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={deleteNode}
            title="कंटेनर हटाएं"
            style={{
              padding: '4px 6px',
              borderRadius: 6,
              border: '1px solid rgba(220, 38, 38, 0.35)',
              background: 'transparent',
              color: '#dc2626',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Added Elements (one after another, responsive wrap) */}
      {items.length > 0 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {items.map((item, idx) => (
            <div
              key={item.id || idx}
              style={{
                padding: '7px 9px',
                borderRadius: 8,
                border: '1px solid var(--border, #cbd5e1)',
                background: 'var(--card-bg, #ffffff)',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: 'rgba(37, 99, 235, 0.12)',
                  color: '#1d4ed8',
                  textTransform: 'uppercase',
                }}
              >
                {item.kind === 'button'
                  ? 'बटन'
                  : item.kind === 'html'
                    ? 'HTML'
                    : item.kind === 'date'
                      ? 'डेट'
                      : item.kind === 'quiz'
                        ? 'क्विज'
                        : 'नोट'}
              </span>

              {item.kind === 'button' ? (
                <>
                  <input
                    type="text"
                    value={item.label || ''}
                    onChange={(e) => updateItem(idx, { label: e.target.value })}
                    placeholder="बटन का नाम"
                    style={{ flex: '1 1 120px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <input
                    type="text"
                    value={item.url || ''}
                    onChange={(e) => updateItem(idx, { url: e.target.value })}
                    placeholder="https://..."
                    style={{ flex: '1 1 150px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <select
                    value={item.tone || 'primary'}
                    onChange={(e) => updateItem(idx, { tone: e.target.value })}
                    style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.78rem' }}
                  >
                    <option value="primary">नीला</option>
                    <option value="emerald">हरा</option>
                    <option value="amber">अम्बर</option>
                    <option value="rose">लाल/गुलाबी</option>
                    <option value="slate">स्लेट</option>
                  </select>
                  <SwEffectCheckboxes
                    shimmer={item.shimmer}
                    blinkDot={item.blinkDot}
                    liveBadge={item.liveBadge}
                    onChange={(patch) => updateItem(idx, patch)}
                  />
                </>
              ) : null}

              {item.kind === 'html' ? (
                <>
                  <input
                    type="text"
                    value={item.title || ''}
                    onChange={(e) => updateItem(idx, { title: e.target.value })}
                    placeholder="HTML टाइटल..."
                    style={{ flex: '1 1 140px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <select
                    value={item.theme || 'royal'}
                    onChange={(e) => updateItem(idx, { theme: e.target.value })}
                    style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.78rem' }}
                  >
                    {SW_BLOCK_THEMES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setHtmlModalIdx(idx)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: `1px solid ${meta.border}`,
                      background: item.rawHtml ? meta.header : 'transparent',
                      color: item.rawHtml ? '#ffffff' : 'inherit',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {item.rawHtml ? `पेस्ट HTML (${item.rawHtml.length})` : 'पेस्ट HTML'}
                  </button>
                  <SwEffectCheckboxes
                    shimmer={item.shimmer}
                    blinkDot={item.blinkDot}
                    liveBadge={item.liveBadge}
                    onChange={(patch) => updateItem(idx, patch)}
                  />
                </>
              ) : null}

              {item.kind === 'date' ? (
                <>
                  <input
                    type="text"
                    value={item.label || ''}
                    onChange={(e) => updateItem(idx, { label: e.target.value })}
                    placeholder="शीर्षक (जैसे: अंतिम तिथि)"
                    style={{ flex: '1 1 130px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <input
                    type="text"
                    value={item.value || ''}
                    onChange={(e) => updateItem(idx, { value: e.target.value })}
                    placeholder="तिथि (जैसे: 30 Jan 2026)"
                    style={{ flex: '1 1 130px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <input
                    type="text"
                    value={item.sub || ''}
                    onChange={(e) => updateItem(idx, { sub: e.target.value })}
                    placeholder="अतिरिक्त नोट (वैकल्पिक)"
                    style={{ flex: '1 1 110px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.78rem' }}
                  />
                </>
              ) : null}

              {item.kind === 'quiz' ? (
                <>
                  <input
                    type="text"
                    value={item.label || ''}
                    onChange={(e) => updateItem(idx, { label: e.target.value })}
                    placeholder="क्विज का नाम"
                    style={{ flex: '1 1 140px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                  <input
                    type="text"
                    value={item.url || ''}
                    onChange={(e) => updateItem(idx, { url: e.target.value })}
                    placeholder="क्विज लिंक (/quiz/...)"
                    style={{ flex: '1 1 160px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                  />
                </>
              ) : null}

              {item.kind === 'text' ? (
                <input
                  type="text"
                  value={item.text || ''}
                  onChange={(e) => updateItem(idx, { text: e.target.value })}
                  placeholder="नोट या विवरण लिखें..."
                  style={{ flex: '1 1 220px', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: '0.8rem' }}
                />
              ) : null}

              <button
                type="button"
                onClick={() => removeItem(idx)}
                title="आइटम हटाएं"
                style={{
                  marginLeft: 'auto',
                  padding: '4px 6px',
                  borderRadius: 6,
                  border: '1px solid rgba(220, 38, 38, 0.3)',
                  background: 'transparent',
                  color: '#dc2626',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: '0.78rem', opacity: 0.7, padding: '4px 2px' }}>
          नीचे "+ एलिमेंट" से बटन, HTML, डेट, क्विज या नोट जोड़ें।
        </div>
      )}

      {/* Bottom "+ एलिमेंट" Dropdown */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', fontWeight: 700, color: meta.header }}>
          <Plus size={14} />
        </span>
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) addItem(e.target.value)
          }}
          aria-label="+ एलिमेंट जोड़ें"
          style={{
            padding: '5px 12px',
            borderRadius: 8,
            border: `1.5px solid ${meta.border}`,
            background: 'var(--card-bg, #ffffff)',
            color: meta.header,
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <option value="">+ एलिमेंट जोड़ें ▾</option>
          <option value="button">बटन (Button)</option>
          <option value="html">HTML कोड</option>
          <option value="date">डेट / तिथि (Date)</option>
          <option value="quiz">क्विज (Quiz)</option>
          <option value="text">नोट / टेक्स्ट (Text)</option>
        </select>
      </div>

      <HtmlPasteModal
        key={htmlModalIdx >= 0 ? `cm-${htmlModalIdx}` : 'cm-closed'}
        open={htmlModalIdx >= 0}
        initialHtml={htmlModalIdx >= 0 ? items[htmlModalIdx]?.rawHtml || '' : ''}
        onClose={() => setHtmlModalIdx(-1)}
        onSave={(val) => {
          if (htmlModalIdx >= 0) updateItem(htmlModalIdx, { rawHtml: val })
          setHtmlModalIdx(-1)
        }}
      />
    </NodeViewWrapper>
  )
}
