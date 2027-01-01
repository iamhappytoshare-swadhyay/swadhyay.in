import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import QuizSpeakerIcon from './QuizSpeakerIcon.jsx'
import { trackAnalyticsEvent } from '../services/analyticsService.js'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scrollLock.js'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Bookmark,
  Check,
  Clock,
  Eye,
  EyeOff,
  FastForward,
  FileText,
  Flag,
  HelpCircle,
  Home,
  Loader2,
  Menu,
  Moon,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  Send,
  Settings,
  Share2,
  Shuffle,
  Sparkles,
  Sun,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { collection, addDoc, getDoc, doc, serverTimestamp } from 'firebase/firestore'
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage'
import { db, storage } from '../firebase.js'
import { useAuth } from '../context/AuthContext.jsx'
import { PAUSE_AIR_LEADERBOARD, PAUSE_GLOBAL_LEADERBOARD } from '../config/featureFlags.js'
import { WORKER_API_URL } from '../config/constants.js'
import { listPublishedQuizzes, listQuizQuestions, normalizeQuestionRecord } from '../services/eduService.js'
import {
  BOOKMARK_CHANGED_EVENT,
  getEffectiveBookmarks,
  getQuizLeaderboardEntries,
  lookupStudentNameById,
  recordGlobalLeaderboardEntry,
  recordOneLinerRead,
  recordQuizLeaderboardEntry,
  saveQuizAttemptToD1,
  sendUserPresence,
  toggleUserBookmark,
  recordBookmarkedQuestionCorrectAttempt,
} from '../services/studentService.js'
import { formatExplanationText, renderMathInHtml } from '../utils/renderMathHtml.js'
import {
  clearWordHighlight,
  createWordHighlighter,
  loadTtsSettings,
  saveTtsSettings,
  speakOneLinerItems,
  stopAllSpeech,
  TTS_VOICE_PRESETS,
} from '../utils/hindiTts.js'
import { translateQuizContent } from '../utils/quizTranslator.js'
import { usePinchZoom } from '../utils/usePinchZoom.js'
import { exitFullscreenIfActive } from '../utils/fullscreen.js'
import { formatCategoryLabel } from '../utils/slugify.js'
import { getOrCreateStudentCode, getStoredStudentCode, getStoredStudentName, saveStudentName } from '../utils/studentCode.js'
import {
  isQuizConfettiEnabled,
  isQuizSoundMuted,
  launchCorrectConfetti,
  playCorrectSound,
  playWrongSound,
  setQuizConfettiEnabled,
  setQuizSoundMuted,
  triggerErrorVibration,
} from '../utils/quizFeedback.js'
import BookmarkedQuizModal from './BookmarkedQuizModal.jsx'
import '../styles/modernQuizPlayer.css'

const EXAM_TAG_KEYWORD_RE =
  /\b(?:UPSC|IAS|IPS|IFS|PCS|UPPCS|UPPSC|BPSC|MPPSC|RPSC|RAS|RTS|JPSC|UKPSC|HPSC|CGPSC|SSC|CGL|CHSL|MTS|CPO|GD|RRB|NTPC|ALP|REET|CTET|HTET|UPTET|BTET|PTET|NDA|CDS|AFCAT|UGC|NET|JRF|SBI|IBPS|RBI|LIC|PATWARI|VDO|SI|CONSTABLE|POLICE|RAILWAY|RO\/ARO|ARO|PET|LEKHPAL|DSSSB|KVS|NVS|TGT|PGT|GIC)\b/i

