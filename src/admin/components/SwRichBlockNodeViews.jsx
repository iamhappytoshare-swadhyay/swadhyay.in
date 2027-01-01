import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NodeViewWrapper } from '@tiptap/react'
import { BookOpen, Bookmark, Check, Download, FileText, HelpCircle, Move, Pencil, Plus, Settings, Share2, Trash2, Trophy, X } from 'lucide-react'
import MediaLibrary from '../MediaLibrary.jsx'
import { adminConfirm } from '../adminDialog.jsx'
import { listPosts } from '../../services/cmsService.js'
import { listQuizzes } from '../../services/eduService.js'
import { SW_BLOCK_THEMES, SwEffectCheckboxes, SwEffectInner } from './SwBlockNodeViews.jsx'
import { getEffectContainerClasses, parseEffects } from '../../utils/swEffects.js'

const LazyRichTextEditor = lazy(() => import('./RichTextEditor.jsx'))
const LazyQuizManager = lazy(() => import('../QuizManager.jsx'))

function getThemeMeta(val) {
  return SW_BLOCK_THEMES.find((t) => t.value === val) || SW_BLOCK_THEMES[0]
}

function parseJsonArr(raw, fallback = []) {
  try {
    const p = JSON.parse(raw || '[]')
    return Array.isArray(p) ? p : fallback
  } catch {
    return fallback
  }
}

function useFlushCollapse(editing, onFlushSave) {
  useEffect(() => {
    if (!editing) return undefined
    const handler = () => onFlushSave()
    window.addEventListener('sw-editor-flush-blocks', handler)
    return () => window.removeEventListener('sw-editor-flush-blocks', handler)
  }, [editing, onFlushSave])
}

const TONE_OPTIONS = [
  { value: 'primary', label: 'नीला' },
  { value: 'emerald', label: 'हरा' },
  { value: 'amber', label: 'अम्बर' },
  { value: 'rose', label: 'लाल/गुलाबी' },
  { value: 'purple', label: 'बैंगनी' },
  { value: 'slate', label: 'स्लेट' },
]

const ALERT_VARIANTS = [
  { value: 'info', label: 'ℹ️ महत्वपूर्ण सूचना', defaultTitle: 'महत्वपूर्ण सूचना', defaultTheme: 'royal' },
  { value: 'tip', label: '💡 टिप / Trick', defaultTitle: 'खास टिप (Trick)', defaultTheme: 'ocean' },
  { value: 'warning', label: '⚠️ चेतावनी / Last Date', defaultTitle: 'चेतावनी / अंतिम तिथि अलर्ट', defaultTheme: 'amber' },
  { value: 'success', label: '✅ सफलता / Result', defaultTitle: 'सफलता / परिणाम अपडेट', defaultTheme: 'emerald' },
]

function EditIconBtn({ onClick, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      style={{
        width: 26,
        height: 26,
        borderRadius: 6,
        border: '1px solid var(--border, #cbd5e1)',
        background: 'var(--card-bg, #ffffff)',
        color: 'var(--text, #0f172a)',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
        flexShrink: 0,
      }}
    >
      <Pencil size={12} />
    </button>
  )
}

function SaveDeleteBar({ onSave, onDelete }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 'auto' }}>
      <button
        type="button"
        onClick={onSave}
        title="सेव करें"
        style={{
          padding: '4px 10px',
          borderRadius: 6,
          border: 'none',
          background: '#2563eb',
          color: '#ffffff',
          fontSize: '0.76rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <Check size={13} />
        <span>सेव</span>
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="हटाएं"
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
  )
}

const inputStyle = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid var(--border, #cbd5e1)',
  background: 'var(--input-bg, #ffffff)',
  color: 'var(--text, #0f172a)',
  fontSize: '0.79rem',
}

/* 1. Quick Links Strip (बैच / लिंक चिप ग्रुप) */
export function SwQuickLinksView({ node, updateAttributes, deleteNode }) {
  const { linksJson = '[]', size = 'sm', align = 'left' } = node.attrs || {}
  const links = parseJsonArr(linksJson)
  const [editing, setEditing] = useState(() => links.length === 0)

  useFlushCollapse(editing, () => setEditing(false))

  function saveLinks(next) {
    updateAttributes({ linksJson: JSON.stringify(next) })
  }

  function addLink() {
    saveLinks([
      ...links,
      { id: `ql_${Date.now().toString(36)}`, label: 'लिंक', url: '#', tone: 'primary' },
    ])
  }

  if (!editing) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '8px 0' }}>
        <div
          className={`sw-quick-links sw-ql-align-${align || 'left'}`}
          style={{ alignItems: 'center' }}
        >
          {links.map((lk, i) => (
            <span
              key={lk.id || i}
              className={`sw-inline-btn sw-inline-btn--${lk.tone || 'primary'} sw-chip-size-${size || 'sm'}`}
              style={{ margin: 0, cursor: 'default' }}
              title={lk.url || '#'}
            >
              {lk.label || 'लिंक'}
            </span>
          ))}
          <EditIconBtn onClick={() => setEditing(true)} title="लिंक चिप ग्रुप संपादित करें" />
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: 10,
        borderRadius: 10,
        border: '1.5px solid #4f46e5',
        background: 'rgba(79, 70, 229, 0.06)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#4f46e5', color: '#fff', padding: '3px 8px', borderRadius: 6 }}>
          लिंक चिप ग्रुप
        </span>
        <select
          value={size || 'sm'}
          onChange={(e) => updateAttributes({ size: e.target.value })}
          style={inputStyle}
          aria-label="चिप साइज"
        >
          <option value="xs">बहुत छोटा</option>
          <option value="sm">छोटा</option>
          <option value="md">मध्यम</option>
          <option value="lg">बड़ा</option>
        </select>
        <select
          value={align || 'left'}
          onChange={(e) => updateAttributes({ align: e.target.value })}
          style={inputStyle}
          aria-label="अलाइनमेंट"
        >
          <option value="left">बाएँ (Left)</option>
          <option value="center">बीच में (Center)</option>
        </select>
        <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {links.map((lk, idx) => (
          <div key={lk.id || idx} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              value={lk.label || ''}
              onChange={(e) =>
                saveLinks(links.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)))
              }
              placeholder="बटन नाम (जैसे: Apply Online)"
              style={{ ...inputStyle, flex: '1 1 130px' }}
            />
            <input
              type="text"
              value={lk.url || ''}
              onChange={(e) =>
                saveLinks(links.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)))
              }
              placeholder="https://..."
              style={{ ...inputStyle, flex: '1 1 160px' }}
            />
            <select
              value={lk.tone || 'primary'}
              onChange={(e) =>
                saveLinks(links.map((item, i) => (i === idx ? { ...item, tone: e.target.value } : item)))
              }
              style={inputStyle}
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => saveLinks(links.filter((_, i) => i !== idx))}
              title="हटाएं"
              style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid rgba(220,38,38,0.3)', background: 'transparent', color: '#dc2626', cursor: 'pointer' }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addLink}
        className="adm-btn-secondary"
        style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: '0.76rem', gap: 4 }}
      >
        <Plus size={13} />
        <span>+ चिप जोड़ें</span>
      </button>
    </NodeViewWrapper>
  )
}

/* 2. PDF / Document Viewer Card */
export function SwPdfCardView({ node, updateAttributes: rawUpdateAttributes, deleteNode }) {
  const { title = '', url = '', sizeLabel = '', note = '', theme = 'royal', addedAt = '' } = node.attrs || {}
  const [editing, setEditing] = useState(() => !title && !url)
  const wasFilledAtEditStartRef = useRef(Boolean(url && url !== '#'))
  useEffect(() => {
    if (editing) {
      wasFilledAtEditStartRef.current = Boolean(url && url !== '#')
    }
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  const updateAttributes = (patch) => {
    const nextUrl = patch.url !== undefined ? patch.url : url
    const isNowFilled = Boolean(nextUrl && nextUrl !== '#')
    const next = { ...patch }
    if (!wasFilledAtEditStartRef.current && !addedAt && isNowFilled) {
      next.addedAt = String(Date.now())
    } else if (!isNowFilled && addedAt) {
      next.addedAt = ''
    }
    rawUpdateAttributes(next)
  }
  const [mediaOpen, setMediaOpen] = useState(false)
  const meta = getThemeMeta(theme)

  useFlushCollapse(editing, () => setEditing(false))

  if (!editing) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '8px 0' }}>
        <div className={`sw-pdf-card sw-card-theme-${theme || 'royal'}`}>
          <div className="sw-pdf-card-info">
            <div className="sw-pdf-card-icon">
              <FileText size={20} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="sw-pdf-card-title">{title || 'PDF दस्तावेज़'}</div>
              <div className="sw-pdf-card-meta">
                {sizeLabel ? <span className="sw-pdf-size-pill">{sizeLabel}</span> : null}
                {note ? <span>{note}</span> : null}
              </div>
            </div>
          </div>
          <div className="sw-pdf-card-actions">
            <span className="sw-inline-btn sw-inline-btn--primary sw-chip-size-sm" style={{ margin: 0, cursor: 'default' }}>
              👁️ देखें
            </span>
            <span className="sw-inline-btn sw-inline-btn--emerald sw-chip-size-sm" style={{ margin: 0, cursor: 'default' }}>
              ⬇️ डाउनलोड
            </span>
            <EditIconBtn onClick={() => setEditing(true)} title="PDF कार्ड संपादित करें" />
          </div>
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: 10,
        borderRadius: 10,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, background: meta.header, color: '#fff', padding: '3px 8px', borderRadius: 6 }}>
          PDF कार्ड
        </span>
        <select
          value={theme || 'royal'}
          onChange={(e) => updateAttributes({ theme: e.target.value })}
          style={inputStyle}
        >
          {SW_BLOCK_THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input
          type="text"
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="PDF का नाम (जैसे: Official Notification PDF)"
          style={{ ...inputStyle, flex: '1 1 180px' }}
        />
        <input
          type="text"
          value={sizeLabel}
          onChange={(e) => updateAttributes({ sizeLabel: e.target.value })}
          placeholder="साइज (जैसे: 2.4 MB)"
          style={{ ...inputStyle, width: 110 }}
        />
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input
          type="text"
          value={url}
          onChange={(e) => updateAttributes({ url: e.target.value })}
          placeholder="PDF लिंक (https://...)"
          style={{ ...inputStyle, flex: '1 1 200px' }}
        />
        <button
          type="button"
          className="adm-btn-secondary"
          onClick={() => setMediaOpen(true)}
          style={{ padding: '4px 10px', fontSize: '0.76rem' }}
        >
          मीडिया से चुनें
        </button>
      </div>

      <input
        type="text"
        value={note}
        onChange={(e) => updateAttributes({ note: e.target.value })}
        placeholder="संक्षिप्त विवरण (वैकल्पिक)"
        style={inputStyle}
      />

      {mediaOpen ? (
        <div className="media-modal-backdrop" role="dialog" aria-modal="true" style={{ zIndex: 9999 }}>
          <div className="media-modal-card is-wide">
            <div className="cms-card-head">
              <h2>PDF / डॉक्यूमेंट चुनें</h2>
              <button type="button" className="admin-pill-link" onClick={() => setMediaOpen(false)}>
                बंद करें
              </button>
            </div>
            <MediaLibrary
              compact
              onSelectMedia={(item) => {
                const sizeMb = item.size ? `${(item.size / (1024 * 1024)).toFixed(2)} MB` : ''
                updateAttributes({
                  url: item.url || '',
                  fileName: item.name || '',
                  title: title || item.name || 'PDF दस्तावेज़',
                  sizeLabel: sizeLabel || sizeMb,
                })
                setMediaOpen(false)
              }}
            />
          </div>
        </div>
      ) : null}
    </NodeViewWrapper>
  )
}

