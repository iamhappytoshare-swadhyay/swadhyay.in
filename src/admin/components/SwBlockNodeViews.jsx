import { useEffect, useRef, useState } from 'react'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import { BookOpen, Calendar, Check, Code2, Download, ExternalLink, FileText, GripVertical, Link2, Pencil, Sparkles, Trash2, X } from 'lucide-react'
import {
  SW_BORDER_DARKNESS,
  SW_BORDER_WIDTHS,
  SW_EFFECT_DEFS,
  ensureCountdownTicker,
  getButtonBorderProps,
  getCountdownMeta,
  getEffectContainerClasses,
  getFloatGlyph,
  getLiveBadgeText,
  getRotateGlyph,
  parseEffects,
  serializeEffects,
} from '../../utils/swEffects.js'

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

export const SW_GRADIENT_DEPTHS = [
  { value: '0', label: 'डार्क: 0%' },
  { value: '20', label: 'डार्क: 20%' },
  { value: '40', label: 'डार्क: 40%' },
  { value: '60', label: 'डार्क: 60%' },
  { value: '80', label: 'डार्क: 80%' },
  { value: '100', label: 'डार्क: 100%' },
]

export const SW_BLOCK_SIZES = [
  { value: 'lg', label: 'बड़ा' },
  { value: 'md', label: 'मध्यम' },
  { value: 'sm', label: 'छोटा' },
  { value: 'xs', label: 'बहुत छोटा' },
]

function getThemeMeta(val) {
  return SW_BLOCK_THEMES.find((t) => t.value === val) || SW_BLOCK_THEMES[0]
}

