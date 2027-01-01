import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import { Fragment } from '@tiptap/pm/model'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { isInternalHref } from '../../routes.js'
import { decodeUtf8B64, encodeUtf8B64 } from '../../utils/swCodec.js'
import { getButtonBorderProps, getEffectContainerClasses, parseEffects } from '../../utils/swEffects.js'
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
      description: { default: '' },
      url: { default: '#' },
      tone: { default: 'primary' },
      size: { default: 'md' },
      icon: { default: 'none' },
      borderWidth: { default: '' },
      borderDark: { default: '' },
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
      effectsJson: { default: '{}' },
      addedAt: { default: '' },
      savedAt: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-action-button]',
        priority: 1000,
        getAttrs: (el) => ({
          label: el.getAttribute('data-label') || el.textContent?.replace(/\bLIVE\b/g, '').trim() || 'बटन',
          description: el.getAttribute('data-description') || '',
          url: el.getAttribute('href') || '#',
          tone: el.getAttribute('data-tone') || 'primary',
          size: el.getAttribute('data-size') || 'md',
          icon: el.getAttribute('data-icon') || 'none',
          borderWidth: el.getAttribute('data-border-width') || '',
          borderDark: el.getAttribute('data-border-dark') || '',
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
          effectsJson:
            decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
            el.getAttribute('data-effects') ||
            '{}',
          savedAt: el.getAttribute('data-saved-at') || '',
          addedAt: el.getAttribute('data-added-at') || '',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const label = HTMLAttributes.label || 'बटन'
    const description = String(HTMLAttributes.description || '').trim()
    const url = HTMLAttributes.url || '#'
    const tone = HTMLAttributes.tone || 'primary'
    const size = HTMLAttributes.size || 'md'
    const icon = HTMLAttributes.icon || 'none'
    const borderWidth = HTMLAttributes.borderWidth || ''
    const borderDark = HTMLAttributes.borderDark || ''
    const { styleCss: borderStyleCss } = getButtonBorderProps(borderWidth, borderDark)
    const ICON_SVG_NODES = {
      download: [
        ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
        ['polyline', { points: '7 10 12 15 17 10' }],
        ['line', { x1: '12', x2: '12', y1: '15', y2: '3' }],
      ],
      external: [
        ['path', { d: 'M15 3h6v6' }],
        ['path', { d: 'M10 14 21 3' }],
        ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ],
      file: [
        ['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }],
        ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }],
        ['path', { d: 'M10 9H8' }],
        ['path', { d: 'M16 13H8' }],
        ['path', { d: 'M16 17H8' }],
      ],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      book: [
        ['path', { d: 'M12 7v14' }],
        ['path', { d: 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z' }],
      ],
      calendar: [
        ['path', { d: 'M8 2v4' }],
        ['path', { d: 'M16 2v4' }],
        ['rect', { width: '18', height: '18', x: '3', y: '4', rx: '2' }],
        ['path', { d: 'M3 10h18' }],
      ],
      sparkles: [
        ['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }],
      ],
      link: [
        ['path', { d: 'M9 17H7A5 5 0 0 1 7 7h2' }],
        ['path', { d: 'M15 7h2a5 5 0 1 1 0 10h-2' }],
        ['line', { x1: '8', x2: '16', y1: '12', y2: '12' }],
      ],
    }
    const ef = parseEffects(HTMLAttributes)
    const efCls = getEffectContainerClasses(ef)
    const titleChildren = []
    if (ef.blinkDot) {
      titleChildren.push(['span', { class: `interactive-btn-live-dot sw-ef-dot-${ef.blinkDotStyle || 'green'}`, 'aria-hidden': 'true' }])
    }
    if (icon && icon !== 'none' && ICON_SVG_NODES[icon]) {
      titleChildren.push([
        'span',
        {
          class: 'sw-inline-btn-icon',
          style: 'display:inline-flex;align-items:center;flex-shrink:0;',
          'aria-hidden': 'true',
        },
        [
          'svg',
          {
            xmlns: 'http://www.w3.org/2000/svg',
            width: '15',
            height: '15',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          },
          ...ICON_SVG_NODES[icon],
        ],
      ])
    }
    titleChildren.push(label)
    if (ef.liveBadge) {
      titleChildren.push(['span', { class: `interactive-btn-live-pill sw-ef-live-${ef.liveBadgeStyle || 'glass'}` }, 'LIVE'])
    }
    const children = description
      ? [
          [
            'span',
            { class: 'sw-inline-btn-inner' },
            ['span', { class: 'sw-inline-btn-title' }, ...titleChildren],
            ['span', { class: 'sw-inline-btn-desc' }, description],
          ],
        ]
      : titleChildren
    return [
      'a',
      {
        'data-action-button': 'true',
        'data-label': label,
        ...(description ? { 'data-description': description } : {}),
        'data-tone': tone,
        'data-size': size,
        ...(icon && icon !== 'none' ? { 'data-icon': icon } : {}),
        ...(borderWidth ? { 'data-border-width': borderWidth } : {}),
        ...(borderDark ? { 'data-border-dark': borderDark } : {}),
        ...(borderStyleCss ? { style: borderStyleCss } : {}),
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        ...(ef.shimmer ? { 'data-shimmer': 'true' } : {}),
        ...(ef.blinkDot ? { 'data-blink-dot': 'true' } : {}),
        ...(ef.liveBadge ? { 'data-live-badge': 'true' } : {}),
        ...(HTMLAttributes.savedAt ? { 'data-saved-at': String(HTMLAttributes.savedAt) } : {}),
        ...(HTMLAttributes.addedAt ? { 'data-added-at': String(HTMLAttributes.addedAt) } : {}),
        href: url,
        ...(isInternalHref(url) ? {} : { target: '_blank', rel: 'noopener noreferrer' }),
        class: `sw-inline-btn sw-inline-btn--${tone} sw-chip-size-${size}${description ? ' sw-inline-btn--has-desc' : ''}${efCls ? ` ${efCls}` : ''}`,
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
      gradientDepth: { default: '0' },
      borderWidth: { default: '' },
      borderDark: { default: '' },
      rawHtml: { default: '' },
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
      effectsJson: { default: '{}' },
      addedAt: { default: '' },
      savedAt: { default: '' },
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
          gradientDepth: el.getAttribute('data-gradient-depth') || '0',
          borderWidth: el.getAttribute('data-border-width') || '',
          borderDark: el.getAttribute('data-border-dark') || '',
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
          savedAt: el.getAttribute('data-saved-at') || '',
          addedAt: el.getAttribute('data-added-at') || '',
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
        'data-gradient-depth': HTMLAttributes.gradientDepth ?? '0',
        ...(HTMLAttributes.borderWidth ? { 'data-border-width': HTMLAttributes.borderWidth } : {}),
        ...(HTMLAttributes.borderDark ? { 'data-border-dark': HTMLAttributes.borderDark } : {}),
        'data-raw-html-b64': encodeUtf8B64(HTMLAttributes.rawHtml || ''),
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        ...(HTMLAttributes.shimmer ? { 'data-shimmer': 'true' } : {}),
        ...(HTMLAttributes.blinkDot ? { 'data-blink-dot': 'true' } : {}),
        ...(HTMLAttributes.liveBadge ? { 'data-live-badge': 'true' } : {}),
        ...(HTMLAttributes.savedAt ? { 'data-saved-at': String(HTMLAttributes.savedAt) } : {}),
        ...(HTMLAttributes.addedAt ? { 'data-added-at': String(HTMLAttributes.addedAt) } : {}),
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
      subtitle: { default: '' },
      theme: { default: 'royal' },
      cols: { default: '1' },
      effectsJson: { default: '{}' },
      createdAt: { default: '' },
      savedAt: { default: '' },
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
            subtitle: el.getAttribute('data-subtitle') || '',
            theme: el.getAttribute('data-theme') || 'royal',
            cols: el.getAttribute('data-cols') || '1',
            effectsJson:
              decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
              el.getAttribute('data-effects') ||
              '{}',
            savedAt: el.getAttribute('data-saved-at') || '',
            createdAt: el.getAttribute('data-created-at') || '',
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
                borderWidth: item.borderWidth || '',
                borderDark: item.borderDark || '',
                shimmer: Boolean(item.shimmer),
                blinkDot: Boolean(item.blinkDot),
                liveBadge: Boolean(item.liveBadge),
                effectsJson: item.effectsJson || '{}',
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
                  gradientDepth: item.gradientDepth ?? '0',
                  borderWidth: item.borderWidth || '',
                  borderDark: item.borderDark || '',
                  rawHtml: item.rawHtml || '',
                  shimmer: Boolean(item.shimmer),
                  blinkDot: Boolean(item.blinkDot),
                  liveBadge: Boolean(item.liveBadge),
                  effectsJson: item.effectsJson || '{}',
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
          subtitle: el.getAttribute('data-subtitle') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          cols: el.getAttribute('data-cols') || '1',
          effectsJson:
            decodeUtf8B64(el.getAttribute('data-effects-b64')) ||
            el.getAttribute('data-effects') ||
            '{}',
          savedAt: el.getAttribute('data-saved-at') || '',
          createdAt: el.getAttribute('data-created-at') || '',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const ef = parseEffects({ effectsJson: HTMLAttributes.effectsJson || '{}' })
    const efCls = getEffectContainerClasses(ef)
    return [
      'div',
      {
        'data-sw-container-card': 'true',
        'data-title': HTMLAttributes.title || '',
        'data-subtitle': HTMLAttributes.subtitle || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        'data-cols': HTMLAttributes.cols || '1',
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        ...(HTMLAttributes.createdAt ? { 'data-created-at': String(HTMLAttributes.createdAt) } : {}),
        ...(HTMLAttributes.savedAt ? { 'data-saved-at': String(HTMLAttributes.savedAt) } : {}),
        class: `sw-container-card-placeholder sw-card-theme-${HTMLAttributes.theme || 'royal'} sw-container-cols-${HTMLAttributes.cols || '1'}${efCls ? ` ${efCls}` : ''}`,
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
      fileName: { default: '' },
      sizeLabel: { default: '' },
      note: { default: '' },
      theme: { default: 'royal' },
      addedAt: { default: '' },
      savedAt: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-pdf-card]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          url: el.getAttribute('data-url') || '',
          fileName: el.getAttribute('data-filename') || '',
          sizeLabel: el.getAttribute('data-size-label') || '',
          note: el.getAttribute('data-note') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          addedAt: el.getAttribute('data-added-at') || '',
          savedAt: el.getAttribute('data-saved-at') || '',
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
        ...(HTMLAttributes.fileName ? { 'data-filename': HTMLAttributes.fileName } : {}),
        'data-size-label': HTMLAttributes.sizeLabel || '',
        'data-note': HTMLAttributes.note || '',
        'data-theme': HTMLAttributes.theme || 'royal',
        ...(HTMLAttributes.addedAt ? { 'data-added-at': String(HTMLAttributes.addedAt) } : {}),
        ...(HTMLAttributes.savedAt ? { 'data-saved-at': String(HTMLAttributes.savedAt) } : {}),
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
      playEffectsJson: { default: '{}' },
      effectsJson: { default: '{}' },
      summaryHtml: { default: '' },
      summaryAddedAt: { default: '' },
      summarySavedAt: { default: '' },
      row1Json: { default: '[]' },
      row2Json: { default: '[]' },
      row3Json: { default: '[]' },
      createdAt: { default: '' },
      savedAt: { default: '' },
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
          playEffectsJson: decodeUtf8B64(el.getAttribute('data-play-effects-b64')) || '{}',
          effectsJson: decodeUtf8B64(el.getAttribute('data-effects-b64')) || '{}',
          summaryHtml: decodeUtf8B64(el.getAttribute('data-summary-b64')) || '',
          summaryAddedAt: el.getAttribute('data-summary-added-at') || '',
          summarySavedAt: el.getAttribute('data-summary-saved-at') || '',
          row1Json: decodeUtf8B64(el.getAttribute('data-row1-b64')) || '[]',
          row2Json: decodeUtf8B64(el.getAttribute('data-row2-b64')) || '[]',
          row3Json: decodeUtf8B64(el.getAttribute('data-row3-b64')) || '[]',
          createdAt: el.getAttribute('data-created-at') || '',
          savedAt: el.getAttribute('data-saved-at') || '',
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
        'data-play-effects-b64': encodeUtf8B64(HTMLAttributes.playEffectsJson || '{}'),
        'data-effects-b64': encodeUtf8B64(HTMLAttributes.effectsJson || '{}'),
        'data-summary-b64': encodeUtf8B64(HTMLAttributes.summaryHtml || ''),
        'data-row1-b64': encodeUtf8B64(HTMLAttributes.row1Json || '[]'),
        'data-row2-b64': encodeUtf8B64(HTMLAttributes.row2Json || '[]'),
        'data-row3-b64': encodeUtf8B64(HTMLAttributes.row3Json || '[]'),
        ...(HTMLAttributes.createdAt ? { 'data-created-at': String(HTMLAttributes.createdAt) } : {}),
        ...(HTMLAttributes.savedAt ? { 'data-saved-at': String(HTMLAttributes.savedAt) } : {}),
        ...(HTMLAttributes.summaryAddedAt ? { 'data-summary-added-at': String(HTMLAttributes.summaryAddedAt) } : {}),
        ...(HTMLAttributes.summarySavedAt ? { 'data-summary-saved-at': String(HTMLAttributes.summarySavedAt) } : {}),
        class: 'sw-template-container-placeholder',
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwTemplateContainerView)
  },
})