/* 3. Callout / Alert Box (नोटिस / अलर्ट बॉक्स) */
export function SwAlertBoxView({ node, updateAttributes, deleteNode }) {
  const { variant = 'info', theme = 'royal', title = '', body = '' } = node.attrs || {}
  const [editing, setEditing] = useState(() => !title && !body)
  const meta = getThemeMeta(theme)
  const varMeta = ALERT_VARIANTS.find((v) => v.value === variant) || ALERT_VARIANTS[0]

  useFlushCollapse(editing, () => setEditing(false))

  if (!editing) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '8px 0' }}>
        <div className={`sw-alert-box sw-card-theme-${theme || 'royal'} sw-alert-${variant || 'info'}`}>
          <div className="sw-alert-head">
            <span>{title || varMeta.defaultTitle}</span>
            <EditIconBtn onClick={() => setEditing(true)} title="अलर्ट बॉक्स संपादित करें" />
          </div>
          {body ? <div className="sw-alert-body">{body}</div> : null}
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: 10,
        borderRadius: 10,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, background: meta.header, color: '#fff', padding: '3px 8px', borderRadius: 6 }}>
          अलर्ट बॉक्स
        </span>
        <select
          value={variant || 'info'}
          onChange={(e) => {
            const nextVar = ALERT_VARIANTS.find((v) => v.value === e.target.value)
            updateAttributes({
              variant: e.target.value,
              theme: nextVar?.defaultTheme || theme,
              title: title || nextVar?.defaultTitle || '',
            })
          }}
          style={inputStyle}
        >
          {ALERT_VARIANTS.map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
        </select>
        <select
          value={theme || 'royal'}
          onChange={(e) => updateAttributes({ theme: e.target.value })}
          style={inputStyle}
        >
          {SW_BLOCK_THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
      </div>

      <input
        type="text"
        value={title}
        onChange={(e) => updateAttributes({ title: e.target.value })}
        placeholder="शीर्षक (जैसे: महत्वपूर्ण सूचना)"
        style={inputStyle}
      />
      <textarea
        rows={2}
        value={body}
        onChange={(e) => updateAttributes({ body: e.target.value })}
        placeholder="सूचना या टिप यहाँ लिखें..."
        style={{ ...inputStyle, resize: 'vertical' }}
      />
    </NodeViewWrapper>
  )
}

/* 4. Accordion / FAQ (अकॉर्डियन / FAQ) */
export function SwFaqBoxView({ node, updateAttributes, deleteNode }) {
  const { theme = 'royal', itemsJson = '[]' } = node.attrs || {}
  const items = parseJsonArr(itemsJson)
  const [editing, setEditing] = useState(() => items.length === 0)
  const meta = getThemeMeta(theme)

  useFlushCollapse(editing, () => setEditing(false))

  function saveItems(next) {
    updateAttributes({ itemsJson: JSON.stringify(next) })
  }

  function addItem() {
    saveItems([
      ...items,
      { id: `fq_${Date.now().toString(36)}`, q: '', a: '', defaultOpen: false },
    ])
  }

  if (!editing) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '8px 0' }}>
        <div className={`sw-faq-group sw-card-theme-${theme || 'royal'}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, opacity: 0.8 }}>
              अकॉर्डियन / FAQ ({items.length})
            </span>
            <EditIconBtn onClick={() => setEditing(true)} title="FAQ संपादित करें" />
          </div>
          {items.map((it, i) => (
            <details key={it.id || i} className="sw-faq-item" open={Boolean(it.defaultOpen)}>
              <summary className="sw-faq-q">{it.q || `प्रश्न / शीर्षक #${i + 1}`}</summary>
              <div className="sw-faq-a">{it.a || ''}</div>
            </details>
          ))}
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: 10,
        borderRadius: 10,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, background: meta.header, color: '#fff', padding: '3px 8px', borderRadius: 6 }}>
          अकॉर्डियन / FAQ
        </span>
        <select
          value={theme || 'royal'}
          onChange={(e) => updateAttributes({ theme: e.target.value })}
          style={inputStyle}
        >
          {SW_BLOCK_THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((it, idx) => (
          <div
            key={it.id || idx}
            style={{
              padding: 8,
              borderRadius: 8,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--card-bg, #ffffff)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="text"
                value={it.q || ''}
                onChange={(e) =>
                  saveItems(items.map((x, i) => (i === idx ? { ...x, q: e.target.value } : x)))
                }
                placeholder={`प्रश्न / सेक्शन #${idx + 1}`}
                style={{ ...inputStyle, flex: 1, fontWeight: 700 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(it.defaultOpen)}
                  onChange={(e) =>
                    saveItems(items.map((x, i) => (i === idx ? { ...x, defaultOpen: e.target.checked } : x)))
                  }
                />
                <span>खुला रखें</span>
              </label>
              <button
                type="button"
                onClick={() => saveItems(items.filter((_, i) => i !== idx))}
                title="हटाएं"
                style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid rgba(220,38,38,0.3)', background: 'transparent', color: '#dc2626', cursor: 'pointer' }}
              >
                <X size={13} />
              </button>
            </div>
            <textarea
              rows={2}
              value={it.a || ''}
              onChange={(e) =>
                saveItems(items.map((x, i) => (i === idx ? { ...x, a: e.target.value } : x)))
              }
              placeholder="उत्तर या विवरण लिखें..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addItem}
        className="adm-btn-secondary"
        style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: '0.76rem', gap: 4 }}
      >
        <Plus size={13} />
        <span>+ प्रश्न / आइटम जोड़ें</span>
      </button>
    </NodeViewWrapper>
  )
}

/* 5. Exam Dates / Key Info Strip (महत्वपूर्ण तिथियाँ / की-वैल्यू कार्ड) */
export function SwKeyInfoBoxView({ node, updateAttributes, deleteNode }) {
  const { title = '', theme = 'royal', cols = '3', itemsJson = '[]' } = node.attrs || {}
  const items = parseJsonArr(itemsJson)
  const [editing, setEditing] = useState(() => items.length === 0)
  const meta = getThemeMeta(theme)

  useFlushCollapse(editing, () => setEditing(false))

  function saveItems(next) {
    updateAttributes({ itemsJson: JSON.stringify(next) })
  }

  function addItem() {
    saveItems([
      ...items,
      { id: `ki_${Date.now().toString(36)}`, label: 'तिथि / जानकारी', value: '', highlight: false },
    ])
  }

  if (!editing) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '8px 0' }}>
        <section className={`sw-keyinfo-card sw-card-theme-${theme || 'royal'}`}>
          <div className="sw-keyinfo-head">
            <span>{title || 'महत्वपूर्ण तिथियाँ एवं जानकारी'}</span>
            <EditIconBtn onClick={() => setEditing(true)} title="की-वैल्यू कार्ड संपादित करें" />
          </div>
          <div className={`sw-keyinfo-grid sw-ki-cols-${cols || '3'}`}>
            {items.map((it, i) => (
              <div key={it.id || i} className={`sw-keyinfo-cell${it.highlight ? ' is-highlight' : ''}`}>
                <div className="sw-keyinfo-label">{it.label || ''}</div>
                <div className="sw-keyinfo-val">{it.value || '—'}</div>
              </div>
            ))}
          </div>
        </section>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '8px 0',
        padding: 10,
        borderRadius: 10,
        border: `1.5px solid ${meta.border}`,
        background: meta.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, background: meta.header, color: '#fff', padding: '3px 8px', borderRadius: 6 }}>
          की-वैल्यू / डेट कार्ड
        </span>
        <input
          type="text"
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          placeholder="कार्ड टाइटल (जैसे: महत्वपूर्ण तिथियाँ)"
          style={{ ...inputStyle, flex: '1 1 160px', fontWeight: 700 }}
        />
        <select
          value={theme || 'royal'}
          onChange={(e) => updateAttributes({ theme: e.target.value })}
          style={inputStyle}
        >
          {SW_BLOCK_THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select
          value={cols || '3'}
          onChange={(e) => updateAttributes({ cols: e.target.value })}
          style={inputStyle}
        >
          <option value="2">2 कॉलम</option>
          <option value="3">3 कॉलम</option>
          <option value="4">4 कॉलम</option>
        </select>
        <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((it, idx) => (
          <div key={it.id || idx} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              value={it.label || ''}
              onChange={(e) =>
                saveItems(items.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
              }
              placeholder="शीर्षक (जैसे: अंतिम तिथि)"
              style={{ ...inputStyle, flex: '1 1 130px' }}
            />
            <input
              type="text"
              value={it.value || ''}
              onChange={(e) =>
                saveItems(items.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))
              }
              placeholder="मान (जैसे: 31 Jan 2026)"
              style={{ ...inputStyle, flex: '1 1 140px' }}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(it.highlight)}
                onChange={(e) =>
                  saveItems(items.map((x, i) => (i === idx ? { ...x, highlight: e.target.checked } : x)))
                }
              />
              <span>हाइलाइट</span>
            </label>
            <button
              type="button"
              onClick={() => saveItems(items.filter((_, i) => i !== idx))}
              title="हटाएं"
              style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid rgba(220,38,38,0.3)', background: 'transparent', color: '#dc2626', cursor: 'pointer' }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addItem}
        className="adm-btn-secondary"
        style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: '0.76rem', gap: 4 }}
      >
        <Plus size={13} />
        <span>+ डेट / आइटम जोड़ें</span>
      </button>
    </NodeViewWrapper>
  )
}

