const SYNONYM_RULES = [
  [/(\d+)\s*हजार/gi, '$1000 '],
  [/(\d+)\s*लाख/gi, '$100000 '],
  [/अमेरिक(?:ा|ी)|अमरीक(?:ा|ी)|यूएस|\bu\.?s\.?a?\b|united\s+states/gi, ' usa '],
  [/इ[ज़ज]रा[इय]ल(?:ी)?|\bisrael(?:i)?\b/gi, ' israel '],
  [/ईरान(?:ी)?|\biran(?:ian)?\b/gi, ' iran '],
  [/तेहरान|\btehran\b/gi, ' tehran '],
  [/रूस(?:ी)?|\brussia(?:n)?\b/gi, ' russia '],
  [/यूक्रेन(?:ी)?|\bukrain(?:e|ian)\b/gi, ' ukraine '],
  [/बांग्लादेश(?:ी)?|बंग्लादेश(?:ी)?|\bbangladesh(?:i)?\b/gi, ' bangladesh '],
  [/पाकिस्तान(?:ी)?|\bpakistan(?:i)?\b/gi, ' pakistan '],
  [/अफगानिस्तान|\bafghanistan\b/gi, ' afghanistan '],
  [/चीन(?:ी)?|\bchina\b|\bchinese\b/gi, ' china '],
  [/इंडोनेशिया|\bindonesia\b/gi, ' indonesia '],
  [/जावा|\bjava\b/gi, ' java '],
  [/कनाडा|\bcanada\b/gi, ' canada '],
  [/क्यूबा|\bcuba\b/gi, ' cuba '],
  [/गाजा|\bgaza\b/gi, ' gaza '],
  [/फिलिस्तीन(?:ी)?|\bpalestin(?:e|ian|ians)\b/gi, ' palestine '],
  [/ट्र[मं]्?प|\btrump\b/gi, ' trump '],
  [/मोदी|\bmodi\b/gi, ' modi '],
  [/खामेनेई|\bkhamenei\b/gi, ' khamenei '],
  [/म[ोु]जतबा|\bmojtaba\b/gi, ' mojtaba '],
  [/शेख\s*हसीना|हसीना|\bhasina\b/gi, ' hasina '],
  [/तारिक\s*रहमान|\btarique\s+rahman\b/gi, ' tarique_rahman '],
  [/अश्विनी\s*वैष्णव|\bvaishnaw\b/gi, ' vaishnaw '],
  [/अजीत\s*डोभाल|डोभाल|\bdoval\b/gi, ' doval '],
  [/सतीश\s*चंद्र\s*शर्मा|\bsatish\s+chandra\s+sharma\b/gi, ' satish_sharma '],
  [/मनसुख\s*मंडाविया|मंडाविया|\bmandaviya\b/gi, ' mandaviya '],
  [/मेघालय|\bmeghalaya\b/gi, ' meghalaya '],
  [/राष्ट्रीय\s*खेल(?:ों)?|\bnational\s+games\b/gi, ' national_games '],
  [/परिसीमन|\bdelimit(?:ation)?\b/gi, ' delimitation '],
  [/पत्र\s*लिख(?:ा|े|ी)|लिख(?:ा|े|ी)\s*पत्र|\bwrites?\s+to\b/gi, ' wrote_to '],
  [/लोकसभा|\blok\s+sabha\b/gi, ' loksabha '],
  [/विधानसभा(?:ओं)?|\bassembly\b/gi, ' assembly '],
  [/अध्यक्ष(?:ों)?|\bspeakers?\b/gi, ' adhyaksh '],
  [/सदस्य(?:ों)?|\bmembers?\b/gi, ' member '],
  [/भूकंप|\bearthquake\b/gi, ' earthquake '],
  [/सुनामी|\btsunami\b/gi, ' tsunami '],
  [/युद्धविराम|सी[ज़ज]फायर|\bceasefire\b|\btruce\b/gi, ' ceasefire '],
  [/हमल(?:ा|े|ों)|\bstrikes?\b|\battacks?\b/gi, ' strike '],
  [/ब[ॉा]?[मं]्?ब|\bbombs?\b/gi, ' bomb '],
  [/नियुक्ति\s*पत्र|जॉइनिंग\s*लेटर|\bappointment\s+letters?\b/gi, ' appointment_letter '],
  [/रोजगार\s*मेला|\brozgar\s+mela\b/gi, ' rozgar_mela '],
  [/नव\s*वर्ष|नए\s*साल|नये\s*साल|न्यू\s*ईयर|\bnew\s+year\b/gi, ' newyear '],
  [/शुभकामना(?:ओं)?|\bgreetings?\b|\bwish(?:es)?\b/gi, ' greeting '],
  [/धन्यवाद|\bthanks?\b/gi, ' thank '],
  [/टैरिफ|\btariffs?\b/gi, ' tariff '],
  [/नोट(?:ों)?|\bbanknotes?\b/gi, ' banknote '],
  [/कुनो|\bkuno\b/gi, ' kuno '],
  [/राष्ट्रीय\s*उद्यान|\bnational\s+park\b/gi, ' national_park '],
  [/चीता|चीतों|\bcheetahs?\b/gi, ' cheetah '],
  [/शावक(?:ों)?|\bcubs?\b/gi, ' cub '],
  [/वोटर\s*लिस्ट|मतदाता\s*सूची|\belectoral\s+rolls?\b|\bvoter\s+list\b/gi, ' voter_list '],
  [/टीजीटी-?पीजीटी|\btgt-?pgt\b/gi, ' tgtpgt '],
  [/प्रयागराज|\bprayagraj\b/gi, ' prayagraj '],
  [/विरोध|प्रदर्शन|आंदोलन|\bprotests?\b/gi, ' protest '],
  [/दूत(?:ावास)?|उच्चायोग|\bembassy\b|\bdiplomatic\b/gi, ' diplomatic '],
  [/पुल(?:्ड)?\s*आउट|वापस\s*बुला|\bwithdraw(?:s|n)?\b|\bpulled\s+out\b/gi, ' withdraw '],
  [/आरोप|\baccuse\b|\baccusations?\b/gi, ' accuse '],
  [/उल्लंघन|\bviolat(?:e|es|ing|ion|ions)\b/gi, ' violate '],
  [/समीक्षा|\breviews?\b/gi, ' review '],
  [/तैयारियों|\bpreparations?\b/gi, ' preparation '],
  [/सुप्रीम\s*कोर्ट|सर्वोच्च\s*न्यायालय|\bsupreme\s+court\b/gi, ' supreme_court '],
  [/संयुक्त\s*राष्ट्र|\bunited\s+nations\b|\bun\b/gi, ' united_nations '],
  [/गुटेरेस|\bguterres\b/gi, ' guterres '],
  [/चुनाव|\belections?\b/gi, ' election '],
  [/कश्मीर|\bkashmir\b/gi, ' kashmir '],
  [/गुरेज|\bgurez\b/gi, ' gurez '],
  [/हिमस्खलन|\bavalanche\b/gi, ' avalanche '],
  [/किसान(?:ों)?|\bfarmers?\b/gi, ' farmer '],
  [/सूखा|\bdrought\b/gi, ' drought '],
  [/सहायता|मदद|\bassistance\b|\brelief\b/gi, ' assistance '],
  [/बजट|\bbudget\b/gi, ' budget '],
  [/इसरो|\bisro\b/gi, ' isro '],
  [/डीआरडीओ|\bdrdo\b/gi, ' drdo '],
  [/आरबीआई|\brbi\b/gi, ' rbi '],
  [/जीडीपी|\bgdp\b/gi, ' gdp '],
  [/अर्थव्यवस्था|\beconomy\b/gi, ' economy '],
  [/डिजिटल|\bdigital\b/gi, ' digital '],
  [/गोपनीयता|निजता|\bprivacy\b/gi, ' privacy '],
]