function stripExamTagForOneLiner(text) {
  if (!text || typeof text !== 'string') return ''
  const bracketRe = /\s*([[(][^\]()]{2,80}[\])])\s*/g
  let cleaned = text.replace(bracketRe, (full, inner) => {
    const hasYear = /\b(?:19|20)\d{2}\b/.test(inner)
    const hasExam = EXAM_TAG_KEYWORD_RE.test(inner)
    if (hasYear || hasExam) {
      return ' '
    }
    return full
  })
  return cleaned.replace(/\s+([।.?])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

function getQuestionStableId(q, quizId, idx = 0) {
  const rawId = q?.id && typeof q.id === 'string' ? q.id.trim() : ''
  const isGeneric =
    !rawId ||
    rawId.startsWith('embedded_') ||
    rawId.startsWith('inline_') ||
    rawId === 'undefined' ||
    rawId === 'null'
  if (!isGeneric) return rawId
  const safeQuizId = String(quizId || q?.quizId || 'quiz').trim()
  return `${safeQuizId}_q${idx}`
}

// Live Leaderboard Badge & Title System
const badgeData = [
  { badge: '👑', title: 'King' },
  { badge: '🏆', title: 'Champion' },
  { badge: '💎', title: 'Diamond Receiver' },
  { badge: '🥇', title: 'Gold Medalist' },
  { badge: '🥈', title: 'Silver Medalist' },
  { badge: '🥉', title: 'Bronze Medalist' },
  { badge: '🌟', title: 'Super Star' },
  { badge: '⭐', title: 'Star' },
  { badge: '✨', title: 'Rising star' },
  { badge: '★', title: 'Proto star' },
  { badge: '🎯', title: 'Target Achiever' },
  { badge: '📝', title: 'Academic learner' },
  { badge: '📚', title: 'Rising Learner' },
  { badge: '✍️', title: 'Learner' },
]

function getBadgeAndTitle(index, userScore, topScoreUnderRank1) {
  if (index === 0) return badgeData[0]
  if (topScoreUnderRank1 === null || topScoreUnderRank1 === undefined) return badgeData[1]
  let scoreDiff = topScoreUnderRank1 - userScore
  if (scoreDiff < 0) scoreDiff = 0
  let rangeIndex = Math.floor(scoreDiff) + 1
  if (rangeIndex >= badgeData.length - 1) rangeIndex = badgeData.length - 1
  return badgeData[rangeIndex]
}

function getQuizOriginalLanguage(quizItem, fallback = 'hi') {
  if (!quizItem) return fallback
  const direct = String(quizItem.language || quizItem.lang || '').toLowerCase().trim()
  if (direct.startsWith('hi')) return 'hi'
  if (direct.startsWith('en')) return 'en'

  const titleAndDesc = `${quizItem.title || ''} ${quizItem.description || ''} ${quizItem.category || ''}`
  if (/[\u0900-\u097F]/.test(titleAndDesc)) {
    return 'hi'
  }
  if (Array.isArray(quizItem.questions) && quizItem.questions.length > 0) {
    const qSample = quizItem.questions
      .slice(0, 3)
      .map((q) => `${q.questionText || q.question || ''} ${Array.isArray(q.options) ? q.options.join(' ') : ''}`)
      .join(' ')
    if (/[\u0900-\u097F]/.test(qSample)) {
      return 'hi'
    }
  }
  return 'en'
}

const QUIZ_STRINGS = {
  en: {
    onlineQuiz: 'Online Quiz',
    totalQuestions: 'Total Questions',
    totalMarks: 'Total Marks',
    duration: 'Duration',
    category: 'Category',
    min: 'min',
    marks: 'marks',
    marking: 'Marking',
    instructionsTitle: 'Important Instructions',
    instr1: 'Each question has 4 options, only 1 is correct.',
    instr2: 'No negative marking.',
    instr3: 'You can move freely and mark questions for review.',
    instr4: 'Timer will auto-submit the quiz when time ends.',
    loginToSave: 'Please login to track rank and save your score.',
    signInGoogle: 'Sign in with Google to Start',
    startQuiz: 'Start Quiz Now',
    answered: 'Answered',
    unanswered: 'Unanswered',
    marked: 'Marked',
    notVisited: 'Not Visited',
    notAnswered: 'Not Answered',
    markForReview: 'Mark for Review',
    markedForReview: 'Marked for Review',
    clearResponse: 'Clear Response',
    viewAllQuestions: 'View All Questions',
    questionPalette: 'Question Palette',
    submitQuiz: 'Submit Quiz',
    submitConfirmTitle: 'Submit Quiz Confirmation',
    submitConfirmMsg: (ans, tot) => `You have answered ${ans} / ${tot} questions. Are you sure you want to submit?`,
    goBack: 'Go Back',
    confirmSubmit: 'Yes, Submit',
    submitting: 'Submitting...',
    exitConfirmTitle: 'Exit Quiz Confirmation',
    exitConfirmMsg: 'Are you sure you want to exit the quiz? Your current attempt and progress will not be saved.',
    resumeQuiz: 'Continue Quiz',
    confirmExit: 'Yes, Exit Quiz',
    timeUpTitle: "Time's Up!",
    timeUpMsg: 'Your exam time has expired. Submitting your answers automatically...',
    resultTitle: 'Quiz Performance Summary',
    marksObtained: 'Marks Obtained',
    accuracy: 'Accuracy',
    timeTaken: 'Time Taken',
    rank: 'Rank',
    correct: 'Correct',
    incorrect: 'Incorrect',
    skipped: 'Skipped',
    viewSolutions: 'View Solutions & Explanations',
    attemptAgain: 'Attempt Again',
    backToQuizzes: 'Back to Quizzes',
    solutionsTitle: 'Solutions & Explanations',
    backToScoreCard: 'Back to Score Card',
    question: 'Question',
    of: 'of',
    pts: 'pts',
    yourAnswerCorrect: '✓ Your Answer (Correct)',
    correctAnswer: '✓ Correct Answer',
    yourAnswerWrong: '✗ Your Answer',
    explanationTitle: 'Explanation:',
    warning5m: '5 minutes remaining! Review your answers.',
    warning1m: '1 minute left! Quiz will auto-submit shortly.',
    jumpToQuestion: 'Jump to Question',
    endOfQuiz: 'You have reached the end of the quiz!',
    noQuestions: 'No questions have been attached to this quiz yet.',
    loadingQuestions: 'Loading questions…',
    oneLinerBtn: '1 लाइनर',
    oneLinerTitle: '1-Liner Q&A',
    oneLinerAnswerLabel: 'Ans:',
    oneLinerShowExp: 'Explanations',
    oneLinerHideExp: 'Hide Exp.',
    oneLinerQuestionsCount: (n) => `${n} Questions`,
  },
  hi: {
    onlineQuiz: 'ऑनलाइन क्विज',
    totalQuestions: 'कुल प्रश्न',
    totalMarks: 'पूर्णांक',
    duration: 'समय सीमा',
    category: 'श्रेणी',
    min: 'मिनट',
    marks: 'अंक',
    marking: 'अंकन योजना',
    instructionsTitle: 'महत्वपूर्ण निर्देश',
    instr1: 'प्रत्येक प्रश्न में 4 विकल्प हैं, केवल 1 विकल्प सही है।',
    instr2: 'कोई नकारात्मक अंकन नहीं है।',
    instr3: 'आप प्रश्नों पर जा सकते हैं और समीक्षा हेतु चिन्हित कर सकते हैं।',
    instr4: 'समय समाप्त होने पर क्विज स्वतः सबमिट हो जाएगी।',
    loginToSave: 'रैंक व स्कोर सुरक्षित करने के लिए कृपया लॉगिन करें।',
    signInGoogle: 'Google से लॉगिन करें',
    startQuiz: 'क्विज शुरू करें',
    answered: 'उत्तर दिए',
    unanswered: 'अनुत्तरित',
    marked: 'समीक्षा हेतु',
    notVisited: 'देखा नहीं',
    notAnswered: 'छोड़ा गया',
    markForReview: 'समीक्षा हेतु चिन्हित करें',
    markedForReview: 'समीक्षा हेतु चिन्हित',
    clearResponse: 'उत्तर हटाएं',
    viewAllQuestions: 'सभी प्रश्न देखें',
    questionPalette: 'प्रश्न पैलेट',
    submitQuiz: 'क्विज सबमिट करें',
    submitConfirmTitle: 'क्विज सबमिट करने की पुष्टि',
    submitConfirmMsg: (ans, tot) => `आपने कुल ${tot} में से ${ans} प्रश्नों के उत्तर दिए हैं। क्या आप सबमिट करना चाहते हैं?`,
    goBack: 'वापस जाएँ',
    confirmSubmit: 'हाँ, सबमिट करें',
    submitting: 'सबमिट हो रहा है...',
    exitConfirmTitle: 'क्या आप क्विज़ छोड़ना चाहते हैं?',
    exitConfirmMsg: 'आपकी प्रगति सुरक्षित नहीं होगी और यह प्रयास रद्द हो जाएगा। क्या आप वाकई बाहर जाना चाहते हैं?',
    resumeQuiz: 'क्विज़ जारी रखें',
    confirmExit: 'हाँ, बाहर जाएं',
    timeUpTitle: 'समय समाप्त!',
    timeUpMsg: 'क्विज का समय समाप्त हो गया है। आपके उत्तर स्वतः सबमिट किए जा रहे हैं...',
    resultTitle: 'क्विज परिणाम सारांश',
    marksObtained: 'प्राप्त अंक',
    accuracy: 'सटीकता',
    timeTaken: 'लिया गया समय',
    rank: 'रैंक',
    correct: 'सही',
    incorrect: 'गलत',
    skipped: 'छोड़े गए',
    viewSolutions: 'समाधान व व्याख्या देखें',
    attemptAgain: 'पुनः प्रयास करें',
    backToQuizzes: 'क्विज सूची पर जाएँ',
    solutionsTitle: 'समाधान एवं व्याख्या',
    backToScoreCard: 'परिणाम पर वापस जाएँ',
    question: 'प्रश्न',
    of: 'का',
    pts: 'अंक',
    yourAnswerCorrect: '✓ आपका उत्तर (सही)',
    correctAnswer: '✓ सही उत्तर',
    yourAnswerWrong: '✗ आपका उत्तर',
    explanationTitle: 'व्याख्या:',
    warning5m: 'केवल 5 मिनट शेष हैं! अपने उत्तरों की समीक्षा कर लें।',
    warning1m: 'केवल 1 मिनट शेष है! क्विज स्वतः सबमिट होने वाली है।',
    jumpToQuestion: 'प्रश्न पर जाएँ',
    endOfQuiz: 'आप क्विज़ के अंत तक पहुँच गए हैं!',
    noQuestions: 'इस क्विज़ में अभी कोई प्रश्न उपलब्ध नहीं हैं।',
    loadingQuestions: 'प्रश्न लोड हो रहे हैं…',
    oneLinerBtn: '1 लाइनर',
    oneLinerTitle: '1 लाइनर प्रश्नोत्तर',
    oneLinerAnswerLabel: 'उत्तर:',
    oneLinerShowExp: 'व्याख्या',
    oneLinerHideExp: 'व्याख्या छिपाएं',
    oneLinerQuestionsCount: (n) => `${n} प्रश्न`,
  },
}

// ----------------------------------------------------------------------------
// PRE-SUBMIT RUNNER LEADERBOARD COMPONENT
// Shown directly below the Submit Quiz button during active quiz attempt
// ----------------------------------------------------------------------------
function PreSubmitLeaderboard({
  leaderboardList,
  leaderboardLoading,
  leaderboardError,
  topScoreUnderRank1,
  getBadgeAndTitle,
  quizLang,
  user,
  profile,
  maxHeight = 360,
  isSidebar = false,
}) {
  const safeList = Array.isArray(leaderboardList) ? leaderboardList : []
  const currentUid = user?.uid
  const currentUserName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || ''

  return (
    <div className={`mqp-presubmit-leaderboard-wrap ${isSidebar ? 'is-sidebar' : ''}`}>
      <div className="mqp-presubmit-leaderboard-head">
        <div className="mqp-presubmit-leaderboard-title-row">
          <h4 className="mqp-presubmit-leaderboard-title">
            <span>🏆</span>
            <span>{quizLang === 'hi' ? 'लीडरबोर्ड (पूर्व के प्रतिभागी)' : 'Leaderboard (Previous Attempts)'}</span>
          </h4>
          <span className="mqp-presubmit-leaderboard-badge">
            {leaderboardLoading ? '...' : `${safeList.length} ${quizLang === 'hi' ? 'छात्र' : 'Students'}`}
          </span>
        </div>
        <p className="mqp-presubmit-leaderboard-subtitle">
          {quizLang === 'hi'
            ? 'पूर्व के सभी यूजर जिन्होंने यह क्विज अटेम्प्ट की थी (All India Rank):'
            : 'All prior users who attempted this quiz (All India Rank):'}
        </p>
      </div>

      <div
        className="mqp-presubmit-leaderboard-scroll"
        style={{ maxHeight: `${maxHeight}px` }}
      >
        <table className="mqp-leaderboard-table">
          <thead>
            <tr>
              <th style={{ width: 44 }}>#</th>
              <th>{quizLang === 'hi' ? 'नाम' : 'Name'}</th>
              <th style={{ width: 64, textAlign: 'center' }}>{quizLang === 'hi' ? 'अंक' : 'Score'}</th>
              <th style={{ width: 64, textAlign: 'center' }}>{quizLang === 'hi' ? 'समय' : 'Time'}</th>
            </tr>
          </thead>
          <tbody>
            {leaderboardLoading ? (
              <tr>
                <td colSpan={4} className="mqp-leaderboard-status-cell">
                  ⏳ {quizLang === 'hi' ? 'लीडरबोर्ड लोड हो रहा है...' : 'Loading leaderboard...'}
                </td>
              </tr>
            ) : leaderboardError ? (
              <tr>
                <td colSpan={4} className="mqp-leaderboard-status-cell is-error">
                  ⚠️ {quizLang === 'hi' ? 'लीडरबोर्ड लोड नहीं हो सका' : 'Unable to load leaderboard'}
                </td>
              </tr>
            ) : leaderboardList.length === 0 ? (
              <tr>
                <td colSpan={4} className="mqp-leaderboard-status-cell">
                  🌟 {quizLang === 'hi' ? 'अभी तक किसी ने यह क्विज अटेम्प्ट नहीं की है। आप पहले प्रतिभागी होंगे!' : 'No attempts yet. You will be the first!'}
                </td>
              </tr>
            ) : (
              leaderboardList.map((x, i) => {
                const isUserPrev = Boolean(
                  (currentUid && (x.userId === currentUid || x.uid === currentUid)) ||
                  (currentUserName && x.name === currentUserName)
                )
                const displayName = (isUserPrev && currentUserName) ? currentUserName : (x.name || 'Student')
                const bData = getBadgeAndTitle(i, x.score, topScoreUnderRank1)
                const rankDisplay = i === 0 ? '🥇 1' : i === 1 ? '🥈 2' : i === 2 ? '🥉 3' : `${i + 1}`

                return (
                  <tr
                    key={x.id || `${x.name}-${i}`}
                    className={`${isUserPrev ? 'mqp-leaderboard-row-me' : ''}`}
                  >
                    <td className="mqp-leaderboard-rank-cell">
                      {rankDisplay}
                    </td>
                    <td className="mqp-leaderboard-name-cell">
                      <span className="mqp-badge-icon" title={bData.title}>{bData.badge}</span>
                      <span className="mqp-participant-name">{displayName}</span>
                      {isUserPrev ? (
                        <span className="mqp-user-you-tag">
                          {quizLang === 'hi' ? ' (आप)' : ' (You)'}
                        </span>
                      ) : null}
                    </td>
                    <td className="mqp-leaderboard-score-cell">
                      <strong>{x.score}</strong>
                    </td>
                    <td className="mqp-leaderboard-time-cell">
                      {x.timeTakenStr || '-'}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function QuizRunnerModal({
  quiz,
  siteTheme,
  siteLang,
  onThemeChange,
  onLangChange,
  onClose,
  onShare,
  onAttemptSaved,
  initialOneLiner = false,
  showOneLinerGlobal = true,
  quizCollection = 'quizzes',
}) {
  const { user, profile, signInWithGoogle, requireAuth } = useAuth()

  // Screen Phases: 'START' | 'PLAY' | 'RESULT' | 'SOLUTIONS'
  const [screen, setScreen] = useState('START')

  // Student name state for open leaderboard tracking
  useEffect(() => {
    if (!quiz?.id) return
    trackAnalyticsEvent({
      eventType: 'content_view',
      targetId: quiz.id,
      targetTitle: quiz.title || quiz.slug || 'Quiz',
      category: 'quiz',
      uid: user?.uid || '',
    })
  }, [quiz?.id, quiz?.title, quiz?.slug, user?.uid])

  const [studentNameInput, setStudentNameInput] = useState(() => {
    try {
      return (
        profile?.displayName ||
        user?.displayName ||
        localStorage.getItem('swadhyay_student_name') ||
        ''
      )
    } catch {
      return ''
    }
  })
  const [nameError, setNameError] = useState('')
  const [studentCode, setStudentCode] = useState(() => getOrCreateStudentCode())

  // Quiz metadata state
  const [quizDetails, setQuizDetails] = useState(quiz || {})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Sanitized playable questions (NO correctOption, NO explanation)
  const [playableQuestions, setPlayableQuestions] = useState([])
  // Solutions data held securely for after-submit evaluation
  const solutionsRef = useRef([])
  const [solutionsQuestions, setSolutionsQuestions] = useState([])

  // Language management: quiz's original language as default, with manual override support
  const userOverrodeLangRef = useRef(false)
  const [quizLang, setQuizLang] = useState(() => getQuizOriginalLanguage(quiz, siteLang || 'hi'))

  useEffect(() => {
    const syncIdentity = () => {
      setStudentCode(getOrCreateStudentCode())
      const storedName = getStoredStudentName()
      if (storedName) setStudentNameInput(storedName)
    }
    window.addEventListener('swadhyay_student_code_changed', syncIdentity)
    window.addEventListener('swadhyay_student_name_changed', syncIdentity)
    return () => {
      window.removeEventListener('swadhyay_student_code_changed', syncIdentity)
      window.removeEventListener('swadhyay_student_name_changed', syncIdentity)
    }
  }, [])

  useEffect(() => {
    if (studentNameInput.trim() || !studentCode) return undefined
    let active = true
    lookupStudentNameById(studentCode)
      .then((foundName) => {
        if (!active || !foundName) return
        setStudentNameInput((prev) => (prev.trim() ? prev : foundName))
        saveStudentName(foundName)
        setNameError('')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [studentCode])

  // Theme management: retains the website's theme user previously set
  const [userThemeOverride, setUserThemeOverride] = useState(null)
  let storedTheme = null
  try {
    storedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem('swadhyay-theme') : null
  } catch {}
  const quizTheme =
    userThemeOverride ||
    siteTheme ||
    (typeof document !== 'undefined' ? document.documentElement?.dataset?.theme : null) ||
    storedTheme ||
    'light'

  function handleToggleTheme() {
    const nextTheme = quizTheme === 'dark' ? 'light' : 'dark'
    setUserThemeOverride(nextTheme)
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = nextTheme
    }
    try {
      localStorage.setItem('swadhyay-theme', nextTheme)
    } catch {
      // ignore storage error
    }
    onThemeChange?.(nextTheme)
  }

  const st = QUIZ_STRINGS[quizLang] || QUIZ_STRINGS.hi

  // --------------------------------------------------------------------------
  // Bookmarks Logic (saves to localStorage + syncs to student profile)
  // --------------------------------------------------------------------------
  const [bookmarkVersion, setBookmarkVersion] = useState(0)

  useEffect(() => {
    const refresh = () => setBookmarkVersion((v) => v + 1)
    window.addEventListener(BOOKMARK_CHANGED_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(BOOKMARK_CHANGED_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const userBookmarks = useMemo(() => {
    void bookmarkVersion
    return getEffectiveBookmarks(user?.uid, profile?.bookmarks)
  }, [profile?.bookmarks, user?.uid, bookmarkVersion])

  const isQuestionBookmarked = useCallback(
    (q, idx) => {
      if (!q || !Array.isArray(userBookmarks) || userBookmarks.length === 0) return false
      const qText = String(q.questionText || q.question || q.title || '').trim().toLowerCase()
      const currentQuizId = String(q.quizId || quizDetails?.id || quiz?.id || '').trim()
      const qId = String(q.id || '').trim()

      return userBookmarks.some((b) => {
        if (!b || b.type !== 'question') return false
        const bText = String(b.questionText || b.title || '').trim().toLowerCase()
        const bQuizId = String(b.quizId || '').trim()
        const bId = String(b.id || '').trim()

        // 1. Invalid or empty bookmark ID
        if (!bId || bId === 'undefined' || bId === 'q_undefined' || bId === 'null' || bId === 'q_null' || bId === 'q_') {
          return Boolean(qText && bText && qText === bText)
        }

        // 2. Generic legacy IDs from old bug (e.g. q_embedded_0, embedded_0, q_inline_0, inline_0)
        // Must NEVER match questions with different text across different quizzes!
        const isGenericLegacy = /^(?:q_)?(?:embedded|inline)_\d+$/.test(bId)
        if (isGenericLegacy) {
          if (qText && bText && qText === bText) return true
          if (bQuizId && currentQuizId && bQuizId === currentQuizId) {
            const m = bId.match(/(\d+)$/)
            if (m && Number(m[1]) === idx) return true
          }
          return false
        }

        // 3. Exact stable ID match
        if (qId && (bId === qId || bId === `q_${qId}` || `q_${bId}` === qId)) {
          // If both have quizId specified and they differ, don't false-match unless questionText also matches
          if (bQuizId && currentQuizId && bQuizId !== currentQuizId) {
            return Boolean(qText && bText && qText === bText)
          }
          return true
        }

        // 4. Exact Question Text match in the same quiz (or if quizId not set in bookmark)
        if (qText && bText && qText === bText) {
          if (!bQuizId || !currentQuizId || bQuizId === currentQuizId) {
            return true
          }
        }

        return false
      })
    },
    [userBookmarks, quizDetails?.id, quiz?.id],
  )

  const handleToggleBookmark = useCallback(
    async (q, idx) => {
      const currentQuizId = String(q?.quizId || quizDetails?.id || quiz?.id || '').trim()
      const stableQId = getQuestionStableId(q, currentQuizId, idx)
      const qText = String(q?.questionText || q?.question || '').trim()
      if (!qText && !stableQId) return

      const rawItemType = String(quizDetails?.itemType || quiz?.itemType || '').trim().toLowerCase()
      const normalizedItemType =
        rawItemType === 'practice' ? 'practice' : rawItemType === 'ncert' ? 'ncert' : 'quiz'

      const bookmarkItem = {
        id: stableQId.startsWith('q_') ? stableQId : `q_${stableQId}`,
        qId: stableQId,
        type: 'question',
        itemType: normalizedItemType,
        title: qText,
        questionText: qText,
        options: Array.isArray(q.options) ? q.options : [],
        correctOption: Number(q.correctOption ?? 0),
        explanation: q.explanation || '',
        category: quizDetails?.category || quiz?.category || quizDetails?.title || quiz?.title || 'Quiz Question',
        path: `/${normalizedItemType}/${currentQuizId}`,
        quizId: currentQuizId,
        quizTitle: quizDetails?.title || quiz?.title || '',
      }

      try {
        await toggleUserBookmark(user?.uid || '', userBookmarks, bookmarkItem)
      } catch (err) {
        console.error('Bookmark error:', err)
      }
    },
    [user, userBookmarks, quizDetails, quiz],
  )

  // --------------------------------------------------------------------------
  // Question Error Report State & Handlers
  // --------------------------------------------------------------------------
  const [reportModalQuestion, setReportModalQuestion] = useState(null)
  const [reportDescription, setReportDescription] = useState('')
  const [reportAttachment, setReportAttachment] = useState(null) // { name, type, dataUrl }
  const [reportSubmitting, setReportSubmitting] = useState(false)
  const [reportSubmittedSuccess, setReportSubmittedSuccess] = useState(false)
  const [reportError, setReportError] = useState('')

  function handleOpenReportModal(q, idx) {
    setReportModalQuestion({ ...q, idx })
    setReportDescription('')
    setReportAttachment(null)
    setReportSubmittedSuccess(false)
    setReportError('')
  }

  function handleCloseReportModal() {
    setReportModalQuestion(null)
    setReportDescription('')
    setReportAttachment(null)
    setReportSubmittedSuccess(false)
    setReportError('')
  }

  function handleReportFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setReportError(
        quizLang === 'hi'
          ? 'फ़ाइल का आकार 10MB से कम होना चाहिए।'
          : 'File size must be less than 10MB.',
      )
      return
    }
    setReportError('')
    const reader = new FileReader()
    reader.onload = () => {
      setReportAttachment({
        name: file.name,
        type: file.type,
        dataUrl: reader.result,
        file: file,
      })
    }
    reader.onerror = () => {
      setReportError(
        quizLang === 'hi' ? 'फ़ाइल पढ़ने में त्रुटि हुई।' : 'Error reading file.',
      )
    }
    reader.readAsDataURL(file)
  }

  async function handleSubmitReport(e) {
    e.preventDefault()
    if (!reportDescription.trim() && !reportAttachment) {
      setReportError(
        quizLang === 'hi'
          ? 'कृपया विवरण लिखें या कोई संलग्नक जोड़ें।'
          : 'Please enter details or attach a file.',
      )
      return
    }
    setReportSubmitting(true)
    setReportError('')
    try {
      let uploadedUrl = ''
      if (reportAttachment?.file && storage) {
        try {
          const safeName = `${Date.now()}_${reportAttachment.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
          const fileRef = storageRef(storage, `question_reports/${safeName}`)
          await uploadBytes(fileRef, reportAttachment.file)
          uploadedUrl = await getDownloadURL(fileRef)
        } catch (storageErr) {
          console.warn('Storage upload error, fallback to dataUrl:', storageErr)
        }
      }

      // If uploaded to storage, keep dataUrl empty to save Firestore document size
      const dataUrlToSave = uploadedUrl
        ? ''
        : (reportAttachment?.dataUrl && reportAttachment.dataUrl.length < 800000 ? reportAttachment.dataUrl : '')

      const activeCode = studentCode || getOrCreateStudentCode()
      const activeStudentName =
        studentNameInput.trim() ||
        getStoredStudentName() ||
        user?.displayName ||
        user?.email ||
        'Student'

      if (WORKER_API_URL) {
        const res = await fetch(`${WORKER_API_URL}/api/public/reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quizId: quiz?.id || '',
            quizTitle: quiz?.title || '',
            questionId: reportModalQuestion?.id || '',
            questionIndex: (reportModalQuestion?.idx ?? 0) + 1,
            questionText: reportModalQuestion?.questionText || '',
            studentUid: activeCode || user?.uid || 'guest',
            studentEmail: user?.email || '',
            studentName: activeStudentName,
            description: reportDescription.trim(),
            attachmentName: reportAttachment?.name || '',
            attachmentType: reportAttachment?.type || '',
            attachmentUrl: uploadedUrl,
            attachmentDataUrl: dataUrlToSave,
          }),
        })
        if (!res.ok) {
          throw new Error('Failed to submit report to server')
        }
      }
      setReportSubmittedSuccess(true)
    } catch (err) {
      setReportError(err?.message || 'Failed to submit report. Please try again.')
    } finally {
      setReportSubmitting(false)
    }
  }

  // Student State
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState({}) // { [qId]: optionIndex }
  const [markedForReview, setMarkedForReview] = useState({}) // { [qId]: boolean }
  const [visitedQuestions, setVisitedQuestions] = useState({ 0: true }) // { [index]: boolean }
  const [reachedLastQuestion, setReachedLastQuestion] = useState(false)

  // Timer State
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(900)
  const [timerActive, setTimerActive] = useState(false)
  const timerIntervalRef = useRef(null)

  // Warnings (5m and 1m)
  const [warning5mShown, setWarning5mShown] = useState(false)
  const [warning1mShown, setWarning1mShown] = useState(false)
  const [activeBanner, setActiveBanner] = useState(null) // { text, urgent }

  // Modals & Drawers
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [showWrongQuestionsQuiz, setShowWrongQuestionsQuiz] = useState(false)
  const [showMobilePalette, setShowMobilePalette] = useState(false)
  const [showOneLiner, setShowOneLiner] = useState(Boolean(initialOneLiner))
  const { containerRef: oneLinerBodyRef, zoomScale: oneLinerZoomScale } = usePinchZoom({
    initialScale: 1,
    enabled: showOneLiner,
    resetKey: `${quiz?.id || ''}-${showOneLiner ? '1' : '0'}`,
  })
  const [showOneLinerExp, setShowOneLinerExp] = useState(false)
  const [oneLinerHeaderHidden, setOneLinerHeaderHidden] = useState(false)
  const [isOneLinerSpeaking, setIsOneLinerSpeaking] = useState(false)
  const [isOneLinerPaused, setIsOneLinerPaused] = useState(false)
  const [speakingOneLinerIdx, setSpeakingOneLinerIdx] = useState(-1)
  const [showBarTtsSettings, setShowBarTtsSettings] = useState(false)
  const [ttsSettings, setTtsSettings] = useState(() => loadTtsSettings())
  const [showAutoScrollSettings, setShowAutoScrollSettings] = useState(false)
  const getAutoScrollStorageKey = useCallback((uidVal) => {
    const code = getStoredStudentCode()
    const identity = String(uidVal || (code ? `code_${code}` : '') || 'guest').trim()
    return `swadhyay_quiz_autoscroll_${identity}`
  }, [])
  const loadAutoScrollForUser = useCallback(
    (uidVal) => {
      try {
        const raw = localStorage.getItem(getAutoScrollStorageKey(uidVal))
        if (raw) {
          const parsed = JSON.parse(raw)
          const delay = Number(parsed?.delaySeconds)
          return {
            enabled: parsed?.enabled !== false,
            delaySeconds:
              Number.isFinite(delay) && delay >= 0 && delay <= 30
                ? Math.round(delay)
                : Number.isFinite(delay) && delay > 30
                  ? 30
                  : 10,
            showCorrectAnswer: parsed?.showCorrectAnswer !== false,
            showExplanation: parsed?.showExplanation !== false,
            showDownArrow: parsed?.showDownArrow !== false,
            floatingDownArrow: parsed?.floatingDownArrow === true,
            downArrowPos:
              parsed?.downArrowPos &&
              Number.isFinite(Number(parsed.downArrowPos.x)) &&
              Number.isFinite(Number(parsed.downArrowPos.y))
                ? { x: Number(parsed.downArrowPos.x), y: Number(parsed.downArrowPos.y) }
                : null,
            bookmarkWrongAnswers: parsed?.bookmarkWrongAnswers !== false,
          }
        }
      } catch {}
      return {
        enabled: true,
        delaySeconds: 10,
        showCorrectAnswer: true,
        showExplanation: true,
        showDownArrow: true,
        floatingDownArrow: false,
        downArrowPos: null,
        bookmarkWrongAnswers: true,
      }
    },
    [getAutoScrollStorageKey],
  )
  const [autoScrollSettings, setAutoScrollSettings] = useState(() =>
    loadAutoScrollForUser(user?.uid),
  )
  const updateAutoScrollSettings = useCallback(
    (patch) => {
      setAutoScrollSettings((prev) => {
        const next = { ...prev, ...patch }
        try {
          localStorage.setItem(getAutoScrollStorageKey(user?.uid), JSON.stringify(next))
        } catch {}
        return next
      })
    },
    [getAutoScrollStorageKey, user?.uid],
  )
  useEffect(() => {
    setAutoScrollSettings(loadAutoScrollForUser(user?.uid))
  }, [user?.uid, loadAutoScrollForUser])
  const autoScrollSettingsRef = useRef(null)
  const oneLinerSpeechRef = useRef(null)
  const oneLinerItemRefs = useRef({})
  const oneLinerWordHighlighterRef = useRef(null)
  const barTtsSettingsRef = useRef(null)
  const [submitting, setSubmitting] = useState(false)
  const submitLockRef = useRef(false)
  const instantLeaderboardPointsRef = useRef(0)

  useEffect(() => {
    setShowOneLiner(Boolean(initialOneLiner))
  }, [quiz?.id, initialOneLiner])

  const lastRecordedOneLinerKeyRef = useRef('')
  useEffect(() => {
    if (!showOneLiner) {
      lastRecordedOneLinerKeyRef.current = ''
      return
    }
    const qObj = quizDetails || quiz
    const qId = String(qObj?.id || qObj?.slug || '').trim()
    const qTitle = String(qObj?.title || '').trim()
    if (!qId && !qTitle) return
    const key = `${qId}::${qTitle}`
    if (lastRecordedOneLinerKeyRef.current === key) return
    lastRecordedOneLinerKeyRef.current = key
    void recordOneLinerRead({
      quizId: qId,
      quizTitle: qTitle,
      category: qObj?.category || '',
    })
    void trackAnalyticsEvent({
      eventType: 'oneliner_read',
      targetId: qId,
      targetTitle: qTitle,
      category: qObj?.category || '',
      uid: user?.uid || '',
    })
  }, [showOneLiner, quizDetails, quiz, user?.uid])

  const wrongQuestions = useMemo(() => {
    const list = solutionsQuestions?.length ? solutionsQuestions : solutionsRef.current || []
    return list.filter((q) => {
      const studentAns = answers[q.id]
      return (
        studentAns !== undefined &&
        studentAns !== null &&
        studentAns !== '' &&
        Number(studentAns) !== Number(q.correctOption)
      )
    })
  }, [solutionsQuestions, answers])

  const screenRef = useRef(screen)
  const showExitConfirmRef = useRef(showExitConfirm)
  const showSubmitConfirmRef = useRef(showSubmitConfirm)
  const showOneLinerRef = useRef(showOneLiner)

  useEffect(() => {
    screenRef.current = screen
  }, [screen])

  useEffect(() => {
    showExitConfirmRef.current = showExitConfirm
  }, [showExitConfirm])

  useEffect(() => {
    showSubmitConfirmRef.current = showSubmitConfirm
  }, [showSubmitConfirm])

  useEffect(() => {
    showOneLinerRef.current = showOneLiner
  }, [showOneLiner])

  // Intercept back button and warn on browser/mobile back navigation
  useEffect(() => {
    try {
      window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
    } catch {}

    const handlePopState = () => {
      if (showOneLinerRef.current) {
        if (initialOneLiner && screenRef.current === 'START') {
          setShowOneLiner(false)
          handleClosePlayer()
          return
        }
        setShowOneLiner(false)
        try {
          window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
        } catch {}
        return
      }
      const currentScreen = screenRef.current
      if (currentScreen === 'SOLUTIONS') {
        setScreen('RESULT')
        try {
          window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
        } catch {}
      } else if (currentScreen === 'PLAY') {
        if (showExitConfirmRef.current) {
          setShowExitConfirm(false)
          handleClosePlayer()
        } else if (showSubmitConfirmRef.current) {
          setShowSubmitConfirm(false)
          try {
            window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
          } catch {}
        } else {
          setShowExitConfirm(true)
          try {
            window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
          } catch {}
        }
      } else {
        handleClosePlayer()
      }
    }

    const handleBeforeUnload = (e) => {
      if (screenRef.current === 'PLAY') {
        e.preventDefault()
        e.returnValue = ''
      }
    }

    window.addEventListener('popstate', handlePopState)
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [])

  // Results State
  const [resultData, setResultData] = useState(null)
  const [rankInfo, setRankInfo] = useState({ rank: 1, total: 1 })

  // Live Leaderboard & AIR State
  const [isRetryMode, setIsRetryMode] = useState(false)
  const [leaderboardList, setLeaderboardList] = useState([])
  const [leaderboardLoading, setLeaderboardLoading] = useState(false)
  const [leaderboardError, setLeaderboardError] = useState(false)
  const [userTitleText, setUserTitleText] = useState('')
  const [userRankText, setUserRankText] = useState('')
  const [topScoreUnderRank1, setTopScoreUnderRank1] = useState(null)

  const timerStorageKey = useMemo(() => {
    return `swadhyay_quiz_timer_${quiz?.id || 'quiz'}_${user?.uid || 'guest'}`
  }, [quiz?.id, user?.uid])

  const progressStorageKey = `${timerStorageKey}_progress`

  // Dynamic bilingual translation state
  const [translationsMap, setTranslationsMap] = useState({})
  const [isTranslating, setIsTranslating] = useState(false)
  const [translationProgress, setTranslationProgress] = useState({ current: 0, total: 0 })

  // Mobile Fullscreen & Floating Ball state (Supports both Portrait & Landscape)
  const [isMobileScreen, setIsMobileScreen] = useState(false)
  const [isLandscapeMobile, setIsLandscapeMobile] = useState(false)
  const [barsHidden, setBarsHidden] = useState(false)
  const lastQuizScrollYRef = useRef(0)
  const manualBarToggleUntilRef = useRef(0)
  const resultContainerRef = useRef(null)
  const oneLinerTapRef = useRef({ idx: -1, time: 0, startX: 0, startY: 0, moved: false, lastTriggerAt: 0 })
  const visibleQuestionIdxRef = useRef(0)
  const visibleSolutionIdxRef = useRef(0)
  const [lastAnsweredEvent, setLastAnsweredEvent] = useState({ idx: -1, seq: 0 })
  const answersRef = useRef(answers)
  useEffect(() => {
    answersRef.current = answers
  }, [answers])
  const isRotatingRef = useRef(false)
  const lastOrientationRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false,
  )

  useLayoutEffect(() => {
    if (screen !== 'RESULT') return undefined
    setBarsHidden(false)
    try {
      const exitFs =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.msExitFullscreen
      if (exitFs && (document.fullscreenElement || document.webkitFullscreenElement)) {
        Promise.resolve(exitFs.call(document)).catch(() => {})
      }
    } catch {}
    const resetResultScroll = () => {
      if (resultContainerRef.current) {
        resultContainerRef.current.scrollTop = 0
      }
      try {
        window.scrollTo(0, 0)
      } catch {}
      if (document.documentElement) document.documentElement.scrollTop = 0
      if (document.body) document.body.scrollTop = 0
    }
    resetResultScroll()
    const rafId = window.requestAnimationFrame(resetResultScroll)
    return () => window.cancelAnimationFrame(rafId)
  }, [screen])

  function handleToggleBars(e) {
    if (e) e.stopPropagation()
    const nextHidden = !barsHidden
    manualBarToggleUntilRef.current = Date.now() + 1200
    setBarsHidden(nextHidden)
    try {
      const docEl = document.documentElement
      if (nextHidden && isLandscapeMobile) {
        const reqFs =
          docEl?.requestFullscreen ||
          docEl?.webkitRequestFullscreen ||
          docEl?.msRequestFullscreen
        if (reqFs && !document.fullscreenElement && !document.webkitFullscreenElement) {
          Promise.resolve(reqFs.call(docEl, { navigationUI: 'hide' })).catch(() => {
            try {
              Promise.resolve(reqFs.call(docEl)).catch(() => {})
            } catch {}
          })
        }
      } else {
        const exitFs =
          document.exitFullscreen ||
          document.webkitExitFullscreen ||
          document.msExitFullscreen
        if (exitFs && (document.fullscreenElement || document.webkitFullscreenElement)) {
          Promise.resolve(exitFs.call(document)).catch(() => {})
        }
      }
    } catch {}
  }

  useEffect(() => {
    if (!isMobileScreen || showOneLiner || (screen !== 'PLAY' && screen !== 'SOLUTIONS')) {
      return undefined
    }
    lastQuizScrollYRef.current = window.scrollY || 0
    let ticking = false
    function onWindowScroll() {
      if (ticking) return
      ticking = true
      window.requestAnimationFrame(() => {
        ticking = false
        const curY = window.scrollY || 0
        if (Date.now() < manualBarToggleUntilRef.current) {
          lastQuizScrollYRef.current = curY
          return
        }
        const prevY = lastQuizScrollYRef.current
        if (curY <= 10) {
          setBarsHidden(false)
        } else if (curY > prevY + 18 && curY > 28) {
          setBarsHidden(true)
        } else if (curY < prevY - 12) {
          setBarsHidden(false)
        }
        lastQuizScrollYRef.current = curY
      })
    }
    window.addEventListener('scroll', onWindowScroll, { passive: true })
    return () => window.removeEventListener('scroll', onWindowScroll)
  }, [isMobileScreen, showOneLiner, screen])

  useEffect(() => {
    let rotateTimers = []
    let scrollRaf = 0

    function clearRotateTimers() {
      rotateTimers.forEach((id) => clearTimeout(id))
      rotateTimers = []
    }

    function findTopVisibleCardIndex(selector, attrName) {
      const cards = document.querySelectorAll(selector)
      if (!cards.length) return -1
      const topAnchor = 72
      let bestIdx = -1
      let bestDist = Infinity
      for (let i = 0; i < cards.length; i += 1) {
        const el = cards[i]
        const rect = el.getBoundingClientRect()
        if (rect.bottom <= topAnchor) continue
        const dist = Math.abs(rect.top - topAnchor)
        if (dist < bestDist) {
          bestDist = dist
          const parsed = Number(el.getAttribute(attrName))
          if (!Number.isNaN(parsed)) bestIdx = parsed
        }
        if (rect.top >= topAnchor) break
      }
      if (bestIdx === -1) {
        const lastEl = cards[cards.length - 1]
        const parsed = Number(lastEl?.getAttribute(attrName))
        if (!Number.isNaN(parsed)) bestIdx = parsed
      }
      return bestIdx
    }

    function updateVisibleAnchor() {
      if (isRotatingRef.current) return
      const curScreen = screenRef.current
      if (curScreen === 'PLAY') {
        const idx = findTopVisibleCardIndex('.mqp-question-block[data-q-index]', 'data-q-index')
        if (idx >= 0) visibleQuestionIdxRef.current = idx
      } else if (curScreen === 'SOLUTIONS') {
        const idx = findTopVisibleCardIndex('.mqp-solution-card[data-sol-index]', 'data-sol-index')
        if (idx >= 0) visibleSolutionIdxRef.current = idx
      }
    }

    function onAnyScroll() {
      if (isRotatingRef.current || scrollRaf) return
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0
        updateVisibleAnchor()
      })
    }

    function restoreVisibleQuestionAfterRotation(curScreen) {
      const targetIdx =
        curScreen === 'PLAY' ? visibleQuestionIdxRef.current : visibleSolutionIdxRef.current
      if (targetIdx < 0) return
      const targetId =
        curScreen === 'PLAY' ? `question-card-${targetIdx}` : `solution-card-${targetIdx}`

      const scrollToAnchor = () => {
        const el = document.getElementById(targetId)
        if (el) {
          el.scrollIntoView({ behavior: 'auto', block: 'start' })
        }
        if (curScreen === 'PLAY') {
          setCurrentIndex(targetIdx)
        }
      }

      clearRotateTimers()
      window.requestAnimationFrame(scrollToAnchor)
      rotateTimers.push(setTimeout(scrollToAnchor, 120))
      rotateTimers.push(setTimeout(scrollToAnchor, 280))
      rotateTimers.push(
        setTimeout(() => {
          isRotatingRef.current = false
        }, 380),
      )
    }

    function handleOrientationCheck(ev) {
      const width = window.innerWidth
      const height = window.innerHeight
      const isLandscape = width > height
      const isSmallLandscape = isLandscape && (height <= 600 || (width <= 1024 && height <= 640))
      const isMobile = width <= 900 || height <= 640 || ('ontouchstart' in window && width <= 1024)

      const orientationFlipped = isLandscape !== lastOrientationRef.current
      const isOrientationEvent = ev?.type === 'orientationchange'
      if (orientationFlipped) {
        lastOrientationRef.current = isLandscape
      }

      const curScreen = screenRef.current
      if ((orientationFlipped || isOrientationEvent) && (curScreen === 'PLAY' || curScreen === 'SOLUTIONS')) {
        if (!isRotatingRef.current) {
          updateVisibleAnchor()
          isRotatingRef.current = true
        }
        restoreVisibleQuestionAfterRotation(curScreen)
      }

      setIsMobileScreen(isMobile)
      setIsLandscapeMobile(isSmallLandscape)
    }

    handleOrientationCheck()
    window.addEventListener('resize', handleOrientationCheck)
    window.addEventListener('orientationchange', handleOrientationCheck)
    document.addEventListener('scroll', onAnyScroll, { passive: true, capture: true })
    return () => {
      clearRotateTimers()
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf)
      window.removeEventListener('resize', handleOrientationCheck)
      window.removeEventListener('orientationchange', handleOrientationCheck)
      document.removeEventListener('scroll', onAnyScroll, { capture: true })
    }
  }, [])

  // Lock background page scroll and set purple status bar while quiz modal is active
  useEffect(() => {
    const savedScrollY = window.scrollY || 0
    document.documentElement.classList.add('quiz-active')
    document.body.classList.add('quiz-active')
    const themeColorMeta = document.querySelector("meta[name='theme-color']")
    const previousThemeColor = themeColorMeta ? themeColorMeta.getAttribute('content') : null
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', '#6d28d9')
    }
    if (window.innerWidth <= 768) {
      try {
        window.scrollTo(0, 0)
      } catch {}
    }
    return () => {
      document.documentElement.classList.remove('quiz-active')
      document.body.classList.remove('quiz-active')
      if (themeColorMeta && previousThemeColor !== null) {
        themeColorMeta.setAttribute('content', previousThemeColor)
      }
      if (window.innerWidth <= 768) {
        try {
          window.scrollTo(0, savedScrollY)
        } catch {}
      }
    }
  }, [])

  useEffect(() => {
    if (window.innerWidth > 768 && !showOneLiner) {
      lockBodyScroll()
      return () => unlockBodyScroll()
    }
    return undefined
  }, [showOneLiner])

  useEffect(() => {
    if (!showOneLiner) return undefined
    const prevScrollY = window.scrollY || 0
    document.documentElement.classList.add('oneliner-scroll-active')
    document.body.classList.add('oneliner-scroll-active')
    document.documentElement.style.overflow = ''
    document.body.style.overflow = ''
    try {
      window.scrollTo(0, 0)
    } catch {
      // ignore scroll reset errors
    }

    let lastY = 0
    let ticking = false
    const onOneLinerScroll = () => {
      if (ticking) return
      ticking = true
      window.requestAnimationFrame(() => {
        ticking = false
        const y = window.scrollY || 0
        if (y > lastY + 4 && y > 48) {
          setOneLinerHeaderHidden(true)
        } else if (y < lastY - 6 || y <= 20) {
          setOneLinerHeaderHidden(false)
        }
        lastY = y
      })
    }
    window.addEventListener('scroll', onOneLinerScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onOneLinerScroll)
      setOneLinerHeaderHidden(false)
      exitFullscreenIfActive()
      document.documentElement.classList.remove('oneliner-scroll-active')
      document.body.classList.remove('oneliner-scroll-active')
      try {
        window.scrollTo(0, prevScrollY)
      } catch {
        // ignore scroll restore errors
      }
    }
  }, [showOneLiner])

  function wrapPortal(jsx) {
    if (typeof document !== 'undefined' && document.body) {
      return createPortal(jsx, document.body)
    }
    return jsx
  }

  const triggerTranslation = useCallback(
    async (targetLang, overrideQuiz = null, overrideQuestions = null) => {
      const qz = overrideQuiz || quizDetails
      const origLang = getQuizOriginalLanguage(qz, siteLang || 'hi')
      if (targetLang === origLang) return

      if (translationsMap[targetLang]?.questionsMap) {
        return
      }

      const qList =
        overrideQuestions ||
        (solutionsRef.current.length > 0 ? solutionsRef.current : playableQuestions)
      if (!qList || qList.length === 0) return

      setIsTranslating(true)
      setTranslationProgress({ current: 0, total: qList.length + 1 })

      try {
        const res = await translateQuizContent(
          qz,
          qList,
          origLang,
          targetLang,
          (curr, tot) => setTranslationProgress({ current: curr, total: tot }),
          (partial) => {
            setTranslationsMap((prev) => ({
              ...prev,
              [targetLang]: partial,
            }))
          },
        )
        setTranslationsMap((prev) => ({
          ...prev,
          [targetLang]: res,
        }))
      } catch (err) {
        console.warn('[QuizRunnerModal] Translation error:', err)
      } finally {
        setIsTranslating(false)
      }
    },
    [quizDetails, siteLang, translationsMap, playableQuestions],
  )

  const handleToggleLanguage = useCallback(() => {
    userOverrodeLangRef.current = true
    const nextLang = quizLang === 'en' ? 'hi' : 'en'
    setQuizLang(nextLang)
    onLangChange?.(nextLang)
  }, [quizLang, onLangChange])

  // Trigger background translation whenever quizLang differs from original quiz language
  useEffect(() => {
    const origLang = getQuizOriginalLanguage(quizDetails, siteLang || 'hi')
    if (quizLang !== origLang && playableQuestions.length > 0) {
      triggerTranslation(quizLang)
    }
  }, [quizLang, quizDetails, siteLang, playableQuestions, triggerTranslation])

  const getDisplayQuestion = useCallback(
    (q) => {
      if (!q) {
        return {
          questionText: '',
          options: ['', '', '', ''],
          explanation: '',
        }
      }
      const trQ = translationsMap[quizLang]?.questionsMap?.[q.id]
      const rawOpts =
        Array.isArray(trQ?.options) && trQ.options.length > 0
          ? trQ.options
          : Array.isArray(q.options) && q.options.length > 0
            ? q.options
            : ['', '', '', '']
      return {
        questionText: trQ?.questionText || q.questionText || q.question || '',
        options: rawOpts,
        explanation:
          trQ?.explanation != null && trQ.explanation !== '' ? trQ.explanation : q.explanation || '',
      }
    },
    [translationsMap, quizLang],
  )

  const isOneLinerBookmarked = useCallback(
    (q, idx) => {
      if (!q || !Array.isArray(userBookmarks) || userBookmarks.length === 0) return false
      const currentQuizId = String(q.quizId || quizDetails?.id || quiz?.id || '').trim()
      const stableQId = getQuestionStableId(q, currentQuizId, idx)
      const expectedId = stableQId.startsWith('ol_') ? stableQId : `ol_${stableQId}`

      const dq = getDisplayQuestion(q)
      const cleanQuestionText = stripExamTagForOneLiner(dq.questionText).trim().toLowerCase()
      const rawText = String(q.questionText || q.question || q.title || '').trim().toLowerCase()

      return userBookmarks.some((b) => {
        if (!b || b.type !== 'oneliner') return false
        const bId = String(b.id || '').trim()
        const bText = String(b.questionText || b.title || '').trim().toLowerCase()
        const bQuizId = String(b.quizId || '').trim()

        if (bId && (bId === expectedId || bId === stableQId || `ol_${bId}` === expectedId)) {
          return true
        }

        if (bText && (bText === cleanQuestionText || bText === rawText)) {
          if (!bQuizId || !currentQuizId || bQuizId === currentQuizId) {
            return true
          }
        }
        return false
      })
    },
    [userBookmarks, quizDetails?.id, quiz?.id, getDisplayQuestion],
  )

  const handleToggleOneLinerBookmark = useCallback(
    async (q, idx) => {
      const currentQuizId = String(q?.quizId || quizDetails?.id || quiz?.id || '').trim()
      const stableQId = getQuestionStableId(q, currentQuizId, idx)
      const dq = getDisplayQuestion(q)
      const cleanQuestionText = stripExamTagForOneLiner(dq.questionText)
      const correctIdx = Number(q.correctOption ?? 0)
      const correctText =
        Array.isArray(dq.options) && dq.options[correctIdx] !== undefined
          ? dq.options[correctIdx]
          : ''

      const bookmarkItem = {
        id: stableQId.startsWith('ol_') ? stableQId : `ol_${stableQId}`,
        type: 'oneliner',
        title: cleanQuestionText || dq.questionText,
        questionText: cleanQuestionText || dq.questionText,
        answer: correctText,
        explanation: dq.explanation || '',
        imageUrl: q.imageUrl || '',
        category: quizDetails?.category || quiz?.category || quizDetails?.title || quiz?.title || '1-Liner',
        path: `/${String(quizDetails?.itemType || quiz?.itemType || '').toLowerCase() === 'practice' ? 'practice' : 'quiz'}/${currentQuizId}`,
        quizId: currentQuizId,
        quizTitle: quizDetails?.title || quiz?.title || '',
      }

      try {
        await toggleUserBookmark(user?.uid || '', userBookmarks, bookmarkItem)
      } catch (err) {
        console.error('One-liner bookmark error:', err)
      }
    },
    [user, userBookmarks, quizDetails, quiz, getDisplayQuestion],
  )

  const displayQuizTitle =
    translationsMap[quizLang]?.quizTitle || quizDetails.title || st.onlineQuiz

  // --------------------------------------------------------------------------
  // 1. Fetch Quiz Details & Questions from Firestore
  // --------------------------------------------------------------------------
  useEffect(() => {
    let active = true

    async function loadQuizData() {
      try {
        let currentQuiz = quiz || {}
        let loadedFromFirestore = false
        if (quiz?.id && !quiz?.isCustomInlineQuiz) {
          if (db) {
            try {
              const quizSnap = await getDoc(doc(db, quizCollection || 'quizzes', quiz.id))
              if (quizSnap.exists()) {
                currentQuiz = { ...quiz, id: quizSnap.id, ...quizSnap.data() }
                loadedFromFirestore = true
              }
            } catch {
              // fallback to cache/prop below
            }
          }
          if (!loadedFromFirestore) {
            try {
              const cachedList = await listPublishedQuizzes(quizCollection)
              const matched = Array.isArray(cachedList)
                ? cachedList.find((item) => item.id === quiz.id || item.slug === quiz.id)
                : null
              if (matched) {
                currentQuiz = { ...quiz, ...matched }
              }
            } catch {}
          }
        }
        if (!active) return
        setQuizDetails(currentQuiz)
        if (!userOverrodeLangRef.current) {
          const orig = getQuizOriginalLanguage(currentQuiz, siteLang || 'hi')
          setQuizLang(orig)
        }

        const embeddedQuestions =
          Array.isArray(currentQuiz.questions) && currentQuiz.questions.length > 0
            ? currentQuiz.questions
            : []

        let rawList = []
        if (loadedFromFirestore && embeddedQuestions.length > 0) {
          rawList = embeddedQuestions
            .filter(Boolean)
            .map((q, idx) => {
              const rawId = q?.id && typeof q.id === 'string' ? q.id.trim() : ''
              const isGeneric =
                !rawId ||
                rawId.startsWith('embedded_') ||
                rawId.startsWith('inline_') ||
                rawId === 'undefined' ||
                rawId === 'null'
              const stableId = isGeneric ? `${currentQuiz.id}_q${idx}` : rawId
              return normalizeQuestionRecord({
                ...q,
                id: stableId,
                quizId: currentQuiz.id || '',
                order: q.order || idx + 1,
                _collection: quizCollection || 'quizzes',
              })
            })
        } else if (!quiz?.isCustomInlineQuiz) {
          try {
            rawList = await listQuizQuestions(
              currentQuiz.id || '',
              currentQuiz.legacyCollectionName || currentQuiz.collectionId || '',
              quizCollection,
            )
          } catch (qErr) {
            console.warn('[QuizRunnerModal] listQuizQuestions failed, falling back:', qErr?.message || qErr)
          }
        }

        const fallbackQuestions = embeddedQuestions.length > 0
          ? embeddedQuestions
          : Array.isArray(quiz?.questions) && quiz.questions.length > 0
            ? quiz.questions
            : []

        const questionsList =
          rawList.length > 0
            ? rawList
            : fallbackQuestions
                .filter(Boolean)
                .map((q, idx) =>
                  normalizeQuestionRecord({
                    ...q,
                    id: q.qId || q.id || getQuestionStableId(q, currentQuiz.id || quiz?.id, idx),
                    quizId: q.quizId || currentQuiz.id || quiz?.id || '',
                    order: q.order || idx + 1,
                  }),
                )

        if (!active) return

        // Save complete questions for after-submit scoring & explanations
        solutionsRef.current = questionsList

        // Playable questions with correctOption & explanation for instant feedback
        const sanitized = questionsList.map((q, idx) => {
          const stableId = getQuestionStableId(q, currentQuiz.id, idx)
          return {
            ...q,
            id: stableId,
            quizId: q.quizId || currentQuiz.id || '',
            questionText: q.questionText || q.question || '',
            options: Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['', '', '', ''],
            imageUrl: q.imageUrl || '',
            marks: q.marks || null,
            order: q.order || idx + 1,
            correctOption: Number(q.correctOption ?? 0),
            explanation: q.explanation || '',
          }
        })
        setPlayableQuestions(sanitized)

        // Set Duration
        const durationMins = Number(currentQuiz.durationMinutes || 25)
        const totalSecs = Math.max(60, durationMins * 60)
        setTotalDurationSeconds(totalSecs)

        // Check if student was already playing this quiz (in-progress timer & answers in localStorage)
        try {
          const savedTimer = localStorage.getItem(timerStorageKey)
          if (savedTimer) {
            const parsed = JSON.parse(savedTimer)
            const remaining = Math.floor((parsed.endTime - Date.now()) / 1000)
            if (remaining > 0) {
              setRemainingSeconds(remaining)
              try {
                const savedProgress = localStorage.getItem(`${timerStorageKey}_progress`)
                if (savedProgress) {
                  const prog = JSON.parse(savedProgress)
                  if (prog?.answers && typeof prog.answers === 'object') setAnswers(prog.answers)
                  if (prog?.markedForReview && typeof prog.markedForReview === 'object') {
                    setMarkedForReview(prog.markedForReview)
                  }
                  if (prog?.visitedQuestions && typeof prog.visitedQuestions === 'object') {
                    setVisitedQuestions(prog.visitedQuestions)
                  }
                  if (Number.isInteger(prog?.currentIndex) && prog.currentIndex >= 0) {
                    setCurrentIndex(Math.min(prog.currentIndex, Math.max(0, sanitized.length - 1)))
                  }
                }
              } catch {}
              setScreen('PLAY')
              setTimerActive(true)
            } else {
              localStorage.removeItem(timerStorageKey)
              localStorage.removeItem(`${timerStorageKey}_progress`)
            }
          }
        } catch {
          // ignore localStorage error
        }
      } catch (err) {
        console.error('[QuizRunnerModal] loadQuizData error:', err)
        if (active) {
          // If questions exist in quiz prop, fallback gracefully instead of halting
          const fallbackQs = Array.isArray(quiz?.questions) ? quiz.questions.filter(Boolean) : []
          if (fallbackQs.length > 0) {
            const sanitizedFallback = fallbackQs.map((q, idx) => {
              const stableId = getQuestionStableId(q, quiz?.id, idx)
              return {
                ...q,
                id: stableId,
                quizId: q.quizId || quiz?.id || '',
                questionText: q.questionText || q.question || '',
                options: Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['', '', '', ''],
                imageUrl: q.imageUrl || '',
                marks: q.marks || null,
                order: q.order || idx + 1,
                correctOption: Number(q.correctOption ?? 0),
                explanation: q.explanation || '',
              }
            })
            setPlayableQuestions(sanitizedFallback)
            solutionsRef.current = sanitizedFallback
            setLoadError('')
          } else {
            setLoadError(err?.message || 'क्विज लोड करने में असमर्थ। कृपया पुनः प्रयास करें।')
          }
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadQuizData()

    return () => {
      active = false
    }
  }, [quiz, timerStorageKey, siteLang])

  useEffect(() => {
    if (screen !== 'PLAY') return
    try {
      localStorage.setItem(
        progressStorageKey,
        JSON.stringify({
          answers,
          currentIndex,
          markedForReview,
          visitedQuestions,
          updatedAt: Date.now(),
        }),
      )
    } catch {
      // ignore storage error
    }
  }, [screen, answers, currentIndex, markedForReview, visitedQuestions, progressStorageKey])

  // --------------------------------------------------------------------------
  // 2. Live Leaderboard & AIR Loader (RTDB-first)
  // --------------------------------------------------------------------------
  const loadBoard = useCallback(
    async (me = null, myScore = null, myTime = null, preloadedEntries = null) => {
      if (PAUSE_AIR_LEADERBOARD || quiz?.isCustomInlineQuiz) {
        setLeaderboardLoading(false)
        setLeaderboardError(false)
        setLeaderboardList([])
        const resolvedMe =
          (studentNameInput || '').trim() ||
          profile?.displayName ||
          user?.displayName ||
          me ||
          'Student'
        if (!isRetryMode && me) {
          setUserTitleText(`${resolvedMe}, आपका क्विज़ सफलतापूर्वक सबमिट हो गया है!`)
          setUserRankText(
            quiz?.isCustomInlineQuiz
              ? 'ग्लोबल लीडरबोर्ड में स्कोर जुड़ गया है'
              : 'अस्थायी रूप से बंद (स्कोर सेव हो गया है)',
          )
        } else if (isRetryMode && me) {
          setUserTitleText(`${resolvedMe}, You are 'Practicing' this Quiz.`)
          setUserRankText('N/A (अभ्यास मोड)')
        }
        return
      }
      setLeaderboardLoading(true)
      setLeaderboardError(false)
      try {
        const docs = Array.isArray(preloadedEntries)
          ? preloadedEntries
          : await getQuizLeaderboardEntries({ ...quiz, ...quizDetails })

        let guestUid = ''
        try {
          guestUid = localStorage.getItem('swadhyay_guest_uid') || ''
        } catch {
          // ignore
        }
        const currentUid = user?.uid || guestUid
        const currentProfileName =
          (studentNameInput || '').trim() ||
          profile?.displayName ||
          user?.displayName ||
          ''

        const top100 = docs
          .map((x) => {
            const isMe = currentUid && (x.userId === currentUid || x.uid === currentUid)
            const resolvedName = (isMe && currentProfileName) ? currentProfileName : (x.name || x.userName || 'Student')
            return {
              ...x,
              name: resolvedName,
            }
          })
          .slice(0, 100)

        setLeaderboardList(top100)

        const topScoreUnderRank1Val = top100.length > 1 ? top100[1].score : null
        setTopScoreUnderRank1(topScoreUnderRank1Val)

        const resolvedMe = currentProfileName || me || 'Student'
        if (!isRetryMode && resolvedMe && top100.length > 0) {
          let rIndex =
            top100.findIndex(
              (x) =>
                (currentUid && (x.userId === currentUid || x.uid === currentUid) && x.score === myScore && x.timeTakenSec === myTime) ||
                (x.name === resolvedMe && x.score === myScore && x.timeTakenSec === myTime) ||
                (x.name === resolvedMe && x.score === myScore)
            ) + 1
          if (rIndex === 0) rIndex = 1
          const bData = getBadgeAndTitle(rIndex - 1, myScore, topScoreUnderRank1Val)
          setUserTitleText(`${resolvedMe}, You are '${bData.title}' of this Quiz.`)
          setUserRankText(`${rIndex} / ${top100.length}`)
          setRankInfo({ rank: rIndex, total: top100.length })
        } else if (isRetryMode && resolvedMe) {
          setUserTitleText(`${resolvedMe}, You are 'Practicing' this Quiz.`)
          setUserRankText('N/A (अभ्यास मोड)')
        }
      } catch (e) {
        console.error('Leaderboard error:', e)
        setLeaderboardError(true)
      } finally {
        setLeaderboardLoading(false)
      }
    },
    [quizDetails, quiz, user, isRetryMode]
  )

  // Pre-load leaderboard so that previous participants are visible before submit
  useEffect(() => {
    if (PAUSE_AIR_LEADERBOARD) return
    const targetId = quizDetails?.id || quiz?.id || quizDetails?.slug || quiz?.slug
    if (targetId) {
      loadBoard()
    }
  }, [quizDetails?.id, quiz?.id, quizDetails?.slug, quiz?.slug, quizDetails?.collection, loadBoard])

  // Broadcast live presence while learner is inside this quiz
  useEffect(() => {
    const activeTitle = quizDetails?.title || quiz?.title || 'Quiz'
    const pageType = showOneLiner
      ? 'oneliner'
      : String(quizDetails?.itemType || quiz?.itemType || '').toLowerCase() === 'ncert'
        ? 'ncert'
        : String(quizDetails?.itemType || quiz?.itemType || '').toLowerCase() === 'practice'
          ? 'practice'
          : 'quiz'
    window.__swadhyayActivePresence = {
      pageType,
      pageTitle: activeTitle,
      pagePath: window.location.pathname || window.location.hash || '',
    }
    void sendUserPresence({
      ...window.__swadhyayActivePresence,
      name: (studentNameInput || '').trim() || profile?.displayName || user?.displayName || '',
    })
    return () => {
      window.__swadhyayActivePresence = null
    }
  }, [quizDetails?.title, quiz?.title, quizDetails?.itemType, quiz?.itemType, showOneLiner, studentNameInput, profile?.displayName, user?.displayName])

  // --------------------------------------------------------------------------
  // 3. Submit Logic (Score Calculation & Firestore Saving)
  // --------------------------------------------------------------------------
  const handleSubmitQuiz = useCallback(async () => {
    if (submitLockRef.current || submitting || screen !== 'PLAY') return
    submitLockRef.current = true
    setSubmitting(true)
    setShowSubmitConfirm(false)
    setTimerActive(false)
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current)

    try {
      const fullQuestions = solutionsRef.current
      const totalQuestions = fullQuestions.length
      const marksPerQuestion = Number(quizDetails.marksPerQuestion || 1)
      const negativeMarking = Number(quizDetails.negativeMarking || 0)

      let correctCount = 0
      let wrongCount = 0
      let skippedCount = 0

      fullQuestions.forEach((q) => {
        const studentAns = answers[q.id]
        if (studentAns === undefined || studentAns === null || studentAns === '') {
          skippedCount += 1
        } else if (Number(studentAns) === Number(q.correctOption)) {
          correctCount += 1
        } else {
          wrongCount += 1
        }
      })

      const answeredCount = correctCount + wrongCount
      const rawScore = correctCount * marksPerQuestion - wrongCount * negativeMarking
      const marksObtained = Math.max(0, Math.round(rawScore * 100) / 100)
      const totalMarks = totalQuestions * marksPerQuestion
      const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0
      const timeTakenSeconds = Math.max(0, totalDurationSeconds - remainingSeconds)
      const minsTaken = Math.floor(timeTakenSeconds / 60)
      const secsTaken = String(timeTakenSeconds % 60).padStart(2, '0')
      const timeTakenStr = `${minsTaken}:${secsTaken}`
      const studentName =
        (studentNameInput || '').trim() ||
        profile?.displayName ||
        user?.displayName ||
        'Student'

      const activeCode = studentCode || getOrCreateStudentCode()
      saveStudentName(studentName)
      const finalUid = user?.uid || `code_${activeCode}`

      const attemptRecord = {
        name: studentName,
        userName: studentName,
        userId: finalUid,
        uid: finalUid,
        studentCode: activeCode,
        userEmail: user?.email || '',
        email: user?.email || '',
        correct: correctCount,
        wrong: wrongCount,
        score: marksObtained,
        marksObtained,
        maxScore: totalMarks,
        totalMarks,
        accuracy,
        percentage: accuracy,
        totalQuestions,
        correctCount,
        wrongCount,
        skippedCount,
        timeTakenSec: timeTakenSeconds,
        timeTakenSeconds,
        durationSeconds: timeTakenSeconds,
        timeTakenStr,
        quizId: quizDetails.id || quiz?.id || quizDetails.slug || quiz?.slug || '',
        quizTitle: quizDetails.title || quiz?.title || 'Practice Quiz',
        answers,
        submittedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        date: new Date().toISOString(),
      }

      // Handle leaderboard and firestore save based on mode
      trackAnalyticsEvent({
        eventType: 'quiz_attempt',
        targetId: quizDetails.id || quiz?.id || '',
        targetTitle: quizDetails.title || quiz?.title || 'Quiz',
        category: 'quiz',
        uid: user?.uid || '',
        durationSeconds: timeTakenSeconds,
      })

      if (!isRetryMode) {
        if (PAUSE_AIR_LEADERBOARD) {
          setUserTitleText(`${studentName}, आपका क्विज़ सबमिट हो रहा है...`)
          setUserRankText('अस्थायी रूप से बंद')
        } else {
          setUserTitleText(`${studentName}, You are calculating your rank...`)
          setUserRankText('गणना हो रही है...')
        }

        // Save quiz attempt to Cloudflare D1 and record leaderboard entry in parallel
        const [, updatedTop100] = quiz?.isCustomInlineQuiz
          ? [null, []]
          : await Promise.all([
              saveQuizAttemptToD1(attemptRecord),
              PAUSE_AIR_LEADERBOARD
                ? Promise.resolve([])
                : recordQuizLeaderboardEntry({ ...quiz, ...quizDetails }, attemptRecord),
            ])
        const remainingGlobalDelta = Math.max(
          0,
          Number((marksObtained - instantLeaderboardPointsRef.current).toFixed(4)),
        )
        if (!PAUSE_GLOBAL_LEADERBOARD && remainingGlobalDelta > 0) {
          void recordGlobalLeaderboardEntry({
            uid: user?.uid || '',
            studentCode: getStoredStudentCode(),
            name: studentName,
            scoreDelta: remainingGlobalDelta,
          })
        }
        loadBoard(studentName, marksObtained, timeTakenSeconds, updatedTop100)
        try {
          window.dispatchEvent(new CustomEvent('swadhyay_quiz_completed'))
        } catch {}
      } else {
        setUserTitleText(`${studentName}, You are 'Practicing' this Quiz.`)
        setUserRankText('N/A (अभ्यास मोड)')
        loadBoard(studentName, marksObtained, timeTakenSeconds)
      }

      // Clear localStorage timer & progress
      try {
        localStorage.removeItem(timerStorageKey)
        localStorage.removeItem(progressStorageKey)
      } catch {
        // ignore
      }

      setResultData({
        marksObtained,
        totalMarks,
        accuracy,
        totalQuestions,
        correctCount,
        wrongCount,
        skippedCount,
        timeTakenSeconds,
      })

      if (typeof onAttemptSaved === 'function') {
        onAttemptSaved(attemptRecord)
      }

      setSolutionsQuestions(fullQuestions)
      setScreen('RESULT')
    } catch (err) {
      submitLockRef.current = false
      alert(`Submission error: ${err?.message || 'Failed to submit quiz.'}`)
    } finally {
      setSubmitting(false)
    }
  }, [
    submitting,
    screen,
    quizDetails,
    answers,
    totalDurationSeconds,
    remainingSeconds,
    user,
    timerStorageKey,
    onAttemptSaved,
    isRetryMode,
    loadBoard,
  ])

  // --------------------------------------------------------------------------
  // 3. Timer & Auto-Submit Countdown
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!timerActive || screen !== 'PLAY') {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current)
      return
    }

    timerIntervalRef.current = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerIntervalRef.current)
          setTimerActive(false)
          // Auto-submit when time reaches 0
          handleSubmitQuiz()
          return 0
        }

        // 5 Minutes Left Warning (300s)
        if (prev <= 300 && prev > 295 && !warning5mShown) {
          setWarning5mShown(true)
          setActiveBanner({
            text: '⚠️ ध्यान दें: केवल 5 मिनट शेष हैं! कृपया अपने उत्तरों की समीक्षा करें।',
            urgent: false,
          })
          setTimeout(() => setActiveBanner(null), 8000)
        }

        // 1 Minute Left Warning (60s)
        if (prev <= 60 && prev > 55 && !warning1mShown) {
          setWarning1mShown(true)
          setActiveBanner({
            text: '⏰ अंतिम चेतावनी: केवल 1 मिनट शेष है! क्विज़ जल्द ही स्वतः सबमिट हो जाएगी।',
            urgent: true,
          })
          setTimeout(() => setActiveBanner(null), 8000)
        }

        return prev - 1
      })
    }, 1000)

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current)
    }
  }, [timerActive, screen, warning5mShown, warning1mShown, handleSubmitQuiz])

  // --------------------------------------------------------------------------
  // 4. Start Quiz Action
  // --------------------------------------------------------------------------
  function handleStartQuiz(shouldShuffle = false) {
    const trimmedName = (studentNameInput || '').trim()
    if (!trimmedName) {
      setNameError(
        quizLang === 'hi'
          ? 'कृपया क्विज़ शुरू करने से पहले अपना नाम दर्ज करें (लीडरबोर्ड के लिए)।'
          : 'Please enter your name before starting the quiz (for the Leaderboard).'
      )
      return
    }

    if (shouldShuffle && playableQuestions.length > 1) {
      const shuffledPlayable = [...playableQuestions]
      for (let i = shuffledPlayable.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[shuffledPlayable[i], shuffledPlayable[j]] = [shuffledPlayable[j], shuffledPlayable[i]]
      }
      setPlayableQuestions(shuffledPlayable)

      const solMap = new Map((solutionsRef.current || []).map((q) => [q.id, q]))
      const reorderedSolutions = shuffledPlayable
        .map((pq) => solMap.get(pq.id))
        .filter(Boolean)
      if (reorderedSolutions.length === shuffledPlayable.length) {
        solutionsRef.current = reorderedSolutions
        setSolutionsQuestions(reorderedSolutions)
      }
    }

    saveStudentName(trimmedName)

    const durationMins = Number(quizDetails.durationMinutes || 25)
    const secs = Math.max(60, durationMins * 60)
    setRemainingSeconds(secs)
    setTimerActive(true)

    // Store in localStorage for reload recovery
    try {
      const endTime = Date.now() + secs * 1000
      localStorage.setItem(
        timerStorageKey,
        JSON.stringify({ quizId: quizDetails.id, endTime, durationSeconds: secs }),
      )
    } catch {
      // ignore
    }

    instantLeaderboardPointsRef.current = 0
    setCurrentIndex(0)
    setVisitedQuestions({ 0: true })
    setLastAnsweredEvent({ idx: -1, seq: 0 })
    setScreen('PLAY')
  }

  // --------------------------------------------------------------------------
  // 5. Option Selection & Navigation Actions
  // --------------------------------------------------------------------------
  function handleSelectOption(qId, optIdx, qIdx, event) {
    // एक बार विकल्प चुनने के बाद विकल्प लॉक हो जाए, यूजर अन्य विकल्प न चुन सके
    if (answers[qId] !== undefined && answers[qId] !== null) {
      return
    }

    const targetQ = playableQuestions[qIdx] || playableQuestions.find((item) => item.id === qId)
    const isCorrect = Number(optIdx) === Number(targetQ?.correctOption ?? 0)
    if (autoScrollSettings.showCorrectAnswer !== false) {
      if (isCorrect) {
        playCorrectSound()
        launchCorrectConfetti(event?.currentTarget)
      } else {
        playWrongSound()
        triggerErrorVibration()
      }
    }

    if (
      !isCorrect &&
      autoScrollSettings.bookmarkWrongAnswers !== false &&
      targetQ &&
      !isQuestionBookmarked(targetQ, qIdx)
    ) {
      void handleToggleBookmark(targetQ, qIdx)
    }

    if (isCorrect && targetQ && isQuestionBookmarked(targetQ, qIdx)) {
      const currentQuizId = String(targetQ?.quizId || quizDetails?.id || quiz?.id || '').trim()
      const stableQId = getQuestionStableId(targetQ, currentQuizId, qIdx)
      const qText = String(targetQ?.questionText || targetQ?.question || '').trim()
      void recordBookmarkedQuestionCorrectAttempt(user?.uid || '', userBookmarks, {
        id: stableQId.startsWith('q_') ? stableQId : `q_${stableQId}`,
        qId: stableQId,
        type: 'question',
        title: qText,
        questionText: qText,
      })

      if (!isRetryMode && !PAUSE_GLOBAL_LEADERBOARD) {
        const marksPerQ = Math.max(0.25, Number(quizDetails?.marksPerQuestion || quiz?.marksPerQuestion || 1))
        instantLeaderboardPointsRef.current += marksPerQ
        const activeName =
          String(
            studentName ||
              getStoredStudentName() ||
              user?.displayName ||
              user?.email?.split('@')[0] ||
              'Student',
          ).trim() || 'Student'
        const activeCode = getStoredStudentCode() || (!user?.uid ? getOrCreateStudentCode() : '')
        void recordGlobalLeaderboardEntry({
          uid: user?.uid || '',
          studentCode: activeCode,
          name: activeName,
          scoreDelta: marksPerQ,
        }).then((res) => {
          if (res) {
            try {
              window.dispatchEvent(new CustomEvent('swadhyay_quiz_completed'))
            } catch {}
          }
        })
      }
    }

    setAnswers((prev) => {
      if (prev[qId] !== undefined && prev[qId] !== null) return prev
      return {
        ...prev,
        [qId]: optIdx,
      }
    })
    setLastAnsweredEvent((prev) => ({ idx: qIdx, seq: prev.seq + 1 }))

    // Auto-scroll screen so explanation is visible
    setTimeout(() => {
      const explEl = document.getElementById(`explanation-${qIdx}`)
      if (explEl) {
        explEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    }, 120)
  }

  function handleToggleMarkForReview(qId) {
    setMarkedForReview((prev) => ({
      ...prev,
      [qId]: !prev[qId],
    }))
  }

  const handleJumpToQuestion = useCallback((targetIdx) => {
    if (targetIdx < 0 || targetIdx >= playableQuestions.length) return
    setVisitedQuestions((prev) => (prev[targetIdx] ? prev : { ...prev, [targetIdx]: true }))
    setCurrentIndex(targetIdx)
    if (targetIdx >= playableQuestions.length - 1) {
      setReachedLastQuestion(true)
    }
    setShowMobilePalette(false)
    const el = document.getElementById(`question-card-${targetIdx}`)
    visibleQuestionIdxRef.current = targetIdx
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [playableQuestions.length])

  const handleJumpToNextQuestion = useCallback(() => {
    if (!playableQuestions.length) return
    const cards = document.querySelectorAll('.mqp-question-block[data-q-index]')
    let currentTopIdx = visibleQuestionIdxRef.current
    if (cards.length) {
      const topAnchor = 72
      let bestIdx = -1
      let bestDist = Infinity
      for (let i = 0; i < cards.length; i += 1) {
        const el = cards[i]
        const rect = el.getBoundingClientRect()
        if (rect.bottom <= topAnchor) continue
        const dist = Math.abs(rect.top - topAnchor)
        if (dist < bestDist) {
          bestDist = dist
          const parsed = Number(el.getAttribute('data-q-index'))
          if (!Number.isNaN(parsed)) bestIdx = parsed
        }
        if (rect.top >= topAnchor) break
      }
      if (bestIdx >= 0) currentTopIdx = bestIdx
    }

    const isUnattempted = (q) => q && (answers[q.id] === undefined || answers[q.id] === null)

    let nextUnattemptedIdx = -1
    for (let i = currentTopIdx + 1; i < playableQuestions.length; i += 1) {
      if (isUnattempted(playableQuestions[i])) {
        nextUnattemptedIdx = i
        break
      }
    }
    if (nextUnattemptedIdx === -1) {
      for (let i = 0; i <= currentTopIdx; i += 1) {
        if (isUnattempted(playableQuestions[i])) {
          nextUnattemptedIdx = i
          break
        }
      }
    }

    if (nextUnattemptedIdx >= 0) {
      manualBarToggleUntilRef.current = Date.now() + 900
      if (isMobileScreen) {
        setBarsHidden(true)
      }
      setVisitedQuestions((prev) =>
        prev[nextUnattemptedIdx] ? prev : { ...prev, [nextUnattemptedIdx]: true },
      )
      setCurrentIndex(nextUnattemptedIdx)
      if (nextUnattemptedIdx >= playableQuestions.length - 1) {
        setReachedLastQuestion(true)
      }
      setShowMobilePalette(false)
      visibleQuestionIdxRef.current = nextUnattemptedIdx

      window.requestAnimationFrame(() => {
        const targetEl = document.getElementById(`question-card-${nextUnattemptedIdx}`)
        if (!targetEl) return
        const canWindowScroll =
          document.documentElement.scrollHeight > window.innerHeight + 4
        if (canWindowScroll) {
          const rect = targetEl.getBoundingClientRect()
          const targetY = Math.max(0, Math.round(window.scrollY + rect.top - 4))
          window.scrollTo({ top: targetY, behavior: 'smooth' })
        } else {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    } else {
      manualBarToggleUntilRef.current = Date.now() + 900
      if (isMobileScreen) {
        setBarsHidden(true)
      }
      window.requestAnimationFrame(() => {
        const endCard = document.querySelector('.mqp-feed-end-card')
        if (endCard) {
          endCard.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    }
  }, [playableQuestions, answers, isMobileScreen])

  const [soundMuted, setSoundMuted] = useState(() => isQuizSoundMuted())
  const [confettiEnabled, setConfettiEnabled] = useState(() => isQuizConfettiEnabled())
  const [wrongQuizNotice, setWrongQuizNotice] = useState('')

  function handleToggleSound() {
    setSoundMuted((prev) => {
      const next = !prev
      setQuizSoundMuted(next)
      return next
    })
  }

  function handleToggleConfetti() {
    setConfettiEnabled((prev) => {
      const next = !prev
      setQuizConfettiEnabled(next)
      return next
    })
  }

  const [settingsResetDone, setSettingsResetDone] = useState(false)
  function handleResetQuizSettingsToDefault() {
    setSoundMuted(false)
    setQuizSoundMuted(false)
    setConfettiEnabled(true)
    setQuizConfettiEnabled(true)
    updateAutoScrollSettings({
      enabled: true,
      delaySeconds: 10,
      showCorrectAnswer: true,
      showExplanation: true,
      showDownArrow: true,
      floatingDownArrow: false,
      downArrowPos: null,
      bookmarkWrongAnswers: true,
    })
    setSettingsResetDone(true)
    setTimeout(() => setSettingsResetDone(false), 1500)
  }

  // Draggable state & handlers for Floating Down Arrow Button
  const downArrowBtnRef = useRef(null)
  const downArrowDragRef = useRef(null)
  const downArrowSuppressClickRef = useRef(false)
  const [downArrowLivePos, setDownArrowLivePos] = useState(null)
  const [isDraggingDownArrow, setIsDraggingDownArrow] = useState(false)

  const clampDownArrowPos = useCallback((x, y) => {
    const size = 34
    const margin = 4
    const vw = typeof window !== 'undefined' ? window.innerWidth : 360
    const vh = typeof window !== 'undefined' ? window.innerHeight : 640
    return {
      x: Math.min(Math.max(margin, Math.round(x)), Math.max(margin, vw - size - margin)),
      y: Math.min(Math.max(margin, Math.round(y)), Math.max(margin, vh - size - margin)),
    }
  }, [])

  const handleDownArrowPointerDown = useCallback(
    (e) => {
      if (autoScrollSettings.floatingDownArrow !== true) return
      if (e.button !== undefined && e.button !== 0) return
      const btn = downArrowBtnRef.current
      if (!btn) return
      const rect = btn.getBoundingClientRect()
      downArrowDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: rect.left,
        originY: rect.top,
        lastX: rect.left,
        lastY: rect.top,
        moved: false,
      }
      try {
        btn.setPointerCapture(e.pointerId)
      } catch {}
    },
    [autoScrollSettings.floatingDownArrow],
  )

  const handleDownArrowPointerMove = useCallback(
    (e) => {
      const drag = downArrowDragRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      if (!drag.moved && Math.hypot(dx, dy) < 6) return
      drag.moved = true
      const next = clampDownArrowPos(drag.originX + dx, drag.originY + dy)
      drag.lastX = next.x
      drag.lastY = next.y
      if (!isDraggingDownArrow) setIsDraggingDownArrow(true)
      setDownArrowLivePos(next)
      e.preventDefault()
    },
    [clampDownArrowPos, isDraggingDownArrow],
  )

  const handleDownArrowPointerEnd = useCallback(
    (e) => {
      const drag = downArrowDragRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      const btn = downArrowBtnRef.current
      try {
        btn?.releasePointerCapture?.(e.pointerId)
      } catch {}
      downArrowDragRef.current = null
      setIsDraggingDownArrow(false)
      if (drag.moved) {
        downArrowSuppressClickRef.current = true
        const saved = clampDownArrowPos(drag.lastX, drag.lastY)
        setDownArrowLivePos(null)
        updateAutoScrollSettings({ downArrowPos: saved })
        setTimeout(() => {
          downArrowSuppressClickRef.current = false
        }, 80)
      }
    },
    [clampDownArrowPos, updateAutoScrollSettings],
  )

  const handleDownArrowClick = useCallback(
    (e) => {
      if (downArrowSuppressClickRef.current) {
        e.preventDefault()
        e.stopPropagation()
        downArrowSuppressClickRef.current = false
        return
      }
      handleJumpToNextQuestion(e)
    },
    [handleJumpToNextQuestion],
  )

  useEffect(() => {
    if (autoScrollSettings.floatingDownArrow !== true || !autoScrollSettings.downArrowPos) return
    const handleResize = () => {
      const prev = autoScrollSettings.downArrowPos
      if (!prev) return
      const clamped = clampDownArrowPos(prev.x, prev.y)
      if (clamped.x !== prev.x || clamped.y !== prev.y) {
        updateAutoScrollSettings({ downArrowPos: clamped })
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [
    autoScrollSettings.floatingDownArrow,
    autoScrollSettings.downArrowPos,
    clampDownArrowPos,
    updateAutoScrollSettings,
  ])

  // Track visited questions as student scrolls through the vertical feed
  useEffect(() => {
    if (screen !== 'PLAY' || playableQuestions.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (isRotatingRef.current) return
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-q-index'))
            if (!Number.isNaN(idx)) {
              setVisitedQuestions((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
              setCurrentIndex(idx)
              if (idx >= playableQuestions.length - 1) {
                setReachedLastQuestion(true)
              }
            } else if (entry.target.classList.contains('mqp-feed-end-card')) {
              setReachedLastQuestion(true)
            }
          }
        })
      },
      { threshold: 0.25 },
    )

    playableQuestions.forEach((_, idx) => {
      const el = document.getElementById(`question-card-${idx}`)
      if (el) observer.observe(el)
    })

    const endCardEl = document.querySelector('.mqp-feed-end-card')
    if (endCardEl) observer.observe(endCardEl)

    return () => observer.disconnect()
  }, [screen, playableQuestions])

  // Auto-scroll after configured delay after each answered question, hiding all bars for full-screen focus
  useEffect(() => {
    if (
      screen !== 'PLAY' ||
      playableQuestions.length === 0 ||
      !autoScrollSettings.enabled ||
      lastAnsweredEvent.idx < 0
    ) {
      return undefined
    }

    const rawDelay = Number(autoScrollSettings.delaySeconds)
    const safeDelaySeconds = Number.isFinite(rawDelay) ? Math.min(30, Math.max(0, rawDelay)) : 10
    const delayMs = Math.round(safeDelaySeconds * 1000)

    const timerId = setTimeout(() => {
      const currentAnswers = answersRef.current || {}
      const isUnattempted = (q) => q && (currentAnswers[q.id] === undefined || currentAnswers[q.id] === null)

      let nextIdx = -1
      for (let i = lastAnsweredEvent.idx + 1; i < playableQuestions.length; i += 1) {
        if (isUnattempted(playableQuestions[i])) {
          nextIdx = i
          break
        }
      }
      if (nextIdx === -1) {
        for (let i = 0; i <= lastAnsweredEvent.idx && i < playableQuestions.length; i += 1) {
          if (isUnattempted(playableQuestions[i])) {
            nextIdx = i
            break
          }
        }
      }

      // Hide top menu bar, progress strip, and bottom question palette bar on auto-scroll
      manualBarToggleUntilRef.current = Date.now() + 2000
      setBarsHidden(true)
      setShowMobilePalette(false)
      setShowAutoScrollSettings(false)

      try {
        if (
          isMobileScreen &&
          isLandscapeMobile &&
          document.documentElement?.requestFullscreen &&
          !document.fullscreenElement
        ) {
          document.documentElement.requestFullscreen().catch(() => {})
        }
      } catch {}

      if (nextIdx >= 0) {
        setVisitedQuestions((prev) => (prev[nextIdx] ? prev : { ...prev, [nextIdx]: true }))
        setCurrentIndex(nextIdx)
        if (nextIdx >= playableQuestions.length - 1) {
          setReachedLastQuestion(true)
        }
        visibleQuestionIdxRef.current = nextIdx
      }

      // Wait 2 frames for bars-hidden layout to settle before computing scroll target
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (nextIdx >= 0) {
            const targetEl = document.getElementById(`question-card-${nextIdx}`)
            if (!targetEl) return
            const canWindowScroll =
              document.documentElement.scrollHeight > window.innerHeight + 4
            if (canWindowScroll) {
              const rect = targetEl.getBoundingClientRect()
              const targetY = Math.max(0, Math.round(window.scrollY + rect.top - 4))
              window.scrollTo({ top: targetY, behavior: 'smooth' })
            } else {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          } else {
            const endCard = document.querySelector('.mqp-feed-end-card')
            if (endCard) {
              endCard.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          }
        })
      })
    }, delayMs)

    return () => clearTimeout(timerId)
  }, [
    screen,
    lastAnsweredEvent,
    playableQuestions,
    autoScrollSettings.enabled,
    autoScrollSettings.delaySeconds,
    isMobileScreen,
  ])

  const isLastQuestionReached =
    reachedLastQuestion ||
    Boolean(visitedQuestions[playableQuestions.length - 1]) ||
    currentIndex >= playableQuestions.length - 1 ||
    playableQuestions.length <= 1

  // --------------------------------------------------------------------------
  // 6. Question Palette Status Helper
  // --------------------------------------------------------------------------
  const getPaletteStatus = useCallback((idx, qId) => {
    const isVisited = Boolean(visitedQuestions[idx])
    const isAnswered = answers[qId] !== undefined && answers[qId] !== null
    const isMarked = Boolean(markedForReview[qId])

    if (isAnswered && isMarked) return 'is-answered-marked'
    if (isMarked) return 'is-marked'
    if (isAnswered) return 'is-answered'
    if (isVisited) return 'is-not-answered'
    return 'is-not-visited'
  }, [visitedQuestions, answers, markedForReview])

  // Calculate live stats
  const paletteStats = useMemo(() => {
    let answered = 0
    let marked = 0
    let notAnswered = 0
    let notVisited = 0

    playableQuestions.forEach((q, idx) => {
      const status = getPaletteStatus(idx, q.id)
      if (status === 'is-answered' || status === 'is-answered-marked') answered += 1
      if (status === 'is-marked' || status === 'is-answered-marked') marked += 1
      if (status === 'is-not-answered') notAnswered += 1
      if (status === 'is-not-visited') notVisited += 1
    })

    return { answered, notAnswered, marked, notVisited }
  }, [playableQuestions, getPaletteStatus])

  // Timer formatting
  const timerMins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0')
  const timerSecs = String(remainingSeconds % 60).padStart(2, '0')
  const isUrgentTimer = remainingSeconds <= 120 && remainingSeconds > 0

  // --------------------------------------------------------------------------
  // 7. Restart / Close Actions & Result Screen Lifecycle
  // --------------------------------------------------------------------------
  function handleAttemptAgain() {
    submitLockRef.current = false
    setIsRetryMode(true)
    setAnswers({})
    setMarkedForReview({})
    setVisitedQuestions({ 0: true })
    setReachedLastQuestion(false)
    instantLeaderboardPointsRef.current = 0
    setCurrentIndex(0)
    setResultData(null)
    setWarning5mShown(false)
    setWarning1mShown(false)
    setActiveBanner(null)
    try {
      localStorage.removeItem(timerStorageKey)
      localStorage.removeItem(progressStorageKey)
    } catch {
      // ignore
    }
    setScreen('START')
  }

  function handleClosePlayer() {
    setIsRetryMode(false)
    try {
      const exitFs =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.msExitFullscreen
      if (exitFs && (document.fullscreenElement || document.webkitFullscreenElement)) {
        Promise.resolve(exitFs.call(document)).catch(() => {})
      }
    } catch {}
    try {
      localStorage.removeItem(timerStorageKey)
      localStorage.removeItem(progressStorageKey)
    } catch {
      // ignore
    }
    onClose()
  }

  const isOneLinerAllowed = showOneLinerGlobal !== false && quizDetails?.showOneLiner !== false

  const oneLinerQuestions =
    playableQuestions.length > 0
      ? playableQuestions
      : solutionsQuestions.length > 0
        ? solutionsQuestions
        : []

  const hasAnyOneLinerExp = oneLinerQuestions.some((q) => Boolean(getDisplayQuestion(q).explanation))

  const stopOneLinerSpeech = useCallback(() => {
    if (oneLinerSpeechRef.current) {
      oneLinerSpeechRef.current.stop()
      oneLinerSpeechRef.current = null
    } else {
      stopAllSpeech()
    }
    oneLinerWordHighlighterRef.current?.clear()
    oneLinerWordHighlighterRef.current = null
    clearWordHighlight()
    setIsOneLinerSpeaking(false)
    setIsOneLinerPaused(false)
    setSpeakingOneLinerIdx(-1)
    setShowBarTtsSettings(false)
  }, [])

  useEffect(() => {
    if (!showOneLiner) {
      stopOneLinerSpeech()
    }
  }, [showOneLiner, stopOneLinerSpeech])

  useEffect(() => {
    if (!showBarTtsSettings) return
    const handleOutsideClick = (e) => {
      if (barTtsSettingsRef.current && !barTtsSettingsRef.current.contains(e.target)) {
        setShowBarTtsSettings(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [showBarTtsSettings])

  useEffect(() => {
    if (!showAutoScrollSettings) return
    const handleOutsideClick = (e) => {
      if (autoScrollSettingsRef.current && !autoScrollSettingsRef.current.contains(e.target)) {
        setShowAutoScrollSettings(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [showAutoScrollSettings])

  useEffect(() => () => stopOneLinerSpeech(), [stopOneLinerSpeech])

  const startOneLinerSpeech = (startIdx = 0, overrideSettings = ttsSettings) => {
    if (oneLinerQuestions.length === 0) return

    if (oneLinerSpeechRef.current) {
      oneLinerSpeechRef.current.stop()
      oneLinerSpeechRef.current = null
    }

    const ttsItems = oneLinerQuestions.map((q) => {
      const dq = getDisplayQuestion(q)
      const correctIdx = Number(q.correctOption ?? 0)
      const correctText =
        Array.isArray(dq.options) && dq.options[correctIdx] !== undefined
          ? dq.options[correctIdx]
          : ''
      return {
        question: stripExamTagForOneLiner(dq.questionText),
        answer: correctText,
        explanation: dq.explanation || '',
      }
    })

    setIsOneLinerSpeaking(true)
    setIsOneLinerPaused(false)
    oneLinerSpeechRef.current = speakOneLinerItems({
      items: ttsItems,
      startIndex: startIdx,
      showExplanation: showOneLinerExp,
      lang: quizLang,
      voiceId: overrideSettings.voiceId,
      rate: overrideSettings.rate,
      onItemStart: (idx) => {
        setSpeakingOneLinerIdx(idx)
        const el = oneLinerItemRefs.current[idx]
        oneLinerWordHighlighterRef.current?.clear()
        oneLinerWordHighlighterRef.current = el ? createWordHighlighter(el) : null
        if (el && typeof el.getBoundingClientRect === 'function') {
          const rect = el.getBoundingClientRect()
          const topBound = 8
          const bottomBound = (window.innerHeight || 700) - 76
          const isFullyVisible = rect.top >= topBound && rect.bottom <= bottomBound
          if (!isFullyVisible) {
            const targetTop = Math.max(0, window.scrollY + rect.top - topBound)
            window.scrollTo({ top: targetTop, behavior: 'smooth' })
          }
        }
      },
      onWordProgress: (wordText) => {
        oneLinerWordHighlighterRef.current?.highlightWord(wordText)
      },
      onEnd: () => {
        oneLinerWordHighlighterRef.current?.clear()
        oneLinerWordHighlighterRef.current = null
        setIsOneLinerSpeaking(false)
        setIsOneLinerPaused(false)
        setSpeakingOneLinerIdx(-1)
        setShowBarTtsSettings(false)
        oneLinerSpeechRef.current = null
      },
      onError: () => {
        oneLinerWordHighlighterRef.current?.clear()
        oneLinerWordHighlighterRef.current = null
        setIsOneLinerSpeaking(false)
        setIsOneLinerPaused(false)
        setSpeakingOneLinerIdx(-1)
        setShowBarTtsSettings(false)
        oneLinerSpeechRef.current = null
      },
    })
  }

  const handleToggleOneLinerSpeech = () => {
    if (isOneLinerSpeaking) {
      stopOneLinerSpeech()
      return
    }
    startOneLinerSpeech(0, ttsSettings)
  }

  const handlePauseResumeOneLinerSpeech = () => {
    if (!isOneLinerSpeaking || !oneLinerSpeechRef.current) return
    if (isOneLinerPaused) {
      oneLinerSpeechRef.current.resume?.()
      setIsOneLinerPaused(false)
    } else {
      oneLinerSpeechRef.current.pause?.()
      setIsOneLinerPaused(true)
    }
  }

  const handlePrevOneLinerSpeech = () => {
    if (oneLinerQuestions.length === 0) return
    const prevIdx = Math.max(0, (speakingOneLinerIdx >= 0 ? speakingOneLinerIdx : 0) - 1)
    startOneLinerSpeech(prevIdx, ttsSettings)
  }

  const handleNextOneLinerSpeech = () => {
    if (oneLinerQuestions.length === 0) return
    const nextIdx = Math.min(
      oneLinerQuestions.length - 1,
      (speakingOneLinerIdx >= 0 ? speakingOneLinerIdx : 0) + 1,
    )
    startOneLinerSpeech(nextIdx, ttsSettings)
  }

  const handleUpdateTtsSettings = (patch) => {
    const next = { ...ttsSettings, ...patch }
    setTtsSettings(next)
    saveTtsSettings(next)
    if (isOneLinerSpeaking) {
      if (patch.voiceId !== undefined && patch.voiceId !== ttsSettings.voiceId) {
        const resumeIdx = speakingOneLinerIdx >= 0 ? speakingOneLinerIdx : 0
        startOneLinerSpeech(resumeIdx, next)
      } else if (patch.rate !== undefined && oneLinerSpeechRef.current?.setRate) {
        oneLinerSpeechRef.current.setRate(next.rate)
      }
    }
  }

  const handleTestVoiceSample = () => {
    const targetIdx = speakingOneLinerIdx >= 0 ? speakingOneLinerIdx : 0
    startOneLinerSpeech(targetIdx, ttsSettings)
  }

  const handleCloseOneLiner = () => {
    stopOneLinerSpeech()
    setShowOneLiner(false)
    if (initialOneLiner && screen === 'START') {
      handleClosePlayer()
    }
  }

  const renderTtsSettingsCard = (extraClass = '', onClose = () => {}) => (
    <div
      className={`mqp-oneliner-tts-card ${extraClass}`.trim()}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="आवाज़ व स्पीड सेटिंग्स"
    >
      <div className="mqp-tts-card-header">
        <span>🎙️ आवाज़ व स्पीड सेटिंग्स</span>
        <div className="mqp-tts-header-right">
          <button
            type="button"
            className="mqp-tts-test-btn"
            onClick={handleTestVoiceSample}
            title="चुनी हुई आवाज़ टेस्ट करें"
          >
            <Volume2 size={13} />
            <span>टेस्ट</span>
          </button>
          <button
            type="button"
            className="mqp-tts-card-close"
            onClick={onClose}
            aria-label="Close voice settings"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="mqp-tts-section">
        <div className="mqp-tts-label-row">
          <span>वॉइस स्पीड</span>
          <strong>{Number(ttsSettings.rate).toFixed(2)}x</strong>
        </div>
        <input
          type="range"
          min="0.6"
          max="1.5"
          step="0.05"
          value={ttsSettings.rate}
          onChange={(e) => handleUpdateTtsSettings({ rate: Number(e.target.value) })}
          className="mqp-tts-range"
          aria-label="Voice speed"
        />
        <div className="mqp-tts-speed-presets">
          {[0.75, 1.0, 1.25, 1.45].map((spd) => (
            <button
              key={spd}
              type="button"
              className={`mqp-tts-speed-pill ${Math.abs(ttsSettings.rate - spd) < 0.03 ? 'is-selected' : ''}`}
              onClick={() => handleUpdateTtsSettings({ rate: spd })}
            >
              {spd === 1.0 ? 'सामान्य' : `${spd}x`}
            </button>
          ))}
        </div>
      </div>

      <div className="mqp-tts-section">
        <div className="mqp-tts-label-row">
          <span>आवाज़ चुनें (हिंदी)</span>
        </div>
        <div className="mqp-tts-voice-grid">
          {TTS_VOICE_PRESETS.map((preset) => {
            const selected = ttsSettings.voiceId === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                className={`mqp-tts-voice-btn ${selected ? 'is-selected' : ''}`}
                onClick={() => handleUpdateTtsSettings({ voiceId: preset.id })}
              >
                <span className="mqp-tts-voice-title">
                  {preset.gender === 'female' ? '👩 ' : '👨 '}
                  {preset.label}
                </span>
                <span className="mqp-tts-voice-sub">{preset.subLabel}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )

  const oneLinerModal = showOneLiner ? wrapPortal(
    <div
      className={`mqp-oneliner-backdrop modern-quiz-player theme-${quizTheme}`}
      data-theme={quizTheme}
      role="dialog"
      aria-modal="true"
      aria-label={st.oneLinerTitle}
      onClick={handleCloseOneLiner}
    >
      <div className="mqp-oneliner-modal" onClick={(e) => e.stopPropagation()}>
        <header className={`mqp-oneliner-header${oneLinerHeaderHidden ? ' is-scroll-hidden' : ''}`}>
          <div className="mqp-oneliner-header-left">
            <div className="mqp-oneliner-title-row">
              <h2 className="mqp-oneliner-title">{st.oneLinerTitle}</h2>
              <span className="mqp-oneliner-count">
                {st.oneLinerQuestionsCount(oneLinerQuestions.length)}
              </span>
            </div>
            <p className="mqp-oneliner-subtitle">{displayQuizTitle}</p>
          </div>
          <div className="mqp-oneliner-header-actions">
            {oneLinerQuestions.length > 0 ? (
              <button
                type="button"
                className={`mqp-topbar-toggle-btn mqp-oneliner-tts-btn ${isOneLinerSpeaking ? 'is-speaking' : ''}`}
                onClick={handleToggleOneLinerSpeech}
                title={isOneLinerSpeaking ? 'पढ़ना बंद करें' : '1 लाइनर सुनें (हिंदी आवाज़)'}
                aria-label={isOneLinerSpeaking ? 'Stop reading 1-liner' : 'Read 1-liner aloud'}
              >
                {isOneLinerSpeaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            ) : null}
            {hasAnyOneLinerExp ? (
              <button
                type="button"
                className={`mqp-topbar-toggle-btn mqp-oneliner-exp-toggle ${showOneLinerExp ? 'is-active' : ''}`}
                onClick={() => setShowOneLinerExp((prev) => !prev)}
                title={showOneLinerExp ? st.oneLinerHideExp : st.oneLinerShowExp}
              >
                <FileText size={14} />
                <span>{showOneLinerExp ? st.oneLinerHideExp : st.oneLinerShowExp}</span>
              </button>
            ) : null}
            <button
              type="button"
              className={`mqp-topbar-toggle-btn mqp-lang-toggle-btn ${isTranslating ? 'is-translating' : ''}`}
              onClick={handleToggleLanguage}
              title={quizLang === 'en' ? 'हिंदी में बदलें' : 'Switch to English'}
              aria-label="Toggle Language"
              disabled={isTranslating}
            >
              {isTranslating ? (
                <Loader2 size={15} className="mqp-spin" />
              ) : (
                quizLang === 'en' ? 'हिं' : 'E'
              )}
            </button>
            <button
              type="button"
              className="mqp-topbar-toggle-btn mqp-theme-toggle-btn"
              onClick={handleToggleTheme}
              title={quizTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
              aria-label="Toggle Theme"
            >
              {quizTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              type="button"
              className="mqp-topbar-toggle-btn mqp-oneliner-close-btn"
              onClick={handleCloseOneLiner}
              title={quizLang === 'en' ? 'Close' : 'बंद करें'}
              aria-label="Close 1-Liner"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {isTranslating ? (
          <div className="mqp-translating-banner">
            <Loader2 size={15} className="mqp-spin" />
            <span>
              {quizLang === 'en'
                ? `English Questions are being fetched (${translationProgress.current}/${translationProgress.total})...`
                : `हिंदी में प्रश्न लोड हो रहे हैं (${translationProgress.current}/${translationProgress.total})...`}
            </span>
          </div>
        ) : null}

        <div className="mqp-oneliner-body" ref={oneLinerBodyRef}>
          {loading && oneLinerQuestions.length === 0 ? (
            <div className="mqp-oneliner-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Loader2 size={20} className="mqp-spin" />
              <span>{st.loadingQuestions}</span>
            </div>
          ) : oneLinerQuestions.length === 0 ? (
            <div className="mqp-oneliner-empty">{st.noQuestions}</div>
          ) : (
            <div
              className="mqp-oneliner-list"
              style={{ '--oneliner-zoom': oneLinerZoomScale }}
            >
              {oneLinerQuestions.map((q, idx) => {
                const dq = getDisplayQuestion(q)
                const cleanQuestionText = stripExamTagForOneLiner(dq.questionText)
                const correctIdx = Number(q.correctOption ?? 0)
                const correctText =
                  Array.isArray(dq.options) && dq.options[correctIdx] !== undefined
                    ? dq.options[correctIdx]
                    : ''

                return (
                  <div
                    key={q.id || idx}
                    ref={(el) => {
                      if (el) oneLinerItemRefs.current[idx] = el
                      else delete oneLinerItemRefs.current[idx]
                    }}
                    onDoubleClick={(e) => {
                      if (e.target.closest('button, a, input, textarea, select')) return
                      const now = Date.now()
                      if (now - oneLinerTapRef.current.lastTriggerAt < 450) return
                      oneLinerTapRef.current.lastTriggerAt = now
                      startOneLinerSpeech(idx, ttsSettings)
                    }}
                    onTouchStart={(e) => {
                      if (!e.touches || e.touches.length !== 1) {
                        oneLinerTapRef.current.moved = true
                        return
                      }
                      oneLinerTapRef.current.startX = e.touches[0].clientX
                      oneLinerTapRef.current.startY = e.touches[0].clientY
                      oneLinerTapRef.current.moved = false
                    }}
                    onTouchMove={(e) => {
                      if (!e.touches || e.touches.length !== 1) {
                        oneLinerTapRef.current.moved = true
                        return
                      }
                      if (
                        Math.abs(e.touches[0].clientX - oneLinerTapRef.current.startX) > 16 ||
                        Math.abs(e.touches[0].clientY - oneLinerTapRef.current.startY) > 16
                      ) {
                        oneLinerTapRef.current.moved = true
                      }
                    }}
                    onTouchEnd={(e) => {
                      if (oneLinerTapRef.current.moved) return
                      if (e.target.closest('button, a, input, textarea, select')) return
                      const now = Date.now()
                      const prev = oneLinerTapRef.current
                      if (prev.idx === idx && prev.time > 0 && now - prev.time <= 360) {
                        prev.idx = -1
                        prev.time = 0
                        if (now - prev.lastTriggerAt < 450) return
                        prev.lastTriggerAt = now
                        startOneLinerSpeech(idx, ttsSettings)
                      } else {
                        prev.idx = idx
                        prev.time = now
                      }
                    }}
                    className={`mqp-oneliner-item ${speakingOneLinerIdx === idx ? 'is-speaking' : ''}`}
                  >
                    <div className="mqp-oneliner-main-row">
                      <div className="mqp-oneliner-q-col">
                        <div className="mqp-oneliner-q-row">
                          <span className="mqp-oneliner-num">{idx + 1}.</span>
                          <div
                            className="mqp-oneliner-q-text"
                            style={{ whiteSpace: 'pre-line' }}
                            dangerouslySetInnerHTML={{
                              __html: renderMathInHtml(formatExplanationText(cleanQuestionText)),
                            }}
                          />
                        </div>
                        {q.imageUrl ? (
                          <img src={q.imageUrl} alt="" className="mqp-oneliner-image" />
                        ) : null}
                      </div>
                      <div className="mqp-oneliner-a-row">
                        <button
                          type="button"
                          className={`mqp-oneliner-bmk-btn ${isOneLinerBookmarked(q, idx) ? 'is-bookmarked' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleToggleOneLinerBookmark(q, idx)
                          }}
                          title={isOneLinerBookmarked(q, idx) ? '1 लाइनर बुकमार्क हटाया जाएगा' : '1 लाइनर बुकमार्क करें'}
                          aria-label={isOneLinerBookmarked(q, idx) ? 'Remove 1-Liner bookmark' : 'Bookmark 1-Liner'}
                        >
                          <Bookmark size={15} fill={isOneLinerBookmarked(q, idx) ? 'currentColor' : 'none'} />
                        </button>
                        <span
                          className="mqp-oneliner-a-text"
                          dangerouslySetInnerHTML={{
                            __html: renderMathInHtml(correctText),
                          }}
                        />
                      </div>
                    </div>
                    {showOneLinerExp && dq.explanation ? (
                      <div
                        className="mqp-oneliner-exp"
                        dangerouslySetInnerHTML={{
                          __html: formatExplanationText(dq.explanation),
                        }}
                      />
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {isOneLinerSpeaking ? (
          <div
            className="mqp-oneliner-tts-bar"
            ref={barTtsSettingsRef}
            onClick={(e) => e.stopPropagation()}
            role="region"
            aria-label="TTS Playback Controls"
          >
            {showBarTtsSettings
              ? renderTtsSettingsCard('is-bottom-popover', () => setShowBarTtsSettings(false))
              : null}
            <button
              type="button"
              className="mqp-tts-bar-btn"
              onClick={handlePrevOneLinerSpeech}
              disabled={speakingOneLinerIdx <= 0}
              title="पिछला प्रश्न पढ़ें"
              aria-label="Previous question"
            >
              <Rewind size={17} />
            </button>
            <button
              type="button"
              className="mqp-tts-bar-btn is-primary"
              onClick={handlePauseResumeOneLinerSpeech}
              title={isOneLinerPaused ? 'जारी रखें' : 'रोकें (Pause)'}
              aria-label={isOneLinerPaused ? 'Resume reading' : 'Pause reading'}
            >
              {isOneLinerPaused ? <Play size={17} /> : <Pause size={17} />}
            </button>
            <button
              type="button"
              className="mqp-tts-bar-btn"
              onClick={handleNextOneLinerSpeech}
              disabled={speakingOneLinerIdx >= oneLinerQuestions.length - 1}
              title="अगला प्रश्न पढ़ें"
              aria-label="Next question"
            >
              <FastForward size={17} />
            </button>
            <button
              type="button"
              className={`mqp-tts-bar-btn ${showBarTtsSettings ? 'is-active' : ''}`}
              onClick={() => setShowBarTtsSettings((prev) => !prev)}
              title="वॉइस स्पीड व आवाज़ सेटिंग्स"
              aria-label="Voice speed and selection settings"
            >
              <Settings size={17} />
            </button>
            <button
              type="button"
              className="mqp-tts-bar-btn is-close"
              onClick={stopOneLinerSpeech}
              title="TTS बंद करें"
              aria-label="Close TTS"
            >
              <X size={17} />
            </button>
          </div>
        ) : null}
      </div>
    </div>,
  ) : null

  const renderQuizSettingsControl = () => (
    <div className="mqp-autoscroll-settings-wrap" ref={autoScrollSettingsRef}>
      <button
        type="button"
        className={`mqp-topbar-toggle-btn mqp-autoscroll-settings-btn ${showAutoScrollSettings ? 'is-active' : ''}`}
        onClick={() => setShowAutoScrollSettings((prev) => !prev)}
        title={quizLang === 'en' ? 'Quiz Settings' : 'क्विज़ सेटिंग्स'}
        aria-label="Quiz Settings"
        aria-expanded={showAutoScrollSettings}
      >
        <Settings size={17} />
      </button>

      {showAutoScrollSettings ? (
        <div className="mqp-oneliner-tts-card mqp-autoscroll-card" role="dialog" aria-label="Quiz Settings">
          <div className="mqp-tts-card-header">
            <span>{quizLang === 'en' ? 'Quiz Settings' : 'क्विज़ सेटिंग्स'}</span>
            <div className="mqp-tts-header-right">
              <button
                type="button"
                className="mqp-tts-test-btn"
                onClick={handleResetQuizSettingsToDefault}
                title="Reset all quiz settings to default"
              >
                {settingsResetDone ? '✓ Default' : 'Set as Default'}
              </button>
              <button
                type="button"
                className="mqp-tts-card-close"
                onClick={() => setShowAutoScrollSettings(false)}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Sound Toggle */}
          <div className="mqp-autoscroll-toggle-row">
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Sound' : 'ध्वनि (Sound)'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={!soundMuted}
              className={`mqp-autoscroll-switch ${!soundMuted ? 'is-on' : ''}`}
              onClick={handleToggleSound}
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {!soundMuted
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {/* Confetti Toggle */}
          <div className="mqp-autoscroll-toggle-row">
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Confetti' : 'फुलझड़ी (Confetti)'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={confettiEnabled}
              className={`mqp-autoscroll-switch ${confettiEnabled ? 'is-on' : ''}`}
              onClick={handleToggleConfetti}
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {confettiEnabled
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {/* Auto-Scroll Toggle */}
          <div className="mqp-autoscroll-toggle-row mqp-autoscroll-section-divider">
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Auto-Scroll' : 'ऑटो-स्क्रॉल'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoScrollSettings.enabled}
              className={`mqp-autoscroll-switch ${autoScrollSettings.enabled ? 'is-on' : ''}`}
              onClick={() =>
                updateAutoScrollSettings({ enabled: !autoScrollSettings.enabled })
              }
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {autoScrollSettings.enabled
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {autoScrollSettings.enabled ? (
            <div className="mqp-autoscroll-time-section">
              <div className="mqp-tts-label-row">
                <span>{quizLang === 'en' ? 'Scroll Delay' : 'स्क्रॉल समय'}</span>
                <strong>
                  {autoScrollSettings.delaySeconds}{' '}
                  {quizLang === 'en' ? 'sec' : 'सेकंड'}
                </strong>
              </div>

              <div className="mqp-autoscroll-presets">
                {[1, 5, 10, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`mqp-tts-speed-pill ${
                      autoScrollSettings.delaySeconds === sec ? 'is-selected' : ''
                    }`}
                    onClick={() => updateAutoScrollSettings({ delaySeconds: sec })}
                  >
                    {sec} {quizLang === 'en' ? 's' : 'से.'}
                  </button>
                ))}
              </div>

              <div className="mqp-autoscroll-slider-wrap">
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={Math.min(
                    30,
                    Math.max(
                      0,
                      Number.isFinite(Number(autoScrollSettings.delaySeconds))
                        ? Number(autoScrollSettings.delaySeconds)
                        : 10,
                    ),
                  )}
                  onChange={(e) =>
                    updateAutoScrollSettings({ delaySeconds: Number(e.target.value) })
                  }
                  className="mqp-autoscroll-slider"
                  aria-label="Auto-scroll delay in seconds"
                />
                <div className="mqp-autoscroll-slider-bounds">
                  <span>0s</span>
                  <span>15s</span>
                  <span>30s</span>
                </div>
              </div>

              <p className="mqp-autoscroll-hint">
                {quizLang === 'en'
                  ? autoScrollSettings.delaySeconds === 0
                    ? 'Scrolls smoothly to the next question immediately after each question is answered.'
                    : `Scrolls smoothly to the next question ${autoScrollSettings.delaySeconds}s after each question is answered.`
                  : autoScrollSettings.delaySeconds === 0
                    ? 'हर प्रश्न हल करने के तुरंत बाद स्क्रीन स्वतः अगले प्रश्न पर स्क्रॉल होगी।'
                    : `हर प्रश्न हल करने के ${autoScrollSettings.delaySeconds} सेकंड बाद स्क्रीन स्वतः अगले प्रश्न पर स्क्रॉल होगी।`}
              </p>
            </div>
          ) : (
            <p className="mqp-autoscroll-hint">
              {quizLang === 'en'
                ? 'Auto-scroll is currently disabled.'
                : 'ऑटो-स्क्रॉल अभी बंद है।'}
            </p>
          )}

          {/* Show Correct Answer Toggle */}
          <div className="mqp-autoscroll-toggle-row mqp-autoscroll-section-divider" style={{ marginTop: 10 }}>
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Show Correct Answer' : 'सही उत्तर दिखाएं'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoScrollSettings.showCorrectAnswer !== false}
              className={`mqp-autoscroll-switch ${
                autoScrollSettings.showCorrectAnswer !== false ? 'is-on' : ''
              }`}
              onClick={() =>
                updateAutoScrollSettings({
                  showCorrectAnswer: autoScrollSettings.showCorrectAnswer === false,
                })
              }
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {autoScrollSettings.showCorrectAnswer !== false
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {/* Show Explanation Toggle */}
          <div className="mqp-autoscroll-toggle-row">
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Show Explanation' : 'व्याख्या दिखाएं'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoScrollSettings.showExplanation !== false}
              className={`mqp-autoscroll-switch ${
                autoScrollSettings.showExplanation !== false ? 'is-on' : ''
              }`}
              onClick={() =>
                updateAutoScrollSettings({
                  showExplanation: autoScrollSettings.showExplanation === false,
                })
              }
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {autoScrollSettings.showExplanation !== false
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {/* Show Down Arrow Button Toggle */}
          <div className="mqp-autoscroll-toggle-row">
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en' ? 'Show Down Arrow Button' : 'डाउन ऐरो बटन दिखाएं'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoScrollSettings.showDownArrow !== false}
              className={`mqp-autoscroll-switch ${
                autoScrollSettings.showDownArrow !== false ? 'is-on' : ''
              }`}
              onClick={() =>
                updateAutoScrollSettings({
                  showDownArrow: autoScrollSettings.showDownArrow === false,
                })
              }
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {autoScrollSettings.showDownArrow !== false
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>

          {/* Floating Down Arrow Button Toggle (shown only when Down Arrow Button is ON) */}
          {autoScrollSettings.showDownArrow !== false ? (
            <div className="mqp-autoscroll-toggle-row mqp-autoscroll-subrow">
              <span className="mqp-autoscroll-toggle-label">
                {quizLang === 'en'
                  ? 'Floating Down Arrow Button'
                  : 'फ्लोटिंग डाउन एरो बटन'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoScrollSettings.floatingDownArrow === true}
                className={`mqp-autoscroll-switch ${
                  autoScrollSettings.floatingDownArrow === true ? 'is-on' : ''
                }`}
                onClick={() =>
                  updateAutoScrollSettings({
                    floatingDownArrow: autoScrollSettings.floatingDownArrow !== true,
                  })
                }
              >
                <span className="mqp-autoscroll-switch-knob" />
                <span className="mqp-autoscroll-switch-text">
                  {autoScrollSettings.floatingDownArrow === true
                    ? quizLang === 'en'
                      ? 'ON'
                      : 'चालू'
                    : quizLang === 'en'
                      ? 'OFF'
                      : 'बंद'}
                </span>
              </button>
            </div>
          ) : null}

          {/* Bookmark Wrong Answers Toggle */}
          <div className="mqp-autoscroll-toggle-row" style={{ marginBottom: 0 }}>
            <span className="mqp-autoscroll-toggle-label">
              {quizLang === 'en'
                ? 'Bookmark Wrong Answers'
                : 'गलत उत्तरित प्रश्न बुकमार्क करें'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoScrollSettings.bookmarkWrongAnswers !== false}
              className={`mqp-autoscroll-switch ${
                autoScrollSettings.bookmarkWrongAnswers !== false ? 'is-on' : ''
              }`}
              onClick={() =>
                updateAutoScrollSettings({
                  bookmarkWrongAnswers: autoScrollSettings.bookmarkWrongAnswers === false,
                })
              }
            >
              <span className="mqp-autoscroll-switch-knob" />
              <span className="mqp-autoscroll-switch-text">
                {autoScrollSettings.bookmarkWrongAnswers !== false
                  ? quizLang === 'en'
                    ? 'ON'
                    : 'चालू'
                  : quizLang === 'en'
                    ? 'OFF'
                    : 'बंद'}
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )

  // ==========================================================================
  // RENDER: 1. QUIZ START SCREEN
  // ==========================================================================
  if (screen === 'START') {
    const durationMins = Number(quizDetails.durationMinutes || 25)
    const marksPerQ = Number(quizDetails.marksPerQuestion || 1)
    const negMarks = Number(quizDetails.negativeMarking || 0)
    const totalQCount = playableQuestions.length
    const totalMarks = totalQCount * marksPerQ

    return wrapPortal(
      <div
      className={`modern-quiz-player theme-${quizTheme} ${isLandscapeMobile ? 'is-landscape-mobile' : ''} ${
        barsHidden ? 'bars-hidden' : ''
      }`}
      data-theme={quizTheme}
      role="dialog"
      aria-modal="true"
    >
        <div className="mqp-start-container">
          <div className="mqp-start-card">
            <h1 className="mqp-start-title">{displayQuizTitle}</h1>

            <div className="mqp-start-header-actions">
              <button
                type="button"
                className={`mqp-topbar-toggle-btn mqp-lang-toggle-btn ${isTranslating ? 'is-translating' : ''}`}
                onClick={handleToggleLanguage}
                title={quizLang === 'en' ? 'हिंदी में बदलें' : 'Switch to English'}
                aria-label="Toggle Language"
                disabled={isTranslating}
              >
                {isTranslating ? (
                  <Loader2 size={15} className="mqp-spin" />
                ) : (
                  quizLang === 'en' ? 'हिं' : 'E'
                )}
              </button>
              <button
                type="button"
                className="mqp-topbar-toggle-btn mqp-theme-toggle-btn"
                onClick={handleToggleTheme}
                title={quizTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
                aria-label="Toggle Theme"
              >
                {quizTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              {renderQuizSettingsControl()}
              <button
                type="button"
                className="mqp-close-start-btn"
                onClick={handleClosePlayer}
                aria-label="Close quiz"
              >
                <X size={20} />
              </button>
            </div>

            {isTranslating ? (
              <div className="mqp-translating-banner" style={{ borderRadius: 8, marginBottom: 12 }}>
                <Loader2 size={15} className="mqp-spin" />
                <span>
                  {quizLang === 'en'
                    ? `English Questions are being fetched (${translationProgress.current}/${translationProgress.total})...`
                    : `हिंदी में प्रश्न लोड हो रहे हैं (${translationProgress.current}/${translationProgress.total})...`}
                </span>
              </div>
            ) : null}

            {quizDetails.description ? (
              <p className="mqp-start-desc">{quizDetails.description}</p>
            ) : null}

            {loading ? (
              <p style={{ textAlign: 'center', color: '#64748b' }}>{st.loadingQuestions}</p>
            ) : loadError ? (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  padding: 16,
                  borderRadius: 12,
                  color: '#b91c1c',
                  marginBottom: 20,
                }}
              >
                {loadError}
              </div>
            ) : totalQCount === 0 ? (
              <div
                style={{
                  background: 'var(--surface, #f8fafc)',
                  border: '1px solid var(--border, #e2e8f0)',
                  padding: 24,
                  borderRadius: 14,
                  textAlign: 'center',
                  color: '#64748b',
                  marginBottom: 24,
                }}
              >
                <HelpCircle size={36} style={{ margin: '0 auto 10px', color: '#94a3b8' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>{st.noQuestions}</p>
              </div>
            ) : (
              <>
                <div className="mqp-start-stats-grid">
                  <div className="mqp-start-stat">
                    <div className="mqp-start-stat-label">{st.totalQuestions}</div>
                    <div className="mqp-start-stat-val">{totalQCount}</div>
                  </div>
                  <div className="mqp-start-stat">
                    <div className="mqp-start-stat-label">{st.totalMarks}</div>
                    <div className="mqp-start-stat-val">{totalMarks}</div>
                  </div>
                  <div className="mqp-start-stat">
                    <div className="mqp-start-stat-label">{st.duration}</div>
                    <div className="mqp-start-stat-val">{durationMins} {st.min}</div>
                  </div>
                  <div className="mqp-start-stat">
                    <div className="mqp-start-stat-label">{st.marking}</div>
                    <div className="mqp-start-stat-val">
                      +{marksPerQ}{' '}
                      {negMarks > 0
                        ? quizDetails.negativeMarkingType === '1/3' || Math.abs(negMarks - marksPerQ / 3) < 0.02
                          ? '/ -1/3'
                          : quizDetails.negativeMarkingType === '1/4' || Math.abs(negMarks - marksPerQ / 4) < 0.02
                            ? '/ -1/4'
                            : `/-${Number(negMarks.toFixed(2))}`
                        : ''}
                    </div>
                  </div>
                </div>

                <div className="mqp-instructions-box">
                  <h3 className="mqp-instructions-title">
                    <BookOpen size={18} color="#2563eb" /> {st.instructionsTitle}
                  </h3>
                  <ol className="mqp-instructions-list">
                    <li>{st.instr1}</li>
                    <li>
                      {negMarks > 0 ? (
                        (() => {
                          const isOneThird =
                            quizDetails.negativeMarkingType === '1/3' ||
                            Math.abs(negMarks - marksPerQ / 3) < 0.02
                          const isOneFourth =
                            quizDetails.negativeMarkingType === '1/4' ||
                            Math.abs(negMarks - marksPerQ / 4) < 0.02
                          const roundedNeg = Number(negMarks.toFixed(2))
                          if (isOneThird) {
                            return quizLang === 'hi'
                              ? `इस क्विज़ में 1/3 नेगेटिव मार्किंग है (प्रत्येक गलत उत्तर पर -${roundedNeg} अंक कटेंगे)।`
                              : `This quiz has 1/3 negative marking (-${roundedNeg} marks deducted per wrong answer).`
                          }
                          if (isOneFourth) {
                            return quizLang === 'hi'
                              ? `इस क्विज़ में 1/4 नेगेटिव मार्किंग है (प्रत्येक गलत उत्तर पर -${roundedNeg} अंक कटेंगे)।`
                              : `This quiz has 1/4 negative marking (-${roundedNeg} marks deducted per wrong answer).`
                          }
                          return quizLang === 'hi'
                            ? `प्रत्येक गलत उत्तर पर -${roundedNeg} अंक कटेंगे।`
                            : `Each wrong answer incurs -${roundedNeg} negative marking.`
                        })()
                      ) : (
                        st.instr2
                      )}
                    </li>
                    <li>{st.instr3}</li>
                    <li>{st.instr4}</li>
                  </ol>
                </div>

                <div className="mqp-start-student-box">
                  <div className="mqp-start-name-field">
                    <label htmlFor="mqp-student-name-input" className="mqp-start-name-label">
                      <User size={16} />
                      <span>{quizLang === 'hi' ? 'लीडरबोर्ड के लिए अपना नाम लिखें:' : 'Enter your name for Leaderboard:'}</span>
                    </label>
                    <input
                      id="mqp-student-name-input"
                      type="text"
                      className="mqp-start-name-input"
                      placeholder={quizLang === 'hi' ? 'उदा. राहुल शर्मा' : 'e.g. Rahul Sharma'}
                      value={studentNameInput}
                      onChange={(e) => {
                        setStudentNameInput(e.target.value)
                        if (nameError) setNameError('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleStartQuiz()
                        }
                      }}
                      maxLength={40}
                      autoComplete="name"
                    />
                    {nameError ? (
                      <p className="mqp-start-name-error" role="alert">
                        {nameError}
                      </p>
                    ) : null}
                  </div>

                  <button type="button" className="mqp-start-btn" onClick={() => handleStartQuiz(false)}>
                    <span>{st.startQuiz}</span>
                    <ArrowRight size={20} />
                  </button>

                  <button
                    type="button"
                    className="mqp-start-shuffle-btn"
                    onClick={() => handleStartQuiz(true)}
                  >
                    <Shuffle size={18} />
                    <span>
                      {quizLang === 'hi'
                        ? 'प्रश्नों का क्रम बदलकर क्विज स्टार्ट करें'
                        : 'Shuffle Questions & Start Quiz'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        {oneLinerModal}
      </div>
    )
  }

  // ==========================================================================
  // RENDER: 3. RESULT SCREEN
  // ==========================================================================
  if (screen === 'RESULT' && resultData) {
    const {
      marksObtained,
      totalMarks,
      accuracy,
      totalQuestions,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSeconds,
    } = resultData

    const minsTaken = Math.floor(timeTakenSeconds / 60)
    const secsTaken = String(timeTakenSeconds % 60).padStart(2, '0')

    // Circular donut calculations (circumference = 339.29)
    const circumference = 339.29
    const correctRatio = totalQuestions > 0 ? correctCount / totalQuestions : 0
    const wrongRatio = totalQuestions > 0 ? wrongCount / totalQuestions : 0
    const skippedRatio = totalQuestions > 0 ? skippedCount / totalQuestions : 0

    const correctDash = correctRatio * circumference
    const wrongDash = wrongRatio * circumference
    const skippedDash = skippedRatio * circumference

    return wrapPortal(
      <div
      className={`modern-quiz-player theme-${quizTheme} ${isLandscapeMobile ? 'is-landscape-mobile' : ''} ${
        barsHidden ? 'bars-hidden' : ''
      }`}
      data-theme={quizTheme}
      role="dialog"
      aria-modal="true"
    >
        <div className="mqp-result-container" ref={resultContainerRef}>
          <div className="mqp-result-card">
            <button
              type="button"
              className="mqp-close-start-btn mqp-result-close-btn"
              onClick={handleClosePlayer}
              title="बंद करें"
              aria-label="Close result"
            >
              <X size={20} />
            </button>
            <div className="mqp-result-user-banner" id="userTitleText">
              {userTitleText || `${user?.displayName || user?.email?.split('@')[0] || 'Student'}, You are calculating your rank...`}
            </div>

            {/* Donut & Legend */}
            <div className="mqp-result-overview">
              <div className="mqp-donut-wrap">
                <svg width="150" height="150" viewBox="0 0 120 120">
                  {/* Background Circle */}
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="12"
                  />
                  {/* Skipped Arc (Grey) */}
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="12"
                    strokeDasharray={`${skippedDash} ${circumference}`}
                    strokeDashoffset={0}
                    transform="rotate(-90 60 60)"
                  />
                  {/* Wrong Arc (Red) */}
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="12"
                    strokeDasharray={`${wrongDash} ${circumference}`}
                    strokeDashoffset={-skippedDash}
                    transform="rotate(-90 60 60)"
                  />
                  {/* Correct Arc (Green) */}
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth="12"
                    strokeDasharray={`${correctDash} ${circumference}`}
                    strokeDashoffset={-(skippedDash + wrongDash)}
                    transform="rotate(-90 60 60)"
                  />
                </svg>
                <div className="mqp-donut-center">
                  <span className="mqp-donut-score">{marksObtained}</span>
                  <span className="mqp-donut-label">of {totalMarks} {st.pts}</span>
                </div>
              </div>

              <div className="mqp-donut-legend">
                <div className="mqp-donut-legend-item">
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      background: '#22c55e',
                      display: 'inline-block',
                    }}
                  />
                  <span>{st.correct}: <strong>{correctCount}</strong></span>
                </div>
                <div className="mqp-donut-legend-item">
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      background: '#ef4444',
                      display: 'inline-block',
                    }}
                  />
                  <span>{st.incorrect}: <strong>{wrongCount}</strong></span>
                </div>
                <div className="mqp-donut-legend-item">
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      background: '#94a3b8',
                      display: 'inline-block',
                    }}
                  />
                  <span>{st.skipped}: <strong>{skippedCount}</strong></span>
                </div>
              </div>
            </div>

            {/* 4 Stat Boxes */}
            <div className="mqp-result-grid">
              <div className="mqp-result-stat">
                <div className="mqp-result-stat-label">{st.marksObtained}</div>
                <div className="mqp-result-stat-val">
                  {marksObtained} / {totalMarks}
                </div>
              </div>
              <div className="mqp-result-stat">
                <div className="mqp-result-stat-label">{st.accuracy}</div>
                <div className="mqp-result-stat-val">{accuracy}%</div>
              </div>
              <div className="mqp-result-stat">
                <div className="mqp-result-stat-label">{st.timeTaken}</div>
                <div className="mqp-result-stat-val">
                  {minsTaken}:{secsTaken}
                </div>
              </div>
              <div className="mqp-result-stat">
                <div className="mqp-result-stat-label">{st.rank}</div>
                <div className="mqp-result-stat-val" style={{ color: '#2563eb' }} id="rankText">
                  {userRankText ? (
                    userRankText
                  ) : isRetryMode ? (
                    'N/A (अभ्यास मोड)'
                  ) : (
                    <>
                      #{rankInfo.rank}{' '}
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#64748b' }}>
                        / {rankInfo.total}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mqp-result-actions">
              <button
                type="button"
                className="mqp-btn mqp-btn-wrong-quiz"
                style={{
                  padding: '14px 24px',
                  fontSize: '1.05rem',
                  width: '100%',
                  background: wrongQuestions.length > 0 ? '#ef4444' : '#94a3b8',
                  borderColor: wrongQuestions.length > 0 ? '#dc2626' : '#94a3b8',
                  color: '#ffffff',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
                onClick={() => {
                  if (wrongQuestions.length === 0) {
                    setWrongQuizNotice('बधाई! आपका कोई भी प्रश्न गलत नहीं हुआ है।')
                    setTimeout(() => setWrongQuizNotice(''), 3500)
                    return
                  }
                  setWrongQuizNotice('')
                  setShowWrongQuestionsQuiz(true)
                }}
              >
                <RotateCcw size={18} />
                <span>गलत हुए प्रश्नों की क्विज {wrongQuestions.length > 0 ? `(${wrongQuestions.length})` : ''}</span>
              </button>
              {wrongQuizNotice ? (
                <div
                  role="status"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#047857',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                    textAlign: 'center',
                  }}
                >
                  {wrongQuizNotice}
                </div>
              ) : null}

              <button
                type="button"
                className="mqp-btn mqp-btn-primary"
                style={{ padding: '14px 24px', fontSize: '1.05rem', width: '100%' }}
                onClick={() => setScreen('SOLUTIONS')}
              >
                <Eye size={18} />
                <span>{st.viewSolutions}</span>
              </button>

              <a
                href="https://t.me/swadhyaynotes"
                target="_blank"
                rel="noopener noreferrer"
                className="mqp-btn mqp-btn-telegram"
                style={{
                  padding: '14px 24px',
                  fontSize: '1.05rem',
                  width: '100%',
                  textDecoration: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <Send size={18} />
                <span>Join us on Telegram</span>
              </a>

              <a
                href="https://chat.whatsapp.com/GmdwE8iOFwkKVVEg7MrntW?s=cl&p=a&iam=2"
                target="_blank"
                rel="noopener noreferrer"
                className="mqp-btn mqp-btn-whatsapp"
                style={{
                  padding: '14px 24px',
                  fontSize: '1.05rem',
                  width: '100%',
                  textDecoration: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.78 14.08c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.14-.96-.32-1.65-.62-2.9-1.25-4.79-4.18-4.94-4.38-.15-.2-1.18-1.57-1.18-3 0-1.43.75-2.13 1.02-2.42.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.82 2.02.89 2.17.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.14 1.01 2.1 1.33 2.4 1.48.3.15.48.13.66-.07.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.72.81 2.01.96.3.15.49.22.56.34.07.12.07.7-.17 1.38z" />
                </svg>
                <span>Join Whatsapp</span>
              </a>

              <div className="mqp-result-actions-secondary">
                {onShare ? (
                  <button
                    type="button"
                    className="mqp-btn mqp-btn-secondary"
                    onClick={onShare}
                    title="Share Quiz Link"
                  >
                    <Share2 size={16} />
                    <span>Share</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="mqp-btn mqp-btn-secondary"
                  onClick={handleClosePlayer}
                  title="होम पर जाएं"
                >
                  <Home size={16} />
                  <span>Home</span>
                </button>
              </div>
            </div>

            <hr className="mqp-result-hr" />

            {/* 🏆 LIVE LEADERBOARD - ALL INDIA RANK (AIR) */}
            <div className="mqp-leaderboard-section">
              <div className="mqp-leaderboard-header-wrap">
                <h3 className="mqp-leaderboard-heading">🏆 लाइव लीडरबोर्ड</h3>
                <div className="mqp-leaderboard-subheading">All India Rank – AIR</div>
              </div>
              <table className="mqp-leaderboard-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>नाम</th>
                    <th>स्कोर</th>
                    <th>समय</th>
                  </tr>
                </thead>
                <tbody id="board">
                  {leaderboardLoading ? (
                    <tr>
                      <td colSpan={4}>लोड हो रहा है...</td>
                    </tr>
                  ) : leaderboardError ? (
                    <tr>
                      <td colSpan={4}>लीडरबोर्ड लोड नहीं हुआ</td>
                    </tr>
                  ) : leaderboardList.length === 0 ? (
                    <tr>
                      <td colSpan={4}>अभी कोई परिणाम नहीं</td>
                    </tr>
                  ) : (
                    leaderboardList.map((x, i) => {
                      const currentUid = user?.uid
                      const currentUserName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Student'
                      const you = Boolean(
                        (currentUid && (x.userId === currentUid || x.uid === currentUid)) ||
                        (currentUserName && x.name === currentUserName && x.score === marksObtained && x.timeTakenSec === timeTakenSeconds) ||
                        (!isRetryMode && currentUserName && x.name === currentUserName && x.score === marksObtained)
                      )
                      const displayName = (you && currentUserName) ? currentUserName : (x.name || 'Student')
                      const bData = getBadgeAndTitle(i, x.score, topScoreUnderRank1)
                      return (
                        <tr
                          key={x.id || `${x.name}-${i}`}
                          className={you ? 'mqp-leaderboard-row-me' : ''}
                          style={you ? { background: '#e3f2fd', fontWeight: 'bold' } : undefined}
                        >
                          <td>{i + 1}</td>
                          <td>
                            {bData.badge} {displayName}
                            {you ? ' (आप)' : ''}
                          </td>
                          <td>
                            <b>{x.score}</b>
                          </td>
                          <td>{x.timeTakenStr || '-'}</td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            {showWrongQuestionsQuiz && wrongQuestions.length > 0 ? (
              <BookmarkedQuizModal
                questions={wrongQuestions}
                title="गलत हुए प्रश्नों की क्विज़"
                icon="alert-circle"
                user={user}
                profile={profile}
                studentName={studentNameInput}
                studentCode={getStoredStudentCode()}
                onClose={() => setShowWrongQuestionsQuiz(false)}
              />
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  // ==========================================================================
  // RENDER: 4. VIEW SOLUTIONS SCREEN
  // ==========================================================================
  if (screen === 'SOLUTIONS') {
    const fullQuestions = solutionsQuestions
    return wrapPortal(
      <div
      className={`modern-quiz-player theme-${quizTheme} ${isLandscapeMobile ? 'is-landscape-mobile' : ''} ${
        barsHidden ? 'bars-hidden' : ''
      }`}
      data-theme={quizTheme}
      role="dialog"
      aria-modal="true"
    >
        <header className="mqp-solutions-header" style={{ justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className={`mqp-topbar-toggle-btn mqp-lang-toggle-btn ${isTranslating ? 'is-translating' : ''}`}
              onClick={handleToggleLanguage}
              title={quizLang === 'en' ? 'हिंदी में बदलें' : 'Switch to English'}
              aria-label="Toggle Language"
              disabled={isTranslating}
            >
              {isTranslating ? (
                <Loader2 size={15} className="mqp-spin" />
              ) : (
                quizLang === 'en' ? 'हिं' : 'E'
              )}
            </button>
            <button
              type="button"
              className="mqp-topbar-toggle-btn mqp-theme-toggle-btn"
              onClick={handleToggleTheme}
              title={quizTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
              aria-label="Toggle Theme"
            >
              {quizTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              type="button"
              className="mqp-btn mqp-btn-secondary"
              onClick={() => setScreen('RESULT')}
            >
              <ArrowLeft size={16} />
              <span>{st.backToScoreCard}</span>
            </button>
          </div>
        </header>

        {isTranslating ? (
          <div className="mqp-translating-banner">
            <Loader2 size={15} className="mqp-spin" />
            <span>
              {quizLang === 'en'
                ? `English Questions are being fetched (${translationProgress.current}/${translationProgress.total})...`
                : `हिंदी में प्रश्न लोड हो रहे हैं (${translationProgress.current}/${translationProgress.total})...`}
            </span>
          </div>
        ) : null}

        <div className="mqp-solutions-content">
          <div className="mqp-solutions-container">
            {fullQuestions.map((q, qIdx) => {
              const dq = getDisplayQuestion(q)
              const studentAnswerIdx = answers[q.id]
              const correctAnswerIdx = Number(q.correctOption ?? 0)
              const hasAnswered = studentAnswerIdx !== undefined && studentAnswerIdx !== null
              const isCorrect = hasAnswered && Number(studentAnswerIdx) === correctAnswerIdx

              return (
                <div
                  key={q.id || qIdx}
                  id={`solution-card-${qIdx}`}
                  data-sol-index={qIdx}
                  className="mqp-solution-card"
                >
                  <div className="mqp-solution-head">
                    <span style={{ fontWeight: 800 }}>
                      {st.question} {qIdx + 1}
                    </span>
                    <span
                      className={`mqp-solution-tag ${
                        !hasAnswered
                          ? 'is-skipped'
                          : isCorrect
                            ? 'is-correct'
                            : 'is-wrong'
                      }`}
                    >
                      {!hasAnswered
                        ? `${st.skipped} (0 ${st.pts})`
                        : isCorrect
                          ? `✓ ${st.correct} (+${quizDetails.marksPerQuestion || 1})`
                          : `✗ ${st.incorrect} (-${quizDetails.negativeMarking || 0})`}
                    </span>
                  </div>

                  <h3
                    className="mqp-solution-text"
                    dangerouslySetInnerHTML={{
                      __html: renderMathInHtml(dq.questionText),
                    }}
                  />

                  {q.imageUrl ? (
                    <img src={q.imageUrl} alt="" className="mqp-question-image" />
                  ) : null}

                  <div className="mqp-solution-options">
                    {dq.options.map((opt, optIdx) => {
                      const isCorrectChoice = optIdx === correctAnswerIdx
                      const isStudentChoice = hasAnswered && optIdx === Number(studentAnswerIdx)

                      let optClass = 'mqp-sol-opt'
                      if (isCorrectChoice) optClass += ' is-correct-ans'
                      else if (isStudentChoice && !isCorrect) optClass += ' is-user-wrong'

                      return (
                        <div key={optIdx} className={optClass}>
                          <span
                            className="mqp-option-letter"
                            style={{
                              background: isCorrectChoice
                                ? '#22c55e'
                                : isStudentChoice
                                  ? '#ef4444'
                                  : undefined,
                              color: isCorrectChoice || isStudentChoice ? '#ffffff' : undefined,
                              borderColor: isCorrectChoice
                                ? '#16a34a'
                                : isStudentChoice
                                  ? '#dc2626'
                                  : undefined,
                            }}
                          >
                            {isCorrectChoice ? (
                              <Check size={16} />
                            ) : isStudentChoice && !isCorrect ? (
                              <X size={16} />
                            ) : (
                              OPTION_LETTERS[optIdx] || optIdx + 1
                            )}
                          </span>
                          <span
                            style={{ flex: 1 }}
                            dangerouslySetInnerHTML={{ __html: renderMathInHtml(opt) }}
                          />
                          {isCorrectChoice && isStudentChoice ? (
                            <span className="mqp-sol-badge is-green">{st.yourAnswerCorrect}</span>
                          ) : isCorrectChoice ? (
                            <span className="mqp-sol-badge is-green">{st.correctAnswer}</span>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>

                  {dq.explanation ? (
                    <div className="mqp-explanation-box">
                      <span className="mqp-explanation-title-inline">
                        <Sparkles size={15} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 4 }} />
                        <strong>{st.explanationTitle}</strong>{' '}
                      </span>
                      <span
                        className="mqp-explanation-text-inline"
                        dangerouslySetInnerHTML={{
                          __html: renderMathInHtml(formatExplanationText(dq.explanation)),
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>

        {/* Semi-visible Floating Ball on Side in Solutions screen */}
        {isMobileScreen ? (
          <button
            type="button"
            className={`mqp-floating-toggle-ball ${barsHidden ? 'is-focus-mode' : ''}`}
            onClick={handleToggleBars}
            title={barsHidden ? 'नेविगेशन बार दिखाएं (Show Bars)' : 'फुल स्क्रीन - बार छिपाएं (Hide Bars)'}
            aria-label={barsHidden ? 'Show quiz navigation bars' : 'Hide quiz navigation bars and enter full screen'}
          >
            <div className="mqp-ball-inner">
              {barsHidden ? <Eye size={10} /> : <EyeOff size={10} />}
            </div>
            <span className="mqp-ball-pulse-ring" />
          </button>
        ) : null}
        {oneLinerModal}
      </div>
    )
  }

  // ==========================================================================
  // RENDER: 2. QUIZ PLAY SCREEN (All questions one below another on same screen)
  // ==========================================================================
  const totalQ = playableQuestions.length
  const progressPercent = totalQ > 0 ? Math.round((paletteStats.answered / totalQ) * 100) : 0

  return wrapPortal(
    <div
      className={`modern-quiz-player theme-${quizTheme} ${isLandscapeMobile ? 'is-landscape-mobile' : ''} ${
        barsHidden ? 'bars-hidden' : ''
      }`}
      data-theme={quizTheme}
      role="dialog"
      aria-modal="true"
    >
      {/* 1. Sticky Top Bar */}
      <header className="mqp-topbar">
        <div className="mqp-topbar-left">
          <button
            type="button"
            className="mqp-topbar-toggle-btn mqp-back-btn"
            onClick={() => setShowExitConfirm(true)}
            title={quizLang === 'en' ? 'Exit Quiz' : 'क्विज़ से बाहर जाएं'}
            aria-label="Exit Quiz"
          >
            <ArrowLeft size={18} />
          </button>
          <h2 className="mqp-topbar-title">{displayQuizTitle}</h2>
        </div>

        <div className="mqp-topbar-right">
          {/* Language Toggle: E / हिं */}
          <button
            type="button"
            className={`mqp-topbar-toggle-btn mqp-lang-toggle-btn ${isTranslating ? 'is-translating' : ''}`}
            onClick={handleToggleLanguage}
            title={quizLang === 'en' ? 'हिंदी में बदलें' : 'Switch to English'}
            aria-label="Toggle Language"
            disabled={isTranslating}
          >
            {isTranslating ? (
              <Loader2 size={15} className="mqp-spin" />
            ) : (
              quizLang === 'en' ? 'हिं' : 'E'
            )}
          </button>

          {/* Theme Toggle: Sun / Moon */}
          <button
            type="button"
            className="mqp-topbar-toggle-btn mqp-theme-toggle-btn"
            onClick={handleToggleTheme}
            title={quizTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            aria-label="Toggle Theme"
          >
            {quizTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {/* Quiz Settings Button & Popover Card (Sound, Confetti, Auto-Scroll) */}
          {renderQuizSettingsControl()}

          {/* Timer */}
          <div className={`mqp-timer-badge ${isUrgentTimer ? 'is-urgent' : ''}`}>
            <Clock size={16} />
            <span>
              {timerMins}:{timerSecs}
            </span>
          </div>
        </div>
      </header>

      {/* Dynamic Progress Strip directly below Title, Language, Theme & Timer */}
      {/* Green fill growing left-to-right, remainder in Red */}
      <div
        className="mqp-fullwidth-progress-strip"
        role="progressbar"
        aria-valuenow={progressPercent}
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div
          className="mqp-fullwidth-progress-green"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Dynamic Live Translation Banner */}
      {isTranslating ? (
        <div className="mqp-translating-banner">
          <Loader2 size={15} className="mqp-spin" />
          <span>
            {quizLang === 'en'
              ? `English Questions are being fetched (${translationProgress.current}/${translationProgress.total})...`
              : `हिंदी में प्रश्न लोड हो रहे हैं (${translationProgress.current}/${translationProgress.total})...`}
          </span>
        </div>
      ) : null}

      {/* Warning Toast Banner (5m and 1m left) */}
      {activeBanner ? (
        <div className={`mqp-warning-banner ${activeBanner.urgent ? 'is-urgent' : ''}`}>
          <span>{activeBanner.text}</span>
          <button
            type="button"
            onClick={() => setActiveBanner(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={16} />
          </button>
        </div>
      ) : null}

      {/* 2. Main Body Area */}
      <div className="mqp-body">
        {/* Left: Question Area with all questions vertically stacked */}
        <main className="mqp-main-area">
          {playableQuestions.length > 0 ? (
            <div className="mqp-vertical-feed">
              {playableQuestions.map((q, idx) => {
                const dq = getDisplayQuestion(q)
                const selectedOpt = answers[q.id]
                const isMarked = Boolean(markedForReview[q.id])
                const isAnswered = selectedOpt !== undefined && selectedOpt !== null

                // Solution data for instant feedback
                const correctOpt = Number(q.correctOption ?? 0)
                const isUserCorrect = isAnswered && Number(selectedOpt) === correctOpt
                const isUserWrong = isAnswered && Number(selectedOpt) !== correctOpt
                const isBookmarked = isQuestionBookmarked(q, idx)

                return (
                  <article
                    key={q.id || idx}
                    id={`question-card-${idx}`}
                    data-q-index={idx}
                    className={`mqp-question-block ${isAnswered ? 'is-answered-card' : ''} ${isMarked ? 'is-marked-card' : ''}`}
                  >
                    {/* Question text with only number prefix (e.g. 1. , 2. ) without 'प्रश्न', 'Q', or 'marks' */}
                    <h2 className="mqp-question-text">
                      <span className="mqp-q-num-prefix">{idx + 1}. </span>
                      <span
                        dangerouslySetInnerHTML={{
                          __html: renderMathInHtml(dq.questionText),
                        }}
                      />
                    </h2>

                    {q.imageUrl ? (
                      <img src={q.imageUrl} alt="" className="mqp-question-image" />
                    ) : null}

                    {/* Options List with beautiful red ring feedback */}
                    <div className="mqp-options-list">
                      {dq.options.map((opt, optIdx) => {
                        const isSelected = selectedOpt === optIdx
                        const isCorrectAnswer = optIdx === correctOpt

                        // Ring outline logic:
                        // - Correct answer chosen: green ring
                        // - Wrong answer chosen: that option gets red ring AND correct answer option gets green ring
                        const showCorrectFeedback = autoScrollSettings.showCorrectAnswer !== false
                        let ringClass = ''
                        if (isAnswered && showCorrectFeedback) {
                          if (isUserCorrect && isSelected) {
                            ringClass = 'is-green-ring is-correct-ring'
                          } else if (isUserWrong) {
                            if (isSelected) {
                              ringClass = 'is-red-ring is-wrong-ring'
                            } else if (isCorrectAnswer) {
                              ringClass = 'is-green-ring is-correct-ring'
                            }
                          }
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={isAnswered}
                            className={`mqp-option-card ${ringClass} ${isSelected ? 'is-selected' : ''} ${isAnswered ? 'is-locked' : ''}`}
                            onClick={(e) => handleSelectOption(q.id, optIdx, idx, e)}
                          >
                            <span className="mqp-option-letter">
                              {isAnswered && showCorrectFeedback && isCorrectAnswer ? (
                                <Check size={18} />
                              ) : isAnswered && showCorrectFeedback && isSelected && isUserWrong ? (
                                <X size={18} />
                              ) : (
                                OPTION_LETTERS[optIdx] || optIdx + 1
                              )}
                            </span>
                            <span
                              className="mqp-option-text"
                              dangerouslySetInnerHTML={{ __html: renderMathInHtml(opt) }}
                            />
                          </button>
                        )
                      })}
                    </div>

                    {/* Instant Explanation Box shown right below options */}
                    {isAnswered && autoScrollSettings.showExplanation !== false && dq.explanation ? (
                      <div id={`explanation-${idx}`} className="mqp-explanation-box mqp-instant-explanation">
                        <span className="mqp-explanation-title-inline">
                          <Sparkles size={16} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 4 }} />
                          <strong>{quizLang === 'hi' ? 'व्याख्या:' : 'Explanation:'}</strong>{' '}
                        </span>
                        <span
                          className="mqp-explanation-text-inline"
                          dangerouslySetInnerHTML={{
                            __html: renderMathInHtml(formatExplanationText(dq.explanation)),
                          }}
                        />
                      </div>
                    ) : null}

                    {/* Three Action Buttons: Review, Bookmark, Report ans */}
                    <div className="mqp-q-action-row">
                      {/* Review */}
                      <button
                        type="button"
                        className={`mqp-action-btn mqp-btn-review ${isMarked ? 'is-marked' : ''}`}
                        onClick={() => handleToggleMarkForReview(q.id)}
                        title="Review (पैलेट में जामुनी)"
                      >
                        <Flag size={15} />
                        <span>Review</span>
                      </button>

                      {/* Bookmark */}
                      <button
                        type="button"
                        className={`mqp-action-btn mqp-btn-bookmark ${isBookmarked ? 'is-bookmarked' : ''}`}
                        onClick={() => handleToggleBookmark(q, idx)}
                        title="Student Dashboard के Bookmarked Questions में सेव करें"
                      >
                        <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
                        <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                      </button>

                      {/* Report ans */}
                      <button
                        type="button"
                        className="mqp-action-btn mqp-btn-report"
                        onClick={() => handleOpenReportModal(q, idx)}
                        title="प्रश्न/उत्तर में त्रुटि रिपोर्ट करें"
                      >
                        <AlertTriangle size={15} />
                        <span>Report ans</span>
                      </button>
                    </div>
                  </article>
                )
              })}

              {/* End of Feed Card */}
              <div className="mqp-feed-end-card">
                <h3>{st.endOfQuiz}</h3>
                <p>
                  {st.answered}: <strong>{paletteStats.answered}</strong> / <strong>{totalQ}</strong>
                </p>
                <button
                  type="button"
                  className="mqp-btn-submit"
                  style={{ margin: '0 auto 18px', display: 'inline-flex' }}
                  onClick={() => setShowSubmitConfirm(true)}
                >
                  {st.submitQuiz}
                </button>

                {/* Pre-submit Leaderboard showing all prior attempts */}
                <PreSubmitLeaderboard
                  leaderboardList={leaderboardList}
                  leaderboardLoading={leaderboardLoading}
                  leaderboardError={leaderboardError}
                  topScoreUnderRank1={topScoreUnderRank1}
                  getBadgeAndTitle={getBadgeAndTitle}
                  quizLang={quizLang}
                  user={user}
                  profile={profile}
                  maxHeight={360}
                />
              </div>
            </div>
          ) : (
            <p style={{ textAlign: 'center', color: '#64748b' }}>{st.noQuestions}</p>
          )}
        </main>

        {/* Right: Question Palette Sidebar (Desktop) */}
        <aside className="mqp-sidebar">
          <div className="mqp-sidebar-head">
            <h3 className="mqp-sidebar-title">{st.questionPalette}</h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 600 }}>
              {playableQuestions.length} {st.totalQuestions}
            </span>
          </div>

          <div className="mqp-palette-grid">
            {playableQuestions.map((q, idx) => {
              const status = getPaletteStatus(idx, q.id)
              const isCurrent = idx === currentIndex
              return (
                <button
                  key={q.id || idx}
                  type="button"
                  className={`mqp-palette-btn ${status} ${isCurrent ? 'is-current' : ''}`}
                  onClick={() => handleJumpToQuestion(idx)}
                  title={`${st.jumpToQuestion} ${idx + 1}`}
                >
                  {idx + 1}
                </button>
              )
            })}
          </div>

          <div className="mqp-palette-legend">
            <div className="mqp-legend-item">
              <span className="mqp-legend-box is-answered" />
              <span>{st.answered} ({paletteStats.answered})</span>
            </div>
            <div className="mqp-legend-item">
              <span className="mqp-legend-box is-not-answered" />
              <span>{st.notAnswered} ({paletteStats.notAnswered})</span>
            </div>
            <div className="mqp-legend-item">
              <span className="mqp-legend-box is-marked" />
              <span>{st.markedForReview}</span>
            </div>
            <div className="mqp-legend-item">
              <span className="mqp-legend-box is-answered-marked" />
              <span>{st.answered} &amp; {st.marked}</span>
            </div>
            <div className="mqp-legend-item">
              <span className="mqp-legend-box is-not-visited" />
              <span>{st.notVisited} ({paletteStats.notVisited})</span>
            </div>
          </div>

          {/* Submit Button & Pre-submit Leaderboard in Palette Sidebar */}
          <div className="mqp-sidebar-submit-zone">
            <button
              type="button"
              className="mqp-btn-submit mqp-sidebar-submit-btn"
              onClick={() => setShowSubmitConfirm(true)}
            >
              {st.submitQuiz}
            </button>

            <PreSubmitLeaderboard
              leaderboardList={leaderboardList}
              leaderboardLoading={leaderboardLoading}
              leaderboardError={leaderboardError}
              topScoreUnderRank1={topScoreUnderRank1}
              getBadgeAndTitle={getBadgeAndTitle}
              quizLang={quizLang}
              user={user}
              profile={profile}
              maxHeight={260}
              isSidebar
            />
          </div>
        </aside>
      </div>

      {/* 3. Sticky Bottom Bar */}
      <footer className="mqp-bottombar">
        {/* Desktop View: Stats + Actions in one clean flex row */}
        <div className="mqp-bottom-desktop-row">
          <div className="mqp-bottom-stats">
            <span className="mqp-stat-pill is-green">{st.answered}: {paletteStats.answered}</span>
            <span className="mqp-stat-pill is-red">{st.notAnswered}: {paletteStats.notAnswered}</span>
            <span className="mqp-stat-pill is-purple">{st.marked}: {paletteStats.marked}</span>
            <span className="mqp-stat-pill is-grey">{st.notVisited}: {paletteStats.notVisited}</span>
          </div>

          <div className="mqp-bottom-actions">
            {isLastQuestionReached ? (
              <button
                type="button"
                className="mqp-btn-submit"
                onClick={() => setShowSubmitConfirm(true)}
              >
                {st.submitQuiz}
              </button>
            ) : null}
          </div>
        </div>

        {/* Mobile View: 3-Column Grid as Requested */}
        <div className="mqp-bottom-mobile-container">
          {isLastQuestionReached ? (
            <button
              type="button"
              className="mqp-btn-submit mqp-btn-submit-mobile-top"
              onClick={() => setShowSubmitConfirm(true)}
            >
              {st.submitQuiz}
            </button>
          ) : null}

          <div className="mqp-mobile-grid-bar">
            {/* 1. सभी प्रश्न (Spans full height, no icon) */}
            <button
              type="button"
              className="mqp-mobile-grid-col-all"
              onClick={() => setShowMobilePalette(true)}
            >
              <span>{quizLang === 'hi' ? 'सभी प्रश्न' : 'All Questions'}</span>
            </button>

            {/* 2. Middle Column: उत्तर दिए (Top) & छोड़ा गया (Bottom) */}
            <div className="mqp-mobile-grid-col-mid">
              <div className="mqp-mobile-grid-cell mqp-cell-answered">
                <span>{quizLang === 'hi' ? 'उत्तर दिए' : 'Answered'}</span>
                <strong>{paletteStats.answered}</strong>
              </div>
              <div className="mqp-mobile-grid-cell mqp-cell-skipped">
                <span>{quizLang === 'hi' ? 'छोड़ा गया' : 'Skipped'}</span>
                <strong>{paletteStats.notAnswered}</strong>
              </div>
            </div>

            {/* 3. Right Column: समीक्षा हेतु (Top) & देखा नहीं (Bottom) */}
            <div className="mqp-mobile-grid-col-right">
              <div className="mqp-mobile-grid-cell mqp-cell-review">
                <span>{quizLang === 'hi' ? 'समीक्षा हेतु' : 'Review'}</span>
                <strong>{paletteStats.marked}</strong>
              </div>
              <div className="mqp-mobile-grid-cell mqp-cell-unvisited">
                <span>{quizLang === 'hi' ? 'देखा नहीं' : 'Not Visited'}</span>
                <strong>{paletteStats.notVisited}</strong>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Palette Bottom Drawer */}
      {showMobilePalette ? (
        <div
          className="mqp-mobile-drawer-backdrop"
          onClick={() => setShowMobilePalette(false)}
        >
          <div className="mqp-mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="mqp-drawer-handle" />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                {st.questionPalette} ({playableQuestions.length})
              </h3>
              <button
                type="button"
                className="mqp-btn-clear"
                onClick={() => setShowMobilePalette(false)}
                title={quizLang === 'hi' ? 'बंद करें' : 'Close'}
                aria-label={quizLang === 'hi' ? 'बंद करें' : 'Close'}
                style={{
                  padding: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mqp-palette-grid">
              {playableQuestions.map((q, idx) => {
                const status = getPaletteStatus(idx, q.id)
                const isCurrent = idx === currentIndex
                return (
                  <button
                    key={q.id || idx}
                    type="button"
                    className={`mqp-palette-btn ${status} ${isCurrent ? 'is-current' : ''}`}
                    onClick={() => handleJumpToQuestion(idx)}
                  >
                    {idx + 1}
                  </button>
                )
              })}
            </div>

            <div className="mqp-palette-legend" style={{ marginTop: 20 }}>
              <div className="mqp-legend-item">
                <span className="mqp-legend-box is-answered" />
                <span>{st.answered}</span>
              </div>
              <div className="mqp-legend-item">
                <span className="mqp-legend-box is-not-answered" />
                <span>{st.notAnswered}</span>
              </div>
              <div className="mqp-legend-item">
                <span className="mqp-legend-box is-marked" />
                <span>{st.markedForReview}</span>
              </div>
              <div className="mqp-legend-item">
                <span className="mqp-legend-box is-answered-marked" />
                <span>{st.answered} &amp; {st.marked}</span>
              </div>
              <div className="mqp-legend-item">
                <span className="mqp-legend-box is-not-visited" />
                <span>{st.notVisited}</span>
              </div>
            </div>

            {/* Submit Button & Pre-submit Leaderboard in Mobile Drawer */}
            <div className="mqp-drawer-submit-zone">
              <button
                type="button"
                className="mqp-btn-submit mqp-sidebar-submit-btn"
                onClick={() => {
                  setShowMobilePalette(false)
                  setShowSubmitConfirm(true)
                }}
              >
                {st.submitQuiz}
              </button>

              <PreSubmitLeaderboard
                leaderboardList={leaderboardList}
                leaderboardLoading={leaderboardLoading}
                leaderboardError={leaderboardError}
                topScoreUnderRank1={topScoreUnderRank1}
                getBadgeAndTitle={getBadgeAndTitle}
                quizLang={quizLang}
                user={user}
                profile={profile}
                maxHeight={240}
                isSidebar
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Submit Popup Modal */}
      {showSubmitConfirm ? (
        <div className="mqp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mqp-modal-card">
            <div className="mqp-modal-icon">
              <AlertCircle size={28} />
            </div>
            <h3 className="mqp-modal-title">{st.submitConfirmTitle}</h3>
            <p className="mqp-modal-desc">
              {st.submitConfirmMsg(paletteStats.answered, playableQuestions.length)}
            </p>

            <div className="mqp-modal-breakdown">
              <div className="mqp-modal-stat">
                <div className="mqp-modal-stat-label">{st.answered}</div>
                <div className="mqp-modal-stat-val" style={{ color: '#059669' }}>
                  {paletteStats.answered}
                </div>
              </div>
              <div className="mqp-modal-stat">
                <div className="mqp-modal-stat-label">{st.notAnswered}</div>
                <div className="mqp-modal-stat-val" style={{ color: '#dc2626' }}>
                  {paletteStats.notAnswered}
                </div>
              </div>
              <div className="mqp-modal-stat">
                <div className="mqp-modal-stat-label">{st.markedForReview}</div>
                <div className="mqp-modal-stat-val" style={{ color: '#7c3aed' }}>
                  {paletteStats.marked}
                </div>
              </div>
              <div className="mqp-modal-stat">
                <div className="mqp-modal-stat-label">{st.notVisited}</div>
                <div className="mqp-modal-stat-val" style={{ color: '#64748b' }}>
                  {paletteStats.notVisited}
                </div>
              </div>
            </div>

            <div className="mqp-modal-actions">
              <button
                type="button"
                className="mqp-btn mqp-btn-secondary"
                onClick={() => setShowSubmitConfirm(false)}
                disabled={submitting}
              >
                {st.goBack}
              </button>
              <button
                type="button"
                className="mqp-btn mqp-btn-primary"
                onClick={handleSubmitQuiz}
                disabled={submitting}
              >
                {submitting ? st.submitting : st.confirmSubmit}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Exit Quiz Confirmation Popup Modal */}
      {showExitConfirm ? (
        <div className="mqp-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mqp-modal-card">
            <div className="mqp-modal-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
              <AlertTriangle size={28} />
            </div>
            <h3 className="mqp-modal-title">{st.exitConfirmTitle}</h3>
            <p className="mqp-modal-desc">{st.exitConfirmMsg}</p>
            <div className="mqp-modal-actions">
              <button
                type="button"
                className="mqp-btn mqp-btn-secondary"
                onClick={() => {
                  setShowExitConfirm(false)
                  try {
                    window.history.pushState({ ...(window.history.state || {}), swadhyayModal: 'quiz-runner' }, '')
                  } catch {}
                }}
              >
                {st.resumeQuiz}
              </button>
              <button
                type="button"
                className="mqp-btn mqp-btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }}
                onClick={() => {
                  setShowExitConfirm(false)
                  handleClosePlayer()
                }}
              >
                {st.confirmExit}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 5. Report Answer Modal */}
      {reportModalQuestion ? (
        <div className="mqp-modal-backdrop" role="dialog" aria-modal="true" onClick={handleCloseReportModal}>
          <div className="mqp-report-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.12)',
                    color: '#dc2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                  Report Error · प्रश्न #{reportModalQuestion.idx + 1}
                </h3>
              </div>
              <button
                type="button"
                className="mqp-close-start-btn"
                style={{ position: 'static' }}
                onClick={handleCloseReportModal}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {reportSubmittedSuccess ? (
              <div className="mqp-report-success-box">
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: '#ecfdf5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 12px',
                  }}
                >
                  <Check size={28} />
                </div>
                <h3 style={{ margin: '0 0 8px', color: '#059669', fontSize: '1.2rem', fontWeight: 800 }}>
                  थैंक यू! / Thank You!
                </h3>
                <p style={{ margin: '0 0 16px', color: '#64748b', lineHeight: 1.5 }}>
                  आपकी रिपोर्ट सफलतापूर्वक दर्ज कर ली गई है। हमारी टीम शीघ्र ही इस प्रश्न की समीक्षा करेगी।
                </p>
                <button
                  type="button"
                  className="mqp-btn mqp-btn-primary"
                  style={{ margin: '0 auto' }}
                  onClick={handleCloseReportModal}
                >
                  बंद करें (Close)
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport}>
                <p style={{ fontSize: '0.92rem', fontWeight: 600, margin: '0 0 10px', lineHeight: 1.45 }}>
                  आपको क्यों लगता है कि इस प्रश्न/उत्तर में कोई त्रुटि है? कृपया विवरण / संलग्नक उपलब्ध कराएं:
                </p>

                <textarea
                  className="mqp-report-textarea"
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="यहाँ त्रुटि का विवरण विस्तार से लिखें..."
                  rows={4}
                />

                <div className="mqp-report-upload-box">
                  <label style={{ fontSize: '0.84rem', fontWeight: 600, color: '#64748b' }}>
                    संलग्नक (छवि या पीडीएफ - अधिकतम 10MB):
                  </label>
                  <label className="mqp-report-file-btn">
                    <Upload size={15} />
                    <span>{reportAttachment ? reportAttachment.name : 'फ़ाइल चुनें (Image / PDF)'}</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleReportFileChange}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {reportAttachment ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#059669' }}>
                      <FileText size={14} />
                      <span>{reportAttachment.name} संलग्न है</span>
                      <button
                        type="button"
                        onClick={() => setReportAttachment(null)}
                        style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: 0 }}
                      >
                        (हटाएं)
                      </button>
                    </div>
                  ) : null}
                </div>

                {reportError ? (
                  <p style={{ color: '#dc2626', fontSize: '0.82rem', margin: '8px 0 0' }}>
                    {reportError}
                  </p>
                ) : null}

                <div className="mqp-report-actions">
                  <button
                    type="button"
                    className="mqp-btn mqp-btn-secondary"
                    onClick={handleCloseReportModal}
                    disabled={reportSubmitting}
                  >
                    रद्द करें (Cancel)
                  </button>
                  <button
                    type="submit"
                    className="mqp-btn mqp-btn-primary"
                    disabled={reportSubmitting}
                  >
                    {reportSubmitting ? 'सबमिट हो रहा है...' : 'सबमिट करें (Submit)'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
      {/* Transparent Down-Arrow Button Below Eye Button to Jump to Next Unattempted Question */}
      {playableQuestions.length > 1 && autoScrollSettings.showDownArrow !== false ? (
        (() => {
          const isFloating = autoScrollSettings.floatingDownArrow === true
          const activePos = isFloating
            ? downArrowLivePos ||
              (autoScrollSettings.downArrowPos
                ? clampDownArrowPos(
                    autoScrollSettings.downArrowPos.x,
                    autoScrollSettings.downArrowPos.y,
                  )
                : null)
            : null
          const floatingStyle = activePos
            ? {
                left: `${activePos.x}px`,
                top: `${activePos.y}px`,
                right: 'auto',
              }
            : undefined
          return (
            <button
              ref={downArrowBtnRef}
              type="button"
              className={`mqp-next-q-float-btn${isFloating ? ' is-floating' : ''}${
                isDraggingDownArrow ? ' is-dragging' : ''
              }`}
              style={floatingStyle}
              onPointerDown={handleDownArrowPointerDown}
              onPointerMove={handleDownArrowPointerMove}
              onPointerUp={handleDownArrowPointerEnd}
              onPointerCancel={handleDownArrowPointerEnd}
              onClick={handleDownArrowClick}
              title={
                isFloating
                  ? quizLang === 'en'
                    ? 'Tap: Next unattempted question • Drag to move'
                    : 'टैप करें: अगला प्रश्न • कहीं भी रखने के लिए स्लाइड करें'
                  : quizLang === 'en'
                    ? 'Next unattempted question'
                    : 'अगला अनअटेम्प्टेड प्रश्न'
              }
              aria-label={quizLang === 'en' ? 'Scroll to next unattempted question' : 'अगले अनअटेम्प्टेड प्रश्न पर जाएं'}
            >
              <ArrowDown size={20} strokeWidth={2.5} />
            </button>
          )
        })()
      ) : null}

      {/* Semi-visible Floating Ball on Side (Works in both Portrait and Landscape on Mobile) */}
      {isMobileScreen ? (
        <button
          type="button"
          className={`mqp-floating-toggle-ball ${barsHidden ? 'is-focus-mode' : ''}`}
          onClick={handleToggleBars}
          title={barsHidden ? 'नेविगेशन बार दिखाएं (Show Bars)' : 'फुल स्क्रीन - बार छिपाएं (Hide Bars)'}
          aria-label={barsHidden ? 'Show quiz navigation bars' : 'Hide quiz navigation bars and enter full screen'}
        >
          <div className="mqp-ball-inner">
            {barsHidden ? <Eye size={10} /> : <EyeOff size={10} />}
          </div>
          <span className="mqp-ball-pulse-ring" />
        </button>
      ) : null}
      {oneLinerModal}
    </div>
  )
}
