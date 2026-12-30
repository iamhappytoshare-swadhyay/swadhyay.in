import { useEffect, useId, useMemo, useRef, useState } from 'react'
import katex from 'katex'
import { adjustNarrowFloatedImages, renderMathInHtml } from '../utils/renderMathHtml.js'
import { postNeedsUniversalFrame } from '../utils/postValidator.js'

const BASE_POST_CSS = `
:root {
  --post-text: #1f2937;
  --post-text-muted: #4b5563;
  --post-heading: #111827;
  --post-link: #dc2626;
  --post-link-hover: #b91c1c;
  --post-border: #e5e7eb;
  --post-quote-bg: #fef2f2;
  --post-quote-text: #374151;
  --post-code-bg: #f3f4f6;
  --post-code-text: #111827;
  --post-pre-bg: #0f172a;
  --post-pre-text: #f8fafc;
  --post-th-bg: #f9fafb;
  --post-th-text: #111827;
  --post-tr-even-bg: #fcfcfd;
  --post-input-bg: #ffffff;
  --post-input-border: #d1d5db;
  --post-input-text: #111827;
  --post-btn-bg: #f3f4f6;
  --post-btn-border: #d1d5db;
  --post-btn-text: #111827;
  color-scheme: light;
}

html[data-theme="dark"],
body[data-theme="dark"],
.dark {
  --post-text: #e8edf5;
  --post-text-muted: #94a3b8;
  --post-heading: #f8fafc;
  --post-link: #ff8a80;
  --post-link-hover: #ff5252;
  --post-border: #323b4e;
  --post-quote-bg: rgba(239, 83, 80, 0.14);
  --post-quote-text: #fecaca;
  --post-code-bg: #1e2533;
  --post-code-text: #f1f5f9;
  --post-pre-bg: #0b0f19;
  --post-pre-text: #f8fafc;
  --post-th-bg: #1e2533;
  --post-th-text: #f8fafc;
  --post-tr-even-bg: #171d28;
  --post-input-bg: #141a26;
  --post-input-border: #323b4e;
  --post-input-text: #f8fafc;
  --post-btn-bg: #222b3d;
  --post-btn-border: #323b4e;
  --post-btn-text: #f8fafc;
  color-scheme: dark;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]):not([data-theme=""]),
  html:not([data-theme="light"]):not([data-theme=""]) {
    --post-text: #e8edf5;
    --post-text-muted: #94a3b8;
    --post-heading: #f8fafc;
    --post-link: #ff8a80;
    --post-link-hover: #ff5252;
    --post-border: #323b4e;
    --post-quote-bg: rgba(239, 83, 80, 0.14);
    --post-quote-text: #fecaca;
    --post-code-bg: #1e2533;
    --post-code-text: #f1f5f9;
    --post-pre-bg: #0b0f19;
    --post-pre-text: #f8fafc;
    --post-th-bg: #1e2533;
    --post-th-text: #f8fafc;
    --post-tr-even-bg: #171d28;
    --post-input-bg: #141a26;
    --post-input-border: #323b4e;
    --post-input-text: #f8fafc;
    --post-btn-bg: #222b3d;
    --post-btn-border: #323b4e;
    --post-btn-text: #f8fafc;
    color-scheme: dark;
  }
}

*, *::before, *::after {
  box-sizing: border-box;
}
html {
  margin: 0;
  padding: 0;
  width: 100%;
  max-width: 100%;
  height: auto !important;
  min-height: 0 !important;
  overflow-x: hidden;
  overflow-y: visible;
}
body {
  margin: 0;
  padding: 0;
  width: 100%;
  max-width: 100%;
  height: auto !important;
  min-height: 0 !important;
  overflow-x: hidden;
  overflow-y: visible;
  font-family: "Inter", "Noto Sans Devanagari", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 16px;
  line-height: 1.72;
  color: var(--post-text);
  background: transparent;
  -webkit-font-smoothing: antialiased;
  overflow-wrap: break-word;
  word-wrap: break-word;
}
.sw-post-root {
  width: 100%;
  max-width: 100%;
  padding: 2px 2px 12px;
  color: var(--post-text);
}
h1, h2, h3, h4, h5, h6 {
  color: var(--post-heading);
  font-weight: 700;
  line-height: 1.3;
  margin: 1.25em 0 0.55em;
}
h1 { font-size: clamp(1.5rem, 3vw, 2rem); }
h2 { font-size: clamp(1.28rem, 2.4vw, 1.55rem); }
h3 { font-size: clamp(1.1rem, 2vw, 1.28rem); }
p {
  margin: 0 0 1em;
  color: var(--post-text);
}
a {
  color: var(--post-link);
  text-decoration: underline;
  text-underline-offset: 2px;
}
a:hover {
  color: var(--post-link-hover);
}
ul, ol {
  margin: 0 0 1.1em;
  padding-left: 1.45em;
  color: var(--post-text);
}
li {
  margin-bottom: 0.35em;
  color: var(--post-text);
}
strong, b {
  font-weight: 700;
  color: var(--post-heading);
}
em, i {
  color: inherit;
}
img, video, svg {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
}
blockquote {
  margin: 1.1em 0;
  padding: 12px 16px;
  border-left: 4px solid var(--post-link);
  background: var(--post-quote-bg);
  color: var(--post-quote-text);
  border-radius: 0 8px 8px 0;
}
pre {
  background: var(--post-pre-bg);
  color: var(--post-pre-text);
  padding: 14px 16px;
  border-radius: 10px;
  overflow-x: auto;
  font-size: 0.9rem;
  line-height: 1.55;
  margin: 1em 0;
  border: 1px solid var(--post-border);
}
code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.9em;
  background: var(--post-code-bg);
  color: var(--post-code-text);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--post-border);
}
pre code {
  background: transparent;
  color: inherit;
  border: none;
  padding: 0;
}
hr {
  border: none;
  border-top: 1px solid var(--post-border);
  margin: 1.4em 0;
}
.sw-table-scroll {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin: 1.1em 0;
  border-radius: 10px;
  border: 1px solid var(--post-border);
}
.sw-table-scroll > table,
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.94rem;
}
th, td {
  border: 1px solid var(--post-border);
  padding: 10px 12px;
  text-align: left;
  vertical-align: top;
  color: var(--post-text);
}
th {
  background: var(--post-th-bg);
  font-weight: 600;
  color: var(--post-th-text);
}
tr:nth-child(even) td {
  background: var(--post-tr-even-bg);
}
form {
  margin: 1.1em 0;
  max-width: 100%;
}
label {
  display: block;
  font-weight: 600;
  color: var(--post-text-muted);
  font-size: 0.92rem;
  margin-bottom: 6px;
}
input, select, textarea, button {
  font: inherit;
  max-width: 100%;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]),
select,
button,
input[type="submit"],
input[type="button"]) {
  min-height: 42px;
  line-height: 1.3;
  vertical-align: middle;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="submit"]):not([type="button"]),
select,
textarea) {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--post-input-border);
  border-radius: 8px;
  background: var(--post-input-bg);
  color: var(--post-input-text);
  margin-bottom: 12px;
}
:where(input, select, textarea):focus {
  outline: 2px solid rgba(220, 38, 38, 0.25);
  border-color: var(--post-link);
}
:where(button, input[type="button"]) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 18px;
  border-radius: 8px;
  border: 1px solid var(--post-btn-border);
  background: var(--post-btn-bg);
  color: var(--post-btn-text);
  font-weight: 600;
  cursor: pointer;
}
:where(button, input[type="button"]):hover {
  filter: brightness(1.1);
}
:where(button[type="submit"], input[type="submit"]) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 18px;
  border-radius: 8px;
  border: 1px solid var(--post-link);
  background: var(--post-link);
  color: #ffffff;
  font-weight: 600;
  cursor: pointer;
}
:where(button[type="submit"], input[type="submit"]):hover {
  background: var(--post-link-hover);
}
.cms-video-embed {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  margin: 14px 0;
  border-radius: 10px;
  overflow: hidden;
  background: #0f172a;
}
.cms-video-embed iframe, .cms-video-embed video {
  width: 100%;
  height: 100%;
  border: 0;
}
.katex-block {
  overflow-x: auto;
  padding: 6px 0;
  color: var(--post-text);
}
@media (max-width: 640px) {
  html, body {
    font-size: 15px;
  }
  th, td {
    padding: 8px 10px;
    font-size: 0.88rem;
  }
}

/* Dark mode overrides for hardcoded black text or white backgrounds pasted by authors */
html[data-theme="dark"] [style*="color: #000"],
html[data-theme="dark"] [style*="color:#000"],
html[data-theme="dark"] [style*="color: rgb(0, 0, 0)"],
html[data-theme="dark"] [style*="color:rgb(0,0,0)"],
html[data-theme="dark"] [style*="color: #111"],
html[data-theme="dark"] [style*="color:#111"],
html[data-theme="dark"] [style*="color: #1f2937"],
html[data-theme="dark"] [style*="color:#1f2937"],
html[data-theme="dark"] [style*="color: #0f172a"],
html[data-theme="dark"] [style*="color:#0f172a"],
html[data-theme="dark"] [style*="color: #374151"],
html[data-theme="dark"] [style*="color:#374151"],
html[data-theme="dark"] [style*="color: #4b5563"],
html[data-theme="dark"] [style*="color:#4b5563"],
html[data-theme="dark"] [style*="color: #1a202c"],
html[data-theme="dark"] [style*="color:#1a202c"],
html[data-theme="dark"] [style*="color: #2d3748"],
html[data-theme="dark"] [style*="color:#2d3748"],
html[data-theme="dark"] [style*="color: rgb(17, 24, 39)"],
html[data-theme="dark"] [style*="color:rgb(17,24,39)"],
html[data-theme="dark"] [style*="color: rgb(31, 41, 55)"],
html[data-theme="dark"] [style*="color:rgb(31,41,55)"],
html[data-theme="dark"] [style*="color: rgb(15, 23, 42)"],
html[data-theme="dark"] [style*="color:rgb(15,23,42)"],
html[data-theme="dark"] [style*="color: rgb(55, 65, 81)"],
html[data-theme="dark"] [style*="color:rgb(55,65,81)"],
html[data-theme="dark"] [style*="color: black"],
html[data-theme="dark"] [style*="color:black"],
html[data-theme="dark"] font[color="#000000"],
html[data-theme="dark"] font[color="#000"],
html[data-theme="dark"] font[color="black"] {
  color: var(--post-text) !important;
}

html[data-theme="dark"] [style*="background-color: rgb(255, 255, 255)"],
html[data-theme="dark"] [style*="background-color:rgb(255,255,255)"],
html[data-theme="dark"] [style*="background-color: #fff"],
html[data-theme="dark"] [style*="background-color:#fff"],
html[data-theme="dark"] [style*="background-color: white"],
html[data-theme="dark"] [style*="background-color:white"],
html[data-theme="dark"] [style*="background: #fff"],
html[data-theme="dark"] [style*="background:#fff"],
html[data-theme="dark"] [style*="background: white"],
html[data-theme="dark"] [style*="background:white"] {
  background: transparent !important;
}
`