const DEV_MAP = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ए: 'e', ऐ: 'e', ओ: 'o', औ: 'o',
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
  'ा': '', 'ि': '', 'ी': '', 'ु': '', 'ू': '', 'ृ': 'r', 'े': '', 'ै': '', 'ो': '', 'ौ': '', '्': '', 'ं': 'n', 'ँ': 'n', 'ः': '', '़': '',
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'is', 'are', 'was', 'were', 'by', 'with', 'from', 'as', 'that', 'this', 'it', 'its', 'be', 'has', 'have', 'had',
  'after', 'amid', 'over', 'new', 'says', 'said', 'will', 'may', 'can', 'who', 'how', 'what', 'why', 'when', 'more', 'into', 'out', 'off', 'not', 'no', 'today', 'tomorrow', 'yesterday',
  'minister', 'union', 'govt', 'government', 'centre', 'central', 'state', 'report', 'reports', 'latest', 'update', 'updates', 'live', 'india', 'indian',
  'k', 'ka', 'ki', 'ke', 'ko', 'mn', 's', 'pr', 'n', 'aur', 'ya', 'h', 'hn', 'th', 'ho', 'kr', 'ek', 'yh', 'vh', 'is', 'us', 'lie', 'sth', 'bad', 'dvr', 'kya', 'dya', 'hua', 'hue',
  'hui', 'kha', 'bty', 'bol', 'ja', 'rha', 'rhe', 'rhi', 'gya', 'gyi', 'gye', 'bhi', 'nhi', 'ab', 'tk', 'to', 'hi', 'sal', 'aj', 'kl', 'ni', 'ny', 'bhrt', 'kndr', 'srkr', 'mntr',
])

