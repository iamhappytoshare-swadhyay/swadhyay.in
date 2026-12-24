import katexMainUrl from 'katex/dist/fonts/KaTeX_Main-Regular.ttf?url'
import katexAmsUrl from 'katex/dist/fonts/KaTeX_AMS-Regular.ttf?url'
import katexMathUrl from 'katex/dist/fonts/KaTeX_Math-Italic.ttf?url'

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

const SYM_MAIN_CHARS = new Set([...'→←↑↓↔⇒⇐⇔↦⟶⟵⟷≡ΔΩ∈⊂⊃∪∩∅∀∃∠⊥∥'])
const SYM_AMS_CHARS = new Set([...'✓★∴∵'])
const SYM_MATH_CHARS = new Set([...'αβγδεζηθικλμνξρστυφχψω'])

function normalizeUnsupportedSymbols(str) {
  return String(str || '')
    .replace(/[➜➔➡➝➞]/g, '→')
    .replace(/[⬅]/g, '←')
    .replace(/[⬆]/g, '↑')
    .replace(/[⬇]/g, '↓')
    .replace(/[✔]/g, '✓')
    .replace(/[✘✗]/g, '×')
    .replace(/[☆]/g, '★')
}

function toPdfTextRuns(input, baseProps = {}) {
  const str = normalizeUnsupportedSymbols(input)
  if (!str) return ''
  const runs = []
  let buffer = ''
  let activeFont = null

  const flush = () => {
    if (!buffer) return
    if (activeFont) {
      runs.push({ ...baseProps, text: buffer, font: activeFont })
    } else if (Object.keys(baseProps).length > 0) {
      runs.push({ ...baseProps, text: buffer })
    } else {
      runs.push(buffer)
    }
    buffer = ''
  }

  for (const ch of str) {
    const targetFont = SYM_MAIN_CHARS.has(ch)
      ? 'SymMain'
      : SYM_AMS_CHARS.has(ch)
        ? 'SymAms'
        : SYM_MATH_CHARS.has(ch)
          ? 'SymMath'
          : null
    if (targetFont !== activeFont) {
      flush()
      activeFont = targetFont
    }
    buffer += ch
  }
  flush()

  if (runs.length === 1) return runs[0]
  return runs
}

export function sanitizePdfFilename(title, solved) {
  const raw = String(title || 'Practice Set')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const base = raw || 'Practice Set'
  return solved ? `${base} (Solved) - swadhyay.in.pdf` : `${base} - swadhyay.in.pdf`
}

function htmlToPlainText(input) {
  if (!input) return ''
  let str = String(input).replace(/\r\n?/g, '\n')
  str = str
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  if (typeof document !== 'undefined') {
    const txt = document.createElement('textarea')
    txt.innerHTML = str
    str = txt.value
  } else {
    str = str
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
  }
  return str
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

let cachedFontsPromise = null
let cachedCanvasFontReady = false

async function ensureCanvasPoppinsFont(fontBuffers) {
  if (cachedCanvasFontReady) return
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return
  try {
    const regFace = new FontFace('PoppinsPdf', fontBuffers.normal, { weight: 'normal' })
    const boldFace = new FontFace('PoppinsPdf', fontBuffers.bold, { weight: 'bold' })
    await Promise.all([regFace.load(), boldFace.load()])
    document.fonts.add(regFace)
    document.fonts.add(boldFace)
    cachedCanvasFontReady = true
  } catch {
    // Fallback to system sans-serif if FontFace fails
  }
}

async function loadPoppinsFontBuffers() {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      const [regResp, boldResp, symMainResp, symAmsResp, symMathResp] = await Promise.all([
        fetch('/fonts/Poppins-Regular.ttf'),
        fetch('/fonts/Poppins-Bold.ttf'),
        fetch(katexMainUrl),
        fetch(katexAmsUrl),
        fetch(katexMathUrl),
      ])
      if (!regResp.ok || !boldResp.ok) {
        throw new Error('PDF font files could not be loaded.')
      }
      const [regBuf, boldBuf, symMainBuf, symAmsBuf, symMathBuf] = await Promise.all([
        regResp.arrayBuffer(),
        boldResp.arrayBuffer(),
        symMainResp.ok ? symMainResp.arrayBuffer() : Promise.resolve(null),
        symAmsResp.ok ? symAmsResp.arrayBuffer() : Promise.resolve(null),
        symMathResp.ok ? symMathResp.arrayBuffer() : Promise.resolve(null),
      ])
      return {
        normal: new Uint8Array(regBuf),
        bold: new Uint8Array(boldBuf),
        symMain: symMainBuf ? new Uint8Array(symMainBuf) : null,
        symAms: symAmsBuf ? new Uint8Array(symAmsBuf) : null,
        symMath: symMathBuf ? new Uint8Array(symMathBuf) : null,
      }
    })().catch((err) => {
      cachedFontsPromise = null
      throw err
    })
  }
  return cachedFontsPromise
}

function resolveSocialLinks(siteSettings) {
  const links = Array.isArray(siteSettings?.socialLinks) ? siteSettings.socialLinks : []
  const findLink = (key) => {
    const found = links.find(
      (item) =>
        item &&
        (String(item.id || '').toLowerCase() === key ||
          String(item.label || '').toLowerCase().includes(key)),
    )
    const url = String(found?.url || '').trim()
    return /^https?:\/\//i.test(url) ? url : ''
  }
  return {
    telegramUrl: findLink('telegram') || 'https://t.me/swadhyaynotes',
    whatsappUrl: findLink('whatsapp') || 'https://chat.whatsapp.com/GmdwE8iOFwkKVVEg7MrntW',
    websiteUrl: 'https://www.swadhyay.in',
  }
}

const TELEGRAM_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24"><path fill="#ffffff" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 0 0-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/></svg>'

const WHATSAPP_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24"><path fill="#ffffff" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07s.76-2.18 1.04-2.48c.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.85 2.07.92 2.22.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.16 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.07.18-.2.76-.89.96-1.19.2-.3.4-.25.68-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.12.08.71-.16 1.39z"/></svg>'