function renderMathSafelyOutsideCode(rawHtml) {
  const html = String(rawHtml || '')
  if (!html || !html.includes('$')) return { html, hasMath: false }

  let hasMath = false
  const parts = html.split(/(<(?:script|style|pre|code)\b[^>]*>[\s\S]*?<\/(?:script|style|pre|code)>)/gi)

  const transformed = parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part
      const withDisplay = part.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
        const cleanExpr = expr.replace(/<[^>]+>/g, '').trim()
        if (!cleanExpr) return ''
        hasMath = true
        return `<div class="katex-block">${katex.renderToString(cleanExpr, {
          displayMode: true,
          throwOnError: false,
          strict: false,
        })}</div>`
      })
      return withDisplay.replace(/(^|[^$])\$(?!\$)([^$\n<>]+?)\$(?!\$)/g, (_, prefix, expr) => {
        const cleanExpr = expr.trim()
        if (!cleanExpr) return prefix
        hasMath = true
        return `${prefix}${katex.renderToString(cleanExpr, {
          displayMode: false,
          throwOnError: false,
          strict: false,
        })}`
      })
    })
    .join('')

  return { html: transformed, hasMath }
}

function buildAutoResizeScript(frameId) {
  return `
<script>
(function() {
  var FRAME_ID = ${JSON.stringify(frameId)};
  var lastSentHeight = 0;
  var lastSentWidth = window.innerWidth;

  function wrapTables() {
    var tables = document.querySelectorAll('table');
    for (var i = 0; i < tables.length; i++) {
      var tbl = tables[i];
      if (tbl.parentElement && tbl.parentElement.classList.contains('sw-table-scroll')) continue;
      var wrapper = document.createElement('div');
      wrapper.className = 'sw-table-scroll';
      tbl.parentNode.insertBefore(wrapper, tbl);
      wrapper.appendChild(tbl);
    }
  }

  function neutralizeFullHeightWrappers() {
    try {
      if (document.documentElement) {
        document.documentElement.style.setProperty('min-height', '0px', 'important');
        document.documentElement.style.setProperty('height', 'auto', 'important');
        document.documentElement.style.setProperty('overflow-y', 'visible', 'important');
      }
      if (document.body) {
        document.body.style.setProperty('min-height', '0px', 'important');
        document.body.style.setProperty('height', 'auto', 'important');
        document.body.style.setProperty('overflow-y', 'visible', 'important');
      }
      var elList = document.querySelectorAll('#root, #app, #__next, .app, [class*="min-h-screen"], [class*="h-screen"], [style*="100vh"], [style*="min-height"]');
      for (var i = 0; i < elList.length; i++) {
        var el = elList[i];
        el.style.setProperty('min-height', '0px', 'important');
        el.style.setProperty('height', 'auto', 'important');
      }
    } catch (_) {}
  }

  function getContentHeight() {
    neutralizeFullHeightWrappers();

    var body = document.body;
    if (!body) return 0;

    // 1. Unwrap single-wrapper hierarchy (e.g. body -> #root -> .app)
    var root = document.getElementById('sw-post-root');
    var container = root || body;
    var depth = 0;
    while (container && container.children && depth < 5) {
      depth++;
      var meaningfulKids = [];
      for (var k = 0; k < container.children.length; k++) {
        var kid = container.children[k];
        var ktag = kid.tagName ? kid.tagName.toLowerCase() : '';
        if (ktag !== 'script' && ktag !== 'style' && ktag !== 'link') {
          meaningfulKids.push(kid);
        }
      }
      if (meaningfulKids.length === 1 && (meaningfulKids[0].tagName.toLowerCase() === 'div' || meaningfulKids[0].tagName.toLowerCase() === 'main' || meaningfulKids[0].tagName.toLowerCase() === 'section')) {
        container = meaningfulKids[0];
      } else {
        break;
      }
    }

    // 2. Measure max bottom of all direct children of the unwrapped container
    var maxBottom = 0;
    var scrollY = window.pageYOffset || (document.documentElement ? document.documentElement.scrollTop : 0) || 0;
    var children = container.children;
    for (var i = 0; i < children.length; i++) {
      var el = children[i];
      var tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'script' || tag === 'style' || tag === 'link') continue;
      var rect = el.getBoundingClientRect();
      var b = rect.bottom + scrollY;
      if (b > maxBottom) maxBottom = b;
    }

    // 3. Also scan significant content elements to guarantee nothing is cut off
    var contentBlocks = body.querySelectorAll('form, table, footer, button, [role="main"], .emrs-card, .kvs-card, .card, main, .kvs-container, .emrs-container, input, select');
    for (var m = 0; m < contentBlocks.length; m++) {
      var cRect = contentBlocks[m].getBoundingClientRect();
      var cBottom = cRect.bottom + scrollY;
      if (cBottom > maxBottom) maxBottom = cBottom;
    }

    var docScrollH = Math.max(
      container.scrollHeight || 0,
      body.scrollHeight || 0
    );
    if (docScrollH > maxBottom && docScrollH > (window.innerHeight || 0) + 4) {
      maxBottom = docScrollH;
    }

    if (maxBottom <= 0) {
      maxBottom = container.offsetHeight || body.offsetHeight || 140;
    }

    // Fixed safe padding once at the bottom
    return Math.ceil(maxBottom + 16);
  }

  function postHeight() {
    var h = getContentHeight();
    if (h <= 0) return;
    if (Math.abs(h - lastSentHeight) > 4) {
      lastSentHeight = h;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'swadhyay-post-height', frameId: FRAME_ID, height: h }, '*');
      }
    }
  }

  function init() {
    wrapTables();
    neutralizeFullHeightWrappers();
    postHeight();

    if (typeof ResizeObserver !== 'undefined') {
      var ro = new ResizeObserver(function() {
        postHeight();
      });
      var root = document.getElementById('sw-post-root');
      if (root) {
        ro.observe(root);
      } else if (document.body) {
        var observedTarget = document.getElementById('root') || document.body.firstElementChild || document.body;
        ro.observe(observedTarget);
      }
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
      var mo = new MutationObserver(function() {
        wrapTables();
        neutralizeFullHeightWrappers();
        scheduleDarkContrastFix();
        postHeight();
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }

    setTimeout(postHeight, 150);
    setTimeout(postHeight, 500);
    setTimeout(postHeight, 1200);
    setTimeout(postHeight, 2200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('load', function() {
    wrapTables();
    neutralizeFullHeightWrappers();
    postHeight();
  });

  window.addEventListener('resize', function() {
    var currentWidth = window.innerWidth;
    if (Math.abs(currentWidth - lastSentWidth) > 6) {
      lastSentWidth = currentWidth;
      postHeight();
    }
  });

  window.addEventListener('message', function(ev) {
    if (!ev || !ev.data) return;
    if (ev.data.type === 'swadhyay-theme-sync') {
      var t = ev.data.theme || 'light';
      if (document.documentElement) document.documentElement.setAttribute('data-theme', t);
      if (document.body) document.body.setAttribute('data-theme', t);
      scheduleDarkContrastFix();
    }
  });

  function parseCssRgb(str) {
    if (!str || str === 'transparent') return null;
    var m = str.match(/rgba?\\(\\s*([\\d.]+)\\s*[,\\s]\\s*([\\d.]+)\\s*[,\\s]\\s*([\\d.]+)(?:\\s*[,\\/]\\s*([\\d.]+%?))?\\s*\\)/i);
    if (m) {
      var a = 1;
      if (m[4] !== undefined) {
        a = m[4].indexOf('%') !== -1 ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      }
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: a };
    }
    var s = str.match(/color\\(\\s*srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+%?))?\\s*\\)/i);
    if (s) {
      var sa = 1;
      if (s[4] !== undefined) {
        sa = s[4].indexOf('%') !== -1 ? parseFloat(s[4]) / 100 : parseFloat(s[4]);
      }
      return {
        r: Math.round(Number(s[1]) * 255),
        g: Math.round(Number(s[2]) * 255),
        b: Math.round(Number(s[3]) * 255),
        a: sa
      };
    }
    return null;
  }

  function rgbLum(c) {
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  }

  function getEffectiveBgLum(el) {
    var cur = el;
    while (cur && cur.nodeType === 1) {
      var cs = window.getComputedStyle(cur);
      var bg = parseCssRgb(cs.backgroundColor);
      if (bg && bg.a > 0.35) return rgbLum(bg);
      cur = cur.parentElement;
    }
    return 0.08;
  }

  var contrastTimer = null;
  function scheduleDarkContrastFix() {
    if (contrastTimer) cancelAnimationFrame(contrastTimer);
    if (typeof requestAnimationFrame === 'function') {
      contrastTimer = requestAnimationFrame(applyDarkContrastFix);
    } else {
      applyDarkContrastFix();
    }
  }

  function isLightGradient(bgImg) {
    if (!bgImg || bgImg === 'none' || bgImg.indexOf('gradient') === -1) return false;
    var matches = bgImg.match(/rgba?\\(\\s*[\\d.]+\\s*[,\\s]\\s*[\\d.]+\\s*[,\\s]\\s*[\\d.]+(?:\\s*[,\\/]\\s*[\\d.]+%?)?\\s*\\)/gi);
    if (!matches || matches.length === 0) return false;
    var lightCount = 0;
    for (var g = 0; g < matches.length; g++) {
      var c = parseCssRgb(matches[g]);
      if (c && rgbLum(c) > 0.72 && (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) < 65) {
        lightCount++;
      }
    }
    return lightCount === matches.length;
  }

  function applyDarkContrastFix() {
    try {
      if (!document.body) return;
      var theme = (document.documentElement && document.documentElement.getAttribute('data-theme')) || 'light';
      var all = document.body.querySelectorAll('*');
      if (theme !== 'dark') {
        for (var r = 0; r < all.length; r++) {
          var rel = all[r];
          if (!rel.hasAttribute('data-sw-dark-fixed')) continue;
          var obg = rel.getAttribute('data-sw-orig-bg') || '';
          var obgi = rel.getAttribute('data-sw-orig-bgi') || '';
          var ocol = rel.getAttribute('data-sw-orig-col') || '';
          var obdr = rel.getAttribute('data-sw-orig-bdr') || '';
          if (obg) rel.style.backgroundColor = obg; else rel.style.removeProperty('background-color');
          if (obgi) rel.style.backgroundImage = obgi; else rel.style.removeProperty('background-image');
          if (ocol) rel.style.color = ocol; else rel.style.removeProperty('color');
          rel.style.removeProperty('-webkit-text-fill-color');
          if (obdr) rel.style.borderColor = obdr; else rel.style.removeProperty('border-color');
          rel.removeAttribute('data-sw-dark-fixed');
        }
        return;
      }

      var allList = [document.body];
      for (var q = 0; q < all.length; q++) allList.push(all[q]);
      for (var i = 0; i < allList.length; i++) {
        var el = allList[i];
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'PATH' || tag === 'IMG' || tag === 'VIDEO' || tag === 'IFRAME' || tag === 'CANVAS') continue;
        var cs = window.getComputedStyle(el);
        var isFormControl = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

        if (!el.hasAttribute('data-sw-dark-fixed')) {
          el.setAttribute('data-sw-orig-bg', el.style.backgroundColor || '');
          el.setAttribute('data-sw-orig-bgi', el.style.backgroundImage || '');
          el.setAttribute('data-sw-orig-col', el.style.color || '');
          el.setAttribute('data-sw-orig-bdr', el.style.borderColor || '');
        }

        if (isFormControl) {
          el.style.setProperty('background-color', '#1e293b', 'important');
          el.style.setProperty('color', '#f8fafc', 'important');
          el.style.setProperty('-webkit-text-fill-color', '#f8fafc', 'important');
          el.style.setProperty('border-color', '#475569', 'important');
          el.style.setProperty('opacity', '1', 'important');
          el.setAttribute('data-sw-dark-fixed', '1');
          continue;
        }

        if (isLightGradient(cs.backgroundImage)) {
          el.style.setProperty('background-image', 'none', 'important');
          el.style.setProperty('background-color', el === document.body ? '#141820' : 'rgba(30, 41, 59, 0.9)', 'important');
          el.setAttribute('data-sw-dark-fixed', '1');
        }

        var bg = parseCssRgb(cs.backgroundColor);
        if (bg && bg.a > 0.45) {
          var bgLum = rgbLum(bg);
          var spread = Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b);
          if (bgLum > 0.68 && (spread < 65 || bgLum > 0.82)) {
            el.style.setProperty('background-color', el === document.body ? '#141820' : 'rgba(30, 41, 59, 0.9)', 'important');
            el.setAttribute('data-sw-dark-fixed', '1');
            var bdr = parseCssRgb(cs.borderTopColor);
            if (bdr && bdr.a > 0.2 && rgbLum(bdr) > 0.68) {
              el.style.setProperty('border-color', 'rgba(148, 163, 184, 0.28)', 'important');
            }
          }
        }

        var fg = parseCssRgb(cs.color);
        if (fg && fg.a > 0.2) {
          var fgLum = rgbLum(fg);
          var effBgLum = getEffectiveBgLum(el);
          if (fgLum < 0.55 && effBgLum < 0.58) {
            var nextFg = tag === 'A' ? '#93c5fd' : (fgLum < 0.3 ? '#f8fafc' : '#e2e8f0');
            el.style.setProperty('color', nextFg, 'important');
            el.setAttribute('data-sw-dark-fixed', '1');
          } else if (fgLum > 0.65 && effBgLum > 0.62) {
            el.style.setProperty('color', '#0f172a', 'important');
            el.setAttribute('data-sw-dark-fixed', '1');
          }
        }
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleDarkContrastFix);
  } else {
    scheduleDarkContrastFix();
  }
  window.addEventListener('load', scheduleDarkContrastFix);

  function getCaretContext(clientX, clientY) {
    if (typeof clientX !== 'number' || typeof clientY !== 'number') {
      return { clickedWord: '', snippetText: '' };
    }
    try {
      var textNode = null;
      var offset = 0;
      if (typeof document.caretPositionFromPoint === 'function') {
        var pos = document.caretPositionFromPoint(clientX, clientY);
        if (pos && pos.offsetNode && pos.offsetNode.nodeType === 3) {
          textNode = pos.offsetNode;
          offset = pos.offset || 0;
        }
      } else if (typeof document.caretRangeFromPoint === 'function') {
        var range = document.caretRangeFromPoint(clientX, clientY);
        if (range && range.startContainer && range.startContainer.nodeType === 3) {
          textNode = range.startContainer;
          offset = range.startOffset || 0;
        }
      }
      if (!textNode) return { clickedWord: '', snippetText: '' };
      var raw = textNode.textContent || '';
      if (!raw.trim()) return { clickedWord: '', snippetText: '' };
      var start = offset;
      var end = offset;
      while (start > 0 && !/\\s/.test(raw[start - 1])) start -= 1;
      while (end < raw.length && !/\\s/.test(raw[end])) end += 1;
      var clickedWord = raw.slice(start, end).trim();
      var snipStart = Math.max(0, start - 20);
      var snipEnd = Math.min(raw.length, end + 60);
      var snippetText = raw.slice(snipStart, snipEnd).trim();
      return { clickedWord: clickedWord, snippetText: snippetText };
    } catch (_) {
      return { clickedWord: '', snippetText: '' };
    }
  }

  var lastIframeDoubleTrigger = 0;
  function emitTtsDoubleTap(target, clientX, clientY) {
    try {
      if (!target) return;
      if (target.closest && target.closest('button, a, input, textarea, select')) return;
      var now = Date.now();
      if (now - lastIframeDoubleTrigger < 450) return;
      lastIframeDoubleTrigger = now;

      var blockEl = (target.closest && target.closest('h1, h2, h3, h4, h5, h6, p, li, blockquote, td, th')) || target;
      var blockText = (blockEl && blockEl.textContent ? blockEl.textContent : '').replace(/\\s+/g, ' ').trim();
      var selectedWord = '';
      try {
        selectedWord = (window.getSelection ? window.getSelection().toString() : '').trim();
      } catch (_) {}
      var caret = getCaretContext(clientX, clientY);
      window.parent.postMessage({
        type: 'swadhyay-tts-double-tap',
        frameId: FRAME_ID,
        blockText: blockText,
        clickedWord: selectedWord || caret.clickedWord,
        snippetText: caret.snippetText
      }, '*');
    } catch (_) {}
  }

  document.addEventListener('dblclick', function(e) {
    emitTtsDoubleTap(e.target, e.clientX, e.clientY);
  });

  var tStartX = 0, tStartY = 0, tMoved = false, tLastTime = 0, tLastX = 0, tLastY = 0;
  document.addEventListener('touchstart', function(e) {
    if (!e.touches || e.touches.length !== 1) { tMoved = true; return; }
    tStartX = e.touches[0].clientX;
    tStartY = e.touches[0].clientY;
    tMoved = false;
  }, { passive: true });

  document.addEventListener('touchmove', function(e) {
    if (!e.touches || e.touches.length !== 1) { tMoved = true; return; }
    if (Math.abs(e.touches[0].clientX - tStartX) > 16 || Math.abs(e.touches[0].clientY - tStartY) > 16) {
      tMoved = true;
    }
  }, { passive: true });

  document.addEventListener('touchend', function(e) {
    if (tMoved || !e.changedTouches || e.changedTouches.length !== 1) return;
    if (e.touches && e.touches.length > 0) return;
    var touch = e.changedTouches[0];
    var now = Date.now();
    var dist = Math.hypot(touch.clientX - tLastX, touch.clientY - tLastY);
    if (tLastTime > 0 && now - tLastTime <= 360 && dist <= 32) {
      tLastTime = 0;
      emitTtsDoubleTap(e.target, touch.clientX, touch.clientY);
    } else {
      tLastTime = now;
      tLastX = touch.clientX;
      tLastY = touch.clientY;
    }
  }, { passive: true });
})();
</script>`
}

