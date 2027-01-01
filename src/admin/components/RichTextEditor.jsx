import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react'
import { CellSelection, cellAround } from '@tiptap/pm/tables'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import TextAlign from '@tiptap/extension-text-align'
import { TableKit } from '@tiptap/extension-table'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Eraser,
  Eye,
  FileCode,
  FileText,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Languages,
  Link as LinkIcon,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Omega,
  Palette,
  PlusSquare,
  Quote,
  Redo2,
  Search,
  Scissors,
  Sigma,
  Smartphone,
  SpellCheck,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Video,
} from 'lucide-react'
import { renderLatexPreview, renderMathInHtml } from '../../utils/renderMathHtml.js'
import { decodeUtf8B64 } from '../../utils/swCodec.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { WORKER_API_URL } from '../../config/constants.js'
import { resolveReliableMediaUrl, uploadMediaFile } from '../../services/mediaService.js'
import SwHtmlViewerModal from '../../components/SwHtmlViewerModal.jsx'
import MediaLibrary from '../MediaLibrary.jsx'
import {
  ActionButton,
  JumpBreak,
  LineHeight,
  StyledText,
  SwAlertBox,
  SwContainerCard,
  SwFaqBox,
  SwHtmlBlock,
  SwKeyInfoBox,
  SwPdfCard,
  SwQuickLinks,
  SwTemplateContainer,
  TableStyling,
  VideoEmbed,
  resolveVideoEmbed,
} from './tiptapExtensions.js'
import { SW_BORDER_DARKNESS, SW_BORDER_WIDTHS } from '../../utils/swEffects.js'
import { SwEffectCheckboxes } from './SwBlockNodeViews.jsx'
import { SwImageNodeView } from './SwRichBlockNodeViews.jsx'

const ResizableImage = Image.extend({
  draggable: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: '480px',
        parseHTML: (element) => element.getAttribute('data-sw-width') || element.style.width || element.getAttribute('width') || '',
        renderHTML: (attributes) =>
          attributes.width
            ? {
                'data-sw-width': attributes.width,
                style: `width: ${attributes.width}; max-width: 100%; height: auto;`,
              }
            : {},
      },
      autoCap: {
        default: false,
        parseHTML: () => false,
        renderHTML: () => ({}),
      },
      align: {
        default: 'right',
        parseHTML: (element) => element.getAttribute('data-sw-align') || 'right',
        renderHTML: (attributes) => ({ 'data-sw-align': attributes.align || 'right' }),
      },
      wrap: {
        default: 'right',
        parseHTML: (element) => element.getAttribute('data-sw-wrap') || 'right',
        renderHTML: (attributes) => ({ 'data-sw-wrap': attributes.wrap || 'right' }),
      },
      border: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-sw-border') === 'true',
        renderHTML: (attributes) => (attributes.border ? { 'data-sw-border': 'true' } : {}),
      },
      rounded: {
        default: true,
        parseHTML: (element) => element.getAttribute('data-sw-rounded') !== 'false',
        renderHTML: (attributes) => (attributes.rounded === false ? { 'data-sw-rounded': 'false' } : {}),
      },
      caption: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-sw-caption') || '',
        renderHTML: (attributes) => (attributes.caption ? { 'data-sw-caption': attributes.caption } : {}),
      },
    }
  },
  renderHTML({ HTMLAttributes }) {
    const align = HTMLAttributes['data-sw-align'] || 'right'
    const wrap = HTMLAttributes['data-sw-wrap'] || 'right'
    const border = HTMLAttributes['data-sw-border'] === 'true'
    const rounded = HTMLAttributes['data-sw-rounded'] !== 'false'
    return [
      'img',
      {
        ...HTMLAttributes,
        class: `sw-rich-img sw-img-wrap-${wrap} sw-img-align-${align}${border ? ' is-bordered' : ''}${rounded ? ' is-rounded' : ''}`,
      },
    ]
  },
  addNodeView() {
    return ReactNodeViewRenderer(SwImageNodeView)
  },
})

const FONT_FAMILIES = [
  { label: 'Default Font', value: '' },
  { label: 'Noto Sans Devanagari', value: '"Noto Sans Devanagari", sans-serif' },
  { label: 'Inter / Sans', value: 'Inter, system-ui, sans-serif' },
  { label: 'Georgia (Serif)', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Courier New (Mono)', value: '"Courier New", monospace' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
]

const FONT_SIZES = [
  { label: 'Font Size', value: '' },
  { label: '10', value: '10px' },
  { label: '12', value: '12px' },
  { label: '14', value: '14px' },
  { label: '16', value: '16px' },
  { label: '18', value: '18px' },
  { label: '20', value: '20px' },
  { label: '25', value: '25px' },
  { label: '30', value: '30px' },
  { label: '40', value: '40px' },
  { label: '50', value: '50px' },
]

const LINE_HEIGHTS = [
  { label: 'Line Spacing', value: '' },
  { label: '1.0 (Tight)', value: '1.0' },
  { label: '1.15', value: '1.15' },
  { label: '1.35', value: '1.35' },
  { label: '1.5', value: '1.5' },
  { label: '1.75', value: '1.75' },
  { label: '2.0 (Double)', value: '2.0' },
  { label: '2.5', value: '2.5' },
]

const TEXT_COLORS = [
  '#111827',
  '#374151',
  '#b91c1c',
  '#ea580c',
  '#d97706',
  '#15803d',
  '#0369a1',
  '#1d4ed8',
  '#6d28d9',
  '#be185d',
]

const HIGHLIGHT_COLORS = [
  '#fef08a',
  '#fed7aa',
  '#fecaca',
  '#bbf7d0',
  '#bae6fd',
  '#ddd6fe',
  '#fbcfe8',
  '#e5e7eb',
]

const SPECIAL_CHAR_GROUPS = [
  {
    label: 'Hindi / Devanagari',
    chars: ['ॐ', '₹', '।', '॥', 'ं', 'ः', 'ँ', 'ऽ', '॰', '–', '—', '‘', '’', '“', '”'],
  },
  {
    label: 'Math & Science',
    chars: ['±', '×', '÷', '√', '∑', '∏', '∫', '∞', 'π', '≈', '≠', '≤', '≥', '°', '∆', 'θ', 'α', 'β'],
  },
  {
    label: 'Arrows & Symbols',
    chars: ['→', '←', '↑', '↓', '↔', '⇒', '⇔', '✓', '✗', '★', '☆', '•', '©', '®', '™', '§'],
  },
]

const MATH_SAMPLES = [
  { label: 'Fraction', latex: '\\frac{a}{b}' },
  { label: 'Quadratic', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'Integral', latex: '\\int_{a}^{b} f(x)\\,dx' },
  { label: 'Sum', latex: '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}' },
]

function stripHtmlText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizePastedHtml(html) {
  const raw = String(html || '')
  if (!raw || !/<[a-z][\s\S]*>/i.test(raw)) return raw
  try {
    const doc = new DOMParser().parseFromString(raw, 'text/html')

    // 1. Convert legacy <font> tags to <span>
    const FONT_SIZE_MAP = { 1: '10px', 2: '13px', 3: '16px', 4: '18px', 5: '24px', 6: '32px', 7: '48px' }
    doc.querySelectorAll('font').forEach((fontEl) => {
      const span = doc.createElement('span')
      if (fontEl.getAttribute('color')) span.style.color = fontEl.getAttribute('color')
      if (fontEl.getAttribute('face')) span.style.fontFamily = fontEl.getAttribute('face')
      const sz = fontEl.getAttribute('size')
      if (sz && FONT_SIZE_MAP[sz]) span.style.fontSize = FONT_SIZE_MAP[sz]
      if (fontEl.getAttribute('style')) {
        span.setAttribute('style', `${fontEl.getAttribute('style')};${span.getAttribute('style') || ''}`)
      }
      span.innerHTML = fontEl.innerHTML
      fontEl.replaceWith(span)
    })

    // 2. Convert <mark> to <span style="background-color: ...">
    doc.querySelectorAll('mark').forEach((markEl) => {
      const span = doc.createElement('span')
      span.style.backgroundColor = markEl.style.backgroundColor || '#fef08a'
      if (markEl.style.color) span.style.color = markEl.style.color
      span.innerHTML = markEl.innerHTML
      markEl.replaceWith(span)
    })

    // 3. Preserve CSS bold/italic/underline/strikethrough on <span> (Google Docs / MS Word)
    doc.querySelectorAll('span').forEach((span) => {
      const fw = (span.style.fontWeight || '').toLowerCase()
      const fs = (span.style.fontStyle || '').toLowerCase()
      const td = (span.style.textDecoration || span.style.textDecorationLine || '').toLowerCase()
      const isBold = fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600)
      const isItalic = fs === 'italic' || fs === 'oblique'
      const isUnderline = td.includes('underline')
      const isStrike = td.includes('line-through')
      if (!isBold && !isItalic && !isUnderline && !isStrike) return

      let inner = span.innerHTML
      if (isStrike) inner = `<s>${inner}</s>`
      if (isUnderline) inner = `<u>${inner}</u>`
      if (isItalic) inner = `<em>${inner}</em>`
      if (isBold) inner = `<strong>${inner}</strong>`
      span.innerHTML = inner
    })

    // 4. Lift inline text styles from block elements (<p>, <div>, <li>, <h1>-<h6>) to inner <span>
    doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6').forEach((blk) => {
      const { color, backgroundColor, fontSize, fontFamily } = blk.style || {}
      if (!color && !backgroundColor && !fontSize && !fontFamily) return
      const span = doc.createElement('span')
      if (color) span.style.color = color
      if (backgroundColor) span.style.backgroundColor = backgroundColor
      if (fontSize) span.style.fontSize = fontSize
      if (fontFamily) span.style.fontFamily = fontFamily
      while (blk.firstChild) {
        span.appendChild(blk.firstChild)
      }
      blk.appendChild(span)
    })

    // 5. Normalize pasted tables while preserving inner text formatting
    const tables = doc.querySelectorAll('table')
    tables.forEach((tbl) => {
      if (!tbl.getAttribute('data-sw-theme')) {
        tbl.setAttribute('data-sw-theme', 'royal')
      }
      if (!tbl.getAttribute('data-sw-striped')) {
        tbl.setAttribute('data-sw-striped', 'true')
      }
      tbl.style.removeProperty('width')
      tbl.style.removeProperty('min-width')
      tbl.style.removeProperty('background')
      tbl.style.removeProperty('background-color')

      const firstRow = tbl.querySelector('tr')
      if (firstRow && !firstRow.querySelector('th')) {
        Array.from(firstRow.children).forEach((cell) => {
          if (cell.tagName === 'TD') {
            const th = doc.createElement('th')
            for (const attr of Array.from(cell.attributes)) {
              if (attr.name !== 'style') {
                th.setAttribute(attr.name, attr.value)
              }
            }
            th.innerHTML = cell.innerHTML
            cell.replaceWith(th)
          }
        })
      }

      tbl.querySelectorAll('tr, th, td').forEach((el) => {
        el.style.removeProperty('background')
        el.style.removeProperty('background-color')
        el.style.removeProperty('width')
        el.style.removeProperty('min-width')
      })
    })
    return doc.body.innerHTML
  } catch {
    return raw
  }
}

