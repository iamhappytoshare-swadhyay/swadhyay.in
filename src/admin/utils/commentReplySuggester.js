/**
 * Generates categorized Hindi & English admin reply drafts (100 per category)
 * personalized with the user's Hindi-transliterated name, message intent,
 * website features, Hindi motivational quotes/sher/poetry, and English quotes.
 */

const DEVANAGARI_RE = /[\u0900-\u097F]/

const COMMON_HINDI_NAMES = {
  aakash: 'आकाश', akash: 'आकाश', aamir: 'आमिर', aarti: 'आरती', aashish: 'आशीष',
  abhay: 'अभय', abhishek: 'अभिषेक', adil: 'आदिल', aditi: 'अदिति', aditya: 'आदित्य',
  ajay: 'अजय', akhilesh: 'अखिलेश', akshay: 'अक्षय', ali: 'अली', alok: 'आलोक',
  aman: 'अमन', amit: 'अमित', amita: 'अमिता', amrit: 'अमृत', anand: 'आनंद',
  anil: 'अनिल', anita: 'अनीता', anjali: 'अंजलि', ankit: 'अंकित', ankita: 'अंकिता',
  ankush: 'अंकुश', anshu: 'अंशु', anshul: 'अंशुल', anu: 'अनु', anuj: 'अनुज',
  anup: 'अनूप', anurag: 'अनुराग', arjun: 'अर्जुन', arun: 'अरुण', arvind: 'अरविंद',
  aryan: 'आर्यन', asha: 'आशा', ashish: 'आशीष', ashok: 'अशोक', ashwini: 'अश्विनी',
  asif: 'आसिफ', atul: 'अतुल', avinash: 'अविनाश', ayan: 'अयान', ayush: 'आयुष',
  babita: 'बबीता', bablu: 'बबलू', badal: 'बादल', balram: 'बलराम', basant: 'बसंत',
  bharat: 'भरत', bharti: 'भारती', bhavna: 'भावना', bhawna: 'भावना', bhola: 'भोला',
  bhupendra: 'भूपेंद्र', bilal: 'बिलाल', bittu: 'बिट्टू', brajesh: 'ब्रजेश',
  chaman: 'चमन', chanchal: 'चंचल', chandan: 'चंदन', chandni: 'चांदनी', chetan: 'चेतन',
  chintu: 'चिंटू', chirag: 'चिराग',
  danish: 'दानिश', deepa: 'दीपा', deepak: 'दीपक', deepali: 'दीपाली', deepika: 'दीपिका',
  dev: 'देव', devendra: 'देवेंद्र', dharmendra: 'धर्मेंद्र', dheeraj: 'धीरज', dhiraj: 'धीरज',
  dilip: 'दिलीप', dinesh: 'दिनेश', divya: 'दिव्या', divyanshu: 'दिव्यांशु', diya: 'दिया',
  ekta: 'एकता',
  faisal: 'फैज़ल', farhan: 'फरहान',
  gagan: 'गगन', ganesh: 'गणेश', gaurav: 'गौरव', gauri: 'गौरी', gautam: 'गौतम',
  geeta: 'गीता', girish: 'गिरीश', gita: 'गीता', golu: 'गोलू', gopal: 'गोपाल',
  govind: 'गोविंद', guddu: 'गुड्डू', gulshan: 'गुलशन', gunjan: 'गुंजन',
  hardik: 'हार्दिक', hari: 'हरि', harish: 'हरीश', harsh: 'हर्ष', harshit: 'हर्षित',
  hemant: 'हेमंत', hema: 'हेमा', himani: 'हिमानी', himanshu: 'हिमांशु', hrithik: 'ऋतिक',
  imran: 'इमरान', irfan: 'इरफान', isha: 'ईशा', ishwar: 'ईश्वर',
  jagdish: 'जगदीश', jai: 'जय', jaideep: 'जयदीप', jatin: 'जतिन', javed: 'जावेद',
  jhanvi: 'जान्हवी', jitendra: 'जितेंद्र', jiya: 'जिया', junaid: 'जुनैद', jyoti: 'ज्योति',
  kabir: 'कबीर', kailash: 'कैलाश', kajal: 'काजल', kaleem: 'कलीम', kamal: 'कमल',
  kamlesh: 'कमलेश', kanchan: 'कंचन', kapil: 'कपिल', karan: 'करण', kartik: 'कार्तिक',
  kavita: 'कविता', keshav: 'केशव', khushi: 'खुशी', kiran: 'किरण', kirti: 'कीर्ति',
  kishan: 'किशन', komal: 'कोमल', krishna: 'कृष्ण', kuldeep: 'कुलदीप', kumar: 'कुमार',
  kunal: 'कुणाल', kush: 'कुश', kushal: 'कुशल', kusum: 'कुसुम',
  lakshmi: 'लक्ष्मी', lalit: 'ललित', laxmi: 'लक्ष्मी', lokesh: 'लोकेश', luv: 'लव',
  madan: 'मदन', madhav: 'माधव', madhu: 'मधु', mahendra: 'महेंद्र', mahesh: 'महेश',
  mahi: 'माही', mamta: 'ममता', manish: 'मनीष', manisha: 'मनीषा', manju: 'मंजू',
  manoj: 'मनोज', manu: 'मनु', mayank: 'मयंक', meena: 'मीना', meenakshi: 'मीनाक्षी',
  meera: 'मीरा', mintu: 'मिंटू', mohan: 'मोहन', mohit: 'मोहित', monika: 'मोनिका',
  monu: 'मोनू', mukesh: 'मुकेश', mukund: 'मुकुंद', muskan: 'मुस्कान',
  nadeem: 'नदीम', naman: 'नमन', namita: 'नमिता', nandini: 'नंदिनी', narendra: 'नरेंद्र',
  naresh: 'नरेश', naved: 'नावेद', naveen: 'नवीन', navin: 'नवीन', neeraj: 'नीरज',
  neha: 'नेहा', nidhi: 'निधि', nikhil: 'निखिल', nilam: 'नीलम', niraj: 'नीरज',
  nirbhay: 'निर्भय', nisha: 'निशा', nishant: 'निशांत', nitin: 'नितिन', nitish: 'नितीश',
  om: 'ओम', omprakash: 'ओमप्रकाश',
  pallavi: 'पल्लवी', pankaj: 'पंकज', paras: 'पारस', paresh: 'परेश', pari: 'परी',
  parth: 'पार्थ', pawan: 'पवन', payal: 'पायल', pintu: 'पिंटू', piyush: 'पीयूष',
  pooja: 'पूजा', poonam: 'पूनम', pradeep: 'प्रदीप', prakash: 'प्रकाश', pramod: 'प्रमोद',
  prashant: 'प्रशांत', pratibha: 'प्रतिभा', praveen: 'प्रवीण', pravin: 'प्रवीण',
  preeti: 'प्रीति', prem: 'प्रेम', priti: 'प्रीति', priya: 'प्रिया', priyanka: 'प्रियंका',
  priyanshu: 'प्रियांशु', puja: 'पूजा', punam: 'पूनम', pushpa: 'पुष्पा',
  radha: 'राधा', raghav: 'राघव', rahul: 'राहुल', raj: 'राज', rajendra: 'राजेंद्र',
  rajesh: 'राजेश', rajiv: 'राजीव', rajni: 'रजनी', raju: 'राजू', rakesh: 'राकेश',
  ram: 'राम', ramesh: 'रमेश', rani: 'रानी', ranjan: 'रंजन', rashmi: 'रश्मि',
  rashi: 'राशि', ratan: 'रतन', ravi: 'रवि', ravindra: 'रवींद्र', reema: 'रीमा',
  rehan: 'रेहान', rekha: 'रेखा', renu: 'रेनू', richa: 'ऋचा', riddhi: 'रिद्धि',
  rinku: 'रिंकू', rishabh: 'ऋषभ', ritik: 'रितिक', ritu: 'रितु', riya: 'रिया',
  rohan: 'रोहन', rohit: 'रोहित', roshan: 'रोशन', ruchi: 'रुचि', rupali: 'रूपाली',
  sachin: 'सचिन', sagar: 'सागर', sahil: 'साहिल', sakshi: 'साक्षी', saleem: 'सलीम',
  salman: 'सलमान', samarth: 'समर्थ', sameer: 'समीर', samir: 'समीर', sandeep: 'संदीप',
  sandhya: 'संध्या', sangeeta: 'संगीता', sanjay: 'संजय', sanjeev: 'संजीव', sanju: 'संजू',
  santosh: 'संतोष', sapna: 'सपना', saraswati: 'सरस्वती', sarita: 'सरिता', saroj: 'सरोज',
  satish: 'सतीश', satyam: 'सत्यम', saurabh: 'सौरभ', savita: 'सविता', seema: 'सीमा',
  shahrukh: 'शाहरुख', shailendra: 'शैलेंद्र', shakti: 'शक्ति', shankar: 'शंकर',
  shashi: 'शशि', shashank: 'शशांक', sheetal: 'शीतल', shikha: 'शिखा', shilpa: 'शिल्पा',
  shiv: 'शिव', shivam: 'शिवम', shivani: 'शिवानी', shobha: 'शोभा', shraddha: 'श्रद्धा',
  shreya: 'श्रेया', shruti: 'श्रुति', shubham: 'शुभम', shweta: 'श्वेता', siddharth: 'सिद्धार्थ',
  siddhi: 'सिद्धि', simran: 'सिमरन', sita: 'सीता', siya: 'सिया', smriti: 'स्मृति',
  sneha: 'स्नेहा', sohail: 'सोहेल', sohan: 'सोहन', sonali: 'सोनाली', sonam: 'सोनम',
  sonia: 'सोनिया', sonu: 'सोनू', subham: 'शुभम', subhash: 'सुभाष', sudha: 'सुधा',
  sudhanshu: 'सुधांशु', sujata: 'सुजाता', sumit: 'सुमित', suman: 'सुमन', sundaram: 'सुंदरम',
  sunil: 'सुनील', sunita: 'सुनीता', suraj: 'सूरज', surendra: 'सुरेंद्र', suresh: 'सुरेश',
  sushant: 'सुशांत', sushil: 'सुशील', sushma: 'सुषमा', swati: 'स्वाति',
  tanu: 'तनु', tanvi: 'तन्वी', tariq: 'तारिक', tarun: 'तरुण', tinku: 'टिंकू',
  tushar: 'तुषार',
  uday: 'उदय', uma: 'उमा', umesh: 'उमेश', usha: 'उषा', utkarsh: 'उत्कर्ष',
  vaibhav: 'वैभव', vaishali: 'वैशाली', vandana: 'वंदना', varsha: 'वर्षा', varun: 'वरुण',
  vasant: 'वसंत', vidhi: 'विधि', vijay: 'विजय', vikas: 'विकास', vikash: 'विकाश',
  vikram: 'विक्रम', vinay: 'विनय', vinod: 'विनोद', virendra: 'वीरेंद्र', vishal: 'विशाल',
  vishnu: 'विष्णु', vivek: 'विवेक',
  wasim: 'वसीम',
  yash: 'यश', yogesh: 'योगेश', yuvraj: 'युवराज',
  zaid: 'ज़ैद',
}

