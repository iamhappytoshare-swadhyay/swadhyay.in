import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import { downloadPracticeQuizPdf } from '../utils/practicePdfGenerator.js'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Download,
  Edit3,
  GripVertical,
  HelpCircle,
  ListChecks,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import QuizRunnerModal from '../components/QuizRunnerModal.jsx'
import { callWorkerApi } from '../services/adminApi.js'
import { listCategories } from '../services/cmsService.js'
import {
  getWebsiteSettings,
  savePdfVisibilitySettings,
  saveQuizOneLinerGlobalSetting,
} from '../services/settingsService.js'
import {
  computeQuizAnalytics,
  DEFAULT_NCERT_BOOKS_FILTER_CHIPS,
  DEFAULT_NCERT_FILTER_CHIPS,
  DEFAULT_PRACTICE_FILTER_CHIPS,
  DEFAULT_QUIZ_FILTER_CHIPS,
  DEFAULT_QUIZ_SUB_CHIPS,
  deleteQuiz,
  deleteQuizAttempt,
  getQuizFilterChips,
  getQuizSubChips,
  listQuizAttempts,
  listQuizQuestions,
  listQuizzes,
  matchesQuizCategory,
  saveQuiz,
  saveQuizFilterChips,
  sortByCustomOrder,
  subscribeQuizFilterChips,
  subscribeQuizzes,
  syncPublishedQuizzesToRtdb,
  updateQuizAttempt,
  updateQuizOneLinerVisibility,
  updateQuizVisibility,
  updateQuizzesOrder,
} from '../services/eduService.js'
import { parseBulkQuestionsText } from '../utils/bulkQuizParser.js'
import { formatExplanationText, renderMathInHtml } from '../utils/renderMathHtml.js'
import { formatDateTime, makeUniqueCollectionId, slugify, toMillis } from '../utils/slugify.js'
import { downloadCsv } from '../utils/csvExport.js'

const CHIP_TONE_OPTIONS = [
  { value: 'all', label: 'All / Indigo (डिफ़ॉल्ट / गहरा नीला)' },
  { value: 'amber', label: 'Amber (केसरिया / पीला)' },
  { value: 'teal', label: 'Teal (हरा / टील)' },
  { value: 'violet', label: 'Violet (बैंगनी / पर्पल)' },
  { value: 'blue', label: 'Blue (नीला)' },
  { value: 'emerald', label: 'Emerald (एमराल्ड हरा)' },
  { value: 'rose', label: 'Rose (गुलाबी / लाल)' },
  { value: 'cyan', label: 'Cyan (आसमानी)' },
  { value: 'orange', label: 'Orange (नारंगी)' },
]

function getCollectionIdFromTitle(title, existingQuizzes = [], excludeQuizId = null) {
  if (!title) return ''
  const trimmed = String(title).trim()
  if (!trimmed) return ''
  const usedIds = []
  for (const q of existingQuizzes || []) {
    if (excludeQuizId && q.id === excludeQuizId) continue
    if (q.collectionId) usedIds.push(q.collectionId)
    if (q.legacyCollectionName) usedIds.push(q.legacyCollectionName)
  }
  return makeUniqueCollectionId(trimmed, usedIds, 'quiz')
}

function resolveNegativeMarkingMode(quiz) {
  if (!quiz) return '1/3'
  const explicit = String(quiz.negativeMarkingType || '').trim()
  if (explicit === '1/3' || explicit === '1/4' || explicit === 'none') return explicit
  const neg = Number(quiz.negativeMarking)
  if (!Number.isFinite(neg)) return '1/3'
  if (neg <= 0) return 'none'
  const mpq = Math.max(0.25, Number(quiz.marksPerQuestion || 1))
  if (Math.abs(neg - mpq / 4) < 0.02) return '1/4'
  return '1/3'
}

function calcNegativeMarkingValue(mode, marksPerQuestion) {
  const mpq = Math.max(0.25, Number(marksPerQuestion || 1))
  if (mode === '1/3') return Number((mpq / 3).toFixed(4))
  if (mode === '1/4') return Number((mpq / 4).toFixed(4))
  return 0
}