const ANTI_EXPAND_GUARD_STYLE = `<style id="sw-anti-expand-guard">
  html, body {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow-x: hidden !important;
    overflow-y: visible !important;
  }
  #root, #app, #__next, .app, [class*="min-h-screen"], [class*="h-screen"], [style*="100vh"], [style*="min-height: 100vh"], [style*="min-height:100vh"] {
    min-height: 0 !important;
    height: auto !important;
  }
  html[data-theme="dark"],
  html[data-theme="dark"] body {
    background-color: transparent !important;
    color: #e8edf5;
  }
  html[data-theme="dark"] body input,
  html[data-theme="dark"] body select,
  html[data-theme="dark"] body textarea {
    background-color: #1e293b !important;
    color: #f8fafc !important;
    -webkit-text-fill-color: #f8fafc !important;
    border-color: #475569 !important;
    opacity: 1 !important;
  }
  html[data-theme="dark"] body select option {
    background-color: #1e293b !important;
    color: #f8fafc !important;
  }
</style>`

const SAFE_STORAGE_SHIM_SCRIPT = `<script>
(function() {
  function makeMemStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[String(k)]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { var keys = Object.keys(store); return keys[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function(prop) {
    try {
      var s = window[prop];
      s.setItem('__sw_test__', '1');
      s.removeItem('__sw_test__');
    } catch (e) {
      try {
        Object.defineProperty(window, prop, {
          configurable: true,
          value: makeMemStorage()
        });
      } catch (_) {}
    }
  });
})();
</script>`