const CONSONANTS = [
  ['ksh', 'क्ष'], ['gya', 'ज्ञ'], ['chh', 'छ'], ['shh', 'ष'],
  ['kh', 'ख'], ['gh', 'घ'], ['ch', 'च'], ['jh', 'झ'], ['th', 'थ'],
  ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'],
  ['k', 'क'], ['g', 'ग'], ['c', 'क'], ['j', 'ज'], ['t', 'त'],
  ['d', 'द'], ['n', 'न'], ['p', 'प'], ['f', 'फ'], ['b', 'ब'],
  ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'],
  ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['z', 'ज़'], ['q', 'क'], ['x', 'क्स'],
]

const VOWELS = [
  ['aa', 'आ', 'ा'], ['ee', 'ई', 'ी'], ['oo', 'ऊ', 'ू'],
  ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ri', 'ऋ', 'ृ'],
  ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'],
  ['e', 'ए', 'े'], ['o', 'ओ', 'ो'],
]

function phoneticWordToHindi(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return ''
  if (COMMON_HINDI_NAMES[w]) return COMMON_HINDI_NAMES[w]

  let out = ''
  let i = 0
  let prevWasConsonant = false

  while (i < w.length) {
    let matchedVowel = null
    for (const v of VOWELS) {
      if (w.startsWith(v[0], i)) {
        matchedVowel = v
        break
      }
    }
    if (matchedVowel) {
      out += prevWasConsonant ? matchedVowel[2] : matchedVowel[1]
      i += matchedVowel[0].length
      prevWasConsonant = false
      continue
    }

    let matchedCons = null
    for (const c of CONSONANTS) {
      if (w.startsWith(c[0], i)) {
        matchedCons = c
        break
      }
    }
    if (matchedCons) {
      if (prevWasConsonant) out += '्'
      out += matchedCons[1]
      i += matchedCons[0].length
      prevWasConsonant = true
      continue
    }

    i += 1
    prevWasConsonant = false
  }
  return out
}

export function transliterateNameToHindi(name) {
  const clean = String(name || '').trim()
  if (!clean) return ''
  const lower = clean.toLowerCase()
  if (
    lower === 'guest' ||
    lower === 'anonymous' ||
    lower === 'reader' ||
    lower === 'student' ||
    lower === 'guest reader'
  ) {
    return ''
  }
  const firstToken = clean.split(/\s+/)[0].slice(0, 24)
  if (!firstToken) return ''
  if (DEVANAGARI_RE.test(firstToken)) return firstToken
  return phoneticWordToHindi(firstToken) || firstToken
}

function getEnglishFirstName(name) {
  const clean = String(name || '').trim()
  if (!clean) return 'Friend'
  const lower = clean.toLowerCase()
  if (
    lower === 'guest' ||
    lower === 'anonymous' ||
    lower === 'reader' ||
    lower === 'student' ||
    lower === 'guest reader'
  ) {
    return 'Friend'
  }
  return clean.split(/\s+/)[0].slice(0, 24) || 'Friend'
}

const BROKEN_TECH_RE =
  /(\b(not\s+open|not\s+work|broken|error|404|fail|failed|issue|problem|nahi\s+khul|nhi\s+khul|nahi\s+chal|kam\s+nahi|kaam\s+nahi|load\s+nahi)\b|नहीं\s*खुल|नहीं\s*चल|काम\s*नहीं|लोड\s*नहीं|खुल\s*नहीं|दिख\s*नहीं)/i

const ERROR_CONTENT_RE =
  /(\b(wrong|mistake|incorrect|typo|correction|galat|galti|sudhar)\b|गलत|ग़लती|गलती|त्रुटि|सुधार|सही\s*नहीं|सही\s*उत्तर)/i

const PDF_RE =
  /(\b(pdf|notes|download|link|drive|ebook|book|material|file|chahiye|milega)\b|पीडीएफ|नोट्स|डाउनलोड|लिंक|किताब|पुस्तक|फाइल)/i