const WEBSITE_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'

function buildHeaderNode(links) {
  const makeBox = (label, svg, fillColor, url) => ({
    fillColor,
    margin: [4, 2.5, 4, 2.5],
    link: url,
    stack: [
      {
        columns: [
          { width: '*', text: '' },
          { width: 13, svg, margin: [0, 1, 5, 0] },
          {
            width: 'auto',
            text: label,
            color: '#ffffff',
            bold: true,
            fontSize: 9.2,
            link: url,
          },
          { width: '*', text: '' },
        ],
      },
    ],
  })

  return {
    margin: [18, 2, 18, 0],
    table: {
      widths: ['*', '*', '*'],
      body: [
        [
          makeBox('Swadhyay Telegram', TELEGRAM_ICON_SVG, '#0284c7', links.telegramUrl),
          makeBox('Swadhyay WhatsApp', WHATSAPP_ICON_SVG, '#16a34a', links.whatsappUrl),
          makeBox('www.swadhyay.in', WEBSITE_ICON_SVG, '#4f46e5', links.websiteUrl),
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: () => 4,
      vLineColor: () => '#ffffff',
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 1,
      paddingBottom: () => 1,
    },
  }
}

export async function generatePracticeQuizPdfBlob({
  quiz,
  questions,
  solved = false,
  siteSettings = null,
}) {
  const [pdfMakeModule, fontBuffers] = await Promise.all([
    import('pdfmake/build/pdfmake').catch((err) => {
      const msg = String(err?.message || '')
      if (/dynamically imported module|Loading chunk|Importing a module script failed/i.test(msg)) {
        throw new Error(
          'वेबसाइट का नया अपडेट उपलब्ध है। कृपया पेज को एक बार Refresh (Ctrl+R / F5) करें और फिर से PDF डाउनलोड करें।',
        )
      }
      throw err
    }),
    loadPoppinsFontBuffers(),
  ])
  await ensureCanvasPoppinsFont(fontBuffers)
  const pdfMake = pdfMakeModule.default || pdfMakeModule

  pdfMake.fonts = {
    Poppins: {
      normal: fontBuffers.normal,
      bold: fontBuffers.bold,
      italics: fontBuffers.normal,
      bolditalics: fontBuffers.bold,
    },
    SymMain: {
      normal: fontBuffers.symMain || fontBuffers.normal,
      bold: fontBuffers.symMain || fontBuffers.normal,
      italics: fontBuffers.symMain || fontBuffers.normal,
      bolditalics: fontBuffers.symMain || fontBuffers.normal,
    },
    SymAms: {
      normal: fontBuffers.symAms || fontBuffers.normal,
      bold: fontBuffers.symAms || fontBuffers.normal,
      italics: fontBuffers.symAms || fontBuffers.normal,
      bolditalics: fontBuffers.symAms || fontBuffers.normal,
    },
    SymMath: {
      normal: fontBuffers.symMath || fontBuffers.normal,
      bold: fontBuffers.symMath || fontBuffers.normal,
      italics: fontBuffers.symMath || fontBuffers.normal,
      bolditalics: fontBuffers.symMath || fontBuffers.normal,
    },
  }

  const qList = Array.isArray(questions) ? questions : []
  const quizTitle = htmlToPlainText(quiz?.title || 'Practice Set') || 'Practice Set'
  const links = resolveSocialLinks(siteSettings)

  // ─── helpers for unsolved appendix ───────────────────────────────────────────

  /**
   * Build ONE bordered OMR column box for a slice of questions (no inner grid lines).
   * qSlice: array of { qNo (1-indexed), q (question object) }
   */
  function buildOmrColumnTable(qSlice) {
    const svgCache = {}
    const getRowSvg = (optCount) => {
      const count = Math.min(6, Math.max(4, Number(optCount || 4)))
      if (svgCache[count]) return svgCache[count]
      const step = count > 4 ? 19 : 23
      const vbWidth = Math.max(88, count * step + 4)
      const svgWidth = Math.min(100, Math.max(82, count * 20))
      const bubbleLetters = Array.from({ length: count }, (_, i) =>
        (OPTION_LETTERS[i] || String(i + 1)).toUpperCase(),
      )
      const circles = bubbleLetters
        .map((letter, i) => {
          const cx = 10 + i * step
          return (
            `<circle cx="${cx}" cy="6.2" r="5" fill="none" stroke="#7e22ce" stroke-width="0.85"/>` +
            `<text x="${cx}" y="8.6" text-anchor="middle" font-size="6.8" font-weight="bold" font-family="Poppins" fill="#7e22ce">${letter}</text>`
          )
        })
        .join('')
      svgCache[count] = {
        svg: `<svg width="${svgWidth}" height="11.6" viewBox="0 0 ${vbWidth} 12.4">${circles}</svg>`,
        width: svgWidth,
      }
      return svgCache[count]
    }

    const headerRow = [
      {
        text: 'Q.No.',
        fontSize: 7.2,
        bold: true,
        alignment: 'center',
        color: '#581c87',
        fillColor: '#e9d5ff',
        margin: [2, 2.5, 2, 2.5],
      },
      {
        text: 'ANSWER',
        fontSize: 7.2,
        bold: true,
        alignment: 'center',
        color: '#581c87',
        fillColor: '#e9d5ff',
        margin: [2, 2.5, 2, 2.5],
      },
    ]

    const dataRows = qSlice.map((entry, idx) => {
      const topPad = 1.4
      const botPad = 1.4
      const rowFill = idx % 2 === 1 ? '#f3e8ff' : '#ffffff'
      if (!entry) {
        return [
          { text: ' ', fontSize: 8, fillColor: rowFill, margin: [2, topPad, 2, botPad] },
          { text: ' ', fontSize: 8, fillColor: rowFill, margin: [2, topPad, 2, botPad] },
        ]
      }
      const optCount = Array.isArray(entry.q?.options)
        ? entry.q.options.filter((o) => String(o || '').trim() !== '').length
        : 4
      const rowBubble = getRowSvg(optCount)
      return [
        {
          text: String(entry.qNo),
          fontSize: 8.3,
          bold: true,
          alignment: 'center',
          color: '#6b21a8',
          fillColor: rowFill,
          margin: [2, topPad + 0.5, 2, botPad],
        },
        {
          svg: rowBubble.svg,
          width: rowBubble.width,
          alignment: 'center',
          fillColor: rowFill,
          margin: [2, topPad, 2, botPad],
        },
      ]
    })

    return {
      margin: [0, 0, 0, 0],
      table: {
        widths: [24, '*'],
        dontBreakRows: true,
        body: [headerRow, ...dataRows],
      },
      layout: {
        hLineWidth: (i, node) =>
          i === 0 || i === 1 || i === node.table.body.length ? 0.9 : 0,
        vLineWidth: () => 0.9,
        hLineColor: () => '#7e22ce',
        vLineColor: () => '#7e22ce',
        paddingLeft: () => 1,
        paddingRight: () => 1,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
    }
  }

  /** Build the OMR section(s) with 4-column layout; fits on current page if remainingH allows */
  function buildOmrPage(qList, quizTitle, initialRemainingH = 0, pageCapacity = 788) {
    // ── Title bar ──────────────────────────────────────────────────────────────
    const titleBar = {
      margin: [0, 0, 0, 5],
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              text: quizTitle,
              fontSize: 10.5,
              bold: true,
              color: '#ffffff',
              fillColor: '#6b21a8',
              margin: [8, 4, 8, 4],
            },
            {
              text: `OMR Answer Sheet  •  ${qList.length} प्रश्न`,
              fontSize: 8.8,
              bold: true,
              color: '#ffffff',
              fillColor: '#6b21a8',
              alignment: 'right',
              margin: [8, 5, 8, 4],
            },
          ],
        ],
      },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0 },
    }

    // ── Student info row ───────────────────────────────────────────────────────
    const studentInfo = {
      margin: [0, 0, 0, 5],
      table: {
        widths: ['*', '*', 'auto'],
        body: [
          [
            {
              stack: [
                { text: 'अभ्यर्थी का नाम / Name', fontSize: 7.2, color: '#6b21a8', bold: true },
                {
                  canvas: [{ type: 'line', x1: 0, y1: 5, x2: 150, y2: 5, lineWidth: 0.8, lineColor: '#581c87' }],
                  margin: [0, 0, 0, 1],
                },
              ],
              fillColor: '#faf5ff',
              margin: [6, 4, 6, 3],
            },
            {
              stack: [
                { text: 'रोल नंबर / Roll No.', fontSize: 7.2, color: '#6b21a8', bold: true },
                {
                  canvas: [{ type: 'line', x1: 0, y1: 5, x2: 150, y2: 5, lineWidth: 0.8, lineColor: '#581c87' }],
                  margin: [0, 0, 0, 1],
                },
              ],
              fillColor: '#faf5ff',
              margin: [6, 4, 6, 3],
            },
            {
              stack: [
                { text: 'दिनांक / Date', fontSize: 7.2, color: '#6b21a8', bold: true },
                {
                  canvas: [{ type: 'line', x1: 0, y1: 5, x2: 135, y2: 5, lineWidth: 0.8, lineColor: '#581c87' }],
                  margin: [0, 0, 0, 1],
                },
              ],
              fillColor: '#faf5ff',
              margin: [6, 4, 6, 3],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 1 : 0),
        vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 1 : 0),
        hLineColor: () => '#a855f7',
        vLineColor: () => '#a855f7',
      },
    }

    // ── Instruction line ───────────────────────────────────────────────────────
    const instruction = {
      text: 'निर्देश: प्रत्येक प्रश्न के सही विकल्प के गोले को काले/नीले बॉलपेन से पूरी तरह भरें।',
      fontSize: 7.5,
      color: '#7e22ce',
      bold: true,
      margin: [0, 0, 0, 5],
    }

    // ── Signature row (below bubbles) ──────────────────────────────────────────
    const signatureRow = {
      margin: [0, 36, 0, 2],
      columns: [
        {
          width: '*',
          stack: [
            {
              canvas: [{ type: 'line', x1: 0, y1: 0, x2: 140, y2: 0, lineWidth: 0.7, lineColor: '#6b21a8' }],
              margin: [0, 0, 0, 3],
            },
            { text: 'अभ्यर्थी के हस्ताक्षर', fontSize: 8.5, bold: true, color: '#581c87' },
          ],
        },
        {
          width: 'auto',
          stack: [
            {
              canvas: [{ type: 'line', x1: 0, y1: 0, x2: 140, y2: 0, lineWidth: 0.7, lineColor: '#6b21a8' }],
              margin: [0, 0, 0, 3],
            },
            { text: 'जाँचकर्ता के हस्ताक्षर', fontSize: 8.5, bold: true, color: '#581c87', alignment: 'right' },
          ],
        },
      ],
    }

    // ── 4-column OMR grid (up to 200 questions per page: 50 per column) ────────
    const MAX_PER_PAGE = 200
    const nodes = []
    const indexedAll = qList.map((q, idx) => ({ qNo: idx + 1, q }))
    let remainingH = initialRemainingH

    for (let pageStart = 0; pageStart < indexedAll.length; pageStart += MAX_PER_PAGE) {
      const pageChunk = indexedAll.slice(pageStart, pageStart + MAX_PER_PAGE)
      const perCol = Math.ceil(pageChunk.length / 4)
      const slices = [0, 1, 2, 3].map((c) => {
        const start = c * perCol
        const end = Math.min(start + perCol, pageChunk.length)
        return pageChunk.slice(start, end)
      })

      const maxRows = slices[0].length
      slices.forEach((sl) => {
        while (sl.length < maxRows) sl.push(null)
      })

      const colTables = slices.map((sl) => buildOmrColumnTable(sl))

      const fourColGrid = {
        margin: [0, 0, 0, 0],
        columns: [
          { width: '*', stack: [colTables[0]] },
          { width: 6, text: '' },
          { width: '*', stack: [colTables[1]] },
          { width: 6, text: '' },
          { width: '*', stack: [colTables[2]] },
          { width: 6, text: '' },
          { width: '*', stack: [colTables[3]] },
        ],
        columnGap: 0,
      }

      const isFirstChunk = pageStart === 0
      const isLastChunk = pageStart + MAX_PER_PAGE >= indexedAll.length
      const estHeight =
        (isFirstChunk ? 75 : 0) +
        (15 + maxRows * 14.4 + 4) +
        (isLastChunk ? 56 : 0)

      const fitsOnCurrentPage = isFirstChunk && remainingH >= estHeight + 14
      const stackItems = isFirstChunk
        ? [titleBar, studentInfo, instruction, fourColGrid]
        : [fourColGrid]
      if (isLastChunk) {
        stackItems.push(signatureRow)
      }

      nodes.push({
        ...(fitsOnCurrentPage ? {} : { pageBreak: 'before' }),
        margin: [0, fitsOnCurrentPage ? 12 : 0, 0, 0],
        stack: stackItems,
      })

      if (fitsOnCurrentPage) {
        remainingH = Math.max(0, remainingH - (estHeight + 12))
      } else {
        remainingH = Math.max(0, pageCapacity - estHeight)
      }
    }

    return { nodes, remainingH }
  }

  /** Build the Answer Key section (multi-column table); fits on current page if remainingH allows */
  function buildAnswerKeyPage(qList, remainingH = 0) {
    const COLS = 5 // number of columns in the answer key table
    const headerRow = []
    const dataRows = []

    // Build multi-column header
    for (let c = 0; c < COLS; c++) {
      headerRow.push(
        { text: 'Q.No', fontSize: 8, bold: true, alignment: 'center', color: '#ffffff', fillColor: '#4f46e5', margin: [2, 3, 2, 3] },
        { text: 'Ans', fontSize: 8, bold: true, alignment: 'center', color: '#ffffff', fillColor: '#4f46e5', margin: [2, 3, 2, 3] },
      )
    }

    // Fill data rows — iterate questions in column-major order so that
    // Q1-Qn fill left-to-right across each row
    const totalQ = qList.length
    const rowCount = Math.ceil(totalQ / COLS)
    for (let r = 0; r < rowCount; r++) {
      const row = []
      for (let c = 0; c < COLS; c++) {
        const qIdx = r * COLS + c
        if (qIdx < totalQ) {
          const q = qList[qIdx]
          const correctIdx = Number(q.correctOption ?? q.correctOptionIndex ?? q.correctAnswerIndex ?? 0)
          const letter = OPTION_LETTERS[correctIdx] || String(correctIdx + 1)
          const bg = r % 2 === 0 ? '#f5f3ff' : '#ffffff'
          row.push(
            { text: String(qIdx + 1), fontSize: 8.5, alignment: 'center', bold: true, color: '#1e1b4b', fillColor: bg, margin: [2, 2, 2, 2] },
            { text: `(${letter})`, fontSize: 8.5, alignment: 'center', bold: true, color: '#065f46', fillColor: bg, margin: [2, 2, 2, 2] },
          )
        } else {
          row.push({ text: '', fillColor: '#f9fafb' }, { text: '', fillColor: '#f9fafb' })
        }
      }
      dataRows.push(row)
    }

    const colWidths = Array(COLS * 2).fill('*')
    const estHeight = 60 + rowCount * 19.5
    const fitsOnCurrentPage = remainingH >= estHeight + 14

    return [
      {
        ...(fitsOnCurrentPage ? {} : { pageBreak: 'before' }),
        margin: [0, fitsOnCurrentPage ? 14 : 0, 0, 6],
        table: {
          widths: ['*', 'auto'],
          body: [
            [
              { text: 'उत्तर कुंजी — Answer Key', fontSize: 12, bold: true, color: '#ffffff', fillColor: '#4f46e5', margin: [8, 5, 8, 5] },
              { text: quizTitle, fontSize: 9, bold: true, color: '#c7d2fe', fillColor: '#4f46e5', alignment: 'right', margin: [8, 7, 8, 5] },
            ],
          ],
        },
        layout: { hLineWidth: () => 0, vLineWidth: () => 0 },
      },
      {
        margin: [0, 0, 0, 0],
        table: {
          widths: colWidths,
          body: [headerRow, ...dataRows],
        },
        layout: {
          hLineWidth: (i) => (i === 0 || i === 1 ? 1 : 0.4),
          vLineWidth: () => 0.6,
          hLineColor: (i) => (i === 0 || i === 1 ? '#6366f1' : '#e5e7eb'),
          vLineColor: () => '#d1d5db',
          paddingLeft: () => 2,
          paddingRight: () => 2,
          paddingTop: () => 1.5,
          paddingBottom: () => 1.5,
        },
      },
    ]
  }

  function cleanExplanationText(raw) {
  const text = raw ? htmlToPlainText(raw) : ''
  if (!text) return ''
  const normalized = text.trim().replace(/[.।]+$/, '').trim().toLowerCase()
  if (
    normalized === 'व्याख्या उपलब्ध नहीं है' ||
    normalized === 'explanation not available'
  ) {
    return ''
  }
  return text
}