function toPhonetic(word) {
  if (!/[\u0900-\u097F]/.test(word)) return word
  let out = ''
  for (const ch of word) out += DEV_MAP[ch] !== undefined ? DEV_MAP[ch] : ch
  return out
}

function stemEn(word) {
  if (/^[a-z]{5,}$/.test(word)) {
    if (word.endsWith('ies')) return word.slice(0, -3) + 'y'
    if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  }
  return word
}

function getFallbackTrust(sourceName = '') {
  const s = String(sourceName || '').toLowerCase()
  if (s.includes('pib')) return 100
  if (s.includes('niti aayog') || s.includes('sebi')) return 96
  if (s.includes('newsonair')) return 92
  if (s.includes('the hindu')) return 86
  if (s.includes('bbc')) return 84
  if (s.includes('livemint')) return 80
  if (s.includes('dw news') || s.includes('france 24') || s.includes('al jazeera')) return 76
  if (s.includes('times of india')) return 70
  if (s.includes('ndtv')) return 66
  if (s.includes('जागरण') || s.includes('अमर उजाला')) return 62
  if (s.includes('abp')) return 58
  return 55
}

function extractTopicTokens(title = '', dedupHints = []) {
  let s = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFKC')
    .replace(/\u093C/g, '')
  s = s.replace(/(\d),(\d)/g, '$1$2')
  for (const [rx, rep] of SYNONYM_RULES) s = s.replace(rx, rep)
  s = s.toLowerCase().replace(/[^\p{L}\p{N}_.\s]/gu, ' ')
  const out = []
  for (const raw of s.split(/\s+/)) {
    if (!raw) continue
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const intPart = raw.split('.')[0]
      if (intPart !== '2025' && intPart !== '2026' && intPart !== '2027') {
        out.push(intPart)
      }
      continue
    }
    const clean = stemEn(raw.replace(/\./g, ''))
    const tok = toPhonetic(clean)
    if (tok.length >= 3 && !STOP_WORDS.has(tok) && !STOP_WORDS.has(clean)) {
      out.push(tok)
    }
  }
  if (Array.isArray(dedupHints)) {
    for (const h of dedupHints) {
      if (h) out.push(String(h))
    }
  }
  return [...new Set(out)]
}

/**
 * Deduplicate cross-language (hi/en) coverage of the same news event when viewing 'All',
 * always keeping the item from the highest-trust source.
 */
export function dedupeCrossLangNewsItems(items = [], preferredLang = 'hi') {
  if (!Array.isArray(items) || items.length < 2) return items

  const enriched = items.map((it) => ({
    item: it,
    trust: Number(it?.sourceTrust || 0) || getFallbackTrust(it?.sourceName),
    tokens: extractTopicTokens(it?.title || '', it?.dedupHints),
    pubMs: Number(it?.pubDateMs || 0),
    lang: it?.lang || 'hi',
  }))

  enriched.sort(
    (a, b) =>
      b.trust - a.trust ||
      (b.lang === preferredLang ? 1 : 0) - (a.lang === preferredLang ? 1 : 0) ||
      b.pubMs - a.pubMs,
  )

  const kept = []
  const WINDOW_MS = 48 * 3600 * 1000
  for (const entry of enriched) {
    let dup = false
    for (const k of kept) {
      if (k.lang === entry.lang) continue
      if (Math.abs(entry.pubMs - k.pubMs) > WINDOW_MS) continue
      const setK = new Set(k.tokens)
      const interCount = entry.tokens.filter((t) => setK.has(t)).length
      const minLen = Math.min(entry.tokens.length, k.tokens.length)
      if (minLen < 3) continue
      const unionLen = new Set([...entry.tokens, ...k.tokens]).size
      const minRatio = interCount / minLen
      const jaccard = interCount / Math.max(1, unionLen)
      if (
        (interCount >= 4 && minRatio >= 0.4 && jaccard >= 0.2) ||
        (interCount >= 3 && minRatio >= 0.6 && jaccard >= 0.36)
      ) {
        dup = true
        break
      }
    }
    if (!dup) kept.push(entry)
  }

  return kept
    .sort((a, b) => b.pubMs - a.pubMs || b.trust - a.trust)
    .map((e) => e.item)
}