const EXAM_RE =
  /(\b(exam|date|dates|syllabus|admit|result|vacancy|notification|schedule|cutoff|cut\s*off)\b|परीक्षा|तिथि|सिलेबस|एडमिट|रिजल्ट|भर्ती|नोटिफिकेशन|फॉर्म)/i

const QUIZ_RE =
  /(\b(quiz|test|question|questions|answer|answers|score|rank|option|options|mcq|oneliner|sawal|jawab|uttar)\b|क्विज़|क्विज|टेस्ट|प्रश्न|सवाल|उत्तर|जवाब|विकल्प|स्कोर|रैंक)/i

const REQUEST_RE =
  /(\b(please|pls|plz|upload|add|make|create|post|provide|share|banao|daalo|dalo|bhejo|ncert|history|geography|polity|science)\b|कृपया|अपलोड|बनाओ|बनाइए|डालिए|जोड़ें|चाहिए|वीडियो|क्लास|भेजो|दीजिए)/i

const GREETING_RE =
  /^(\s*(hi+|hello|hey|namaste|namaskar|pranam|good\s*(morning|afternoon|evening)|ram\s*ram|jai\s*hind)\b|नमस्ते|नमस्कार|प्रणाम|राम\s*राम|जय\s*हिंद)/i

const THANKS_RE =
  /(\b(thanks|thank\s*you|thx|nice|good|great|awesome|helpful|super|best|amazing|wonderful|excellent|love|appreciated|bahut\s*achha|achha|accha|badhiya|badiya|shukriya|dhanyawad|dhanyavad|mast|zabardast|jhakas)\b|धन्यवाद|शुक्रिया|आभार|अच्छा|अच्छी|बढ़िया|शानदार|मस्त|उपयोगी|लाजवाब|सुपर|बहुत\s*अच्छा|सराहनीय)/i

const QUESTION_RE =
  /(\?|\b(what|when|where|why|how|which|who|can|could|will|is|are|kab|kya|kaise|kaha|kahan|kyu|kyon|batao|bataiye)\b|क्या|कब|कहाँ|कहां|क्यों|कैसे|कौन|बताएं|बताइए)/i

function extractPostShortTitle(postTitle) {
  const clean = String(postTitle || '').trim()
  if (!clean || clean.toLowerCase() === 'untitled post') return ''
  return clean.length > 42 ? `${clean.slice(0, 40).trim()}…` : clean
}

function extractTopicSnippet(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const words = clean.split(' ').filter((w) => w.length > 1)
  if (words.length <= 5) return clean
  return `${words.slice(0, 5).join(' ')}…`
}

export const AUTO_REPLY_SUGGESTION_COUNT = 100

export const AUTO_REPLY_CATEGORIES = [
  { id: 'general', label: 'जनरल रिप्लाई' },
  { id: 'comment_based', label: 'कमेंट आधारित' },
  { id: 'website_info', label: 'वेबसाइट विवरण आधारित' },
  { id: 'hindi_quotes', label: 'हिंदी प्रेरक सूक्ति/शेर/कविता' },
  { id: 'english_quotes', label: 'English Quotes' },
]

function buildGeneralReplies(addr) {
  const greetings = [
    `नमस्ते ${addr}!`,
    `सादर नमस्कार ${addr}!`,
    `हार्दिक स्वागत है ${addr}!`,
    `आभार ${addr}!`,
    `बहुत-बहुत धन्यवाद ${addr}!`,
    `प्रणाम ${addr}!`,
    `सप्रेम नमस्ते ${addr}!`,
    `शुक्रिया ${addr}!`,
    `दिल से धन्यवाद ${addr}!`,
    `अभिनंदन ${addr}!`,
  ]
  const middles = [
    'Swadhyay परिवार से जुड़ने के लिए आपका हृदय से आभार।',
    'आपकी उपस्थिति और स्नेह हमारे लिए अत्यंत मूल्यवान है।',
    'आपका संदेश पढ़कर हमें बहुत प्रसन्नता हुई।',
    'आप जैसे नियमित पाठकों का साथ ही हमारी सबसे बड़ी शक्ति है।',
    'Swadhyay पर आपका विश्वास हमारे लिए सदैव प्रेरणादायक है।',
    'आपकी सक्रिय भागीदारी के लिए हम आभारी हैं।',
    'नियमित अध्ययन और अभ्यास के लिए आपका जुड़ना सराहनीय है।',
    'आपका स्नेह और प्रोत्साहन हमें और बेहतर करने की ऊर्जा देता है।',
    'हमेशा की तरह आपका स्वागत है और आपके जुड़ाव के लिए धन्यवाद।',
    'आपकी प्रतिक्रिया पाकर टीम को बहुत अच्छा लगा।',
  ]
  const closings = [
    'सदैव स्वस्थ रहें और प्रगति के पथ पर आगे बढ़ते रहें!',
    'आपका दिन शुभ और मंगलमय हो!',
    'आने वाले समय में भी ऐसे ही जुड़े रहें।',
    'आपकी सभी मनोकामनाएं और लक्ष्य शीघ्र पूर्ण हों!',
    'ईश्वर आपको उत्तम स्वास्थ्य और अपार सफलता प्रदान करे।',
    'अध्ययन की यह लय सदैव बनी रहे, यही शुभकामना है।',
    'आपका उत्साह ऐसे ही बना रहे!',
    'सफलता सदैव आपके कदम चूमे, यही मंगलकामना है।',
    'किसी भी सहायता के लिए आप बेझिझक लिख सकते हैं।',
    'उज्ज्वल भविष्य के लिए अनंत शुभकामनाएं!',
  ]

  const list = []
  for (let i = 0; i < 100; i += 1) {
    const g = greetings[i % greetings.length]
    const m = middles[Math.floor(i / 10) % middles.length]
    const c = closings[(i + Math.floor(i / 10) * 3) % closings.length]
    list.push(`${g} ${m} ${c}`)
  }
  return list
}