/* 6. Image NodeView with Top-Right MS Word-like Settings Popover */
export function SwImageNodeView({ node, updateAttributes, deleteNode }) {
  const {
    src = '',
    alt = '',
    width = '480px',
    autoCap = false,
    align = 'right',
    wrap = 'right',
    border = false,
    rounded = true,
    caption = '',
  } = node.attrs || {}
  const [open, setOpen] = useState(false)
  const [liveWidth, setLiveWidth] = useState(null)
  const imgRef = useRef(null)

  useFlushCollapse(open, () => setOpen(false))

  function startResize(e, dir = 1) {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const rectW = imgRef.current?.getBoundingClientRect().width || parseInt(width, 10) || 480
    let latestW = Math.round(rectW)
    setLiveWidth(latestW)

    const onMove = (ev) => {
      const delta = (ev.clientX - startX) * dir
      latestW = Math.round(Math.max(80, Math.min(960, rectW + delta)))
      setLiveWidth(latestW)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      updateAttributes({ width: `${latestW}px` })
      setLiveWidth(null)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const displayWidth = liveWidth !== null ? `${liveWidth}px` : width || 'auto'
  const PRESET_WIDTHS = ['180px', '260px', '320px', '480px', '640px', '100%']
  const isCustomWidth = Boolean(width && !PRESET_WIDTHS.includes(width))

  function handleImageLoad(e) {
    if (!autoCap) return
    const natW = Number(e?.currentTarget?.naturalWidth) || 0
    if (natW > 0 && natW < 480) {
      updateAttributes({ width: `${natW}px`, autoCap: false })
    } else {
      updateAttributes({ autoCap: false })
    }
  }

  const wrapperFloatStyle =
    wrap === 'left'
      ? { float: 'left', margin: '4px 14px 8px 0' }
      : wrap === 'right'
        ? { float: 'right', margin: '4px 0 8px 14px' }
        : {
            display: 'flex',
            flexDirection: 'column',
            alignItems:
              align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start',
            margin: 0,
          }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      className={`sw-img-node sw-img-wrap-${wrap || 'right'} sw-img-align-${align || 'right'}`}
      style={{
        position: 'relative',
        maxWidth: '100%',
        ...wrapperFloatStyle,
      }}
    >
      <div
        data-drag-handle=""
        style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', cursor: 'grab' }}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt || 'Image'}
          draggable={false}
          onLoad={handleImageLoad}
          className={`sw-rich-img${border ? ' is-bordered' : ''}${rounded ? ' is-rounded' : ''}`}
          style={{
            width: displayWidth,
            maxWidth: '100%',
            height: 'auto',
            display: 'block',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        />
        <span
          title="खींचकर ऊपर/नीचे/बाएँ/दाएँ ले जाएं (Drag to move)"
          style={{
            position: 'absolute',
            top: 6,
            left: 6,
            width: 26,
            height: 26,
            borderRadius: 7,
            border: '1px solid rgba(255,255,255,0.45)',
            background: 'rgba(15, 23, 42, 0.78)',
            color: '#ffffff',
            cursor: 'grab',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
            zIndex: 4,
          }}
        >
          <Move size={13} />
        </span>
        {liveWidth !== null ? (
          <span
            style={{
              position: 'absolute',
              bottom: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '2px 7px',
              borderRadius: 6,
              background: 'rgba(15, 23, 42, 0.85)',
              color: '#ffffff',
              fontSize: '0.7rem',
              fontWeight: 700,
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            {liveWidth}px
          </span>
        ) : null}
        {/* Right-edge resize handle */}
        <div
          onMouseDown={(e) => startResize(e, 1)}
          title="किनारे से खींचकर साइज बदलें"
          style={{
            position: 'absolute',
            top: '25%',
            right: -4,
            width: 8,
            height: '50%',
            cursor: 'ew-resize',
            zIndex: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ width: 4, height: 22, borderRadius: 4, background: '#2563eb', border: '1px solid #fff', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }} />
        </div>
        {/* Bottom-right corner resize handle */}
        <div
          onMouseDown={(e) => startResize(e, 1)}
          title="कोने से खींचकर साइज बदलें"
          style={{
            position: 'absolute',
            bottom: -4,
            right: -4,
            width: 12,
            height: 12,
            borderRadius: 3,
            background: '#2563eb',
            border: '1.5px solid #ffffff',
            boxShadow: '0 1px 5px rgba(0,0,0,0.35)',
            cursor: 'nwse-resize',
            zIndex: 5,
          }}
        />
        {/* Bottom-left corner resize handle */}
        <div
          onMouseDown={(e) => startResize(e, -1)}
          title="कोने से खींचकर साइज बदलें"
          style={{
            position: 'absolute',
            bottom: -4,
            left: -4,
            width: 12,
            height: 12,
            borderRadius: 3,
            background: '#2563eb',
            border: '1.5px solid #ffffff',
            boxShadow: '0 1px 5px rgba(0,0,0,0.35)',
            cursor: 'nesw-resize',
            zIndex: 5,
          }}
        />
        <button
          type="button"
          onClick={() => setOpen((p) => !p)}
          title="इमेज सेटिंग्स (Text Wrapping / Align / Size)"
          aria-label="इमेज सेटिंग्स"
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: 26,
            height: 26,
            borderRadius: 7,
            border: '1px solid rgba(255,255,255,0.45)',
            background: open ? '#2563eb' : 'rgba(15, 23, 42, 0.78)',
            color: '#ffffff',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
            zIndex: 4,
          }}
        >
          <Settings size={14} />
        </button>

        {open ? (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: 36,
              right: 0,
              zIndex: 30,
              width: 260,
              padding: 10,
              borderRadius: 10,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--card-bg, #ffffff)',
              color: 'var(--text, #0f172a)',
              boxShadow: '0 10px 28px rgba(15, 23, 42, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: '0.76rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800 }}>
              <span>इमेज सेटिंग्स (PC व मोबाइल)</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 700, fontSize: '0.71rem' }}>टेक्स्ट रैपिंग (Text Wrapping)</span>
              <select
                value={wrap || 'right'}
                onChange={(e) => updateAttributes({ wrap: e.target.value })}
                style={inputStyle}
              >
                <option value="inline">इन-लाइन (लाइन में / No Wrap)</option>
                <option value="left">बाएँ फ्लोट (टेक्स्ट दाएँ)</option>
                <option value="right">दाएँ फ्लोट (टेक्स्ट बाएँ)</option>
              </select>
            </label>

            {wrap === 'inline' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontWeight: 700, fontSize: '0.71rem' }}>अलाइनमेंट (Align)</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[
                    { value: 'left', label: 'बाएँ (Left)' },
                    { value: 'center', label: 'बीच (Center)' },
                    { value: 'right', label: 'दाएँ (Right)' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateAttributes({ align: opt.value })}
                      style={{
                        flex: 1,
                        padding: '4px 5px',
                        borderRadius: 6,
                        border: '1px solid var(--border, #cbd5e1)',
                        background: align === opt.value ? '#2563eb' : 'transparent',
                        color: align === opt.value ? '#ffffff' : 'inherit',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 700, fontSize: '0.71rem' }}>पीसी पर आकार (Width)</span>
              <select
                value={width || ''}
                onChange={(e) => updateAttributes({ width: e.target.value, autoCap: false })}
                style={inputStyle}
              >
                {!width ? <option value="">मूल आकार (Auto)</option> : null}
                <option value="180px">बहुत छोटा (180px)</option>
                <option value="260px">छोटा (260px)</option>
                <option value="320px">मध्यम (320px)</option>
                <option value="480px">बड़ा (480px)</option>
                <option value="640px">बहुत बड़ा (640px)</option>
                <option value="100%">पूरी चौड़ाई (100%)</option>
                {isCustomWidth ? <option value={width}>कस्टम ({width})</option> : null}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 700, fontSize: '0.71rem' }}>Alt टेक्स्ट / कैप्शन</span>
              <input
                type="text"
                value={alt || ''}
                onChange={(e) => updateAttributes({ alt: e.target.value })}
                placeholder="इमेज का नाम / Alt"
                style={inputStyle}
              />
            </label>

            <input
              type="text"
              value={caption || ''}
              onChange={(e) => updateAttributes({ caption: e.target.value })}
              placeholder="नीचे कैप्शन लिखें (वैकल्पिक)"
              style={inputStyle}
            />

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: '0.72rem', fontWeight: 600 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(border)}
                  onChange={(e) => updateAttributes({ border: e.target.checked })}
                />
                <span>बॉर्डर + शैडो</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rounded !== false}
                  onChange={(e) => updateAttributes({ rounded: e.target.checked })}
                />
                <span>गोल कोने</span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTop: '1px dashed var(--border, #cbd5e1)' }}>
              <button
                type="button"
                onClick={deleteNode}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(220,38,38,0.35)',
                  background: 'transparent',
                  color: '#dc2626',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Trash2 size={12} /> हटाएं
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ठीक है
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {caption ? (
        <div style={{ fontSize: '0.75rem', opacity: 0.78, marginTop: 4, textAlign: align || 'left' }}>
          {caption}
        </div>
      ) : null}
    </NodeViewWrapper>
  )
}

