import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { decodeUtf8B64, encodeUtf8B64 } from '../../utils/swCodec.js'
import { SwContainerCardView, SwHtmlBlockView } from './SwBlockNodeViews.jsx'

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
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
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
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
        }),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const label = HTMLAttributes.label || 'बटन'
    const url = HTMLAttributes.url || '#'
    const tone = HTMLAttributes.tone || 'primary'
    const shimmer = Boolean(HTMLAttributes.shimmer)
    const blinkDot = Boolean(HTMLAttributes.blinkDot)
    const liveBadge = Boolean(HTMLAttributes.liveBadge)
    const children = []
    if (blinkDot) {
      children.push(['span', { class: 'interactive-btn-live-dot', 'aria-hidden': 'true' }])
    }
    children.push(label)
    if (liveBadge) {
      children.push(['span', { class: 'interactive-btn-live-pill' }, 'LIVE'])
    }
    return [
      'a',
      {
        'data-action-button': 'true',
        'data-label': label,
        'data-tone': tone,
        ...(shimmer ? { 'data-shimmer': 'true' } : {}),
        ...(blinkDot ? { 'data-blink-dot': 'true' } : {}),
        ...(liveBadge ? { 'data-live-badge': 'true' } : {}),
        href: url,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: `sw-inline-btn sw-inline-btn--${tone}${shimmer ? ' is-shimmer' : ''}`,
      },
      ...children,
    ]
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
      rawHtml: { default: '' },
      shimmer: { default: false },
      blinkDot: { default: false },
      liveBadge: { default: false },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-html-block]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          rawHtml:
            decodeUtf8B64(el.getAttribute('data-raw-html-b64')) ||
            el.getAttribute('data-raw-html') ||
            '',
          shimmer: el.getAttribute('data-shimmer') === 'true',
          blinkDot: el.getAttribute('data-blink-dot') === 'true',
          liveBadge: el.getAttribute('data-live-badge') === 'true',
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
        'data-raw-html-b64': encodeUtf8B64(HTMLAttributes.rawHtml || ''),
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
  atom: true,

  addAttributes() {
    return {
      title: { default: '' },
      theme: { default: 'royal' },
      itemsJson: { default: '[]' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-sw-container-card]',
        getAttrs: (el) => ({
          title: el.getAttribute('data-title') || '',
          theme: el.getAttribute('data-theme') || 'royal',
          itemsJson:
            decodeUtf8B64(el.getAttribute('data-items-b64')) ||
            el.getAttribute('data-items') ||
            '[]',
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
        'data-items-b64': encodeUtf8B64(HTMLAttributes.itemsJson || '[]'),
        class: `sw-container-card-placeholder sw-card-theme-${HTMLAttributes.theme || 'royal'}`,
      },
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(SwContainerCardView)
  },
})
