import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import { Fragment } from '@tiptap/pm/model'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { decodeUtf8B64, encodeUtf8B64 } from '../../utils/swCodec.js'
import { getEffectContainerClasses, parseEffects } from '../../utils/swEffects.js'
import { SwActionButtonView, SwContainerCardView, SwHtmlBlockView } from './SwBlockNodeViews.jsx'
import {
  SwAlertBoxView,
  SwFaqBoxView,
  SwKeyInfoBoxView,
  SwPdfCardView,
  SwQuickLinksView,
  SwTemplateContainerView,
} from './SwRichBlockNodeViews.jsx'

export const LineHeight = Extension.create({
  name: 'lineHeight',

  addOptions() {
    return {
      types: ['paragraph', 'heading', 'listItem', 'blockquote'],
    }
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) =>
              attributes.lineHeight ? { style: `line-height: ${attributes.lineHeight}` } : {},
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setLineHeight:
        (lineHeight) =>
        ({ commands }) => {
          const val = lineHeight || null
          return this.options.types
            .map((type) => commands.updateAttributes(type, { lineHeight: val }))
            .some(Boolean)
        },
      unsetLineHeight:
        () =>
        ({ commands }) =>
          this.options.types
            .map((type) => commands.resetAttributes(type, 'lineHeight'))
            .some(Boolean),
    }
  },
})

export const StyledText = Mark.create({
  name: 'styledText',

  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (element) => element.style.fontFamily || null,
        renderHTML: (attributes) =>
          attributes.fontFamily ? { style: `font-family: ${attributes.fontFamily}` } : {},
      },
      fontSize: {
        default: null,
        parseHTML: (element) => element.style.fontSize || null,
        renderHTML: (attributes) =>
          attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {},
      },
      color: {
        default: null,
        parseHTML: (element) => element.style.color || null,
        renderHTML: (attributes) =>
          attributes.color ? { style: `color: ${attributes.color}` } : {},
      },
      backgroundColor: {
        default: null,
        parseHTML: (element) => element.style.backgroundColor || null,
        renderHTML: (attributes) =>
          attributes.backgroundColor
            ? { style: `background-color: ${attributes.backgroundColor}` }
            : {},
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: (element) => {
          const { fontFamily, fontSize, color, backgroundColor } = element.style
          if (!fontFamily && !fontSize && !color && !backgroundColor) return false
          return {}
        },
      },
      {
        tag: 'mark',
        getAttrs: (element) => ({
          backgroundColor: element.style.backgroundColor || '#fef08a',
          color: element.style.color || null,
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0]
  },
})