export const SW_TPL_THEMES = [
  { value: 'red', label: '🔴 लाल (Red)', accent: '#ef4444' },
  { value: 'orange', label: '🟠 नारंगी (Orange)', accent: '#f97316' },
  { value: 'yellow', label: '🟡 पीला (Yellow)', accent: '#eab308' },
  { value: 'green', label: '🟢 हरा (Green)', accent: '#10b981' },
  { value: 'cyan', label: '🩵 आसमानी / सियान (Cyan)', accent: '#06b6d4' },
  { value: 'blue', label: '🔵 नीला (Blue)', accent: '#3b82f6' },
  { value: 'indigo', label: '🟣 इंडिगो (Indigo)', accent: '#6366f1' },
  { value: 'violet', label: '🟪 बैंगनी (Violet)', accent: '#8b5cf6' },
  { value: 'purple', label: '💜 शाही बैंगनी (Purple)', accent: '#a855f7' },
  { value: 'rose', label: '🌸 गुलाबी (Rose)', accent: '#f43f5e' },
  { value: 'teal', label: '🌊 टीयल (Teal)', accent: '#14b8a6' },
  { value: 'slate', label: '⚫ स्लेट (Slate)', accent: '#64748b' },
]

const DEFAULT_TPL_ROW1 = [
  { id: 'r1_1', label: 'बटन 1', url: '#' },
  { id: 'r1_2', label: 'बटन 2', url: '#' },
  { id: 'r1_3', label: 'बटन 3', url: '#' },
]

const DEFAULT_TPL_ROW2 = [
  { id: 'r2_1', label: 'बटन 4', url: '#' },
  { id: 'r2_2', label: 'बटन 5', url: '#' },
  { id: 'r2_3', label: 'बटन 6', url: '#' },
]