function toDatetimeLocalValue(val) {
  const ms = toMillis(val)
  if (!ms) return ''
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function buildEmptyQuizForm(defaultItemType = 'quiz', defaultCategory = '', defaultSubCategory = '') {
  return {
    title: '',
    collectionId: '',
    description: '',
    durationMinutes: 1,
    marksPerQuestion: 1,
    negativeMarkingMode: '1/3',
    totalMarks: 0,
    publishedAt: '',
    category: defaultCategory || '',
    subCategory: defaultSubCategory || '',
    itemType: defaultItemType,
    active: true,
    showOneLiner: true,
  }
}

export default function QuizManager({
  mode = 'quizzes',
  onQuizSaved = null,
  hideCategory = false,
  defaultItemType = '',
  defaultCategory = '',
  defaultSubCategory = '',
}) {
  const effectiveMode = defaultItemType || mode
  const isPracticeMode = effectiveMode === 'practice'
  const isNcertMode = effectiveMode === 'ncert'
  const isNcertBooksMode = effectiveMode === 'ncert_books'
  const chipMode = isNcertBooksMode ? 'ncert_books' : isNcertMode ? 'ncert' : 'quiz'
  const defaultFilterChips = isNcertBooksMode
    ? DEFAULT_NCERT_BOOKS_FILTER_CHIPS
    : isNcertMode
      ? DEFAULT_NCERT_FILTER_CHIPS
      : isPracticeMode
        ? DEFAULT_PRACTICE_FILTER_CHIPS
        : DEFAULT_QUIZ_FILTER_CHIPS
  const targetQuizCollection = 'quizzes'
  const targetItemType = isPracticeMode
    ? 'practice'
    : isNcertBooksMode
      ? 'ncert_books'
      : isNcertMode
        ? 'ncert'
        : 'quiz'
  const targetFilterChipsDoc = isPracticeMode
    ? 'practice_filter_chips'
    : isNcertBooksMode
      ? 'ncert_books_filter_chips'
      : isNcertMode
        ? 'ncert_filter_chips'
        : 'quiz_filter_chips'
  const { user } = useAuth()
  const [quizzes, setQuizzes] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [exportingPdf, setExportingPdf] = useState('')
  const [globalShowOneLiner, setGlobalShowOneLiner] = useState(true)
  const [globalOneLinerSaving, setGlobalOneLinerSaving] = useState(false)
  const [showSolvedPdf, setShowSolvedPdf] = useState(true)
  const [showUnsolvedPdf, setShowUnsolvedPdf] = useState(true)
  const [pdfVisibilitySaving, setPdfVisibilitySaving] = useState(false)

  useEffect(() => {
    let active = true
    getWebsiteSettings().then((settings) => {
      if (active) {
        if (isPracticeMode) {
          setGlobalShowOneLiner(settings?.showPracticeOneLiner !== false)
          setShowSolvedPdf(settings?.showPracticeSolvedPdf !== false)
          setShowUnsolvedPdf(settings?.showPracticeUnsolvedPdf !== false)
        } else if (isNcertMode) {
          setGlobalShowOneLiner(settings?.showNcertOneLiner !== false)
          setShowSolvedPdf(settings?.showNcertSolvedPdf !== false)
          setShowUnsolvedPdf(settings?.showNcertUnsolvedPdf !== false)
        } else {
          setGlobalShowOneLiner(settings?.showQuizOneLiner !== false)
          setShowSolvedPdf((settings?.showQuizSolvedPdf ?? settings?.showSolvedPdf) !== false)
          setShowUnsolvedPdf((settings?.showQuizUnsolvedPdf ?? settings?.showUnsolvedPdf) !== false)
        }
      }
    })
    return () => {
      active = false
    }
  }, [isPracticeMode, isNcertMode])

  async function handleToggleGlobalOneLiner() {
    if (globalOneLinerSaving) return
    const nextVal = !globalShowOneLiner
    const targetMode = isPracticeMode ? 'practice' : isNcertMode ? 'ncert' : 'quiz'
    setGlobalShowOneLiner(nextVal)
    setGlobalOneLinerSaving(true)
    try {
      await saveQuizOneLinerGlobalSetting(nextVal, user, targetMode)
      const scopeLabel = isPracticeMode
        ? 'सभी प्रैक्टिस सेट'
        : isNcertMode
          ? 'सभी NCERT सेट'
          : 'सभी क्विज़'
      setSaveFeedback({
        type: 'success',
        text: nextVal
          ? `${scopeLabel} में "1 लाइनर" बटन चालू (Show) कर दिया गया है।`
          : `${scopeLabel} में "1 लाइनर" बटन बंद (Hide) कर दिया गया है।`,
      })
    } catch (err) {
      setGlobalShowOneLiner(!nextVal)
      setSaveFeedback({
        type: 'error',
        text: err?.message || '1 लाइनर ग्लोबल सेटिंग अपडेट करने में त्रुटि हुई।',
      })
    } finally {
      setGlobalOneLinerSaving(false)
    }
  }

  async function handleTogglePdfVisibility(key) {
    if (pdfVisibilitySaving) return
    const nextSolved = key === 'solved' ? !showSolvedPdf : showSolvedPdf
    const nextUnsolved = key === 'unsolved' ? !showUnsolvedPdf : showUnsolvedPdf
    const targetMode = isPracticeMode ? 'practice' : isNcertMode ? 'ncert' : 'quiz'
    if (key === 'solved') setShowSolvedPdf(nextSolved)
    else setShowUnsolvedPdf(nextUnsolved)
    setPdfVisibilitySaving(true)
    try {
      await savePdfVisibilitySettings(
        { showSolvedPdf: nextSolved, showUnsolvedPdf: nextUnsolved },
        user,
        targetMode,
      )
      const label = key === 'solved' ? 'Solved PDF' : 'Unsolved PDF'
      const nextVal = key === 'solved' ? nextSolved : nextUnsolved
      const pageLabel = isPracticeMode ? 'प्रैक्टिस पेज' : isNcertMode ? 'NCERT पेज' : 'क्विज़ पेज'
      setSaveFeedback({
        type: 'success',
        text: nextVal
          ? `"${label}" (${pageLabel}) वेबसाइट पर दिखाया जाएगा।`
          : `"${label}" (${pageLabel}) वेबसाइट से छिपाया गया।`,
      })
    } catch (err) {
      if (key === 'solved') setShowSolvedPdf(!nextSolved)
      else setShowUnsolvedPdf(!nextUnsolved)
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'PDF विज़िबिलिटी अपडेट करने में त्रुटि हुई।',
      })
    } finally {
      setPdfVisibilitySaving(false)
    }
  }

  // Screen 1: Quiz Details
  const [editingQuizId, setEditingQuizId] = useState(null)
  const [initialQuestionCount, setInitialQuestionCount] = useState(null)
  const [quizForm, setQuizForm] = useState(() =>
    buildEmptyQuizForm(targetItemType, defaultCategory, defaultSubCategory),
  )
  const [totalMarksManual, setTotalMarksManual] = useState(false)
  const [durationManual, setDurationManual] = useState(false)
  const [isCustomCategory, setIsCustomCategory] = useState(false)

  // Screen 2: Questions - Bulk Paste
  const [bulkText, setBulkText] = useState('')
  const [tempQuestionsList, setTempQuestionsList] = useState([])
  const [parseStatusMsg, setParseStatusMsg] = useState('')
  const [editingIndex, setEditingIndex] = useState(null)
  const [editDraft, setEditDraft] = useState(null)

  // Single status message (Success OR Failed, never both)
  const [saveFeedback, setSaveFeedback] = useState(null) // { type: 'success' | 'error', text: string }
  const [lastSavedQuizShare, setLastSavedQuizShare] = useState(null)

  // Quiz List / Preview / Analytics
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all')
  const [selectedSubCategoryFilter, setSelectedSubCategoryFilter] = useState('all')
  const [runnerQuiz, setRunnerQuiz] = useState(null)
  const [analyticsQuiz, setAnalyticsQuiz] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [analyticsQuestions, setAnalyticsQuestions] = useState([])
  const [loadingAnalytics, setLoadingAnalytics] = useState(false)
  const [attemptSearch, setAttemptSearch] = useState('')
  const [editingAttempt, setEditingAttempt] = useState(null)
  const [savingAttempt, setSavingAttempt] = useState(false)
  const [editForm, setEditForm] = useState({
    name: '',
    score: 0,
    totalMarks: 0,
    correct: 0,
    wrong: 0,
    skippedCount: 0,
    accuracy: 0,
    timeTakenMinutes: 0,
    timeTakenSeconds: 0,
  })
  const analyticsSectionRef = useRef(null)
  const [attemptStatsMap, setAttemptStatsMap] = useState({})
  const [oneLinerStatsMap, setOneLinerStatsMap] = useState({})

  const buildAttemptStatsMap = useCallback((quizList, allAttempts) => {
    const byKey = new Map()
    for (const att of allAttempts || []) {
      const qKey = String(att.quizId || att.quizSlug || '').trim()
      if (!qKey) continue
      if (!byKey.has(qKey)) byKey.set(qKey, [])
      byKey.get(qKey).push(att)
    }
    const nextMap = {}
    for (const q of quizList || []) {
      const keys = [q.id, q.slug, q._id, q.collectionId, q.legacyCollectionName].filter(Boolean)
      const matched = []
      const seenAttIds = new Set()
      for (const k of keys) {
        const list = byKey.get(String(k).trim()) || []
        for (const item of list) {
          if (!seenAttIds.has(item.id)) {
            seenAttIds.add(item.id)
            matched.push(item)
          }
        }
      }
      const uniqueUsers = new Set(
        matched.map((m) => m.userId || m.uid || m.userEmail || m.id),
      ).size
      nextMap[q.id] = { uniqueUsers, totalAttempts: matched.length }
    }
    return nextMap
  }, [])

  const reloadAll = useCallback(
    async ({ skipAttempts = false } = {}) => {
      setLoading(true)
      try {
        const [quizList, catList, allAttempts, olRes] = await Promise.all([
          listQuizzes(targetQuizCollection, targetItemType),
          listCategories().catch(() => []),
          skipAttempts ? Promise.resolve(null) : listQuizAttempts().catch(() => []),
          skipAttempts ? Promise.resolve(null) : callWorkerApi('/api/admin/oneliner-stats').catch(() => null),
        ])
        setQuizzes(quizList)
        setCategories(catList)
        if (Array.isArray(allAttempts)) {
          setAttemptStatsMap(buildAttemptStatsMap(quizList, allAttempts))
        }
        if (olRes?.stats) {
          setOneLinerStatsMap(olRes.stats)
        }
      } finally {
        setLoading(false)
      }
    },
    [buildAttemptStatsMap, targetQuizCollection, targetItemType],
  )

  useEffect(() => {
    let active = true
    Promise.all([
      listQuizzes(targetQuizCollection, targetItemType),
      listCategories().catch(() => []),
      listQuizAttempts().catch(() => []),
      callWorkerApi('/api/admin/oneliner-stats').catch(() => null),
    ])
      .then(([quizList, catList, allAttempts, olRes]) => {
        if (!active) return
        setQuizzes(quizList)
        setCategories(catList)
        setAttemptStatsMap(buildAttemptStatsMap(quizList, allAttempts))
        if (olRes?.stats) {
          setOneLinerStatsMap(olRes.stats)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [buildAttemptStatsMap, targetQuizCollection, targetItemType])

  // Dynamic Filter Chips State & Subscription
  const [filterChips, setFilterChips] = useState(defaultFilterChips)
  const [formChipsOverride, setFormChipsOverride] = useState(null)
  const [addingSubForCat, setAddingSubForCat] = useState('')
  const [subDraftHi, setSubDraftHi] = useState('')
  const [subDraftEn, setSubDraftEn] = useState('')
  const [subSaving, setSubSaving] = useState(false)
  const [showChipsModal, setShowChipsModal] = useState(false)
  const [editingChip, setEditingChip] = useState(null)
  const [chipDraft, setChipDraft] = useState({
    id: '',
    labelHi: '',
    labelEn: '',
    tone: 'amber',
    keywords: '',
    idEdited: false,
  })
  const [chipSaving, setChipSaving] = useState(false)
  const [chipFeedback, setChipFeedback] = useState('')

  useEffect(() => {
    setFilterChips(defaultFilterChips)
    return subscribeQuizFilterChips((chips) => {
      setFilterChips(chips)
    }, targetFilterChipsDoc)
  }, [targetFilterChipsDoc])

  const activeFormItemType = quizForm.itemType || targetItemType
  const activeFormChipMode =
    activeFormItemType === 'ncert_books'
      ? 'ncert_books'
      : activeFormItemType === 'ncert'
        ? 'ncert'
        : 'quiz'
  const activeFormChipsDoc =
    activeFormItemType === 'practice'
      ? 'practice_filter_chips'
      : activeFormItemType === 'ncert_books'
        ? 'ncert_books_filter_chips'
        : activeFormItemType === 'ncert'
          ? 'ncert_filter_chips'
          : 'quiz_filter_chips'

  useEffect(() => {
    if (activeFormChipsDoc === targetFilterChipsDoc) {
      setFormChipsOverride(null)
      return
    }
    let alive = true
    getQuizFilterChips(activeFormChipsDoc).then((chips) => {
      if (alive) setFormChipsOverride(chips)
    })
    return () => {
      alive = false
    }
  }, [activeFormChipsDoc, targetFilterChipsDoc])

  const formFilterChips = formChipsOverride || filterChips

  async function handleAddCustomSubCategory(e, targetCatId) {
    e?.preventDefault()
    const hi = subDraftHi.trim()
    const en = subDraftEn.trim() || hi
    if (!hi || !targetCatId) return
    const subId = `${targetCatId}-${slugify(en, 'sub')}`
    setSubSaving(true)
    try {
      const sourceChips = activeFormChipsDoc === targetFilterChipsDoc ? filterChips : formFilterChips
      const existingSubs = getQuizSubChips(targetCatId, sourceChips, activeFormChipMode)
      if (existingSubs.some((s) => s.id === subId)) {
        setSubSaving(false)
        return
      }
      const newSub = {
        id: subId,
        parentId: targetCatId,
        labelHi: hi,
        labelEn: en,
        keywords: `${subId}, ${en.toLowerCase()}, ${hi.toLowerCase()}`,
        isCustom: true,
      }
      const updatedChips = sourceChips.map((c) =>
        c && c.id === targetCatId
          ? { ...c, subChips: [...(Array.isArray(c.subChips) ? c.subChips : []), newSub] }
          : c,
      )
      await saveQuizFilterChips(updatedChips, user, activeFormChipsDoc)
      if (activeFormChipsDoc === targetFilterChipsDoc) {
        setFilterChips(updatedChips)
      } else {
        setFormChipsOverride(updatedChips)
      }
      if (quizForm.category === targetCatId) {
        setQuizForm((p) => ({ ...p, subCategory: subId }))
      }
      setSubDraftHi('')
      setSubDraftEn('')
      setAddingSubForCat('')
    } finally {
      setSubSaving(false)
    }
  }

  useEffect(() => {
    return subscribeQuizzes((quizList) => {
      setQuizzes(quizList)
    }, targetQuizCollection, targetItemType)
  }, [targetQuizCollection, targetItemType])

  const autoSyncedCacheRef = useRef(false)
  useEffect(() => {
    if (!user || autoSyncedCacheRef.current) return
    autoSyncedCacheRef.current = true
    void syncPublishedQuizzesToRtdb(targetQuizCollection).catch((err) => {
      console.warn('[QuizManager] auto cache sync failed:', err)
    })
  }, [user, targetQuizCollection])

  const quizFilterCounts = useMemo(() => {
    const counts = {}
    filterChips.forEach((chip) => {
      counts[chip.id] = quizzes.filter((q) =>
        matchesQuizCategory(q, chip.id, filterChips, chipMode),
      ).length
    })
    return counts
  }, [quizzes, filterChips, chipMode])

  const activeSubChips = useMemo(
    () => getQuizSubChips(selectedCategoryFilter, filterChips, chipMode),
    [selectedCategoryFilter, filterChips, chipMode],
  )

  const quizSubFilterCounts = useMemo(() => {
    const counts = {}
    activeSubChips.forEach((sub) => {
      counts[sub.id] = quizzes.filter((q) =>
        matchesQuizCategory(q, sub.id, filterChips, chipMode),
      ).length
    })
    return counts
  }, [quizzes, activeSubChips, filterChips, chipMode])

  const filteredQuizzes = useMemo(() => {
    const target =
      selectedSubCategoryFilter !== 'all' ? selectedSubCategoryFilter : selectedCategoryFilter
    return quizzes.filter((q) => matchesQuizCategory(q, target, filterChips, chipMode))
  }, [quizzes, selectedCategoryFilter, selectedSubCategoryFilter, filterChips, chipMode])

  function handleStartAddChip() {
    setEditingChip({ isNew: true })
    setChipDraft({
      id: '',
      labelHi: '',
      labelEn: '',
      tone: 'teal',
      keywords: '',
      idEdited: false,
    })
    setChipFeedback('')
  }

  function handleStartEditChip(chip) {
    setEditingChip(chip)
    setChipDraft({
      id: chip.id,
      labelHi: chip.labelHi || '',
      labelEn: chip.labelEn || '',
      tone: chip.tone || 'amber',
      keywords: chip.keywords || '',
      idEdited: true,
    })
    setChipFeedback('')
  }

  async function handleSaveChip(e) {
    e?.preventDefault()
    const labelHi = chipDraft.labelHi.trim()
    const labelEn = chipDraft.labelEn.trim()
    if (!labelHi || !labelEn) {
      setChipFeedback('कृपया हिंदी और अंग्रेज़ी दोनों नाम भरें।')
      return
    }
    const rawId = chipDraft.id.trim() || slugify(labelEn, 'chip')
    const chipId = rawId.toLowerCase().replace(/[^a-z0-9_-]/g, '')
    if (!chipId) {
      setChipFeedback('कृपया वैध फ़िल्टर आईडी दर्ज करें।')
      return
    }

    setChipSaving(true)
    setChipFeedback('')
    try {
      let updatedChips
      if (editingChip?.isNew) {
        if (filterChips.some((c) => c.id === chipId)) {
          setChipFeedback(`'${chipId}' आईडी का चिप पहले से मौजूद है!`)
          setChipSaving(false)
          return
        }
        const newChip = {
          id: chipId,
          labelHi,
          labelEn,
          tone: chipDraft.tone || 'amber',
          keywords: chipDraft.keywords.trim(),
        }
        updatedChips = [...filterChips, newChip]
      } else {
        updatedChips = filterChips.map((c) =>
          c.id === editingChip.id
            ? {
                ...c,
                id: editingChip.id === 'all' ? 'all' : chipId,
                labelHi,
                labelEn,
                tone: chipDraft.tone || c.tone || 'amber',
                keywords: chipDraft.keywords.trim(),
              }
            : c,
        )
      }

      await saveQuizFilterChips(updatedChips, user, targetFilterChipsDoc)
      setFilterChips(updatedChips)
      setEditingChip(null)
      setChipFeedback('✅ चिप फ़िल्टर सफलतापूर्वक सुरक्षित हो गया!')
    } catch (err) {
      setChipFeedback(`त्रुटि: ${err?.message || 'चिप सेव करने में विफल'}`)
    } finally {
      setChipSaving(false)
    }
  }

  async function handleDeleteChip(chipId) {
    if (chipId === 'all') {
      alert('डिफ़ॉल्ट "सभी" (All) चिप को हटाया नहीं जा सकता।')
      return
    }
    const confirmDelete = await adminConfirm(`क्या आप इस फ़िल्टर चिप को हटाना चाहते हैं?`)
    if (!confirmDelete) return

    setChipSaving(true)
    try {
      const updated = filterChips.filter((c) => c.id !== chipId)
      await saveQuizFilterChips(updated, user, targetFilterChipsDoc)
      setFilterChips(updated)
      if (selectedCategoryFilter === chipId) {
        setSelectedCategoryFilter('all')
      }
      setChipFeedback('✅ चिप हटा दी गई।')
    } catch (err) {
      setChipFeedback(`त्रुटि: ${err?.message || 'चिप हटाने में विफल'}`)
    } finally {
      setChipSaving(false)
    }
  }

  async function handleMoveChip(index, direction) {
    const newIndex = index + direction
    if (newIndex < 0 || newIndex >= filterChips.length) return
    const updated = [...filterChips]
    const temp = updated[index]
    updated[index] = updated[newIndex]
    updated[newIndex] = temp

    setChipSaving(true)
    try {
      await saveQuizFilterChips(updated, user, targetFilterChipsDoc)
      setFilterChips(updated)
    } catch (err) {
      setChipFeedback(`त्रुटि: ${err?.message || 'क्रम बदलने में विफल'}`)
    } finally {
      setChipSaving(false)
    }
  }

  async function handleResetChips() {
    const confirmReset = await adminConfirm('क्या आप सभी क्विज़ फ़िल्टर चिप्स को डिफ़ॉल्ट पर रीसेट करना चाहते हैं?')
    if (!confirmReset) return
    setChipSaving(true)
    try {
      await saveQuizFilterChips(defaultFilterChips, user, targetFilterChipsDoc)
      setFilterChips(defaultFilterChips)
      setEditingChip(null)
      setChipFeedback('✅ चिप्स डिफ़ॉल्ट पर रीसेट कर दी गईं!')
    } catch (err) {
      setChipFeedback(`त्रुटि: ${err?.message || 'रीसेट करने में विफल'}`)
    } finally {
      setChipSaving(false)
    }
  }

  // Drag and drop reordering state
  const [draggedIndex, setDraggedIndex] = useState(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)
  const [orderSaving, setOrderSaving] = useState(false)
  const [orderFeedback, setOrderFeedback] = useState('')

  const moveQuiz = useCallback(
    async (fromIndex, toIndex) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        toIndex >= filteredQuizzes.length
      ) {
        return
      }

      const reorderedFiltered = [...filteredQuizzes]
      const [movedItem] = reorderedFiltered.splice(fromIndex, 1)
      reorderedFiltered.splice(toIndex, 0, movedItem)

      let updatedMasterList
      if (selectedCategoryFilter === 'all') {
        updatedMasterList = reorderedFiltered
      } else {
        const filteredIds = new Set(reorderedFiltered.map((q) => q.id))
        const others = quizzes.filter((q) => !filteredIds.has(q.id))
        updatedMasterList = [...reorderedFiltered, ...others]
      }

      // Re-index order property for every quiz
      const finalOrdered = updatedMasterList.map((q, idx) => ({
        ...q,
        order: idx,
      }))

      // Optimistic local state update
      setQuizzes(finalOrdered)
      setOrderSaving(true)
      setOrderFeedback('Saving new quiz sequence to Firestore…')

      try {
        await updateQuizzesOrder(finalOrdered, targetQuizCollection)
        setOrderFeedback('✓ नया क्रम सफलतापूर्वक सेव हो गया और वेबसाइट पर लाइव हो गया!')
        setTimeout(() => setOrderFeedback(''), 4000)
      } catch (err) {
        setOrderFeedback(`Order save failed: ${err?.message || 'Error updating order'}`)
        setTimeout(() => setOrderFeedback(''), 5000)
      } finally {
        setOrderSaving(false)
      }
    },
    [filteredQuizzes, selectedCategoryFilter, quizzes],
  )

  function handleDragStart(e, index) {
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }

  function handleDragEnter(index) {
    if (draggedIndex === null || draggedIndex === index) return
    setDragOverIndex(index)
  }

  function handleDragEnd() {
    if (draggedIndex !== null && dragOverIndex !== null && draggedIndex !== dragOverIndex) {
      moveQuiz(draggedIndex, dragOverIndex)
    }
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  // Auto-calculate Total Marks = Number of Questions x Marks Per Question unless manually edited
  const autoTotalMarks = Number(
    (tempQuestionsList.length * Math.max(0, Number(quizForm.marksPerQuestion || 0))).toFixed(2),
  )
  const displayedTotalMarks = totalMarksManual ? quizForm.totalMarks : autoTotalMarks

  // Auto-calculate Duration = 3/4 (0.75) minutes per question rounded to nearest integer (min 1 min) unless manually edited
  const autoDurationMinutes =
    tempQuestionsList.length > 0
      ? Math.max(1, Math.round(tempQuestionsList.length * 0.75))
      : 1
  const displayedDuration = durationManual ? quizForm.durationMinutes : autoDurationMinutes

  function handleTitleChange(e) {
    const val = e.target.value
    setQuizForm((prev) => {
      // Preserve existing Collection ID when editing a saved quiz so scores/attempts stay linked
      if (editingQuizId) {
        return {
          ...prev,
          title: val,
        }
      }
      const prevAuto = getCollectionIdFromTitle(prev.title, quizzes, editingQuizId)
      const isAuto = !prev.collectionId || prev.collectionId === prevAuto
      return {
        ...prev,
        title: val,
        collectionId: isAuto ? getCollectionIdFromTitle(val, quizzes, editingQuizId) : prev.collectionId,
      }
    })
  }

  function resetForm() {
    setEditingQuizId(null)
    setInitialQuestionCount(null)
    setQuizForm(buildEmptyQuizForm(targetItemType, defaultCategory, defaultSubCategory))
    setTotalMarksManual(false)
    setDurationManual(false)
    setIsCustomCategory(false)
    setBulkText('')
    setTempQuestionsList([])
    setParseStatusMsg('')
    setEditingIndex(null)
    setEditDraft(null)
  }

  async function handleEditExistingQuiz(quiz) {
    setSaveFeedback(null)
    setEditingQuizId(quiz.id)
    setTotalMarksManual(true)
    setDurationManual(true)
    setIsCustomCategory(false)
    setQuizForm({
      title: quiz.title || '',
      collectionId: quiz.collectionId || quiz.legacyCollectionName || '',
      description: quiz.description || '',
      durationMinutes: Number(quiz.durationMinutes || 1),
      marksPerQuestion: Number(quiz.marksPerQuestion || 1),
      negativeMarkingMode: resolveNegativeMarkingMode(quiz),
      totalMarks: Number(quiz.totalMarks || 0),
      publishedAt: toDatetimeLocalValue(quiz.publishedAt || quiz.createdAt || ''),
      category: quiz.category || quiz.subject || '',
      subCategory:
        quiz.subCategory ||
        (quiz.subject && quiz.category && quiz.subject !== quiz.category ? quiz.subject : ''),
      itemType:
        quiz.itemType === 'practice'
          ? 'practice'
          : quiz.itemType === 'ncert_books'
            ? 'ncert_books'
            : quiz.itemType === 'ncert'
              ? 'ncert'
              : targetItemType,
      active: quiz.active !== false && quiz.status !== 'draft',
      showOneLiner: quiz.showOneLiner !== false,
    })
    setBulkText('')
    setParseStatusMsg('')
    setEditingIndex(null)
    setEditDraft(null)

    try {
      const existingQs =
        Array.isArray(quiz.questions) && quiz.questions.length > 0
          ? quiz.questions
          : await listQuizQuestions(
              quiz.id,
              quiz.collectionId || quiz.legacyCollectionName || '',
              targetQuizCollection,
            )
      setInitialQuestionCount(existingQs.length)
      setTempQuestionsList(
        existingQs.map((q) => {
          const opts = Array.isArray(q.options) && q.options.length ? q.options : ['', '', '', '']
          return {
            question: q.questionText || q.question || '',
            options: opts,
            correctOptionIndex: Number(q.correctOption ?? q.correctOptionIndex ?? q.correctAnswerIndex ?? 0),
            explanation: q.explanation || '',
            ...(q.sectionHeading ? { sectionHeading: q.sectionHeading } : {}),
          }
        }),
      )
    } catch {
      setInitialQuestionCount(
        Number(quiz.questionCount || 0) > 0 ? Number(quiz.questionCount) : null,
      )
      setTempQuestionsList([])
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function updateQuestionsPreview(nextList) {
    const list = nextList ?? tempQuestionsList
    const countEl = document.getElementById('question-count')
    if (countEl) {
      countEl.textContent = String(list.length)
    }
  }

  function parseBulkQuestions() {
    setSaveFeedback(null)
    const el = document.getElementById('bulk-questions-text')
    const raw = (el ? el.value : bulkText).trim()
    if (!raw) {
      setParseStatusMsg('Please paste questions')
      return
    }

    const { added } = parseBulkQuestionsText(raw)
    const nextList = [...tempQuestionsList, ...added]
    setTempQuestionsList(nextList)
    setParseStatusMsg(`✅ ${added.length} questions added! (Total: ${nextList.length})`)
    setBulkText('')
    if (el) el.value = ''
    updateQuestionsPreview(nextList)
  }

  async function handleSaveAsPdf(solved) {
    if (exportingPdf) return
    const el = document.getElementById('bulk-questions-text')
    const raw = (el ? el.value : bulkText).trim()
    let pdfQuestions = []
    if (raw) {
      const { added } = parseBulkQuestionsText(raw)
      pdfQuestions = added
    } else if (tempQuestionsList.length > 0) {
      pdfQuestions = tempQuestionsList
    }
    if (!pdfQuestions.length) {
      setParseStatusMsg('कृपया पहले टेक्स्ट बॉक्स में प्रश्न पेस्ट करें।')
      return
    }
    const modeKey = solved ? 'solved' : 'unsolved'
    setExportingPdf(modeKey)
    try {
      const siteSettings = await getWebsiteSettings().catch(() => null)
      await downloadPracticeQuizPdf({
        quiz: { title: String(quizForm?.title || '').trim() || 'Practice Set' },
        questions: pdfQuestions,
        solved,
        siteSettings,
      })
      setParseStatusMsg(`✅ ${pdfQuestions.length} प्रश्नों की ${solved ? 'Solved' : 'Unsolved'} PDF डाउनलोड हो गई।`)
    } catch (err) {
      setParseStatusMsg(err?.message || 'PDF जनरेट करने में त्रुटि हुई।')
    } finally {
      setExportingPdf('')
    }
  }

  function handleStartEditQuestion(index) {
    const q = tempQuestionsList[index]
    setEditingIndex(index)
    const validIdx = typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : 0
    setEditDraft({
      sectionHeading: q.sectionHeading || '',
      question: q.question,
      options: [...q.options],
      correctOptionIndex: validIdx,
      correctAnswerIndex: validIdx,
      explanation: q.explanation || '',
    })
  }

  function handleSaveEditedQuestion() {
    if (editingIndex === null || !editDraft) return
    const cleanOptions = editDraft.options.map((o) => String(o || '').trim())
    const rawIdx = editDraft.correctOptionIndex ?? editDraft.correctAnswerIndex ?? 0
    const idx = Math.min(Math.max(0, Number(rawIdx)), cleanOptions.length - 1)
    const cleanHeading = String(editDraft.sectionHeading || '').trim()
    const updated = {
      question: String(editDraft.question || '').trim(),
      options: cleanOptions,
      correctOptionIndex: idx,
      explanation: String(editDraft.explanation || '').trim(),
      ...(cleanHeading ? { sectionHeading: cleanHeading } : {}),
    }
    const nextList = tempQuestionsList.map((item, i) => (i === editingIndex ? updated : item))
    setTempQuestionsList(nextList)
    setEditingIndex(null)
    setEditDraft(null)
    updateQuestionsPreview(nextList)
  }

  function handleDeleteParsedQuestion(index) {
    const nextList = tempQuestionsList.filter((_, i) => i !== index)
    setTempQuestionsList(nextList)
    if (editingIndex === index) {
      setEditingIndex(null)
      setEditDraft(null)
    }
    updateQuestionsPreview(nextList)
  }

  async function handlePublishQuiz(event) {
    event.preventDefault()
    setSaveFeedback(null)

    if (!quizForm.title.trim()) {
      setSaveFeedback({ type: 'error', text: 'Quiz Title is required.' })
      return
    }

    if (!hideCategory && (!quizForm.category || !quizForm.category.trim())) {
      setSaveFeedback({
        type: 'error',
        text: 'कृपया क्विज़ की श्रेणी (Category) चुनें। श्रेणी चुनना अनिवार्य है।',
      })
      return
    }

    const existingQuiz = editingQuizId ? quizzes.find((q) => q.id === editingQuizId) : null
    const existingCollectionId = editingQuizId
      ? String(existingQuiz?.collectionId || existingQuiz?.legacyCollectionName || '').trim()
      : ''
    const autoColId = getCollectionIdFromTitle(quizForm.title, quizzes, editingQuizId)
    const finalCollectionId =
      (quizForm.collectionId || '').trim() || existingCollectionId || autoColId
    if (!finalCollectionId) {
      setSaveFeedback({
        type: 'error',
        text: 'Collection ID निर्धारित नहीं हो सकी। कृपया शीर्षक दर्ज करें।',
      })
      return
    }

    let resolvedQuestions = tempQuestionsList
    if (editingIndex !== null && editDraft) {
      const cleanOptions = (editDraft.options || []).map((o) => String(o || '').trim())
      const rawIdx = editDraft.correctOptionIndex ?? editDraft.correctAnswerIndex ?? 0
      const idx = Math.min(Math.max(0, Number(rawIdx)), Math.max(0, cleanOptions.length - 1))
      const cleanHeading = String(editDraft.sectionHeading || '').trim()
      const committed = {
        question: String(editDraft.question || '').trim(),
        options: cleanOptions,
        correctOptionIndex: idx,
        explanation: String(editDraft.explanation || '').trim(),
        ...(cleanHeading ? { sectionHeading: cleanHeading } : {}),
      }
      resolvedQuestions = tempQuestionsList.map((item, i) => (i === editingIndex ? committed : item))
      setTempQuestionsList(resolvedQuestions)
      setEditingIndex(null)
      setEditDraft(null)
    }

    if (resolvedQuestions.length === 0) {
      setSaveFeedback({
        type: 'error',
        text: 'Add at least 1 question using "Parse & Add Questions" before publishing.',
      })
      return
    }

    setSaving(true)
    try {
      const selectedCat = (quizForm.category || (hideCategory ? 'ncert' : '')).trim()
      const selectedSubCat = String(quizForm.subCategory || '').trim()
      const cleanTitle = quizForm.title.trim()
      const minOrder = quizzes.reduce(
        (min, q) =>
          q.order !== undefined && q.order !== null && q.order !== ''
            ? Math.min(min, Number(q.order))
            : min,
        0,
      )
      const resolvedOrder = editingQuizId
        ? existingQuiz?.order !== undefined && existingQuiz?.order !== null && existingQuiz?.order !== ''
          ? Number(existingQuiz.order)
          : 0
        : minOrder - 1

      const quizPayload = {
        title: cleanTitle,
        slug: slugify(quizForm.title, 'quiz'),
        collectionId: finalCollectionId,
        legacyCollectionName: finalCollectionId,
        description: quizForm.description.trim(),
        category: selectedCat,
        subCategory: selectedSubCat,
        subject: selectedSubCat || selectedCat,
        durationMinutes: Number(displayedDuration || 1),
        marksPerQuestion: Number(quizForm.marksPerQuestion || 1),
        negativeMarking: calcNegativeMarkingValue(
          quizForm.negativeMarkingMode || '1/3',
          quizForm.marksPerQuestion,
        ),
        negativeMarkingType: quizForm.negativeMarkingMode || '1/3',
        totalMarks: Number(displayedTotalMarks || resolvedQuestions.length),
        publishedAt: quizForm.publishedAt ? new Date(quizForm.publishedAt).toISOString() : '',
        itemType: quizForm.itemType || targetItemType,
        active: quizForm.active !== false,
        showOneLiner: quizForm.showOneLiner !== false,
        order: resolvedOrder,
        questions: resolvedQuestions,
      }

      const previousQuestionCount = editingQuizId
        ? initialQuestionCount ??
          (Array.isArray(existingQuiz?.questions) && existingQuiz.questions.length > 0
            ? existingQuiz.questions.length
            : Number(existingQuiz?.questionCount || 0) || undefined)
        : undefined

      const savedId = await saveQuiz({
        id: editingQuizId,
        collectionName: targetQuizCollection,
        data: quizPayload,
        user,
        previousQuestionCount,
        previousSlug: existingQuiz?.slug || '',
      })
      const savedCount = resolvedQuestions.length
      const savedTitle = quizForm.title.trim()
      const finalSavedId =
        savedId?.id || (typeof savedId === 'string' ? savedId : '') || editingQuizId
      const resolvedCollectionId = savedId?.collectionId || finalCollectionId
      const scoreAdj = savedId?.scoreAdjustment
      const colIdRenamedMsg =
        resolvedCollectionId && resolvedCollectionId !== finalCollectionId
          ? ` (Collection ID पहले से मौजूद होने के कारण "${resolvedCollectionId}" के रूप में सेव की गई)`
          : ''
      const scoreAdjMsg =
        scoreAdj && Number(scoreAdj.removedQuestions) > 0
          ? ` (${scoreAdj.removedQuestions} प्रश्न कम करने पर ${scoreAdj.updatedAttempts ?? 0} यूजर अटेम्प्ट का स्कोर ${scoreAdj.removedQuestions} अंक कम किया गया, न्यूनतम 0)`
          : ''
      if (finalSavedId) {
        setLastSavedQuizShare({
          id: finalSavedId,
          title: savedTitle || 'Quiz',
          itemType: targetItemType,
        })
        if (typeof onQuizSaved === 'function') {
          const routePrefix = targetItemType === 'practice' ? 'practice' : 'quiz'
          onQuizSaved({
            id: finalSavedId,
            title: savedTitle || 'Quiz',
            itemType: targetItemType,
            url: `/${routePrefix}/${finalSavedId}`,
            questionCount: savedCount,
          })
        }
        const nowMs = Date.now()
        const updatedQuizItem = {
          ...(existingQuiz || {}),
          ...quizPayload,
          collectionId: resolvedCollectionId,
          legacyCollectionName: resolvedCollectionId,
          id: finalSavedId,
          _collection: targetQuizCollection,
          status: quizPayload.active ? 'published' : 'draft',
          questionCount: savedCount,
          updatedAtMs: nowMs,
          ...(!editingQuizId ? { createdAtMs: nowMs } : {}),
        }
        setQuizzes((prev) => {
          const exists = prev.some((q) => q.id === finalSavedId)
          const next = exists
            ? prev.map((q) => (q.id === finalSavedId ? updatedQuizItem : q))
            : [updatedQuizItem, ...prev]
          return [...next].sort(sortByCustomOrder)
        })
      }
      resetForm()
      setSaveFeedback({
        type: 'success',
        text: `${isPracticeMode ? 'Practice Set' : isNcertMode ? 'NCERT Set' : 'Quiz'} "${savedTitle}" with ${savedCount} question(s) saved & published to Firestore & App.${colIdRenamedMsg}${scoreAdjMsg}`,
      })
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'Failed to save quiz to Firestore.',
      })
    } finally {
      setSaving(false)
    }
  }

  const activeShareTarget = editingQuizId
    ? {
        id: editingQuizId,
        title: quizForm.title.trim() || 'Quiz',
        itemType: targetItemType,
      }
    : lastSavedQuizShare

  function handleShareSocial(platform) {
    if (!activeShareTarget?.id) {
      setSaveFeedback({
        type: 'error',
        text: 'Pehle quiz save/publish karein, fir WhatsApp ya Telegram par share karein.',
      })
      return
    }
    const routePrefix =
      activeShareTarget.itemType === 'practice'
        ? 'practice'
        : activeShareTarget.itemType === 'ncert'
          ? 'ncert'
          : 'quiz'
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swadhyay.in'
    const shareUrl = `${origin}/${routePrefix}/${activeShareTarget.id}`
    const shareTitle = activeShareTarget.title || 'Swadhyay Quiz'
    if (platform === 'whatsapp') {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(`${shareTitle}\n${shareUrl}`)}`,
        '_blank',
        'noopener,noreferrer',
      )
      return
    }
    if (platform === 'telegram') {
      window.open(
        `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`,
        '_blank',
        'noopener,noreferrer',
      )
    }
  }

  function renderQuizShareButtons() {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => handleShareSocial('whatsapp')}
          title={activeShareTarget?.id ? 'WhatsApp Group me share karein' : 'Pehle quiz save karein'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '9px 14px',
            borderRadius: 8,
            border: '1px solid #16a34a',
            background: '#16a34a',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: 'pointer',
            opacity: activeShareTarget?.id ? 1 : 0.7,
          }}
        >
          <MessageCircle size={15} />
          <span>WhatsApp</span>
        </button>
        <button
          type="button"
          onClick={() => handleShareSocial('telegram')}
          title={activeShareTarget?.id ? 'Telegram Group me share karein' : 'Pehle quiz save karein'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '9px 14px',
            borderRadius: 8,
            border: '1px solid #0284c7',
            background: '#0284c7',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: 'pointer',
            opacity: activeShareTarget?.id ? 1 : 0.7,
          }}
        >
          <Send size={15} />
          <span>Telegram</span>
        </button>
      </div>
    )
  }

  async function handleToggleQuizWebVisibility(quiz) {
    if (!quiz?.id) return
    const currentlyVisible = quiz.active !== false && quiz.status !== 'draft'
    const nextVisible = !currentlyVisible
    setQuizzes((prev) =>
      prev.map((q) =>
        q.id === quiz.id
          ? { ...q, active: nextVisible, status: nextVisible ? 'published' : 'draft' }
          : q,
      ),
    )
    try {
      await updateQuizVisibility(quiz.id, nextVisible, targetQuizCollection)
    } catch (err) {
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quiz.id
            ? { ...q, active: currentlyVisible, status: currentlyVisible ? 'published' : 'draft' }
            : q,
        ),
      )
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'वेब विज़िबिलिटी अपडेट करने में त्रुटि हुई।',
      })
    }
  }

  async function handleToggleQuizOneLiner(quiz) {
    if (!quiz?.id) return
    const nextVal = quiz.showOneLiner === false
    setQuizzes((prev) =>
      prev.map((q) => (q.id === quiz.id ? { ...q, showOneLiner: nextVal } : q)),
    )
    try {
      await updateQuizOneLinerVisibility(quiz.id, nextVal)
    } catch (err) {
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quiz.id ? { ...q, showOneLiner: !nextVal } : q)),
      )
      setSaveFeedback({
        type: 'error',
        text: err?.message || '1 लाइनर सेटिंग अपडेट करने में त्रुटि हुई।',
      })
    }
  }

  async function handleCopyShareLink(quiz) {
    if (!quiz) return
    const identifier = quiz.id || encodeURIComponent(quiz.slug || '')
    const itemType = String(quiz.itemType || '').toLowerCase()
    const isPractice = isPracticeMode || itemType === 'practice'
    const isNcert = isNcertMode || itemType === 'ncert'
    const routePrefix = isPractice ? 'practice' : isNcert ? 'ncert' : 'quiz'
    const url = `${window.location.origin}/${routePrefix}/${identifier}`
    const topicTitle = String(quiz.title || '').trim()
    const textToCopy = topicTitle ? `${topicTitle}\n${url}` : url
    try {
      await navigator.clipboard.writeText(textToCopy)
      setSaveFeedback({
        type: 'success',
        text: `${isPractice ? 'डायरेक्ट प्रैक्टिस लिंक' : isNcert ? 'डायरेक्ट NCERT लिंक' : 'डायरेक्ट क्विज़ लिंक'} व संदेश कॉपी हो गया:\n${textToCopy}`,
      })
    } catch {
      prompt(
        isPractice
          ? 'प्रैक्टिस सेट का डायरेक्ट लिंक व संदेश कॉपी करें:'
          : isNcert
            ? 'NCERT क्विज़ का डायरेक्ट लिंक व संदेश कॉपी करें:'
            : 'क्विज़ का डायरेक्ट लिंक व संदेश कॉपी करें:',
        textToCopy,
      )
    }
  }

  async function handleDeleteQuiz(quiz) {
    if (!(await adminConfirm(`Delete quiz "${quiz.title}" permanently?`))) return
    setSaveFeedback(null)
    try {
      await deleteQuiz(quiz.id, targetQuizCollection)
      if (editingQuizId === quiz.id) resetForm()
      if (analyticsQuiz?.id === quiz.id) setAnalyticsQuiz(null)
      setQuizzes((prev) => prev.filter((q) => q.id !== quiz.id))
      setSaveFeedback({ type: 'success', text: `Deleted quiz "${quiz.title}".` })
    } catch (err) {
      setSaveFeedback({ type: 'error', text: err?.message || 'Failed to delete quiz.' })
    }
  }

  async function handleOpenAnalytics(quiz) {
    setAnalyticsQuiz(quiz)
    setLoadingAnalytics(true)
    setAttemptSearch('')
    setEditingAttempt(null)
    setTimeout(() => {
      analyticsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 100)

    try {
      const [attList, qList] = await Promise.all([
        listQuizAttempts(quiz.id, {
          collection: quiz.collection || quiz.collectionId || quiz.legacyCollectionName || '',
          slug: quiz.slug || '',
        }),
        listQuizQuestions(quiz.id, quiz.collectionId || quiz.legacyCollectionName || '', targetQuizCollection),
      ])
      setAttempts(attList)
      setAnalyticsQuestions(qList)
    } catch (err) {
      console.error('Failed to load quiz analytics:', err)
    } finally {
      setLoadingAnalytics(false)
    }
  }

  async function handleRefreshAttempts() {
    if (!analyticsQuiz) return
    setLoadingAnalytics(true)
    try {
      const attList = await listQuizAttempts(analyticsQuiz.id, {
        collection: analyticsQuiz.collection || analyticsQuiz.collectionId || analyticsQuiz.legacyCollectionName || '',
        slug: analyticsQuiz.slug || '',
      })
      setAttempts(attList)
    } catch (err) {
      console.error('Failed to refresh attempts:', err)
    } finally {
      setLoadingAnalytics(false)
    }
  }

  function handleStartEditAttempt(att) {
    const totalSecs = Number(att.timeTakenSec ?? att.timeTakenSeconds ?? 0)
    const mins = Math.floor(totalSecs / 60)
    const secs = totalSecs % 60
    setEditForm({
      name: att.name || att.userName || '',
      score: Number(att.score ?? att.marksObtained ?? 0),
      totalMarks: Number(att.totalMarks ?? (analyticsQuestions.length * (analyticsQuiz?.marksPerQuestion || 1))),
      correct: Number(att.correctCount ?? att.correct ?? 0),
      wrong: Number(att.wrongCount ?? att.wrong ?? 0),
      skippedCount: Number(att.skippedCount ?? 0),
      accuracy: Number(att.accuracy ?? 0),
      timeTakenMinutes: mins,
      timeTakenSeconds: secs,
    })
    setEditingAttempt(att)
  }

  async function handleSaveAttempt(e) {
    e?.preventDefault()
    if (!editingAttempt) return
    setSavingAttempt(true)
    try {
      const mins = Number(editForm.timeTakenMinutes || 0)
      const secs = Number(editForm.timeTakenSeconds || 0)
      const totalSecs = Math.max(0, mins * 60 + secs)
      const timeTakenStr = `${mins}:${String(secs).padStart(2, '0')}`

      const payload = {
        name: editForm.name.trim(),
        userName: editForm.name.trim(),
        score: Number(editForm.score ?? 0),
        marksObtained: Number(editForm.score ?? 0),
        totalMarks: Number(editForm.totalMarks ?? 0),
        correct: Number(editForm.correct ?? 0),
        correctCount: Number(editForm.correct ?? 0),
        wrong: Number(editForm.wrong ?? 0),
        wrongCount: Number(editForm.wrong ?? 0),
        skippedCount: Number(editForm.skippedCount ?? 0),
        accuracy: Number(editForm.accuracy ?? 0),
        timeTakenSec: totalSecs,
        timeTakenSeconds: totalSecs,
        timeTakenStr,
      }

      await updateQuizAttempt(
        editingAttempt.id,
        payload,
        user,
        editingAttempt._col || analyticsQuiz?.collection || 'quiz_attempts'
      )

      setAttempts((prev) =>
        prev
          .map((item) => (item.id === editingAttempt.id ? { ...item, ...payload } : item))
          .sort((a, b) => {
            const sA = Number(a.score ?? a.marksObtained ?? 0)
            const sB = Number(b.score ?? b.marksObtained ?? 0)
            if (sB !== sA) return sB - sA
            const tA = Number(a.timeTakenSec ?? a.timeTakenSeconds ?? 0)
            const tB = Number(b.timeTakenSec ?? b.timeTakenSeconds ?? 0)
            return tA - tB
          })
      )

      setSaveFeedback({
        type: 'success',
        text: `प्रतिभागी "${payload.name}" का विवरण सफलतापूर्वक अपडेट किया गया।`,
      })
      setEditingAttempt(null)
    } catch (err) {
      console.error('Failed to update attempt:', err)
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'अटेम्प्ट अपडेट करने में त्रुटि हुई।',
      })
    } finally {
      setSavingAttempt(false)
    }
  }

  async function handleDeleteAttempt(attempt) {
    const studentName = attempt.name || attempt.userName || 'Student'
    const confirmed = await adminConfirm(
      `क्या आप सचमुच प्रतिभागी "${studentName}" का यह क्विज़ अटेम्प्ट हटाना चाहते हैं?`
    )
    if (!confirmed) return
    try {
      await deleteQuizAttempt(
        attempt.id,
        attempt._col || analyticsQuiz?.collection || 'quiz_attempts'
      )
      setAttempts((prev) => prev.filter((item) => item.id !== attempt.id))
      setSaveFeedback({
        type: 'success',
        text: `प्रतिभागी "${studentName}" का अटेम्प्ट हटा दिया गया।`,
      })
    } catch (err) {
      console.error('Failed to delete attempt:', err)
      setSaveFeedback({
        type: 'error',
        text: err?.message || 'अटेम्प्ट हटाने में त्रुटि हुई।',
      })
    }
  }

  function handleExportAttemptsCsv() {
    if (!attempts.length || !analyticsQuiz) return
    const headers = [
      'Rank',
      'Name',
      'User ID',
      'Score',
      'Total Marks',
      'Accuracy (%)',
      'Correct',
      'Wrong',
      'Skipped',
      'Time Taken',
      'Time (Seconds)',
      'Date / Time',
    ]
    const rows = attempts.map((att, idx) => [
      idx + 1,
      att.name || att.userName || 'Student',
      att.userId || '',
      att.score ?? att.marksObtained ?? 0,
      att.totalMarks ?? '',
      att.accuracy ?? '',
      att.correctCount ?? att.correct ?? 0,
      att.wrongCount ?? att.wrong ?? 0,
      att.skippedCount ?? 0,
      att.timeTakenStr || '',
      att.timeTakenSec ?? att.timeTakenSeconds ?? 0,
      formatDateTime(att.createdAt || att.submittedAt || att.date),
    ])
    const filename = `${slugify(analyticsQuiz.title || 'quiz')}-attempts-leaderboard.csv`
    downloadCsv(filename, headers, rows)
  }

  const filteredAttempts = useMemo(() => {
    if (!attemptSearch.trim()) return attempts
    const q = attemptSearch.toLowerCase().trim()
    return attempts.filter((att) => {
      const name = String(att.name || att.userName || '').toLowerCase()
      const email = String(att.userEmail || '').toLowerCase()
      const uid = String(att.userId || '').toLowerCase()
      return name.includes(q) || email.includes(q) || uid.includes(q)
    })
  }, [attempts, attemptSearch])

  const analytics = useMemo(
    () => computeQuizAnalytics(attempts, analyticsQuestions),
    [attempts, analyticsQuestions],
  )

  return (
    <div className="qz-wrap">
      {saveFeedback ? (
        <div
          className={
            saveFeedback.type === 'error'
              ? 'qz-status-banner is-error'
              : 'qz-status-banner is-success'
          }
          role="status"
        >
          {saveFeedback.type === 'error' ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
          <span>{saveFeedback.text}</span>
        </div>
      ) : null}

      <form onSubmit={handlePublishQuiz} className="qz-builder-stack">
        {/* SCREEN 2 - QUESTIONS - BULK PASTE */}
        <section className="qz-card">
          <div
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'stretch',
              flexWrap: 'wrap',
            }}
          >
            <textarea
              id="bulk-questions-text"
              className="qz-bulk-textarea"
              style={{ flex: '1 1 360px', minWidth: 0, marginBottom: 0 }}
              rows={6}
              placeholder={`उदाहरण फॉर्मेट:\n\nप्रश्न 1: हड़प्पा सभ्यता की खोज किस वर्ष हुई थी?\n(a) 1921\n(b) 1922\n(c) 1935\n(d) 1942\nउत्तर: (a)\nव्याख्या: हड़प्पा सभ्यता की खोज 1921 में दयाराम साहनी द्वारा की गई थी।\n\nप्रश्न 2: मोहनजोदड़ो किस नदी के किनारे स्थित है?\n(a) रावी (b) सिन्धु\n(c) भोगवा (d) घग्घर\nउत्तर: (b)\nव्याख्या: मोहनजोदड़ो सिन्धु नदी के दाएँ तट पर स्थित है।`}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 8,
                flex: '0 0 auto',
                minWidth: 215,
              }}
            >
              <button
                type="button"
                disabled={globalOneLinerSaving}
                onClick={handleToggleGlobalOneLiner}
                title="वेबसाइट पर 1 लाइनर ऑप्शन को Show या Hide करें"
                style={{
                  padding: '8px 14px',
                  borderRadius: 999,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: globalOneLinerSaving ? 'wait' : 'pointer',
                  border: globalShowOneLiner ? '1px solid #86efac' : '1px solid #cbd5e1',
                  background: globalShowOneLiner ? '#dcfce7' : '#f1f5f9',
                  color: globalShowOneLiner ? '#166534' : '#475569',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.95rem' }}>{globalShowOneLiner ? '✅' : '❌'}</span>
                {globalOneLinerSaving
                  ? 'सेव हो रहा है...'
                  : globalShowOneLiner
                    ? '1 लाइनर: ON (दिख रहा है)'
                    : '1 लाइनर: OFF (छिपा हुआ है)'}
              </button>

              <button
                type="button"
                disabled={pdfVisibilitySaving}
                onClick={() => handleTogglePdfVisibility('solved')}
                title={showSolvedPdf ? 'Solved PDF वेबसाइट पर दिख रही है — छिपाने के लिए क्लिक करें' : 'Solved PDF छिपी हुई है — दिखाने के लिए क्लिक करें'}
                style={{
                  padding: '8px 14px',
                  borderRadius: 999,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: pdfVisibilitySaving ? 'wait' : 'pointer',
                  border: showSolvedPdf ? '1px solid #86efac' : '1px solid #fca5a5',
                  background: showSolvedPdf ? '#dcfce7' : '#fef2f2',
                  color: showSolvedPdf ? '#166534' : '#b91c1c',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.95rem' }}>{showSolvedPdf ? '✅' : '❌'}</span>
                Solved PDF: {showSolvedPdf ? 'ON (दिख रहा है)' : 'OFF (छिपा हुआ)'}
              </button>

              <button
                type="button"
                disabled={pdfVisibilitySaving}
                onClick={() => handleTogglePdfVisibility('unsolved')}
                title={showUnsolvedPdf ? 'Unsolved PDF वेबसाइट पर दिख रही है — छिपाने के लिए क्लिक करें' : 'Unsolved PDF छिपी हुई है — दिखाने के लिए क्लिक करें'}
                style={{
                  padding: '8px 14px',
                  borderRadius: 999,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: pdfVisibilitySaving ? 'wait' : 'pointer',
                  border: showUnsolvedPdf ? '1px solid #86efac' : '1px solid #fca5a5',
                  background: showUnsolvedPdf ? '#dcfce7' : '#fef2f2',
                  color: showUnsolvedPdf ? '#166534' : '#b91c1c',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.95rem' }}>{showUnsolvedPdf ? '✅' : '❌'}</span>
                Unsolved PDF: {showUnsolvedPdf ? 'ON (दिख रहा है)' : 'OFF (छिपा हुआ)'}
              </button>
            </div>
          </div>

          <div className="qz-bulk-actions">
            <div className="qz-bulk-actions-left">
              <button
                type="button"
                className="qz-btn-primary"
                onClick={parseBulkQuestions}
              >
                <ListChecks size={16} />
                <span>Parse &amp; Add Questions</span>
              </button>
              {tempQuestionsList.length > 0 ? (
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => {
                    setTempQuestionsList([])
                    setParseStatusMsg('')
                    updateQuestionsPreview([])
                  }}
                >
                  <Trash2 size={14} />
                  <span>Clear Parsed List</span>
                </button>
              ) : null}
              <span id="parse-status-msg" className="qz-parse-status-msg" role="status">
                {parseStatusMsg}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="qz-btn-publish" disabled={saving}>
                <Save size={16} />
                <span>{saving ? 'Saving Quiz…' : 'Save / Publish Quiz to Firestore & App'}</span>
              </button>
              <button
                type="button"
                className="qz-btn-primary"
                disabled={Boolean(exportingPdf)}
                onClick={() => handleSaveAsPdf(false)}
                title="टेक्स्ट बॉक्स के पूरे कंटेंट (टाइटल/हैडिंग सहित) को Unsolved PDF में डाउनलोड करें"
              >
                <Download size={16} />
                <span>{exportingPdf === 'unsolved' ? 'PDF बन रही है…' : 'सेव एज पीडीएफ (Unsolved)'}</span>
              </button>
              <button
                type="button"
                className="qz-btn-primary"
                disabled={Boolean(exportingPdf)}
                onClick={() => handleSaveAsPdf(true)}
                title="टेक्स्ट बॉक्स के पूरे कंटेंट (टाइटल/हैडिंग सहित) को Solved PDF में डाउनलोड करें"
              >
                <Download size={16} />
                <span>{exportingPdf === 'solved' ? 'PDF बन रही है…' : 'सेव एज पीडीएफ (Solved)'}</span>
              </button>
              {renderQuizShareButtons()}
            </div>
          </div>

        </section>

        {/* SCREEN 1 - QUIZ DETAILS */}
        <section className="qz-card">
          <div className="qz-card-head">
            <div className="qz-card-title">
              <HelpCircle size={18} />
              <h2>{editingQuizId ? 'Edit Quiz Details' : '1. Quiz Details'}</h2>
            </div>
            <span className="qz-step-pill">Screen 1</span>
          </div>

          <div className="qz-form-grid">
            <div className="cms-field">
              <label htmlFor="quiz-title">Quiz Title *</label>
              <input
                id="quiz-title"
                type="text"
                required
                placeholder="e.g. Geography Special Quiz"
                value={quizForm.title}
                onChange={handleTitleChange}
              />
            </div>

            <div className="cms-field">
              <label htmlFor="quiz-collection-id">
                Collection ID * <span style={{ fontSize: '0.78rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>(पूरे शीर्षक से)</span>
              </label>
              <input
                id="quiz-collection-id"
                type="text"
                required
                placeholder="उदा. geography-special-quiz (पूरे शीर्षक से स्वतः)"
                value={quizForm.collectionId}
                onChange={(e) => setQuizForm((p) => ({ ...p, collectionId: e.target.value }))}
              />
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted, #64748b)', marginTop: 3, display: 'block' }}>
                {editingQuizId
                  ? '🔒 सेव की गई क्विज़ का नाम बदलने पर Collection ID अपने-आप नहीं बदलेगी, ताकि पुराना स्कोर सुरक्षित रहे।'
                  : '💡 पूरे शीर्षक से स्वतः जनरेट होगी। पहले से मौजूद होने पर अंत में नंबर (-2, -3...) अपने-आप जुड़ जाएगा।'}
              </span>
            </div>

            <div className="cms-field">
              <label htmlFor="quiz-item-type">Section / Type (सेक्शन बदलें)</label>
              <select
                id="quiz-item-type"
                value={quizForm.itemType || targetItemType}
                onChange={(e) =>
                  setQuizForm((p) => ({
                    ...p,
                    itemType: e.target.value,
                    category: '',
                    subCategory: '',
                  }))
                }
              >
                <option value="quiz">Quiz (क्विज़ सेक्शन)</option>
                <option value="practice">Practice (प्रैक्टिस सेट)</option>
                <option value="ncert">NCERT (एनसीईआरटी)</option>
                <option value="ncert_books">NCERT Books (एनसीईआरटी बुक्स)</option>
              </select>
            </div>

            {!hideCategory ? (
            <div className="cms-field">
              <label htmlFor="quiz-category">Category (Subject) * (अनिवार्य)</label>
              <select
                id="quiz-category"
                required
                value={quizForm.category}
                onChange={(e) =>
                  setQuizForm((p) => ({ ...p, category: e.target.value, subCategory: '' }))
                }
              >
                <option value="">-- श्रेणी चुनें (Select Category) * --</option>
                {formFilterChips
                  .filter((c) => c && c.id && c.id !== 'all')
                  .map((chip) => {
                    const label =
                      chip.labelHi &&
                      chip.labelEn &&
                      chip.labelHi.trim().toLowerCase() !== chip.labelEn.trim().toLowerCase()
                        ? `${chip.labelHi} (${chip.labelEn})`
                        : chip.labelHi || chip.labelEn || chip.id
                    return (
                      <option key={chip.id} value={chip.id}>
                        {label}
                      </option>
                    )
                  })}
                {quizForm.category &&
                  !formFilterChips.some(
                    (c) =>
                      c &&
                      (c.id === quizForm.category ||
                        c.labelEn?.toLowerCase() === quizForm.category.toLowerCase() ||
                        c.labelHi?.toLowerCase() === quizForm.category.toLowerCase()),
                  ) && (
                    <option value={quizForm.category}>
                      {quizForm.category} (वर्तमान / Current)
                    </option>
                  )}
              </select>
            </div>
            ) : null}

            {!hideCategory && quizForm.category ? (() => {
              const formSubChips = getQuizSubChips(
                quizForm.category,
                formFilterChips,
                activeFormChipMode,
              )
              if (!formSubChips.length && activeFormItemType !== 'ncert_books') return null
              return (
                <div className="cms-field">
                  <div className="qz-label-row">
                    <label htmlFor="quiz-subcategory">
                      {activeFormItemType === 'ncert' || activeFormItemType === 'ncert_books'
                        ? 'Subject / Sub-Category (विषय / उप-श्रेणी)'
                        : 'Sub-Category (उप-श्रेणी)'}
                    </label>
                    <button
                      type="button"
                      className="qz-link-btn"
                      onClick={() =>
                        setAddingSubForCat((prev) =>
                          prev === quizForm.category ? '' : quizForm.category,
                        )
                      }
                    >
                      + नई सब-कैटगरी
                    </button>
                  </div>
                  <select
                    id="quiz-subcategory"
                    value={quizForm.subCategory || ''}
                    onChange={(e) => setQuizForm((p) => ({ ...p, subCategory: e.target.value }))}
                  >
                    <option value="">-- उप-श्रेणी चुनें (Optional) --</option>
                    {formSubChips.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.labelHi || sub.labelEn || sub.id}
                      </option>
                    ))}
                  </select>
                  {addingSubForCat === quizForm.category ? (
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        marginTop: 6,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                    >
                      <input
                        type="text"
                        placeholder="हिंदी नाम (जैसे: अर्थशास्त्र)"
                        value={subDraftHi}
                        onChange={(e) => setSubDraftHi(e.target.value)}
                        style={{ flex: '1 1 130px', padding: '5px 8px', fontSize: '0.8rem' }}
                      />
                      <input
                        type="text"
                        placeholder="English (e.g. Economics)"
                        value={subDraftEn}
                        onChange={(e) => setSubDraftEn(e.target.value)}
                        style={{ flex: '1 1 130px', padding: '5px 8px', fontSize: '0.8rem' }}
                      />
                      <button
                        type="button"
                        className="adm-btn-primary"
                        disabled={subSaving || !subDraftHi.trim()}
                        onClick={(e) => handleAddCustomSubCategory(e, quizForm.category)}
                        style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                      >
                        {subSaving ? 'सेव...' : 'जोड़ें'}
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })() : null}

            <div className="cms-field">
              <div className="qz-label-row">
                <label htmlFor="quiz-duration">Duration (Minutes) *</label>
                {durationManual ? (
                  <button
                    type="button"
                    className="qz-link-btn"
                    onClick={() => setDurationManual(false)}
                  >
                    Auto-calc
                  </button>
                ) : (
                  <span className="qz-muted-hint">
                    Auto ({tempQuestionsList.length} × 3/4 min)
                  </span>
                )}
              </div>
              <input
                id="quiz-duration"
                type="number"
                min={1}
                step={1}
                placeholder="1"
                value={displayedDuration}
                onChange={(e) => {
                  setDurationManual(true)
                  setQuizForm((p) => ({ ...p, durationMinutes: e.target.value }))
                }}
              />
            </div>

            <div className="cms-field">
              <label htmlFor="quiz-marks-per-q">Marks Per Question</label>
              <input
                id="quiz-marks-per-q"
                type="number"
                min={0.25}
                step={0.25}
                value={quizForm.marksPerQuestion}
                onChange={(e) => {
                  setTotalMarksManual(false)
                  setQuizForm((p) => ({ ...p, marksPerQuestion: e.target.value }))
                }}
              />
            </div>

            <div className="cms-field">
              <label htmlFor="quiz-negative-marking">Negative Marking</label>
              <select
                id="quiz-negative-marking"
                value={quizForm.negativeMarkingMode || '1/3'}
                onChange={(e) => setQuizForm((p) => ({ ...p, negativeMarkingMode: e.target.value }))}
              >
                <option value="1/3">1/3 Negative (0.33)</option>
                <option value="1/4">1/4 Negative (0.25)</option>
                <option value="none">No Negative Marking (0)</option>
              </select>
            </div>

            <div className="cms-field">
              <div className="qz-label-row">
                <label htmlFor="quiz-total-marks">Total Marks</label>
                {totalMarksManual ? (
                  <button
                    type="button"
                    className="qz-link-btn"
                    onClick={() => setTotalMarksManual(false)}
                  >
                    Auto-calc
                  </button>
                ) : (
                  <span className="qz-muted-hint">
                    Auto ({tempQuestionsList.length} × {quizForm.marksPerQuestion || 0})
                  </span>
                )}
              </div>
              <input
                id="quiz-total-marks"
                type="number"
                min={0}
                step={0.25}
                value={displayedTotalMarks}
                onChange={(e) => {
                  setTotalMarksManual(true)
                  setQuizForm((p) => ({ ...p, totalMarks: e.target.value }))
                }}
              />
            </div>

            <div className="cms-field">
              <div className="qz-label-row">
                <label htmlFor="quiz-published-at">Publish Date &amp; Time</label>
                {quizForm.publishedAt ? (
                  <button
                    type="button"
                    className="qz-link-btn"
                    onClick={() => setQuizForm((p) => ({ ...p, publishedAt: '' }))}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <input
                id="quiz-published-at"
                type="datetime-local"
                value={quizForm.publishedAt || ''}
                onChange={(e) =>
                  setQuizForm((p) => ({ ...p, publishedAt: e.target.value }))
                }
              />
            </div>

            <div className="cms-field qz-full-span">
              <label htmlFor="quiz-description">Description &amp; Instructions</label>
              <textarea
                id="quiz-description"
                rows={3}
                placeholder="Instructions for students, syllabus coverage, marking scheme..."
                value={quizForm.description}
                onChange={(e) => setQuizForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
          </div>
        </section>

        {/* QUESTIONS PREVIEW LIST */}
        <section className="qz-card">
          <div className="qz-card-head">
            <div className="qz-card-title">
              <ListChecks size={18} />
              <h2>Added Questions List</h2>
            </div>
            <span className="qz-success-counter">
              SUCCESSFULLY ADDED QUESTIONS (<span id="question-count">{tempQuestionsList.length}</span>)
            </span>
          </div>
          <div id="questions-preview-list" className="qz-preview-list">
            {tempQuestionsList.length === 0 ? (
              <p className="cms-muted">No questions added yet.</p>
            ) : (
              tempQuestionsList.map((q, idx) => (
                <article key={idx} className="qz-preview-item">
                  <div className="qz-preview-head">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', whiteSpace: 'pre-line', lineHeight: 1.5, fontSize: '0.96rem' }}>
                        Q{idx + 1}: {q.question}
                      </strong>
                      <span style={{ display: 'inline-block', marginTop: 4, color: '#16a34a', fontSize: '0.86rem', fontWeight: 700 }}>
                        ✓ Correct: ({String.fromCharCode(97 + (q.correctOptionIndex ?? 0))}) {q.options[q.correctOptionIndex] || '—'}
                      </span>
                    </div>
                    <div className="cms-row-actions">
                      <button
                        type="button"
                        className="admin-icon-btn"
                        onClick={() => handleStartEditQuestion(idx)}
                        title="Edit question"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn"
                        onClick={() => handleDeleteParsedQuestion(idx)}
                        title="Delete question"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {editingIndex === idx && editDraft ? (
                    <div className="qz-inline-edit">
                      <div className="cms-field">
                        <label>PDF Section Heading (Optional — केवल PDF में प्रश्न के ऊपर दिखेगी, Quiz में नहीं)</label>
                        <input
                          type="text"
                          placeholder="जैसे: विषय 5 : खेल"
                          value={editDraft.sectionHeading || ''}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, sectionHeading: e.target.value }))
                          }
                        />
                      </div>
                      <div className="cms-field">
                        <label>Question (Multi-line supported)</label>
                        <textarea
                          rows={5}
                          style={{ width: '100%', fontFamily: 'inherit', padding: 8, borderRadius: 6, border: '1px solid var(--border)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}
                          value={editDraft.question}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, question: e.target.value }))
                          }
                        />
                      </div>
                      <div className="qz-options-edit-grid">
                        {editDraft.options.map((opt, optIdx) => (
                          <div key={optIdx} className="cms-field">
                            <label>
                              Option {optIdx + 1} ({String.fromCharCode(97 + optIdx)}){' '}
                              <input
                                type="radio"
                                name={`edit-correct-${idx}`}
                                checked={
                                  (editDraft.correctOptionIndex ?? editDraft.correctAnswerIndex) === optIdx
                                }
                                onChange={() =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    correctOptionIndex: optIdx,
                                    correctAnswerIndex: optIdx,
                                  }))
                                }
                              />{' '}
                              Correct
                            </label>
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) =>
                                setEditDraft((d) => {
                                  const next = [...d.options]
                                  next[optIdx] = e.target.value
                                  return { ...d, options: next }
                                })
                              }
                            />
                          </div>
                        ))}
                      </div>
                      <div className="cms-field">
                        <label>Explanation</label>
                        <textarea
                          rows={3}
                          style={{ width: '100%', fontFamily: 'inherit', padding: 8, borderRadius: 6, border: '1px solid var(--border)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}
                          value={editDraft.explanation}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, explanation: e.target.value }))
                          }
                        />
                      </div>
                      <div className="admin-quick-actions">
                        <button
                          type="button"
                          className="qz-btn-primary"
                          onClick={handleSaveEditedQuestion}
                        >
                          <Save size={14} />
                          <span>Save Question</span>
                        </button>
                        <button
                          type="button"
                          className="admin-pill-link"
                          onClick={() => {
                            setEditingIndex(null)
                            setEditDraft(null)
                          }}
                        >
                          <X size={14} />
                          <span>Cancel</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="qz-preview-options">
                        {q.options.map((opt, optIdx) => {
                          const isCorrect = optIdx === q.correctOptionIndex
                          return (
                            <div
                              key={optIdx}
                              className={
                                isCorrect ? 'qz-preview-opt is-correct' : 'qz-preview-opt'
                              }
                            >
                              <span>
                                {String.fromCharCode(65 + optIdx)}. {opt}
                              </span>
                              {isCorrect ? <strong>✓ Correct</strong> : null}
                            </div>
                          )
                        })}
                      </div>
                      {q.explanation ? (
                        <div className="qz-preview-exp">
                          <strong>Explanation / व्याख्या:</strong>
                          <div
                            style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}
                            dangerouslySetInnerHTML={{
                              __html: renderMathInHtml(formatExplanationText(q.explanation)),
                            }}
                          />
                        </div>
                      ) : null}
                    </>
                  )}
                </article>
              ))
            )}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginTop: 16,
              paddingTop: 14,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="qz-btn-publish" disabled={saving}>
                <Save size={16} />
                <span>{saving ? 'Saving Quiz…' : 'Save / Publish Quiz to Firestore & App'}</span>
              </button>
              <button
                type="button"
                className="qz-btn-primary"
                disabled={Boolean(exportingPdf)}
                onClick={() => handleSaveAsPdf(false)}
                title="टेक्स्ट बॉक्स के पूरे कंटेंट (टाइटल/हैडिंग सहित) को Unsolved PDF में डाउनलोड करें"
              >
                <Download size={16} />
                <span>{exportingPdf === 'unsolved' ? 'PDF बन रही है…' : 'सेव एज पीडीएफ (Unsolved)'}</span>
              </button>
              <button
                type="button"
                className="qz-btn-primary"
                disabled={Boolean(exportingPdf)}
                onClick={() => handleSaveAsPdf(true)}
                title="टेक्स्ट बॉक्स के पूरे कंटेंट (टाइटल/हैडिंग सहित) को Solved PDF में डाउनलोड करें"
              >
                <Download size={16} />
                <span>{exportingPdf === 'solved' ? 'PDF बन रही है…' : 'सेव एज पीडीएफ (Solved)'}</span>
              </button>
              {renderQuizShareButtons()}
            </div>
          </div>
        </section>
      </form>

      {/* QUIZ LIST */}
      <section className="qz-card" style={{ marginTop: 18 }}>
        <div className="qz-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h2>
            Published Quizzes ({filteredQuizzes.length}
            {selectedCategoryFilter !== 'all' ? ` / ${quizzes.length}` : ''})
          </h2>
        </div>

        {/* Web-style Quiz Chips Filter in Admin */}
        <div className="quiz-chips-bar" style={{ margin: '14px 0 16px' }}>
          {filterChips.map((chip) => {
            const active = selectedCategoryFilter === chip.id
            const count = quizFilterCounts[chip.id] ?? 0
            return (
              <button
                key={chip.id}
                type="button"
                className={`quiz-chip-btn quiz-chip--${chip.tone} ${active ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedCategoryFilter(chip.id)
                  setSelectedSubCategoryFilter('all')
                }}
                aria-pressed={active}
              >
                <span>
                  {chip.labelHi &&
                  chip.labelEn &&
                  chip.labelHi.trim().toLowerCase() !== chip.labelEn.trim().toLowerCase()
                    ? `${chip.labelHi} (${chip.labelEn})`
                    : chip.labelHi || chip.labelEn || chip.id}{' '}
                  {count > 0 ? `(${count})` : ''}
                </span>
              </button>
            )
          })}

          <button
            type="button"
            className="quiz-chip-btn quiz-chip-manage-btn"
            onClick={() => {
              setShowChipsModal(true)
              setEditingChip(null)
              setChipFeedback('')
            }}
            title="क्विज़ फ़िल्टर चिप्स जोड़ें, संपादित करें या हटाएं"
          >
            <SlidersHorizontal size={14} />
            <span>⚙️ Edit Chips Filter</span>
          </button>
        </div>

        {(activeSubChips.length > 0 || (selectedCategoryFilter !== 'all' && isNcertBooksMode)) ? (
          <div
            className="quiz-chips-bar quiz-subchips-admin-bar"
            style={{ margin: '-8px 0 14px', gap: 6, flexWrap: 'wrap' }}
          >
            {activeSubChips.map((sub) => {
              const active = selectedSubCategoryFilter === sub.id
              const count = quizSubFilterCounts[sub.id] ?? 0
              return (
                <button
                  key={sub.id}
                  type="button"
                  className={`quiz-chip-btn quiz-subchip-admin-btn ${active ? 'is-active' : ''}`}
                  onClick={() =>
                    setSelectedSubCategoryFilter((prev) => (prev === sub.id ? 'all' : sub.id))
                  }
                  aria-pressed={active}
                  style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                >
                  <span>
                    {sub.labelHi} ({sub.labelEn}) {count > 0 ? `(${count})` : ''}
                  </span>
                </button>
              )
            })}
            {selectedCategoryFilter !== 'all' ? (
              <button
                type="button"
                className="quiz-chip-btn quiz-chip-manage-btn"
                style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                onClick={() =>
                  setAddingSubForCat((prev) =>
                    prev === selectedCategoryFilter ? '' : selectedCategoryFilter,
                  )
                }
              >
                <span>+ नई सब-कैटगरी</span>
              </button>
            ) : null}
          </div>
        ) : null}
        {addingSubForCat && addingSubForCat === selectedCategoryFilter ? (
          <div
            style={{
              display: 'flex',
              gap: 8,
              margin: '-6px 0 14px',
              flexWrap: 'wrap',
              alignItems: 'center',
              padding: '8px 10px',
              borderRadius: 8,
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--surface-2, rgba(148, 163, 184, 0.08))',
            }}
          >
            <input
              type="text"
              placeholder="सब-कैटगरी नाम (हिंदी में)"
              value={subDraftHi}
              onChange={(e) => setSubDraftHi(e.target.value)}
              style={{ flex: '1 1 160px', padding: '6px 10px', fontSize: '0.82rem' }}
            />
            <input
              type="text"
              placeholder="English Name"
              value={subDraftEn}
              onChange={(e) => setSubDraftEn(e.target.value)}
              style={{ flex: '1 1 160px', padding: '6px 10px', fontSize: '0.82rem' }}
            />
            <button
              type="button"
              className="adm-btn-primary"
              disabled={subSaving || !subDraftHi.trim()}
              onClick={(e) => handleAddCustomSubCategory(e, selectedCategoryFilter)}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              {subSaving ? 'सेव हो रहा है...' : 'सब-कैटगरी जोड़ें'}
            </button>
          </div>
        ) : null}

        {orderFeedback ? (
          <div
            style={{
              margin: '0 0 14px',
              padding: '8px 14px',
              borderRadius: '8px',
              background: orderSaving ? 'rgba(56, 189, 248, 0.15)' : 'rgba(34, 197, 94, 0.15)',
              color: orderSaving ? '#38bdf8' : '#4ade80',
              border: `1px solid ${orderSaving ? 'rgba(56, 189, 248, 0.3)' : 'rgba(34, 197, 94, 0.3)'}`,
              fontSize: '0.84rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {orderSaving ? <RefreshCw size={14} className="spin" /> : <CheckCircle2 size={14} />}
            <span>{orderFeedback}</span>
          </div>
        ) : null}

        {filteredQuizzes.length === 0 ? (
          <p className="cms-muted">
            {loading ? (
              'Loading quizzes…'
            ) : selectedCategoryFilter !== 'all' ? (
              <>
                इस फ़िल्टर में कोई क्विज़ नहीं मिली।{' '}
                <button
                  type="button"
                  className="qz-link-btn"
                  onClick={() => setSelectedCategoryFilter('all')}
                >
                  सभी ({quizzes.length}) क्विज़ देखें
                </button>
              </>
            ) : (
              'No quizzes created yet.'
            )}
          </p>
        ) : (
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>Order / Drag</th>
                  <th>Quiz Title</th>
                  <th>Collection ID</th>
                  <th>Category</th>
                  <th>Questions</th>
                  <th>Duration</th>
                  <th>Web Status</th>
                  <th>Submitted Users</th>
                  <th>1-Liner Reads</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuizzes.map((quiz, idx) => (
                  <tr
                    key={quiz.id}
                    className={`qz-drag-row ${draggedIndex === idx ? 'is-dragging' : ''} ${dragOverIndex === idx ? 'is-drag-over' : ''}`}
                    draggable={true}
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragEnter={() => handleDragEnter(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnd={handleDragEnd}
                  >
                    <td>
                      <div className="qz-drag-cell">
                        <span
                          className="qz-drag-handle"
                          title="क्विज़ को ऊपर-नीचे खींचें (Drag to reorder)"
                        >
                          <GripVertical size={16} />
                        </span>
                        <button
                          type="button"
                          className="qz-move-btn"
                          disabled={idx === 0 || orderSaving}
                          onClick={() => moveQuiz(idx, idx - 1)}
                          title="Move Up"
                        >
                          <ChevronUp size={15} />
                        </button>
                        <button
                          type="button"
                          className="qz-move-btn"
                          disabled={idx === filteredQuizzes.length - 1 || orderSaving}
                          onClick={() => moveQuiz(idx, idx + 1)}
                          title="Move Down"
                        >
                          <ChevronDown size={15} />
                        </button>
                        <span
                          style={{
                            fontSize: '0.78rem',
                            color: 'var(--text-muted)',
                            minWidth: 20,
                            textAlign: 'center',
                          }}
                        >
                          #{idx + 1}
                        </span>
                      </div>
                    </td>
                    <td>
                      <strong>{quiz.title}</strong>
                    </td>
                    <td>
                      <code>{quiz.collectionId || quiz.legacyCollectionName || '—'}</code>
                    </td>
                    <td>
                      {(() => {
                        const raw = quiz.category || quiz.subject
                        if (!raw) return '—'
                        const chip = filterChips.find(
                          (c) =>
                            c &&
                            (c.id === raw ||
                              c.labelEn?.toLowerCase() === raw.toLowerCase() ||
                              c.labelHi?.toLowerCase() === raw.toLowerCase()),
                        )
                        if (chip) {
                          return chip.labelHi &&
                            chip.labelEn &&
                            chip.labelHi.trim().toLowerCase() !== chip.labelEn.trim().toLowerCase()
                            ? `${chip.labelHi} (${chip.labelEn})`
                            : chip.labelHi || chip.labelEn || chip.id
                        }
                        return raw
                      })()}
                    </td>
                    <td>
                      {Array.isArray(quiz.questions)
                        ? quiz.questions.length
                        : quiz.questionCount ?? '—'}
                    </td>
                    <td>{quiz.durationMinutes || 25} min</td>
                    <td>
                      {(() => {
                        const isVisible = quiz.active !== false && quiz.status !== 'draft'
                        return (
                          <button
                            type="button"
                            onClick={() => handleToggleQuizWebVisibility(quiz)}
                            title={
                              isVisible
                                ? 'वेबसाइट पर दिख रही है — छिपाने (Hide) के लिए क्लिक करें'
                                : 'वेबसाइट से छिपी हुई है — दिखाने (Unhide) के लिए क्लिक करें'
                            }
                            style={{
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              border: isVisible ? '1px solid #86efac' : '1px solid #fca5a5',
                              background: isVisible ? '#dcfce7' : '#fef2f2',
                              color: isVisible ? '#166534' : '#b91c1c',
                            }}
                          >
                            {isVisible ? 'Visible' : 'Hidden'}
                          </button>
                        )
                      })()}
                    </td>
                    <td>
                      {(() => {
                        const st = attemptStatsMap[quiz.id] || { uniqueUsers: 0, totalAttempts: 0 }
                        return (
                          <button
                            type="button"
                            className="admin-pill-link"
                            onClick={() => handleOpenAnalytics(quiz)}
                            title={`यूनिक यूज़र्स: ${st.uniqueUsers} | कुल सबमिशन: ${st.totalAttempts}`}
                            style={{ padding: '3px 10px', fontSize: '0.8rem', fontWeight: 700 }}
                          >
                            👥 {st.uniqueUsers}
                          </button>
                        )
                      })()}
                    </td>
                    <td>
                      {(() => {
                        const ol = oneLinerStatsMap[quiz.id] || oneLinerStatsMap[quiz.slug] || { uniqueReaders: 0, totalReads: 0 }
                        return (
                          <span
                            className="cms-badge"
                            title={`वन लाइनर पढ़ने वाले यूनिक यूज़र्स: ${ol.uniqueReaders} | कुल रीड्स: ${ol.totalReads}`}
                            style={{
                              padding: '3px 10px',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              background: ol.uniqueReaders > 0 ? 'rgba(124, 58, 237, 0.14)' : undefined,
                              color: ol.uniqueReaders > 0 ? '#7c3aed' : undefined,
                            }}
                          >
                            📖 {ol.uniqueReaders}
                          </span>
                        )
                      })()}
                    </td>
                    <td>{formatDateTime(quiz.updatedAt || quiz.createdAt)}</td>
                    <td>
                      <div className="cms-row-actions">
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleCopyShareLink(quiz)}
                          title="डायरेक्ट लिंक कॉपी करें (Share Link)"
                        >
                          <Share2 size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => setRunnerQuiz(quiz)}
                          title="Play / Test quiz"
                        >
                          <Play size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleOpenAnalytics(quiz)}
                          title="View analytics"
                        >
                          <BarChart3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleEditExistingQuiz(quiz)}
                          title="Edit quiz"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleDeleteQuiz(quiz)}
                          title="Delete quiz"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {analyticsQuiz ? (
        <section
          ref={analyticsSectionRef}
          className="qz-card"
          style={{ marginTop: 24, scrollMarginTop: 20 }}
        >
          <div className="qz-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                <BarChart3 size={20} color="#2563eb" />
                <span>Analytics &amp; Leaderboard — {analyticsQuiz.title}</span>
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--muted)' }}>
                इस क्विज को अटेम्प्ट करने वाले सभी प्रतिभागियों का लीडरबोर्ड व विवरण (संपादनीय)
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="admin-pill-link"
                onClick={handleRefreshAttempts}
                disabled={loadingAnalytics}
                title="Refresh attempts data"
              >
                <RefreshCw size={14} className={loadingAnalytics ? 'admin-spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                className="admin-pill-link"
                onClick={handleExportAttemptsCsv}
                disabled={!attempts.length}
                title="Export leaderboard as CSV"
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                className="admin-pill-link"
                onClick={() => setAnalyticsQuiz(null)}
              >
                <X size={14} />
                <span>Close</span>
              </button>
            </div>
          </div>

          {loadingAnalytics ? (
            <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--muted)' }}>
              <RefreshCw size={24} className="admin-spin" style={{ margin: '0 auto 8px', display: 'block' }} />
              <p>प्रतिभागियों का डेटा लोड हो रहा है…</p>
            </div>
          ) : (
            <>
              {/* Stat Cards */}
              <div className="edu-analytics-grid" style={{ marginBottom: 20 }}>
                <div className="admin-stat-card">
                  <span className="admin-stat-label">Total Participants (कुल प्रतिभागी)</span>
                  <strong className="admin-stat-value">{analytics.totalParticipants}</strong>
                </div>
                <div className="admin-stat-card">
                  <span className="admin-stat-label">Average Score (औसत अंक)</span>
                  <strong className="admin-stat-value">{analytics.averageScore}</strong>
                </div>
                <div className="admin-stat-card">
                  <span className="admin-stat-label">Highest Score (सर्वोच्च अंक)</span>
                  <strong className="admin-stat-value" style={{ color: '#059669' }}>
                    {analytics.highestScore}
                  </strong>
                </div>
                <div className="admin-stat-card">
                  <span className="admin-stat-label">Avg Time (औसत समय)</span>
                  <strong className="admin-stat-value">
                    {Math.floor(analytics.averageDurationSec / 60)}m {analytics.averageDurationSec % 60}s
                  </strong>
                </div>
                <div className="admin-stat-card">
                  <span className="admin-stat-label">Questions (कुल प्रश्न)</span>
                  <strong className="admin-stat-value">{analyticsQuestions.length}</strong>
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ position: 'relative', minWidth: 260, flex: 1, maxWidth: 420 }}>
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--muted)',
                    }}
                  />
                  <input
                    type="text"
                    value={attemptSearch}
                    onChange={(e) => setAttemptSearch(e.target.value)}
                    placeholder="प्रतिभागी का नाम या ID खोजें…"
                    className="admin-search-input"
                    style={{ paddingLeft: 34, width: '100%' }}
                  />
                  {attemptSearch ? (
                    <button
                      type="button"
                      onClick={() => setAttemptSearch('')}
                      style={{
                        position: 'absolute',
                        right: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--muted)',
                      }}
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
                <span style={{ fontSize: '0.84rem', color: 'var(--muted)', fontWeight: 600 }}>
                  दिखाए जा रहे हैं: {filteredAttempts.length} / {attempts.length} प्रतिभागी
                </span>
              </div>

              {/* All Users Leaderboard Table */}
              {filteredAttempts.length === 0 ? (
                <div
                  style={{
                    padding: '36px 16px',
                    textAlign: 'center',
                    border: '1px dashed var(--border)',
                    borderRadius: 12,
                  }}
                >
                  <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.95rem' }}>
                    {attemptSearch
                      ? `"${attemptSearch}" नाम से कोई प्रतिभागी नहीं मिला।`
                      : 'इस क्विज को अभी तक किसी यूजर ने अटेम्प्ट नहीं किया है।'}
                  </p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: 64, textAlign: 'center' }}># (रैंक)</th>
                        <th>प्रतिभागी (User Name)</th>
                        <th style={{ textAlign: 'center' }}>स्कोर / कुल अंक</th>
                        <th style={{ textAlign: 'center' }}>शुद्धता</th>
                        <th style={{ textAlign: 'center' }}>सही / गलत / छोड़ा</th>
                        <th style={{ textAlign: 'center' }}>समय</th>
                        <th>दिनांक एवं समय</th>
                        <th style={{ width: 130, textAlign: 'center' }}>एक्शन (सुधारें)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAttempts.map((att, idx) => {
                        const rank = idx + 1
                        const scoreVal = Number(att.score ?? att.marksObtained ?? 0)
                        const totalMarksVal =
                          att.totalMarks ||
                          analyticsQuestions.length * (analyticsQuiz.marksPerQuestion || 1)
                        const timeSec = Number(att.timeTakenSec ?? att.timeTakenSeconds ?? 0)
                        const mins = Math.floor(timeSec / 60)
                        const secs = String(timeSec % 60).padStart(2, '0')
                        const timeStr = att.timeTakenStr || `${mins}:${secs}`
                        const studentName = att.name || att.userName || 'Student'
                        const correct = att.correctCount ?? att.correct ?? 0
                        const wrong = att.wrongCount ?? att.wrong ?? 0
                        const skipped = att.skippedCount ?? 0

                        return (
                          <tr key={att.id || idx}>
                            <td style={{ textAlign: 'center', fontWeight: 800 }}>
                              {rank === 1 ? '🥇 1' : rank === 2 ? '🥈 2' : rank === 3 ? '🥉 3' : rank}
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <strong style={{ color: 'var(--text)', fontSize: '0.92rem' }}>
                                  {studentName}
                                </strong>
                                {att.userId && att.userId !== 'guest_user' ? (
                                  <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                                    UID: {att.userId.slice(0, 16)}…
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span style={{ fontWeight: 800, color: '#2563eb', fontSize: '0.95rem' }}>
                                {scoreVal}
                              </span>
                              {totalMarksVal ? (
                                <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                                  {' '}/ {totalMarksVal}
                                </span>
                              ) : null}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {att.accuracy !== undefined ? (
                                <span
                                  style={{
                                    fontWeight: 700,
                                    fontSize: '0.82rem',
                                    color:
                                      att.accuracy >= 75
                                        ? '#059669'
                                        : att.accuracy >= 40
                                        ? '#d97706'
                                        : '#dc2626',
                                  }}
                                >
                                  {att.accuracy}%
                                </span>
                              ) : (
                                <span style={{ color: 'var(--muted)' }}>-</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  gap: 4,
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                }}
                              >
                                <span
                                  style={{
                                    background: '#dcfce7',
                                    color: '#15803d',
                                    padding: '1px 6px',
                                    borderRadius: 4,
                                  }}
                                >
                                  ✓ {correct}
                                </span>
                                <span
                                  style={{
                                    background: '#fee2e2',
                                    color: '#b91c1c',
                                    padding: '1px 6px',
                                    borderRadius: 4,
                                  }}
                                >
                                  ✗ {wrong}
                                </span>
                                {skipped > 0 ? (
                                  <span
                                    style={{
                                      background: '#f1f5f9',
                                      color: '#64748b',
                                      padding: '1px 6px',
                                      borderRadius: 4,
                                    }}
                                  >
                                    - {skipped}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td style={{ textAlign: 'center', fontSize: '0.85rem', fontWeight: 600 }}>
                              {timeStr}
                            </td>
                            <td style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                              {formatDateTime(att.createdAt || att.submittedAt || att.date)}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                }}
                              >
                                <button
                                  type="button"
                                  className="admin-icon-btn"
                                  style={{ color: '#2563eb' }}
                                  onClick={() => handleStartEditAttempt(att)}
                                  title="एडिट करें / Edit Attempt"
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-btn"
                                  style={{ color: '#dc2626' }}
                                  onClick={() => handleDeleteAttempt(att)}
                                  title="हटाएं / Delete Attempt"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      ) : null}

      {/* Edit Attempt Modal */}
      {editingAttempt ? (
        <div
          className="admin-modal-backdrop"
          onClick={() => !savingAttempt && setEditingAttempt(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="admin-modal-card"
            style={{ width: 'min(560px, 95%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
                paddingBottom: 12,
                borderBottom: '1px solid var(--border)',
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: '1.1rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Edit3 size={18} color="#2563eb" />
                <span>प्रतिभागी विवरण संपादित करें (Edit Attempt)</span>
              </h3>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => !savingAttempt && setEditingAttempt(null)}
                disabled={savingAttempt}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveAttempt}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 1. Name */}
                <label className="admin-field">
                  <span className="admin-label">
                    प्रतिभागी का नाम (Student / User Name) <strong style={{ color: '#dc2626' }}>*</strong>
                  </span>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="admin-input"
                    placeholder="नाम लिखें…"
                  />
                </label>

                {/* 2. Score & Total Marks */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label className="admin-field">
                    <span className="admin-label">प्राप्त अंक (Score / Marks)</span>
                    <input
                      type="number"
                      step="any"
                      value={editForm.score}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, score: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">कुल अंक (Total Marks)</span>
                    <input
                      type="number"
                      step="any"
                      value={editForm.totalMarks}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, totalMarks: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                </div>

                {/* 3. Correct, Wrong, Skipped */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <label className="admin-field">
                    <span className="admin-label" style={{ color: '#15803d' }}>सही (Correct)</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.correct}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, correct: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label" style={{ color: '#b91c1c' }}>गलत (Wrong)</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.wrong}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, wrong: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label" style={{ color: '#64748b' }}>छोड़ा (Skipped)</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.skippedCount}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, skippedCount: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                </div>

                {/* 4. Accuracy & Time */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <label className="admin-field">
                    <span className="admin-label">शुद्धता % (Accuracy)</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={editForm.accuracy}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, accuracy: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">समय मिनट (Min)</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.timeTakenMinutes}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, timeTakenMinutes: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                  <label className="admin-field">
                    <span className="admin-label">समय सेकंड (Sec)</span>
                    <input
                      type="number"
                      min="0"
                      max="59"
                      value={editForm.timeTakenSeconds}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, timeTakenSeconds: e.target.value }))}
                      className="admin-input"
                    />
                  </label>
                </div>
              </div>

              {/* Modal Actions */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 10,
                  marginTop: 20,
                  paddingTop: 14,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <button
                  type="button"
                  className="admin-pill-link"
                  onClick={() => setEditingAttempt(null)}
                  disabled={savingAttempt}
                >
                  रद्द करें (Cancel)
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary"
                  disabled={savingAttempt}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  {savingAttempt ? (
                    <>
                      <RefreshCw size={14} className="admin-spin" />
                      <span>सहेजा जा रहा है…</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} />
                      <span>बदलाव सहेजें (Save)</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* 4. Quiz Filter Chips Management Modal */}
      {showChipsModal ? (
        <div
          className="admin-modal-backdrop"
          onClick={() => !chipSaving && setShowChipsModal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="admin-modal-card"
            style={{ width: 'min(760px, 95%)', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
                paddingBottom: 12,
                borderBottom: '1px solid var(--border)',
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <SlidersHorizontal size={18} style={{ color: 'var(--primary, #3b82f6)' }} />
                  <span>Quiz Filter Chips Editor (फ़िल्टर चिप्स संपादित करें)</span>
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted, #64748b)' }}>
                  क्विज़ मेनू व वेबसाइट के मुख्य क्विज़ पेज पर दिखने वाले फ़िल्टर चिप्स को यहाँ से जोड़ें, एडिट करें या पुनर्व्यवस्थित करें।
                </p>
              </div>
              <button
                type="button"
                className="cms-icon-btn"
                onClick={() => !chipSaving && setShowChipsModal(false)}
                title="बंद करें"
                disabled={chipSaving}
              >
                <X size={18} />
              </button>
            </div>

            {/* Feedback notification */}
            {chipFeedback ? (
              <div
                style={{
                  margin: '0 0 16px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: chipFeedback.startsWith('✅')
                    ? 'rgba(34, 197, 94, 0.12)'
                    : 'rgba(239, 68, 68, 0.12)',
                  color: chipFeedback.startsWith('✅') ? '#16a34a' : '#dc2626',
                  border: `1px solid ${
                    chipFeedback.startsWith('✅') ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'
                  }`,
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{chipFeedback}</span>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
                  onClick={() => setChipFeedback('')}
                >
                  <X size={14} />
                </button>
              </div>
            ) : null}

            {/* Add / Edit Chip Sub-Form */}
            {editingChip ? (
              <form
                onSubmit={handleSaveChip}
                style={{
                  background: 'var(--bg-muted, #f8fafc)',
                  padding: 16,
                  borderRadius: 10,
                  border: '1.5px solid var(--border)',
                  marginBottom: 20,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-heading)' }}>
                    {editingChip.isNew ? '➕ नया फ़िल्टर चिप जोड़ें' : `✏️ चिप संपादित करें: "${editingChip.labelHi || editingChip.id}"`}
                  </h4>
                  <button
                    type="button"
                    className="cms-btn-secondary"
                    style={{ padding: '3px 10px', fontSize: '0.8rem' }}
                    onClick={() => setEditingChip(null)}
                  >
                    रद्द करें (Cancel)
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>
                      हिंदी नाम (Label Hi) *
                    </label>
                    <input
                      type="text"
                      className="cms-input"
                      required
                      value={chipDraft.labelHi}
                      onChange={(e) => setChipDraft((p) => ({ ...p, labelHi: e.target.value }))}
                      placeholder="उदा. इतिहास / विज्ञान / संविधान"
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>
                      अंग्रेज़ी नाम (Label En) *
                    </label>
                    <input
                      type="text"
                      className="cms-input"
                      required
                      value={chipDraft.labelEn}
                      onChange={(e) => {
                        const val = e.target.value
                        setChipDraft((p) => ({
                          ...p,
                          labelEn: val,
                          id: editingChip.isNew && !p.idEdited ? slugify(val, 'chip') : p.id,
                        }))
                      }}
                      placeholder="उदा. History / Science / Polity"
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>
                      फ़िल्टर ID / Slug * {editingChip.id === 'all' ? '(locked)' : ''}
                    </label>
                    <input
                      type="text"
                      className="cms-input"
                      required
                      disabled={editingChip.id === 'all'}
                      value={chipDraft.id}
                      onChange={(e) =>
                        setChipDraft((p) => ({
                          ...p,
                          id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                          idEdited: true,
                        }))
                      }
                      placeholder="उदा. history / science"
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>
                      कलर टोन (Color Tone)
                    </label>
                    <select
                      className="cms-input"
                      value={chipDraft.tone}
                      onChange={(e) => setChipDraft((p) => ({ ...p, tone: e.target.value }))}
                    >
                      {CHIP_TONE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>
                    मैचिंग कीवर्ड (Matching Keywords - कॉमा से अलग करें)
                  </label>
                  <input
                    type="text"
                    className="cms-input"
                    value={chipDraft.keywords}
                    onChange={(e) => setChipDraft((p) => ({ ...p, keywords: e.target.value }))}
                    placeholder="उदा. history, इतिहास, hist, मध्यकालीन"
                  />
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted, #64748b)', marginTop: 3, display: 'block' }}>
                    💡 जिन क्विज़ के शीर्षक, श्रेणी या विवरण में ये कीवर्ड्स होंगे, वे इस फ़िल्टर पर क्लिक करने पर दिखेंगे। (खाली रखने पर शीर्षक/आईडी से मैच होगा)
                  </span>
                </div>

                {/* Preview Box */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', marginBottom: 14 }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>चिप प्रीव्यू:</span>
                  <span className={`quiz-chip-btn quiz-chip--${chipDraft.tone || 'amber'}`}>
                    {chipDraft.labelHi || 'लेबल (हिंदी)'} ({chipDraft.labelEn || 'Label En'})
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="btn-primary" disabled={chipSaving} style={{ padding: '8px 18px' }}>
                    <Save size={15} />
                    <span>{chipSaving ? 'सुरक्षित हो रहा है…' : '✓ चिप सुरक्षित करें (Save Chip)'}</span>
                  </button>
                  <button
                    type="button"
                    className="cms-btn-secondary"
                    disabled={chipSaving}
                    onClick={() => setEditingChip(null)}
                  >
                    रद्द करें
                  </button>
                </div>
              </form>
            ) : null}

            {/* Top Toolbar inside Modal */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                कुल {filterChips.length} फ़िल्टर चिप्स
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {!editingChip ? (
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ padding: '6px 14px', fontSize: '0.84rem' }}
                    onClick={handleStartAddChip}
                  >
                    <Plus size={15} />
                    <span>+ नया चिप जोड़ें (Add Chip)</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cms-btn-secondary"
                  style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                  onClick={handleResetChips}
                  title="डिफ़ॉल्ट चिप्स पर रीसेट करें"
                  disabled={chipSaving}
                >
                  <RotateCcw size={14} />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>

            {/* Chips List Table / Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filterChips.map((chip, idx) => {
                const count = quizFilterCounts[chip.id] ?? 0
                const isSelected = editingChip && !editingChip.isNew && editingChip.id === chip.id
                return (
                  <div
                    key={chip.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: isSelected ? '2px solid var(--primary, #3b82f6)' : '1px solid var(--border)',
                      background: isSelected ? 'rgba(59, 130, 246, 0.05)' : 'var(--surface)',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    {/* Left: Preview & Details */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', width: 22 }}>
                        {idx + 1}.
                      </span>
                      <span className={`quiz-chip-btn quiz-chip--${chip.tone || 'amber'}`} style={{ cursor: 'default' }}>
                        {chip.labelHi} ({chip.labelEn}) {count > 0 ? `(${count})` : ''}
                      </span>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <div><strong>ID:</strong> <code>{chip.id}</code></div>
                        {chip.keywords ? (
                          <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
                            <strong>Keywords:</strong> {chip.keywords}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {/* Reorder Up */}
                      <button
                        type="button"
                        className="cms-icon-btn"
                        disabled={idx === 0 || chipSaving}
                        onClick={() => handleMoveChip(idx, -1)}
                        title="ऊपर ले जाएं (Move Up)"
                        style={{ padding: 6, opacity: idx === 0 ? 0.35 : 1 }}
                      >
                        <ArrowUp size={14} />
                      </button>

                      {/* Reorder Down */}
                      <button
                        type="button"
                        className="cms-icon-btn"
                        disabled={idx === filterChips.length - 1 || chipSaving}
                        onClick={() => handleMoveChip(idx, 1)}
                        title="नीचे ले जाएं (Move Down)"
                        style={{ padding: 6, opacity: idx === filterChips.length - 1 ? 0.35 : 1 }}
                      >
                        <ArrowDown size={14} />
                      </button>

                      {/* Edit Button */}
                      <button
                        type="button"
                        className="cms-icon-btn"
                        onClick={() => handleStartEditChip(chip)}
                        title="संपादित करें (Edit)"
                        style={{ padding: 6, color: 'var(--primary, #3b82f6)' }}
                      >
                        <Edit3 size={15} />
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        className="cms-icon-btn"
                        disabled={chip.id === 'all' || chipSaving}
                        onClick={() => handleDeleteChip(chip.id)}
                        title={chip.id === 'all' ? "डिफ़ॉल्ट 'सभी' चिप हटाया नहीं जा सकता" : "हटाएं (Delete)"}
                        style={{ padding: 6, color: '#ef4444', opacity: chip.id === 'all' ? 0.35 : 1 }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Modal Bottom Footer */}
            <div
              style={{
                marginTop: 20,
                paddingTop: 14,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '8px 24px' }}
                onClick={() => setShowChipsModal(false)}
              >
                पूर्ण / बंद करें (Done)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {runnerQuiz ? (
        <QuizRunnerModal quiz={runnerQuiz} onClose={() => setRunnerQuiz(null)} />
      ) : null}
    </div>
  )
}