function buildSandboxedSrcDoc({ html, customCss, frameId, theme = 'light' }) {
  const { html: processedHtml, hasMath } = renderMathSafelyOutsideCode(html)
  const katexLink = hasMath
    ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous" />'
    : ''
  const autoResizeScript = buildAutoResizeScript(frameId)
  const safeCustomCss = String(customCss || '').trim()
  const baseStyleTag = `<style id="sw-base-post-css">${BASE_POST_CSS}</style>`
  const customStyleTag = safeCustomCss
    ? `<style id="sw-custom-post-css">${safeCustomCss}</style>`
    : ''

  // If the admin pasted a complete HTML document (<!DOCTYPE html> / <html> / <body>),
  // preserve its structure while injecting storage shim, base styles, custom CSS, and auto-resize script.
  if (/<html[\s>]/i.test(processedHtml) || /<body[\s>]/i.test(processedHtml)) {
    let doc = processedHtml
    if (/<html\b/i.test(doc)) {
      if (/data-theme\s*=/i.test(doc)) {
        doc = doc.replace(/data-theme\s*=\s*["'][^"']*["']/i, `data-theme="${theme}"`)
      } else {
        doc = doc.replace(/<html([^>]*)>/i, `<html$1 data-theme="${theme}">`)
      }
    }
    if (/<body\b/i.test(doc)) {
      if (/data-theme\s*=/i.test(doc)) {
        doc = doc.replace(/data-theme\s*=\s*["'][^"']*["']/i, `data-theme="${theme}"`)
      } else {
        doc = doc.replace(/<body([^>]*)>/i, `<body$1 data-theme="${theme}">`)
      }
    }
    const headInject = `${SAFE_STORAGE_SHIM_SCRIPT}\n<base target="_blank" />\n${katexLink}\n${baseStyleTag}`
    if (/<head[\s>]/i.test(doc)) {
      doc = doc.replace(/<head([^>]*)>/i, `<head$1>\n${headInject}`)
    } else if (/<html[\s>]/i.test(doc)) {
      doc = doc.replace(/<html([^>]*)>/i, `<html$1>\n<head>${headInject}</head>`)
    }
    if (customStyleTag) {
      if (/<\/head>/i.test(doc)) {
        doc = doc.replace(/<\/head>/i, `${customStyleTag}\n${ANTI_EXPAND_GUARD_STYLE}\n</head>`)
      } else if (/<body[^>]*>/i.test(doc)) {
        doc = doc.replace(/<body([^>]*)>/i, `<head>${customStyleTag}\n${ANTI_EXPAND_GUARD_STYLE}</head>\n<body$1>`)
      } else {
        doc = `${customStyleTag}\n${ANTI_EXPAND_GUARD_STYLE}\n${doc}`
      }
    } else {
      if (/<\/head>/i.test(doc)) {
        doc = doc.replace(/<\/head>/i, `${ANTI_EXPAND_GUARD_STYLE}\n</head>`)
      } else if (/<body[^>]*>/i.test(doc)) {
        doc = doc.replace(/<body([^>]*)>/i, `<head>${ANTI_EXPAND_GUARD_STYLE}</head>\n<body$1>`)
      } else {
        doc = `${ANTI_EXPAND_GUARD_STYLE}\n${doc}`
      }
    }
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${autoResizeScript}\n</body>`)
    } else {
      doc = `${doc}\n${autoResizeScript}`
    }
    return doc
  }

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${SAFE_STORAGE_SHIM_SCRIPT}
  <base target="_blank" />
  ${katexLink}
  ${baseStyleTag}
  ${customStyleTag}
  ${ANTI_EXPAND_GUARD_STYLE}
</head>
<body data-theme="${theme}">
  <div id="sw-post-root" class="sw-post-root">${processedHtml}</div>
  ${autoResizeScript}
</body>
</html>`
}

function parseHostCssRgb(str) {
  if (!str || str === 'transparent') return null
  const m = str.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i)
  if (m) {
    const a = m[4] !== undefined ? (m[4].includes('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])) : 1
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a }
  }
  const s = str.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i)
  if (s) {
    const sa = s[4] !== undefined ? (s[4].includes('%') ? parseFloat(s[4]) / 100 : parseFloat(s[4])) : 1
    return { r: Math.round(Number(s[1]) * 255), g: Math.round(Number(s[2]) * 255), b: Math.round(Number(s[3]) * 255), a: sa }
  }
  return null
}