function SwBorderControls({ borderWidth = '', borderDark = '', onChange, fontSize = '0.76rem' }) {
  const selectStyle = {
    padding: '4px 6px',
    borderRadius: 6,
    border: '1px solid var(--border, #cbd5e1)',
    background: 'var(--input-bg, #ffffff)',
    color: 'var(--text, #0f172a)',
    fontSize,
  }
  return (
    <>
      <select
        value={borderWidth || ''}
        onChange={(e) => onChange({ borderWidth: e.target.value })}
        aria-label="बॉर्डर मोटाई"
        title="बॉर्डर की मोटाई"
        style={selectStyle}
      >
        {SW_BORDER_WIDTHS.map((opt) => (
          <option key={opt.value || 'def'} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <select
        value={borderDark || ''}
        onChange={(e) => onChange({ borderDark: e.target.value })}
        aria-label="बॉर्डर डार्कनेस"
        title="बॉर्डर कितना डार्क हो"
        style={selectStyle}
      >
        {SW_BORDER_DARKNESS.map((opt) => (
          <option key={opt.value || 'def'} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </>
  )
}

export function SwActionButtonView({ node, updateAttributes, deleteNode }) {
  const {
    label = 'बटन',
    description = '',
    url = '#',
    tone = 'primary',
    size = 'md',
    icon = 'none',
    borderWidth = '',
    borderDark = '',
    shimmer = false,
    blinkDot = false,
    liveBadge = false,
    effectsJson = '{}',
    addedAt = '',
  } = node.attrs || {}
  const [editing, setEditing] = useState(false)
  const editStartFilledRef = useRef(Boolean(url && url !== '#'))
  useEffect(() => {
    if (editing) {
      editStartFilledRef.current = Boolean(url && url !== '#')
    }
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  const ef = parseEffects({ effectsJson, shimmer, blinkDot, liveBadge })
  const efCls = getEffectContainerClasses(ef)
  const { styleObj: borderStyleObj } = getButtonBorderProps(borderWidth, borderDark)

  useEffect(() => {
    const onFlush = () => setEditing(false)
    window.addEventListener('sw-editor-flush-blocks', onFlush)
    return () => window.removeEventListener('sw-editor-flush-blocks', onFlush)
  }, [])

  const renderBtnIcon = (iconKey) => {
    if (iconKey === 'download') return <Download size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'external') return <ExternalLink size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'file') return <FileText size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'check') return <Check size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'book') return <BookOpen size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'calendar') return <Calendar size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'sparkles') return <Sparkles size={14} style={{ flexShrink: 0 }} />
    if (iconKey === 'link') return <Link2 size={14} style={{ flexShrink: 0 }} />
    return null
  }
  const iconEl = renderBtnIcon(icon)

  if (!editing) {
    return (
      <NodeViewWrapper
        as="span"
        contentEditable={false}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          verticalAlign: 'middle',
          margin: '2px 4px',
        }}
      >
        <span
          className={`sw-inline-btn sw-inline-btn--${tone || 'primary'} sw-chip-size-${size || 'md'}${description ? ' sw-inline-btn--has-desc' : ''}${efCls ? ` ${efCls}` : ''}`}
          style={{ margin: 0, cursor: 'default', ...borderStyleObj }}
          title={url || '#'}
        >
          {description ? (
            <span className="sw-inline-btn-inner">
              <span className="sw-inline-btn-title">
                {iconEl}
                <SwEffectInner label={label || 'बटन'} effects={ef} />
              </span>
              <span className="sw-inline-btn-desc">{description}</span>
            </span>
          ) : (
            <>
              {iconEl}
              <SwEffectInner label={label || 'बटन'} effects={ef} />
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="बटन संपादित करें"
          aria-label="बटन संपादित करें"
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            border: '1px solid var(--border, #cbd5e1)',
            background: 'var(--card-bg, #ffffff)',
            color: 'var(--text, #0f172a)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
          }}
        >
          <Pencil size={12} />
        </button>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      style={{
        margin: '6px 0',
        padding: '8px 10px',
        borderRadius: 10,
        border: '1.5px solid #2563eb',
        background: 'rgba(37, 99, 235, 0.06)',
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
          color: '#ffffff',
          background: '#2563eb',
          padding: '2px 7px',
          borderRadius: 5,
        }}
      >
        बटन
      </span>
      <input
        type="text"
        value={label}
        onChange={(e) => updateAttributes({ label: e.target.value })}
        placeholder="बटन का नाम"
        style={{
          flex: '1 1 130px',
          padding: '4px 8px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.8rem',
        }}
      />
      <input
        type="text"
        value={description}
        onChange={(e) => updateAttributes({ description: e.target.value })}
        placeholder="डिस्क्रिप्शन (वैकल्पिक)"
        style={{
          flex: '1 1 150px',
          padding: '4px 8px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.8rem',
        }}
      />
      <input
        type="text"
        value={url}
        onChange={(e) => updateAttributes({ url: e.target.value })}
        placeholder="https://..."
        style={{
          flex: '1 1 150px',
          padding: '4px 8px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.8rem',
        }}
      />
      <select
        value={tone}
        onChange={(e) => updateAttributes({ tone: e.target.value })}
        style={{
          padding: '4px 7px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.78rem',
        }}
      >
        <option value="primary">नीला</option>
        <option value="emerald">हरा</option>
        <option value="amber">अम्बर</option>
        <option value="rose">लाल/गुलाबी</option>
        <option value="purple">बैंगनी</option>
        <option value="slate">स्लेट</option>
      </select>
      <select
        value={size || 'md'}
        onChange={(e) => updateAttributes({ size: e.target.value })}
        aria-label="बटन साइज"
        title="बटन का आकार"
        style={{
          padding: '4px 6px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.76rem',
        }}
      >
        {SW_BLOCK_SIZES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <select
        value={icon || 'none'}
        onChange={(e) => updateAttributes({ icon: e.target.value })}
        aria-label="बटन आइकन"
        title="बटन का आइकन"
        style={{
          padding: '4px 6px',
          borderRadius: 6,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.76rem',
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
      <SwBorderControls
        borderWidth={borderWidth}
        borderDark={borderDark}
        onChange={(patch) => updateAttributes(patch)}
      />
      <button
        type="button"
        onClick={() => {
          const isNowFilled = Boolean(url && url !== '#')
          if (!editStartFilledRef.current && !addedAt && isNowFilled) {
            updateAttributes({ addedAt: String(Date.now()) })
          } else if (!isNowFilled && addedAt) {
            updateAttributes({ addedAt: '' })
          }
          setEditing(false)
        }}
        title="सेव करें"
        style={{
          padding: '4px 10px',
          borderRadius: 6,
          border: 'none',
          background: '#2563eb',
          color: '#ffffff',
          fontSize: '0.78rem',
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
        onClick={deleteNode}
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
      <SwEffectCheckboxes
        effects={ef}
        onChange={(patch) => updateAttributes(patch)}
      />
    </NodeViewWrapper>
  )
}

function HtmlPasteModal({ open, initialHtml, onClose, onSave }) {
  const [draft, setDraft] = useState(initialHtml || '')
  useEffect(() => {
    if (!open) return undefined
    const onFlush = () => onSave(draft)
    window.addEventListener('sw-editor-flush-blocks', onFlush)
    return () => window.removeEventListener('sw-editor-flush-blocks', onFlush)
  }, [open, draft, onSave])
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

export function SwEffectInner({ label, effects }) {
  const ef = parseEffects(effects)
  useEffect(() => {
    if (ef.countdown) ensureCountdownTicker()
  }, [ef.countdown])
  const cdMeta = ef.countdown ? getCountdownMeta(ef.countdownStyle) : null
  return (
    <>
      {ef.blinkDot ? (
        <span
          className={`interactive-btn-live-dot sw-ef-dot-${ef.blinkDotStyle || 'green'}`}
          aria-hidden="true"
        />
      ) : null}
      {ef.eq ? (
        <span className={`sw-ef-eq sw-ef-eq-${ef.eqStyle || 'white'}`} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      ) : null}
      {ef.rotateIcon ? (
        <span className="sw-ef-rotate" aria-hidden="true">
          {getRotateGlyph(ef.rotateIconStyle)}
        </span>
      ) : null}
      {ef.floatIcon ? (
        <span className="sw-ef-float" aria-hidden="true">
          {getFloatGlyph(ef.floatIconStyle)}
        </span>
      ) : null}
      {ef.dlArrow ? (
        <span className={`sw-ef-dlarrow sw-ef-dlarrow-${ef.dlArrowStyle || 'bounce'}`} aria-hidden="true">
          {ef.dlArrowStyle === 'double' ? '⏬' : '⬇'}
        </span>
      ) : null}
      {ef.gradText ? (
        <span className={`sw-ef-gradtext sw-ef-gradtext-${ef.gradTextStyle || 'rainbow'}`}>
          {label}
        </span>
      ) : (
        <span>{label}</span>
      )}
      {cdMeta ? (
        <span
          className={`sw-ef-countdown sw-ef-cd-${cdMeta.tone}`}
          data-sw-countdown={cdMeta.seconds}
        >
          {cdMeta.text}
        </span>
      ) : null}
      {ef.liveBadge ? (
        <span className={`interactive-btn-live-pill sw-ef-live-${ef.liveBadgeStyle || 'glass'}`}>
          {getLiveBadgeText(ef.liveBadgeStyle || 'glass')}
        </span>
      ) : null}
    </>
  )
}

export function SwEffectCheckboxes({ effects, shimmer = false, blinkDot = false, liveBadge = false, onChange }) {
  const ef = parseEffects(effects || { shimmer, blinkDot, liveBadge })
  return (
    <div
      className="sw-ef-bar"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {SW_EFFECT_DEFS.map((def) => {
        const active = Boolean(ef[def.key])
        const styleVal = ef[def.styleKey] || def.defaultStyle
        return (
          <div key={def.key} className={`sw-ef-chip${active ? ' is-active' : ''}`} title={def.title}>
            <label className="sw-ef-chip-label">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => {
                  const next = { ...ef, [def.key]: e.target.checked }
                  onChange(serializeEffects(next))
                }}
              />
              <span>{def.label}</span>
            </label>
            {active && def.options?.length ? (
              <select
                className="sw-ef-chip-select"
                value={styleVal}
                aria-label={`${def.title} स्टाइल`}
                onChange={(e) => {
                  const next = { ...ef, [def.key]: true, [def.styleKey]: e.target.value }
                  onChange(serializeEffects(next))
                }}
              >
                {def.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export function SwHtmlBlockView({ node, updateAttributes, deleteNode }) {
  const { title = '', theme = 'royal', size = 'md', gradientDepth = '0', borderWidth = '', borderDark = '', rawHtml = '', shimmer = false, blinkDot = false, liveBadge = false, effectsJson = '{}', addedAt = '' } = node.attrs || {}
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(() => !title && !rawHtml)
  const editStartFilledRef = useRef(
    Boolean(
      (rawHtml && String(rawHtml).replace(/<[^>]+>/g, '').trim()) ||
        /<(?:img|iframe|video|audio|table|script|input|canvas|form)\b/i.test(String(rawHtml || '')),
    ),
  )
  useEffect(() => {
    if (editing) {
      editStartFilledRef.current = Boolean(
        (rawHtml && String(rawHtml).replace(/<[^>]+>/g, '').trim()) ||
          /<(?:img|iframe|video|audio|table|script|input|canvas|form)\b/i.test(String(rawHtml || '')),
      )
    }
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  const meta = getThemeMeta(theme)
  const ef = parseEffects({ effectsJson, shimmer, blinkDot, liveBadge })
  const efCls = getEffectContainerClasses(ef)
  const { styleObj: borderStyleObj } = getButtonBorderProps(borderWidth, borderDark)

  function resolveAddedAtPatch(htmlVal) {
    const isNowFilled = Boolean(
      (htmlVal && String(htmlVal).replace(/<[^>]+>/g, '').trim()) ||
        /<(?:img|iframe|video|audio|table|script|input|canvas|form)\b/i.test(String(htmlVal || '')),
    )
    if (!editStartFilledRef.current && !addedAt && isNowFilled) {
      return { addedAt: String(Date.now()) }
    }
    if (!isNowFilled && addedAt) {
      return { addedAt: '' }
    }
    return {}
  }

  function handleSaveRow() {
    updateAttributes({
      title: title || '',
      theme: theme || 'royal',
      size: size || 'md',
      gradientDepth: gradientDepth !== undefined && gradientDepth !== '' ? String(gradientDepth) : '0',
      borderWidth: borderWidth || '',
      borderDark: borderDark || '',
      rawHtml: rawHtml || '',
      ...resolveAddedAtPatch(rawHtml),
      ...serializeEffects(ef),
    })
    setEditing(false)
  }

  useEffect(() => {
    if (!editing) return undefined
    const onFlush = () => {
      updateAttributes({
        title: title || '',
        theme: theme || 'royal',
        size: size || 'md',
        gradientDepth: gradientDepth !== undefined && gradientDepth !== '' ? String(gradientDepth) : '0',
        borderWidth: borderWidth || '',
        borderDark: borderDark || '',
        rawHtml: rawHtml || '',
        ...resolveAddedAtPatch(rawHtml),
        ...serializeEffects(ef),
      })
      setEditing(false)
    }
    window.addEventListener('sw-editor-flush-blocks', onFlush)
    return () => window.removeEventListener('sw-editor-flush-blocks', onFlush)
  }, [editing, title, theme, size, gradientDepth, borderWidth, borderDark, rawHtml, ef, addedAt, updateAttributes]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!editing) {
    return (
      <NodeViewWrapper
        as="div"
        contentEditable={false}
        style={{
          margin: '6px 0',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
        }}
      >
        <span
          className={`sw-html-trigger-btn sw-card-theme-${theme || 'royal'} sw-grad-${gradientDepth !== undefined && gradientDepth !== '' ? gradientDepth : '0'} sw-chip-size-${size || 'md'}${efCls ? ` ${efCls}` : ''}`}
          style={{ cursor: 'default', ...borderStyleObj }}
          title={title || 'HTML'}
        >
          <SwEffectInner label={title || 'HTML'} effects={ef} />
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="HTML विकल्प संपादित करें"
          aria-label="HTML विकल्प संपादित करें"
          style={{
            width: 28,
            height: 28,
            borderRadius: 7,
            border: '1px solid var(--border, #cbd5e1)',
            background: 'var(--card-bg, #ffffff)',
            color: 'var(--text, #0f172a)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
          }}
        >
          <Pencil size={13} />
        </button>
      </NodeViewWrapper>
    )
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

      <select
        value={size || 'md'}
        onChange={(e) => updateAttributes({ size: e.target.value })}
        aria-label="HTML चिप साइज"
        title="चिप/बटन का आकार"
        style={{
          padding: '5px 6px',
          borderRadius: 7,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.78rem',
        }}
      >
        {SW_BLOCK_SIZES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>

      <select
        value={gradientDepth !== undefined && gradientDepth !== '' ? gradientDepth : '0'}
        onChange={(e) => updateAttributes({ gradientDepth: e.target.value })}
        aria-label="ग्रेडिएंट डार्कनेस"
        title="थीम ग्रेडिएंट कितना डार्क हो"
        style={{
          padding: '5px 8px',
          borderRadius: 7,
          border: '1px solid var(--border, #cbd5e1)',
          background: 'var(--input-bg, #ffffff)',
          color: 'var(--text, #0f172a)',
          fontSize: '0.8rem',
        }}
      >
        {SW_GRADIENT_DEPTHS.map((g) => (
          <option key={g.value} value={g.value}>
            {g.label}
          </option>
        ))}
      </select>

      <SwBorderControls
        borderWidth={borderWidth}
        borderDark={borderDark}
        onChange={(patch) => updateAttributes(patch)}
        fontSize="0.8rem"
      />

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
          background: '#2563eb',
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
        <span>सेव</span>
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
        effects={ef}
        onChange={(patch) => updateAttributes(patch)}
      />

      <HtmlPasteModal
        key={modalOpen ? 'open' : 'closed'}
        open={modalOpen}
        initialHtml={rawHtml}
        onClose={() => setModalOpen(false)}
        onSave={(val) => {
          updateAttributes({ rawHtml: val, ...resolveAddedAtPatch(val) })
          setModalOpen(false)
        }}
      />
    </NodeViewWrapper>
  )
}

export function SwContainerCardView({ node, updateAttributes, deleteNode }) {
  const patchAttributes = (patch) => updateAttributes(patch)
  const { title = '', subtitle = '', theme = 'royal', cols = '1', effectsJson = '{}' } = node.attrs || {}
  const meta = getThemeMeta(theme)
  const [localTitle, setLocalTitle] = useState(title)
  const [localSubtitle, setLocalSubtitle] = useState(subtitle)
  const [showEffects, setShowEffects] = useState(false)
  const titleFocusedRef = useRef(false)
  const subtitleFocusedRef = useRef(false)
  const ef = parseEffects({ effectsJson })
  const efCls = getEffectContainerClasses(ef)
  const activeEffectCount = SW_EFFECT_DEFS.filter((def) => Boolean(ef[def.key])).length

  useEffect(() => {
    if (!titleFocusedRef.current) setLocalTitle(title)
  }, [title])

  useEffect(() => {
    if (!subtitleFocusedRef.current) setLocalSubtitle(subtitle)
  }, [subtitle])

  return (
    <NodeViewWrapper
      as="div"
      className={`sw-container-card-editor${efCls ? ` ${efCls}` : ''}`}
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
      {/* Top Bar: Drag Handle + Title Box on Top-Left, Theme + Delete on right */}
      <div
        contentEditable={false}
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
        <span
          data-drag-handle=""
          title="खींचकर क्रम बदलें (Drag to reorder)"
          style={{
            cursor: 'grab',
            display: 'inline-flex',
            alignItems: 'center',
            padding: '4px 2px',
            opacity: 0.7,
          }}
        >
          <GripVertical size={15} />
        </span>
        {/* Top-Left Title Box */}
        <input
          type="text"
          value={localTitle}
          onFocus={() => {
            titleFocusedRef.current = true
          }}
          onBlur={() => {
            titleFocusedRef.current = false
            if (localTitle !== title) patchAttributes({ title: localTitle })
          }}
          onChange={(e) => {
            const val = e.target.value
            setLocalTitle(val)
            patchAttributes({ title: val })
          }}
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
        <input
          type="text"
          value={localSubtitle}
          onFocus={() => {
            subtitleFocusedRef.current = true
          }}
          onBlur={() => {
            subtitleFocusedRef.current = false
            if (localSubtitle !== subtitle) updateAttributes({ subtitle: localSubtitle })
          }}
          onChange={(e) => {
            const val = e.target.value
            setLocalSubtitle(val)
            updateAttributes({ subtitle: val })
          }}
          placeholder="सब-टाइटल (वैकल्पिक)..."
          style={{
            flex: '1 1 180px',
            maxWidth: 280,
            textAlign: 'left',
            padding: '5px 9px',
            borderRadius: 7,
            border: `1px solid ${meta.border}`,
            background: 'var(--input-bg, #ffffff)',
            color: 'var(--text, #0f172a)',
            fontSize: '0.78rem',
            fontWeight: 500,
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
          <select
            value={cols || '1'}
            onChange={(e) => updateAttributes({ cols: e.target.value })}
            aria-label="कंटेनर कॉलम लेआउट"
            title="कॉलम ग्रिड (1 / 2 / 3 कॉलम)"
            style={{
              padding: '4px 7px',
              borderRadius: 6,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--input-bg, #ffffff)',
              color: 'var(--text, #0f172a)',
              fontSize: '0.76rem',
            }}
          >
            <option value="1">1 कॉलम</option>
            <option value="2">2 कॉलम</option>
            <option value="3">3 कॉलम</option>
          </select>
          <button
            type="button"
            onClick={() => setShowEffects((p) => !p)}
            title="कंटेनर कार्ड एनीमेशन (Effects)"
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              border: `1px solid ${showEffects || activeEffectCount > 0 ? '#2563eb' : 'var(--border, #cbd5e1)'}`,
              background: showEffects || activeEffectCount > 0 ? 'rgba(37, 99, 235, 0.14)' : 'var(--input-bg, #ffffff)',
              color: showEffects || activeEffectCount > 0 ? '#2563eb' : 'var(--text, #0f172a)',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Sparkles size={13} />
            <span>{activeEffectCount > 0 ? `एनीमेशन (${activeEffectCount})` : 'एनीमेशन'}</span>
          </button>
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

      {showEffects ? (
        <div contentEditable={false}>
          <SwEffectCheckboxes
            effects={{ effectsJson }}
            onChange={(patch) => updateAttributes({ effectsJson: patch.effectsJson || '{}' })}
          />
        </div>
      ) : null}

      {activeEffectCount > 0 && localTitle ? (
        <div
          contentEditable={false}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            borderRadius: 7,
            background: meta.header,
            color: '#ffffff',
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        >
          <span style={{ fontSize: '0.7rem', opacity: 0.85 }}>प्रिव्यू:</span>
          <SwEffectInner label={localTitle} effects={ef} />
        </div>
      ) : null}

      {/* Blank-document-like editable space inside the container */}
      <NodeViewContent
        as="div"
        className={`sw-container-card-editor-body sw-container-cols-${cols || '1'}`}
        style={{
          minHeight: 72,
          padding: '8px 10px',
          borderRadius: 8,
          border: `1px dashed ${meta.border}`,
          background: 'var(--card-bg, rgba(255, 255, 255, 0.72))',
        }}
      />

      <div
        contentEditable={false}
        style={{
          fontSize: '0.72rem',
          opacity: 0.72,
          userSelect: 'none',
          paddingLeft: 2,
        }}
      >
        अंदर क्लिक करके लिखें या कर्सर की जगह पर लेफ्ट वर्टीकल ग्रिड से कोई भी एलिमेंट जोड़ें।
      </div>
    </NodeViewWrapper>
  )
}