function buildCommentBasedReplies(addr, comment) {
  const text = String(comment?.text || comment?.message || '').trim()
  const postRef = extractPostShortTitle(comment?.postTitle)
  const postContext = postRef ? ` (${postRef})` : ''
  const topicSnippet = extractTopicSnippet(text)
  const topicContext = topicSnippet ? `"${topicSnippet}"` : 'आपके विषय'

  let intent = 'general'
  if (BROKEN_TECH_RE.test(text)) intent = 'tech_issue'
  else if (ERROR_CONTENT_RE.test(text)) intent = 'error'
  else if (PDF_RE.test(text)) intent = 'pdf'
  else if (EXAM_RE.test(text)) intent = 'exam'
  else if (QUIZ_RE.test(text)) intent = 'quiz'
  else if (REQUEST_RE.test(text)) intent = 'request'
  else if (QUESTION_RE.test(text)) intent = 'question'
  else if (THANKS_RE.test(text)) intent = 'thanks'
  else if (GREETING_RE.test(text)) intent = 'greeting'

  const intentLeads = {
    tech_issue: [
      `${addr}, ${topicContext} से जुड़ी तकनीकी समस्या बताने के लिए धन्यवाद। हम इसे तुरंत जांचकर ठीक कर रहे हैं।`,
      `क्षमा करें ${addr}! ${postContext || 'इस पेज'} पर आई असुविधा के लिए खेद है; तकनीकी टीम इसे अभी ठीक कर रही है।`,
      `धन्यवाद ${addr}, आपकी सूचना हमारे लिए बहुत उपयोगी है। कृपया कुछ समय बाद पेज रिफ्रेश करके देखें।`,
      `${addr}, समस्या की जानकारी देने के लिए आभार। यदि फिर भी दिक्कत आए तो ब्राउज़र व डिवाइस का नाम बताएं।`,
      `बहुत शुक्रिया ${addr}! हम यह सुनिश्चित कर रहे हैं कि ${postContext || 'कंटेंट'} सभी डिवाइस पर बिना रुकावट खुले।`,
    ],
    error: [
      `${addr}, ${topicContext} की ओर ध्यान दिलाने के लिए हार्दिक धन्यवाद! हम इसे प्रमाणिक स्रोत से जांचकर अभी सुधार रहे हैं।`,
      `बहुत-बहुत आभार ${addr}! आपकी बारीक नज़र कंटेंट को 100% सटीक बनाए रखने में मदद करती है।`,
      `धन्यवाद ${addr}! ${postContext || 'इस प्रश्न'} से जुड़े सुधार पर तुरंत कार्य किया जा रहा है।`,
      `${addr}, सटीक सुधार के लिए शुक्रिया! तथ्यों की शुद्धता हमारी सर्वोच्च प्राथमिकता है।`,
      `आभार ${addr}, ऐसी ही रचनात्मक प्रतिक्रिया देते रहें ताकि सभी विद्यार्थियों को त्रुटिरहित सामग्री मिले।`,
    ],
    pdf: [
      `नमस्ते ${addr}! ${postContext || 'संबंधित विषय'} के नोट्स व PDF आप वेबसाइट के Notes / Download सेक्शन से सीधे प्राप्त कर सकते हैं।`,
      `धन्यवाद ${addr}! ${topicContext} से जुड़ी अध्ययन सामग्री और PDF जल्द ही और व्यवस्थित रूप से उपलब्ध कराई जा रही है।`,
      `${addr}, यदि किसी PDF के डाउनलोड में दिक्कत हो तो कृपया बताएं, हम सीधा लिंक अपडेट कर देंगे।`,
      `आभार ${addr}! स्व-अध्ययन के लिए सभी महत्वपूर्ण नोट्स और प्रैक्टिस सेट PDF रूप में भी तैयार किए जा रहे हैं।`,
      `शुक्रिया ${addr}! नियमित अपडेट के लिए वेबसाइट से जुड़े रहें और परीक्षा की तैयारी को धार देते रहें।`,
    ],
    exam: [
      `नमस्ते ${addr}! ${topicContext} व परीक्षा तिथियों की ताज़ा जानकारी के लिए वेबसाइट का Exam Dates सेक्शन देखते रहें।`,
      `धन्यवाद ${addr}! परीक्षा तिथि, सिलेबस और लाइव काउंटडाउन से जुड़े सभी अपडेट नियमित रूप से यहाँ जोड़े जाते हैं।`,
      `${addr}, लक्ष्य पर नज़र बनाए रखें! सही रणनीति और नियमित अभ्यास से आप आगामी परीक्षा में निश्चित सफल होंगे।`,
      `आभार ${addr}! आगामी परीक्षा के लिए आपको ढेरों शुभकामनाएं — गुड लक!`,
      `शुक्रिया ${addr}! परीक्षा की तैयारी के दौरान समय प्रबंधन और मॉक टेस्ट का अभ्यास लगातार जारी रखें।`,
    ],
    quiz: [
      `बहुत बढ़िया ${addr}! ${postContext || 'इस क्विज़'} में आपकी सक्रिय भागीदारी सराहनीय है। नियमित अभ्यास ही सफलता की कुंजी है!`,
      `धन्यवाद ${addr}! ${topicContext} पर आधारित यह क्विज़ आपकी तैयारी को और मजबूत बनाएगा — ऑल द बेस्ट!`,
      `${addr}, क्विज़ हल करने के बाद गलत हुए प्रश्नों का विश्लेषण ज़रूर करें, इससे स्कोर तेजी से बढ़ता है।`,
      `आभार ${addr}! आपका प्रयास शानदार है, ऐसे ही अभ्यास करते रहें और अपनी रैंक को और ऊपर ले जाएं।`,
      `शुक्रिया ${addr}! प्रत्येक प्रश्न को ध्यान से पढ़कर अभ्यास करने से परीक्षा में आत्मविश्वास बढ़ता है। गुड लक!`,
    ],
    request: [
      `नमस्ते ${addr}! ${topicContext} से जुड़ा आपका सुझाव हमने नोट कर लिया है। जल्द ही इस पर सामग्री जोड़ी जाएगी।`,
      `धन्यवाद ${addr}! आपकी मांग के अनुरूप ${postContext || 'नए विषय'} पर उपयोगी कंटेंट तैयार किया जा रहा है।`,
      `${addr}, पाठकों की आवश्यकता ही हमारी प्राथमिकता है — आपका सुझाव टीम तक पहुंचा दिया गया है।`,
      `आभार ${addr}! ऐसे ही बताएं कि आप आगे किस विषय पर क्विज़ या नोट्स चाहते हैं।`,
      `शुक्रिया ${addr}! जल्द ही वेबसाइट पर नया और परीक्षा-उपयोगी कंटेंट लाइव होगा। तैयारी जारी रखें!`,
    ],
    question: [
      `नमस्ते ${addr}! ${topicContext} के बारे में पूछने के लिए धन्यवाद। इसका स्पष्ट विवरण संबंधित पोस्ट व व्याख्या में उपलब्ध है।`,
      `धन्यवाद ${addr}! आपका प्रश्न बहुत अच्छा है — इसे सरल भाषा में स्पष्ट करने के लिए हम व्याख्या को और बेहतर बना रहे हैं।`,
      `${addr}, किसी भी अवधारणा को समझने में जिज्ञासा सबसे जरूरी है। ऐसे ही प्रश्न पूछते रहें, गुड लक!`,
      `आभार ${addr}! आपके सवाल से अन्य विद्यार्थियों को भी सीखने में मदद मिलेगी।`,
      `शुक्रिया ${addr}! यदि और स्पष्टीकरण चाहिए तो कृपया विस्तार से लिखें, हम अवश्य सहायता करेंगे।`,
    ],
    thanks: [
      `हार्दिक धन्यवाद ${addr}! ${postContext || 'हमारी सामग्री'} आपको उपयोगी लगी, यह जानकर बहुत खुशी हुई। बेस्ट ऑफ लक!`,
      `आभार ${addr}! आपके उत्साहवर्धक शब्द हमें और बेहतर कंटेंट बनाने की प्रेरणा देते हैं।`,
      `बहुत-बहुत शुक्रिया ${addr}! आपका स्नेह और विश्वास ही हमारी सबसे बड़ी पूंजी है। उज्ज्वल भविष्य की शुभकामनाएं!`,
      `धन्यवाद ${addr}! आपकी तैयारी इसी तरह शानदार चलती रहे और आप अपने लक्ष्य को प्राप्त करें, यही कामना है।`,
      `${addr}, आपके सुंदर कमेंट के लिए दिल से आभार! आगे भी ऐसे ही मन लगाकर पढ़ते रहें। गुड लक!`,
    ],
    greeting: [
      `नमस्ते ${addr}! आपका हार्दिक स्वागत है। आशा है आपकी पढ़ाई और तैयारी बेहतरीन चल रही होगी — गुड लक!`,
      `सादर नमस्कार ${addr}! Swadhyay परिवार में आपका स्वागत है। आपकी सफलता के लिए शुभकामनाएं!`,
      `प्रणाम ${addr}! आज के अध्ययन और अभ्यास के लिए आपको ढेर सारी शुभकामनाएं।`,
      `सप्रेम नमस्ते ${addr}! आपका दिन शुभ हो और आज की पढ़ाई अत्यंत फलदायी रहे।`,
      `नमस्कार ${addr}! आइए, आज कुछ नया सीखें और परीक्षा के एक कदम और करीब पहुंचें। ऑल द बेस्ट!`,
    ],
    general: [
      `नमस्ते ${addr}! ${postContext || 'इस पोस्ट'} पर अपने विचार साझा करने के लिए धन्यवाद। आपकी तैयारी के लिए शुभकामनाएं!`,
      `आभार ${addr}! आपका संदेश प्राप्त हुआ। नियमित अभ्यास से आप निश्चित रूप से शानदार सफलता पाएंगे — गुड लक!`,
      `धन्यवाद ${addr}! ${topicContext} पर आपकी प्रतिक्रिया हमारे लिए महत्वपूर्ण है। ऐसे ही आगे बढ़ते रहें!`,
      `शुक्रिया ${addr}! आपका जुड़ाव हमें प्रेरित करता है। आगामी परीक्षाओं के लिए ऑल द बेस्ट!`,
      `${addr}, आपकी लगन और उत्साह प्रशंसनीय है। सदैव सकारात्मक रहें और निरंतर अभ्यास करते रहें!`,
    ],
  }

  const goodLuckTail = [
    'आगामी परीक्षा में शानदार सफलता के लिए हार्दिक शुभकामनाएं (Best of Luck)!',
    'आपकी मेहनत और समर्पण निश्चित रूप से रंग लाएगा — गुड लक!',
    'ईश्वर करे आप अपने लक्ष्य को शीघ्र प्राप्त करें। ऑल द बेस्ट!',
    'निरंतर अभ्यास करते रहें, जीत आपकी ही होगी — शुभकामनाएं!',
    'आपका आत्मविश्वास और अध्ययन ऐसे ही बना रहे — बेस्ट विशेज़!',
    'पूरी Swadhyay टीम की ओर से आपके उज्ज्वल भविष्य के लिए मंगलकामनाएं!',
    'कदम-दर-कदम आप सफलता के करीब पहुंच रहे हैं — आगे बढ़ते रहें!',
    'सही दिशा में किया गया प्रयास कभी व्यर्थ नहीं जाता — ऑल द बेस्ट!',
    'हमेशा की तरह फोकस बनाए रखें और पूरे जोश के साथ तैयारी करें!',
    'परीक्षा में उत्कृष्ट प्रदर्शन के लिए ढेरों शुभकामनाएं!',
    'हर दिन थोड़ा-थोड़ा अभ्यास आपको विजेता बनाएगा — गुड लक!',
    'आपकी जिज्ञासा और लगन आपको शीर्ष पर पहुंचाएगी!',
    'धैर्य और परिश्रम के साथ जुटे रहें, सफलता निश्चित है!',
    'आने वाला हर दिन आपके लिए नई प्रगति लेकर आए, यही शुभकामना है!',
    'आप जैसे मेहनती विद्यार्थी ही दूसरों के लिए मिसाल बनते हैं — शुभकामनाएं!',
    'किसी भी विषय में संदेह हो तो निसंकोच लिखें — आपकी सफलता हमारी खुशी है!',
    'खुद पर भरोसा रखें, आप हर चुनौती को पार कर सकते हैं — गुड लक!',
    'आपके स्कोर और रैंक में निरंतर सुधार हो, यही हमारी कामना है!',
    'लक्ष्य बड़ा है तो प्रयास भी शानदार होना चाहिए — ऑल द बेस्ट!',
    'आपका यह अध्ययन सफर सुखद और सफल हो, हार्दिक शुभकामनाएं!',
  ]

  const leads = intentLeads[intent] || intentLeads.general
  const list = []
  for (let i = 0; i < 100; i += 1) {
    const lead = leads[i % leads.length]
    const tail = goodLuckTail[Math.floor(i / leads.length) % goodLuckTail.length]
    list.push(`${lead} ${tail}`)
  }
  return list
}