export function resolveVideoEmbed(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return null

  // YouTube watch / short / embed
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  )
  if (ytMatch) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}`,
      originalUrl: url,
    }
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/)
  if (vimeoMatch) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
      originalUrl: url,
    }
  }

  // Direct MP4/WebM/Ogg video
  if (/^https?:\/\//i.test(url)) {
    return {
      kind: 'video',
      src: url,
      originalUrl: url,
    }
  }

  return null
}

export const VideoEmbed = Node.create({
  name: 'videoEmbed',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      src: { default: '' },
      kind: { default: 'iframe' },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-video-embed]' }]
  },

  renderHTML({ HTMLAttributes }) {
    const src = HTMLAttributes.src || ''
    const kind = HTMLAttributes.kind || 'iframe'
    if (kind === 'video') {
      return [
        'div',
        { 'data-video-embed': 'true', class: 'cms-video-embed' },
        ['video', { src, controls: 'true', preload: 'metadata' }],
      ]
    }
    return [
      'div',
      { 'data-video-embed': 'true', class: 'cms-video-embed' },
      [
        'iframe',
        {
          src,
          title: 'Embedded video',
          frameborder: '0',
          allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
          allowfullscreen: 'true',
        },
      ],
    ]
  },
})

export const JumpBreak = Node.create({
  name: 'jumpBreak',
  group: 'block',
  atom: true,

  parseHTML() {
    return [{ tag: 'hr[data-jump-break]' }]
  },

  renderHTML() {
    return ['hr', { 'data-jump-break': 'true', class: 'cms-jump-break' }]
  },
})

export const TableStyling = Extension.create({
  name: 'tableStyling',

  addGlobalAttributes() {
    return [
      {
        types: ['table'],
        attributes: {
          swTheme: {
            default: 'royal',
            parseHTML: (el) => el.getAttribute('data-sw-theme') || 'royal',
            renderHTML: (attrs) => ({
              'data-sw-theme': attrs.swTheme || 'royal',
            }),
          },
          swAlign: {
            default: 'left',
            parseHTML: (el) => el.getAttribute('data-sw-align') || 'left',
            renderHTML: (attrs) =>
              attrs.swAlign && attrs.swAlign !== 'left' ? { 'data-sw-align': attrs.swAlign } : {},
          },
          swSize: {
            default: 'md',
            parseHTML: (el) => el.getAttribute('data-sw-size') || 'md',
            renderHTML: (attrs) =>
              attrs.swSize && attrs.swSize !== 'md' ? { 'data-sw-size': attrs.swSize } : {},
          },
          swStriped: {
            default: true,
            parseHTML: (el) => el.getAttribute('data-sw-striped') !== 'false',
            renderHTML: (attrs) =>
              attrs.swStriped === false ? { 'data-sw-striped': 'false' } : { 'data-sw-striped': 'true' },
          },
          swBorder: {
            default: true,
            parseHTML: (el) => el.getAttribute('data-sw-border') !== 'false',
            renderHTML: (attrs) =>
              attrs.swBorder === false ? { 'data-sw-border': 'false' } : {},
          },
          swCompact: {
            default: false,
            parseHTML: (el) => el.getAttribute('data-sw-compact') === 'true',
            renderHTML: (attrs) => (attrs.swCompact ? { 'data-sw-compact': 'true' } : {}),
          },
          swWrap: {
            default: true,
            parseHTML: (el) => el.getAttribute('data-sw-wrap') !== 'false',
            renderHTML: (attrs) => (attrs.swWrap === false ? { 'data-sw-wrap': 'false' } : {}),
          },
          swHeader: {
            default: true,
            parseHTML: (el) => el.getAttribute('data-sw-header') !== 'false',
            renderHTML: (attrs) => (attrs.swHeader === false ? { 'data-sw-header': 'false' } : {}),
          },
        },
      },
    ]
  },
})

export const ActionButton = Node.create({
  name: 'actionButton',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      label: { default: 'बटन' },
      url: { default: '#' },
      tone: { default: 'primary' },
      size: { default: 'md' },
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
      effectsJson: { default: '{}' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-action-button]',
        getAttrs: (el) => ({
          label: el.getAttribute('data-label') || el.textContent?.replace(/\bLIVE\b/g, '').trim() || 'बटन',
          url: el.getAttribute('href') || '#',
          tone: el.getAttribute('data-tone') || 'primary',
          size: el.getAttribute('data-size') || 'md',
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
          effectsJson:
            decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
            el.getAttribute('data-effects') ||
            '{}',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const label = HTMLAttributes.label || 'बटन'
    const url = HTMLAttributes.url || '#'
    const tone = HTMLAttributes.tone || 'primary'
    const size = HTMLAttributes.size || 'md'
    const ef = parseEffects(HTMLAttributes)
    const efCls = getEffectContainerClasses(ef)
    const children = []
    if (ef.blinkDot) {
      children.push(['span', { class: `interactive-btn-live-dot sw-ef-dot-${ef.blinkDotStyle || 'green'}`, 'aria-hidden': 'true' }])
    }
    children.push(label)
    if (ef.liveBadge) {
      children.push(['span', { class: `interactive-btn-live-pill sw-ef-live-${ef.liveBadgeStyle || 'glass'}` }, 'LIVE'])
    }
    return [
      'a',
      {
        'data-action-button': 'true',
        'data-label': label,
        'data-tone': tone,
        'data-size': size,
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        ...(ef.shimmer ? { 'data-shimmer': 'true' } : {}),
        ...(ef.blinkDot ? { 'data-blink-dot': 'true' } : {}),
        ...(ef.liveBadge ? { 'data-live-badge': 'true' } : {}),
        href: url,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: `sw-inline-btn sw-inline-btn--${tone} sw-chip-size-${size}${efCls ? ` ${efCls}` : ''}`,
      },
      ...children,
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwActionButtonView)
  },
})

export const SwHtmlBlock = Node.create({
  name: 'swHtmlBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      title: { default: '' },
      theme: { default: 'royal' },
      size: { default: 'md' },
      gradientDepth: { default: '80' },
      rawHtml: { default: '' },
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
      effectsJson: { default: '{}' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-html-block]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          size: el.getAttribute('data-size') || 'md',
          gradientDepth: el.getAttribute('data-gradient-depth') || '80',
          rawHtml:
            decodeUtf8B64(el.getAttribute('data-raw-html-b64')) ||
            el.getAttribute('data-raw-html') ||
            '',
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
          effectsJson:
            decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
            el.getAttribute('data-effects') ||
            '{}',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-html-block': 'true',
        'data-title': HTMLAttributes.title || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-size': HTMLAttributes.size || 'md',
        'data-gradient-depth': HTMLAttributes.gradientDepth || '80',
        'data-raw-html-b64': encodeUtf8B64(HTMLAttributes.rawHtml || ''),
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        ...(HTMLAttributes.shimmer ? { 'data-shimmer': 'true' } : {}),
        ...(HTMLAttributes.blinkDot ? { 'data-blink-dot': 'true' } : {}),
        ...(HTMLAttributes.liveBadge ? { 'data-live-badge': 'true' } : {}),
        class: `sw-html-block-placeholder sw-card-theme-${HTMLAttributes.theme || 'royal'}`,
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwHtmlBlockView)
  },
})

export const SwContainerCard = Node.create({
  name: 'swContainerCard',
  group: 'block',
  content: 'block+',
  isolating: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      title: { default: '' },
      theme: { default: 'royal' },
      cols: { default: '1' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-container-card]',
        priority: 60,
        getAttrs: (el) => {
          if (el.children && el.children.length > 0) return false
          const raw =
            decodeUtf8B64(el.getAttribute('data-items-b64')) ||
            el.getAttribute('data-items') ||
            ''
          if (!raw || raw === '[]') return false
          return {
            title: el.getAttribute('data-title') || '',
            theme: el.getAttribute('data-theme') || 'royal',
            cols: el.getAttribute('data-cols') || '1',
          }
        },
        getContent: (el, schema) => {
          const theme = el.getAttribute('data-theme') || 'royal'
          let items = []
          try {
            const itemsStr =
              decodeUtf8B64(el.getAttribute('data-items-b64')) ||
              el.getAttribute('data-items') ||
              '[]'
            const parsed = JSON.parse(itemsStr)
            if (Array.isArray(parsed)) items = parsed
          } catch {
            items = []
          }
          const nodes = []
          for (const item of items) {
            if (!item || !item.kind) continue
            if (item.kind === 'button' && schema.nodes.actionButton && schema.nodes.paragraph) {
              const btn = schema.nodes.actionButton.create({
                label: item.label || 'बटन',
                url: item.url || '#',
                tone: item.tone || 'primary',
                shimmer: Boolean(item.shimmer),
                blinkDot: Boolean(item.blinkDot),
                liveBadge: Boolean(item.liveBadge),
              })
              nodes.push(schema.nodes.paragraph.create(null, btn))
            } else if (item.kind === 'quiz' && schema.nodes.actionButton && schema.nodes.paragraph) {
              const btn = schema.nodes.actionButton.create({
                label: `❓ ${item.label || 'क्विज शुरू करें'}`,
                url: item.url || '/quiz',
                tone: 'emerald',
              })
              nodes.push(schema.nodes.paragraph.create(null, btn))
            } else if (item.kind === 'html' && schema.nodes.swHtmlBlock) {
              nodes.push(
                schema.nodes.swHtmlBlock.create({
                  title: item.title || '',
                  theme: item.theme || theme || 'royal',
                  gradientDepth: item.gradientDepth || '80',
                  rawHtml: item.rawHtml || '',
                  shimmer: Boolean(item.shimmer),
                  blinkDot: Boolean(item.blinkDot),
                  liveBadge: Boolean(item.liveBadge),
                }),
              )
            } else if (item.kind === 'date' && schema.nodes.paragraph) {
              const text = `${item.label ? `${item.label}: ` : ''}${item.value || ''}${item.sub ? ` (${item.sub})` : ''}`.trim()
              nodes.push(
                schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined),
              )
            } else if (item.kind === 'text' && schema.nodes.paragraph) {
              const text = item.text || ''
              nodes.push(
                schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined),
              )
            }
          }
          if (nodes.length === 0 && schema.nodes.paragraph) {
            nodes.push(schema.nodes.paragraph.create())
          }
          return Fragment.fromArray(nodes)
        },
      },
      {
        tag: 'div[data-sw-container-card]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          cols: el.getAttribute('data-cols') || '1',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-container-card': 'true',
        'data-title': HTMLAttributes.title || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-cols': HTMLAttributes.cols || '1',
        class: `sw-container-card-placeholder sw-card-theme-${HTMLAttributes.theme || 'royal'} sw-container-cols-${HTMLAttributes.cols || '1'}`,
      },
      0,
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwContainerCardView)
  },
})

export const SwQuickLinks = Node.create({
  name: 'swQuickLinks',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      linksJson: { default: '[]' },
      size: { default: 'sm' },
      align: { default: 'left' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-quick-links]',
        getAttrs: (el) => ({
          linksJson: decodeUtf8B64(el.getAttribute('data-links-b64')) || '[]',
          size: el.getAttribute('data-size') || 'sm',
          align: el.getAttribute('data-align') || 'left',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-quick-links': 'true',
        'data-links-b64': encodeUtf8B64(HTMLAttributes.linksJson || '[]'),
        'data-size': HTMLAttributes.size || 'sm',
        'data-align': HTMLAttributes.align || 'left',
        class: 'sw-quick-links-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwQuickLinksView)
  },
})

export const SwPdfCard = Node.create({
  name: 'swPdfCard',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      title: { default: '' },
      url: { default: '' },
      sizeLabel: { default: '' },
      note: { default: '' },
      theme: { default: 'royal' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-pdf-card]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          url: el.getAttribute('data-url') || '',
          sizeLabel: el.getAttribute('data-size-label') || '',
          note: el.getAttribute('data-note') || '',
          theme: el.getAttribute('data-theme') || 'royal',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-pdf-card': 'true',
        'data-title': HTMLAttributes.title || '',
        'data-url': HTMLAttributes.url || '',
        'data-size-label': HTMLAttributes.sizeLabel || '',
        'data-note': HTMLAttributes.note || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        class: 'sw-pdf-card-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwPdfCardView)
  },
})

export const SwAlertBox = Node.create({
  name: 'swAlertBox',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      variant: { default: 'info' },
      theme: { default: 'royal' },
      title: { default: '' },
      body: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-alert-box]',
        getAttrs: (el) => ({
          variant: el.getAttribute('data-variant') || 'info',
          theme: el.getAttribute('data-theme') || 'royal',
          title: el.getAttribute('data-title') || '',
          body: decodeUtf8B64(el.getAttribute('data-body-b64')) || el.getAttribute('data-body') || '',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-alert-box': 'true',
        'data-variant': HTMLAttributes.variant || 'info',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-title': HTMLAttributes.title || '',
        'data-body-b64': encodeUtf8B64(HTMLAttributes.body || ''),
        class: 'sw-alert-box-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwAlertBoxView)
  },
})

export const SwFaqBox = Node.create({
  name: 'swFaqBox',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      theme: { default: 'royal' },
      itemsJson: { default: '[]' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-faq-box]',
        getAttrs: (el) => ({
          theme: el.getAttribute('data-theme') || 'royal',
          itemsJson: decodeUtf8B64(el.getAttribute('data-items-b64')) || '[]',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-faq-box': 'true',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-items-b64': encodeUtf8B64(HTMLAttributes.itemsJson || '[]'),
        class: 'sw-faq-box-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwFaqBoxView)
  },
})

export const SwKeyInfoBox = Node.create({
  name: 'swKeyInfoBox',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      title: { default: '' },
      theme: { default: 'royal' },
      cols: { default: '3' },
      itemsJson: { default: '[]' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-keyinfo-box]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          cols: el.getAttribute('data-cols') || '3',
          itemsJson: decodeUtf8B64(el.getAttribute('data-items-b64')) || '[]',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-keyinfo-box': 'true',
        'data-title': HTMLAttributes.title || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-cols': HTMLAttributes.cols || '3',
        'data-items-b64': encodeUtf8B64(HTMLAttributes.itemsJson || '[]'),
        class: 'sw-keyinfo-box-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwKeyInfoBoxView)
  },
})

export const SwTemplateContainer = Node.create({
  name: 'swTemplateContainer',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      variant: { default: 'quiz_action' },
      title: { default: 'शीर्षक यहाँ लिखें' },
      theme: { default: 'red' },
      playLabel: { default: 'Start' },
      playUrl: { default: '#' },
      row1Json: { default: '[]' },
      row2Json: { default: '[]' },
      row3Json: { default: '[]' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-template-container]',
        getAttrs: (el) => ({
          variant: el.getAttribute('data-variant') || 'quiz_action',
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'red',
          playLabel: el.getAttribute('data-play-label') || 'Start',
          playUrl: el.getAttribute('data-play-url') || '#',
          row1Json: decodeUtf8B64(el.getAttribute('data-row1-b64')) || '[]',
          row2Json: decodeUtf8B64(el.getAttribute('data-row2-b64')) || '[]',
          row3Json: decodeUtf8B64(el.getAttribute('data-row3-b64')) || '[]',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-sw-template-container': 'true',
        'data-variant': HTMLAttributes.variant || 'quiz_action',
        'data-title': HTMLAttributes.title || '',
        'data-theme': HTMLAttributes.theme || 'red',
        'data-play-label': HTMLAttributes.playLabel || 'Start',
        'data-play-url': HTMLAttributes.playUrl || '#',
        'data-row1-b64': encodeUtf8B64(HTMLAttributes.row1Json || '[]'),
        'data-row2-b64': encodeUtf8B64(HTMLAttributes.row2Json || '[]'),
        'data-row3-b64': encodeUtf8B64(HTMLAttributes.row3Json || '[]'),
        class: 'sw-template-container-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwTemplateContainerView)
  },
})