function hostRgbLum(c) {
  return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255
}

function applyProseDarkContrast(root, theme) {
  if (!root) return
  const all = root.querySelectorAll('*')
  if (theme !== 'dark') {
    for (const rel of all) {
      if (!rel.hasAttribute('data-sw-dark-fixed')) continue
      const obg = rel.getAttribute('data-sw-orig-bg') || ''
      const ocol = rel.getAttribute('data-sw-orig-col') || ''
      const obdr = rel.getAttribute('data-sw-orig-bdr') || ''
      if (obg) rel.style.backgroundColor = obg; else rel.style.removeProperty('background-color')
      if (ocol) rel.style.color = ocol; else rel.style.removeProperty('color')
      if (obdr) rel.style.borderColor = obdr; else rel.style.removeProperty('border-color')
      rel.removeAttribute('data-sw-dark-fixed')
    }
    return
  }

  const getEffBgLum = (el) => {
    let cur = el
    while (cur && cur.nodeType === 1) {
      const bg = parseHostCssRgb(window.getComputedStyle(cur).backgroundColor)
      if (bg && bg.a > 0.35) return hostRgbLum(bg)
      cur = cur.parentElement
    }
    return 0.08
  }

  for (const el of all) {
    const tag = el.tagName
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'PATH' || tag === 'IMG' || tag === 'VIDEO' || tag === 'IFRAME') continue
    const cs = window.getComputedStyle(el)
    if (!el.hasAttribute('data-sw-dark-fixed')) {
      el.setAttribute('data-sw-orig-bg', el.style.backgroundColor || '')
      el.setAttribute('data-sw-orig-col', el.style.color || '')
      el.setAttribute('data-sw-orig-bdr', el.style.borderColor || '')
    }
    const bg = parseHostCssRgb(cs.backgroundColor)
    if (bg && bg.a > 0.45) {
      const bgLum = hostRgbLum(bg)
      const spread = Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b)
      if (bgLum > 0.68 && (spread < 65 || bgLum > 0.82)) {
        el.style.setProperty('background-color', 'rgba(30, 41, 59, 0.85)', 'important')
        el.setAttribute('data-sw-dark-fixed', '1')
        const bdr = parseHostCssRgb(cs.borderTopColor)
        if (bdr && bdr.a > 0.2 && hostRgbLum(bdr) > 0.68) {
          el.style.setProperty('border-color', 'rgba(148, 163, 184, 0.28)', 'important')
        }
      }
    }
    const fg = parseHostCssRgb(cs.color)
    if (fg && fg.a > 0.2) {
      const fgLum = hostRgbLum(fg)
      const effBgLum = getEffBgLum(el)
      if (fgLum < 0.55 && effBgLum < 0.58) {
        const nextFg = tag === 'A' ? '#93c5fd' : (fgLum < 0.3 ? '#f8fafc' : '#e2e8f0')
        el.style.setProperty('color', nextFg, 'important')
        el.setAttribute('data-sw-dark-fixed', '1')
      } else if (fgLum > 0.65 && effBgLum > 0.62) {
        el.style.setProperty('color', '#0f172a', 'important')
        el.setAttribute('data-sw-dark-fixed', '1')
      }
    }
  }
}