/** Build the Explanations page */
  function buildExplanationsPage(qList) {
    const items = []

    // Page heading
    items.push({
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*'],
        body: [
          [
            {
              text: 'व्याख्या — Explanations',
              fontSize: 12,
              bold: true,
              color: '#ffffff',
              fillColor: '#b45309',
              margin: [8, 5, 8, 5],
            },
          ],
        ],
      },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0 },
    })

    qList.forEach((q, idx) => {
      const correctIdx = Number(q.correctOption ?? q.correctOptionIndex ?? q.correctAnswerIndex ?? 0)
      const options = Array.isArray(q.options) ? q.options : []
      const correctLetter = OPTION_LETTERS[correctIdx] || String(correctIdx + 1)
      const correctText = htmlToPlainText(options[correctIdx] !== undefined ? options[correctIdx] : '')
      const qText = htmlToPlainText(q.questionText || q.question || '')
      const expText = cleanExplanationText(q.explanation)

      const boxStack = [
        {
          text: [
            { text: `Q${idx + 1}. `, color: '#4f46e5', bold: true, fontSize: 9.8 },
            { text: qText, color: '#0f172a', bold: true, fontSize: 9.8 },
          ],
          alignment: 'justify',
          lineHeight: 1.14,
          margin: [0, 0, 0, 3],
        },
        {
          text: [
            { text: 'सही उत्तर: ', bold: true, color: '#065f46', fontSize: 9.2 },
            { text: `(${correctLetter}) ${correctText}`, color: '#065f46', fontSize: 9.2 },
          ],
          lineHeight: 1.14,
          margin: [0, 0, 0, expText ? 3 : 0],
        },
      ]

      if (expText) {
        boxStack.push({
          text: [
            { text: 'व्याख्या: ', bold: true, color: '#92400e', fontSize: 9.2 },
            { text: expText, color: '#334155', fontSize: 9.2 },
          ],
          alignment: 'justify',
          lineHeight: 1.14,
        })
      }

      items.push({
        margin: [0, 0, 0, 5],
        table: {
          widths: ['*'],
          body: [[{ stack: boxStack, fillColor: '#fffbeb', margin: [7, 5, 7, 5] }]],
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 2.5 : 0),
          hLineColor: () => '#fde68a',
          vLineColor: (i) => (i === 0 ? '#d97706' : '#fde68a'),
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
      })
    })

    return [{ text: '', pageBreak: 'before' }, ...items]
  }

  // ─────────────────────────────────────────────────────────────────────────────

  const content = [
    {
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              text: quizTitle,
              fontSize: 13,
              bold: true,
              color: '#1e1b4b',
              fillColor: '#eef2ff',
              margin: [8, 6, 8, 6],
            },
            {
              text: `${solved ? 'Solved PDF' : 'Unsolved PDF'} • ${qList.length} प्रश्न`,
              fontSize: 9.5,
              bold: true,
              color: '#3730a3',
              fillColor: '#eef2ff',
              alignment: 'right',
              margin: [8, 8, 8, 6],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: (i) => (i === 0 ? 3 : 0),
        vLineColor: () => '#4f46e5',
      },
    },
  ]

  function splitTextIntoWrappedLines(text, fontSize, maxWidthPt, bold = false) {
    const str = String(text || '')
    if (!str) return []
    const safeWidthPx = (maxWidthPt * 0.94) * (96 / 72)
    let ctx = null
    if (typeof document !== 'undefined') {
      if (!splitTextIntoWrappedLines._ctx) {
        const canvas = document.createElement('canvas')
        splitTextIntoWrappedLines._ctx = canvas.getContext('2d')
      }
      ctx = splitTextIntoWrappedLines._ctx
    }
    if (ctx) {
      const fontPx = fontSize * (96 / 72)
      const fontFamily = cachedCanvasFontReady ? 'PoppinsPdf, sans-serif' : 'Poppins, sans-serif'
      ctx.font = `${bold ? 'bold ' : ''}${fontPx}px ${fontFamily}`
      const allLines = []
      const paragraphs = str.split('\n')
      for (const para of paragraphs) {
        if (!para.trim()) {
          allLines.push(' ')
          continue
        }
        const words = para.split(/\s+/)
        let currentLine = ''
        for (const word of words) {
          const candidate = currentLine ? `${currentLine} ${word}` : word
          if (ctx.measureText(candidate).width <= safeWidthPx) {
            currentLine = candidate
          } else {
            if (currentLine) allLines.push(currentLine)
            currentLine = word
          }
        }
        if (currentLine) allLines.push(currentLine)
      }
      return allLines.length > 0 ? allLines : ['']
    }
    const charsPerLine = Math.max(20, Math.floor((maxWidthPt * 0.94) / (fontSize * 0.52)))
    const out = []
    str.split('\n').forEach((p) => {
      if (!p) {
        out.push(' ')
        return
      }
      for (let i = 0; i < p.length; i += charsPerLine) {
        out.push(p.slice(i, i + charsPerLine))
      }
    })
    return out
  }

  function measureWrappedLineCount(text, fontSize, maxWidthPt, bold = false) {
    return splitTextIntoWrappedLines(text, fontSize, maxWidthPt, bold).length
  }

  function buildQuestionBlocks(q, idx) {
    const qText = htmlToPlainText(q.questionText || q.question || '')
    const options = Array.isArray(q.options) ? q.options : []
    const correctIdx = Number(q.correctOption ?? q.correctOptionIndex ?? q.correctAnswerIndex ?? 0)
    // A4 (595.28) - margins (36) - middle gap (10) = 549.28 / 2 = 274.64pt
    const COL_WIDTH_PT = 274.64
    // Poppins natural font lineHeight in pdfmake (1.40) * lineHeight (1.14) = 1.596
    const CONTENT_LH = 1.14
    const POPPINS_LH = 1.596
    const blocks = []

    const hasOptions = options.length > 0
    const hasAfterOptions = Boolean(solved)

    // 0. PDF-only section heading / topic title in an attractive red box (hidden in quiz UI)
    const sectionHeadingText = q.sectionHeading ? htmlToPlainText(q.sectionHeading) : ''
    if (sectionHeadingText) {
      const headingBoxId = `q_${idx}_heading`
      const headingParas = sectionHeadingText.split('\n').filter((p) => p.trim())
      headingParas.forEach((hPara) => {
        const hLines = splitTextIntoWrappedLines(hPara, 9.2, COL_WIDTH_PT - 16, true)
        hLines.forEach((hLine) => {
          blocks.push({
            boxGroupId: headingBoxId,
            boxStyle: 'heading',
            node: {
              text: toPdfTextRuns(hLine, { bold: true, color: '#991b1b' }),
              fontSize: 9.2,
              bold: true,
              color: '#991b1b',
              lineHeight: CONTENT_LH,
            },
            height: 9.2 * POPPINS_LH,
          })
        })
      })
    }

    // 1. Question text — split into 1-line blocks so any 1-line space at column bottom is used
    const qParagraphs = qText ? qText.split('\n') : ['']
    qParagraphs.forEach((para, pIdx) => {
      const paraGroupId = `q_${idx}_p_${pIdx}`
      const prefix = pIdx === 0 ? `Q${idx + 1}. ` : ''
      const lines = splitTextIntoWrappedLines(prefix + (para || ' '), 9.3, COL_WIDTH_PT, true)
      const isLastPara = pIdx === qParagraphs.length - 1
      const paraBotMargin = isLastPara ? (!hasOptions && !hasAfterOptions ? 6 : 2.5) : 0.5

      lines.forEach((line, lIdx) => {
        const isLastLine = lIdx === lines.length - 1
        const botMargin = isLastLine ? paraBotMargin : 0
        let textNode
        if (pIdx === 0 && lIdx === 0) {
          const rest = line.startsWith(prefix) ? line.slice(prefix.length) : line
          const qRuns = toPdfTextRuns(rest || ' ', { color: '#0f172a', bold: true })
          textNode = [
            { text: prefix, color: '#4f46e5', bold: true },
            ...(Array.isArray(qRuns) ? qRuns : [qRuns]),
          ]
        } else {
          const qRuns = toPdfTextRuns(line || ' ', { color: '#0f172a', bold: true })
          textNode = Array.isArray(qRuns) ? qRuns : [qRuns]
        }

        blocks.push({
          paraGroupId,
          node: {
            text: textNode,
            fontSize: 9.3,
            lineHeight: CONTENT_LH,
            margin: [0, 0, 0, botMargin],
          },
          height: 9.3 * POPPINS_LH + botMargin,
        })
      })
    })

    // 2. Options — split into 1-line blocks so any 1-line space at column bottom is used
    if (hasOptions) {
      options.forEach((opt, optIdx) => {
        const isLastOpt = optIdx === options.length - 1
        const letter = OPTION_LETTERS[optIdx] || String(optIdx + 1)
        const optText = htmlToPlainText(opt || '')
        const optPrefix = `(${letter}) `
        const lines = splitTextIntoWrappedLines(
          optPrefix + (optText || ' '),
          8.7,
          COL_WIDTH_PT - 4,
          false,
        )
        const optBotMargin = isLastOpt ? (hasAfterOptions ? 2.5 : 6) : 1.2

        lines.forEach((line, lIdx) => {
          const isLastLine = lIdx === lines.length - 1
          const botMargin = isLastLine ? optBotMargin : 0
          let textNode
          if (lIdx === 0) {
            const rest = line.startsWith(optPrefix) ? line.slice(optPrefix.length) : line
            const optRuns = toPdfTextRuns(rest || ' ')
            textNode = [
              { text: optPrefix, bold: true },
              ...(Array.isArray(optRuns) ? optRuns : [optRuns]),
            ]
          } else {
            const optRuns = toPdfTextRuns(line || ' ')
            textNode = Array.isArray(optRuns) ? optRuns : [optRuns]
          }

          blocks.push({
            node: {
              text: textNode,
              fontSize: 8.7,
              color: '#334155',
              lineHeight: CONTENT_LH,
              margin: [4, 0, 0, botMargin],
            },
            height: 8.7 * POPPINS_LH + botMargin,
          })
        })
      })
    }

    // 3. Answer & Explanation in green box (only in Solved PDF, 1-line granularity)
    if (solved) {
      const boxGroupId = `q_${idx}_box`
      const correctLetter = OPTION_LETTERS[correctIdx] || String(correctIdx + 1)
      const expText = cleanExplanationText(q.explanation)

      if (expText) {
        const ansPart = `उत्तर: (${correctLetter});  `
        const expPrefix = 'व्याख्या: '
        const splitPrefix = `उत्तर: (${correctLetter}); व्याख्या: `
        const lines = splitTextIntoWrappedLines(
          splitPrefix + expText,
          8.3,
          COL_WIDTH_PT - 14,
          false,
        )
        lines.forEach((line, lIdx) => {
          let textNode
          if (lIdx === 0) {
            const rest = line.startsWith(splitPrefix)
              ? line.slice(splitPrefix.length)
              : line.startsWith(`उत्तर: (${correctLetter}); व्याख्या:`)
                ? line.slice(`उत्तर: (${correctLetter}); व्याख्या:`.length).trimStart()
                : line
            const expRuns = toPdfTextRuns(rest || ' ', { color: '#334155' })
            textNode = [
              { text: ansPart, bold: true, color: '#065f46' },
              { text: expPrefix, bold: true, color: '#92400e' },
              ...(Array.isArray(expRuns) ? expRuns : [expRuns]),
            ]
          } else {
            const expRuns = toPdfTextRuns(line || ' ', { color: '#334155' })
            textNode = Array.isArray(expRuns) ? expRuns : [expRuns]
          }
          blocks.push({
            boxGroupId,
            paraGroupId: `q_${idx}_exp`,
            node: {
              text: textNode,
              fontSize: 8.3,
              lineHeight: CONTENT_LH,
            },
            height: 8.3 * POPPINS_LH,
          })
        })
      } else {
        blocks.push({
          boxGroupId,
          node: {
            text: `उत्तर: (${correctLetter})`,
            fontSize: 8.5,
            bold: true,
            color: '#065f46',
            lineHeight: CONTENT_LH,
          },
          height: 8.5 * POPPINS_LH,
        })
      }
    }

    return blocks
  }

  function buildBoxTable(boxStack, boxStyle = 'answer') {
    if (boxStyle === 'heading') {
      return {
        margin: [0, 2, 0, 4],
        table: {
          widths: ['*'],
          body: [
            [
              {
                stack: boxStack,
                fillColor: '#fef2f2',
                margin: [5, 3, 5, 3],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.7,
          vLineWidth: (idx) => (idx === 0 ? 3 : 0.7),
          hLineColor: () => '#fca5a5',
          vLineColor: (idx) => (idx === 0 ? '#dc2626' : '#fca5a5'),
        },
      }
    }
    return {
      margin: [3, 1.5, 0, 6],
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: boxStack,
              fillColor: '#f0fdf4',
              margin: [4, 3, 4, 3],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => '#86efac',
        vLineColor: () => '#86efac',
      },
    }
  }

  function mergeJustifiedBlocks(blockList) {
    const out = []
    let i = 0
    while (i < blockList.length) {
      const b = blockList[i]
      if (!b.paraGroupId) {
        out.push(b.node)
        i += 1
        continue
      }
      const pGroup = b.paraGroupId
      const grouped = []
      while (i < blockList.length && blockList[i].paraGroupId === pGroup) {
        grouped.push(blockList[i].node)
        i += 1
      }
      const mergedRuns = []
      grouped.forEach((n, idx) => {
        if (idx > 0) mergedRuns.push(' ')
        if (Array.isArray(n.text)) {
          mergedRuns.push(...n.text)
        } else {
          mergedRuns.push(n.text)
        }
      })
      const first = grouped[0]
      const last = grouped[grouped.length - 1]
      out.push({
        ...first,
        text: mergedRuns,
        alignment: 'justify',
        ...(last.margin ? { margin: last.margin } : {}),
      })
    }
    return out
  }

  function buildColumnStack(colBlocks) {
    const stack = []
    let i = 0
    while (i < colBlocks.length) {
      const b = colBlocks[i]
      if (!b.boxGroupId) {
        const nonBoxGroup = []
        while (i < colBlocks.length && !colBlocks[i].boxGroupId) {
          nonBoxGroup.push(colBlocks[i])
          i += 1
        }
        stack.push(...mergeJustifiedBlocks(nonBoxGroup))
        continue
      }
      const groupId = b.boxGroupId
      const boxStyle = b.boxStyle || 'answer'
      const boxBlocks = []
      while (i < colBlocks.length && colBlocks[i].boxGroupId === groupId) {
        boxBlocks.push(colBlocks[i])
        i += 1
      }
      stack.push(buildBoxTable(mergeJustifiedBlocks(boxBlocks), boxStyle))
    }
    return stack
  }

  let lastQuestionPageRemainingH = 0

  if (qList.length > 0) {
    const blocks = qList.flatMap((q, idx) => buildQuestionBlocks(q, idx))

    // Run a fast single-page pdfmake layout probe to get 100% exact block & title heights
    // Note: pdfmake only invokes pageBreakBefore for nodes with non-empty text (' ')
    const probeStack = [{ id: 'probe_start', text: ' ', fontSize: 0.01 }]
    let pIdx = 0
    while (pIdx < blocks.length) {
      const b = blocks[pIdx]
      if (!b.boxGroupId) {
        probeStack.push({ ...b.node, id: `b_${pIdx}` })
        pIdx += 1
        continue
      }
      const groupId = b.boxGroupId
      const boxStyle = b.boxStyle || 'answer'
      const boxStack = []
      while (pIdx < blocks.length && blocks[pIdx].boxGroupId === groupId) {
        boxStack.push({ ...blocks[pIdx].node, id: `b_${pIdx}` })
        pIdx += 1
      }
      boxStack.push({ id: `box_in_${groupId}`, text: ' ', fontSize: 0.01 })
      probeStack.push({ id: `box_pre_${groupId}`, text: ' ', fontSize: 0.01 })
      probeStack.push(buildBoxTable(boxStack, boxStyle))
      probeStack.push({ id: `box_out_${groupId}`, text: ' ', fontSize: 0.01 })
    }
    probeStack.push({ id: 'probe_end', text: ' ', fontSize: 0.01 })

    const tops = {}
    const probeDocDef = {
      pageSize: { width: 595.28, height: 100000 },
      pageMargins: [18, 30, 18, 19],
      defaultStyle: { font: 'Poppins', fontSize: 10, color: '#0f172a' },
      content: [
        content[0],
        {
          columns: [
            { width: '*', stack: probeStack },
            { width: 10, text: '' },
            { width: '*', stack: [] },
          ],
          columnGap: 0,
        },
      ],
      pageBreakBefore: (cur) => {
        if (cur.id) tops[cur.id] = cur.startPosition.top
        return false
      },
    }

    await new Promise((resolve) => {
      try {
        const probePdf = pdfMake.createPdf(probeDocDef)
        const maybePromise = probePdf.getBlob(() => resolve())
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve).catch(resolve)
        }
      } catch {
        resolve()
      }
    })

    // Apply exact measured heights from pdfmake
    let measuredTitleHeight = null
    if (typeof tops.probe_start === 'number') {
      measuredTitleHeight = tops.probe_start - 30
      for (let i = 0; i < blocks.length; i += 1) {
        const curTop = tops[`b_${i}`]
        if (typeof curTop !== 'number') continue
        const b = blocks[i]
        let nextTop = null
        if (b.boxGroupId) {
          const nextB = blocks[i + 1]
          if (nextB && nextB.boxGroupId === b.boxGroupId) {
            nextTop = tops[`b_${i + 1}`]
          } else {
            nextTop = tops[`box_in_${b.boxGroupId}`]
          }
        } else if (i + 1 < blocks.length) {
          const nextB = blocks[i + 1]
          nextTop = nextB.boxGroupId
            ? tops[`box_pre_${nextB.boxGroupId}`]
            : tops[`b_${i + 1}`]
        } else {
          nextTop = tops.probe_end
        }
        if (typeof nextTop === 'number' && nextTop > curTop) {
          b.height = nextTop - curTop
        }
      }
    }

    // A4 (841.89) - top margin (30) - bottom margin (19) = 792.89pt usable height
    const NEXT_PAGE_COL_HEIGHT = 788
    const titleLines = measureWrappedLineCount(quizTitle, 13, 435, true)
    const fallbackTitleHeight = titleLines * (13 * 1.4) + 22
    const titleHeight = measuredTitleHeight !== null ? measuredTitleHeight : fallbackTitleHeight
    const FIRST_PAGE_COL_HEIGHT = NEXT_PAGE_COL_HEIGHT - titleHeight
    // Measured pdfmake box overhead (margins + padding + borders) = 18.73pt total
    const BOX_START_OVERHEAD = 7.12
    const BOX_END_OVERHEAD = 11.62
    let blockIdx = 0
    let pageIdx = 0

    const fillColumn = (maxColHeight) => {
      const colBlocks = []
      let colH = 0
      let activeBoxId = null

      while (blockIdx < blocks.length) {
        const b = blocks[blockIdx]
        if (b.boxGroupId) {
          const sameBox = activeBoxId === b.boxGroupId
          const closingPrevBox = activeBoxId && !sameBox ? BOX_END_OVERHEAD : 0
          const openingNewBox = sameBox ? 0 : BOX_START_OVERHEAD
          const needed = colH + closingPrevBox + openingNewBox + b.height + BOX_END_OVERHEAD
          if (colBlocks.length > 0 && needed > maxColHeight) break
          colH += closingPrevBox + openingNewBox + b.height
          activeBoxId = b.boxGroupId
          colBlocks.push(b)
          blockIdx += 1
        } else {
          const closingPrevBox = activeBoxId ? BOX_END_OVERHEAD : 0
          if (colBlocks.length > 0 && colH + closingPrevBox + b.height > maxColHeight) break
          colH += closingPrevBox + b.height
          activeBoxId = null
          colBlocks.push(b)
          blockIdx += 1
        }
      }
      if (activeBoxId) {
        colH += BOX_END_OVERHEAD
      }
      return { stack: buildColumnStack(colBlocks), height: colH }
    }

    while (blockIdx < blocks.length) {
      const maxColHeight = pageIdx === 0 ? FIRST_PAGE_COL_HEIGHT : NEXT_PAGE_COL_HEIGHT
      const leftCol = fillColumn(maxColHeight)
      const rightCol = fillColumn(maxColHeight)

      content.push({
        ...(pageIdx > 0 ? { pageBreak: 'before' } : {}),
        columns: [
          { width: '*', stack: leftCol.stack },
          {
            width: 10,
            canvas: [
              {
                type: 'line',
                x1: 5,
                y1: 0,
                x2: 5,
                y2: Math.min(maxColHeight, Math.max(leftCol.height, rightCol.height)),
                lineWidth: 0.45,
                lineColor: '#cbd5e1',
              },
            ],
          },
          { width: '*', stack: rightCol.stack },
        ],
        columnGap: 0,
      })

      lastQuestionPageRemainingH = Math.max(
        0,
        maxColHeight - Math.max(leftCol.height, rightCol.height),
      )

      pageIdx += 1
    }
  }

  // Append OMR + Answer Key only for unsolved PDF (inline if space remains on page)
  if (!solved && qList.length > 0) {
    const omrResult = buildOmrPage(qList, quizTitle, lastQuestionPageRemainingH, 788)
    omrResult.nodes.forEach((node) => content.push(node))
    buildAnswerKeyPage(qList, omrResult.remainingH).forEach((node) => content.push(node))
  }

  const docDefinition = {
    pageSize: 'A4',
    pageMargins: [18, 30, 18, 19],
    defaultStyle: {
      font: 'Poppins',
      fontSize: 10,
      color: '#0f172a',
    },
    watermark: {
      text: 'स्वाध्याय',
      color: '#dc2626',
      opacity: 0.045,
      bold: true,
      italics: false,
      angle: -35,
      fontSize: 82,
    },
    header: (currentPage) => {
      // Show header ONLY on pages 1, 5, 9, 13... (1 + 4k)
      if ((currentPage - 1) % 4 !== 0) return null
      return buildHeaderNode(links)
    },
    footer: (currentPage, pageCount) => ({
      margin: [18, 1, 18, 0],
      stack: [
        {
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: 559,
              y2: 0,
              lineWidth: 0.6,
              lineColor: '#e9d5ff',
            },
          ],
          margin: [0, 0, 0, 3],
        },
        {
          columns: [
            {
              text: [
                { text: 'Visit ', color: '#6b21a8', link: links.websiteUrl },
                { text: 'www.swadhyay.in', color: '#991b1b', link: links.websiteUrl },
                {
                  text: ' for free study materials and government exam updates.',
                  color: '#6b21a8',
                  link: links.websiteUrl,
                },
              ],
              link: links.websiteUrl,
              bold: true,
              fontSize: 8.8,
            },
            {
              text: `Page ${currentPage} of ${pageCount}`,
              alignment: 'right',
              color: '#6b21a8',
              bold: true,
              fontSize: 8.8,
              width: 'auto',
            },
          ],
        },
      ],
    }),
    content,
  }

  const pdfDoc = pdfMake.createPdf(docDefinition)
  const blob = await new Promise((resolve, reject) => {
    try {
      const maybePromise = pdfDoc.getBlob((result) => resolve(result))
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(reject)
      }
    } catch (err) {
      reject(err)
    }
  })

  const filename = sanitizePdfFilename(quizTitle, solved)
  return { blob, filename }
}

export async function downloadPracticeQuizPdf({
  quiz,
  questions,
  solved = false,
  siteSettings = null,
}) {
  const { blob, filename } = await generatePracticeQuizPdfBlob({
    quiz,
    questions,
    solved,
    siteSettings,
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