const RichTextEditorInner = forwardRef(function RichTextEditorInner(
  {
    value,
    onChange,
    placeholder = 'Write your page or article content…',
    showTopModeTabs = true,
    fullHeight = false,
    hideStatusBar = false,
    onActivate,
    quizDefaults = null,
  },
  ref,
) {
  const [mode, setMode] = useState('visual') // 'visual' | 'html' | 'preview'
  const [modal, setModal] = useState(null) // null | 'link' | 'image' | 'video' | 'chars' | 'math' | 'find'
  const [colorMenu, setColorMenu] = useState(null) // null | 'text' | 'highlight'
  const [spellcheck, setSpellcheck] = useState(true)
  const [inputLang, setInputLang] = useState('en-hi')
  const [fullscreen, setFullscreen] = useState(false)
  const [forceTableBar, setForceTableBar] = useState(false)
  const [selectionTick, setSelectionTick] = useState(0)
  const rteBodyRef = useRef(null)
  const [colDragBar, setColDragBar] = useState(null)
  const [dragColFrom, setDragColFrom] = useState(null)
  const [dragColOver, setDragColOver] = useState(null)

  const [linkUrl, setLinkUrl] = useState('https://')
  const [imageUrl, setImageUrl] = useState('')
  const [imageAlt, setImageAlt] = useState('')
  const [imageCaption, setImageCaption] = useState('')
  const [imageWidth, setImageWidth] = useState('480px')
  const [videoUrl, setVideoUrl] = useState('')
  const [mathExpr, setMathExpr] = useState('')
  const [mathDisplay, setMathDisplay] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [replaceQuery, setReplaceQuery] = useState('')
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const [btnLabel, setBtnLabel] = useState('')
  const [btnDesc, setBtnDesc] = useState('')
  const [btnUrl, setBtnUrl] = useState('')
  const [btnTone, setBtnTone] = useState('primary')
  const [btnSize, setBtnSize] = useState('md')
  const [btnIcon, setBtnIcon] = useState('download')
  const [btnBorderWidth, setBtnBorderWidth] = useState('')
  const [btnBorderDark, setBtnBorderDark] = useState('')
  const [btnModalPos, setBtnModalPos] = useState(null)
  const [btnEffects, setBtnEffects] = useState({ effectsJson: '{}', shimmer: false, blinkDot: false, liveBadge: false })
  const [pasteTableRaw, setPasteTableRaw] = useState('')
  const [activeHtmlPopup, setActiveHtmlPopup] = useState(null)
  const [imgUploadMsg, setImgUploadMsg] = useState('')
  const savedSelectionRef = useRef(null)
  const uploadFilesRef = useRef(null)
  const { user, getIdToken } = useAuth()

  const rawEditor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: { openOnClick: false },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      ResizableImage.configure({ inline: false, allowBase64: true }),
      TableKit.configure({ table: { resizable: true } }),
      StyledText,
      LineHeight,
      VideoEmbed,
      JumpBreak,
      ActionButton,
      TableStyling,
      SwHtmlBlock,
      SwContainerCard,
      SwQuickLinks,
      SwPdfCard,
      SwAlertBox,
      SwFaqBox,
      SwKeyInfoBox,
      SwTemplateContainer,
    ],
    content: value || '',
    editorProps: {
      attributes: {
        class: 'rte-prosemirror article-prose',
        'data-placeholder': placeholder,
        spellcheck: spellcheck ? 'true' : 'false',
      },
      transformPastedHTML: (html) => normalizePastedHtml(html),
      handlePaste: (view, event) => {
        const dt = event.clipboardData
        if (!dt) return false
        const isImg = (f) =>
          Boolean((f?.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif)$/i.test(f?.name || ''))
        const imageFiles = []
        if (dt.files && dt.files.length > 0) {
          for (const f of dt.files) {
            if (isImg(f)) imageFiles.push(f)
          }
        } else if (dt.items && dt.items.length > 0) {
          for (const item of dt.items) {
            if (item.kind === 'file') {
              const f = item.getAsFile()
              if (f && isImg(f)) imageFiles.push(f)
            }
          }
        }
        if (imageFiles.length === 0) return false
        event.preventDefault()
        uploadFilesRef.current?.(imageFiles, view.state.selection.from)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false
        const dt = event.dataTransfer
        if (!dt || !dt.files || dt.files.length === 0) return false
        const isImg = (f) =>
          Boolean((f?.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif)$/i.test(f?.name || ''))
        const imageFiles = Array.from(dt.files).filter(isImg)
        if (imageFiles.length === 0) return false
        event.preventDefault()
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
        uploadFilesRef.current?.(imageFiles, coords?.pos)
        return true
      },
    },
    onSelectionUpdate: ({ editor: activeEditor }) => {
      if (!activeEditor || activeEditor.destroyed || !activeEditor.schema) return
      const { from, to } = activeEditor.state.selection
      savedSelectionRef.current = { from, to }
      setSelectionTick((t) => (t + 1) & 0xffff)
    },
    onUpdate: ({ editor: activeEditor }) => {
      if (!activeEditor || activeEditor.destroyed || !activeEditor.schema) return
      const { from, to } = activeEditor.state.selection
      savedSelectionRef.current = { from, to }
      onChange(activeEditor.getHTML())
    },
    onFocus: () => {
      onActivate?.()
    },
  })

  const editor = rawEditor && !rawEditor.destroyed && !rawEditor.isDestroyed && rawEditor.schema ? rawEditor : null

  useEffect(() => {
    if (editor && editor.storage) {
      editor.storage.quizDefaults = quizDefaults
    }
  }, [editor, quizDefaults])

  useEffect(() => {
    uploadFilesRef.current = async (files, insertPos) => {
      if (!editor || !files?.length) return
      setImgUploadMsg(`इमेज अपलोड हो रही है (${files.length})...`)
      const readAsDataUrl = (file) =>
        new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
          reader.onerror = () => resolve('')
          reader.readAsDataURL(file)
        })
      const readNaturalWidth = (file) =>
        new Promise((resolve) => {
          if (!file || typeof Image === 'undefined' || typeof URL === 'undefined') {
            resolve(0)
            return
          }
          const objUrl = URL.createObjectURL(file)
          const probe = new Image()
          probe.onload = () => {
            const w = Number(probe.naturalWidth) || 0
            URL.revokeObjectURL(objUrl)
            resolve(w)
          }
          probe.onerror = () => {
            URL.revokeObjectURL(objUrl)
            resolve(0)
          }
          probe.src = objUrl
        })
      try {
        const idToken = await getIdToken().catch(() => '')
        let pos = typeof insertPos === 'number' ? insertPos : editor.state.selection.from
        for (const file of files) {
          const naturalWidth = await readNaturalWidth(file)
          const targetWidth = naturalWidth > 0 && naturalWidth < 480 ? `${naturalWidth}px` : '480px'
          let imgSrc = ''
          if (idToken) {
            try {
              const uploaded = await uploadMediaFile({
                file,
                folder: 'general',
                idToken,
                user,
              })
              imgSrc = resolveReliableMediaUrl(uploaded)
            } catch {
              imgSrc = ''
            }
          }
          if (!imgSrc) {
            imgSrc = await readAsDataUrl(file)
          }
          if (imgSrc) {
            const maxPos = editor.state.doc.content.size
            const safePos = Math.min(Math.max(0, pos), maxPos)
            editor
              .chain()
              .focus()
              .setTextSelection(safePos)
              .insertContent({
                type: 'image',
                attrs: {
                  src: imgSrc,
                  alt: file.name || 'Image',
                  width: targetWidth,
                  wrap: 'right',
                  align: 'right',
                },
              })
              .run()
            pos = editor.state.selection.to
          }
        }
        setImgUploadMsg('इमेज जुड़ गई ✓')
        window.setTimeout(() => setImgUploadMsg(''), 2500)
      } catch (err) {
        setImgUploadMsg(`इमेज अपलोड त्रुटि: ${err?.message || 'विफल'}`)
        window.setTimeout(() => setImgUploadMsg(''), 4000)
      }
    }
  }, [editor, getIdToken, user])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    try {
      const dom = editor.view?.dom
      if (!dom) return
      dom.setAttribute('spellcheck', spellcheck ? 'true' : 'false')
      dom.setAttribute('lang', inputLang === 'hi' ? 'hi' : 'en')
    } catch {}
  }, [editor, spellcheck, inputLang])

  useEffect(() => {
    if (!editor) return
    const current = editor.getHTML()
    const next = value || ''
    if (current !== next) {
      editor.commands.setContent(next, { emitUpdate: false })
    }
  }, [editor, value])

  useEffect(() => {
    if (!editor || mode !== 'visual' || !editor.isActive('table')) {
      setColDragBar(null)
      return
    }
    const updateBar = () => {
      try {
        const bodyEl = rteBodyRef.current
        if (!bodyEl || !editor?.view) {
          setColDragBar(null)
          return
        }
        const domAtPos = editor.view.domAtPos(editor.state.selection.from)
        const baseEl = domAtPos.node.nodeType === 1 ? domAtPos.node : domAtPos.node.parentElement
        const tableEl = baseEl?.closest?.('table')
        const firstRow = tableEl?.querySelector?.('tr')
        if (!tableEl || !firstRow) {
          setColDragBar(null)
          return
        }
        const cells = Array.from(firstRow.children || [])
        if (cells.length < 2 || cells.some((c) => Number(c.colSpan || 1) > 1)) {
          setColDragBar(null)
          return
        }
        const bodyRect = bodyEl.getBoundingClientRect()
        const tableRect = tableEl.getBoundingClientRect()
        const cols = cells.map((cell, idx) => {
          const r = cell.getBoundingClientRect()
          return {
            idx,
            left: r.left - bodyRect.left,
            width: r.width,
          }
        })
        setColDragBar({
          top: Math.max(2, tableRect.top - bodyRect.top - 18),
          left: tableRect.left - bodyRect.left,
          width: tableRect.width,
          cols,
        })
      } catch {
        setColDragBar(null)
      }
    }
    updateBar()
    const pmEl = rteBodyRef.current?.querySelector('.rte-prosemirror')
    pmEl?.addEventListener('scroll', updateBar, { passive: true })
    window.addEventListener('resize', updateBar)
    return () => {
      pmEl?.removeEventListener('scroll', updateBar)
      window.removeEventListener('resize', updateBar)
    }
  }, [editor, mode, selectionTick, fullscreen])

  function getActiveTableAndCol() {
    if (!editor) return null
    const { state } = editor
    const { $from } = state.selection
    let tableDepth = -1
    for (let d = $from.depth; d > 0; d -= 1) {
      if ($from.node(d).type.name === 'table') {
        tableDepth = d
        break
      }
    }
    if (tableDepth < 0) return null
    const tableNode = $from.node(tableDepth)
    const tablePos = $from.before(tableDepth)
    const $cell = cellAround($from)
    let colIdx = -1
    if ($cell) {
      const rowNode = $cell.node($cell.depth - 1)
      const cellPos = $cell.pos
      let offset = $cell.start($cell.depth - 1)
      for (let i = 0; i < rowNode.childCount; i += 1) {
        if (offset === cellPos) {
          colIdx = i
          break
        }
        offset += rowNode.child(i).nodeSize
      }
    }
    return { tableNode, tablePos, colIdx }
  }

  function moveTableColumn(fromIdx, toIdx) {
    if (!editor || fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return
    const info = getActiveTableAndCol()
    if (!info) return
    const { tableNode, tablePos } = info
    const rows = []
    for (let r = 0; r < tableNode.childCount; r += 1) {
      const row = tableNode.child(r)
      if (row.childCount <= Math.max(fromIdx, toIdx)) return
      for (let c = 0; c < row.childCount; c += 1) {
        if (Number(row.child(c).attrs?.colspan || 1) > 1) return
      }
      const cells = []
      for (let c = 0; c < row.childCount; c += 1) {
        cells.push(row.child(c))
      }
      const [moved] = cells.splice(fromIdx, 1)
      cells.splice(toIdx, 0, moved)
      rows.push(row.type.create(row.attrs, cells))
    }
    const nextTable = tableNode.type.create(tableNode.attrs, rows)
    const tr = editor.state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, nextTable)
    editor.view.dispatch(tr)
    editor.view.focus()
    setSelectionTick((t) => (t + 1) & 0xffff)
  }

  function saveCurrentSelection() {
    if (!editor) return
    const { from, to } = editor.state.selection
    savedSelectionRef.current = { from, to }
  }

  function insertAtSavedSelection(content) {
    if (!editor) return
    const sel = savedSelectionRef.current
    const maxPos = editor.state.doc.content.size
    if (sel && typeof sel.from === 'number') {
      const from = Math.min(Math.max(0, sel.from), maxPos)
      const to = Math.min(Math.max(0, sel.to), maxPos)
      editor.chain().focus().setTextSelection({ from, to }).insertContent(content).run()
      return
    }
    editor.chain().focus('end').insertContent(content).run()
  }

  useImperativeHandle(
    ref,
    () => ({
      saveSelection: () => {
        saveCurrentSelection()
      },
      insertTitle: () => {
        if (!editor) return
        setMode('visual')
        editor.chain().focus().toggleHeading({ level: 2 }).run()
      },
      insertSubtitle: () => {
        if (!editor) return
        setMode('visual')
        editor.chain().focus().toggleHeading({ level: 3 }).run()
      },
      insertPageBreak: () => {
        if (!editor) return
        setMode('visual')
        editor.chain().focus().setHorizontalRule().run()
      },
      insertTable: () => {
        if (!editor) return
        setMode('visual')
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
      },
      insertButton: ({ label, url, tone = 'primary', size = 'md', shimmer = false, blinkDot = false, liveBadge = false, effectsJson = '{}' }) => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'actionButton',
          attrs: {
            label: label || 'बटन',
            url: url || '#',
            tone,
            size,
            shimmer: Boolean(shimmer),
            blinkDot: Boolean(blinkDot),
            liveBadge: Boolean(liveBadge),
            effectsJson: effectsJson || '{}',
          },
        })
      },
      openButtonModal: () => {
        saveCurrentSelection()
        setMode('visual')
        setBtnLabel('')
        setBtnDesc('')
        setBtnUrl('')
        setBtnTone('primary')
        setBtnSize('md')
        setBtnIcon('download')
        setBtnEffects({ effectsJson: '{}', shimmer: false, blinkDot: false, liveBadge: false })
        let posCoords = null
        try {
          if (editor && editor.view) {
            const sel = savedSelectionRef.current || editor.state.selection
            const pos = typeof sel?.from === 'number' ? sel.from : editor.state.selection.from
            const maxPos = editor.state.doc.content.size
            const coords = editor.view.coordsAtPos(Math.min(Math.max(0, pos), maxPos))
            if (coords && Number.isFinite(coords.bottom) && Number.isFinite(coords.left)) {
              const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
              const vh = typeof window !== 'undefined' ? window.innerHeight : 800
              const boxW = Math.min(540, vw - 24)
              const left = Math.max(12, Math.min(coords.left, vw - boxW - 12))
              const top =
                coords.bottom + 8 + 260 > vh && coords.top > 280
                  ? Math.max(12, coords.top - 260)
                  : Math.max(12, Math.min(coords.bottom + 8, vh - 260))
              posCoords = { top, left, width: boxW }
            }
          }
        } catch {}
        setBtnModalPos(posCoords)
        setModal('button')
      },
      openPasteTableModal: () => {
        saveCurrentSelection()
        setMode('visual')
        setPasteTableRaw('')
        setModal('pasteTable')
      },
      insertHtmlBlock: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swHtmlBlock',
          attrs: { title: '', theme: 'royal', rawHtml: '' },
        })
      },
      insertContainerCard: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection([
          {
            type: 'swContainerCard',
            attrs: { title: '', theme: 'royal', createdAt: String(Date.now()), savedAt: String(Date.now()) },
            content: [{ type: 'paragraph' }],
          },
          {
            type: 'paragraph',
          },
        ])
      },
      insertQuickLinks: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swQuickLinks',
          attrs: {
            linksJson: JSON.stringify([
              { id: 'ql_1', label: 'Apply Online', url: '#', tone: 'primary' },
              { id: 'ql_2', label: 'Notification', url: '#', tone: 'emerald' },
            ]),
            size: 'sm',
            align: 'left',
          },
        })
      },
      insertPdfCard: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swPdfCard',
          attrs: { title: '', url: '', sizeLabel: '', note: '', theme: 'royal' },
        })
      },
      insertAlertBox: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swAlertBox',
          attrs: { variant: 'info', theme: 'royal', title: 'महत्वपूर्ण सूचना', body: '' },
        })
      },
      insertFaqBox: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swFaqBox',
          attrs: {
            theme: 'royal',
            itemsJson: JSON.stringify([{ id: 'fq_1', q: '', a: '', defaultOpen: true }]),
          },
        })
      },
      insertKeyInfoBox: () => {
        if (!editor) return
        setMode('visual')
        insertAtSavedSelection({
          type: 'swKeyInfoBox',
          attrs: {
            title: 'महत्वपूर्ण तिथियाँ एवं जानकारी',
            theme: 'indigo',
            cols: '3',
            itemsJson: JSON.stringify([
              { id: 'ki_1', label: 'आवेदन शुरू', value: '', highlight: false },
              { id: 'ki_2', label: 'अंतिम तिथि', value: '', highlight: true },
              { id: 'ki_3', label: 'परीक्षा तिथि', value: '', highlight: false },
            ]),
          },
        })
      },
      insertTemplateContainer: (variant = 'quiz_action') => {
        if (!editor) return
        setMode('visual')
        const isChapter = variant === 'chapter_action'
        const isQuizContainer = variant === 'quiz_container'
        insertAtSavedSelection({
          type: 'swTemplateContainer',
          attrs: isChapter
            ? {
                variant: 'chapter_action',
                title: 'शीर्षक',
                theme: 'green',
                playLabel: 'सारांश',
                playUrl: '#',
                summaryHtml: '',
                row1Json: JSON.stringify([
                  { id: 'r1_1', label: 'हिंदी में पढ़ें', url: '#', action: 'pdf_read' },
                  { id: 'r1_2', label: 'Read in English', url: '#', action: 'pdf_read' },
                  { id: 'r1_3', label: 'वन लाइनर', url: '#', action: 'doc_popup', rawHtml: '' },
                ]),
                row2Json: JSON.stringify([
                  { id: 'r2_1', label: 'क्विज', url: '#', action: 'quiz_play', quizId: '', quizTitle: '' },
                  { id: 'r2_2', label: 'बुकमार्क प्रश्न', url: '#', action: 'quiz_bookmarks', quizId: '', quizTitle: '' },
                  { id: 'r2_3', label: 'लीडरबोर्ड', url: '#', action: 'quiz_leaderboard', quizId: '', quizTitle: '' },
                ]),
                row3Json: '[]',
                createdAt: String(Date.now()),
                savedAt: String(Date.now()),
              }
            : isQuizContainer
              ? {
                  variant: 'quiz_container',
                  title: 'क्विज़ शीर्षक',
                  theme: 'red',
                  playLabel: 'Start',
                  playUrl: '#',
                  summaryHtml: '',
                  row1Json: JSON.stringify([
                    { id: 'r1_1', label: 'कुल प्रश्न : 0', url: '#', action: 'quiz_count', quizId: '', quizTitle: '' },
                    { id: 'r1_2', label: '1 लाइनर', url: '#', action: 'quiz_oneliner', quizId: '', quizTitle: '' },
                    { id: 'r1_3', label: 'शेयर', url: '#', action: 'quiz_share', quizId: '', quizTitle: '' },
                  ]),
                  row2Json: JSON.stringify([
                    { id: 'r2_1', label: 'बुकमार्क्ड प्रश्नों की क्विज', url: '#', action: 'quiz_bookmarks', quizId: '', quizTitle: '' },
                    { id: 'r2_2', label: 'डाउनलोड PDF', url: '#', action: 'quiz_solved_pdf', quizId: '', quizTitle: '' },
                    { id: 'r2_3', label: 'लीडरबोर्ड', url: '#', action: 'quiz_leaderboard', quizId: '', quizTitle: '' },
                  ]),
                  row3Json: '[]',
                  createdAt: String(Date.now()),
                  savedAt: String(Date.now()),
                }
            : {
                variant: variant || 'quiz_action',
                title: 'शीर्षक',
                theme: 'red',
                playLabel: 'Start',
                playUrl: '/quiz',
                row1Json: JSON.stringify([
                  { id: 'r1_1', label: 'कुल प्रश्न : 120', url: '#' },
                  { id: 'r1_2', label: '1 लाइनर', url: '#' },
                  { id: 'r1_3', label: 'शेयर', url: '#' },
                ]),
                row2Json: JSON.stringify([
                  { id: 'r2_1', label: 'बुकमार्क्ड प्रश्नों की क्विज', url: '#' },
                  { id: 'r2_2', label: 'प्रैक्टिस सेट', url: '#' },
                  { id: 'r2_3', label: 'लीडरबोर्ड', url: '#' },
                ]),
                row3Json: '[]',
                createdAt: String(Date.now()),
                savedAt: String(Date.now()),
              },
        })
      },
      focus: () => {
        setMode('visual')
        editor?.commands.focus()
      },
    }),
    [editor],
  )

  const previewHtml = useMemo(() => {
    if (mode !== 'preview' && mode !== 'preview_mobile' && mode !== 'preview_pc') return ''
    return renderMathInHtml(value || '')
  }, [mode, value])

  const mathPreviewHtml = useMemo(() => {
    if (modal !== 'math' || !mathExpr.trim()) return ''
    return renderLatexPreview(mathExpr, mathDisplay)
  }, [modal, mathExpr, mathDisplay])

  const stats = useMemo(() => {
    const plain = stripHtmlText(value)
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0
    const chars = plain.length
    const minutes = Math.max(1, Math.ceil(words / 180))
    return { words, chars, minutes }
  }, [value])

  function switchMode(nextMode) {
    if (nextMode === 'visual' && editor && mode === 'html') {
      editor.commands.setContent(value || '', { emitUpdate: false })
    }
    setMode(nextMode)
  }

  function applyStyledAttr(attrKey, attrValue) {
    if (!editor) return
    const currentAttrs = editor.getAttributes('styledText') || {}
    const nextAttrs = { ...currentAttrs, [attrKey]: attrValue || null }
    if (!nextAttrs.fontFamily && !nextAttrs.fontSize && !nextAttrs.color && !nextAttrs.backgroundColor) {
      editor.chain().focus().unsetMark('styledText').run()
    } else {
      editor.chain().focus().setMark('styledText', nextAttrs).run()
    }
  }

  function applyLink(event) {
    event.preventDefault()
    if (!editor) return
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run()
    }
    setModal(null)
  }

  function applyImage(event) {
    event.preventDefault()
    if (!editor || !imageUrl.trim()) return
    editor
      .chain()
      .focus()
      .setImage({
        src: imageUrl.trim(),
        alt: imageAlt.trim(),
        title: imageCaption.trim() || imageAlt.trim(),
        width: imageWidth,
        autoCap: imageWidth === '480px',
      })
      .run()
    if (imageCaption.trim()) {
      editor.chain().focus().insertContent(`<p><em>${imageCaption.trim()}</em></p>`).run()
    }
    setImageUrl('')
    setImageAlt('')
    setImageCaption('')
    setImageWidth('480px')
    setModal(null)
  }

  function applyVideo(event) {
    event.preventDefault()
    if (!editor || !videoUrl.trim()) return
    const resolved = resolveVideoEmbed(videoUrl)
    if (!resolved) return
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'videoEmbed',
        attrs: { src: resolved.src, kind: resolved.kind },
      })
      .run()
    setVideoUrl('')
    setModal(null)
  }

  function applyMath(event) {
    event.preventDefault()
    if (!editor || !mathExpr.trim()) return
    const token = mathDisplay ? `$$${mathExpr.trim()}$$` : `$${mathExpr.trim()}$`
    editor.chain().focus().insertContent(token).run()
    setMathExpr('')
    setModal(null)
  }

  function handleFindReplaceAll(event) {
    event.preventDefault()
    if (!findQuery) return
    const currentHtml = value || ''
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const updated = currentHtml.replace(new RegExp(escaped, 'g'), replaceQuery)
    onChange(updated)
    if (editor) {
      editor.commands.setContent(updated, { emitUpdate: false })
    }
    setModal(null)
  }

  const currentHeading = editor
    ? [1, 2, 3, 4, 5, 6].find((lvl) => editor.isActive('heading', { level: lvl })) || 0
    : 0
  const activeStyled = editor ? editor.getAttributes('styledText') : {}
  let detectedFontSize = activeStyled.fontSize || ''
  if (detectedFontSize && !detectedFontSize.endsWith('px')) {
    const parsed = parseFloat(detectedFontSize)
    if (Number.isFinite(parsed) && parsed > 0) detectedFontSize = `${Math.round(parsed)}px`
  }
  if (!detectedFontSize && editor && !editor.isDestroyed) {
    try {
      if (editor.view?.dom) {
        const { from } = editor.state.selection
        const domInfo = editor.view.domAtPos(from)
        const node = domInfo?.node
        const el = node?.nodeType === 1 ? node : node?.parentElement
        if (el && typeof window !== 'undefined') {
          const px = parseFloat(window.getComputedStyle(el).fontSize)
          if (Number.isFinite(px) && px > 0) {
            detectedFontSize = `${Math.round(px)}px`
          }
        }
      }
    } catch {}
  }
  const fontSizeOptions =
    detectedFontSize && !FONT_SIZES.some((s) => s.value === detectedFontSize)
      ? [
          FONT_SIZES[0],
          ...FONT_SIZES.slice(1)
            .concat({ label: detectedFontSize.replace(/px$/i, ''), value: detectedFontSize })
            .sort((a, b) => parseFloat(a.value) - parseFloat(b.value)),
        ]
      : FONT_SIZES

  if (!editor) {
    return (
      <div
        className={fullscreen ? 'rte-wrap is-fullscreen' : 'rte-wrap'}
        style={{ padding: 24, textAlign: 'center' }}
      >
        एडिटर लोड हो रहा है...
      </div>
    )
  }

  return (
    <div
      className={fullscreen ? 'rte-wrap is-fullscreen' : 'rte-wrap'}
      style={
        fullHeight && !fullscreen
          ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }
          : undefined
      }
      onMouseDown={() => onActivate?.()}
    >
      <div className="rte-toolbar">
        {showTopModeTabs ? (
          <div className="rte-mode-tabs" role="tablist" aria-label="Editor mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'visual'}
              className={mode === 'visual' ? 'rte-mode-btn is-active' : 'rte-mode-btn'}
              onClick={() => switchMode('visual')}
            >
              Compose
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'html'}
              className={mode === 'html' ? 'rte-mode-btn is-active' : 'rte-mode-btn'}
              onClick={() => switchMode('html')}
            >
              <FileCode size={14} />
              <span>HTML</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview'}
              className={mode === 'preview' ? 'rte-mode-btn is-active' : 'rte-mode-btn'}
              onClick={() => switchMode('preview')}
            >
              <Eye size={14} />
              <span>Inline Preview</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview_mobile'}
              className={mode === 'preview_mobile' ? 'rte-mode-btn is-active' : 'rte-mode-btn'}
              onClick={() => switchMode('preview_mobile')}
            >
              <Smartphone size={14} />
              <span>मोबाइल प्रीव्यू</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview_pc'}
              className={mode === 'preview_pc' ? 'rte-mode-btn is-active' : 'rte-mode-btn'}
              onClick={() => switchMode('preview_pc')}
            >
              <Monitor size={14} />
              <span>पीसी प्रीव्यू</span>
            </button>
          </div>
        ) : null}

        {mode === 'visual' && editor ? (
          <div className="rte-tools">
            {/* 1. Undo / Redo */}
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={!editor.can().undo()}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={!editor.can().redo()}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
            >
              <Redo2 size={15} />
            </button>

            <span className="rte-divider" aria-hidden="true" />

            {/* 2. Font Formatting: Font Family, Font Size, Headings */}
            <select
              className="rte-select"
              aria-label="Font family"
              title="Font Family"
              value={activeStyled.fontFamily || ''}
              onChange={(event) => applyStyledAttr('fontFamily', event.target.value)}
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              className="rte-select"
              aria-label="Font size"
              title="Font Size"
              value={detectedFontSize || ''}
              onChange={(event) => applyStyledAttr('fontSize', event.target.value)}
            >
              {fontSizeOptions.map((s) => (
                <option key={s.label} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              className="rte-select"
              aria-label="Heading level"
              title="Paragraph / Heading"
              value={currentHeading}
              onChange={(event) => {
                const lvl = Number(event.target.value)
                if (lvl === 0) editor.chain().focus().setParagraph().run()
                else editor.chain().focus().toggleHeading({ level: lvl }).run()
              }}
            >
              <option value={0}>Normal</option>
              <option value={1}>Heading 1</option>
              <option value={2}>Heading 2</option>
              <option value={3}>Heading 3</option>
              <option value={4}>Heading 4</option>
              <option value={5}>Heading 5</option>
              <option value={6}>Heading 6</option>
            </select>

            <select
              className="rte-select"
              aria-label="Line spacing"
              title="Line Spacing"
              value={
                editor.getAttributes('paragraph').lineHeight ||
                editor.getAttributes('heading').lineHeight ||
                editor.getAttributes('listItem').lineHeight ||
                editor.getAttributes('blockquote').lineHeight ||
                ''
              }
              onChange={(event) => {
                const val = event.target.value
                if (!val) {
                  editor.chain().focus().unsetLineHeight().run()
                } else {
                  editor.chain().focus().setLineHeight(val).run()
                }
              }}
            >
              {LINE_HEIGHTS.map((lh) => (
                <option key={lh.label} value={lh.value}>
                  {lh.label}
                </option>
              ))}
            </select>

            <span className="rte-divider" aria-hidden="true" />

            {/* 3. Text Styling: Bold, Italic, Underline, Strikethrough, Text Color, Highlight */}
            <button
              type="button"
              className={editor.isActive('bold') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold (Ctrl+B)"
              aria-label="Bold"
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('italic') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic (Ctrl+I)"
              aria-label="Italic"
            >
              <Italic size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('underline') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              title="Underline (Ctrl+U)"
              aria-label="Underline"
            >
              <Underline size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('strike') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              title="Strikethrough"
              aria-label="Strikethrough"
            >
              <Strikethrough size={15} />
            </button>

            <div className="rte-color-wrap">
              <button
                type="button"
                className={colorMenu === 'text' ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
                onClick={() => setColorMenu((prev) => (prev === 'text' ? null : 'text'))}
                title="Text Color"
                aria-label="Text Color"
              >
                <Palette size={15} />
              </button>
              {colorMenu === 'text' ? (
                <div className="rte-color-popover" role="dialog" aria-label="Text color palette">
                  <div className="rte-swatch-grid">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="rte-swatch"
                        style={{ backgroundColor: c }}
                        onClick={() => {
                          applyStyledAttr('color', c)
                          setColorMenu(null)
                        }}
                        aria-label={`Text color ${c}`}
                      />
                    ))}
                  </div>
                  <div className="rte-color-footer">
                    <input
                      type="color"
                      value={activeStyled.color || '#111827'}
                      onChange={(e) => applyStyledAttr('color', e.target.value)}
                      aria-label="Custom text color"
                    />
                    <button
                      type="button"
                      className="cms-chip-btn"
                      onClick={() => {
                        applyStyledAttr('color', null)
                        setColorMenu(null)
                      }}
                    >
                      Reset
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rte-color-wrap">
              <button
                type="button"
                className={colorMenu === 'highlight' ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
                onClick={() => setColorMenu((prev) => (prev === 'highlight' ? null : 'highlight'))}
                title="Text Background Highlight Color"
                aria-label="Text Background Highlight Color"
              >
                <Highlighter size={15} />
              </button>
              {colorMenu === 'highlight' ? (
                <div className="rte-color-popover" role="dialog" aria-label="Highlight color palette">
                  <div className="rte-swatch-grid">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="rte-swatch"
                        style={{ backgroundColor: c }}
                        onClick={() => {
                          applyStyledAttr('backgroundColor', c)
                          setColorMenu(null)
                        }}
                        aria-label={`Highlight color ${c}`}
                      />
                    ))}
                  </div>
                  <div className="rte-color-footer">
                    <input
                      type="color"
                      value={activeStyled.backgroundColor || '#fef08a'}
                      onChange={(e) => applyStyledAttr('backgroundColor', e.target.value)}
                      aria-label="Custom highlight color"
                    />
                    <button
                      type="button"
                      className="cms-chip-btn"
                      onClick={() => {
                        applyStyledAttr('backgroundColor', null)
                        setColorMenu(null)
                      }}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <span className="rte-divider" aria-hidden="true" />

            {/* 4. Links, Images, Video, Special Characters, Code blocks, Jump Break */}
            <button
              type="button"
              className={editor.isActive('link') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => {
                setLinkUrl(editor.getAttributes('link').href || 'https://')
                setModal(modal === 'link' ? null : 'link')
              }}
              title="Insert / Edit Link"
              aria-label="Insert Link"
            >
              <LinkIcon size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => setModal(modal === 'image' ? null : 'image')}
              title="Insert Image"
              aria-label="Insert Image"
            >
              <ImageIcon size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => setModal(modal === 'video' ? null : 'video')}
              title="Insert Video (YouTube / Vimeo / MP4)"
              aria-label="Insert Video"
            >
              <Video size={15} />
            </button>
            <button
              type="button"
              className={modal === 'chars' ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => setModal(modal === 'chars' ? null : 'chars')}
              title="Insert Special Characters"
              aria-label="Special Characters"
            >
              <Omega size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('codeBlock') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              title="Code Block"
              aria-label="Code Block"
            >
              <Code size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => editor.chain().focus().insertContent({ type: 'jumpBreak' }).run()}
              title="Insert Jump Break (Read More)"
              aria-label="Insert Jump Break"
            >
              <Scissors size={15} />
            </button>

            <span className="rte-divider" aria-hidden="true" />

            {/* 5. Alignment & Lists */}
            <button
              type="button"
              className={editor.isActive({ textAlign: 'left' }) ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
              title="Align Left"
              aria-label="Align Left"
            >
              <AlignLeft size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive({ textAlign: 'center' }) ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().setTextAlign('center').run()}
              title="Align Center"
              aria-label="Align Center"
            >
              <AlignCenter size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive({ textAlign: 'right' }) ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
              title="Align Right"
              aria-label="Align Right"
            >
              <AlignRight size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive({ textAlign: 'justify' }) ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().setTextAlign('justify').run()}
              title="Justify"
              aria-label="Justify"
            >
              <AlignJustify size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('bulletList') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bulleted List"
              aria-label="Bulleted List"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              className={editor.isActive('orderedList') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered List"
              aria-label="Numbered List"
            >
              <ListOrdered size={15} />
            </button>

            <span className="rte-divider" aria-hidden="true" />

            {/* 6. Blockquote, Horizontal line, Clear formatting, Input tools / Spellcheck */}
            <button
              type="button"
              className={editor.isActive('blockquote') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Blockquote"
              aria-label="Blockquote"
            >
              <Quote size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              title="Insert Horizontal Line"
              aria-label="Horizontal Line"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              title="Clear Formatting"
              aria-label="Clear Formatting"
            >
              <Eraser size={15} />
            </button>
            <button
              type="button"
              className={spellcheck ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => setSpellcheck((prev) => !prev)}
              title={`Spellcheck: ${spellcheck ? 'On' : 'Off'}`}
              aria-label="Toggle Spellcheck"
            >
              <SpellCheck size={15} />
            </button>
            <button
              type="button"
              className={inputLang === 'hi' ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => setInputLang((prev) => (prev === 'hi' ? 'en-hi' : 'hi'))}
              title={`Input Language Hint: ${inputLang === 'hi' ? 'Hindi (hi)' : 'English + Hindi'}`}
              aria-label="Input Tools Language"
            >
              <Languages size={15} />
            </button>

            <span className="rte-divider" aria-hidden="true" />

            {/* 7. Latest Tools: Table, Math/LaTeX, Find & Replace, Fullscreen */}
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              title="Insert 3x3 Table"
              aria-label="Insert Table"
            >
              <TableIcon size={15} />
            </button>
            {editor.isActive('table') ? (
              <>
                <button
                  type="button"
                  className="rte-tool-btn"
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                  title="Add Table Row"
                  aria-label="Add Table Row"
                >
                  <PlusSquare size={15} />
                </button>
                <button
                  type="button"
                  className="rte-tool-btn"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                  title="Delete Table"
                  aria-label="Delete Table"
                >
                  <Trash2 size={15} />
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="rte-tool-btn"
              onClick={() => setModal(modal === 'math' ? null : 'math')}
              title="Insert LaTeX Math Formula"
              aria-label="Insert Math Formula"
            >
              <Sigma size={15} />
            </button>
            <button
              type="button"
              className={modal === 'find' ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => setModal(modal === 'find' ? null : 'find')}
              title="Find & Replace"
              aria-label="Find and Replace"
            >
              <Search size={15} />
            </button>
            <button
              type="button"
              className={fullscreen ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onClick={() => setFullscreen((prev) => !prev)}
              title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen Focus Mode'}
              aria-label="Toggle Fullscreen"
            >
              {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              type="button"
              className={forceTableBar || editor.isActive('table') ? 'rte-tool-btn is-active' : 'rte-tool-btn'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setForceTableBar((prev) => !prev)}
              title="टेबल प्रॉपर्टीज (टेबल थीम व फॉर्मेटिंग बार दिखाएं/छिपाएं)"
              aria-label="Table Properties"
              style={{ width: 'auto', padding: '0 8px', gap: 5, fontSize: '0.76rem', fontWeight: 600 }}
            >
              <TableIcon size={14} />
              <span>टेबल प्रॉपर्टीज</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Contextual Table Formatting Bar (appears below main toolbar when clicking inside a table or toggling Table Properties) */}
      {mode === 'visual' && (editor.isActive('table') || forceTableBar) ? (() => {
        const tblAttrs = editor.getAttributes('table') || {}
        const updateTbl = (patch) => editor.chain().focus().updateAttributes('table', patch).run()
        return (
          <div
            className="rte-table-bar"
            role="toolbar"
            aria-label="टेबल फॉर्मेटिंग बार"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: '8px 12px',
              background: 'rgba(37, 99, 235, 0.06)',
              borderBottom: '1px solid var(--border, #cbd5e1)',
              fontSize: '0.78rem',
            }}
          >
            {/* Row 1: Table Theme, Align, Size, Striped, Border, Compact, Wrap */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <TableIcon size={14} /> टेबल थीम:
              </span>
              <select
                value={tblAttrs.swTheme || 'royal'}
                onChange={(e) => updateTbl({ swTheme: e.target.value })}
                style={{ padding: '3px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                title="टेबल थीम चुनें"
              >
                <option value="default">थीम: डिफ़ॉल्ट</option>
                <option value="indigo">इंडिगो-पर्पल (Indigo Glow)</option>
                <option value="emerald">हरा-टीयल (Emerald Fresh)</option>
                <option value="royal">रॉयल नीला (Royal Blue)</option>
                <option value="ocean">गहरा ओशन (Ocean Cyan)</option>
                <option value="sunset">नारंगी-गुलाबी (Sunset Warm)</option>
                <option value="amber">सुनहरा-एम्बर (Golden Amber)</option>
                <option value="rose">रूबी-गुलाबी (Ruby Rose)</option>
                <option value="purple">शाही बैंगनी (Royal Purple)</option>
                <option value="teal">मिंट-टीयल (Mint Teal)</option>
                <option value="slate">चारकोल-स्लेट (Charcoal Slate)</option>
              </select>

              <select
                value={tblAttrs.swAlign || 'left'}
                onChange={(e) => updateTbl({ swAlign: e.target.value })}
                style={{ padding: '3px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                title="टेक्स्ट अलाइनमेंट"
              >
                <option value="left">अलाइन: बाएँ</option>
                <option value="center">अलाइन: मध्य</option>
                <option value="right">अलाइन: दाएँ</option>
              </select>

              <select
                value={tblAttrs.swSize || 'md'}
                onChange={(e) => updateTbl({ swSize: e.target.value })}
                style={{ padding: '3px 7px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', background: 'var(--input-bg, #ffffff)', color: 'var(--text, #0f172a)', fontSize: '0.76rem' }}
                title="टेक्स्ट साइज़"
              >
                <option value="sm">साइज़: छोटा</option>
                <option value="md">साइज़: सामान्य</option>
                <option value="lg">साइज़: बड़ा</option>
              </select>

              {[
                { key: 'swHeader', label: 'Header', val: tblAttrs.swHeader !== false },
                { key: 'swStriped', label: 'Striped', val: tblAttrs.swStriped !== false },
                { key: 'swBorder', label: 'Border', val: tblAttrs.swBorder !== false },
                { key: 'swCompact', label: 'Compact', val: Boolean(tblAttrs.swCompact) },
                { key: 'swWrap', label: 'Wrap', val: tblAttrs.swWrap !== false },
              ].map((chk) => (
                <label
                  key={chk.key}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontWeight: 600, margin: 0 }}
                >
                  <input
                    type="checkbox"
                    checked={chk.val}
                    onChange={(e) => updateTbl({ [chk.key]: e.target.checked })}
                    style={{ width: 'auto', margin: 0 }}
                  />
                  <span>{chk.label}</span>
                </label>
              ))}
            </div>

            {/* Row 2: Row, Column, Header, Merge/Split, Delete */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {[
                {
                  label: 'पूरी रो चुनें',
                  title: 'वर्तमान पूरी पंक्ति (Row) सेलेक्ट करें',
                  action: () => {
                    const { state, view } = editor
                    const $cell = cellAround(state.selection.$from)
                    if (!$cell) return
                    view.dispatch(state.tr.setSelection(CellSelection.rowSelection($cell)))
                    view.focus()
                  },
                },
                {
                  label: 'पूरा कॉलम चुनें',
                  title: 'वर्तमान पूरा कॉलम (Column) सेलेक्ट करें',
                  action: () => {
                    const { state, view } = editor
                    const $cell = cellAround(state.selection.$from)
                    if (!$cell) return
                    view.dispatch(state.tr.setSelection(CellSelection.colSelection($cell)))
                    view.focus()
                  },
                },
                { sep: true },
                { label: '+ ऊपर रो', title: 'ऊपर नई पंक्ति जोड़ें', action: () => editor.chain().focus().addRowBefore().run(), can: () => editor.can().addRowBefore() },
                { label: '+ नीचे रो', title: 'नीचे नई पंक्ति जोड़ें', action: () => editor.chain().focus().addRowAfter().run(), can: () => editor.can().addRowAfter() },
                { label: '− रो हटाएं', title: 'वर्तमान पंक्ति हटाएं', action: () => editor.chain().focus().deleteRow().run(), can: () => editor.can().deleteRow() },
                { sep: true },
                { label: '+ बाएँ कॉलम', title: 'बाएँ नया कॉलम जोड़ें', action: () => editor.chain().focus().addColumnBefore().run(), can: () => editor.can().addColumnBefore() },
                { label: '+ दाएँ कॉलम', title: 'दाएँ नया कॉलम जोड़ें', action: () => editor.chain().focus().addColumnAfter().run(), can: () => editor.can().addColumnAfter() },
                {
                  label: '⬅ कॉलम बाएँ',
                  title: 'वर्तमान कॉलम को एक स्थान बाएँ ले जाएं',
                  action: () => {
                    const info = getActiveTableAndCol()
                    if (info && info.colIdx > 0) moveTableColumn(info.colIdx, info.colIdx - 1)
                  },
                  can: () => {
                    const info = getActiveTableAndCol()
                    return Boolean(info && info.colIdx > 0)
                  },
                },
                {
                  label: 'कॉलम दाएँ ➡',
                  title: 'वर्तमान कॉलम को एक स्थान दाएँ ले जाएं',
                  action: () => {
                    const info = getActiveTableAndCol()
                    const maxCol = (info?.tableNode?.firstChild?.childCount || 0) - 1
                    if (info && info.colIdx >= 0 && info.colIdx < maxCol) moveTableColumn(info.colIdx, info.colIdx + 1)
                  },
                  can: () => {
                    const info = getActiveTableAndCol()
                    const maxCol = (info?.tableNode?.firstChild?.childCount || 0) - 1
                    return Boolean(info && info.colIdx >= 0 && info.colIdx < maxCol)
                  },
                },
                { label: '− कॉलम हटाएं', title: 'वर्तमान कॉलम हटाएं', action: () => editor.chain().focus().deleteColumn().run(), can: () => editor.can().deleteColumn() },
                { sep: true },
                { label: 'हेडर रो', title: 'हेडर पंक्ति चालू/बंद करें', action: () => editor.chain().focus().toggleHeaderRow().run(), can: () => editor.can().toggleHeaderRow() },
                { label: 'हेडर कॉलम', title: 'हेडर कॉलम चालू/बंद करें', action: () => editor.chain().focus().toggleHeaderColumn().run(), can: () => editor.can().toggleHeaderColumn() },
                { label: 'हेडर सेल', title: 'सेल को हेडर बनाएं', action: () => editor.chain().focus().toggleHeaderCell().run(), can: () => editor.can().toggleHeaderCell() },
                { sep: true },
                { label: 'मर्ज सेल', title: 'चुने गए सेल जोड़ें (Merge)', action: () => editor.chain().focus().mergeCells().run(), can: () => editor.can().mergeCells() },
                { label: 'स्प्लिट सेल', title: 'सेल को विभाजित करें (Split)', action: () => editor.chain().focus().splitCell().run(), can: () => editor.can().splitCell() },
                { sep: true },
                { label: 'टेबल हटाएं', title: 'पूरी टेबल हटाएं', danger: true, action: () => editor.chain().focus().deleteTable().run(), can: () => editor.can().deleteTable() },
              ].map((btn, idx) =>
                btn.sep ? (
                  <span key={`sep-${idx}`} className="rte-divider" aria-hidden="true" style={{ height: 18 }} />
                ) : (
                  <button
                    key={btn.label}
                    type="button"
                    className="admin-pill-link"
                    disabled={btn.can ? !btn.can() : false}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={btn.action}
                    title={btn.title}
                    style={{
                      padding: '3px 9px',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      opacity: btn.can && !btn.can() ? 0.42 : 1,
                      color: btn.danger ? '#dc2626' : undefined,
                      borderColor: btn.danger ? 'rgba(220, 38, 38, 0.35)' : undefined,
                    }}
                  >
                    {btn.label}
                  </button>
                ),
              )}
            </div>
          </div>
        )
      })() : null}

      {/* Inline Modals */}
      {modal === 'link' ? (
        <form className="rte-inline-modal" onSubmit={applyLink}>
          <input
            type="url"
            placeholder="https://swadhyay.in/..."
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            autoFocus
          />
          <button type="submit" className="admin-pill-link is-primary">
            Apply Link
          </button>
          <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
            Cancel
          </button>
        </form>
      ) : null}

      {modal === 'image' ? (
        <form className="rte-inline-modal is-stacked" onSubmit={applyImage}>
          <div className="rte-modal-row">
            <input
              type="url"
              required
              placeholder="Image URL (from Cloudflare R2 or external)"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              autoFocus
            />
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => setMediaPickerOpen(true)}
            >
              Choose from Media Library
            </button>
          </div>
          <div className="rte-modal-row">
            <input
              type="text"
              placeholder="Alt text (accessibility & SEO)"
              value={imageAlt}
              onChange={(event) => setImageAlt(event.target.value)}
            />
            <input
              type="text"
              placeholder="Optional caption"
              value={imageCaption}
              onChange={(event) => setImageCaption(event.target.value)}
            />
            <select value={imageWidth} onChange={(event) => setImageWidth(event.target.value)}>
              <option value="480px">Large (480px)</option>
              <option value="100%">Full Width (100%)</option>
              <option value="75%">Large (75%)</option>
              <option value="50%">Medium (50%)</option>
              <option value="320px">Compact (320px)</option>
            </select>
          </div>
          <div className="rte-modal-actions">
            <button type="submit" className="admin-pill-link is-primary">
              Insert Image
            </button>
            <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {modal === 'video' ? (
        <form className="rte-inline-modal" onSubmit={applyVideo}>
          <input
            type="url"
            required
            placeholder="Paste YouTube, Vimeo, or MP4 video URL..."
            value={videoUrl}
            onChange={(event) => setVideoUrl(event.target.value)}
            autoFocus
          />
          <button type="submit" className="admin-pill-link is-primary">
            Insert Video
          </button>
          <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
            Cancel
          </button>
        </form>
      ) : null}

      {modal === 'chars' ? (
        <div className="rte-inline-modal is-stacked">
          {SPECIAL_CHAR_GROUPS.map((group) => (
            <div key={group.label} className="rte-chars-group">
              <span className="rte-chars-label">{group.label}</span>
              <div className="rte-chars-grid">
                {group.chars.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="rte-char-btn"
                    onClick={() => {
                      editor?.chain().focus().insertContent(ch).run()
                    }}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="rte-modal-actions">
            <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {mediaPickerOpen ? (
        <div className="media-modal-backdrop" role="dialog" aria-modal="true">
          <div className="media-modal-card is-wide">
            <div className="cms-card-head">
              <h2>Select Media from Cloudflare R2</h2>
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => setMediaPickerOpen(false)}
              >
                Close
              </button>
            </div>
            <MediaLibrary
              compact
              onSelectMedia={(item) => {
                setImageUrl(item.url)
                if (!imageAlt) setImageAlt(item.name || '')
                setMediaPickerOpen(false)
              }}
            />
          </div>
        </div>
      ) : null}

      {modal === 'math' ? (
        <form className="rte-inline-modal is-stacked" onSubmit={applyMath}>
          <div className="rte-modal-row">
            <input
              type="text"
              required
              placeholder="LaTeX expression (e.g. E = mc^2 or \frac{a}{b})"
              value={mathExpr}
              onChange={(event) => setMathExpr(event.target.value)}
              autoFocus
            />
            <label className="cms-checkbox">
              <input
                type="checkbox"
                checked={mathDisplay}
                onChange={(event) => setMathDisplay(event.target.checked)}
              />
              <span>Block equation ($$...$$)</span>
            </label>
          </div>
          <div className="rte-math-samples">
            {MATH_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                className="cms-chip-btn"
                onClick={() => setMathExpr(sample.latex)}
              >
                {sample.label}
              </button>
            ))}
          </div>
          {mathPreviewHtml ? (
            <div
              className="rte-math-preview"
              dangerouslySetInnerHTML={{ __html: mathPreviewHtml }}
            />
          ) : null}
          <div className="rte-modal-actions">
            <button type="submit" className="admin-pill-link is-primary">
              Insert Equation
            </button>
            <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {modal === 'find' ? (
        <form className="rte-inline-modal" onSubmit={handleFindReplaceAll}>
          <input
            type="text"
            required
            placeholder="Find text..."
            value={findQuery}
            onChange={(event) => setFindQuery(event.target.value)}
            autoFocus
          />
          <input
            type="text"
            placeholder="Replace with..."
            value={replaceQuery}
            onChange={(event) => setReplaceQuery(event.target.value)}
          />
          <button type="submit" className="admin-pill-link is-primary">
            Replace All
          </button>
          <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
            Close
          </button>
        </form>
      ) : null}

      {modal === 'button' ? (
        <form
          className="rte-inline-modal"
          style={
            btnModalPos
              ? {
                  position: 'fixed',
                  top: btnModalPos.top,
                  left: btnModalPos.left,
                  width: btnModalPos.width,
                  maxWidth: 'calc(100vw - 24px)',
                  zIndex: 1200,
                  margin: 0,
                  padding: 12,
                  borderRadius: 12,
                  border: '1.5px solid #2563eb',
                  background: 'var(--card-bg, #0f172a)',
                  boxShadow: '0 14px 36px rgba(15, 23, 42, 0.35)',
                }
              : undefined
          }
          onSubmit={(event) => {
            event.preventDefault()
            if (!editor || !btnLabel.trim()) return
            insertAtSavedSelection({
              type: 'actionButton',
              attrs: {
                label: btnLabel.trim(),
                description: btnDesc.trim(),
                url: btnUrl.trim() || '#',
                tone: btnTone || 'primary',
                size: btnSize || 'md',
                icon: btnIcon || 'none',
                borderWidth: btnBorderWidth || '',
                borderDark: btnBorderDark || '',
                ...btnEffects,
              },
            })
            setModal(null)
          }}
        >
          <input
            type="text"
            required
            placeholder="बटन का नाम (जैसे: Apply Online / PDF डाउनलोड)"
            value={btnLabel}
            onChange={(e) => setBtnLabel(e.target.value)}
            autoFocus
          />
          <input
            type="text"
            placeholder="डिस्क्रिप्शन / उप-शीर्षक (वैकल्पिक, जैसे: एकल अवसरीय पंजीकरण करें)"
            value={btnDesc}
            onChange={(e) => setBtnDesc(e.target.value)}
          />
          <input
            type="text"
            placeholder="लिंक / URL (जैसे: https://... या /page/...)"
            value={btnUrl}
            onChange={(e) => setBtnUrl(e.target.value)}
          />
          <select value={btnTone} onChange={(e) => setBtnTone(e.target.value)}>
            <option value="primary">नीला / इंडिगो (Primary)</option>
            <option value="emerald">हरा (Green / Quiz)</option>
            <option value="amber">सुनहरा (Amber)</option>
            <option value="rose">लाल / गुलाबी (Rose)</option>
            <option value="purple">बैंगनी (Purple)</option>
          </select>
          <select value={btnSize} onChange={(e) => setBtnSize(e.target.value)} aria-label="बटन साइज" title="बटन का आकार">
            <option value="lg">बड़ा</option>
            <option value="md">मध्यम</option>
            <option value="sm">छोटा</option>
            <option value="xs">बहुत छोटा</option>
          </select>
          <select value={btnIcon} onChange={(e) => setBtnIcon(e.target.value)} aria-label="बटन आइकन" title="बटन का आइकन">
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
          <select value={btnBorderWidth} onChange={(e) => setBtnBorderWidth(e.target.value)} aria-label="बॉर्डर मोटाई" title="बॉर्डर की मोटाई">
            {SW_BORDER_WIDTHS.map((opt) => (
              <option key={opt.value || 'def'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select value={btnBorderDark} onChange={(e) => setBtnBorderDark(e.target.value)} aria-label="बॉर्डर डार्कनेस" title="बॉर्डर कितना डार्क हो">
            {SW_BORDER_DARKNESS.map((opt) => (
              <option key={opt.value || 'def'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <SwEffectCheckboxes
            effects={btnEffects}
            onChange={(patch) => setBtnEffects(patch)}
          />
          <button type="submit" className="admin-pill-link is-primary">
            कर्सर पर बटन जोड़ें
          </button>
          <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
            रद्द करें
          </button>
        </form>
      ) : null}

      {modal === 'pasteTable' ? (
        <form
          className="rte-inline-modal"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
          onSubmit={(event) => {
            event.preventDefault()
            if (!editor || !pasteTableRaw.trim()) return
            const raw = pasteTableRaw.trim()
            let tableHtml = ''
            if (/<table[\s>]/i.test(raw)) {
              const normalized = normalizePastedTableHtml(raw)
              const doc = new DOMParser().parseFromString(normalized, 'text/html')
              const tbl = doc.querySelector('table')
              if (tbl) tableHtml = tbl.outerHTML
            } else {
              const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
              if (lines.length > 0) {
                const sep = lines[0].includes('\t') ? '\t' : ','
                const rows = lines.map((line) => line.split(sep).map((c) => c.trim()))
                const esc = (s) =>
                  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                const headCells = rows[0].map((c) => `<th><p>${esc(c)}</p></th>`).join('')
                const bodyRows = rows
                  .slice(1)
                  .map(
                    (r) =>
                      `<tr>${r.map((c) => `<td><p>${esc(c)}</p></td>`).join('')}</tr>`,
                  )
                  .join('')
                tableHtml = `<table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
              }
            }
            if (tableHtml) {
              insertAtSavedSelection(tableHtml)
            }
            setModal(null)
          }}
        >
          <textarea
            rows={5}
            required
            placeholder="यहाँ Excel, Google Sheets या HTML टेबल पेस्ट करें..."
            value={pasteTableRaw}
            onChange={(e) => setPasteTableRaw(e.target.value)}
            autoFocus
            style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border, #cbd5e1)' }}
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="admin-pill-link" onClick={() => setModal(null)}>
              रद्द करें
            </button>
            <button type="submit" className="admin-pill-link is-primary">
              कर्सर पर टेबल जोड़ें
            </button>
          </div>
        </form>
      ) : null}

      <div
        className="rte-body"
        ref={rteBodyRef}
        style={{
          position: 'relative',
          ...(fullHeight && !fullscreen ? { flex: 1, minHeight: 0, overflowY: 'auto' } : {}),
        }}
      >
        {imgUploadMsg ? (
          <div
            role="status"
            style={{
              padding: '6px 12px',
              fontSize: '0.78rem',
              fontWeight: 700,
              background: imgUploadMsg.includes('त्रुटि') ? 'rgba(239, 68, 68, 0.14)' : 'rgba(37, 99, 235, 0.12)',
              color: imgUploadMsg.includes('त्रुटि') ? '#dc2626' : '#1d4ed8',
              borderBottom: '1px solid var(--border, #cbd5e1)',
            }}
          >
            {imgUploadMsg}
          </div>
        ) : null}
        {mode === 'visual' && colDragBar && colDragBar.cols.length > 1 ? (
          <div
            aria-label="कॉलम ड्रैग करके क्रम बदलें"
            style={{
              position: 'absolute',
              top: colDragBar.top,
              left: 0,
              right: 0,
              height: 18,
              pointerEvents: 'none',
              zIndex: 15,
            }}
          >
            {colDragBar.cols.map((col) => {
              const isFrom = dragColFrom === col.idx
              const isOver = dragColOver === col.idx && dragColFrom !== null && dragColFrom !== col.idx
              return (
                <div
                  key={col.idx}
                  draggable
                  title={`कॉलम ${col.idx + 1} को पकड़कर बाएँ/दाएँ ड्रैग करें`}
                  onDragStart={(e) => {
                    setDragColFrom(col.idx)
                    setDragColOver(col.idx)
                    e.dataTransfer.effectAllowed = 'move'
                    try {
                      e.dataTransfer.setData('text/plain', String(col.idx))
                    } catch {
                      // ignore
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dragColOver !== col.idx) setDragColOver(col.idx)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const from = dragColFrom
                    setDragColFrom(null)
                    setDragColOver(null)
                    if (from !== null && from !== col.idx) {
                      moveTableColumn(from, col.idx)
                    }
                  }}
                  onDragEnd={() => {
                    setDragColFrom(null)
                    setDragColOver(null)
                  }}
                  style={{
                    position: 'absolute',
                    left: col.left + 2,
                    width: Math.max(22, col.width - 4),
                    height: 16,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 5,
                    background: isOver
                      ? '#2563eb'
                      : isFrom
                        ? 'rgba(37, 99, 235, 0.3)'
                        : 'rgba(99, 102, 241, 0.16)',
                    border: isOver ? '1px solid #1d4ed8' : '1px solid rgba(99, 102, 241, 0.45)',
                    color: isOver ? '#ffffff' : '#312e81',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '1px',
                    cursor: 'grab',
                    pointerEvents: 'auto',
                    userSelect: 'none',
                  }}
                >
                  ⋮⋮
                </div>
              )
            })}
          </div>
        ) : null}
        {mode === 'visual' ? (
          <EditorContent editor={editor} className="rte-editor-surface" />
        ) : null}
        {mode === 'html' ? (
          <textarea
            className="rte-html-source"
            value={value || ''}
            onChange={(event) => onChange(event.target.value)}
            spellCheck={false}
          />
        ) : null}
        {mode === 'preview' || mode === 'preview_mobile' || mode === 'preview_pc' ? (
          <div
            style={
              mode === 'preview_mobile'
                ? {
                    width: '100%',
                    maxWidth: 375,
                    margin: '10px auto',
                    border: '2px solid var(--border, #94a3b8)',
                    borderRadius: 18,
                    padding: '6px 1px',
                    background: 'var(--surface, #ffffff)',
                    boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
                    overflow: 'hidden',
                  }
                : mode === 'preview_pc'
                  ? {
                      width: '100%',
                      padding: '0',
                      background: 'transparent',
                    }
                  : undefined
            }
          >
            <div
              className="rte-preview-surface article-prose"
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
              dangerouslySetInnerHTML={{ __html: previewHtml || '<p>Nothing to preview yet.</p>' }}
            />
          </div>
        ) : null}
      </div>
      <SwHtmlViewerModal item={activeHtmlPopup} onClose={() => setActiveHtmlPopup(null)} />

      {!hideStatusBar ? (
        <div className="rte-statusbar">
          <span>{stats.words} words</span>
          <span>·</span>
          <span>{stats.chars} characters</span>
          <span>·</span>
          <span>~{stats.minutes} min read</span>
          <span className="rte-status-right">
            Spellcheck: {spellcheck ? 'On' : 'Off'} · Input: {inputLang === 'hi' ? 'Hindi (hi)' : 'EN/HI'}
          </span>
        </div>
      ) : null}
    </div>
  )
})

function hasNonEmptyRichContent(val) {
  const s = String(val || '')
  return Boolean(s.replace(/<[^>]+>/g, '').trim()) || /<(img|table|iframe|video)\b/i.test(s)
}

const RichTextEditor = forwardRef(function RichTextEditor(
  {
    collapsible = false,
    toggleLabel = 'विवरण / पेज सामग्री (Rich Text / HTML)',
    toggleHint = 'विस्तृत लेख, टेबल, लिंक या HTML सामग्री लिखने के लिए चालू करें',
    ...props
  },
  ref,
) {
  const [open, setOpen] = useState(() => hasNonEmptyRichContent(props.value))
  const userToggledRef = useRef(false)

  useEffect(() => {
    if (!collapsible || userToggledRef.current) return
    if (hasNonEmptyRichContent(props.value)) {
      setOpen(true)
    }
  }, [collapsible, props.value])

  if (!collapsible) {
    return <RichTextEditorInner ref={ref} {...props} />
  }

  return (
    <div
      style={{
        border: '1.5px solid var(--border, #cbd5e1)',
        borderRadius: 12,
        padding: 14,
        background: open ? 'rgba(59, 130, 246, 0.04)' : 'transparent',
        marginBottom: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: '0.92rem',
            margin: 0,
          }}
        >
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => {
              userToggledRef.current = true
              setOpen(e.target.checked)
              if (e.target.checked) {
                setTimeout(() => props.onActivate?.(), 0)
              }
            }}
          />
          <FileText size={16} />
          <span>{toggleLabel}</span>
        </label>
        <span style={{ fontSize: '0.78rem', opacity: 0.75 }}>{toggleHint}</span>
      </div>
      {open ? (
        <div style={{ marginTop: 12 }}>
          <RichTextEditorInner ref={ref} {...props} />
        </div>
      ) : null}
    </div>
  )
})

export default RichTextEditor