export default function UniversalPostRenderer({
  html = '',
  customCss = '',
  interactiveTool = false,
  title = 'Post content',
  minHeight = 140,
  className = '',
  theme: themeProp = '',
}) {
  const reactId = useId()
  const frameId = `sw-frame-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const iframeRef = useRef(null)
  const proseRef = useRef(null)
  const [height, setHeight] = useState(minHeight)
  const [frameReady, setFrameReady] = useState(false)

  const [activeTheme, setActiveTheme] = useState(() => {
    if (themeProp) return themeProp
    if (typeof document !== 'undefined') {
      return document.documentElement.dataset.theme || 'light'
    }
    return 'light'
  })

  useEffect(() => {
    if (themeProp) {
      setActiveTheme(themeProp)
      return
    }
    if (typeof document === 'undefined') return

    const updateFromDom = () => {
      const domTheme = document.documentElement.dataset.theme || 'light'
      setActiveTheme(domTheme)
    }
    updateFromDom()

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'data-theme') {
          updateFromDom()
          break
        }
      }
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [themeProp])

  const useIframe = useMemo(
    () => postNeedsUniversalFrame(html, customCss, interactiveTool),
    [html, customCss, interactiveTool],
  )

  const simpleHtml = useMemo(
    () => (useIframe ? '' : renderMathInHtml(html || '')),
    [useIframe, html],
  )

  const srcDoc = useMemo(
    () => (useIframe ? buildSandboxedSrcDoc({ html, customCss, frameId, theme: activeTheme }) : ''),
    [useIframe, html, customCss, frameId, activeTheme],
  )

  useEffect(() => {
    if (!useIframe) return
    const iframeEl = iframeRef.current
    if (iframeEl && iframeEl.contentWindow) {
      try {
        iframeEl.contentWindow.postMessage({ type: 'swadhyay-theme-sync', theme: activeTheme }, '*')
      } catch (_) {}
    }
  }, [useIframe, activeTheme])

  useEffect(() => {
    if (!useIframe) return undefined
    let lastTime = 0
    let rapidCount = 0

    function handleMessage(event) {
      const data = event?.data
      if (!data || data.frameId !== frameId) return
      if (data.type === 'swadhyay-tts-double-tap') {
        if (iframeRef.current) {
          iframeRef.current.dispatchEvent(
            new CustomEvent('swadhyay_tts_double_tap', {
              bubbles: true,
              detail: {
                blockText: data.blockText || '',
                clickedWord: data.clickedWord || '',
                snippetText: data.snippetText || '',
              },
            }),
          )
        }
        return
      }
      if (data.type !== 'swadhyay-post-height') return
      const nextHeight = Number(data.height)
      if (!Number.isFinite(nextHeight) || nextHeight <= 0) return

      const now = Date.now()
      if (now - lastTime < 350) {
        rapidCount++
        if (rapidCount > 20) {
          // Circuit breaker: Freeze height to permanently prevent runaway loops across any post
          return
        }
      } else {
        rapidCount = 0
      }
      lastTime = now

      setHeight((prev) => {
        const target = Math.max(minHeight, Math.ceil(nextHeight))
        if (Math.abs(prev - target) <= 4) return prev
        return target
      })
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [useIframe, frameId, minHeight])

  useEffect(() => {
    if (!useIframe) return undefined
    setFrameReady(false)
    const fallbackTimer = setTimeout(() => setFrameReady(true), 450)
    return () => clearTimeout(fallbackTimer)
  }, [useIframe, srcDoc])

  const handleIframeLoad = () => {
    try {
      iframeRef.current?.contentWindow?.postMessage({ type: 'swadhyay-theme-sync', theme: activeTheme }, '*')
    } catch (_) {}
    setFrameReady(true)
  }

  useEffect(() => {
    if (useIframe) return undefined
    applyProseDarkContrast(proseRef.current, activeTheme)
    return adjustNarrowFloatedImages(proseRef.current)
  }, [useIframe, simpleHtml, activeTheme])

  if (!useIframe) {
    return (
      <div
        ref={proseRef}
        className={`article-prose ${className}`.trim()}
        dangerouslySetInnerHTML={{ __html: simpleHtml }}
      />
    )
  }

  return (
    <div className={`universal-post-frame-wrap ${className}`.trim()}>
      <iframe
        ref={iframeRef}
        title={title}
        srcDoc={srcDoc}
        onLoad={handleIframeLoad}
        sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
        scrolling="no"
        style={{
          width: '100%',
          height: `${height}px`,
          border: 'none',
          display: 'block',
          background: 'transparent',
          overflow: 'hidden',
          opacity: frameReady ? 1 : 0,
          transition: 'opacity 0.18s ease',
        }}
      />
    </div>
  )
}