function buildWebsiteInfoReplies(addr) {
  const openings = [
    `नमस्ते ${addr}!`,
    `धन्यवाद ${addr}!`,
    `आभार ${addr}!`,
    `शुक्रिया ${addr}!`,
    `${addr}, एक उपयोगी जानकारी:`,
  ]

  const features = [
    'Swadhyay पर आप हर विषय के इंटरैक्टिव क्विज़ (Quiz) दे सकते हैं और तुरंत अपना स्कोर व सही उत्तरों की व्याख्या देख सकते हैं।',
    'कम समय में तेज़ रिवीज़न के लिए प्रत्येक क्विज़ के साथ "1-लाइनर (One-Liner)" मोड उपलब्ध है, जिसे आप फुलस्क्रीन में पढ़ सकते हैं।',
    'कक्षा 6 से 12 तक के NCERT आधारित महत्वपूर्ण प्रश्न और अध्यायवार क्विज़ "NCERT" सेक्शन में व्यवस्थित रूप से उपलब्ध हैं।',
    'पिछली परीक्षाओं के प्रश्नपत्रों (PYQ) का अभ्यास करने से आपको परीक्षा के वास्तविक पैटर्न और कठिनाई स्तर को समझने में मदद मिलती है।',
    'Notes & Study Materials सेक्शन में परीक्षा-उपयोगी संक्षिप्त नोट्स और PDF सामग्री उपलब्ध है, जिसे आप कभी भी डाउनलोड कर सकते हैं।',
    'Practice Set सेक्शन में नेगेटिव मार्किंग के साथ वास्तविक परीक्षा जैसा अनुभव लेकर अपनी सटीकता (Accuracy) जांच सकते हैं।',
    'वेबसाइट के "My Profile" सेक्शन में आपको बिना ईमेल-पासवर्ड के एक Unique ID (6/8 अंक) मिलती है, जिससे आपका पूरा डेटा सुरक्षित रहता है।',
    'अपनी Unique ID की मदद से आप किसी भी नए मोबाइल या कंप्यूटर पर अपने बुकमार्क, डाउनलोड, स्कोर और प्रोफ़ाइल को तुरंत वापस पा सकते हैं।',
    'Global Leaderboard व Quiz Leaderboard पर आप अपनी All India Rank (AIR) देख सकते हैं और अन्य विद्यार्थियों से अपनी तैयारी की तुलना कर सकते हैं।',
    'कठिन या महत्वपूर्ण प्रश्नों को आप क्विज़ के दौरान Bookmark कर सकते हैं और बाद में एक साथ उनका रिवीज़न कर सकते हैं।',
    'Hindi Text-to-Voice (सुनकर पढ़ें) फीचर की मदद से आप प्रश्नों और 1-लाइनर को ऑडियो के रूप में सुनकर भी याद कर सकते हैं।',
    'Exam Dates & Timer सेक्शन में विभिन्न भर्ती परीक्षाओं की आवेदन तिथि, अंतिम तिथि और लाइव काउंटडाउन एक ही स्थान पर दिखता है।',
    'क्विज़ के दौरान यदि किसी प्रश्न या उत्तर में कोई संदेह लगे, तो आप "Report Question" बटन से सीधे उसका विवरण भेज सकते हैं।',
    'प्रत्येक क्विज़ को आप सीधे WhatsApp या Telegram पर अपने दोस्तों और स्टडी ग्रुप के साथ एक क्लिक में शेयर कर सकते हैं।',
    'Swadhyay पर डार्क मोड (Dark Mode) और लाइट मोड दोनों उपलब्ध हैं, ताकि रात में पढ़ाई करते समय आँखों पर ज़ोर न पड़े।',
    'पोस्ट और आर्टिकल सेक्शन में विस्तृत लेख, मानचित्र/चार्ट और महत्वपूर्ण तथ्य सरल हिंदी भाषा में प्रस्तुत किए गए हैं।',
    'हर क्विज़ के बाद "Solutions" टैब में प्रत्येक प्रश्न का विस्तृत स्पष्टीकरण (Explanation) पढ़कर अपने कॉन्सेप्ट पक्के कर सकते हैं।',
    'आप My Profile में अपनी पसंद की 6 या 8 अंकों की कस्टम Unique ID भी सेट कर सकते हैं, ताकि उसे याद रखना आसान हो।',
    'वेबसाइट का हर कंटेंट स्व-अध्ययन (Self-Study) को ध्यान में रखकर बनाया गया है — तेज़, विज्ञापन-मुक्त अनुभव और मोबाइल-फ्रेंडली डिज़ाइन के साथ।',
    'नियमित रूप से जोड़े जाने वाले नए क्विज़, नोट्स और परीक्षा अपडेट्स के लिए वेबसाइट के होमपेज और नोटिफिकेशन बेल पर नज़र बनाए रखें।',
  ]

  const list = []
  for (let i = 0; i < 100; i += 1) {
    const o = openings[i % openings.length]
    const f = features[Math.floor(i / openings.length) % features.length]
    list.push(`${o} ${f}`)
  }
  return list
}