/* 7. Template Container (Quiz / Chapter Action Card) */
export function SwTemplateContainerView({ node, updateAttributes: rawUpdateAttributes, deleteNode, editor }) {
  const {
    variant = 'quiz_action',
    title = 'शीर्षक',
    theme = 'red',
    playLabel = 'Start',
    playUrl = '#',
    playEffectsJson = '{}',
    effectsJson = '{}',
    summaryHtml = '',
    summaryAddedAt = '',
    row1Json = JSON.stringify(DEFAULT_TPL_ROW1),
    row2Json = JSON.stringify(DEFAULT_TPL_ROW2),
    row3Json = '[]',
  } = node.attrs || {}
  const [editing, setEditing] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(title)
  const [expandedBtnFx, setExpandedBtnFx] = useState('')
  const [activeBtnModal, setActiveBtnModal] = useState(null) // { rowKey, idx }
  const modalInitialStateRef = useRef({ key: '', filled: false, addedAt: '', snapshot: null })
  const updateAttributes = (patch) => {
    const next = { ...patch }
    if (patch.summaryHtml !== undefined || patch.playUrl !== undefined) {
      const nextUrl = patch.playUrl !== undefined ? patch.playUrl : playUrl
      const nextHtml = patch.summaryHtml !== undefined ? patch.summaryHtml : summaryHtml
      const hasHtmlNow = Boolean(
        (nextHtml && String(nextHtml).replace(/<[^>]+>/g, '').trim()) ||
          /<(?:img|iframe|video|audio|table)\b/i.test(String(nextHtml || '')),
      )
      const isNowFilled = Boolean((nextUrl && nextUrl !== '#') || hasHtmlNow)
      if (!modalInitialStateRef.current.filled && !summaryAddedAt && isNowFilled) {
        next.summaryAddedAt = String(Date.now())
      } else if (!isNowFilled && summaryAddedAt) {
        next.summaryAddedAt = ''
      }
    }
    rawUpdateAttributes(next)
  }
  const [postOptions, setPostOptions] = useState([])
  const [loadingPosts, setLoadingPosts] = useState(false)
  const [postSearch, setPostSearch] = useState('')
  const [quizOptions, setQuizOptions] = useState([])
  const [loadingQuizzes, setLoadingQuizzes] = useState(false)
  const [quizSearch, setQuizSearch] = useState('')
  const isChapter = variant === 'chapter_action'
  const isQuizContainer = variant === 'quiz_container'
  const isStyled3dCard = isChapter || isQuizContainer
  const cardEf = parseEffects({ effectsJson })
  const cardEfCls = getEffectContainerClasses(cardEf)
  const playEf = parseEffects({ effectsJson: playEffectsJson })
  const playEfCls = getEffectContainerClasses(playEf)
  const row1 = parseJsonArr(row1Json, DEFAULT_TPL_ROW1)
  const row2 = parseJsonArr(row2Json, DEFAULT_TPL_ROW2)
  const row3 = parseJsonArr(row3Json, [])

  useFlushCollapse(editing, () => setEditing(false))

  function isBtnContentFilled(btn) {
    if (!btn || typeof btn !== 'object') return false
    const hasUrl = Boolean(btn.url && btn.url !== '#')
    const hasQuiz = Boolean(String(btn.quizId || '').trim())
    const hasHtml = Boolean(
      (btn.rawHtml && String(btn.rawHtml).replace(/<[^>]+>/g, '').trim()) ||
        /<(?:img|iframe|video|audio|table)\b/i.test(String(btn.rawHtml || '')),
    )
    return hasUrl || hasQuiz || hasHtml
  }

  function serializeModalBtnFields(btn) {
    return JSON.stringify({
      label: btn?.label || '',
      url: btn?.url || '',
      quizId: btn?.quizId || '',
      quizTitle: btn?.quizTitle || '',
      rawHtml: btn?.rawHtml || '',
    })
  }

  function openBtnConfigModal(modalSpec, btnObj) {
    const key = `${modalSpec.rowKey}:${modalSpec.idx ?? 0}`
    modalInitialStateRef.current = {
      key,
      filled: isBtnContentFilled(btnObj),
      addedAt: btnObj?.addedAt || '',
      snapshot: {
        playLabel: playLabel || '',
        playUrl: playUrl || '',
        summaryHtml: summaryHtml || '',
        summaryAddedAt: summaryAddedAt || '',
        row1Json,
        row2Json,
        row3Json,
        title: title || '',
        btnKeyFields: serializeModalBtnFields(btnObj),
      },
    }
    setActiveBtnModal(modalSpec)
  }

  async function handleCloseBtnModal(currentBtn) {
    const snap = modalInitialStateRef.current?.snapshot
    if (snap && currentBtn) {
      const currentFields = serializeModalBtnFields(currentBtn)
      if (currentFields !== snap.btnKeyFields) {
        const ok = await adminConfirm('बिना सेव किए बदलाव हैं। क्या आप वाकई बिना सेव किए बंद करना चाहते हैं?')
        if (!ok) return
        rawUpdateAttributes({
          playLabel: snap.playLabel,
          playUrl: snap.playUrl,
          summaryHtml: snap.summaryHtml,
          summaryAddedAt: snap.summaryAddedAt,
          row1Json: snap.row1Json,
          row2Json: snap.row2Json,
          row3Json: snap.row3Json,
          title: snap.title,
        })
      }
    }
    setActiveBtnModal(null)
  }

  function updateRowBtn(rowKey, list, idx, patch) {
    const modalKey = `${rowKey}:${idx}`
    const wasFilledAtOpen =
      modalInitialStateRef.current.key === modalKey ? modalInitialStateRef.current.filled : null
    const next = list.map((b, i) => {
      if (i !== idx) return b
      const merged = { ...b, ...patch }
      const wasFilled = wasFilledAtOpen !== null ? wasFilledAtOpen : isBtnContentFilled(b)
      const isNowFilled = isBtnContentFilled(merged)
      if (!wasFilled && !b?.addedAt && isNowFilled) {
        merged.addedAt = Date.now()
      } else if (!isNowFilled && merged.addedAt) {
        delete merged.addedAt
      }
      return merged
    })
    updateAttributes({ [rowKey]: JSON.stringify(next) })
  }

  function getRowList(rowKey) {
    if (rowKey === 'row1Json') return row1
    if (rowKey === 'row2Json') return row2
    return row3
  }

  function inferChapterBtnAction(btn) {
    if (btn?.action) return btn.action
    if (!isChapter) return ''
    const id = String(btn?.id || '')
    const label = String(btn?.label || '').trim().toLowerCase()
    if (id === 'r1_1' || id === 'r1_2' || label.includes('पढ़ें') || label.includes('read')) return 'pdf_read'
    if (label.includes('डाउनलोड') || label.includes('download')) return 'pdf_download'
    if (id === 'r1_3' || id === 'r2_1' || id === 'r2_2' || id === 'r2_3' || label.includes('सारांश') || label.includes('कीवर्ड') || label.includes('शब्दावली') || label.includes('वन लाइनर')) {
      if (label === 'क्विज' || label === 'क्विज़' || label === 'quiz') return 'quiz_play'
      if (label.includes('बुकमार्क')) return 'quiz_bookmarks'
      if (label.includes('लीडरबोर्ड') || label.includes('leaderboard')) return 'quiz_leaderboard'
      return 'doc_popup'
    }
    if (id === 'r3_1' || label === 'क्विज़' || label === 'क्विज' || label === 'quiz') return 'quiz_play'
    if (id === 'r3_2' || label.includes('बुकमार्क')) return 'quiz_bookmarks'
    if (id === 'r3_3' || label.includes('लीडरबोर्ड') || label.includes('leaderboard')) return 'quiz_leaderboard'
    return ''
  }

  function isBtnConfigured(btn) {
    const act = inferChapterBtnAction(btn)
    if (!act) return false
    if (act === 'pdf_read' || act === 'pdf_download') {
      return Boolean(btn.url && btn.url !== '#')
    }
    if (act === 'doc_popup') {
      return Boolean(
        (btn.url && btn.url !== '#') ||
          (btn.rawHtml && String(btn.rawHtml).replace(/<[^>]+>/g, '').trim()),
      )
    }
    if (
      act === 'quiz_play' ||
      act === 'quiz_bookmarks' ||
      act === 'quiz_leaderboard' ||
      act === 'quiz_count' ||
      act === 'quiz_oneliner' ||
      act === 'quiz_share' ||
      act === 'quiz_solved_pdf'
    ) {
      return Boolean(btn.quizId)
    }
    return false
  }

  const editableRows = [
    { key: 'row1Json', prefix: 'r1', heading: isStyled3dCard ? 'मिड बार के बटन' : 'पहली लाइन के बटन', list: row1 },
    { key: 'row2Json', prefix: 'r2', heading: isStyled3dCard ? 'बॉटम बार के बटन' : 'दूसरी लाइन के बटन', list: row2 },
    ...(row3.length > 0
      ? [{ key: 'row3Json', prefix: 'r3', heading: 'तीसरी लाइन के बटन', list: row3 }]
      : []),
  ]

  const isSummaryModal = activeBtnModal?.rowKey === 'summary'
  const isQuizHeaderModal = activeBtnModal?.rowKey === 'quiz_header'
  const headerLinkedQuizBtn =
    row1.find((b) => b?.quizId) || row2.find((b) => b?.quizId) || row3.find((b) => b?.quizId) || null
  const modalRowList =
    activeBtnModal && !isSummaryModal && !isQuizHeaderModal ? getRowList(activeBtnModal.rowKey) : []
  const modalBtn = isSummaryModal
    ? { label: playLabel || 'सारांश', url: playUrl || '#', rawHtml: summaryHtml || '', action: 'doc_popup' }
    : isQuizHeaderModal
      ? {
          label: playLabel || 'Start',
          url: playUrl || '#',
          action: 'quiz_play',
          quizId: headerLinkedQuizBtn?.quizId || '',
          quizTitle: headerLinkedQuizBtn?.quizTitle || title || '',
        }
      : activeBtnModal
        ? modalRowList[activeBtnModal.idx] || null
        : null
  const rawModalAction = modalBtn ? inferChapterBtnAction(modalBtn) : ''
  const modalAction =
    isQuizContainer &&
    (rawModalAction === 'quiz_oneliner' ||
      rawModalAction === 'quiz_solved_pdf' ||
      rawModalAction === 'quiz_count' ||
      rawModalAction === 'quiz_share')
      ? 'quiz_play'
      : rawModalAction

  useEffect(() => {
    if (!activeBtnModal || modalAction !== 'doc_popup') return undefined
    if (postOptions.length > 0) return undefined
    let cancelled = false
    setLoadingPosts(true)
    listPosts()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setPostOptions(list.filter((p) => p && p.slug))
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPosts(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeBtnModal, modalAction, postOptions.length])

  function handleRefreshPosts() {
    setLoadingPosts(true)
    listPosts()
      .then((list) => {
        if (Array.isArray(list)) {
          setPostOptions(list.filter((p) => p && p.slug))
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPosts(false))
  }

  useEffect(() => {
    if (!activeBtnModal || modalAction !== 'quiz_play') return undefined
    if (quizOptions.length > 0) return undefined
    let cancelled = false
    setLoadingQuizzes(true)
    listQuizzes('quizzes')
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setQuizOptions(list.filter((q) => q && q.id))
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingQuizzes(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeBtnModal, modalAction, quizOptions.length])

  function handleRefreshQuizzes() {
    setLoadingQuizzes(true)
    listQuizzes('quizzes')
      .then((list) => {
        if (Array.isArray(list)) {
          setQuizOptions(list.filter((q) => q && q.id))
        }
      })
      .catch(() => {})
      .finally(() => setLoadingQuizzes(false))
  }

  function applyQuizLinkToContainer(quizInfo, shouldClose = false) {
    if (!activeBtnModal) return
    const savedId = String(quizInfo?.id || '').trim()
    const savedTitle = String(quizInfo?.title || (savedId ? 'Quiz' : '')).trim()
    const savedUrl = savedId
      ? String(quizInfo?.url || `/quiz/${savedId}`).trim()
      : '#'
    const qCountRaw = quizInfo?.questionCount
    const qCount =
      qCountRaw !== undefined && qCountRaw !== null && Number.isFinite(Number(qCountRaw))
        ? Number(qCountRaw)
        : null
    const now = Date.now()
    const wasQuizFilledAtOpen = modalInitialStateRef.current.filled
    const syncRow = (list, isTargetRow) =>
      list.map((b, i) => {
        if (isTargetRow && i === activeBtnModal.idx && !isQuizHeaderModal) {
          const act = inferChapterBtnAction(b)
          const nextBtn = {
            ...b,
            quizId: savedId,
            quizTitle: savedTitle,
            url: savedUrl,
            ...(act === 'quiz_count' && qCount !== null
              ? { label: savedId ? `कुल प्रश्न : ${qCount}` : 'कुल प्रश्न : 0' }
              : {}),
          }
          if (savedId && !wasQuizFilledAtOpen && !b?.addedAt) {
            nextBtn.addedAt = now
          } else if (!savedId && nextBtn.addedAt) {
            delete nextBtn.addedAt
          }
          return nextBtn
        }
        const act = inferChapterBtnAction(b)
        if (
          act === 'quiz_bookmarks' ||
          act === 'quiz_leaderboard' ||
          (isQuizContainer &&
            (act === 'quiz_play' ||
              act === 'quiz_count' ||
              act === 'quiz_oneliner' ||
              act === 'quiz_share' ||
              act === 'quiz_solved_pdf'))
        ) {
          const nextBtn = {
            ...b,
            quizId: savedId,
            quizTitle: savedTitle,
            ...(act === 'quiz_bookmarks' || act === 'quiz_leaderboard' ? {} : { url: savedUrl }),
            ...(act === 'quiz_count' && qCount !== null
              ? { label: savedId ? `कुल प्रश्न : ${qCount}` : 'कुल प्रश्न : 0' }
              : {}),
          }
          if (savedId && act === 'quiz_play' && !wasQuizFilledAtOpen && !b?.addedAt) {
            nextBtn.addedAt = now
          } else if (!savedId && nextBtn.addedAt) {
            delete nextBtn.addedAt
          }
          return nextBtn
        }
        return b
      })
    const patch = {
      row1Json: JSON.stringify(syncRow(row1, activeBtnModal.rowKey === 'row1Json')),
      row2Json: JSON.stringify(syncRow(row2, activeBtnModal.rowKey === 'row2Json')),
      ...(row3.length > 0
        ? { row3Json: JSON.stringify(syncRow(row3, activeBtnModal.rowKey === 'row3Json')) }
        : {}),
    }
    if (isQuizContainer) {
      patch.playUrl = savedUrl
      if (savedId && savedTitle && (!title || title === 'शीर्षक' || title === 'क्विज़ शीर्षक')) {
        patch.title = savedTitle
      }
    }
    updateAttributes(patch)
    if (shouldClose) setActiveBtnModal(null)
  }

  function renderActionIcon(action) {
    if (action === 'pdf_read' || action === 'quiz_oneliner') return <BookOpen size={15} style={{ flexShrink: 0 }} />
    if (action === 'pdf_download' || action === 'quiz_solved_pdf') return <Download size={15} style={{ flexShrink: 0 }} />
    if (action === 'doc_popup') return <FileText size={15} style={{ flexShrink: 0 }} />
    if (action === 'quiz_play') return <HelpCircle size={15} style={{ flexShrink: 0 }} />
    if (action === 'quiz_share') return <Share2 size={15} style={{ flexShrink: 0 }} />
    if (action === 'quiz_bookmarks') return <Bookmark size={15} style={{ flexShrink: 0 }} />
    if (action === 'quiz_leaderboard') return <Trophy size={15} style={{ flexShrink: 0 }} />
    return null
  }

  return (
    <NodeViewWrapper as="div" contentEditable={false} style={{ margin: '10px 0' }}>
      <section className={`sw-tpl-card sw-tpl-theme-${theme || 'red'}${isStyled3dCard ? ' sw-tpl-card-3d' : ''}${isQuizContainer ? ' sw-tpl-quiz-3d' : ''}${cardEfCls ? ` ${cardEfCls}` : ''}`}>
        {/* Top Row: Title on Left + Action/Share Button + Color Dropdown + Edit on Right */}
        <div className="sw-tpl-head">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  updateAttributes({ title: titleDraft.trim() || 'शीर्षक' })
                  setEditingTitle(false)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    updateAttributes({ title: titleDraft.trim() || 'शीर्षक' })
                    setEditingTitle(false)
                  } else if (e.key === 'Escape') {
                    setEditingTitle(false)
                  }
                }}
                placeholder="शीर्षक लिखें"
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1.5px solid var(--tpl-accent, #3b82f6)',
                  background: 'var(--input-bg, #ffffff)',
                  color: 'var(--text, #0f172a)',
                  fontSize: '1rem',
                  fontWeight: 700,
                  minWidth: 180,
                }}
              />
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation()
                  setTitleDraft(title || '')
                  setEditingTitle(true)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    setTitleDraft(title || '')
                    setEditingTitle(true)
                  }
                }}
                title="शीर्षक संपादित करें"
                aria-label="शीर्षक संपादित करें"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  minWidth: 0,
                }}
              >
                <div className="sw-tpl-title">
                  <SwEffectInner label={title || 'शीर्षक'} effects={cardEf} />
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 24,
                    height: 24,
                    padding: 0,
                    borderRadius: 6,
                    border: '1px solid var(--border, #cbd5e1)',
                    background: 'var(--surface-2, rgba(148, 163, 184, 0.14))',
                    color: 'var(--text, #0f172a)',
                    flexShrink: 0,
                  }}
                >
                  <Pencil size={12} />
                </span>
              </div>
            )}
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {isChapter ? (
              <button
                type="button"
                className={`sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  openBtnConfigModal(
                    { rowKey: 'summary', idx: 0 },
                    { url: playUrl || '#', rawHtml: summaryHtml || '', addedAt: summaryAddedAt || '' },
                  )
                }}
                title="सारांश लिखें / संपादित करें"
                aria-label="सारांश लिखें / संपादित करें"
                style={{ cursor: 'pointer', gap: 6, padding: '5px 8px 5px 12px' }}
              >
                <FileText size={14} />
                <SwEffectInner
                  label={`${playLabel || 'सारांश'}${(playUrl && playUrl !== '#') || (summaryHtml && String(summaryHtml).replace(/<[^>]+>/g, '').trim()) ? ' ✓' : ''}`}
                  effects={playEf}
                />
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 5,
                    border: '1px solid rgba(255,255,255,0.65)',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#ffffff',
                  }}
                >
                  <Pencil size={11} />
                </span>
              </button>
            ) : isQuizContainer ? (
              <button
                type="button"
                className={`sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  openBtnConfigModal({ rowKey: 'quiz_header', idx: 0 }, headerLinkedQuizBtn)
                }}
                title="क्विज़ चुनें / जोड़ें"
                aria-label="क्विज़ चुनें / जोड़ें"
                style={{ cursor: 'pointer', gap: 6, padding: '5px 8px 5px 12px' }}
              >
                <SwEffectInner
                  label={`▶ ${playLabel || 'Start'}${headerLinkedQuizBtn?.quizId ? ' ✓' : ''}`}
                  effects={playEf}
                />
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 5,
                    border: '1px solid rgba(255,255,255,0.65)',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#ffffff',
                  }}
                >
                  <Pencil size={11} />
                </span>
              </button>
            ) : (
              <button
                type="button"
                className={`sw-tpl-play-btn${playEfCls ? ` ${playEfCls}` : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing((p) => !p)
                }}
                title="कंटेनर टेम्पलेट संपादित करें"
                style={{ cursor: 'pointer' }}
              >
                <SwEffectInner label={`▶ ${playLabel || 'Start'}`} effects={playEf} />
              </button>
            )}
            <select
              value={theme || 'red'}
              onChange={(e) => updateAttributes({ theme: e.target.value })}
              aria-label="टेम्पलेट रंग चुनें"
              title="पूरी टेम्पलेट का रंग/थीम चुनें"
              style={{
                padding: '4px 7px',
                borderRadius: 7,
                border: '1px solid var(--border, #cbd5e1)',
                background: 'var(--input-bg, #ffffff)',
                color: 'var(--text, #0f172a)',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {SW_TPL_THEMES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <EditIconBtn onClick={() => setEditing((p) => !p)} title="कंटेनर टेम्पलेट संपादित करें" />
          </div>
        </div>

        {/* Button Rows */}
        {[
          { key: 'row1Json', list: row1 },
          { key: 'row2Json', list: row2 },
          { key: 'row3Json', list: row3 },
        ].map((rowObj) =>
          rowObj.list.length > 0 ? (
            <div key={rowObj.key} className="sw-tpl-row">
              {rowObj.list.map((btn, i) => {
                const configured = isBtnConfigured(btn)
                const btnEf = parseEffects(btn)
                const btnEfCls = getEffectContainerClasses(btnEf)
                const canEditBtn = Boolean(isChapter || btn.action)
                return (
                  <button
                    key={btn.id || i}
                    type="button"
                    className={`sw-tpl-rect-btn${btnEfCls ? ` ${btnEfCls}` : ''}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (canEditBtn) {
                        openBtnConfigModal({ rowKey: rowObj.key, idx: i }, btn)
                      } else {
                        setEditing((p) => !p)
                      }
                    }}
                    title={
                      canEditBtn
                        ? `"${btn.label || `बटन ${i + 1}`}" को सेट/एडिट करें`
                        : btn.url || '#'
                    }
                    aria-label={
                      canEditBtn
                        ? `"${btn.label || `बटन ${i + 1}`}" को सेट/एडिट करें`
                        : btn.label || `बटन ${i + 1}`
                    }
                    style={
                      canEditBtn
                        ? { justifyContent: 'space-between', gap: 6, padding: '7px 8px 7px 12px', cursor: 'pointer' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span
                      style={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {(() => {
                        const btnAction = inferChapterBtnAction(btn)
                        return isChapter && btnAction === 'pdf_read' ? null : renderActionIcon(btnAction)
                      })()}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <SwEffectInner
                          label={`${btn.label || `बटन ${i + 1}`}${configured ? ' ✓' : ''}`}
                          effects={btnEf}
                        />
                      </span>
                    </span>
                    {canEditBtn ? (
                      <span
                        aria-hidden="true"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 24,
                          height: 24,
                          padding: 0,
                          borderRadius: 6,
                          border: '1px solid currentColor',
                          background: 'rgba(255, 255, 255, 0.08)',
                          color: 'inherit',
                          flexShrink: 0,
                        }}
                      >
                        <Pencil size={12} />
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null,
        )}

        {/* Inline Edit Drawer when Pencil is clicked */}
        {editing ? (
          <div
            style={{
              marginTop: 8,
              paddingTop: 10,
              borderTop: '1px dashed var(--border, #cbd5e1)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                value={title}
                onChange={(e) => updateAttributes({ title: e.target.value })}
                placeholder="कंटेनर टाइटल..."
                style={{ ...inputStyle, flex: '2 1 200px', fontWeight: 700 }}
              />
              <input
                type="text"
                value={playLabel}
                onChange={(e) => updateAttributes({ playLabel: e.target.value })}
                placeholder={isChapter ? 'शेयर बटन नाम (शेयर)' : 'प्ले बटन नाम (Start)'}
                style={{ ...inputStyle, flex: '1 1 110px' }}
              />
              <input
                type="text"
                value={playUrl}
                onChange={(e) => updateAttributes({ playUrl: e.target.value })}
                placeholder={isChapter ? 'शेयर लिंक (वैकल्पिक: # = वर्तमान पेज)' : 'प्ले बटन लिंक (/quiz या https://...)'}
                style={{ ...inputStyle, flex: '1 1 150px' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.73rem', fontWeight: 700, opacity: 0.85 }}>
                ✨ पूरे कार्ड के एनीमेशन (Card Effects):
              </span>
              <SwEffectCheckboxes
                effects={{ effectsJson }}
                onChange={(patch) => updateAttributes({ effectsJson: patch.effectsJson || '{}' })}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.73rem', fontWeight: 700, opacity: 0.85 }}>
                ✨ शीर्ष बटन ({playLabel || (isChapter ? 'सारांश' : 'Start')}) के एनीमेशन:
              </span>
              <SwEffectCheckboxes
                effects={{ effectsJson: playEffectsJson }}
                onChange={(patch) => updateAttributes({ playEffectsJson: patch.effectsJson || '{}' })}
              />
            </div>

            {editableRows.map((rowCfg) => (
              <div key={rowCfg.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ fontSize: '0.73rem', fontWeight: 700, opacity: 0.85 }}>
                    {rowCfg.heading} ({rowCfg.list.length}):
                  </span>
                  <button
                    type="button"
                    className="adm-btn-secondary"
                    onClick={() =>
                      updateAttributes({
                        [rowCfg.key]: JSON.stringify([
                          ...rowCfg.list,
                          {
                            id: `${rowCfg.prefix}_${Date.now().toString(36)}`,
                            label: `बटन ${rowCfg.list.length + 1}`,
                            url: '#',
                          },
                        ]),
                      })
                    }
                    style={{ padding: '2px 8px', fontSize: '0.72rem', gap: 3 }}
                  >
                    <Plus size={12} /> बटन जोड़ें
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 6 }}>
                  {rowCfg.list.map((btn, idx) => {
                    const fxKey = `${rowCfg.key}_${idx}`
                    const isFxOpen = expandedBtnFx === fxKey
                    return (
                    <div key={btn.id || idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <input
                          type="text"
                          value={btn.label || ''}
                          onChange={(e) => updateRowBtn(rowCfg.key, rowCfg.list, idx, { label: e.target.value })}
                          placeholder={`बटन ${idx + 1} नाम`}
                          style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                        />
                        <button
                          type="button"
                          onClick={() => setExpandedBtnFx(isFxOpen ? '' : fxKey)}
                          title="बटन एनीमेशन चुनें"
                          style={{
                            padding: '4px 6px',
                            borderRadius: 6,
                            border: isFxOpen ? '1px solid #3b82f6' : '1px solid var(--border, #cbd5e1)',
                            background: isFxOpen ? 'rgba(59,130,246,0.16)' : 'transparent',
                            color: 'inherit',
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          ✨
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAttributes({
                              [rowCfg.key]: JSON.stringify(rowCfg.list.filter((_, i) => i !== idx)),
                            })
                          }
                          title="बटन हटाएं"
                          style={{ padding: '4px 5px', borderRadius: 6, border: '1px solid rgba(220,38,38,0.3)', background: 'transparent', color: '#dc2626', cursor: 'pointer', flexShrink: 0 }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={btn.url || ''}
                        onChange={(e) => updateRowBtn(rowCfg.key, rowCfg.list, idx, { url: e.target.value })}
                        placeholder={`बटन ${idx + 1} लिंक`}
                        style={inputStyle}
                      />
                      {isFxOpen ? (
                        <SwEffectCheckboxes
                          effects={btn}
                          onChange={(patch) => updateRowBtn(rowCfg.key, rowCfg.list, idx, patch)}
                        />
                      ) : null}
                    </div>
                  )})}
                </div>
              </div>
            ))}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <SaveDeleteBar onSave={() => setEditing(false)} onDelete={deleteNode} />
            </div>
          </div>
        ) : null}
      </section>

      {/* Per-Button Action Config Modal */}
      {activeBtnModal && modalBtn && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="media-modal-backdrop"
              role="dialog"
              aria-modal="true"
              style={{ zIndex: 9999, padding: 0 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) handleCloseBtnModal(modalBtn)
              }}
            >
              <div
                className="media-modal-card is-wide"
                style={{
                  width: '100vw',
                  maxWidth: '100vw',
                  height: '100dvh',
                  maxHeight: '100dvh',
                  borderRadius: 0,
                  margin: 0,
                  overflowY: modalAction === 'doc_popup' ? 'hidden' : 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div className="cms-card-head" style={{ marginBottom: 0 }}>
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
                    {modalAction === 'pdf_read'
                      ? 'अध्याय पढ़ें — PDF चुनें / अपलोड करें'
                      : modalAction === 'pdf_download'
                        ? `${modalBtn.label || 'डाउनलोड'} — PDF चुनें / अपलोड करें`
                        : modalAction === 'doc_popup'
                          ? `${modalBtn.label || 'डॉक्यूमेंट'} — सामग्री लिखें / फॉर्मेट करें`
                          : modalAction === 'quiz_play'
                            ? 'क्विज़ जोड़ें / प्रश्न पेस्ट करें'
                            : modalAction === 'quiz_bookmarks'
                              ? 'बुकमार्क प्रश्न सेटिंग'
                              : modalAction === 'quiz_leaderboard'
                                ? 'लीडरबोर्ड सेटिंग'
                                : 'बटन सेटिंग'}
                  </h2>
                  <button type="button" className="admin-pill-link" onClick={() => handleCloseBtnModal(modalBtn)}>
                    बंद करें
                  </button>
                </div>

                {/* Button Label Row */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={modalBtn.label || ''}
                    onChange={(e) => {
                      if (isSummaryModal || isQuizHeaderModal) {
                        updateAttributes({ playLabel: e.target.value })
                        return
                      }
                      updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                        label: e.target.value,
                      })
                    }}
                    placeholder="बटन का नाम..."
                    style={{ ...inputStyle, flex: '1 1 200px', fontWeight: 700 }}
                  />
                  {modalAction === 'pdf_read' || modalAction === 'pdf_download' || !modalAction ? (
                    <input
                      type="text"
                      value={modalBtn.url || ''}
                      onChange={(e) =>
                        updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                          url: e.target.value,
                        })
                      }
                      placeholder="PDF लिंक (https://... या नीचे से अपलोड/चुनें)"
                      style={{ ...inputStyle, flex: '2 1 280px' }}
                    />
                  ) : null}
                </div>

                {/* 1. PDF Upload / MediaLibrary */}
                {modalAction === 'pdf_read' || modalAction === 'pdf_download' ? (
                  <MediaLibrary
                    onSelectMedia={(item) => {
                      updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                        url: item.url || '',
                        fileName: item.name || '',
                      })
                      setActiveBtnModal(null)
                    }}
                  />
                ) : null}

                {/* 2. Post Linker (Best for SEO) + Rich Text Document Editor (Summary / Keywords / One-Liner) */}
                {modalAction === 'doc_popup' ? (() => {
                  const currentLinkUrl = modalBtn.url && modalBtn.url !== '#' ? modalBtn.url : ''
                  const q = postSearch.trim().toLowerCase()
                  const filteredPosts = q
                    ? postOptions.filter(
                        (p) =>
                          String(p.title || '').toLowerCase().includes(q) ||
                          String(p.slug || '').toLowerCase().includes(q),
                      )
                    : postOptions
                  const setDocLinkUrl = (nextUrl) => {
                    const normalized = String(nextUrl || '').trim() || '#'
                    if (isSummaryModal) {
                      updateAttributes({ playUrl: normalized })
                      return
                    }
                    updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                      url: normalized,
                    })
                  }
                  return (
                    <>
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(37, 99, 235, 0.28)',
                          background: 'rgba(37, 99, 235, 0.06)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.84rem' }}>
                            🔗 पोस्ट से लिंक करें (Google SEO व फास्ट लोडिंग के लिए सर्वश्रेष्ठ)
                          </strong>
                          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="adm-btn-primary"
                              onClick={() => setActiveBtnModal(null)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                padding: '5px 12px',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                borderRadius: 8,
                                border: '1px solid #15803d',
                                background: '#16a34a',
                                color: '#ffffff',
                                cursor: 'pointer',
                              }}
                            >
                              <Check size={13} /> सहेजें व बंद करें
                            </button>
                            <button
                              type="button"
                              onClick={handleRefreshPosts}
                              disabled={loadingPosts}
                              style={{
                                ...inputStyle,
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                              }}
                            >
                              {loadingPosts ? 'लोड हो रहा...' : '🔄 पोस्ट रिफ्रेश करें'}
                            </button>
                            {currentLinkUrl ? (
                              <button
                                type="button"
                                onClick={() => setDocLinkUrl('#')}
                                style={{
                                  ...inputStyle,
                                  cursor: 'pointer',
                                  color: '#dc2626',
                                  borderColor: 'rgba(220, 38, 38, 0.35)',
                                  fontWeight: 700,
                                  fontSize: '0.74rem',
                                }}
                              >
                                लिंक हटाएं
                              </button>
                            ) : null}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={postSearch}
                            onChange={(e) => setPostSearch(e.target.value)}
                            placeholder="पोस्ट खोजें (टाइटल या slug)..."
                            style={{ ...inputStyle, flex: '1 1 180px' }}
                          />
                          <select
                            value={currentLinkUrl}
                            onChange={(e) => {
                              if (e.target.value) setDocLinkUrl(e.target.value)
                            }}
                            style={{ ...inputStyle, flex: '2 1 260px', cursor: 'pointer' }}
                            aria-label="लिंक करने के लिए पोस्ट चुनें"
                          >
                            <option value="">
                              {loadingPosts
                                ? 'पोस्ट सूची लोड हो रही है...'
                                : `-- पोस्ट चुनें (${filteredPosts.length}) --`}
                            </option>
                            {filteredPosts.map((p) => {
                              const pUrl = `/post/${p.slug}`
                              const isDupSlug = postOptions.some(
                                (other) =>
                                  other.id !== p.id &&
                                  String(other.slug || '').trim().toLowerCase() ===
                                    String(p.slug || '').trim().toLowerCase(),
                              )
                              return (
                                <option key={p.id} value={pUrl}>
                                  {p.title || p.slug} {p.status === 'draft' ? '(Draft)' : ''} — {pUrl}
                                  {isDupSlug ? ' ⚠️ (डुप्लीकेट URL!)' : ''}
                                </option>
                              )
                            })}
                          </select>
                        </div>
                        <input
                          type="text"
                          value={currentLinkUrl}
                          onChange={(e) => setDocLinkUrl(e.target.value)}
                          placeholder="या सीधे पोस्ट URL लिखें (जैसे /post/chapter-1-summary)"
                          style={inputStyle}
                        />
                        {currentLinkUrl ? (
                          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#059669' }}>
                            ✓ लिंक्ड: <code>{currentLinkUrl}</code> — क्लिक करने पर बिना पेज रीलोड हुए तुरंत खुलेगा (नीचे का पॉपअप एडिटर वैकल्पिक है)।
                          </div>
                        ) : isQuizContainer ? (
              <button
                type="button"
                className={`sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  openBtnConfigModal({ rowKey: 'quiz_header', idx: 0 }, headerLinkedQuizBtn)
                }}
                title="क्विज़ चुनें / जोड़ें"
                aria-label="क्विज़ चुनें / जोड़ें"
                style={{ cursor: 'pointer', gap: 6, padding: '5px 8px 5px 12px' }}
              >
                <SwEffectInner
                  label={`▶ ${playLabel || 'Start'}${headerLinkedQuizBtn?.quizId ? ' ✓' : ''}`}
                  effects={playEf}
                />
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 5,
                    border: '1px solid rgba(255,255,255,0.65)',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#ffffff',
                  }}
                >
                  <Pencil size={11} />
                </span>
              </button>
            ) : (
                          <div style={{ fontSize: '0.75rem', opacity: 0.78 }}>
                            यदि आप पोस्ट लिंक चुनते हैं, तो क्लिक पर वही पोस्ट खुलेगी। यदि लिंक खाली रखते हैं, तो नीचे लिखा पॉपअप टेक्स्ट दिखेगा।
                          </div>
                        )}
                      </div>
                      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                        <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>एडिटर लोड हो रहा है...</div>}>
                          <LazyRichTextEditor
                            collapsible={false}
                            fullHeight
                            hideStatusBar
                            value={modalBtn.rawHtml || ''}
                            onChange={(val) => {
                              if (isSummaryModal) {
                                updateAttributes({ summaryHtml: val })
                                return
                              }
                              updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                                rawHtml: val,
                              })
                            }}
                            placeholder={`${modalBtn.label || 'डॉक्यूमेंट'} की वैकल्पिक पॉपअप सामग्री यहाँ लिखें...`}
                          />
                        </Suspense>
                      </div>
                    </>
                  )
                })() : null}

                {/* 3. Existing Quiz Linker + New Quiz Builder */}
                {modalAction === 'quiz_play' ? (() => {
                  const qDefaults = editor?.storage?.quizDefaults || null
                  const qNeedle = quizSearch.trim().toLowerCase()
                  const filteredQuizzes = qNeedle
                    ? quizOptions.filter(
                        (q) =>
                          String(q.title || '').toLowerCase().includes(qNeedle) ||
                          String(q.id || '').toLowerCase().includes(qNeedle) ||
                          String(q.collectionId || '').toLowerCase().includes(qNeedle) ||
                          String(q.category || '').toLowerCase().includes(qNeedle),
                      )
                    : quizOptions
                  const currentQuizId = String(modalBtn.quizId || '').trim()
                  return (
                    <>
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(37, 99, 235, 0.28)',
                          background: 'rgba(37, 99, 235, 0.06)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.84rem' }}>
                            🔗 पहले से बने क्विज़ से लिंक करें (Select Saved Quiz)
                          </strong>
                          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={handleRefreshQuizzes}
                              disabled={loadingQuizzes}
                              style={{
                                ...inputStyle,
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                              }}
                            >
                              {loadingQuizzes ? 'लोड हो रहा...' : '🔄 क्विज़ रिफ्रेश करें'}
                            </button>
                            {currentQuizId ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => applyQuizLinkToContainer(null, false)}
                                  style={{
                                    ...inputStyle,
                                    cursor: 'pointer',
                                    color: '#dc2626',
                                    borderColor: 'rgba(220, 38, 38, 0.35)',
                                    fontWeight: 700,
                                    fontSize: '0.74rem',
                                  }}
                                >
                                  लिंक हटाएं
                                </button>
                                <button
                                  type="button"
                                  className="adm-btn-primary"
                                  onClick={() => setActiveBtnModal(null)}
                                  style={{ padding: '5px 12px', fontSize: '0.74rem' }}
                                >
                                  <Check size={13} /> सहेजें व बंद करें
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={quizSearch}
                            onChange={(e) => setQuizSearch(e.target.value)}
                            placeholder="क्विज़ खोजें (टाइटल, ID या कलेक्शन)..."
                            style={{ ...inputStyle, flex: '1 1 180px' }}
                          />
                          <select
                            value={currentQuizId}
                            onChange={(e) => {
                              const pickedId = e.target.value
                              if (!pickedId) return
                              const chosen = quizOptions.find((q) => q.id === pickedId)
                              if (!chosen) return
                              const itemType = String(chosen.itemType || '').toLowerCase()
                              const routePrefix =
                                itemType === 'practice'
                                  ? 'practice'
                                  : itemType === 'ncert' || itemType === 'ncert_books'
                                    ? 'ncert'
                                    : 'quiz'
                              const qCount = Array.isArray(chosen.questions)
                                ? chosen.questions.length
                                : chosen.questionCount ?? null
                              applyQuizLinkToContainer(
                                {
                                  id: chosen.id,
                                  title: chosen.title || 'Quiz',
                                  url: `/${routePrefix}/${chosen.id}`,
                                  questionCount: qCount,
                                },
                                false,
                              )
                            }}
                            style={{ ...inputStyle, flex: '2 1 280px', cursor: 'pointer' }}
                            aria-label="लिंक करने के लिए क्विज़ चुनें"
                          >
                            <option value="">
                              {loadingQuizzes
                                ? 'क्विज़ सूची लोड हो रही है...'
                                : `-- पहले से बना क्विज़ चुनें (${filteredQuizzes.length}) --`}
                            </option>
                            {filteredQuizzes.map((q) => {
                              const qCount = Array.isArray(q.questions)
                                ? q.questions.length
                                : q.questionCount ?? 0
                              const tag =
                                q.status === 'draft' || q.active === false
                                  ? ' (Hidden/Draft)'
                                  : ''
                              return (
                                <option key={q.id} value={q.id}>
                                  {q.title || q.id} ({qCount} प्रश्न)
                                  {q.collectionId ? ` — ${q.collectionId}` : ''}
                                  {tag}
                                </option>
                              )
                            })}
                          </select>
                        </div>
                        {currentQuizId ? (
                          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#059669' }}>
                            ✓ लिंक्ड क्विज़: {modalBtn.quizTitle || currentQuizId} (<code>{currentQuizId}</code>) — बुकमार्क व लीडरबोर्ड भी अपने-आप लिंक हो गए हैं।
                          </div>
                        ) : isQuizContainer ? (
              <button
                type="button"
                className={`sw-tpl-play-btn sw-tpl-share-btn${playEfCls ? ` ${playEfCls}` : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  openBtnConfigModal({ rowKey: 'quiz_header', idx: 0 }, headerLinkedQuizBtn)
                }}
                title="क्विज़ चुनें / जोड़ें"
                aria-label="क्विज़ चुनें / जोड़ें"
                style={{ cursor: 'pointer', gap: 6, padding: '5px 8px 5px 12px' }}
              >
                <SwEffectInner
                  label={`▶ ${playLabel || 'Start'}${headerLinkedQuizBtn?.quizId ? ' ✓' : ''}`}
                  effects={playEf}
                />
                <span
                  aria-hidden="true"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    padding: 0,
                    borderRadius: 5,
                    border: '1px solid rgba(255,255,255,0.65)',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#ffffff',
                  }}
                >
                  <Pencil size={11} />
                </span>
              </button>
            ) : (
                          <div style={{ fontSize: '0.75rem', opacity: 0.78 }}>
                            यदि आप ऊपर से पहले से बना क्विज़ चुनते हैं, तो क्लिक पर वही क्विज़ खुलेगी। नया क्विज़ बनाने के लिए नीचे का एडिटर इस्तेमाल करें।
                          </div>
                        )}
                      </div>
                      <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>क्विज इंटरफ़ेस लोड हो रहा है...</div>}>
                        <LazyQuizManager
                          mode={qDefaults?.itemType || 'quizzes'}
                          defaultItemType={qDefaults?.itemType || ''}
                          defaultCategory={qDefaults?.category || ''}
                          defaultSubCategory={qDefaults?.subCategory || ''}
                          onQuizSaved={(quizInfo) => applyQuizLinkToContainer(quizInfo, true)}
                        />
                      </Suspense>
                    </>
                  )
                })() : null}

                {/* 4. Bookmark / Leaderboard Auto-linked Quiz ID */}
                {modalAction === 'quiz_bookmarks' || modalAction === 'quiz_leaderboard' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                        लिंक्ड क्विज़ ID (क्विज़ बटन से अपने आप जुड़ जाती है):
                      </span>
                      <input
                        type="text"
                        value={modalBtn.quizId || ''}
                        onChange={(e) =>
                          updateRowBtn(activeBtnModal.rowKey, modalRowList, activeBtnModal.idx, {
                            quizId: e.target.value,
                          })
                        }
                        placeholder="क्विज़ ID..."
                        style={inputStyle}
                      />
                    </label>
                    <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.78 }}>
                      {modalAction === 'quiz_bookmarks'
                        ? 'जब आप "क्विज़" बटन में क्विज़ जोड़ते हैं, तो यह बटन अपने आप उस क्विज़ से जुड़ जाता है। यूज़र के क्लिक करने पर इस क्विज़ के बुकमार्क्ड प्रश्न दिखेंगे।'
                        : 'जब आप "क्विज़" बटन में क्विज़ जोड़ते हैं, तो यह बटन अपने आप उस क्विज़ से जुड़ जाता है। यूज़र के क्लिक करने पर इस अध्याय की क्विज़ के प्रतिभागियों की रैंकिंग (लीडरबोर्ड) दिखेगी।'}
                    </p>
                  </div>
                ) : null}

                {modalAction !== 'quiz_play' ? (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className="adm-btn-primary"
                      onClick={() => setActiveBtnModal(null)}
                      style={{ padding: '7px 16px', fontSize: '0.84rem' }}
                    >
                      <Check size={14} /> सहेजें व बंद करें
                    </button>
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </NodeViewWrapper>
  )
}