const HINDI_QUOTES_POOL = [
  'लहरों से डरकर नौका पार नहीं होती, कोशिश करने वालों की कभी हार नहीं होती।',
  'मंज़िल उन्हीं को मिलती है जिनके सपनों में जान होती है, पंख से कुछ नहीं होता हौसलों से उड़ान होती है।',
  'रख हौसला वो मंज़र भी आएगा, प्यासे के पास चलकर समंदर भी आएगा; थककर न बैठ ऐ मंज़िल के मुसाफ़िर, मंज़िल भी मिलेगी और मिलने का मज़ा भी आएगा!',
  'करत-करत अभ्यास के जड़मति होत सुजान, रसरी आवत जात ते सिल पर परत निसान।',
  'सपने वो नहीं जो आप सोते वक्त देखते हैं, सपने वो हैं जो आपको सोने नहीं देते।',
  'उद्यमेन हि सिध्यन्ति कार्याणि न मनोरथैः — केवल सोचने से नहीं, निरंतर परिश्रम से ही लक्ष्य सिद्ध होते हैं।',
  'परिंदों को मंज़िल मिलेगी यकीनन, ये फैले हुए उनके पर बोलते हैं; अक्सर वो लोग खामोश रहते हैं, ज़माने में जिनके हुनर बोलते हैं।',
  'असफलता एक चुनौती है, इसे स्वीकार करो; क्या कमी रह गई देखो और सुधार करो।',
  'विद्या ददाति विनयं, विनयाद् याति पात्रताम् — विद्या विनय देती है और विनय से ही योग्यता आती है।',
  'मुश्किलें दिलों के इरादे आज़माती हैं, स्वप्न के पर्दे निगाहों से हटाती हैं; हौसला मत हार गिर कर ओ मुसाफ़िर, ठोकरें इंसान को चलना सिखाती हैं।',
  'जो समय की कद्र करता है, समय एक दिन उसकी किस्मत बदल देता है।',
  'नन्ही चींटी जब दाना लेकर चलती है, चढ़ती दीवारों पर सौ बार फिसलती है; आखिर उसकी मेहनत बेकार नहीं होती।',
  'कामयाबी सुबह के जैसी होती है, मांगने पर नहीं जागने पर मिलती है।',
  'खोल दे पंख मेरे कहता है परिंदा, अभी और उड़ान बाकी है; ज़मीन नहीं है मंज़िल मेरी, अभी पूरा आसमान बाकी है!',
  'जहाँ चाह, वहाँ राह — दृढ़ इच्छाशक्ति हर कठिन रास्ते को आसान बना देती है।',
  'सफलता का कोई शॉर्टकट नहीं होता, यह केवल मेहनत, धैर्य और सही दिशा के अभ्यास से मिलती है।',
  'तू रख यकीन बस अपने इरादों पर, तेरी हार तेरे हौसलों से तो बड़ी नहीं होगी।',
  'किताबें वे दोस्त हैं जो कभी साथ नहीं छोड़तीं और हमेशा आगे बढ़ने का रास्ता दिखाती हैं।',
  'जितना कठिन संघर्ष होगा, जीत उतनी ही शानदार होगी।',
  'बुझी शमा भी जल सकती है, तूफानों से कश्ती भी निकल सकती है; होके मायूस यूं न अपने इरादे बदल, तेरी किस्मत कभी भी बदल सकती है।',
  'हर दिन एक नया अवसर है, कल से थोड़ा बेहतर बनने का।',
  'धैर्य और निरंतरता वह चाबी है जिससे कठिन से कठिन परीक्षा का ताला भी खुल जाता है।',
  'सफल लोग कोई अलग काम नहीं करते, वे हर काम को अलग और बेहतर ढंग से करते हैं।',
  'मंज़िलें क्या हैं रास्ता क्या है, हौसला हो तो फासला क्या है!',
  'ज्ञान वह निवेश है जिसका लाभ जीवन भर मिलता है।',
  'कोशिश आखिरी सांस तक करनी चाहिए, या तो लक्ष्य हासिल होगा या अनुभव — दोनों ही अमूल्य हैं।',
  'जब इरादा बना लिया ऊँची उड़ान का, तो फिर देखना फिजूल है कद आसमान का।',
  'आलस्य से बड़ा कोई शत्रु नहीं और परिश्रम से बड़ा कोई मित्र नहीं।',
  'जिसने खुद को खर्च किया है, दुनिया ने उसी को इतिहास में याद किया है!',
  'सफलता की सबसे खास बात है कि वो मेहनत करने वालों पर फिदा हो जाती है।',
  'वक्त से लड़कर जो नसीब बदल दे, इंसान वही जो अपनी तकदीर बदल दे!',
  'एक छोटा सा कदम हर रोज़, एक दिन आपको आपकी सबसे बड़ी मंज़िल तक पहुँचा देगा।',
  'कांटों पर चलकर ही फूल खिलते हैं, संघर्ष की राह में ही सच्चे विजेता मिलते हैं।',
  'अपने लक्ष्य को इतना बड़ा बनाओ कि छोटी-छोटी बाधाएं खुद-ब-खुद रास्ता छोड़ दें।',
  'अभ्यास ही आत्मविश्वास की जननी है — जितने अधिक प्रश्न हल करेंगे, परीक्षा उतनी आसान लगेगी।',
  'ज़िंदगी में रिस्क लेने से कभी मत डरो — या तो जीत मिलेगी, और हार भी गए तो सीख मिलेगी।',
  'सूरज की तरह चमकना है तो पहले सूरज की तरह तपना सीखो।',
  'भीड़ हमेशा उस रास्ते पर चलती है जो आसान लगता है, पर अपना रास्ता खुद बनाने वाले ही आगे निकलते हैं।',
  'असंभव शब्द केवल कायरों के शब्दकोश में होता है — दृढ़ निश्चय से हर परीक्षा जीती जा सकती है।',
  'ना पूछ कि मेरी मंज़िल कहाँ है, अभी तो सफर का इरादा किया है; न हारूंगा हौसला चाहे कुछ भी हो जाए, ये मैंने खुद से वादा किया है!',
  'सही दिशा में किया गया छोटा प्रयास भी बड़े परिणाम देता है।',
  'जो पानी से नहाएगा वो सिर्फ लिबास बदल सकता है, लेकिन जो पसीने से नहाएगा वो इतिहास बदल सकता है!',
  'ज्ञान और अनुशासन के मेल से कोई भी लक्ष्य दूर नहीं रहता।',
  'कल को आसान बनाने के लिए आज आपको कड़ी मेहनत करनी ही पड़ेगी।',
  'हौसले बुलंद कर रास्तों पर चल दे, तुझे तेरा मुकाम मिल जाएगा; बढ़कर अकेला तू पहल कर देख, काफिला खुद बन जाएगा।',
  'पढ़ाई बोझ नहीं, बल्कि अपने सपनों को हकीकत में बदलने का सबसे सुंदर माध्यम है।',
  'हर पतंग को एक दिन आसमान छूकर दिखाना होता है — बस डोर मज़बूत रखिए!',
  'विश्वास वह शक्ति है जिससे उजड़ी हुई दुनिया में भी प्रकाश किया जा सकता है।',
  'छोटी-छोटी आदतें ही एक दिन बड़ा इतिहास रचती हैं।',
  'सपने सच करने के लिए बातों से नहीं, रातों से लड़ना पड़ता है।',
  'जहाँ प्रयत्न की ऊँचाई अधिक होती है, वहाँ नसीब को भी झुकना पड़ता है।',
  'सिर्फ हंगामा खड़ा करना मेरा मकसद नहीं, मेरी कोशिश है कि ये सूरत बदलनी चाहिए!',
  'अनुभव और ज्ञान कभी बेकार नहीं जाते — आज पढ़ा हुआ एक-एक शब्द परीक्षा हॉल में आपका संबल बनेगा।',
  'अगर आप उड़ नहीं सकते तो दौड़ें, दौड़ नहीं सकते तो चलें — बस आगे बढ़ते रहें!',
  'लक्ष्य पर नज़र और मेहनत पर भरोसा — यही विजेताओं की पहचान है।',
  'चुनौतियाँ ही ज़िंदगी को रोचक बनाती हैं और उन पर जीत ही ज़िंदगी को सार्थक बनाती है।',
  'अंधेरा कितना भी घना हो, एक छोटा सा दीपक उसे हराने के लिए काफी होता है — ज्ञान वही दीपक है।',
  'जीत की खातिर बस जुनून चाहिए, जिसमें उबाल हो ऐसा खून चाहिए; ये आसमान भी आएगा ज़मीन पर, बस इरादों में जीत की गूंज चाहिए!',
  'जो बीत गया उसे भूलकर आने वाले कल को अपनी मेहनत से संवारें।',
  'ईमानदारी से किया गया परिश्रम कभी उधार नहीं रखता — वह सूद समेत सफलता वापस लौटाता है।',
  'उठो, जागो और तब तक मत रुको जब तक लक्ष्य प्राप्त न हो जाए।',
  'मेहनत इतनी खामोशी से करो कि सफलता शोर मचा दे।',
  'जब तक आप अपनी समस्याओं की वजह दूसरों को मानते रहेंगे, तब तक आप उन्हें मिटा नहीं पाएंगे — खुद पर काम करें।',
  'महान कार्य ताकत से नहीं, बल्कि लगातार किए गए प्रयास से पूरे होते हैं।',
  'जिस व्यक्ति ने कभी गलती नहीं की, उसने कभी कुछ नया करने की कोशिश नहीं की।',
  'समय और शिक्षा का सही उपयोग ही व्यक्ति को सफल बनाता है।',
  'यदि आप सही हैं तो कुछ साबित करने की कोशिश न करें, बस सही बने रहें — वक्त खुद गवाही देगा।',
  'किस्मत मौका देती है, लेकिन मेहनत सबको चौंका देती है।',
  'समुंदर को घमंड था अपने बड़े होने पर, और एक छोटा सा दिया तैरकर पार हो गया — हौसला बड़ा रखिए!',
  'तजुर्बा उम्र से नहीं, बल्कि हालातों से लड़कर आता है।',
  'राह संघर्ष की जो चलता है, वही संसार को बदलता है; जिसने रातों से जंग जीती है, सुबह सूर्य बनकर वही चमकता है!',
  'शिक्षा सबसे शक्तिशाली हथियार है, जिससे आप दुनिया को बदल सकते हैं।',
  'हर सुबह एक नया जन्म है — आज आप क्या करते हैं, यही सबसे ज्यादा मायने रखता है।',
  'कमज़ोर लोग तब रुकते हैं जब वे थक जाते हैं, और विजेता तब रुकते हैं जब वे जीत जाते हैं।',
  'धूप कितनी भी तेज़ हो, समंदर कभी सूखा नहीं करते — अपनी हिम्मत को समंदर जैसा रखिए।',
  'सफलता की राह में कठिनाइयाँ तो आएंगी ही, पर रुक जाना कोई विकल्प नहीं है।',
  'जो लोग अपनी सोच नहीं बदल सकते, वे कुछ भी नहीं बदल सकते।',
  'अगर तुम सूरज की तरह चमकना चाहते हो, तो पहले खुद को अनुशासन की आग में तपाओ।',
  'पानी में तस्वीर बना सकते हो तुम, कलाम को शमशीर बना सकते हो तुम; कायर हैं वो जो तकदीर पे रोते हैं, जैसी चाहो वैसी तकदीर बना सकते हो तुम!',
  'इंतज़ार करने वालों को सिर्फ उतना ही मिलता है, जितना कोशिश करने वाले छोड़ देते हैं।',
  'बड़ा सोचो, जल्दी शुरू करो और कभी हार मत मानो।',
  'ज्ञान बिना कर्म के बोझ है, और कर्म बिना ज्ञान के अंधा है।',
  'जब दुनिया कहे कि तुम नहीं कर सकते, तब मुस्कुराकर अपनी मेहनत दोगुनी कर दो।',
  'सफल होने के लिए पागलपन और जुनून दोनों ज़रूरी हैं — शांत मन से निरंतर प्रयास करते रहें।',
  'कोई भी लक्ष्य मनुष्य के साहस से बड़ा नहीं, हारा वही जो लड़ा नहीं!',
  'आज की पढ़ाई और आज का त्याग ही कल का सम्मान और गौरव बनेगा।',
  'खुदी को कर बुलंद इतना कि हर तकदीर से पहले, खुदा बंदे से खुद पूछे बता तेरी रज़ा क्या है।',
  'हार और जीत आपकी सोच पर निर्भर करती है — मान लो तो हार होगी, ठान लो तो जीत होगी!',
  'सफलता के लिए सबसे पहले खुद पर विश्वास करना सीखें, बाकी रास्ते अपने आप खुल जाते हैं।',
  'अच्छे दिनों के लिए बुरे दिनों से लड़ना पड़ता है — डटे रहिए!',
  'दीपक खुद जलकर दूसरों को रोशनी देता है, वैसे ही मेहनत खुद को तपाकर जीवन को रोशन करती है।',
  'जिंदगी खेलती भी उसी के साथ है जो खिलाड़ी बेहतरीन होता है।',
  'कठिन परिश्रम का कोई विकल्प नहीं होता — यही सफलता का सबसे पक्का मार्ग है।',
  'मंज़िल मिले या न मिले, यह तो मुकद्दर की बात है; पर हम कोशिश भी न करें, यह तो गलत बात है!',
  'जब नाव जल में छोड़ दी, तूफान में ही मोड़ दी; दे दी चुनौती सिंधु को, फिर धार क्या मझधार क्या!',
  'हर बड़ा पेड़ कभी एक छोटे से बीज से ही शुरू होता है — अपने छोटे प्रयासों पर भरोसा रखें।',
  'सपनों को पाने के लिए समझदार नहीं, थोड़ा पागल और जुनूनी बनना पड़ता है।',
  'काम ऐसा करो कि पहचान बन जाए, हर कदम ऐसा चलो कि निशान बन जाए!',
  'जीवन में हमेशा सीखते रहिए, क्योंकि सीखना बंद तो जीतना बंद।',
  'प्रयत्नशील व्यक्ति के लिए इस संसार में कुछ भी असंभव नहीं है — आगे बढ़ते रहें!',
]

const ENGLISH_QUOTES_POOL = [
  'Success is not final, failure is not fatal: it is the courage to continue that counts.',
  'The future belongs to those who believe in the beauty of their dreams.',
  'Don’t watch the clock; do what it does. Keep going.',
  'Hard work beats talent when talent doesn’t work hard.',
  'Believe you can and you’re halfway there.',
  'Small daily improvements over time lead to stunning results.',
  'Education is the most powerful weapon which you can use to change the world.',
  'Push yourself, because no one else is going to do it for you.',
  'Great things never come from comfort zones.',
  'Dream it. Wish it. Do it.',
  'Success doesn’t just find you. You have to go out and get it.',
  'The harder you work for something, the greater you’ll feel when you achieve it.',
  'Dream bigger. Do bigger.',
  'Don’t stop when you’re tired. Stop when you’re done.',
  'Wake up with determination. Go to bed with satisfaction.',
  'Do something today that your future self will thank you for.',
  'Little things make big days.',
  'It’s going to be hard, but hard does not mean impossible.',
  'Don’t wait for opportunity. Create it.',
  'Sometimes we’re tested not to show our weaknesses, but to discover our strengths.',
  'The key to success is to focus on goals, not obstacles.',
  'Discipline is the bridge between goals and accomplishment.',
  'You don’t have to be great to start, but you have to start to be great.',
  'A little progress each day adds up to big results.',
  'Consistency is what transforms average into excellence.',
  'Stay focused, go after your dreams, and keep moving toward your goals.',
  'Your only limit is your mind.',
  'Work hard in silence, let your success be your noise.',
  'Start where you are. Use what you have. Do what you can.',
  'The secret of getting ahead is getting started.',
  'Every expert was once a beginner.',
  'Mistakes are proof that you are trying.',
  'Knowledge is power, and consistent practice turns knowledge into mastery.',
  'Doubt kills more dreams than failure ever will.',
  'Stay patient and trust your journey.',
  'Winners are not people who never fail, but people who never quit.',
  'Focus on being productive instead of busy.',
  'Success is the sum of small efforts, repeated day in and day out.',
  'Action is the foundational key to all success.',
  'Make each day your masterpiece.',
  'Opportunities don’t happen. You create them.',
  'There is no substitute for hard work.',
  'Learn as if you will live forever, live like you will die tomorrow.',
  'Your attitude determines your direction.',
  'Keep your eyes on the stars, and your feet on the ground.',
  'Strength grows in the moments when you think you can’t go on but you keep going anyway.',
  'You are capable of amazing things.',
  'Strive for progress, not perfection.',
  'Difficult roads often lead to beautiful destinations.',
  'Believe in yourself and all that you are.',
  'Don’t let what you cannot do interfere with what you can do.',
  'Success is not how high you have climbed, but how you make a positive difference.',
  'Fall seven times, stand up eight.',
  'If it doesn’t challenge you, it won’t change you.',
  'The best way to predict the future is to create it.',
  'Stay humble, work hard, be kind.',
  'Every accomplishment starts with the decision to try.',
  'Nothing will work unless you do.',
  'Don’t limit your challenges; challenge your limits.',
  'Turn your wounds into wisdom.',
  'Be stronger than your excuses.',
  'Motivation gets you going, but discipline keeps you growing.',
  'When you feel like quitting, remember why you started.',
  'Great minds discuss ideas; average minds discuss events.',
  'Success usually comes to those who are too busy to be looking for it.',
  'You miss 100% of the shots you don’t take.',
  'What you get by achieving your goals is not as important as what you become.',
  'Live as if you were to die tomorrow. Learn as if you were to live forever.',
  'Intelligence plus character—that is the goal of true education.',
  'An investment in knowledge pays the best interest.',
  'The roots of education are bitter, but the fruit is sweet.',
  'Genius is 1% inspiration and 99% perspiration.',
  'Do not go where the path may lead; go instead where there is no path and leave a trail.',
  'Keep going. Everything you need will come to you at the perfect time.',
  'With confidence, you have won before you have started.',
  'The difference between ordinary and extraordinary is that little extra.',
  'Success is walking from failure to failure with no loss of enthusiasm.',
  'Don’t wish it were easier. Wish you were better.',
  'If you want to shine like a sun, first burn like a sun.',
  'Patience, persistence, and perspiration make an unbeatable combination for success.',
  'One step at a time is all it takes to get there.',
  'Focus on your goal. Don’t look in any direction but ahead.',
  'Never stop learning, because life never stops teaching.',
  'Your future is created by what you do today, not tomorrow.',
  'Excellence is not an act, but a habit.',
  'Be the energy you want to attract.',
  'Good things come to people who wait, but better things come to those who go out and get them.',
  'The pain you feel today will be the strength you feel tomorrow.',
  'Quality is not an act, it is a habit.',
  'Do the best you can until you know better. Then when you know better, do better.',
  'Success is liking yourself, liking what you do, and liking how you do it.',
  'Hold the vision, trust the process.',
  'Great achievements require time, patience, and dedication.',
  'If you can dream it, you can do it.',
  'A goal without a plan is just a wish.',
  'Courage is one step ahead of fear.',
  'Stay curious, stay hungry for knowledge.',
  'Keep shining and keep learning every single day!',
  'Hardships often prepare ordinary people for an extraordinary destiny.',
  'Rise up, start fresh, see the bright opportunity in each new day.',
]

export function getCategorySuggestions(comment, categoryId = 'comment_based') {
  const hindiName = transliterateNameToHindi(comment?.authorName)
  const addr = hindiName ? `${hindiName} जी` : 'मित्र'
  const engName = getEnglishFirstName(comment?.authorName)

  if (categoryId === 'general') {
    return buildGeneralReplies(addr)
  }
  if (categoryId === 'website_info') {
    return buildWebsiteInfoReplies(addr)
  }
  if (categoryId === 'hindi_quotes') {
    const prefixes = ['धन्यवाद', 'आभार', 'नमस्ते', 'शुक्रिया', 'बहुत खूब']
    return HINDI_QUOTES_POOL.map(
      (quote, idx) => `${prefixes[idx % prefixes.length]} ${addr}! "${quote}"`,
    )
  }
  if (categoryId === 'english_quotes') {
    const prefixes = ['Thank you', 'Best wishes', 'Keep going', 'Stay inspired', 'Warm regards']
    return ENGLISH_QUOTES_POOL.map(
      (quote, idx) => `${prefixes[idx % prefixes.length]}, ${engName}! "${quote}"`,
    )
  }
  return buildCommentBasedReplies(addr, comment)
}

export function generateSuggestedReply(comment, variantIndex = 0, categoryId = 'comment_based') {
  const list = getCategorySuggestions(comment, categoryId)
  if (!list.length) return ''
  const idx = ((Number(variantIndex) || 0) % list.length + list.length) % list.length
  return list[idx]
}
