import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, ClipboardCheck, FileText, Share2 } from 'lucide-react'
import Icon from './Icon.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
const PostCommentsSection = lazy(() => import('./PostCommentsSection.jsx'))
const UniversalPostRenderer = lazy(() => import('./UniversalPostRenderer.jsx'))
const ExamDatesPage = lazy(() => import('./ExamDatesPage.jsx'))
const ExamNewsFeedPage = lazy(() => import('./ExamNewsFeedPage.jsx'))
const InteractiveInfoCard = lazy(() => import('./InteractiveInfoCard.jsx'))
const SwHtmlViewerModal = lazy(() => import('./SwHtmlViewerModal.jsx'))
import PageMenuBar from './PageMenuBar.jsx'

const QuizRunnerModal = lazy(() => import('./QuizRunnerModal.jsx'))
const QuizLeaderboardModal = lazy(() => import('./QuizLeaderboardModal.jsx'))
const DocumentViewerModal = lazy(() => import('./DocumentViewerModal.jsx'))
const BookmarkedQuizModal = lazy(() => import('./BookmarkedQuizModal.jsx'))
import { useAuth } from '../context/AuthContext.jsx'
import { PAUSE_GLOBAL_LEADERBOARD } from '../config/featureFlags.js'
import { trackAnalyticsEvent } from '../services/analyticsService.js'
import { getPublishedPostBySlugOrId, loadExternalPageMenus } from '../services/cmsService.js'
import {
  BOOKMARK_CHANGED_EVENT,
  claimStudentCode,
  DOWNLOADS_CHANGED_EVENT,
  getEffectiveBookmarks,
  getEffectiveDownloads,
  recordBookmarkedQuestionCorrectAttempt,
  invalidateLeaderboardCache,
  isStudentCodeTaken,
  listLeaderboardEntries,
  listUserQuizResults,
  lookupStudentNameById,
  lookupStudentRecordById,
  readLocalGuestProfile,
  recordGlobalLeaderboardEntry,
  recordUserDownload,
  resolveQuestionBookmarks,
  saveGuestProfileByCode,
  syncBookmarksForStudentCode,
  syncDownloadsForStudentCode,
  syncGuestProfileForStudentCode,
  toggleUserBookmark,
  updateStudentProfile,
} from '../services/studentService.js'
import {
  DEFAULT_PRACTICE_FILTER_CHIPS,
  DEFAULT_QUIZ_FILTER_CHIPS,
  getQuizSubChips,
  listQuizQuestions,
  matchesQuizCategory,
  subscribeQuizFilterChips,
} from '../services/eduService.js'
import { isStudentView, navigateToPath, resolveInternalPath } from '../routes.js'
import { idbGet } from '../utils/idbCache.js'
import { toMillis } from '../utils/slugify.js'
import { getOrCreateStudentCode, getStoredStudentCode, getStoredStudentName, saveStudentCode, saveStudentName } from '../utils/studentCode.js'
import { adjustNarrowFloatedImages, extractHeadingsAndInjectIds, formatExplanationText, renderMathInHtml } from '../utils/renderMathHtml.js'
import { hasMeaningfulHtml } from '../utils/swEffects.js'
import { clearSwDocParam, getEnclosingContainerTitle, handleTemplateCardClick, restoreSwDocPopupFromUrl } from '../utils/templateActionHandler.js'
import {
  copyPostShareLinkToClipboard,
  formatPostShareBreadcrumbs,
  getCachedPostContainerTitle,
  getCachedPostShareTitleLine,
  getPublishedPageContainerEntries,
  warmPostShareContextIndex,
} from '../utils/postShareContext.js'

function stripSummaryOneLinerPrefix(rawTitle) {
  const text = String(rawTitle || '').trim()
  if (!text) return ''
  const stripped = text
    .replace(/^(?:सारांश|वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner|summary)\s*(?:[-–—:|/]+|\s+)\s*/i, '')
    .trim()
  return stripped || text
}

function useHydratedPageMenus(rawPage) {
  const [extMenus, setExtMenus] = useState(null)
  const [loadingMenus, setLoadingMenus] = useState(false)
  const needsExternal = Boolean(
    rawPage?.id &&
      rawPage?.pageMenusExternal === 'rtdb' &&
      (!Array.isArray(rawPage.pageMenus) || rawPage.pageMenus.length === 0),
  )

  useEffect(() => {
    if (!needsExternal) {
      setExtMenus(null)
      setLoadingMenus(false)
      return undefined
    }
    let cancelled = false
    let hasCached = false
    setLoadingMenus(true)
    void idbGet(`swadhyay_page_menus_${rawPage.id}`).then((rec) => {
      if (!cancelled && rec && Array.isArray(rec.menus) && rec.menus.length > 0) {
        hasCached = true
        setExtMenus((prev) => (prev && prev.length > 0 ? prev : rec.menus))
        setLoadingMenus(false)
      }
    })
    loadExternalPageMenus(rawPage.id)
      .then((menus) => {
        if (!cancelled) setExtMenus(Array.isArray(menus) ? menus : [])
      })
      .catch(() => {
        if (!cancelled && !hasCached) setExtMenus([])
      })
      .finally(() => {
        if (!cancelled) setLoadingMenus(false)
      })
    return () => {
      cancelled = true
    }
  }, [needsExternal, rawPage?.id])

  const hydratedPage = useMemo(
    () => (rawPage && extMenus !== null ? { ...rawPage, pageMenus: extMenus } : rawPage),
    [rawPage, extMenus],
  )
  return { page: hydratedPage, loadingMenus }
}

function TocJumpPills({ headings }) {
  if (!Array.isArray(headings) || headings.length < 2) return null
  return (
    <nav className="sw-toc-bar" aria-label="सेक्शन नेविगेशन (Table of Contents)">
      <span className="sw-toc-label">📑 सेक्शन:</span>
      <div className="sw-toc-pills">
        {headings.map((h) => (
          <button
            key={h.id}
            type="button"
            className={`sw-toc-pill${h.level === 'h3' ? ' is-h3' : ''}`}
            onClick={() => {
              const target = document.getElementById(h.id)
              if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
          >
            {h.text}
          </button>
        ))}
      </div>
    </nav>
  )
}
import { decodeUtf8B64 } from '../utils/swCodec.js'
import { translatePostToEnglish } from '../utils/translateHtml.js'
import { useArticleReader } from '../utils/useArticleReader.jsx'
import { usePinchZoom } from '../utils/usePinchZoom.js'
import { enterFullscreenHideBars } from '../utils/fullscreen.js'
import { isAndroid, isIOS } from '../utils/browserDetection.js'
import { formatDate, formatCategoryLabel } from '../utils/slugify.js'
import {
  categoryIcon,
  categoryTone,
} from '../data/catalog.js'

function resolveBookmarkItemType(item, publishedQuizzes = []) {
  const explicit = String(item?.itemType || '').trim().toLowerCase()
  if (explicit === 'practice' || explicit === 'ncert' || explicit === 'quiz') {
    return explicit
  }
  const itemQuizId = String(item?.quizId || '').trim()
  if (itemQuizId && Array.isArray(publishedQuizzes)) {
    const matchedQuiz = publishedQuizzes.find((q) => q && q.id === itemQuizId)
    const quizType = String(matchedQuiz?.itemType || '').trim().toLowerCase()
    if (quizType === 'practice' || quizType === 'ncert' || quizType === 'quiz') {
      return quizType
    }
  }
  const pathStr = String(item?.path || '').toLowerCase()
  if (pathStr.startsWith('/practice')) return 'practice'
  if (pathStr.startsWith('/ncert')) return 'ncert'
  return 'quiz'
}

function resolveBookmarkQuestion(item, publishedQuizzes = []) {
  if (item.type !== 'question') return item

  const resolvedItemType = resolveBookmarkItemType(item, publishedQuizzes)

  // If already has non-empty options array, return with resolved itemType
  if (Array.isArray(item.options) && item.options.length >= 2 && item.options.some((o) => o && String(o).trim())) {
    return { ...item, itemType: resolvedItemType }
  }

  const rawQId = String(item.id || '').replace(/^q_/, '')
  const titleText = String(item.title || item.questionText || '').trim().toLowerCase()
  const itemQuizId = String(item.quizId || '').trim()

  for (const quiz of publishedQuizzes) {
    if (!Array.isArray(quiz.questions)) continue
    if (itemQuizId && quiz.id && quiz.id !== itemQuizId) continue
    const found = quiz.questions.find((q) => {
      const qText = String(q.questionText || q.question || '').trim().toLowerCase()
      if (titleText && qText === titleText) return true
      if (rawQId && !rawQId.startsWith('embedded_') && !rawQId.startsWith('inline_') && String(q.id) === rawQId) {
        return true
      }
      return false
    })
    if (found) {
      return {
        ...item,
        itemType: resolvedItemType,
        questionText: found.questionText || found.question || item.title || '',
        options: Array.isArray(found.options) ? found.options : [],
        correctOption: Number(found.correctOption ?? 0),
        explanation: found.explanation || item.explanation || '',
        quizTitle: item.quizTitle || quiz.title || '',
      }
    }
  }

  return item
}

function isSectionSlugMatch(slug, view) {
  const s = String(slug || '').trim().toLowerCase()
  const v = String(view || '').trim().toLowerCase()
  if (!s || !v) return false
  if (s === v) return true
  if ((v === 'kvs' || v === 'kvs-nvs') && (s === 'kvs-nvs' || s === 'kvs_nvs' || s === 'kvs' || s === 'nvs' || s === 'post-kvs-nvs')) return true
  if (v === 'emrs' && (s === 'emrs' || s === 'emrs-portal' || s === 'emrs_portal')) return true
  if (v === 'upessc' && (s === 'upessc' || s === 'upessc-desk')) return true
  return false
}

function postMatchesCategory(post, category) {
  if (!post || !category) return false
  const target = String(category).trim().toLowerCase()
  const targetSlug = target.replace(/[\s_]+/g, '-')

  // Check post slug directly
  const postSlug = String(post.slug || post.id || '').trim().toLowerCase()
  if (isSectionSlugMatch(postSlug, target)) return true

  // Check all category strings & tags
  const rawCats = [
    ...(Array.isArray(post.categories) ? post.categories : []),
    post.category,
    ...(Array.isArray(post.tags) ? post.tags : []),
  ].filter(Boolean)

  const cats = rawCats.map((c) => String(c).trim().toLowerCase())

  if (target === 'kvs' || target === 'kvs-nvs') {
    return (
      cats.some(
        (c) =>
          c === 'kvs' ||
          c === 'nvs' ||
          c === 'kvs-nvs' ||
          c === 'kvs/nvs' ||
          c === 'kvs & nvs' ||
          c === 'केवीएस' ||
          c === 'एनवीएस' ||
          c === 'केवीएस-एनवीएस' ||
          c.includes('kvs') ||
          c.includes('nvs')
      ) ||
      String(post.title || '').toLowerCase().includes('kvs') ||
      String(post.title || '').toLowerCase().includes('nvs')
    )
  }

  if (target === 'emrs') {
    return (
      cats.some(
        (c) =>
          c === 'emrs' ||
          c === 'ईएमआरएस' ||
          c.includes('emrs')
      ) ||
      String(post.title || '').toLowerCase().includes('emrs')
    )
  }

  if (target === 'upessc') {
    return (
      cats.some(
        (c) =>
          c === 'upessc' ||
          c === 'यूपीईएसएससी' ||
          c.includes('upessc')
      ) ||
      String(post.title || '').toLowerCase().includes('upessc')
    )
  }

  return cats.some(
    (c) =>
      c === target ||
      c === targetSlug ||
      c === target.replace(/-/g, ' ') ||
      c.replace(/[\s_]+/g, '-') === targetSlug
  )
}

function isProtectedSection(_v) {
  // General exam and subject sections are open to all students
  return false
}

function isPostProtected(post) {
  if (!post) return false
  if (post.requiresAuth || post.requiresLogin) return true
  if (post.visibility === 'private' || post.visibility === 'members' || post.access === 'members') return true
  return false
}

function isPageProtected(page) {
  if (!page) return false
  if (page.requiresAuth || page.requiresLogin) return true
  if (page.visibility === 'private' || page.visibility === 'members' || page.access === 'members') return true
  return false
}

const POST_RAINBOW_THEMES = [
  // 1. लाल (Red)
  {
    bg: 'linear-gradient(135deg, #ef4444 0%, #dc2626 50%, #b91c1c 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#b91c1c',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(220, 38, 38, 0.38)',
  },
  // 2. नारंगी (Orange)
  {
    bg: 'linear-gradient(135deg, #f97316 0%, #ea580c 50%, #c2410c 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#c2410c',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(234, 88, 12, 0.38)',
  },
  // 3. पीला (Yellow) - deep text contrast
  {
    bg: 'linear-gradient(135deg, #fde047 0%, #eab308 55%, #ca8a04 100%)',
    text: '#1e1b4b',
    desc: '#282452',
    iconBg: 'rgba(30, 27, 75, 0.12)',
    iconColor: '#1e1b4b',
    iconBorder: 'rgba(30, 27, 75, 0.25)',
    badgeBg: 'rgba(30, 27, 75, 0.12)',
    badgeBorder: 'rgba(30, 27, 75, 0.25)',
    divider: 'rgba(30, 27, 75, 0.18)',
    btnBg: '#1e1b4b',
    btnText: '#fef08a',
    border: 'rgba(202, 138, 4, 0.40)',
    shadow: '0 6px 20px -3px rgba(202, 138, 4, 0.38)',
  },
  // 4. हरा (Green)
  {
    bg: 'linear-gradient(135deg, #10b981 0%, #059669 50%, #047857 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#047857',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(5, 150, 105, 0.38)',
  },
  // 5. नीला (Blue)
  {
    bg: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 50%, #1d4ed8 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#1d4ed8',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(37, 99, 235, 0.38)',
  },
  // 6. जामुनी (Indigo)
  {
    bg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 50%, #3730a3 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#3730a3',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(79, 70, 229, 0.38)',
  },
  // 7. बैंगनी (Violet)
  {
    bg: 'linear-gradient(135deg, #a855f7 0%, #8b5cf6 50%, #6d28d9 100%)',
    text: '#ffffff',
    desc: 'rgba(255, 255, 255, 0.94)',
    iconBg: 'rgba(255, 255, 255, 0.22)',
    iconColor: '#ffffff',
    iconBorder: 'rgba(255, 255, 255, 0.35)',
    badgeBg: 'rgba(255, 255, 255, 0.22)',
    badgeBorder: 'rgba(255, 255, 255, 0.35)',
    divider: 'rgba(255, 255, 255, 0.20)',
    btnBg: '#ffffff',
    btnText: '#6d28d9',
    border: 'rgba(255, 255, 255, 0.25)',
    shadow: '0 6px 20px -3px rgba(139, 92, 246, 0.38)',
  },
]

function getPostExcerpt(post) {
  if (post.shortDescription && post.shortDescription.trim()) {
    return post.shortDescription.trim()
  }
  if (post.content) {
    const text = post.content
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) {
      return text.length > 140 ? text.slice(0, 140) + '...' : text
    }
  }
  return 'विस्तार से अध्ययन करने और संपूर्ण विवरण देखने के लिए यहाँ क्लिक करें...'
}

const LIST_PAGE_SIZE = 18

function PostCardsGrid({ posts, publishedPages = [], lang = 'hi', onOpenPath, onOpenQuizItem }) {
  const [visibleLimit, setVisibleLimit] = useState(LIST_PAGE_SIZE)
  const [copiedPostId, setCopiedPostId] = useState('')
  const [nowMs] = useState(() => Date.now())
  const copiedTimerRef = useRef(null)
  const firstPostId = posts?.[0]?.id || ''
  useEffect(() => {
    setVisibleLimit(LIST_PAGE_SIZE)
  }, [posts?.length, firstPostId])
  useEffect(() => () => {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
  }, [])
  useEffect(() => {
    if (!Array.isArray(publishedPages) || publishedPages.length === 0) return undefined
    let idleId = 0
    let timerId = 0
    const runWarm = () => {
      void warmPostShareContextIndex(publishedPages, lang)
    }
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(runWarm, { timeout: 1500 })
    } else {
      timerId = window.setTimeout(runWarm, 600)
    }
    return () => {
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId)
      if (timerId) clearTimeout(timerId)
    }
  }, [publishedPages, lang])

  const openPostCard = (post) => {
    if (!post) return
    if (post.popupHtml) {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-html-popup', {
          detail: {
            id: post.id,
            title: post.popupTitle || post.title,
            html: post.popupHtml,
            isOneLiner: post.contentKind === 'oneliner',
            sharePath: post.targetPath || '',
            shareTitleLine:
              formatPostShareBreadcrumbs([post.locationLabel, post.title]) ||
              String(post.title || '').trim(),
          },
        }),
      )
      return
    }
    if (post.pdfUrl) {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-pdf', {
          detail: {
            title: post.title,
            url: post.pdfUrl,
            fileName: post.fileName || '',
          },
        }),
      )
      return
    }
    if (post.contentKind === 'quiz' && typeof onOpenQuizItem === 'function') {
      onOpenQuizItem(post)
      return
    }
    if (post.isExternalUrl && post.targetPath) {
      window.open(post.targetPath, '_blank', 'noopener,noreferrer')
      return
    }
    onOpenPath(post.targetPath || `/post/${post.slug}`)
  }

  const handleCopyPostLink = (e, post) => {
    e.stopPropagation()
    e.preventDefault()
    if (!post) return
    const slugOrId = String(post.slug || post.id || '').trim()
    const id = String(post.id || slugOrId)
    const shareTitleLine = post.targetPath
      ? formatPostShareBreadcrumbs([post.locationLabel, post.title]) || String(post.title || '').trim()
      : getCachedPostShareTitleLine(post) || String(post.title || '').trim()
    void copyPostShareLinkToClipboard({
      post,
      shareTitleLine,
      onCopied: () => {
        setCopiedPostId(id)
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
        copiedTimerRef.current = setTimeout(() => setCopiedPostId(''), 1800)
      },
    })
  }

  if (!posts?.length) return null
  const shownPosts = posts.length > visibleLimit ? posts.slice(0, visibleLimit) : posts
  const remainingCount = posts.length - shownPosts.length

  return (
    <>
      <div className="post-card-grid">
        {shownPosts.map((post, idx) => {
        const theme = POST_RAINBOW_THEMES[idx % POST_RAINBOW_THEMES.length]
        const primaryCat = Array.isArray(post.categories) ? post.categories[0] : post.category
        const iconName = post.icon || categoryIcon[primaryCat] || 'file'
        const description = getPostExcerpt(post)
        const postKey = String(post.id || post.slug || idx)
        const isCopied = copiedPostId === postKey
        const itemTs =
          Number(post.ts) ||
          toMillis(post.publishedAt) ||
          toMillis(post.updatedAt) ||
          toMillis(post.createdAt) ||
          0
        const isFresh = itemTs > 0 && nowMs - itemTs < 48 * 3600 * 1000
        const kindBadge =
          post.kindLabel ||
          (post.isPageContainer ? '' : lang === 'en' ? 'Article' : 'लेख')

        return (
          <div
            key={post.id || postKey}
            role="button"
            tabIndex={0}
            className="post-card-rainbow"
            onClick={() => openPostCard(post)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                openPostCard(post)
              }
            }}
            style={{
              background: theme.bg,
              color: theme.text,
              borderColor: theme.border,
              boxShadow: theme.shadow,
            }}
          >
            {/* Header: Icon, Title, and Top-Right Share Button */}
            <div className="post-card-rainbow-header">
              <span
                className="post-card-rainbow-icon"
                style={{
                  background: theme.iconBg,
                  color: theme.iconColor,
                  borderColor: theme.iconBorder,
                }}
              >
                <Icon name={iconName} size={14} />
              </span>
              <span
                className="post-card-rainbow-title"
                style={{ color: theme.text }}
              >
                {post.title}
              </span>
              <button
                type="button"
                className={`post-card-rainbow-share-btn${isCopied ? ' is-copied' : ''}`}
                onClick={(e) => handleCopyPostLink(e, post)}
                onKeyDown={(e) => e.stopPropagation()}
                title="पोस्ट लिंक कॉपी करें"
                aria-label={`${post.title || 'Post'} का लिंक कॉपी करें`}
                style={{
                  background: theme.iconBg,
                  color: theme.iconColor,
                  borderColor: theme.iconBorder,
                }}
              >
                {isCopied ? <Check size={13} strokeWidth={2.6} /> : <Share2 size={13} strokeWidth={2.2} />}
              </button>
            </div>

            {/* Description space (strictly 2 lines) */}
            <span
              className="post-card-rainbow-desc"
              style={{
                color: theme.desc,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {description}
            </span>

            {/* Footer row: Kind Badge, Location & Date */}
            {(kindBadge || post.locationLabel || (post.showDate !== false && (post.publishedAt || post.updatedAt))) ? (
              <div
                className="post-card-rainbow-footer"
                style={{ borderTopColor: theme.divider }}
              >
                <div className="post-card-rainbow-meta">
                  {kindBadge ? (
                    <span
                      className="post-card-rainbow-badge"
                      style={{
                        background: theme.badgeBg,
                        borderColor: theme.badgeBorder,
                        color: theme.text,
                      }}
                    >
                      {kindBadge}
                    </span>
                  ) : null}
                  {isFresh ? (
                    <span
                      className="post-card-rainbow-new-pill"
                      style={{
                        background: theme.btnBg,
                        color: theme.btnText,
                      }}
                    >
                      {lang === 'en' ? 'NEW' : 'नया'}
                    </span>
                  ) : null}
                  {post.showDate !== false && (post.publishedAt || post.updatedAt) ? (
                    <span
                      className="post-card-rainbow-date"
                      style={{ color: theme.desc }}
                    >
                      {formatDate(post.publishedAt || post.updatedAt)}
                    </span>
                  ) : null}
                  {post.locationLabel ? (
                    <span
                      className="post-card-rainbow-loc"
                      style={{ color: theme.desc }}
                      title={post.locationLabel}
                    >
                      · {post.locationLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
      </div>
      {remainingCount > 0 ? (
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn-show-all-posts"
            onClick={() => setVisibleLimit((prev) => prev + LIST_PAGE_SIZE)}
            style={{
              padding: '8px 20px',
              borderRadius: 999,
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--surface, #ffffff)',
              color: 'var(--text, #0f172a)',
            }}
          >
            और पोस्ट दिखाएं ({remainingCount} शेष)
          </button>
        </div>
      ) : null}
    </>
  )
}

const RAINBOW_COLORS = [
  { bg: '#dc2626', text: '#ffffff', accent: '#dc2626', lightBg: '#fef2f2', lightText: '#b91c1c' }, // 1. लाल
  { bg: '#ea580c', text: '#ffffff', accent: '#ea580c', lightBg: '#fff7ed', lightText: '#c2410c' }, // 2. नारंगी
  { bg: '#eab308', text: '#1e1b4b', accent: '#ca8a04', lightBg: '#fefce8', lightText: '#a16207' }, // 3. पीला (dark text for contrast)
  { bg: '#16a34a', text: '#ffffff', accent: '#16a34a', lightBg: '#f0fdf4', lightText: '#15803d' }, // 4. हरा
  { bg: '#2563eb', text: '#ffffff', accent: '#2563eb', lightBg: '#eff6ff', lightText: '#1d4ed8' }, // 5. नीला
  { bg: '#4f46e5', text: '#ffffff', accent: '#4f46e5', lightBg: '#eef2ff', lightText: '#4338ca' }, // 6. जामुनी
  { bg: '#7c3aed', text: '#ffffff', accent: '#7c3aed', lightBg: '#f5f3ff', lightText: '#6d28d9' }, // 7. बैंगनी
]

export function getQuizShareUrl(quiz) {
  if (!quiz) return window.location.href
  const identifier = quiz.id || encodeURIComponent(quiz.slug || '')
  const itemType = String(quiz.itemType || '').toLowerCase()
  const routePrefix = itemType === 'practice' ? 'practice' : itemType === 'ncert' ? 'ncert' : 'quiz'
  return `${window.location.origin}/${routePrefix}/${identifier}`
}

function getQuizAttemptCounts(quizResults = []) {
  const byQuizId = new Map()
  const byQuizTitle = new Map()
  const seenKeys = new Set()

  for (const r of Array.isArray(quizResults) ? quizResults : []) {
    if (!r || typeof r !== 'object') continue
    const qId = String(r.quizId || '').trim()
    const qTitle = String(r.quizTitle || '').trim().toLowerCase()
    const tsKey = r.date
      ? String(r.date)
      : String(Math.round(toMillis(r.submittedAt || r.createdAt) / 2000))
    const dedupKey = `${qId || qTitle}::${tsKey}`
    if (seenKeys.has(dedupKey)) continue
    seenKeys.add(dedupKey)

    if (qId) {
      byQuizId.set(qId, (byQuizId.get(qId) || 0) + 1)
    } else if (qTitle) {
      byQuizTitle.set(qTitle, (byQuizTitle.get(qTitle) || 0) + 1)
    }
  }

  return { byQuizId, byQuizTitle }
}

function getQuizBookmarkedQuestions(quiz, questionBookmarks = []) {
  if (!quiz || !Array.isArray(questionBookmarks) || questionBookmarks.length === 0) return []
  const targetId = String(quiz.id || '').trim()
  const targetSlug = String(quiz.slug || '').trim()
  const targetTitle = String(quiz.title || '').trim().toLowerCase()
  return questionBookmarks.filter((b) => {
    const bQuizId = String(b.quizId || '').trim()
    if (bQuizId && targetId && bQuizId === targetId) return true
    if (bQuizId && targetSlug && bQuizId === targetSlug) return true
    const bQuizTitle = String(b.quizTitle || '').trim().toLowerCase()
    if (!bQuizId && bQuizTitle && targetTitle && bQuizTitle === targetTitle) return true
    return false
  })
}

function QuizCardsGrid({
  quizzes,
  quizResults = [],
  questionBookmarks = [],
  onStartQuiz,
  onStartBookmarkedQuiz,
  onShareQuiz,
  onViewLeaderboard,
  showOneLiner = true,
  isPracticePage = false,
  siteSettings = null,
}) {
  const [pdfLoadingKey, setPdfLoadingKey] = useState('')
  const [visibleLimit, setVisibleLimit] = useState(LIST_PAGE_SIZE)

  const handleDownloadPdf = async (quiz, solved) => {
    if (!quiz || pdfLoadingKey) return
    const key = `${quiz.id || quiz.title}_${solved ? 'solved' : 'unsolved'}`
    setPdfLoadingKey(key)
    try {
      let questions =
        Array.isArray(quiz.questions) && quiz.questions.length > 0 ? quiz.questions : []
      if (questions.length === 0 && quiz.id) {
        questions = await listQuizQuestions(
          quiz.id,
          quiz.collectionId || quiz.legacyCollectionName || '',
          'quizzes',
        )
      }
      const { downloadPracticeQuizPdf } = await import('../utils/practicePdfGenerator.js')
      await downloadPracticeQuizPdf({
        quiz,
        questions,
        solved,
        siteSettings,
      })
    } catch (err) {
      console.error('[PracticePDF] Failed to generate PDF:', err)
      window.alert(err?.message || 'PDF डाउनलोड करने में त्रुटि हुई। कृपया पुनः प्रयास करें।')
    } finally {
      setPdfLoadingKey('')
    }
  }
  const safeQuizzes = (Array.isArray(quizzes) ? quizzes : []).filter((q) => q && typeof q === 'object')
  const firstQuizId = safeQuizzes[0]?.id || safeQuizzes[0]?.slug || ''
  useEffect(() => {
    setVisibleLimit(LIST_PAGE_SIZE)
  }, [safeQuizzes.length, firstQuizId])
  const attemptCounts = useMemo(() => getQuizAttemptCounts(quizResults), [quizResults])
  if (!safeQuizzes.length) return null
  const shownQuizzes = safeQuizzes.length > visibleLimit ? safeQuizzes.slice(0, visibleLimit) : safeQuizzes
  const remainingQuizzes = safeQuizzes.length - shownQuizzes.length

  return (
    <>
      <div className="quiz-cards-grid-2col">
        {shownQuizzes.map((quiz, idx) => {
        const color = RAINBOW_COLORS[idx % RAINBOW_COLORS.length]
        const questionCount =
          quiz.totalQuestions ||
          quiz.questionsCount ||
          quiz.questionCount ||
          (Array.isArray(quiz.questions) ? quiz.questions.length : 30)
        const attemptCount =
          (quiz.id && attemptCounts.byQuizId.get(String(quiz.id).trim())) ||
          (quiz.slug && attemptCounts.byQuizId.get(String(quiz.slug).trim())) ||
          (quiz.title && attemptCounts.byQuizTitle.get(String(quiz.title).trim().toLowerCase())) ||
          0
        const tickCount = attemptCount >= 2 ? 2 : attemptCount === 1 ? 1 : 0
        const quizBookmarkedList = getQuizBookmarkedQuestions(quiz, questionBookmarks)
        const quizBookmarkedCount = quizBookmarkedList.length

        return (
          <div key={quiz.id || idx} className="quiz-card-item">
            {/* Line 1: Left = Title (+ attempt ticks), Right = Start Button */}
            <div className="quiz-card-title quiz-card-line-1" title={quiz.title}>
              <div className="quiz-card-title-main">
                <span className="quiz-card-title-text">{quiz.title}</span>
                {tickCount > 0 ? (
                  <span
                    className="quiz-attempt-check-box"
                    title={`आपने यह क्विज़ ${attemptCount} बार सबमिट की है`}
                    aria-label={`सबमिट की गई (${attemptCount} बार)`}
                  >
                    {Array.from({ length: tickCount }).map((_, tIdx) => (
                      <svg
                        key={tIdx}
                        className="quiz-attempt-check-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ))}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className="quiz-card-start-btn"
                onClick={() => onStartQuiz(quiz)}
                style={{
                  background: color.bg,
                  color: color.text,
                }}
              >
                <svg className="quiz-play-icon" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                <span>Start</span>
              </button>
            </div>

            {/* Line 2: Question Count, One Liner, Share */}
            <div className="quiz-card-line-2">
              <div
                className="quiz-card-stat-pill"
                style={{
                  '--qc-btn-accent': color.bg,
                  '--qc-btn-light-bg': color.lightBg,
                  '--qc-btn-light-text': color.lightText,
                }}
              >
                <span>कुल प्रश्न : {questionCount}</span>
              </div>

              {showOneLiner && quiz.showOneLiner !== false ? (
                <button
                  type="button"
                  className="quiz-card-oneliner-btn"
                  style={{
                    '--qc-btn-accent': color.bg,
                    '--qc-btn-light-bg': color.lightBg,
                    '--qc-btn-light-text': color.lightText,
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onStartQuiz(quiz, { oneLiner: true })
                  }}
                  title="इस क्विज़ के प्रश्न व उत्तर 1 लाइनर फॉर्म में पढ़ें"
                  aria-label="1 लाइनर"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                  </svg>
                  <span>1 लाइनर</span>
                </button>
              ) : null}

              <button
                type="button"
                className="quiz-card-share-btn"
                style={{
                  '--qc-btn-accent': color.bg,
                  '--qc-btn-light-bg': color.lightBg,
                  '--qc-btn-light-text': color.lightText,
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (onShareQuiz) {
                    onShareQuiz(quiz)
                  }
                }}
                title="क्विज़ लिंक शेयर करें / कॉपी करें"
                aria-label="क्विज़ लिंक शेयर करें"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
                <span>शेयर</span>
              </button>
            </div>

            {/* Line 3: Bookmarked Questions Quiz, Leaderboard */}
            <div className="quiz-card-line-3">
              <button
                type="button"
                className="quiz-card-bookmark-quiz-btn"
                style={{
                  '--qc-btn-accent': color.bg,
                  '--qc-btn-light-bg': color.lightBg,
                  '--qc-btn-light-text': color.lightText,
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (onStartBookmarkedQuiz) {
                    onStartBookmarkedQuiz(quiz, quizBookmarkedList)
                  }
                }}
                title="इस क्विज़ के बुकमार्क किए गए प्रश्नों की क्विज़ शुरू करें"
                aria-label="बुकमार्क्ड प्रश्नों की क्विज"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill={quizBookmarkedCount > 0 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                </svg>
                <span>
                  बुकमार्क्ड प्रश्नों की क्विज{quizBookmarkedCount > 0 ? ` (${quizBookmarkedCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                className="quiz-card-leaderboard-btn"
                style={{
                  '--qc-btn-accent': color.bg,
                  '--qc-btn-light-bg': color.lightBg,
                  '--qc-btn-light-text': color.lightText,
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (onViewLeaderboard) {
                    onViewLeaderboard(quiz)
                  }
                }}
                title="इस क्विज़ का लीडरबोर्ड देखें"
                aria-label="इस क्विज़ का लीडरबोर्ड देखें"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M7 2h4l1 5H8L7 2Z" fill="#ef4444" />
                  <path d="M17 2h-4l-1 5h4L17 2Z" fill="#2563eb" />
                  <circle cx="12" cy="14" r="7" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
                  <circle cx="12" cy="14" r="4.5" fill="#fde68a" />
                  <path d="M12 10.8l.95 1.95 2.15.31-1.55 1.51.37 2.13L12 15.69l-1.92 1.01.37-2.13-1.55-1.51 2.15-.31L12 10.8Z" fill="#d97706" />
                </svg>
                <span>लीडरबोर्ड</span>
              </button>
            </div>

            {(() => {
              if (!isPracticePage) return null
              const itemType = String(quiz.itemType || '').toLowerCase()
              const isPracticeItem = itemType === 'practice'
              const isNcertItem = itemType === 'ncert'
              const showUnsolvedPdfBtn = isPracticeItem
                ? siteSettings?.showPracticeUnsolvedPdf !== false
                : isNcertItem
                  ? siteSettings?.showNcertUnsolvedPdf !== false
                  : (siteSettings?.showQuizUnsolvedPdf ?? siteSettings?.showUnsolvedPdf) !== false
              const showSolvedPdfBtn = isPracticeItem
                ? siteSettings?.showPracticeSolvedPdf !== false
                : isNcertItem
                  ? siteSettings?.showNcertSolvedPdf !== false
                  : (siteSettings?.showQuizSolvedPdf ?? siteSettings?.showSolvedPdf) !== false
              if (!showUnsolvedPdfBtn && !showSolvedPdfBtn) return null
              return (
                <div className="quiz-card-pdf-row">
                  {showUnsolvedPdfBtn ? (
                    <button
                      type="button"
                      className="quiz-card-pdf-btn is-unsolved"
                      disabled={Boolean(pdfLoadingKey)}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDownloadPdf(quiz, false)
                      }}
                      title="बिना उत्तर वाली Practice PDF डाउनलोड करें"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      <span>
                        {pdfLoadingKey === `${quiz.id || quiz.title}_unsolved`
                          ? 'Downloading file ...'
                          : 'Download Unsolved PDF'}
                      </span>
                    </button>
                  ) : null}
                  {showSolvedPdfBtn ? (
                    <button
                      type="button"
                      className="quiz-card-pdf-btn is-solved"
                      disabled={Boolean(pdfLoadingKey)}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDownloadPdf(quiz, true)
                      }}
                      title="उत्तर एवं व्याख्या सहित Solved PDF डाउनलोड करें"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <polyline points="9 15 11 17 15 13" />
                      </svg>
                      <span>
                        {pdfLoadingKey === `${quiz.id || quiz.title}_solved`
                          ? 'Downloading file ...'
                          : 'Solved PDF'}
                      </span>
                    </button>
                  ) : null}
                </div>
              )
            })()}
          </div>
        )
      })}
      </div>
      {remainingQuizzes > 0 ? (
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn-show-all-posts"
            onClick={() => setVisibleLimit((prev) => prev + LIST_PAGE_SIZE)}
            style={{
              padding: '8px 20px',
              borderRadius: 999,
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: '1px solid var(--border, #cbd5e1)',
              background: 'var(--surface, #ffffff)',
              color: 'var(--text, #0f172a)',
            }}
          >
            और क्विज़ दिखाएं ({remainingQuizzes} शेष)
          </button>
        </div>
      ) : null}
    </>
  )
}

function NotesCardsList({ notes, onTrackDownload, onOpenFile }) {
  if (!notes?.length) return null
  return (
    <div className="list">
      {notes.map((note) => {
        const href = note.fileUrl || note.pdfUrl || note.url || ''
        return (
          <a
            key={note.id}
            href={href || '#'}
            target={href ? '_blank' : undefined}
            rel={href ? 'noopener noreferrer' : undefined}
            className="row"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              if (onOpenFile) {
                onOpenFile(e, {
                  href,
                  id: note.id,
                  type: 'note',
                  title: note.title,
                  category: note.category || note.subject || 'general',
                })
              } else if (href && onTrackDownload) {
                onTrackDownload({
                  id: note.id,
                  type: 'note',
                  title: note.title,
                  category: note.category || note.subject || 'general',
                  url: href,
                })
              }
            }}
          >
            <span className="tone tone-teal">
              <Icon name="download" size={18} />
            </span>
            <span className="row-copy">
              <span className="row-title">{note.title}</span>
              {note.description ? <span className="row-text">{note.description}</span> : null}
              <span className="row-meta">
                {note.subject || 'Notes'}
                {note.examName ? ` · ${note.examName}` : ''}
                {note.language ? ` · ${String(note.language).toUpperCase()}` : ''}
              </span>
            </span>
          </a>
        )
      })}
    </div>
  )
}

function SearchResults({
  t,
  query,
  publishedPosts,
  publishedPages,
  publishedQuizzes = [],
  publishedPracticeSets = [],
  publishedNcertQuizzes = [],
  publishedCurrentAffairsQuizzes = [],
  publishedNotes = [],
  publishedNcert = [],
  publishedPyq = [],
  onOpenPath,
  onStartQuiz,
  onTrackDownload,
  onOpenFile,
}) {
  const searchLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home' ? 'en' : 'hi'
  const [containerItems, setContainerItems] = useState([])

  useEffect(() => {
    const hasPages = Array.isArray(publishedPages) && publishedPages.length > 0
    const hasPosts = Array.isArray(publishedPosts) && publishedPosts.length > 0
    if (!hasPages && !hasPosts) {
      setContainerItems([])
      return undefined
    }
    let cancelled = false
    getPublishedPageContainerEntries(publishedPages, searchLang, publishedPosts)
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setContainerItems(list)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [publishedPages, publishedPosts, searchLang])

  const needle = query.trim().toLowerCase()

  const postMatches = publishedPosts.filter((post) => {
    const hay = `${post.title || ''} ${post.shortDescription || ''} ${(post.tags || []).join(' ')} ${(post.categories || []).join(' ')}`.toLowerCase()
    return hay.includes(needle)
  })

  const pageMatches = publishedPages.filter((page) => {
    if (page.status !== 'published') return false
    const hay = `${page.title || ''} ${page.metaDescription || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const allQuizzes = useMemo(() => {
    const seen = new Set()
    const merged = []
    ;[
      ...(Array.isArray(publishedQuizzes) ? publishedQuizzes : []),
      ...(Array.isArray(publishedPracticeSets) ? publishedPracticeSets : []),
      ...(Array.isArray(publishedNcertQuizzes) ? publishedNcertQuizzes : []),
      ...(Array.isArray(publishedCurrentAffairsQuizzes) ? publishedCurrentAffairsQuizzes : []),
    ].forEach((q) => {
      if (!q) return
      const key = String(q.id || q.slug || q.title || '').toLowerCase()
      if (!key || seen.has(key)) return
      seen.add(key)
      merged.push(q)
    })
    return merged
  }, [publishedQuizzes, publishedPracticeSets, publishedNcertQuizzes, publishedCurrentAffairsQuizzes])

  const quizMatches = allQuizzes.filter((quiz) => {
    const hay = `${quiz.title || ''} ${quiz.description || ''} ${quiz.category || ''} ${quiz.subject || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const matchedPostSlugs = new Set(
    postMatches.flatMap((p) => [String(p.slug || '').toLowerCase(), String(p.id || '').toLowerCase()]).filter(Boolean),
  )
  const matchedQuizIds = new Set(
    quizMatches.flatMap((q) => [String(q.id || '').toLowerCase(), String(q.slug || '').toLowerCase()]).filter(Boolean),
  )

  const containerMatches = containerItems.filter((item) => {
    if (!item) return false
    if (item.linkedPostSlug && matchedPostSlugs.has(item.linkedPostSlug.toLowerCase())) return false
    if (item.quizId && matchedQuizIds.has(String(item.quizId).toLowerCase())) return false
    const hay = `${item.title || ''} ${item.shortDescription || ''} ${item.locationLabel || ''} ${item.pageTitle || ''} ${item.kindLabel || ''} ${item.quizTitle || ''} ${item.searchText || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const handleOpenContainerMatch = (item) => {
    if (!item) return
    if (item.popupHtml) {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-html-popup', {
          detail: {
            id: item.id,
            title: item.popupTitle || item.title,
            html: item.popupHtml,
            isOneLiner: item.contentKind === 'oneliner',
            sharePath: item.targetPath || '',
            shareTitleLine:
              formatPostShareBreadcrumbs([item.locationLabel, item.title]) ||
              String(item.title || '').trim(),
          },
        }),
      )
      return
    }
    if (item.pdfUrl) {
      window.dispatchEvent(
        new CustomEvent('swadhyay:open-pdf', {
          detail: {
            title: item.title,
            url: item.pdfUrl,
            fileName: item.fileName || '',
          },
        }),
      )
      return
    }
    if (item.contentKind === 'quiz') {
      const qNeedle = String(item.quizId || '').trim().toLowerCase()
      const matched = qNeedle
        ? allQuizzes.find(
            (q) =>
              String(q.id || '').toLowerCase() === qNeedle ||
              String(q.slug || '').toLowerCase() === qNeedle,
          )
        : null
      if (matched) {
        onStartQuiz(matched, { oneLiner: Boolean(item.openOneLiner) })
        return
      }
      if (item.quizId) {
        onStartQuiz(
          {
            id: item.quizId,
            title: item.quizTitle || item.title || 'Quiz',
            collectionId: 'quizzes',
            active: true,
          },
          { oneLiner: Boolean(item.openOneLiner) },
        )
        return
      }
    }
    if (item.isExternalUrl && item.targetPath) {
      window.open(item.targetPath, '_blank', 'noopener,noreferrer')
      return
    }
    onOpenPath(item.targetPath || '/home')
  }

  const noteMatches = publishedNotes.filter((note) => {
    const hay = `${note.title || ''} ${note.description || ''} ${note.subject || ''} ${note.examName || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const ncertMatches = publishedNcert.filter((item) => {
    const hay = `${item.title || ''} ${item.subject || ''} ${item.book || ''} ${item.classLevel || item.class || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const pyqMatches = publishedPyq.filter((item) => {
    const hay = `${item.title || ''} ${item.examName || ''} ${item.subject || ''} ${item.year || ''}`.toLowerCase()
    return hay.includes(needle)
  })

  const totalCount =
    postMatches.length +
    containerMatches.length +
    pageMatches.length +
    quizMatches.length +
    noteMatches.length +
    ncertMatches.length +
    pyqMatches.length

  return (
    <>
      <header className="page-head">
        <h1>{t.searchHeading}</h1>
        <p className="lede">
          {t.resultsFor} “{query.trim()}” · {totalCount} {t.resultsLabel}
        </p>
      </header>
      {totalCount === 0 ? (
        <p className="empty">{t.noResults}</p>
      ) : (
        <div className="list">
          {containerMatches.map((item) => (
            <button
              key={`cnt-${item.id}`}
              type="button"
              className="row"
              onClick={() => handleOpenContainerMatch(item)}
            >
              <span
                className={`tone ${
                  item.contentKind === 'quiz'
                    ? 'tone-amber'
                    : item.contentKind === 'pdf'
                      ? 'tone-teal'
                      : item.contentKind === 'oneliner'
                        ? 'tone-navy'
                        : 'tone-red'
                }`}
              >
                <Icon name={item.icon || 'file'} size={18} />
              </span>
              <span className="row-copy">
                <span className="row-title">{item.title}</span>
                {item.shortDescription ? (
                  <span className="row-text">{item.shortDescription}</span>
                ) : null}
                <span className="row-meta">
                  {item.kindLabel || (searchLang === 'en' ? 'Study Item' : 'अध्ययन सामग्री')}
                  {item.locationLabel ? ` · ${item.locationLabel}` : ''}
                  {item.ts ? ` · ${formatDate(item.ts)}` : ''}
                </span>
              </span>
            </button>
          ))}
          {postMatches.map((post) => (
            <button
              key={`post-${post.id}`}
              type="button"
              className="row"
              onClick={() => onOpenPath(`/post/${post.slug}`)}
            >
              <span className="tone tone-red">
                <Icon name="file" size={18} />
              </span>
              <span className="row-copy">
                <span className="row-title">{post.title}</span>
                {post.shortDescription ? (
                  <span className="row-text">{post.shortDescription}</span>
                ) : null}
                <span className="row-meta">
                  {formatCategoryLabel(post.category) || 'Article'}
                  {post.showDate !== false
                    ? ` · ${formatDate(post.publishedAt || post.updatedAt)}`
                    : ''}
                </span>
              </span>
            </button>
          ))}
          {quizMatches.map((quiz) => (
            <button
              key={`quiz-${quiz.id}`}
              type="button"
              className="row"
              onClick={() => onStartQuiz(quiz)}
            >
              <span className="tone tone-amber">
                <Icon name="trophy" size={18} />
              </span>
              <span className="row-copy">
                <span className="row-title">{quiz.title}</span>
                {quiz.description ? <span className="row-text">{quiz.description}</span> : null}
                <span className="row-meta">
                  Quiz · {quiz.durationMinutes || 15} min
                </span>
              </span>
            </button>
          ))}
          {noteMatches.map((note) => {
            const href = note.fileUrl || note.pdfUrl || note.url || ''
            return (
              <a
                key={`note-${note.id}`}
                href={href || '#'}
                target={href ? '_blank' : undefined}
                rel={href ? 'noopener noreferrer' : undefined}
                className="row"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  if (onOpenFile) {
                    onOpenFile(e, {
                      href,
                      id: note.id,
                      type: 'note',
                      title: note.title,
                      category: note.category || note.subject || 'general',
                    })
                  } else if (href) {
                    onTrackDownload?.({
                      id: note.id,
                      type: 'note',
                      title: note.title,
                      category: note.category || note.subject || 'general',
                      url: href,
                    })
                  }
                }}
              >
                <span className="tone tone-teal">
                  <Icon name="download" size={18} />
                </span>
                <span className="row-copy">
                  <span className="row-title">{note.title}</span>
                  <span className="row-meta">{note.subject || 'Notes'}</span>
                </span>
              </a>
            )
          })}
          {ncertMatches.map((item) => {
            const href = item.fileUrl || item.url || item.pdfUrl || ''
            return (
              <a
                key={`ncert-${item.id}`}
                href={href || '#'}
                target={href ? '_blank' : undefined}
                rel={href ? 'noopener noreferrer' : undefined}
                className="row"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  if (onOpenFile) {
                    onOpenFile(e, {
                      href,
                      id: item.id,
                      type: 'ncert',
                      title: item.title,
                      category: 'ncert',
                    })
                  } else if (href) {
                    onTrackDownload?.({
                      id: item.id,
                      type: 'ncert',
                      title: item.title,
                      category: 'ncert',
                      url: href,
                    })
                  }
                }}
              >
                <span className="tone tone-red">
                  <Icon name="book" size={18} />
                </span>
                <span className="row-copy">
                  <span className="row-title">{item.title}</span>
                  <span className="row-meta">
                    {item.classLevel || item.class || 'NCERT'} · {item.subject || 'Subject'}
                  </span>
                </span>
              </a>
            )
          })}
          {pyqMatches.map((item) => {
            const href = item.questionPaperUrl || item.solutionUrl || item.answerKeyUrl || ''
            return (
              <a
                key={`pyq-${item.id}`}
                href={href || '#'}
                target={href ? '_blank' : undefined}
                rel={href ? 'noopener noreferrer' : undefined}
                className="row"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  if (onOpenFile) {
                    onOpenFile(e, {
                      href,
                      id: item.id,
                      type: 'pyq',
                      title: item.title,
                      category: 'pyq',
                    })
                  } else if (href) {
                    onTrackDownload?.({
                      id: item.id,
                      type: 'pyq',
                      title: item.title,
                      category: 'pyq',
                      url: href,
                    })
                  }
                }}
              >
                <span className="tone tone-navy">
                  <Icon name="file" size={18} />
                </span>
                <span className="row-copy">
                  <span className="row-title">{item.title}</span>
                  <span className="row-meta">
                    {item.examName || 'PYQ'} ({item.year || '—'})
                  </span>
                </span>
              </a>
            )
          })}
          {pageMatches.map((page) => (
            <button
              key={`page-${page.id}`}
              type="button"
              className="row"
              onClick={() => onOpenPath(`/page/${page.slug}`)}
            >
              <span className="tone tone-navy">
                <Icon name="book" size={18} />
              </span>
              <span className="row-copy">
                <span className="row-title">{page.title}</span>
                {page.metaDescription ? (
                  <span className="row-text">{page.metaDescription}</span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function Home({
  t,
  category,
  publishedPosts,
  publishedPages = [],
  publishedNotes = [],
  publishedQuizzes = [],
  publishedPracticeSets = [],
  publishedNcertQuizzes = [],
  publishedCurrentAffairsQuizzes = [],
  siteSettings = null,
  quizResults = [],
  contentLoading = false,
  onOpenPath,
  showQuizOneLiner = true,
  questionBookmarks = [],
  onStartQuiz,
  onStartBookmarkedQuiz,
  onShareQuiz,
  onViewLeaderboard,
  onTrackDownload,
  onOpenFile,
}) {
  const [showAllPosts, setShowAllPosts] = useState(false)
  const [latestFilter, setLatestFilter] = useState('all')
  const [latestSectionFilter, setLatestSectionFilter] = useState('all')
  const [pageContainerItems, setPageContainerItems] = useState([])
  const homeLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home' ? 'en' : 'hi'

  useEffect(() => {
    const hasPages = Array.isArray(publishedPages) && publishedPages.length > 0
    const hasPosts = Array.isArray(publishedPosts) && publishedPosts.length > 0
    if (!hasPages && !hasPosts) {
      setPageContainerItems([])
      return undefined
    }
    let cancelled = false
    getPublishedPageContainerEntries(publishedPages, homeLang, publishedPosts)
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setPageContainerItems(list)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [publishedPages, publishedPosts, homeLang])

  const orderedPosts = useMemo(() => {
    if (!publishedPosts.length) return []
    const isToolCategoryPost = (p) => {
      const cats = [
        ...(Array.isArray(p?.categories) ? p.categories : []),
        p?.category,
      ]
        .map((c) => String(c || '').trim().toLowerCase())
        .filter(Boolean)
      return cats.some((c) => c === 'tools' || c === 'tool' || c === 'टूल्स')
    }
    const visiblePosts = publishedPosts.filter(
      (p) =>
        !p.hideFromDashboard &&
        p.visibility !== 'hidden' &&
        p.visibility !== 'unlisted' &&
        !isToolCategoryPost(p),
    )
    return [...visiblePosts].sort((a, b) => {
      const aMatch = postMatchesCategory(a, category) ? 0 : 1
      const bMatch = postMatchesCategory(b, category) ? 0 : 1
      return aMatch - bMatch
    })
  }, [publishedPosts, category])

  const quizLookupMap = useMemo(() => {
    const map = new Map()
    ;[
      ...(Array.isArray(publishedQuizzes) ? publishedQuizzes : []),
      ...(Array.isArray(publishedPracticeSets) ? publishedPracticeSets : []),
      ...(Array.isArray(publishedNcertQuizzes) ? publishedNcertQuizzes : []),
      ...(Array.isArray(publishedCurrentAffairsQuizzes) ? publishedCurrentAffairsQuizzes : []),
    ].forEach((q) => {
      if (!q) return
      if (q.id) map.set(String(q.id).trim().toLowerCase(), q)
      if (q.slug) map.set(String(q.slug).trim().toLowerCase(), q)
    })
    return map
  }, [publishedQuizzes, publishedPracticeSets, publishedNcertQuizzes, publishedCurrentAffairsQuizzes])

  const enrichedContainerItems = useMemo(() => {
    if (!Array.isArray(pageContainerItems) || pageContainerItems.length === 0) return []
    const visibleSlugSet = new Set()
    orderedPosts.forEach((p) => {
      if (p?.slug) visibleSlugSet.add(String(p.slug).trim().toLowerCase())
      if (p?.id) visibleSlugSet.add(String(p.id).trim().toLowerCase())
    })
    const getQuizTs = (q) =>
      toMillis(q?.publishedAt) ||
      toMillis(q?.createdAt) ||
      Number(q?.createdAtMs || 0) ||
      toMillis(q?.updatedAt) ||
      Number(q?.updatedAtMs || 0) ||
      0

    return pageContainerItems
      .filter((item) => {
        if (!item) return false
        if (item.contentKind === 'tool') return false
        if (item.linkedPostSlug && visibleSlugSet.has(item.linkedPostSlug.toLowerCase())) {
          return false
        }
        return true
      })
      .map((item) => {
        if (!item.quizId) return item
        const matchedQuiz = quizLookupMap.get(String(item.quizId).trim().toLowerCase()) || null
        if (!matchedQuiz) return item
        const quizTs = getQuizTs(matchedQuiz)
        const nextTs = Number(item.ts || 0) || quizTs
        const qCount =
          matchedQuiz.totalQuestions ||
          matchedQuiz.questionsCount ||
          matchedQuiz.questionCount ||
          (Array.isArray(matchedQuiz.questions) ? matchedQuiz.questions.length : 0)
        const desc =
          qCount > 0 && item.shortDescription && !String(item.shortDescription).includes('प्रश्न')
            ? `${item.shortDescription} · ${qCount} प्रश्न`
            : item.shortDescription
        return {
          ...item,
          resolvedQuiz: matchedQuiz,
          shortDescription: desc,
          ts: nextTs,
          publishedAt: nextTs || item.publishedAt,
          updatedAt: nextTs || item.updatedAt,
          showDate: nextTs > 0,
        }
      })
  }, [pageContainerItems, orderedPosts, quizLookupMap])

  const homeToolItems = useMemo(() => {
    const getItemTs = (item) =>
      Number(item?.ts) ||
      toMillis(item?.publishedAt) ||
      toMillis(item?.createdAt) ||
      toMillis(item?.updatedAt) ||
      0
    const containerTools = (Array.isArray(pageContainerItems) ? pageContainerItems : []).filter(
      (item) => item && item.contentKind === 'tool',
    )
    const postTools = (Array.isArray(publishedPosts) ? publishedPosts : [])
      .filter((p) => {
        if (!p || p.hideFromDashboard || p.visibility === 'hidden' || p.visibility === 'unlisted') {
          return false
        }
        const cats = [
          ...(Array.isArray(p.categories) ? p.categories : []),
          p.category,
        ]
          .map((c) => String(c || '').trim().toLowerCase())
          .filter(Boolean)
        return cats.some((c) => c === 'tools' || c === 'tool' || c === 'टूल्स')
      })
      .map((p) => ({
        ...p,
        contentKind: 'tool',
        kindLabel: homeLang === 'en' ? 'Tool' : 'टूल',
      }))
    return [...containerTools, ...postTools].sort((a, b) => getItemTs(b) - getItemTs(a))
  }, [pageContainerItems, publishedPosts, homeLang])

  const sortedLatestPosts = useMemo(() => {
    const combined = [...orderedPosts, ...enrichedContainerItems]
    if (!combined.length) return []
    const getItemTs = (item) =>
      Number(item?.ts) ||
      toMillis(item?.publishedAt) ||
      toMillis(item?.createdAt) ||
      toMillis(item?.updatedAt) ||
      0
    return combined.sort((a, b) => getItemTs(b) - getItemTs(a))
  }, [orderedPosts, enrichedContainerItems])

  const pageTitleBySlug = useMemo(() => {
    const map = new Map()
    ;(Array.isArray(publishedPages) ? publishedPages : []).forEach((p) => {
      if (!p || p.status !== 'published') return
      const s = String(p.slug || '').trim().toLowerCase()
      const ttl = String(p.title || '').trim()
      if (s && ttl) map.set(s, ttl)
    })
    return map
  }, [publishedPages])

  const getItemSectionMeta = useCallback(
    (item) => {
      const normalizeSectionToken = (rawToken, fallbackLabel = '') => {
        const raw = String(rawToken || '').trim()
        const low = raw.toLowerCase()
        if (!low) return null
        if (low === 'ncert' || low === 'ncert-books' || low === 'ncert_books' || low === 'एनसीईआरटी') {
          return { key: 'ncert', label: 'NCERT' }
        }
        if (low === 'upessc' || low === 'upessc-desk' || low === 'यूपीईएसएससी') {
          return { key: 'upessc', label: 'UPESSC' }
        }
        if (
          low === 'kvs' ||
          low === 'nvs' ||
          low === 'kvs-nvs' ||
          low === 'kvs_nvs' ||
          low === 'kvs/nvs' ||
          low === 'kvs & nvs' ||
          low === 'केवीएस' ||
          low === 'एनवीएस' ||
          low === 'केवीएस-एनवीएस'
        ) {
          return { key: 'kvs-nvs', label: 'KVS - NVS' }
        }
        if (low === 'emrs' || low === 'emrs-portal' || low === 'emrs_portal' || low === 'ईएमआरएस') {
          return { key: 'emrs', label: 'EMRS' }
        }
        if (
          low === 'affairs' ||
          low === 'current-affairs' ||
          low === 'current_affairs' ||
          low === 'current affairs' ||
          low === 'समसामयिकी'
        ) {
          return { key: 'affairs', label: homeLang === 'en' ? 'Current Affairs' : 'समसामयिकी' }
        }
        if (low === 'practice' || low === 'प्रैक्टिस') {
          return { key: 'practice', label: homeLang === 'en' ? 'Practice' : 'प्रैक्टिस' }
        }
        if (low === 'pyq') {
          return { key: 'pyq', label: 'PYQ' }
        }
        if (low === 'notes' || low === 'नोट्स') {
          return { key: 'notes', label: homeLang === 'en' ? 'Notes' : 'नोट्स' }
        }
        if (low === 'home' || low === 'tools' || low === 'tool' || low === 'टूल्स') return null
        const cleanSlug = low.replace(/[\s_]+/g, '-')
        const pageLabel = pageTitleBySlug.get(low) || pageTitleBySlug.get(cleanSlug)
        const label = fallbackLabel || pageLabel || formatCategoryLabel(raw) || raw
        return { key: cleanSlug, label }
      }

      const tagsMap = new Map()
      const addToken = (tok, lbl = '') => {
        const meta = normalizeSectionToken(tok, lbl)
        if (meta && !tagsMap.has(meta.key)) tagsMap.set(meta.key, meta)
      }

      if (item?.isPageContainer) {
        const firstCat = Array.isArray(item.categories) ? item.categories[0] : ''
        if (firstCat) addToken(firstCat, item.pageTitle || '')
        if (item.pageTitle) addToken(item.pageTitle, item.pageTitle)
      }
      const rawCats = [
        ...(Array.isArray(item?.categories) ? item.categories : []),
        item?.category,
      ].filter(Boolean)
      rawCats.forEach((c) => addToken(c))

      return Array.from(tagsMap.values())
    },
    [homeLang, pageTitleBySlug],
  )

  const sectionTaggedPosts = useMemo(
    () =>
      sortedLatestPosts.map((item) => ({
        item,
        sections: getItemSectionMeta(item),
      })),
    [sortedLatestPosts, getItemSectionMeta],
  )

  const sectionFilterOptions = useMemo(() => {
    const bucket = new Map()
    sectionTaggedPosts.forEach(({ item, sections }) => {
      if (latestFilter !== 'all' && (item?.contentKind || 'post') !== latestFilter) return
      sections.forEach((sec) => {
        const prev = bucket.get(sec.key)
        if (prev) prev.count += 1
        else bucket.set(sec.key, { key: sec.key, label: sec.label, count: 1 })
      })
    })
    const PRIORITY = ['ncert', 'upessc', 'kvs-nvs', 'emrs', 'affairs', 'practice', 'pyq', 'notes']
    return Array.from(bucket.values()).sort((a, b) => {
      const ia = PRIORITY.indexOf(a.key)
      const ib = PRIORITY.indexOf(b.key)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return b.count - a.count
    })
  }, [sectionTaggedPosts, latestFilter])

  const latestFilterStats = useMemo(() => {
    const counts = { all: 0, post: 0, oneliner: 0, summary: 0, notes: 0, quiz: 0, pdf: 0, tool: homeToolItems.length }
    sectionTaggedPosts.forEach(({ item, sections }) => {
      if (latestSectionFilter !== 'all' && !sections.some((s) => s.key === latestSectionFilter)) {
        return
      }
      counts.all += 1
      const k = item?.contentKind || 'post'
      if (k === 'oneliner') counts.oneliner += 1
      else if (k === 'summary') counts.summary += 1
      else if (k === 'notes') counts.notes += 1
      else if (k === 'quiz') counts.quiz += 1
      else if (k === 'pdf') counts.pdf += 1
      else counts.post += 1
    })
    const activeKinds = ['oneliner', 'summary', 'notes', 'quiz', 'pdf', 'post', 'tool'].filter((k) => counts[k] > 0)
    return { counts, showFilters: activeKinds.length >= 2 || homeToolItems.length > 0 }
  }, [sectionTaggedPosts, latestSectionFilter, homeToolItems.length])

  const filteredLatestPosts = useMemo(() => {
    if (latestFilter === 'tool') return homeToolItems
    return sectionTaggedPosts
      .filter(({ item, sections }) => {
        if (latestFilter !== 'all' && (item?.contentKind || 'post') !== latestFilter) return false
        if (latestSectionFilter !== 'all' && !sections.some((s) => s.key === latestSectionFilter)) return false
        return true
      })
      .map(({ item }) => item)
  }, [sectionTaggedPosts, latestFilter, latestSectionFilter, homeToolItems])

  useEffect(() => {
    if (
      latestSectionFilter !== 'all' &&
      !sectionTaggedPosts.some(({ sections }) => sections.some((s) => s.key === latestSectionFilter))
    ) {
      setLatestSectionFilter('all')
    }
  }, [latestSectionFilter, sectionTaggedPosts])

  useEffect(() => {
    if (latestFilter !== 'all' && latestFilterStats.counts[latestFilter] === 0) {
      setLatestFilter('all')
    }
  }, [latestFilter, latestFilterStats.counts])

  const handleOpenContainerQuiz = useCallback(
    (item) => {
      if (!item) return
      if (item.resolvedQuiz) {
        onStartQuiz(item.resolvedQuiz, { oneLiner: Boolean(item.openOneLiner) })
        return
      }
      if (item.quizId) {
        onStartQuiz(
          {
            id: item.quizId,
            title: item.quizTitle || item.title || 'Quiz',
            collectionId: 'quizzes',
            active: true,
          },
          { oneLiner: Boolean(item.openOneLiner) },
        )
        return
      }
      if (item.targetPath) {
        onOpenPath(item.targetPath)
      }
    },
    [onStartQuiz, onOpenPath],
  )

  const combinedHomeQuizzes = useMemo(() => {
    const merged = new Map()
    ;[...publishedQuizzes, ...publishedPracticeSets, ...publishedNcertQuizzes].forEach((q) => {
      if (!q) return
      const key = q.id || q.slug || q.title
      if (key && !merged.has(key)) merged.set(key, q)
    })
    const getQuizTs = (q) =>
      toMillis(q?.publishedAt) ||
      toMillis(q?.createdAt) ||
      Number(q?.createdAtMs || 0) ||
      toMillis(q?.updatedAt) ||
      Number(q?.updatedAtMs || 0) ||
      0
    return Array.from(merged.values()).sort((a, b) => {
      const tsDiff = getQuizTs(b) - getQuizTs(a)
      if (tsDiff !== 0) return tsDiff
      const orderA = a?.order !== undefined && a?.order !== null && a?.order !== '' ? Number(a.order) : 999999
      const orderB = b?.order !== undefined && b?.order !== null && b?.order !== '' ? Number(b.order) : 999999
      return orderA - orderB
    })
  }, [publishedQuizzes, publishedPracticeSets, publishedNcertQuizzes])

  const hasAnyLiveContent =
    orderedPosts.length > 0 ||
    enrichedContainerItems.length > 0 ||
    homeToolItems.length > 0 ||
    combinedHomeQuizzes.length > 0 ||
    publishedNotes.length > 0

  const recentUpdates = useMemo(() => {
    const formatDateDot = (ms) => {
      if (!ms) return ''
      const d = new Date(ms)
      if (Number.isNaN(d.getTime())) return ''
      const dd = String(d.getDate()).padStart(2, '0')
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const yyyy = d.getFullYear()
      return `${dd}.${mm}.${yyyy}`
    }

    const getLatestTs = (item) =>
      toMillis(item?.publishedAt) ||
      toMillis(item?.createdAt) ||
      Number(item?.createdAtMs || 0) ||
      toMillis(item?.updatedAt) ||
      Number(item?.updatedAtMs || 0) ||
      0

    const postEntries = orderedPosts.map((p) => {
      const ts = getLatestTs(p)
      return {
        id: `post-${p.id || p.slug || p.title}`,
        type: 'post',
        kindLabel: homeLang === 'en' ? 'Article' : 'लेख',
        title: p.title || 'Latest Post',
        dateStr: formatDateDot(ts),
        ts,
        item: p,
      }
    })

    const mapQuizLikeEntry = (q, defaultKind) => {
      const ts = getLatestTs(q)
      const itemType = String(q?.itemType || '').toLowerCase()
      const isPractice = itemType === 'practice' || defaultKind === 'Practice'
      const isNcert = itemType === 'ncert' || defaultKind === 'NCERT'
      return {
        id: `${isPractice ? 'practice' : isNcert ? 'ncert' : 'quiz'}-${q.id || q.slug || q.title}`,
        quizRefId: String(q.id || q.slug || '').trim().toLowerCase(),
        type: 'quiz',
        kindLabel: isPractice ? 'Practice' : isNcert ? 'NCERT' : homeLang === 'en' ? 'Quiz' : 'क्विज़',
        title: q.title || (isPractice ? 'Practice Set' : isNcert ? 'NCERT Quiz' : 'Practice Quiz'),
        dateStr: formatDateDot(ts),
        ts,
        item: q,
      }
    }

    const quizEntries = publishedQuizzes.map((q) => mapQuizLikeEntry(q, 'Quiz'))
    const practiceEntries = publishedPracticeSets.map((q) => mapQuizLikeEntry(q, 'Practice'))
    const ncertEntries = publishedNcertQuizzes.map((q) => mapQuizLikeEntry(q, 'NCERT'))
    const caEntries = publishedCurrentAffairsQuizzes.map((q) => ({
      id: `ca-${q.id || q.slug || q.title}`,
      quizRefId: String(q.id || q.slug || '').trim().toLowerCase(),
      type: 'quiz',
      kindLabel: 'समसामयिकी',
      title: q.title || 'समसामयिकी क्विज़',
      dateStr: formatDateDot(getLatestTs(q)),
      ts: getLatestTs(q),
      item: q,
    }))

    const seenQuizIdsInDirect = new Set(
      [...quizEntries, ...practiceEntries, ...ncertEntries, ...caEntries]
        .map((e) => e.quizRefId)
        .filter(Boolean),
    )

    const containerEntries = enrichedContainerItems
      .filter((c) => {
        if (c.contentKind === 'quiz' && c.quizId && seenQuizIdsInDirect.has(String(c.quizId).trim().toLowerCase())) {
          return false
        }
        return true
      })
      .map((c) => ({
        id: c.id,
        type: 'container',
        kindLabel: c.kindLabel || c.pageTitle || (homeLang === 'en' ? 'Study' : 'अध्ययन'),
        title: c.title,
        dateStr: formatDateDot(c.ts),
        ts: c.ts,
        targetPath: c.targetPath,
        item: c,
      }))

    return [...postEntries, ...quizEntries, ...practiceEntries, ...ncertEntries, ...caEntries, ...containerEntries]
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 14)
  }, [orderedPosts, publishedQuizzes, publishedPracticeSets, publishedNcertQuizzes, publishedCurrentAffairsQuizzes, enrichedContainerItems, homeLang])

  const tickerDurationSec = useMemo(() => {
    const totalChars = recentUpdates.reduce(
      (sum, upd) => sum + String(upd.kindLabel || '').length + String(upd.title || '').length + 14,
      0,
    )
    return Math.max(22, Math.min(82, Math.round(totalChars * 0.16)))
  }, [recentUpdates])

  const handleTickerItemClick = useCallback(
    (e, upd) => {
      e.preventDefault()
      if (upd.type === 'quiz') {
        onStartQuiz(upd.item)
        return
      }
      if (upd.type === 'container') {
        const c = upd.item
        if (c?.popupHtml) {
          window.dispatchEvent(
            new CustomEvent('swadhyay:open-html-popup', {
              detail: {
                id: c.id,
                title: c.popupTitle || c.title,
                html: c.popupHtml,
                isOneLiner: c.contentKind === 'oneliner',
                sharePath: c.targetPath || '',
                shareTitleLine:
                  formatPostShareBreadcrumbs([c.locationLabel, c.title]) ||
                  String(c.title || '').trim(),
              },
            }),
          )
          return
        }
        if (c?.pdfUrl) {
          window.dispatchEvent(
            new CustomEvent('swadhyay:open-pdf', {
              detail: {
                title: c.title,
                url: c.pdfUrl,
                fileName: c.fileName || '',
              },
            }),
          )
          return
        }
        if (c?.contentKind === 'quiz') {
          handleOpenContainerQuiz(c)
          return
        }
        if (c?.isExternalUrl && c?.targetPath) {
          window.open(c.targetPath, '_blank', 'noopener,noreferrer')
          return
        }
        onOpenPath(upd.targetPath || '/home')
        return
      }
      onOpenPath(`/post/${upd.item.slug || upd.item.id}`)
    },
    [onStartQuiz, handleOpenContainerQuiz, onOpenPath],
  )

  const renderTickerStrip = (isClone = false) => (
    <span className="new-update-inline-wrap" aria-hidden={isClone ? 'true' : undefined}>
      {recentUpdates.map((upd, idx) => (
        <span key={`${isClone ? 'c' : 'm'}-${upd.id}`} className="new-update-item-group">
          {idx > 0 ? <span className="new-update-sep" aria-hidden="true">•</span> : null}
          <a
            href={
              upd.type === 'quiz'
                ? `/${String(upd.item?.itemType || '').toLowerCase() === 'practice' ? 'practice' : String(upd.item?.itemType || '').toLowerCase() === 'ncert' ? 'ncert' : 'quiz'}/${upd.item.slug || upd.item.id}`
                : upd.type === 'container'
                  ? upd.targetPath || '/home'
                  : `/post/${upd.item.slug || upd.item.id}`
            }
            tabIndex={isClone ? -1 : undefined}
            className="new-update-link"
            onClick={(e) => handleTickerItemClick(e, upd)}
          >
            <span className="new-update-kind">{upd.kindLabel}</span>
            <span className="new-update-title">{upd.title}</span>
            {upd.dateStr ? (
              <span className="new-update-date">({upd.dateStr})</span>
            ) : null}
          </a>
        </span>
      ))}
    </span>
  )

  return (
    <>
      <section className="hero-panel">
        <div className="hero-copy">
          <h1>{t.welcome}</h1>
          <p className="tagline">{t.tagline}</p>
        </div>
      </section>

      {recentUpdates.length > 0 ? (
        <div
          className="new-update-ticker"
          role="region"
          aria-label={homeLang === 'en' ? 'Recent Updates' : 'ताज़ा अपडेट'}
          style={{ '--ticker-duration': `${tickerDurationSec}s` }}
        >
          <span className="new-update-badge" aria-hidden="true">
            <span className="new-update-live-dot" />
          </span>
          <div className="new-update-viewport">
            <div className="new-update-track">
              {renderTickerStrip(false)}
              {renderTickerStrip(true)}
            </div>
          </div>
        </div>
      ) : null}

      {sortedLatestPosts.length > 0 || homeToolItems.length > 0 ? (
        <section className="panel latest-articles-panel" aria-labelledby="latest-articles-heading">
          <div className="latest-articles-head">
            <h2 id="latest-articles-heading">
              {t.latestArticlesTitle}
              <span className="latest-articles-count-pill">{filteredLatestPosts.length}</span>
            </h2>
            {latestFilterStats.showFilters ? (
              <div className="latest-articles-filters" role="tablist" aria-label={homeLang === 'en' ? 'Filter study items' : 'सामग्री फ़िल्टर'}>
                {[
                  { key: 'all', label: homeLang === 'en' ? 'All' : 'सभी', count: latestFilterStats.counts.all },
                  { key: 'oneliner', label: homeLang === 'en' ? 'One-Liner' : 'वन लाइनर', count: latestFilterStats.counts.oneliner },
                  { key: 'summary', label: homeLang === 'en' ? 'Summary' : 'सारांश', count: latestFilterStats.counts.summary },
                  { key: 'notes', label: homeLang === 'en' ? 'Notes' : 'अध्ययन नोट्स', count: latestFilterStats.counts.notes },
                  { key: 'quiz', label: homeLang === 'en' ? 'Quiz' : 'क्विज़', count: latestFilterStats.counts.quiz },
                  { key: 'pdf', label: 'PDF', count: latestFilterStats.counts.pdf },
                  { key: 'post', label: homeLang === 'en' ? 'Articles' : 'लेख', count: latestFilterStats.counts.post },
                  { key: 'tool', label: homeLang === 'en' ? 'Tools' : 'टूल्स', count: latestFilterStats.counts.tool, isTool: true },
                ]
                  .filter((f) => f.count > 0)
                  .map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      role="tab"
                      aria-selected={latestFilter === f.key}
                      className={`latest-filter-pill${f.isTool ? ' is-tool-pill' : ''}${latestFilter === f.key ? ' is-active' : ''}`}
                      onClick={() => {
                        setLatestFilter(f.key)
                        setShowAllPosts(false)
                      }}
                    >
                      <span>{f.label}</span>
                      <span className="latest-filter-count">{f.count}</span>
                    </button>
                  ))}
              </div>
            ) : null}
            {latestFilter !== 'tool' && sectionFilterOptions.length >= 2 ? (
              <div className="latest-articles-filters is-section-row" role="tablist" aria-label={homeLang === 'en' ? 'Filter by section' : 'सेक्शन के अनुसार फ़िल्टर'}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={latestSectionFilter === 'all'}
                  className={`latest-filter-pill is-section-pill${latestSectionFilter === 'all' ? ' is-active' : ''}`}
                  onClick={() => {
                    setLatestSectionFilter('all')
                    setShowAllPosts(false)
                  }}
                >
                  <span>{homeLang === 'en' ? 'All Sections' : 'सभी सेक्शन'}</span>
                </button>
                {sectionFilterOptions.map((sec) => (
                  <button
                    key={sec.key}
                    type="button"
                    role="tab"
                    aria-selected={latestSectionFilter === sec.key}
                    className={`latest-filter-pill is-section-pill${latestSectionFilter === sec.key ? ' is-active' : ''}`}
                    onClick={() => {
                      setLatestSectionFilter((prev) => (prev === sec.key ? 'all' : sec.key))
                      setShowAllPosts(false)
                    }}
                  >
                    <span>{sec.label}</span>
                    <span className="latest-filter-count">{sec.count}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {filteredLatestPosts.length === 0 ? (
            <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--text-muted, #64748b)' }}>
              <p style={{ margin: '0 0 10px', fontSize: '0.9rem' }}>
                {homeLang === 'en' ? 'No items match the selected filters.' : 'चुने गए फ़िल्टर के अनुसार कोई सामग्री नहीं मिली।'}
              </p>
              <button
                type="button"
                className="latest-filter-pill is-active"
                onClick={() => {
                  setLatestFilter('all')
                  setLatestSectionFilter('all')
                }}
              >
                {homeLang === 'en' ? 'Reset Filters' : 'फ़िल्टर रीसेट करें'}
              </button>
            </div>
          ) : (
            <PostCardsGrid
              posts={showAllPosts ? filteredLatestPosts : filteredLatestPosts.slice(0, 6)}
              publishedPages={publishedPages}
              lang={homeLang}
              onOpenPath={onOpenPath}
              onOpenQuizItem={handleOpenContainerQuiz}
            />
          )}
          {filteredLatestPosts.length > 6 ? (
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-show-all-posts"
                onClick={() => setShowAllPosts((prev) => !prev)}
                style={{
                  padding: '8px 18px',
                  borderRadius: 999,
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(255, 255, 255, 0.32)',
                  background: showAllPosts
                    ? 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)'
                    : 'linear-gradient(135deg, #2563eb 0%, #7c3aed 55%, #db2777 100%)',
                  color: '#ffffff',
                  boxShadow: showAllPosts
                    ? '0 4px 12px rgba(2, 132, 199, 0.34)'
                    : '0 4px 14px rgba(124, 58, 237, 0.34)',
                  letterSpacing: '0.01em',
                }}
              >
                {showAllPosts
                  ? latestFilter === 'tool'
                    ? 'कम टूल्स दिखाएं'
                    : 'कम पोस्ट दिखाएं'
                  : latestFilter === 'tool'
                    ? `सभी टूल्स दिखाएं (${filteredLatestPosts.length})`
                    : `सभी पोस्ट दिखाएं (${filteredLatestPosts.length})`}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {combinedHomeQuizzes.length > 0 ? (
        <section className="panel" aria-labelledby="live-quizzes-heading">
          <h2 id="live-quizzes-heading">Practice Quizzes</h2>
          <QuizCardsGrid
            quizzes={combinedHomeQuizzes.slice(0, 7)}
            quizResults={quizResults}
            questionBookmarks={questionBookmarks}
            onStartQuiz={onStartQuiz}
            onStartBookmarkedQuiz={onStartBookmarkedQuiz}
            onShareQuiz={onShareQuiz}
            onViewLeaderboard={onViewLeaderboard}
            showOneLiner={showQuizOneLiner}
          />
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn-show-all-posts"
              onClick={() => onOpenPath?.('/quiz')}
              style={{
                padding: '8px 18px',
                borderRadius: 999,
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: '1px solid rgba(255, 255, 255, 0.32)',
                background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
                color: '#ffffff',
                boxShadow: '0 4px 12px rgba(2, 132, 199, 0.34)',
                letterSpacing: '0.01em',
              }}
            >
              {`More Quizzes (${combinedHomeQuizzes.length}) →`}
            </button>
          </div>
        </section>
      ) : null}

      {publishedNotes.length > 0 ? (
        <section className="panel" aria-labelledby="live-notes-heading">
          <h2 id="live-notes-heading">Published Notes &amp; Study PDFs</h2>
          <NotesCardsList
            notes={publishedNotes.slice(0, 8)}
            onTrackDownload={onTrackDownload}
            onOpenFile={onOpenFile}
          />
        </section>
      ) : null}

      {!hasAnyLiveContent ? (
        contentLoading ? (
          <section className="panel" style={{ padding: '20px' }}>
            <div className="skeleton-line" style={{ width: '42%', height: 20, marginBottom: 14, borderRadius: 6 }} />
            <div className="skeleton-line" style={{ width: '92%', height: 14, marginBottom: 10, borderRadius: 6 }} />
            <div className="skeleton-line" style={{ width: '78%', height: 14, marginBottom: 10, borderRadius: 6 }} />
            <div className="skeleton-line" style={{ width: '64%', height: 14, borderRadius: 6 }} />
          </section>
        ) : (
          <section className="panel">
            <p className="empty">
              अभी कोई पोस्ट, क्विज़ या नोट्स प्रकाशित नहीं हैं। एडमिन पैनल से नई सामग्री जोड़ें।
            </p>
          </section>
        )
      ) : null}
    </>
  )
}

function SectionPage({
  t,
  theme = 'light',
  view,
  publishedPages = [],
  pagesLoaded = true,
  publishedPosts = [],
  publishedNcert = [],
  publishedPyq = [],
  publishedNotes = [],
  publishedQuizzes = [],
  publishedPracticeSets = [],
  publishedNcertQuizzes = [],
  publishedCurrentAffairsQuizzes = [],
  siteSettings = null,
  quizResults = [],
  contentLoading = false,
  onOpenPath,
  showQuizOneLiner = true,
  questionBookmarks = [],
  onStartQuiz,
  onStartBookmarkedQuiz,
  onShareQuiz,
  onViewLeaderboard,
  onTrackDownload,
  onOpenFile,
  onHome,
  user,
  onSignIn,
}) {
  const [selectedQuizCategory, setSelectedQuizCategory] = useState(() => {
    try {
      const searchStr = typeof window !== 'undefined' ? window.location.search || '' : ''
      const h = typeof window !== 'undefined' ? window.location.hash || '' : ''
      const qIdx = h.indexOf('?')
      const queryStr = searchStr || (qIdx !== -1 ? h.slice(qIdx) : '')
      if (queryStr) {
        const params = new URLSearchParams(queryStr)
        const f = params.get('filter')
        if (f) return f
      }
    } catch {}
    return view === 'practice' ? 'civics' : 'history'
  })
  const [quizFilterChips, setQuizFilterChips] = useState(DEFAULT_QUIZ_FILTER_CHIPS)
  const [selectedQuizSubCategory, setSelectedQuizSubCategory] = useState(() => {
    try {
      const searchStr = typeof window !== 'undefined' ? window.location.search || '' : ''
      const h = typeof window !== 'undefined' ? window.location.hash || '' : ''
      const qIdx = h.indexOf('?')
      const queryStr = searchStr || (qIdx !== -1 ? h.slice(qIdx) : '')
      if (queryStr) {
        const params = new URLSearchParams(queryStr)
        const f = params.get('filter')
        if (f) return getQuizSubChips(f)[0]?.id || 'all'
      }
    } catch {}
    const initCat = view === 'practice' ? 'civics' : 'history'
    return getQuizSubChips(initCat)[0]?.id || 'all'
  })

  useEffect(() => {
    if (view !== 'quiz' && view !== 'practice') return undefined
    const defaultCat = view === 'practice' ? 'civics' : 'history'
    const chipMode = 'quiz'
    const fallbackChips =
      view === 'practice'
        ? DEFAULT_PRACTICE_FILTER_CHIPS
        : DEFAULT_QUIZ_FILTER_CHIPS
    function syncFilterFromRoute() {
      try {
        const searchStr = window.location.search || ''
        const h = window.location.hash || ''
        const qIdx = h.indexOf('?')
        const queryStr = searchStr || (qIdx !== -1 ? h.slice(qIdx) : '')
        if (queryStr) {
          const params = new URLSearchParams(queryStr)
          const f = params.get('filter')
          if (f) {
            setSelectedQuizCategory(f)
            setSelectedQuizSubCategory(getQuizSubChips(f, fallbackChips, chipMode)[0]?.id || 'all')
            return
          }
        }
        setSelectedQuizCategory(defaultCat)
        setSelectedQuizSubCategory(getQuizSubChips(defaultCat, fallbackChips, chipMode)[0]?.id || 'all')
      } catch {}
    }
    syncFilterFromRoute()
    window.addEventListener('popstate', syncFilterFromRoute)
    window.addEventListener('swadhyay_route_change', syncFilterFromRoute)
    window.addEventListener('hashchange', syncFilterFromRoute)
    return () => {
      window.removeEventListener('popstate', syncFilterFromRoute)
      window.removeEventListener('swadhyay_route_change', syncFilterFromRoute)
      window.removeEventListener('hashchange', syncFilterFromRoute)
    }
  }, [view])

  const filterChipsDocId =
    view === 'practice'
      ? 'practice_filter_chips'
      : 'quiz_filter_chips'
  useEffect(() => {
    return subscribeQuizFilterChips((chips) => {
      setQuizFilterChips(chips)
    }, filterChipsDocId)
  }, [filterChipsDocId])

  // 1. Look for a published CMS Page matching this section (preferring interactiveCard / latest updated)
  const cmsPageMatches = publishedPages.filter(
    (p) => (isSectionSlugMatch(p.slug, view) || isSectionSlugMatch(p.id, view)) && p.status === 'published',
  )
  const rawCmsPage =
    cmsPageMatches.sort((a, b) => {
      const cardDiff = (b.interactiveCard?.enabled ? 1 : 0) - (a.interactiveCard?.enabled ? 1 : 0)
      if (cardDiff !== 0) return cardDiff
      return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
    })[0] || null
  const { page: cmsPage, loadingMenus } = useHydratedPageMenus(rawCmsPage)
  const isCmsEnglishLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home'
  const [translatedCmsPageHtml, setTranslatedCmsPageHtml] = useState(null)
  const [translatingCmsEn, setTranslatingCmsEn] = useState(false)
  const cmsBaseHydratedHtml = useMemo(
    () => (cmsPage ? renderMathInHtml(cmsPage.content || '') : ''),
    [cmsPage],
  )
  useEffect(() => {
    if (!isCmsEnglishLang || !cmsPage || !cmsBaseHydratedHtml) {
      setTranslatedCmsPageHtml(null)
      setTranslatingCmsEn(false)
      return undefined
    }
    let cancelled = false
    setTranslatingCmsEn(true)
    translatePostToEnglish({
      id: `cmspage_${cmsPage.id || view}`,
      title: cmsPage.title || '',
      html: cmsBaseHydratedHtml,
      onProgress: (partial) => {
        if (!cancelled && partial?.html !== undefined) {
          setTranslatedCmsPageHtml(partial.html)
        }
      },
    })
      .then((res) => {
        if (!cancelled && res?.html !== undefined) setTranslatedCmsPageHtml(res.html)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingCmsEn(false)
      })
    return () => {
      cancelled = true
    }
  }, [isCmsEnglishLang, cmsPage, cmsBaseHydratedHtml, view])

  const cmsPageParsed = useMemo(() => {
    const activeHtml =
      isCmsEnglishLang && translatedCmsPageHtml !== null
        ? translatedCmsPageHtml
        : cmsBaseHydratedHtml
    if (!activeHtml) return { html: '', headings: [] }
    return extractHeadingsAndInjectIds(activeHtml)
  }, [isCmsEnglishLang, translatedCmsPageHtml, cmsBaseHydratedHtml])
  const cmsPageHtml = cmsPageParsed.html


  // 2. Look for live posts matching this section (excluding hidden from dashboard)
  const visibleSectionPosts = publishedPosts.filter(
    (p) => !p.hideFromDashboard && p.visibility !== 'hidden' && p.visibility !== 'unlisted',
  )
  const liveMatchingPosts = visibleSectionPosts.filter((post) => postMatchesCategory(post, view))
  const directSectionPost = visibleSectionPosts.find(
    (p) => isSectionSlugMatch(p.slug, view) || isSectionSlugMatch(p.id, view),
  )

  const cmsPageHasBody = Boolean(
    cmsPage &&
      (hasMeaningfulHtml(cmsPage.content) ||
        cmsPage.interactiveCard?.enabled),
  )

  const matchingPosts = liveMatchingPosts
  const rawFeaturedArticle = directSectionPost || (matchingPosts.length === 1 ? matchingPosts[0] : null)
  const isDuplicateOfCmsPage = Boolean(
    cmsPageHasBody &&
      rawFeaturedArticle &&
      (isSectionSlugMatch(rawFeaturedArticle.slug, view) ||
        isSectionSlugMatch(rawFeaturedArticle.id, view) ||
        String(rawFeaturedArticle.title || '').trim().toLowerCase() ===
          String(cmsPage.title || '').trim().toLowerCase()),
  )
  const featuredArticle = isDuplicateOfCmsPage ? null : rawFeaturedArticle
  const secondaryPosts = rawFeaturedArticle
    ? matchingPosts.filter((p) => p.id !== rawFeaturedArticle.id && p.slug !== rawFeaturedArticle.slug)
    : matchingPosts

  const matchingNotes = publishedNotes.filter(
    (n) => postMatchesCategory(n, view) || isSectionSlugMatch(n.category, view) || isSectionSlugMatch(n.examName, view),
  )
  const isQuizOrPracticeView = view === 'quiz' || view === 'practice'
  const quizFilterMode = 'quiz'
  const fallbackFilterChips =
    view === 'practice'
      ? DEFAULT_PRACTICE_FILTER_CHIPS
      : DEFAULT_QUIZ_FILTER_CHIPS
  const activeSubChips =
    view === 'quiz'
      ? getQuizSubChips(selectedQuizCategory, quizFilterChips, quizFilterMode)
      : []
  const activeQuizFilter =
    view === 'quiz' && selectedQuizSubCategory !== 'all'
      ? selectedQuizSubCategory
      : selectedQuizCategory
  const sourceQuizList =
    view === 'practice'
      ? selectedQuizCategory === 'affairs' || selectedQuizCategory === 'all'
        ? [...publishedPracticeSets, ...publishedQuizzes].filter(
            (q, idx, arr) =>
              q && arr.findIndex((x) => x && (x.id || x.slug) === (q.id || q.slug)) === idx,
          )
        : selectedQuizCategory === 'gk'
          ? [
              ...publishedPracticeSets,
              ...publishedQuizzes.filter((q) => matchesQuizCategory(q, 'affairs', quizFilterChips, quizFilterMode)),
            ].filter(
              (q, idx, arr) =>
                q && arr.findIndex((x) => x && (x.id || x.slug) === (q.id || q.slug)) === idx,
            )
          : publishedPracticeSets
      : publishedQuizzes
  const matchingQuizzes =
    isQuizOrPracticeView
      ? sourceQuizList.filter((q) =>
          q && matchesQuizCategory(q, activeQuizFilter, quizFilterChips, quizFilterMode),
        )
      : view === 'upessc'
        ? []
        : view === 'affairs'
          ? [
              ...publishedCurrentAffairsQuizzes,
              ...publishedQuizzes.filter((q) => q && matchesQuizCategory(q, 'affairs', quizFilterChips)),
            ].filter(
              (q, idx, arr) =>
                q && arr.findIndex((x) => x && (x.id || x.slug) === (q.id || q.slug)) === idx,
            )
          : publishedQuizzes.filter((q) => q && (matchesQuizCategory(q, view, quizFilterChips) || isSectionSlugMatch(q.category, view)))

  const matchingPyq =
    view === 'pyq'
      ? publishedPyq
      : publishedPyq.filter(
          (item) => isSectionSlugMatch(item?.examName, view) || isSectionSlugMatch(item?.category, view),
        )

  const hasContent =
    Boolean(cmsPage) ||
    Boolean(featuredArticle) ||
    matchingPosts.length > 0 ||
    isQuizOrPracticeView ||
    matchingPyq.length > 0 ||
    matchingQuizzes.length > 0 ||
    matchingNotes.length > 0

  const featuredReader = useArticleReader({
    title: featuredArticle?.title || '',
    html: featuredArticle?.content || '',
    contentKey: featuredArticle?.id || featuredArticle?.slug || view,
  })

  const waitingForSectionPage =
    (!hasContent && (!pagesLoaded || contentLoading)) ||
    Boolean(cmsPage && loadingMenus && (!cmsPage.pageMenus || cmsPage.pageMenus.length === 0))

  if (waitingForSectionPage) {
    return (
      <article className="panel article-panel" style={{ padding: '40px 24px', textAlign: 'center' }} aria-busy="true">
        <div className="skeleton-line" style={{ width: '42%', height: 26, margin: '0 auto 16px', borderRadius: 6 }} />
        <div className="skeleton-line" style={{ width: '82%', height: 16, margin: '0 auto 10px', borderRadius: 6 }} />
        <div className="skeleton-line" style={{ width: '68%', height: 16, margin: '0 auto 18px', borderRadius: 6 }} />
        <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.92rem', margin: 0 }}>
          {t.loading || 'सामग्री लोड हो रही है…'}
        </p>
      </article>
    )
  }

  const hasCmsPageMenus = Boolean(
    cmsPage && Array.isArray(cmsPage.pageMenus) && cmsPage.pageMenus.length > 0,
  )
  const hasCmsPageHtml = hasMeaningfulHtml(cmsPage?.content)
  const isCmsMainContentEnabled = cmsPage?.showMainContent !== false
  const sectionMainPageNode =
    cmsPage && isCmsMainContentEnabled && hasCmsPageHtml ? (
      <section
        className="panel article-panel"
        style={{
          marginBottom: hasCmsPageMenus ? 8 : 18,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {translatingCmsEn ? <div className="sw-tr-progress-line" aria-hidden="true" /> : null}
        <TocJumpPills headings={cmsPageParsed.headings} />
        <div
          ref={(el) => {
            if (el) adjustNarrowFloatedImages(el)
          }}
          className="article-prose"
          onClick={(e) => {
            if (
              handleTemplateCardClick(e, {
                shareContext: [cmsPage?.title || featuredArticle?.title || t?.nav?.[view]].filter(Boolean),
              })
            ) {
              return
            }
            const link = e.target.closest('a')
            if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return
            const rawHref = link.getAttribute('href') || ''
            const internalPath = resolveInternalPath(rawHref)
            if (internalPath && onOpenPath) {
              e.preventDefault()
              onOpenPath(internalPath)
            }
          }}
          dangerouslySetInnerHTML={{ __html: cmsPageHtml }}
        />
      </section>
    ) : null

  return (
    <>
      {cmsPage ? (
        <PageMenuBar
          page={cmsPage}
          lang={t?.locale === 'hi' || t?.lang === 'hi' || t?.nav?.home === 'होम' ? 'hi' : 'en'}
          onOpenPath={onOpenPath}
          showPageCard={true}
          mainPageContentNode={hasCmsPageMenus ? sectionMainPageNode : null}
        />
      ) : null}
      {isQuizOrPracticeView ? (
        <>
          <nav
            aria-label="Quiz Subject Categories"
            className="quiz-filter-chips-nav"
            style={{
              '--filter-chip-count': view === 'practice' ? 4 : 3,
            }}
          >
            {(view === 'practice'
              ? ['civics', 'history', 'geography', 'gk']
              : ['history', 'geography', 'gk']
            )
              .map(
                (id) =>
                  (Array.isArray(quizFilterChips) ? quizFilterChips : []).find((c) => c && c.id === id) ||
                  fallbackFilterChips.find((c) => c.id === id),
              )
              .filter(Boolean)
              .map((chip) => {
                const active = selectedQuizCategory === chip.id
                const isHindi = t.locale === 'hi' || t.lang === 'hi' || t.nav?.home === 'होम'
                const label = isHindi
                  ? (chip.labelHi || chip.labelEn || chip.id)
                  : (chip.id === 'affairs' ? 'Current Aff.' : (chip.labelEn || chip.labelHi || chip.id))
                return (
                  <button
                    key={chip.id || label}
                    type="button"
                    onClick={() => {
                      const nextCat = selectedQuizCategory === chip.id ? 'all' : chip.id
                      setSelectedQuizCategory(nextCat)
                      if (view === 'quiz') {
                        const nextSubs = getQuizSubChips(nextCat, quizFilterChips, quizFilterMode)
                        setSelectedQuizSubCategory(nextSubs[0]?.id || 'all')
                      } else {
                        setSelectedQuizSubCategory('all')
                      }
                    }}
                    aria-pressed={active}
                    className={`quiz-filter-chip-btn quiz-chip-theme-${chip.id} ${active ? 'is-active' : ''}`}
                  >
                    {label}
                  </button>
                )
              })}
          </nav>

          {activeSubChips.length > 0 ? (
            <nav
              aria-label="Quiz Sub Categories"
              className={`quiz-subchips-nav quiz-chip-theme-${selectedQuizCategory || 'history'}`}
              style={{
                '--subchip-count': activeSubChips.length,
              }}
            >
              {activeSubChips.map((sub) => {
                const active = selectedQuizSubCategory === sub.id
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      setSelectedQuizSubCategory((prev) => (prev === sub.id ? 'all' : sub.id))
                    }
                    aria-pressed={active}
                    className={`quiz-subchip-btn ${active ? 'is-active' : ''}`}
                  >
                    {sub.labelHi}
                  </button>
                )
              })}
            </nav>
          ) : null}
        </>
      ) : null}

      {/* Section Header if no featured article banner */}
      {!featuredArticle && view !== 'quiz' && view !== 'practice' ? (
        <header className="page-head" style={{ marginBottom: 20 }}>
          <h1 style={{ margin: '0 0 6px' }}>
            {t.nav?.[view] || (view === 'kvs' ? 'KVS - NVS' : view === 'emrs' ? 'EMRS' : view.toUpperCase())}
          </h1>
          {t.subhead?.[view] ? (
            <p className="lede" style={{ margin: 0, color: 'var(--text-muted)' }}>
              {t.subhead[view]}
            </p>
          ) : null}
        </header>
      ) : null}

      {/* Admin-authored CMS Page Content (shown at the top when no pageMenus exist; when pageMenus exist, rendered inside PageMenuBar above active menu content) */}
      {cmsPage &&
      isCmsMainContentEnabled &&
      cmsPage.interactiveCard?.enabled &&
      !hasCmsPageMenus ? (
        <Suspense fallback={null}>
          <InteractiveInfoCard card={cmsPage.interactiveCard} />
        </Suspense>
      ) : null}
      {!hasCmsPageMenus ? sectionMainPageNode : null}

      {/* Featured Main Article for Section */}
      {featuredArticle ? (
        <>
          {featuredArticle.interactiveCard?.enabled ? (
            <Suspense fallback={null}>
              <InteractiveInfoCard title={featuredArticle.title} card={featuredArticle.interactiveCard} />
            </Suspense>
          ) : null}
          <article
            className={`panel article-panel article-${featuredReader.viewMode}-view`}
            ref={featuredReader.articleRef}
            onDoubleClick={featuredReader.handleDoubleClick}
            style={{
              marginBottom: 24,
              paddingTop: 14,
              ...(featuredReader.viewMode === 'mobile'
                ? { '--post-mobile-zoom': featuredReader.mobileZoomScale }
                : {}),
            }}
          >
          <header className="article-head" style={{ marginTop: 0 }}>
            <div className="article-head-top-row">
              <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.35rem, 2.3vw, 1.85rem)', lineHeight: 1.3, flex: 1, minWidth: 0 }}>
                {featuredArticle.title}
              </h1>
              {featuredReader.headerActions}
            </div>
            <div
              className="article-meta-row"
              style={{
                color: 'var(--text-muted)',
                fontSize: '0.86rem',
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              <span className="cms-badge is-published">{featuredArticle.category || 'विशेष अध्ययन डेस्क'}</span>
              <span>· {formatDate(featuredArticle.publishedAt || featuredArticle.updatedAt)}</span>
              {featuredArticle.author ? <span>· {featuredArticle.author}</span> : null}
            </div>
          </header>
          {featuredArticle.featuredImage ? (
            <div className="article-cover" style={{ margin: '14px 0', textAlign: 'center' }}>
              <img
                src={featuredArticle.featuredImage}
                alt={featuredArticle.title}
                style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10, objectFit: 'cover' }}
              />
            </div>
          ) : null}
          <Suspense fallback={<div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted, #64748b)' }}>सामग्री लोड हो रही है…</div>}>
            <UniversalPostRenderer
              html={featuredArticle.content || ''}
              customCss={featuredArticle.customCss || ''}
              interactiveTool={Boolean(featuredArticle.interactiveTool)}
              title={featuredArticle.title || 'Post content'}
              theme={theme}
            />
          </Suspense>
          {featuredArticle.commentsEnabled !== false &&
          !(cmsPage && cmsPage.allowComments === 'allow') ? (
            <Suspense fallback={null}>
              <PostCommentsSection post={featuredArticle} />
            </Suspense>
          ) : null}
          {featuredReader.floatingBar}
          </article>
        </>
      ) : null}

      {/* NCERT view now uses the unified Quiz/Practice-style layout above */}

      {matchingPyq.length > 0 ? (
        <section className="panel">
          <h2>Previous Year Question Papers ({matchingPyq.length})</h2>
          <div className="list">
            {matchingPyq.map((item) => {
              const href = item.questionPaperUrl || item.solutionUrl || item.answerKeyUrl || ''
              return (
                <a
                  key={item.id}
                  href={href || '#'}
                  target={href ? '_blank' : undefined}
                  rel={href ? 'noopener noreferrer' : undefined}
                  className="row"
                  style={{ textDecoration: 'none' }}
                  onClick={(e) => {
                    if (onOpenFile) {
                      onOpenFile(e, {
                        href,
                        id: item.id,
                        type: 'pyq',
                        title: item.title,
                        category: 'pyq',
                      })
                    } else if (href) {
                      onTrackDownload?.({
                        id: item.id,
                        type: 'pyq',
                        title: item.title,
                        category: 'pyq',
                        url: href,
                      })
                    }
                  }}
                >
                  <span className="tone tone-navy">
                    <Icon name="file" size={18} />
                  </span>
                  <span className="row-copy">
                    <span className="row-title">{item.title}</span>
                    <span className="row-meta">
                      {item.examName} ({item.year || '—'}) · {item.subject || 'General'}
                      {item.classOrPost ? ` · ${item.classOrPost}` : ''}
                    </span>
                  </span>
                </a>
              )
            })}
          </div>
        </section>
      ) : null}

      {isQuizOrPracticeView ? (
        matchingQuizzes.length > 0 ? (
          <div style={{ marginBottom: 28 }}>
            <QuizCardsGrid
              quizzes={matchingQuizzes}
              quizResults={quizResults}
              questionBookmarks={questionBookmarks}
              onStartQuiz={onStartQuiz}
              onStartBookmarkedQuiz={onStartBookmarkedQuiz}
              onShareQuiz={onShareQuiz}
              onViewLeaderboard={onViewLeaderboard}
              showOneLiner={
                view === 'practice'
                  ? siteSettings?.showPracticeOneLiner !== false
                  : view === 'ncert'
                    ? siteSettings?.showNcertOneLiner !== false
                    : showQuizOneLiner
              }
              isPracticePage={view === 'quiz' || view === 'practice' || view === 'ncert'}
              siteSettings={siteSettings}
            />
          </div>
        ) : contentLoading ? (
          <div
            style={{
              textAlign: 'center',
              padding: '60px 20px',
              background: 'var(--card-bg, #ffffff)',
              borderRadius: 16,
              border: '1px solid var(--border, #e2e8f0)',
              color: 'var(--text-muted, #64748b)',
            }}
          >
            <div className="skeleton-line" style={{ width: '40%', height: 24, margin: '0 auto 12px', borderRadius: 4 }} />
            <p style={{ margin: 0, fontSize: '0.95rem' }}>क्विज़ लोड हो रही हैं...</p>
          </div>
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: '60px 20px',
              background: 'var(--card-bg, #ffffff)',
              borderRadius: 16,
              border: '1px solid var(--border, #e2e8f0)',
              color: 'var(--text-muted, #64748b)',
            }}
          >
            <p style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 500 }}>
              इस श्रेणी में अभी कोई क्विज़ उपलब्ध नहीं है।
            </p>
            {selectedQuizCategory !== 'all' ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setSelectedQuizCategory('all')
                  setSelectedQuizSubCategory('all')
                }}
                style={{ padding: '8px 20px', fontSize: '0.9rem', borderRadius: 8, cursor: 'pointer' }}
              >
                सभी उपलब्ध क्विज़ देखें ({publishedQuizzes.length})
              </button>
            ) : null}
          </div>
        )
      ) : matchingQuizzes.length > 0 ? (
        <section className="panel">
          <h2>Practice Quizzes ({matchingQuizzes.length})</h2>
          <QuizCardsGrid quizzes={matchingQuizzes} quizResults={quizResults} questionBookmarks={questionBookmarks} onStartQuiz={onStartQuiz} onStartBookmarkedQuiz={onStartBookmarkedQuiz} onShareQuiz={onShareQuiz} onViewLeaderboard={onViewLeaderboard} showOneLiner={showQuizOneLiner} />
        </section>
      ) : null}

      {matchingNotes.length > 0 ? (
        <section className="panel">
          <h2>Study Notes</h2>
          <NotesCardsList
            notes={matchingNotes}
            onTrackDownload={onTrackDownload}
            onOpenFile={onOpenFile}
          />
        </section>
      ) : null}

      {/* Related / Matching Articles */}
      {secondaryPosts.length > 0 ? (
        <section className="panel">
          <h2>
            {featuredArticle
              ? `${t.latestArticlesTitle || 'संबंधित अध्ययन लेख'} (${secondaryPosts.length})`
              : t.latestArticlesTitle}
          </h2>
          <PostCardsGrid
            posts={secondaryPosts}
            publishedPages={publishedPages}
            lang={t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home' ? 'en' : 'hi'}
            onOpenPath={onOpenPath}
          />
        </section>
      ) : null}

      {!hasContent ? (
        view === 'kvs' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, margin: '16px 0 24px' }}>
              <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                  {t.kvs1Title || 'पाठ्यक्रम की झलक'}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                  {t.kvs1Text || 'शिक्षण और गैर-शिक्षण विषय एक नज़र में।'}
                </p>
              </div>
              <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                  {t.kvs2Title || 'विषय अभ्यास'}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                  {t.kvs2Text || 'छोटे सेट, जिन्हें एक बैठक में पूरा किया जा सके।'}
                </p>
              </div>
              <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                  {t.kvs3Title || 'नमूना प्रश्नपत्र'}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                  {t.kvs3Text || 'वास्तविक परीक्षा की संरचना पर आधारित प्रश्नपत्र।'}
                </p>
              </div>
            </div>
            <div style={{ textAlign: 'center', margin: '16px 0 28px' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenPath('/quiz')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '11px 26px',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                }}
              >
                <span>सभी उपलब्ध लाइव क्विज़ हल करें ({publishedQuizzes.length || 8} क्विज़)</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </>
        ) : view === 'emrs' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, margin: '16px 0 24px' }}>
            <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                {t.emrs1Title || 'सामान्य जानकारी'}
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                {t.emrs1Text || 'इतिहास, राजनीति और दैनिक विज्ञान के संक्षिप्त नोट्स।'}
              </p>
            </div>
            <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                {t.emrs2Title || 'शिक्षण अभिरुचि'}
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                {t.emrs2Text || 'कक्षा की स्थितियाँ और हर उत्तर के पीछे का सिद्धांत।'}
              </p>
            </div>
            <div className="panel" style={{ padding: 20, borderRadius: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: 'var(--text-main)' }}>
                {t.emrs3Title || 'भाषा अभ्यास'}
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0, lineHeight: 1.5 }}>
                {t.emrs3Text || 'भाषा खंड के लिए हिंदी और अंग्रेज़ी प्रयोग के अभ्यास।'}
              </p>
            </div>
          </div>
        ) : (
          <section className="panel">
            <p className="empty">इस सेक्शन में अभी कोई सामग्री प्रकाशित नहीं है।</p>
          </section>
        )
      ) : null}
      {cmsPage && cmsPage.allowComments === 'allow' ? (
        <Suspense fallback={null}>
          <PostCommentsSection
            post={{ id: `page_${cmsPage.id}`, title: cmsPage.title, slug: cmsPage.slug }}
          />
        </Suspense>
      ) : null}
    </>
  )
}

function CategoryPage({
  t,
  slug,
  dynamicCategories = [],
  publishedPosts = [],
  publishedPages = [],
  onOpenPath,
  showQuizOneLiner = true,
  user,
  onSignIn,
}) {
  const currentCategory = dynamicCategories?.find(
    (c) => c.slug === slug || c.id === slug,
  )
  const customTargetUrl = (currentCategory?.targetUrl || currentCategory?.url || '').trim()

  useEffect(() => {
    if (!customTargetUrl) return
    if (/^https?:\/\//i.test(customTargetUrl)) {
      window.location.href = customTargetUrl
    } else if (onOpenPath) {
      onOpenPath(customTargetUrl)
    } else {
      navigateToPath(customTargetUrl)
    }
  }, [customTargetUrl, onOpenPath])

  if (customTargetUrl) {
    return (
      <section className="panel" style={{ paddingTop: 24, textAlign: 'center' }}>
        <p style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>
          यह श्रेणी एक कस्टम लिंक से जुड़ी है:
        </p>
        <p style={{ margin: '14px 0' }}>
          <a
            href={customTargetUrl}
            target={/^https?:\/\//i.test(customTargetUrl) ? '_blank' : '_self'}
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 20px',
              background: '#b71c1c',
              color: '#ffffff',
              borderRadius: 8,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            <span>🔗</span>
            <span>{currentCategory?.name || 'लिंक पर जाएँ'}</span>
          </a>
        </p>
      </section>
    )
  }


  const matchingPosts = publishedPosts.filter(
    (post) =>
      !post.hideFromDashboard &&
      post.visibility !== 'hidden' &&
      post.visibility !== 'unlisted' &&
      postMatchesCategory(post, slug),
  )

  return (
    <section className="panel" style={{ paddingTop: 8 }}>
      {matchingPosts.length === 0 ? (
        <p className="empty">{t.noCategoryPosts || 'इस श्रेणी में अभी कोई सामग्री प्रकाशित नहीं है।'}</p>
      ) : (
        <PostCardsGrid
          posts={matchingPosts}
          publishedPages={publishedPages}
          lang={t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home' ? 'en' : 'hi'}
          onOpenPath={onOpenPath}
        />
      )}
    </section>
  )
}

function PostDetailView({
  t,
  slug,
  publishedPosts = [],
  publishedPages = [],
  contentLoading = false,
  onHome,
  onOpenFile,
  onOpenPath,
  user,
  onSignIn,
  theme,
  onTheme,
  onLang,
}) {
  const [directPost, setDirectPost] = useState(null)
  const [resolvedDirectSlug, setResolvedDirectSlug] = useState('')
  const normSlug = String(slug || '').trim().toLowerCase()

  useEffect(() => {
    setDirectPost(null)
  }, [normSlug])

  const matchedDirect =
    directPost &&
    (String(directPost.slug || '').trim().toLowerCase() === normSlug ||
      String(directPost.id || '').trim().toLowerCase() === normSlug)
      ? directPost
      : null
  const matchedListPost = publishedPosts.find(
    (p) =>
      String(p.slug || '').trim().toLowerCase() === normSlug ||
      String(p.id || '').trim().toLowerCase() === normSlug,
  )
  const post =
    matchedDirect && typeof matchedDirect.content === 'string' && matchedDirect.content.trim().length > 0
      ? matchedDirect
      : matchedListPost || matchedDirect
  const hasPostContent = Boolean(post && typeof post.content === 'string' && post.content.trim().length > 0)
  const fallbackPage =
    !post && publishedPages
      ? publishedPages.find(
          (p) =>
            (String(p.slug || '').trim().toLowerCase() === normSlug ||
              String(p.id || '').trim().toLowerCase() === normSlug) &&
            p.status === 'published',
        )
      : null

  const isEnglishLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home'

  useEffect(() => {
    if (!post && !fallbackPage && (slug === 'kvs-nvs' || slug === 'kvs' || slug === 'emrs' || slug === 'upessc')) {
      const targetHash = slug === 'emrs' ? '/emrs' : slug === 'upessc' ? '/upessc' : '/kvs-nvs'
      if (onOpenPath) {
        onOpenPath(targetHash)
      } else {
        navigateToPath(targetHash, { replace: true })
      }
    }
  }, [post, fallbackPage, slug, onOpenPath])

  useEffect(() => {
    if (hasPostContent || !normSlug) return
    let active = true
    getPublishedPostBySlugOrId(slug)
      .then((res) => {
        if (active && res) setDirectPost(res)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResolvedDirectSlug(normSlug)
      })
    return () => {
      active = false
    }
  }, [slug, normSlug, hasPostContent])

  const fetchingDirect = !hasPostContent && resolvedDirectSlug !== normSlug

  useEffect(() => {
    if (!post?.id) return
    trackAnalyticsEvent({
      eventType: 'content_view',
      targetId: post.id,
      targetTitle: post.title || post.slug || '',
      category: post.category || (Array.isArray(post.categories) ? post.categories[0] : '') || '',
    })
  }, [post?.id, post?.title, post?.slug, post?.category, post?.categories])

  const historyContainerTitle =
    typeof window !== 'undefined' && typeof window.history?.state?.containerTitle === 'string'
      ? window.history.state.containerTitle.trim()
      : ''
  const historyPostShareTitle =
    typeof window !== 'undefined' && typeof window.history?.state?.postShareTitle === 'string'
      ? window.history.state.postShareTitle.trim()
      : ''
  const [resolvedShareTitle, setResolvedShareTitle] = useState('')
  const [resolvedContainerTitle, setResolvedContainerTitle] = useState('')

  useEffect(() => {
    setResolvedShareTitle('')
    setResolvedContainerTitle('')
    if (!post || !Array.isArray(publishedPages) || publishedPages.length === 0) {
      return undefined
    }
    const existingShare = !historyPostShareTitle ? getCachedPostShareTitleLine(post) : ''
    const existingContainer = !historyContainerTitle ? getCachedPostContainerTitle(post) : ''
    if (existingShare) setResolvedShareTitle(existingShare)
    if (existingContainer) setResolvedContainerTitle(existingContainer)
    if ((historyPostShareTitle || existingShare) && (historyContainerTitle || existingContainer)) {
      return undefined
    }
    let active = true
    void warmPostShareContextIndex(publishedPages, isEnglishLang ? 'en' : 'hi').then(() => {
      if (!active) return
      if (!historyPostShareTitle) {
        const foundShare = getCachedPostShareTitleLine(post)
        if (foundShare) setResolvedShareTitle(foundShare)
      }
      if (!historyContainerTitle) {
        const foundContainer = getCachedPostContainerTitle(post)
        if (foundContainer) setResolvedContainerTitle(foundContainer)
      }
    })
    return () => {
      active = false
    }
  }, [post, publishedPages, isEnglishLang, historyPostShareTitle, historyContainerTitle])

  const effectiveShareTitle =
    historyPostShareTitle || resolvedShareTitle || getCachedPostShareTitleLine(post) || post?.title || ''
  const effectiveContainerTitle =
    historyContainerTitle || resolvedContainerTitle || getCachedPostContainerTitle(post) || ''
  const isSummaryOrOneLinerPost =
    Boolean(effectiveContainerTitle) ||
    /सारांश|वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner|summary/i.test(
      `${post?.title || ''} ${post?.slug || ''} ${effectiveShareTitle}`,
    )

  const viewerItem = useMemo(() => {
    if (!post) return null
    const cleanFallbackTitle = stripSummaryOneLinerPrefix(post.title || '')
    return {
      id: post.id || slug,
      title: effectiveContainerTitle || cleanFallbackTitle || post.title || 'Post',
      html: post.content || '',
      customCss: post.customCss || '',
      interactiveTool: Boolean(post.interactiveTool),
      featuredImage: post.featuredImage || '',
      isOneLiner: /वन\s*लाइनर|1\s*लाइनर|one[\s-]*liner/i.test(
        `${post.title || ''} ${post.slug || ''} ${effectiveShareTitle}`,
      ),
    }
  }, [post, slug, effectiveContainerTitle, effectiveShareTitle])

  const handleClosePost = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history.length > 1 &&
      (!document.referrer || document.referrer.startsWith(window.location.origin))
    ) {
      window.history.back()
      return
    }
    onHome?.()
  }, [onHome])

  if (!post && !fallbackPage && (slug === 'kvs-nvs' || slug === 'kvs' || slug === 'emrs' || slug === 'upessc')) {
    return null
  }

  if (!post && fallbackPage) {
    return (
      <PageDetailView
        t={t}
        slug={slug}
        publishedPages={publishedPages}
        contentLoading={contentLoading}
        onHome={onHome}
        onOpenPath={onOpenPath}
        user={user}
        onSignIn={onSignIn}
      />
    )
  }

  if (!post) {
    if (contentLoading || fetchingDirect) {
      return (
        <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton-line" style={{ width: '50%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '85%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '70%', height: 16, margin: '0 auto 24px', borderRadius: 4 }} />
          <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
            {t.loading || 'सामग्री लोड हो रही है…'}
          </p>
        </article>
      )
    }

    return (
      <header className="page-head">
        <h1>{t.notFoundTitle}</h1>
        <p className="lede">{t.notFoundText}</p>
        <button type="button" className="text-button" onClick={onHome}>
          {t.notFoundAction}
        </button>
      </header>
    )
  }

  const cats = Array.isArray(post.categories) ? post.categories : []

  const handlePostContentClick = (e) => {
    if (
      handleTemplateCardClick(e, {
        shareContext: [historyContainerTitle || post?.title].filter(Boolean),
      })
    ) {
      return
    }
    const link = e.target.closest('a')
    if (!link) return
    const rawHref = link.getAttribute('href') || ''
    const isPdfOrDownload = /\.pdf($|\?)/i.test(rawHref) || link.hasAttribute('download')
    if (isPdfOrDownload && onOpenFile) {
      onOpenFile(e, {
        href: rawHref,
        id: `post_link_${post.id}`,
        type: 'pdf',
        title: link.textContent?.trim() || post.title || 'PDF Document',
        fileName: link.getAttribute('download') || '',
        category: cats[0] || post.category || 'general',
      })
      return
    }

    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      return
    }

    const internalPath = resolveInternalPath(rawHref)
    if (internalPath && onOpenPath) {
      e.preventDefault()
      const containerTitle = getEnclosingContainerTitle(link)
      onOpenPath(internalPath, containerTitle ? { state: { containerTitle } } : undefined)
    }
  }

  return (
    <Suspense
      fallback={
        <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton-line" style={{ width: '50%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '85%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
          <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
            {t.loading || 'सामग्री लोड हो रही है…'}
          </p>
        </article>
      }
    >
      <SwHtmlViewerModal
        item={viewerItem}
        onClose={handleClosePost}
        loading={!hasPostContent && fetchingDirect}
        loadingText={t.loading || 'सामग्री लोड हो रही है…'}
        initialLang={isEnglishLang ? 'en' : 'hi'}
        initialTheme={theme}
        onLangChange={onLang}
        onThemeChange={onTheme}
        onShare={
          isSummaryOrOneLinerPost
            ? null
            : () => copyPostShareLinkToClipboard({ post, shareTitleLine: effectiveShareTitle })
        }
        onContentClick={handlePostContentClick}
        afterContent={
          <>
            {post.interactiveCard?.enabled ? (
              <Suspense fallback={null}>
                <InteractiveInfoCard title={post.title} card={post.interactiveCard} />
              </Suspense>
            ) : null}
            <Suspense fallback={null}>
              <PostCommentsSection post={post} />
            </Suspense>
          </>
        }
      />
    </Suspense>
  )
}

function PageDetailView({
  t,
  slug,
  publishedPages = [],
  contentLoading = false,
  pagesLoaded = true,
  onHome,
  onOpenPath,
  showQuizOneLiner = true,
  user,
  onSignIn,
}) {
  const normalizedSlug = String(slug || '').trim().toLowerCase()
  const pageMatches = publishedPages.filter(
    (p) =>
      p &&
      p.status === 'published' &&
      (String(p.slug || '').trim().toLowerCase() === normalizedSlug ||
        String(p.id || '').trim().toLowerCase() === normalizedSlug),
  )
  const rawPage =
    pageMatches.sort((a, b) => {
      const cardDiff = (b.interactiveCard?.enabled ? 1 : 0) - (a.interactiveCard?.enabled ? 1 : 0)
      if (cardDiff !== 0) return cardDiff
      return toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt)
    })[0] || null
  const { page, loadingMenus } = useHydratedPageMenus(rawPage)

  const isEnglishLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home'
  const [translatedPage, setTranslatedPage] = useState(null)
  const [translatingEn, setTranslatingEn] = useState(false)
  const [activeHtmlPopup, setActiveHtmlPopup] = useState(null)

  const baseHydratedPageHtml = useMemo(
    () => (page ? renderMathInHtml(page.content || '') : ''),
    [page],
  )

  useEffect(() => {
    if (!isEnglishLang || !page) {
      setTranslatedPage(null)
      setTranslatingEn(false)
      return undefined
    }
    let cancelled = false
    setTranslatingEn(true)
    translatePostToEnglish({
      id: `page_${page.id || slug}`,
      title: page.title || '',
      html: baseHydratedPageHtml,
      onProgress: (partial) => {
        if (!cancelled && partial) setTranslatedPage(partial)
      },
    })
      .then((res) => {
        if (!cancelled && res) setTranslatedPage(res)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingEn(false)
      })
    return () => {
      cancelled = true
    }
  }, [isEnglishLang, page, baseHydratedPageHtml, slug])

  const displayPageTitle = isEnglishLang && translatedPage?.title ? translatedPage.title : page?.title || ''
  const displayPageContent =
    isEnglishLang && translatedPage?.html !== undefined
      ? translatedPage.html
      : baseHydratedPageHtml

  const renderedParsed = useMemo(() => {
    if (!page) return { html: '', headings: [] }
    return extractHeadingsAndInjectIds(displayPageContent)
  }, [page, displayPageContent])
  const renderedHtml = renderedParsed.html

  const pageReader = useArticleReader({
    title: displayPageTitle,
    html: displayPageContent,
    contentKey: page?.id || slug,
  })

  useEffect(() => {
    if (!page?.id) return
    trackAnalyticsEvent({
      eventType: 'content_view',
      targetId: page.id,
      targetTitle: page.title || page.slug || '',
      category: 'page',
      uid: user?.uid || '',
    })
  }, [page?.id, page?.title, page?.slug, user?.uid])

  useEffect(() => {
    if (!page && (slug === 'kvs-nvs' || slug === 'kvs' || slug === 'emrs' || slug === 'upessc')) {
      const targetHash = slug === 'emrs' ? '/emrs' : slug === 'upessc' ? '/upessc' : '/kvs-nvs'
      if (onOpenPath) {
        onOpenPath(targetHash)
      } else {
        navigateToPath(targetHash, { replace: true })
      }
    }
  }, [page, slug, onOpenPath])

  if (!page && (slug === 'kvs-nvs' || slug === 'kvs' || slug === 'emrs' || slug === 'upessc')) {
    return null
  }


  if (!page) {
    if (contentLoading || !pagesLoaded) {
      return (
        <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton-line" style={{ width: '40%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '80%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
          <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
            {t.loading || 'सामग्री लोड हो रही है…'}
          </p>
        </article>
      )
    }

    return (
      <header className="page-head">
        <h1>{t.notFoundTitle}</h1>
        <p className="lede">{t.notFoundText}</p>
        <button type="button" className="text-button" onClick={onHome}>
          {t.notFoundAction}
        </button>
      </header>
    )
  }

  if (loadingMenus && (!page.pageMenus || page.pageMenus.length === 0)) {
    return (
      <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
        <div className="skeleton-line" style={{ width: '40%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
        <div className="skeleton-line" style={{ width: '80%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
        <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
          {t.loading || 'सामग्री लोड हो रही है…'}
        </p>
      </article>
    )
  }

  const hasPageHtml = hasMeaningfulHtml(page.content)
  const hasPageMenus = Array.isArray(page.pageMenus) && page.pageMenus.length > 0
  const isMainContentEnabled = page.showMainContent !== false

  const mainPageArticleNode =
    isMainContentEnabled && (hasPageHtml || (!hasPageMenus && !page.interactiveCard?.enabled)) ? (
      <article
        className={`panel article-panel article-${pageReader.viewMode}-view`}
        ref={pageReader.articleRef}
        onDoubleClick={pageReader.handleDoubleClick}
        style={{
          paddingTop: 10,
          position: 'relative',
          overflow: 'hidden',
          marginBottom: hasPageMenus ? 6 : undefined,
          ...(pageReader.viewMode === 'mobile'
            ? { '--post-mobile-zoom': pageReader.mobileZoomScale }
            : {}),
        }}
      >
        {translatingEn ? <div className="sw-tr-progress-line" aria-hidden="true" /> : null}
        {!page.interactiveCard?.enabled && !hasPageMenus ? (
          <header className="article-head" style={{ marginTop: 0 }}>
            <div className="article-head-top-row">
              <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(1.3rem, 2.3vw, 1.85rem)', flex: 1, minWidth: 0 }}>
                {displayPageTitle}
              </h1>
              {pageReader.headerActions}
            </div>
          </header>
        ) : null}
          {hasPageHtml ? (
            <>
              <TocJumpPills headings={renderedParsed.headings} />
              <div
                ref={(el) => {
                  if (el) adjustNarrowFloatedImages(el)
                }}
                className="article-prose"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              onClick={(e) => {
                if (
                  handleTemplateCardClick(e, {
                    onOpenHtmlPopup: setActiveHtmlPopup,
                    shareContext: [displayPageTitle || page?.title].filter(Boolean),
                  })
                ) {
                  return
                }
                const pdfBtn = e.target.closest('[data-sw-pdf-preview]')
                if (pdfBtn) {
                  e.preventDefault()
                  const pdfUrl = pdfBtn.getAttribute('data-url') || ''
                  if (pdfUrl && pdfUrl !== '#') {
                    window.dispatchEvent(
                      new CustomEvent('swadhyay:open-pdf', {
                        detail: {
                          title: pdfBtn.getAttribute('data-title') || 'PDF दस्तावेज़',
                          url: pdfUrl,
                          fileName: pdfBtn.getAttribute('data-filename') || '',
                        },
                      }),
                    )
                  }
                  return
                }
                const htmlBtn = e.target.closest('[data-sw-html-toggle]')
                if (htmlBtn) {
                  e.preventDefault()
                  const containerTitle = getEnclosingContainerTitle(htmlBtn)
                  setActiveHtmlPopup({
                    title: containerTitle || htmlBtn.getAttribute('data-title') || 'HTML',
                    html:
                      decodeUtf8B64(htmlBtn.getAttribute('data-raw-html-b64')) ||
                      htmlBtn.getAttribute('data-raw-html') ||
                      '',
                  })
                  return
                }
                const shareBtn = e.target.closest('[data-sw-share-btn]')
                if (shareBtn) {
                  e.preventDefault()
                  const rawShareUrl = shareBtn.getAttribute('data-share-url') || ''
                  const shareUrl =
                    rawShareUrl && rawShareUrl !== '#'
                      ? new URL(rawShareUrl, window.location.origin).href
                      : window.location.href
                  const shareTitle = shareBtn.getAttribute('data-share-title') || document.title
                  if (navigator.share) {
                    navigator.share({ title: shareTitle, url: shareUrl }).catch(() => {})
                  } else if (navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(shareUrl).then(() => {
                      const labelEl = shareBtn.querySelector('span')
                      if (labelEl) {
                        const prev = labelEl.textContent
                        labelEl.textContent = 'कॉपी हुआ ✓'
                        setTimeout(() => {
                          labelEl.textContent = prev
                        }, 1600)
                      }
                    }).catch(() => {})
                  }
                  return
                }
                const link = e.target.closest('a')
                if (!link) return
                const rawHref = link.getAttribute('href') || ''
                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                  return
                }
                const internalPath = resolveInternalPath(rawHref)
                if (internalPath && onOpenPath) {
                  e.preventDefault()
                  const containerTitle = getEnclosingContainerTitle(link)
                  const sectionLabel = displayPageTitle || page?.title || ''
                  const btnLabel = link.textContent?.replace(/\s+/g, ' ').trim() || ''
                  const postShareTitle = formatPostShareBreadcrumbs([
                    sectionLabel,
                    containerTitle,
                    btnLabel,
                  ])
                  onOpenPath(
                    internalPath,
                    containerTitle || postShareTitle
                      ? { state: { containerTitle, postShareTitle } }
                      : undefined,
                  )
                }
              }}
            />
            </>
          ) : null}
          {pageReader.floatingBar}
        </article>
      ) : null

  return (
    <>
      <PageMenuBar
        page={page}
        lang={t?.locale === 'hi' || t?.lang === 'hi' || t?.nav?.home === 'होम' ? 'hi' : 'en'}
        onOpenPath={onOpenPath}
        mainPageContentNode={hasPageMenus ? mainPageArticleNode : null}
      />
      {isMainContentEnabled && page.interactiveCard?.enabled && !hasPageMenus ? (
        <Suspense fallback={null}>
          <InteractiveInfoCard card={page.interactiveCard} />
        </Suspense>
      ) : null}
      {!hasPageMenus ? mainPageArticleNode : null}
      {page.allowComments === 'allow' ? (
        <Suspense fallback={null}>
          <PostCommentsSection
            post={{ id: `page_${page.id}`, title: page.title, slug: page.slug }}
          />
        </Suspense>
      ) : null}
      {activeHtmlPopup ? (
        <Suspense fallback={null}>
          <SwHtmlViewerModal item={activeHtmlPopup} onClose={() => setActiveHtmlPopup(null)} />
        </Suspense>
      ) : null}
    </>
  )
}


function Profile({ t, user, profile, quizResults = [], onSignIn, onProfileUpdated }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [studentCode, setStudentCode] = useState(() => getOrCreateStudentCode())
  const [customCodeInput, setCustomCodeInput] = useState('')
  const [customCodeBusy, setCustomCodeBusy] = useState(false)
  const [customCodeStatus, setCustomCodeStatus] = useState(null)
  const [showRestoreBox, setShowRestoreBox] = useState(false)
  const [codeInput, setCodeInput] = useState('')
  const [codeMsg, setCodeMsg] = useState('')
  const [guestNameInput, setGuestNameInput] = useState(() => getStoredStudentName())
  const [guestProfile, setGuestProfile] = useState(() => readLocalGuestProfile())
  const [guestSaveBusy, setGuestSaveBusy] = useState(false)
  const [guestSaveStatus, setGuestSaveStatus] = useState('')
  const [form, setForm] = useState(() => ({
    displayName: profile?.displayName || user?.displayName || '',
    studyClass: profile?.studyClass || '',
    targetExam: profile?.targetExam || '',
    phone: profile?.phone || '',
    bio: profile?.bio || '',
  }))

  useEffect(() => {
    const syncIdentity = () => {
      setStudentCode(getOrCreateStudentCode())
      const storedName = getStoredStudentName()
      if (storedName) setGuestNameInput(storedName)
    }
    window.addEventListener('swadhyay_student_code_changed', syncIdentity)
    window.addEventListener('swadhyay_student_name_changed', syncIdentity)
    return () => {
      window.removeEventListener('swadhyay_student_code_changed', syncIdentity)
      window.removeEventListener('swadhyay_student_name_changed', syncIdentity)
    }
  }, [])

  useEffect(() => {
    if (user || codeInput.length !== 6) return undefined
    let active = true
    lookupStudentRecordById(codeInput)
      .then(({ exists, name: foundName }) => {
        if (!active) return
        if (foundName) {
          setGuestNameInput(foundName)
          setCodeMsg(`इस Unique ID से जुड़ा नाम मिला: ${foundName}`)
        } else if (exists) {
          setCodeMsg('यह Unique ID डेटाबेस में मौजूद है (नाम अभी सेट नहीं है)')
        } else {
          setCodeMsg('इस Unique ID पर कोई पुराना रिकॉर्ड नहीं मिला (नई ID के रूप में उपयोग होगी)')
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [codeInput, user])

  if (!user) {
    return (
      <section className="panel" style={{ maxWidth: 520, margin: '24px auto', padding: '32px 24px', borderRadius: 16 }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 8 }}>विद्यार्थी प्रोफ़ाइल (Student Profile)</h2>
        <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.9rem', lineHeight: 1.55, marginBottom: 18 }}>
          इस समय आपकी Unique ID <strong>{studentCode}</strong> है, आप इसकी जगह अपनी इच्छा से 6 या 8 अंकों का कोई अन्य नंबर भी अंकित कर सकते हैं। इस आईडी की मदद से आप नए डिवाइस/ब्राउज़र पर स्वाध्याय की रैंक, बुकमार्क, प्रोग्रेस रिपोर्ट, डाउनलोड आदि को एक्सेस कर सकते हैं।
        </p>

        <div
          style={{
            marginBottom: 18,
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid var(--border, #cbd5e1)',
            background: 'var(--bg-soft, rgba(37, 99, 235, 0.08))',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', fontWeight: 600 }}>
                आपकी 6-अंकीय Unique ID
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, letterSpacing: '1.5px', marginTop: 2 }}>
                {studentCode}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  try {
                    navigator.clipboard?.writeText(studentCode)
                    setCodeMsg('Unique ID कॉपी हो गई!')
                    setTimeout(() => setCodeMsg(''), 2000)
                  } catch {}
                }}
              >
                कॉपी करें
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  const next = !showRestoreBox
                  setShowRestoreBox(next)
                  setCodeMsg('')
                  setCustomCodeStatus(null)
                  if (next) {
                    setCustomCodeInput('')
                    setCodeInput('')
                    setGuestNameInput('')
                    setGuestProfile({ studyClass: '', targetExam: '', phone: '', bio: '' })
                    setGuestSaveStatus('')
                  }
                }}
              >
                {showRestoreBox ? 'नई ID बनाएँ' : 'पुरानी ID वापस लाएँ'}
              </button>
            </div>
          </div>
          <p style={{ margin: '6px 0 10px', fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
            {showRestoreBox
              ? 'अपनी पुरानी 6 या 8 अंकों की Unique ID डालकर अपना पुराना नाम, प्रोफ़ाइल, बुकमार्क और प्रोग्रेस वापस लाएँ।'
              : 'इस Unique ID को संभाल कर रखें। आप अपनी इच्छा से कोई भी 6 या 8 अंकों की नई Unique ID भी सेट कर सकते हैं।'}
          </p>

          {!showRestoreBox ? (
            <>
              <form
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                onSubmit={async (e) => {
              e.preventDefault()
              const clean = customCodeInput.replace(/\D/g, '').slice(0, 8)
              if (!/^(?:\d{6}|\d{8})$/.test(clean)) {
                setCustomCodeStatus({
                  type: 'error',
                  text: 'कृपया ठीक 6 या 8 अंकों की Unique ID दर्ज करें।',
                })
                return
              }
              if (clean === studentCode) {
                setCustomCodeStatus({
                  type: 'success',
                  text: `यह (${clean}) पहले से आपकी वर्तमान Unique ID है।`,
                })
                return
              }
              setCustomCodeBusy(true)
              setCustomCodeStatus(null)
              try {
                const taken = await isStudentCodeTaken(clean)
                if (taken) {
                  setCustomCodeStatus({
                    type: 'error',
                    text: 'कृपया अन्य नंबर फीड करें, यह आईडी अन्य यूजर को पहले से ही आवंटित की जा चुकी है।',
                  })
                  return
                }
                const saved = saveStudentCode(clean)
                if (saved) {
                  await claimStudentCode(saved, guestNameInput)
                  await Promise.all([
                    syncBookmarksForStudentCode(saved, { clearIfEmpty: true }).catch(() => null),
                    syncDownloadsForStudentCode(saved, { clearIfEmpty: true }).catch(() => null),
                  ])
                  setStudentCode(saved)
                  setCustomCodeInput('')
                  setCustomCodeStatus({
                    type: 'success',
                    text: `आपकी नई Unique ID ${saved} सफलतापूर्वक सेव हो गई है!`,
                  })
                  if (typeof onProfileUpdated === 'function') onProfileUpdated()
                }
              } catch {
                setCustomCodeStatus({
                  type: 'error',
                  text: 'Unique ID जाँचने में समस्या आई। कृपया पुनः प्रयास करें।',
                })
              } finally {
                setCustomCodeBusy(false)
              }
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              value={customCodeInput}
              onChange={(e) => {
                setCustomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 8))
                if (customCodeStatus) setCustomCodeStatus(null)
              }}
              placeholder="अपनी इच्छा से 6 या 8 अंकों का नंबर फीड करें"
              maxLength={8}
              disabled={customCodeBusy}
              style={{
                flex: 1,
                minWidth: 210,
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid var(--border, #cbd5e1)',
                background: 'var(--surface, #fff)',
                color: 'var(--text, #0f172a)',
                fontSize: '0.86rem',
              }}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={customCodeBusy}
              style={{
                padding: '7px 16px',
                borderRadius: 8,
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: customCodeBusy ? 'not-allowed' : 'pointer',
              }}
            >
              {customCodeBusy ? 'जाँच हो रही है...' : 'सेव करें'}
            </button>
          </form>

          {customCodeStatus ? (
            <p
              role="status"
              style={{
                margin: '6px 0 0',
                fontSize: '0.82rem',
                color: customCodeStatus.type === 'error' ? '#dc2626' : '#16a34a',
                fontWeight: 600,
              }}
            >
              {customCodeStatus.text}
            </p>
          ) : null}
            </>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="text"
                inputMode="numeric"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="पुरानी 6 या 8 अंकों की Unique ID डालें"
                maxLength={8}
                style={{
                  flex: 1,
                  minWidth: 160,
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--border, #cbd5e1)',
                  background: 'var(--surface, #fff)',
                  color: 'var(--text, #0f172a)',
                  fontSize: '0.86rem',
                }}
              />
              <button
                type="button"
                className="text-button"
                onClick={async () => {
                  const saved = saveStudentCode(codeInput)
                  if (saved) {
                    setStudentCode(saved)
                    setCodeInput('')
                    const [foundName, restoredProfile] = await Promise.all([
                      lookupStudentNameById(saved).catch(() => ''),
                      syncGuestProfileForStudentCode(saved, { clearIfEmpty: true }).catch(() => null),
                      syncBookmarksForStudentCode(saved, { clearIfEmpty: true }).catch(() => null),
                      syncDownloadsForStudentCode(saved, { clearIfEmpty: true }).catch(() => null),
                    ])
                    if (restoredProfile) {
                      setGuestProfile({
                        studyClass: restoredProfile.studyClass || '',
                        targetExam: restoredProfile.targetExam || '',
                        phone: restoredProfile.phone || '',
                        bio: restoredProfile.bio || '',
                      })
                      if (!foundName && restoredProfile.displayName) {
                        saveStudentName(restoredProfile.displayName)
                        setGuestNameInput(restoredProfile.displayName)
                      }
                    }
                    if (foundName) {
                      saveStudentName(foundName)
                      setGuestNameInput(foundName)
                      setCodeMsg(`Unique ID ${saved} लागू हो गई! जुड़ा नाम: ${foundName}`)
                    } else {
                      setCodeMsg(`Unique ID ${saved} लागू हो गई!`)
                    }
                    if (typeof onProfileUpdated === 'function') onProfileUpdated()
                  } else {
                    setCodeMsg('कृपया सही 6-अंकीय Unique ID डालें')
                  }
                }}
              >
                लागू करें
              </button>
            </div>
          )}

          {codeMsg ? (
            <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#16a34a', fontWeight: 600 }}>
              {codeMsg}
            </p>
          ) : null}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const n = guestNameInput.trim()
            if (!n) return
            setGuestSaveBusy(true)
            setGuestSaveStatus('')
            try {
              saveStudentName(n)
              await saveGuestProfileByCode(studentCode, {
                displayName: n,
                ...guestProfile,
              })
              setGuestSaveStatus('प्रोफ़ाइल सफलतापूर्वक सेव हो गई!')
              if (typeof onProfileUpdated === 'function') onProfileUpdated()
            } finally {
              setGuestSaveBusy(false)
            }
          }}
          style={{ display: 'grid', gap: 14 }}
        >
          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>आपका नाम (Your Name) *</span>
            <input
              name="name"
              type="text"
              value={guestNameInput}
              onChange={(e) => setGuestNameInput(e.target.value)}
              placeholder="उदा. राहुल शर्मा"
              required
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--surface, #fff)', color: 'var(--text, #0f172a)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Qualification</span>
            <input
              type="text"
              value={guestProfile.studyClass}
              onChange={(e) => setGuestProfile((p) => ({ ...p, studyClass: e.target.value }))}
              placeholder="उदा. B.A. / M.A. / B.Ed. / PGT / Class 12"
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--surface, #fff)', color: 'var(--text, #0f172a)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Target exam</span>
            <input
              type="text"
              value={guestProfile.targetExam}
              onChange={(e) => setGuestProfile((p) => ({ ...p, targetExam: e.target.value }))}
              placeholder="उदा. KVS / EMRS / UPESSC / UPSC"
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--surface, #fff)', color: 'var(--text, #0f172a)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>फ़ोन नंबर (वैकल्पिक)</span>
            <input
              type="tel"
              value={guestProfile.phone}
              onChange={(e) => setGuestProfile((p) => ({ ...p, phone: e.target.value }))}
              placeholder="मोबाइल नंबर (वैकल्पिक)"
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--surface, #fff)', color: 'var(--text, #0f172a)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 5 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>परिचय (Bio)</span>
            <textarea
              rows={3}
              value={guestProfile.bio}
              onChange={(e) => setGuestProfile((p) => ({ ...p, bio: e.target.value }))}
              placeholder="अपने बारे में संक्षिप्त जानकारी..."
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border, #cbd5e1)', background: 'var(--surface, #fff)', color: 'var(--text, #0f172a)', resize: 'vertical' }}
            />
          </label>

          {guestSaveStatus ? (
            <p role="status" style={{ margin: 0, fontSize: '0.84rem', color: '#16a34a', fontWeight: 600 }}>
              {guestSaveStatus}
            </p>
          ) : null}

          <div>
            <button
              type="submit"
              className="button is-primary"
              disabled={guestSaveBusy}
              style={{ padding: '9px 22px', borderRadius: 999, fontWeight: 700, cursor: guestSaveBusy ? 'not-allowed' : 'pointer' }}
            >
              {guestSaveBusy ? 'सेव हो रहा है...' : 'प्रोफ़ाइल सेव करें'}
            </button>
          </div>
        </form>
      </section>
    )
  }

  const displayName = profile?.displayName || user.displayName || user.email || 'Student'
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const totalPoints = Math.round(
    quizResults.reduce((sum, r) => sum + Number(r.score ?? r.marksObtained ?? 0), 0),
  )

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setSaveMsg('')
    try {
      await updateStudentProfile(user.uid, form)
      setSaveMsg('प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई!')
      setEditing(false)
      if (typeof onProfileUpdated === 'function') {
        onProfileUpdated()
      }
    } catch (err) {
      setSaveMsg(err?.message || 'प्रोफ़ाइल सेव करने में त्रुटि।')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <article className="profile-card">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            className="avatar"
            style={{ objectFit: 'cover' }}
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="avatar" aria-hidden="true">
            {initials || 'U'}
          </span>
        )}
        <div style={{ flex: 1 }}>
          <h2 className="profile-name">{displayName}</h2>
          <p className="lede">
            {user.email}
            {profile?.role ? ` · ${profile.role}` : ''}
            {` · Unique ID: ${studentCode}`}
          </p>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            if (!editing) {
              setForm({
                displayName: profile?.displayName || user?.displayName || '',
                studyClass: profile?.studyClass || '',
                targetExam: profile?.targetExam || '',
                phone: profile?.phone || '',
                bio: profile?.bio || '',
              })
            }
            setEditing((v) => !v)
          }}
        >
          {editing ? 'रद्द करें' : 'प्रोफ़ाइल संपादित करें'}
        </button>
      </article>

      {saveMsg ? <p className="focus-banner">{saveMsg}</p> : null}

      {editing ? (
        <form className="panel" onSubmit={handleSave} style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>पूरा नाम</span>
            <input
              type="text"
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              required
              style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>{t.fieldClass}</span>
            <input
              type="text"
              placeholder="उदा. B.A. / M.A. / B.Ed. / PGT / Class 12"
              value={form.studyClass}
              onChange={(e) => setForm((f) => ({ ...f, studyClass: e.target.value }))}
              style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>{t.fieldTarget}</span>
            <input
              type="text"
              placeholder="उदा. KVS / EMRS / UPESSC / UPSC"
              value={form.targetExam}
              onChange={(e) => setForm((f) => ({ ...f, targetExam: e.target.value }))}
              style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>फ़ोन नंबर (वैकल्पिक)</span>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>परिचय (Bio)</span>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
              style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </label>
          <div>
            <button type="submit" className="auth-btn" disabled={saving}>
              {saving ? 'सेव हो रहा है…' : 'प्रोफ़ाइल सेव करें'}
            </button>
          </div>
        </form>
      ) : (
        <div className="meta-grid">
          <article className="meta-item">
            <span>{t.fieldClass}</span>
            <strong>{profile?.studyClass || 'सेट नहीं है'}</strong>
          </article>
          <article className="meta-item">
            <span>{t.fieldTarget}</span>
            <strong>{profile?.targetExam || 'सेट नहीं है'}</strong>
          </article>
          <article className="meta-item">
            <span>Quiz Attempts</span>
            <strong>{quizResults.length}</strong>
          </article>
          <article className="meta-item">
            <span>{t.fieldPoints}</span>
            <strong>
              {totalPoints} {t.pointsSuffix}
            </strong>
          </article>
        </div>
      )}
    </>
  )
}

function Leaderboard({ t, user, profile, leaderboardList = [], onSignIn }) {
  const [entries, setEntries] = useState(leaderboardList)
  const [loading, setLoading] = useState(!PAUSE_GLOBAL_LEADERBOARD && leaderboardList.length === 0)

  useEffect(() => {
    if (PAUSE_GLOBAL_LEADERBOARD) {
      setEntries([])
      setLoading(false)
      return undefined
    }
    let active = true
    if (leaderboardList.length > 0) {
      setEntries(leaderboardList)
      setLoading(false)
      return undefined
    }
    setLoading(true)
    listLeaderboardEntries(user, profile)
      .then((list) => {
        if (active) setEntries(list)
      })
      .catch(() => {
        if (active) setEntries([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user, profile, leaderboardList])

  if (PAUSE_GLOBAL_LEADERBOARD) {
    return (
      <p className="empty">
        ऑल इंडिया रैंक (AIR) और लीडरबोर्ड अस्थायी रूप से रोके गए हैं। आप सामान्य रूप से क्विज़ हल कर सकते हैं।
      </p>
    )
  }
  if (loading) return <p className="empty">डेटा लोड हो रहा है…</p>
  if (entries.length === 0) {
    return (
      <p className="empty">
        अभी तक कोई क्विज़ स्कोर दर्ज नहीं हुआ है। लीडरबोर्ड में आने के लिए क्विज़ हल करें!
      </p>
    )
  }

  return (
    <div className="leaderboard-table-card">
      <div className="leaderboard-header-info">
        <h2 className="leaderboard-heading">🏆 AIR : All India Rank Leaderboard</h2>
        <p className="leaderboard-subheading">
          सभी क्विज़ में सम्मिलित कुल स्कोर के आधार पर रैंकिंग
        </p>
      </div>

      <div className="leaderboard-table-responsive">
        <table className="leaderboard-table">
          <thead>
            <tr>
              <th style={{ width: '44px', textAlign: 'center' }}>रैंक</th>
              <th style={{ textAlign: 'left' }}>नाम</th>
              <th style={{ width: '68px', textAlign: 'center' }}>स्कोर</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const rankBadges = {
                1: '👑',
                2: '🏆',
                3: '💎',
                4: '🥇',
                5: '🥈',
                6: '🥉',
                7: '🌟',
                8: '⭐',
                9: '✨',
                10: '★',
              }
              const medal = rankBadges[Number(entry.rank)] || ''
              return (
                <tr
                  key={entry.uid || entry.name}
                  className={entry.isCurrentUser ? 'leaderboard-row-me' : ''}
                >
                  <td style={{ textAlign: 'center' }}>
                    <span
                      className={`leaderboard-rank-badge ${
                        entry.rank === 1
                          ? 'leaderboard-rank-1'
                          : entry.rank === 2
                            ? 'leaderboard-rank-2'
                            : entry.rank === 3
                              ? 'leaderboard-rank-3'
                              : ''
                      }`}
                    >
                      {entry.rank}
                    </span>
                  </td>
                  <td style={{ textAlign: 'left' }}>
                    <div className="leaderboard-name-cell">
                      {medal ? (
                        <span className="leaderboard-name-medal" aria-hidden="true">
                          {medal}
                        </span>
                      ) : null}
                      <span className="leaderboard-name-text" style={{ fontWeight: entry.isCurrentUser ? '700' : '600' }}>
                        {entry.name}
                        {entry.isCurrentUser ? (
                          <span className="you-badge" style={{ marginLeft: 6 }}>
                            {t?.you || 'आप (You)'}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </td>
                  <td
                    style={{
                      textAlign: 'center',
                      fontWeight: '700',
                      color: 'var(--primary, #2563eb)',
                      fontSize: '0.95rem',
                    }}
                  >
                    {Math.trunc(Number(entry.score ?? 0))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Progress({ t, user, quizResults = [], onSignIn }) {

  if (quizResults.length === 0) {
    return (
      <p className="empty">
        आपने अभी तक कोई क्विज़ नहीं दिया है। प्रगति ट्रैक करने के लिए कोई क्विज़ शुरू करें!
      </p>
    )
  }

  const byCategory = new Map()
  quizResults.forEach((r) => {
    const key = String(r.category || r.subject || 'general').toLowerCase()
    const prev = byCategory.get(key) || { sumPct: 0, count: 0 }
    const totalMarks = Number(r.totalMarks || r.totalQuestions || 0)
    const score = Number(r.score ?? r.marksObtained ?? 0)
    const pct =
      Number.isFinite(Number(r.percentage))
        ? Number(r.percentage)
        : totalMarks > 0
          ? Math.max(0, Math.min(100, Math.round((score / totalMarks) * 100)))
          : 0
    byCategory.set(key, { sumPct: prev.sumPct + pct, count: prev.count + 1 })
  })

  const categories = Array.from(byCategory.entries()).map(([id, data]) => ({
    id,
    label: t.category[id] || id,
    value: Math.round(data.sumPct / data.count),
    attempts: data.count,
  }))

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="progress-list">
        {categories.map((item) => (
          <div key={item.id} className="progress-item">
            <div className="progress-label">
              <span>
                {item.label} ({item.attempts} attempts)
              </span>
              <span>{item.value}%</span>
            </div>
            <div
              className="meter"
              role="progressbar"
              aria-valuenow={item.value}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={item.label}
            >
              <div className="meter-fill" style={{ width: `${item.value}%` }} />
            </div>
          </div>
        ))}
      </div>

      <section className="panel">
        <h2>हाल के क्विज़ प्रयास</h2>
        <div className="list">
          {quizResults.slice(0, 10).map((r) => (
            <div key={r.id} className="row static-row">
              <span className="tone tone-amber">
                <Icon name="trophy" size={18} />
              </span>
              <span className="row-copy">
                <span className="row-title">{r.quizTitle || r.quizId || 'Quiz Attempt'}</span>
                <span className="row-meta">
                  Score: {r.score ?? r.marksObtained ?? 0}
                  {r.totalMarks ? ` / ${r.totalMarks}` : ''} ·{' '}
                  {formatDate(r.submittedAt || r.createdAt)}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Bookmarks({ user, profile, onOpenPath, onToggleBookmark, onSignIn, publishedQuizzes = [], activeTab = 'questions' }) {
  const [showQuizModal, setShowQuizModal] = useState(false)
  const [resolvedBookmarks, setResolvedBookmarks] = useState(null)
  const [bookmarkVersion, setBookmarkVersion] = useState(0)
  const [selectedOptions, setSelectedOptions] = useState({})
  const [selectedSection, setSelectedSection] = useState('quiz')
  const [masteredNotice, setMasteredNotice] = useState('')
  const { containerRef: bmkOneLinerRef, zoomScale: bmkOneLinerZoomScale } = usePinchZoom({
    initialScale: 1,
    enabled: activeTab === 'oneliner',
    resetKey: activeTab,
  })

  useEffect(() => {
    const refresh = () => setBookmarkVersion((v) => v + 1)
    window.addEventListener(BOOKMARK_CHANGED_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(BOOKMARK_CHANGED_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const saved = useMemo(() => {
    void bookmarkVersion
    return getEffectiveBookmarks(user?.uid, profile?.bookmarks)
  }, [profile?.bookmarks, user?.uid, bookmarkVersion])

  // Automatically resolve missing options from Firestore if bookmarks don't have them yet
  useEffect(() => {
    setResolvedBookmarks(null)
    let active = true
    const needsResolution = saved.some(
      (b) => b.type === 'question' && (!Array.isArray(b.options) || b.options.length < 2 || !b.options.some(Boolean)),
    )
    if (needsResolution && user?.uid) {
      resolveQuestionBookmarks(user.uid, saved).then((updated) => {
        if (active && Array.isArray(updated)) {
          setResolvedBookmarks(updated)
        }
      })
    }
    return () => {
      active = false
    }
  }, [saved, user?.uid])

  const activeBookmarks = resolvedBookmarks || saved

  if (activeBookmarks.length === 0) {
    return (
      <p className="empty">
        अभी कोई बुकमार्क सहेजा नहीं गया है। किसी भी क्विज़ के प्रश्न पर &ldquo;Bookmark&rdquo; करके या पोस्ट को सेव करके यहाँ देखें।
      </p>
    )
  }

  // Resolve question bookmarks with options and correct answers
  const questionBookmarks = activeBookmarks
    .filter((b) => b.type === 'question')
    .map((b) => resolveBookmarkQuestion(b, publishedQuizzes))

  const quizSectionBookmarks = questionBookmarks.filter((q) => q.itemType === 'quiz')
  const practiceSectionBookmarks = questionBookmarks.filter((q) => q.itemType === 'practice')
  const ncertSectionBookmarks = questionBookmarks.filter((q) => q.itemType === 'ncert')

  const sectionBuckets = [
    { key: 'quiz', label: 'Quiz', icon: ClipboardCheck, items: quizSectionBookmarks },
    { key: 'practice', label: 'Practice', icon: FileText, items: practiceSectionBookmarks },
    { key: 'ncert', label: 'NCERT', icon: BookOpen, items: ncertSectionBookmarks },
  ]
  const activeBucket = sectionBuckets.find((b) => b.key === selectedSection) || sectionBuckets[0]
  const visibleSectionQuestions = activeBucket.items

  const oneLinerBookmarks = activeBookmarks.filter((b) => b.type === 'oneliner')

  const otherBookmarks = activeBookmarks.filter((b) => b.type !== 'question' && b.type !== 'oneliner')

  return (
    <div className="bmk-page-container">
      {activeTab === 'oneliner' ? (
        <div
          className="bmk-questions-section bmk-oneliner-section"
          ref={bmkOneLinerRef}
        >
          <h3 className="bmk-section-title">
            Bookmarked 1 Liner ({oneLinerBookmarks.length})
          </h3>
          {oneLinerBookmarks.length === 0 ? (
            <p className="empty">
              अभी कोई 1-Liner या प्रश्न बुकमार्क नहीं किया गया है।
            </p>
          ) : (
            <div
              className="bmk-questions-list bmk-oneliner-list"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                '--oneliner-zoom': bmkOneLinerZoomScale,
              }}
            >
              {oneLinerBookmarks.map((q, idx) => (
                <div
                  key={`bmk-ol-${q.id || idx}`}
                  className="bmk-question-card bmk-oneliner-card"
                  style={{
                    padding: '4px 0',
                    margin: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <div
                    className="bmk-q-text"
                    style={{
                      margin: 0,
                      padding: 0,
                      lineHeight: 1.35,
                      whiteSpace: 'pre-line',
                    }}
                  >
                    <span className="bmk-q-num" style={{ marginRight: 5 }}>
                      {idx + 1}.
                    </span>
                    <span
                      dangerouslySetInnerHTML={{
                        __html: renderMathInHtml(
                          formatExplanationText(q.questionText || q.title || ''),
                        ),
                      }}
                    />
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: 6,
                      width: '100%',
                      textAlign: 'right',
                    }}
                  >
                    <button
                      type="button"
                      className="bmk-q-remove-btn"
                      onClick={() => onToggleBookmark && onToggleBookmark(q)}
                      title="बुकमार्क हटाएँ"
                      aria-label="बुकमार्क हटाएँ"
                      style={{
                        width: 18,
                        height: 18,
                        padding: 0,
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.85rem',
                        lineHeight: 1,
                        borderRadius: '50%',
                      }}
                    >
                      ×
                    </button>
                    {q.answer ? (
                      <div
                        className="bmk-q-answer"
                        style={{
                          margin: 0,
                          padding: 0,
                          fontWeight: 600,
                          lineHeight: 1.35,
                          color: 'var(--accent, #16a34a)',
                        }}
                      >
                        {q.answer}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
      {/* 0. Three Category Boxes: Quiz, Practice, NCERT */}
      <div className="bmk-section-boxes">
        {sectionBuckets.map((bucket) => {
          const isActive = bucket.key === activeBucket.key
          const BucketIcon = bucket.icon
          return (
            <button
              key={bucket.key}
              type="button"
              className={`bmk-section-box ${isActive ? 'is-active' : ''}`}
              onClick={() => setSelectedSection(bucket.key)}
            >
              <span className="bmk-section-box-icon">
                <BucketIcon size={18} />
              </span>
              <span className="bmk-section-box-info">
                <span className="bmk-section-box-title">{bucket.label}</span>
                <span className="bmk-section-box-count">{bucket.items.length} प्रश्न</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* 2. Top Button to Start Quiz of Selected Box's Bookmarked Questions */}
      {masteredNotice ? (
        <div
          role="status"
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid #10b981',
            color: '#065f46',
            fontWeight: 700,
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <span>{masteredNotice}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => setMasteredNotice('')}
            aria-label="Close notice"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ) : null}

      {visibleSectionQuestions.length > 0 ? (
        <div className="bmk-top-action-bar">
          <button
            type="button"
            className="btn-primary bmk-start-quiz-btn"
            onClick={() => setShowQuizModal(true)}
          >
            <Icon name="bookmark" size={18} />
            <span>Start {activeBucket.label} Quiz ({visibleSectionQuestions.length} प्रश्न)</span>
          </button>
        </div>
      ) : null}

      {/* 1. Bookmarked Questions List for Selected Box */}
      {visibleSectionQuestions.length > 0 ? (
        <div className="bmk-questions-section">
          <h3 className="bmk-section-title">
            {activeBucket.label} — बुकमार्क किए गए प्रश्न ({visibleSectionQuestions.length})
          </h3>
          <div className="bmk-questions-list">
            {visibleSectionQuestions.map((q, idx) => {
              const options = Array.isArray(q.options) ? q.options : []
              const correctOpt = Number(q.correctOption ?? 0)
              const qKey = q.id || `bmk-q-${idx}`
              const chosenOpt = selectedOptions[qKey]
              const isAnswered = chosenOpt !== undefined && chosenOpt !== null

              return (
                <div key={`bmk-q-${q.id || idx}`} className="bmk-question-card">
                  {/* Card Top Meta */}
                  <div className="bmk-q-head">
                    <div className="bmk-q-head-left">
                      <span className="bmk-q-num">Q{idx + 1}.</span>
                      {q.quizTitle ? (
                        <span className="bmk-q-source-tag">{q.quizTitle}</span>
                      ) : (
                        <span className="bmk-q-source-tag">{formatCategoryLabel(q.category) || 'क्विज़ प्रश्न'}</span>
                      )}
                      {q.savedAt ? (
                        <span className="bmk-q-date">· {formatDate(q.savedAt)}</span>
                      ) : null}
                      {Number(q.correctAttempts || 0) > 0 ? (
                        <span className="bmk-q-date" style={{ color: '#059669', fontWeight: 700 }}>
                          · सही: {Number(q.correctAttempts)}/3
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      className="bmk-remove-btn"
                      title="बुकमार्क हटाएं"
                      aria-label="Remove bookmark"
                      onClick={() => onToggleBookmark(q)}
                    >
                      <Icon name="x" size={16} />
                    </button>
                  </div>

                  {/* Question Text */}
                  <h4 className="bmk-q-title">
                    {q.questionText || q.title}
                  </h4>

                  {/* Options List (interactive: answer & explanation appear after selecting an option) */}
                  {options.length > 0 ? (
                    <div className="bmk-options-grid">
                      {options.map((opt, optIdx) => {
                        const isCorrect = isAnswered && optIdx === correctOpt
                        const isWrongSelected = isAnswered && optIdx === chosenOpt && optIdx !== correctOpt
                        const optLabel = ['A', 'B', 'C', 'D', 'E', 'F'][optIdx] || String(optIdx + 1)
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={isAnswered}
                            onClick={() => {
                              if (isAnswered) return
                              setSelectedOptions((prev) =>
                                prev[qKey] !== undefined ? prev : { ...prev, [qKey]: optIdx },
                              )
                              if (optIdx === correctOpt) {
                                void recordBookmarkedQuestionCorrectAttempt(
                                  user?.uid || '',
                                  activeBookmarks,
                                  q,
                                ).then((res) => {
                                  if (res?.removed) {
                                    setMasteredNotice(
                                      '🎉 बधाई हो! यह प्रश्न 3 बार सही हल हो गया, इसलिए बुकमार्क लिस्ट से स्वतः हटा दिया गया।',
                                    )
                                  }
                                })
                                if (!PAUSE_GLOBAL_LEADERBOARD) {
                                  const resolvedUid = user?.uid || ''
                                  const resolvedCode =
                                    getStoredStudentCode() ||
                                    (!resolvedUid ? getOrCreateStudentCode() : '')
                                  const resolvedName =
                                    getStoredStudentName() ||
                                    profile?.displayName ||
                                    profile?.name ||
                                    user?.displayName ||
                                    user?.email?.split('@')[0] ||
                                    'Student'
                                  void recordGlobalLeaderboardEntry({
                                    uid: resolvedUid,
                                    studentCode: resolvedCode,
                                    name: resolvedName,
                                    scoreDelta: 1,
                                  }).then((res) => {
                                    if (res) {
                                      try {
                                        window.dispatchEvent(new CustomEvent('swadhyay_quiz_completed'))
                                      } catch {}
                                    }
                                  })
                                }
                              }
                            }}
                            className={`bmk-option-row ${isCorrect ? 'is-correct' : ''} ${isWrongSelected ? 'is-wrong' : ''}`}
                          >
                            <span className="bmk-opt-badge">{optLabel}</span>
                            <span className="bmk-opt-text">{opt}</span>
                            {isCorrect ? (
                              <span className="bmk-correct-tag">
                                ✓ सही उत्तर
                              </span>
                            ) : isWrongSelected ? (
                              <span className="bmk-wrong-tag">
                                ✗ आपका उत्तर
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="bmk-no-opts-hint">
                      (विकल्प उपलब्ध नहीं)
                    </div>
                  )}

                  {/* Explanation shown only after selecting an option */}
                  {isAnswered && q.explanation ? (
                    <div className="bmk-explanation-card">
                      <strong>व्याख्या:</strong> {q.explanation}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <p className="empty" style={{ marginTop: 12 }}>
          {activeBucket.label} सेक्शन में अभी कोई बुकमार्क प्रश्न नहीं है।
        </p>
      )}

      {/* Other Saved Bookmarks (e.g. Posts, Articles) */}
      {otherBookmarks.length > 0 && (
        <div className="bmk-other-section" style={{ marginTop: questionBookmarks.length > 0 ? 24 : 0 }}>
          {questionBookmarks.length > 0 ? (
            <h3 className="bmk-section-title">अन्य सहेजे गए बुकमार्क ({otherBookmarks.length})</h3>
          ) : null}
          <div className="list">
            {otherBookmarks.map((item) => (
              <div key={`${item.type}-${item.id}`} className="row" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="text-button"
                  style={{ flex: 1, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}
                  onClick={() => {
                    if (item.path) onOpenPath(item.path)
                  }}
                >
                  <span className={`tone tone-${categoryTone[item.category] || 'navy'}`}>
                    <Icon name="bookmark" size={18} />
                  </span>
                  <span className="row-copy">
                    <span className="row-title">{item.title}</span>
                    <span className="row-meta">
                      {formatCategoryLabel(item.category) || 'Post'} · {formatDate(item.savedAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-label="Remove bookmark"
                  onClick={() => onToggleBookmark(item)}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bookmarked Quiz Modal (Normal Quiz Interface) */}
      {showQuizModal && visibleSectionQuestions.length > 0 ? (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <QuizRunnerModal
              quiz={{
                id: `bookmarked_${activeBucket.key}_quiz`,
                title: `${activeBucket.label} — बुकमार्क्ड प्रश्नों की क्विज़`,
                itemType: activeBucket.key,
                isCustomInlineQuiz: true,
                questions: visibleSectionQuestions,
                durationMinutes: Math.max(5, visibleSectionQuestions.length),
                showOneLiner: false,
              }}
              showOneLinerGlobal={false}
              quizCollection="quizzes"
              onClose={() => setShowQuizModal(false)}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
        </>
      )}
    </div>
  )
}

function Downloads({ user, profile }) {
  const [downloadVersion, setDownloadVersion] = useState(0)

  useEffect(() => {
    const refresh = () => setDownloadVersion((v) => v + 1)
    window.addEventListener(DOWNLOADS_CHANGED_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(DOWNLOADS_CHANGED_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const list = useMemo(() => {
    void downloadVersion
    return getEffectiveDownloads(user?.uid, profile?.downloads)
  }, [user?.uid, profile?.downloads, downloadVersion])
  if (list.length === 0) {
    return (
      <p className="empty">
        अभी तक कोई PDF या नोट्स डाउनलोड नहीं किए गए हैं। जब आप नोट्स, NCERT या PYQ खोलेंगे तो वे यहाँ दिखाई देंगे।
      </p>
    )
  }

  return (
    <ul className="list static-list">
      {list.map((item) => (
        <li key={`${item.type}-${item.id}`} className="row static-row">
          <a
            href={item.url || '#'}
            target={item.url ? '_blank' : undefined}
            rel={item.url ? 'noopener noreferrer' : undefined}
            style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', color: 'inherit', width: '100%' }}
          >
            <span className={`tone tone-${categoryTone[item.category] || 'teal'}`}>
              <Icon name="download" size={18} />
            </span>
            <span className="row-copy">
              <span className="row-title">{item.title}</span>
              <span className="row-meta">
                {item.type?.toUpperCase() || 'PDF'} · {formatDate(item.downloadedAt)}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}

function Help() {
  return (
    <div className="faq">
      <article>
        <h2>स्वाध्याय - Swadhyay.in वेबसाइट के बेहतर उपयोग हेतु सामान्य विवरण</h2>
      </article>

      <article>
        <h2>1. क्विज़ टाइटल के आगे टिक (✓ / ✓✓) लगना (Quiz Completion Indicator)</h2>
        <p>
          जब आप किसी भी क्विज़ को हल करके सबमिट (Submit) करते हैं, तो उस क्विज़ कार्ड के टाइटल के ठीक आगे हरे रंग का टिक (✓) अपने-आप लग जाता है।
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>1 बार सबमिट करने पर:</strong> टाइटल के आगे 1 हरा टिक (✓) दिखाई देता है।
          </li>
          <li>
            <strong>2 या अधिक बार सबमिट करने पर:</strong> टाइटल के आगे 2 हरे टिक (✓✓) दिखाई देते हैं।
          </li>
          <li>
            <strong>लाभ:</strong> बहुत सारी क्विज़ के बीच आपको अलग से याद नहीं रखना पड़ता कि आपने कौन-सी क्विज़ हल कर ली है और किसका दोहराव (Revision) करना बाकी है।
          </li>
        </ul>
      </article>

      <article>
        <h2>2. क्विज़ प्रश्नों और 1-लाइनर (One-Liner) को बुकमार्क करना</h2>
        <p>
          अभ्यास के दौरान जो प्रश्न कठिन लगें या परीक्षा के लिए अत्यंत महत्वपूर्ण हों, उन्हें आप बाद में पढ़ने के लिए बुकमार्क कर सकते हैं-
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>क्विज़ प्रश्न (MCQ) बुकमार्क करना:</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>क्विज़ हल करते समय या क्विज़ सबमिट करने के बाद रिव्यू करते समय किसी भी प्रश्न पर मौजूद Bookmark बटन पर क्लिक करें।</li>
              <li>वह प्रश्न आपके बुकमार्क कलेक्शन में सेव हो जाएगा। दोबारा क्लिक करने पर बुकमार्क हट जाता है।</li>
            </ul>
          </li>
          <li>
            <strong>1-लाइनर (One-Liner) पढ़ना और बुकमार्क करना:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>हर क्विज़ कार्ड के ऊपर दाईं ओर &lsquo;1 लाइनर&rsquo; बटन होता है। इस पर क्लिक करने से उस क्विज़ के सभी प्रश्न और उनके सही उत्तर सीधे वन-लाइनर रूप में खुल जाते हैं।</li>
              <li>किसी भी महत्वपूर्ण वन-लाइनर प्रश्न के आगे दिए गए बुकमार्क आइकन को दबाकर आप उसे सेव कर सकते हैं।</li>
            </ul>
          </li>
        </ul>
      </article>

      <article>
        <h2>3. Student Dashboard (छात्र डैशबोर्ड) से क्विक रिवीजन (Quick Revision)</h2>
        <p>
          वेबसाइट के दाईं ओर Student Dashboard से आप अपने सेव किये गए प्रश्नों व वन लाइनर का क्विक रिवीजन कर सकते हैं-
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>(A) बुकमार्क प्रश्न (Bookmarked Questions):</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>डैशबोर्ड में &lsquo;बुकमार्क प्रश्न&rsquo; पर क्लिक करें।</li>
              <li>यहाँ आपके द्वारा सेव किए गए सभी MCQ प्रश्न उनके चारों विकल्पों, ✓ सही उत्तर के हरे हाइलाइट और व्याख्या (Explanation) के साथ एक सूची में दिखते हैं।</li>
              <li>
                <strong>बुकमार्क प्रश्नों की अलग क्विज़ (Custom Quiz):</strong> इस पेज पर सबसे ऊपर Start Quiz of Bookmarked Qsns बटन मिलता है। इस पर क्लिक करके आप अपने ही बुकमार्क किए गए प्रश्नों का एक कस्टम टेस्ट दे सकते हैं।
              </li>
            </ul>
          </li>
          <li>
            <strong>(B) Bookmarked One Liner:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>डैशबोर्ड में &lsquo;Bookmarked 1 Liner&rsquo; पर क्लिक करें।</li>
              <li>यहाँ आपके द्वारा सेव किए गए सभी वन-लाइनर प्रश्न और उनके उत्तर एक कॉम्पैक्ट लिस्ट में दिखते हैं — परीक्षा से ठीक पहले कम समय में क्विक रिवीजन के लिए यह सबसे उपयोगी है।</li>
              <li>जिस प्रश्न का रिवीजन पूरा हो जाए, उसके पास बने × बटन से आप उसे बुकमार्क लिस्ट से हटा भी सकते हैं।</li>
            </ul>
          </li>
        </ul>
      </article>

      <article>
        <h2>4. क्विज़ में कन्फेटी (Confetti) और ध्वनि (Sound) की सुविधा</h2>
        <p>
          क्विज़ हल करते समय अभ्यास को अधिक रोचक, इंटरैक्टिव और उत्साहवर्धक बनाने के लिए हर प्रश्न के उत्तर पर तुरंत विज़ुअल और ऑडियो फीडबैक मिलता है—
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>उपयोगिता (Benefits):</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>
                <strong>सही उत्तर पर:</strong> सुखद ध्वनि के साथ रंग-बिरंगा कन्फेटी (Confetti) एनिमेशन दिखता है, जिससे आत्मविश्वास बढ़ता है और रिवीजन बोरिंग नहीं लगता।
              </li>
              <li>
                <strong>गलत उत्तर पर:</strong> हल्की अलर्ट ध्वनि बजती है, जिससे बिना अतिरिक्त ध्यान भटकाए तुरंत सही-गलत का पता चल जाता है।
              </li>
            </ul>
          </li>
          <li>
            <strong>कैसे बंद या चालू करें (How to Turn Off / On):</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>
                क्विज़ प्लेयर (सामान्य क्विज़ व बुकमार्क क्विज़ दोनों) में सबसे ऊपर दाईं ओर टाइमर/थीम आइकन के पास <strong>स्पीकर (🔊 / 🔇)</strong> बटन दिया गया है।
              </li>
              <li>
                इस बटन पर क्लिक करते ही क्विज़ की <strong>ध्वनि (Sound) और कन्फेटी (Confetti) दोनों तुरंत बंद (Mute)</strong> हो जाते हैं। दोबारा क्लिक करने पर यह फिर से चालू हो जाता है और आपकी पसंद अपने-आप सेव रहती है।
              </li>
            </ul>
          </li>
        </ul>
      </article>

      <article>
        <h2>5. टेक्स्ट-टू-वॉइस (Text-to-Voice / ऑडियो रीडर) की सुविधा</h2>
        <p>
          अब आप <strong>1-लाइनर (One-Liner)</strong> प्रश्नों तथा वेबसाइट के <strong>लेखों / पोस्ट</strong> को पढ़ने के साथ-साथ प्राकृतिक हिंदी आवाज़ में सुन भी सकते हैं—
        </p>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>उपयोगिता (Benefits):</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>लगातार स्क्रीन देखने से आँखों को आराम मिलता है और आप यात्रा या अन्य काम करते समय हेडफोन लगाकर रिवीजन कर सकते हैं।</li>
              <li>सुनते समय वर्तमान लाइन/प्रश्न अपने-आप हाइलाइट होता रहता है और नीचे दिए फ्लोटिंग प्लेयर से आप Play/Pause या आगे-पीछे (Previous/Next) जा सकते हैं।</li>
              <li>
                <strong>डबल-क्लिक से सीधे पढ़ना (Double-Click to Read):</strong> किसी भी लेख/पोस्ट के किसी विशेष पैराग्राफ या 1-लाइनर प्रश्न पर <strong>डबल-क्लिक (Double-Click / Double-Tap)</strong> करने से ऑडियो रीडर तुरंत उसी पैराग्राफ या प्रश्न से बोलना शुरू कर देता है।
              </li>
            </ul>
          </li>
          <li>
            <strong>सेटिंग्स से स्पीड (Speed) और वॉइस मॉडल (Voice Model) बदलना:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>ऑडियो प्लेयर बार में दिए गए <strong>सेटिंग्स (⚙️)</strong> बटन पर क्लिक करने पर <strong>&lsquo;आवाज़ व स्पीड सेटिंग्स&rsquo;</strong> पैनल खुलता है।</li>
              <li>
                <strong>वॉइस स्पीड:</strong> स्लाइडर से आप बोलने की गति <strong>0.60x से 1.50x</strong> तक अपनी सुविधा अनुसार सेट कर सकते हैं, या सीधे <strong>0.75x, सामान्य (1.0x), 1.25x, 1.45x</strong> प्रीसेट चुन सकते हैं।
              </li>
              <li>
                <strong>वॉइस मॉडल (आवाज़ चुनें):</strong> आपको 4 प्राकृतिक न्यूरल आवाज़ों के विकल्प मिलते हैं — <strong>स्वरा (महिला 1)</strong>, <strong>एम्मा (महिला 2)</strong>, <strong>मधुर (पुरुष 1)</strong> और <strong>ब्रायन (पुरुष 2)</strong>।
              </li>
              <li>
                <strong>टेस्ट बटन:</strong> सेटिंग्स कार्ड में ही ऊपर दिए गए <strong>&lsquo;टेस्ट&rsquo;</strong> बटन से आप चुनी हुई आवाज़ व स्पीड को तुरंत सुनकर जाँच सकते हैं। आपकी चुनी हुई सेटिंग अपने-आप सेव हो जाती है।
              </li>
            </ul>
          </li>
        </ul>
      </article>

      <article>
        <h2>6. अन्य महत्वपूर्ण विवरण जो हर यूजर को पता होने चाहिए</h2>
        <ul style={{ margin: '6px 0 0', paddingLeft: 20, lineHeight: 1.65 }}>
          <li>
            <strong>आपकी Unique ID (My Profile):</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>वेबसाइट बिना ईमेल-पासवर्ड के भी आपको एक 8-अंकीय Unique ID देती है (पुराने यूजर्स की 6-अंकीय ID भी मान्य है)।</li>
              <li>
                <strong>अपनी पसंद की ID:</strong> आप चाहें तो प्रोफ़ाइल सेक्शन में अपनी पसंद का कोई भी 6 या 8 अंकों का नंबर सेट कर सकते हैं (बशर्ते वह किसी अन्य यूजर के पास न हो)।
              </li>
              <li>
                <strong>दूसरे डिवाइस पर डेटा वापस लाना:</strong> अपनी Unique ID को कॉपी करके संभाल कर रखें। नए मोबाइल या ब्राउज़र पर &lsquo;पुरानी ID वापस लाएँ&rsquo; विकल्प में यह Unique ID डालते ही आपका नाम, प्रोफ़ाइल, बुकमार्क, डाउनलोड और प्रोग्रेस, स्कोर, लीडरबोर्ड में स्थित आदि वापस आ जाएगी।
              </li>
            </ul>
          </li>
          <li>
            <strong>लीडरबोर्ड और All India Rank (AIR):</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>ऊपर हेडर में Leaderboard बटन के साथ आपकी वर्तमान AIR दिखाई देती है।</li>
              <li>इसके अलावा हर क्विज़ कार्ड के नीचे भी &lsquo;लीडरबोर्ड&rsquo; बटन है, जहाँ आप देख सकते हैं कि उस विशेष क्विज़ में अन्य छात्रों ने कितने अंक और कितने समय में प्राप्त किए हैं।</li>
            </ul>
          </li>
          <li>
            <strong>क्विज़ प्लेयर की स्मार्ट सुविधाएँ:</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>
                <strong>प्रश्न पैलेट (Question Palette):</strong> क्विज़ के दौरान किसी भी प्रश्न नंबर पर सीधे जाने के लिए।
              </li>
              <li>
                <strong>ऑटो-सबमिट टाइमर:</strong> समय समाप्त होने पर क्विज़ अपने-आप सबमिट हो जाती है।
              </li>
              <li>
                <strong>त्रुटि रिपोर्ट (Report):</strong> यदि किसी प्रश्न या उसके उत्तर में कोई त्रुटि दिखे, तो आप वहीं से Report कर सकते हैं।
              </li>
              <li>
                <strong>शेयर बटन:</strong> हर क्विज़ कार्ड पर Share बटन है, जिससे आप किसी भी क्विज़ का डायरेक्ट लिंक कॉपी करके दोस्तों या ग्रुप में भेज सकते हैं।
              </li>
            </ul>
          </li>
          <li>
            <strong>भाषा (Hindi / English) और Dark Mode:</strong>
            <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
              <li>ऊपर हेडर में हिं / E बटन से आप वेबसाइट की भाषा हिंदी या अंग्रेज़ी में बदल सकते हैं। (भाषा परिवर्तन की सुविधा अभी विशेष रूप से केवल क्विज प्रश्नों में सक्रिय है)</li>
              <li>रात में या कम रोशनी में बिना आँखों पर ज़ोर डाले पढ़ने के लिए हेडर में मौजूद सूरज/चाँद (Light / Dark Mode) आइकन का उपयोग करें।</li>
            </ul>
          </li>
          <li>
            <strong>सहायता और संपर्क (Talk to us):</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              <li>किसी भी सुझाव, समस्या या प्रश्न के लिए Student Dashboard में सबसे नीचे &lsquo;Talk to us&rsquo; पर क्लिक करें। यहाँ से आप सीधे Message to Admin भेज सकते हैं या WhatsApp / Telegram पर जुड़ सकते हैं।</li>
            </ul>
          </li>
        </ul>
      </article>
    </div>
  )
}

function StudentView({
  t,
  view,
  user,
  profile,
  isAdmin,
  quizResults,
  leaderboardList = [],
  onOpenPath,
  showQuizOneLiner = true,
  onToggleBookmark,
  onSignIn,
  onOpenFile,
  publishedQuizzes = [],
  onProfileUpdated,
}) {
  return (
    <>
      {view === 'profile' ? (
        <Profile
          t={t}
          user={user}
          profile={profile}
          quizResults={quizResults}
          onSignIn={onSignIn}
          onProfileUpdated={onProfileUpdated}
        />
      ) : null}
      {view === 'leaderboard' ? (
        <Leaderboard
          t={t}
          user={user}
          profile={profile}
          isAdmin={isAdmin}
          leaderboardList={leaderboardList}
          onSignIn={onSignIn}
        />
      ) : null}
      {view === 'progress' ? (
        <Progress t={t} user={user} quizResults={quizResults} onSignIn={onSignIn} />
      ) : null}
      {view === 'bookmarks' || view === 'bookmarked-oneliner' ? (
        <Bookmarks
          user={user}
          profile={profile}
          onOpenPath={onOpenPath}
          onToggleBookmark={onToggleBookmark}
          onSignIn={onSignIn}
          publishedQuizzes={publishedQuizzes}
          activeTab={view === 'bookmarked-oneliner' ? 'oneliner' : 'questions'}
        />
      ) : null}
      {view === 'downloads' ? (
        <Downloads user={user} profile={profile} onSignIn={onSignIn} onOpenFile={onOpenFile} />
      ) : null}
      {view === 'help' ? <Help t={t} /> : null}
    </>
  )
}

function renderBody({
  t,
  theme = 'light',
  onTheme,
  onLang,
  view,
  routeSlug,
  category,
  dynamicCategories,
  publishedPosts,
  publishedPages,
  publishedNcert,
  publishedPyq,
  publishedNotes,
  publishedQuizzes,
  publishedPracticeSets = [],
  publishedNcertQuizzes = [],
  publishedCurrentAffairsQuizzes = [],
  siteSettings = null,
  contentLoading = false,
  pagesLoaded = true,
  query,
  user,
  profile,
  isAdmin,
  quizResults,
  leaderboardList = [],
  allIndiaRank = 0,
  isBookmarked,
  onToggleBookmark,
  onTrackDownload,
  onOpenFile,
  onSignIn,
  onOpenPath,
  showQuizOneLiner = true,
  questionBookmarks = [],
  onHome,
  onStartQuiz,
  onStartBookmarkedQuiz,
  onShareQuiz,
  onViewLeaderboard,
  onProfileUpdated,
}) {
  if (query.trim().length > 0) {
    return (
      <SearchResults
        t={t}
        query={query}
        publishedPosts={publishedPosts}
        publishedPages={publishedPages}
        publishedQuizzes={publishedQuizzes}
        publishedPracticeSets={publishedPracticeSets}
        publishedNcertQuizzes={publishedNcertQuizzes}
        publishedCurrentAffairsQuizzes={publishedCurrentAffairsQuizzes}
        publishedNotes={publishedNotes}
        publishedNcert={publishedNcert}
        publishedPyq={publishedPyq}
        onOpenPath={onOpenPath}
        onStartQuiz={onStartQuiz}
        onTrackDownload={onTrackDownload}
        onOpenFile={onOpenFile}
      />
    )
  }
  if (view === 'post') {
    return (
      <PostDetailView
        t={t}
        slug={routeSlug}
        publishedPosts={publishedPosts}
        publishedPages={publishedPages}
        contentLoading={contentLoading}
        onHome={onHome}
        isBookmarked={isBookmarked}
        onToggleBookmark={onToggleBookmark}
        onOpenFile={onOpenFile}
        onOpenPath={onOpenPath}
        user={user}
        onSignIn={onSignIn}
        theme={theme}
        onTheme={onTheme}
        onLang={onLang}
      />
    )
  }
  if (view === 'news' || (view === 'page' && String(routeSlug || '').toLowerCase() === 'news')) {
    const newsSiteLang = t?.locale === 'en' || t?.lang === 'en' || t?.nav?.home === 'Home' ? 'en' : 'hi'
    return (
      <Suspense fallback={<div className="panel" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, #64748b)' }}>समाचार लोड हो रहे हैं…</div>}>
        <ExamNewsFeedPage siteLang={newsSiteLang} onLang={onLang} />
      </Suspense>
    )
  }
  if (view === 'page') {
    return (
      <PageDetailView
        t={t}
        slug={routeSlug}
        publishedPages={publishedPages}
        contentLoading={contentLoading}
        pagesLoaded={pagesLoaded}
        onHome={onHome}
        onOpenPath={onOpenPath}
        user={user}
        onSignIn={onSignIn}
      />
    )
  }
  if (view === 'category') {
    return (
      <CategoryPage
        t={t}
        slug={routeSlug}
        dynamicCategories={dynamicCategories}
        publishedPosts={publishedPosts}
        publishedPages={publishedPages}
        onOpenPath={onOpenPath}
        onHome={onHome}
        user={user}
        onSignIn={onSignIn}
      />
    )
  }
  if (view === 'notfound') {
    if (!pagesLoaded) {
      return (
        <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton-line" style={{ width: '50%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '85%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
          <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
            {t.loading || 'सामग्री लोड हो रही है…'}
          </p>
        </article>
      )
    }
    const rawSlug = (window.location.pathname || window.location.hash || '')
      .replace(/^#\/?/, '')
      .replace(/^\/+/, '')
      .split('?')[0]
      .replace(/\/+$/, '')
    const rawFirstSeg = rawSlug.split('/')[0] || ''
    const fallbackPage = rawSlug
      ? publishedPages.find(
          (p) =>
            p.status === 'published' &&
            (String(p.slug || '').toLowerCase() === rawSlug.toLowerCase() ||
              (rawFirstSeg && String(p.slug || '').toLowerCase() === rawFirstSeg.toLowerCase())),
        )
      : null
    if (fallbackPage) {
      return (
        <PageDetailView
          t={t}
          slug={fallbackPage.slug}
          publishedPages={publishedPages}
          contentLoading={contentLoading}
          pagesLoaded={pagesLoaded}
          onHome={onHome}
          onOpenPath={onOpenPath}
          user={user}
          onSignIn={onSignIn}
        />
      )
    }
    const fallbackPost = rawSlug
      ? publishedPosts.find(
          (p) =>
            String(p.slug || p.id || '').toLowerCase() === rawSlug.toLowerCase() &&
            p.status !== 'draft',
        )
      : null
    if (fallbackPost) {
      return (
        <PostDetailView
          t={t}
          slug={fallbackPost.slug || fallbackPost.id}
          publishedPosts={publishedPosts}
          publishedPages={publishedPages}
          contentLoading={contentLoading}
          onHome={onHome}
          isBookmarked={isBookmarked}
          onToggleBookmark={onToggleBookmark}
          onOpenFile={onOpenFile}
          onOpenPath={onOpenPath}
          user={user}
          onSignIn={onSignIn}
          theme={theme}
          onTheme={onTheme}
          onLang={onLang}
        />
      )
    }
    if (contentLoading) {
      return (
        <article className="panel article-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div className="skeleton-line" style={{ width: '50%', height: 26, margin: '0 auto 16px', borderRadius: 4 }} />
          <div className="skeleton-line" style={{ width: '85%', height: 16, margin: '0 auto 10px', borderRadius: 4 }} />
          <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
            {t.loading || 'सामग्री लोड हो रही है…'}
          </p>
        </article>
      )
    }
    if (rawSlug === 'kvs' || rawSlug === 'kvs-nvs' || rawSlug === 'emrs' || rawSlug === 'upessc') {
      const targetView = (rawSlug === 'kvs' || rawSlug === 'kvs-nvs') ? 'kvs' : rawSlug
      return (
        <SectionPage
          t={t}
          theme={theme}
          view={targetView}
          publishedPages={publishedPages}
          pagesLoaded={pagesLoaded}
          publishedPosts={publishedPosts}
          publishedNcert={publishedNcert}
          publishedPyq={publishedPyq}
          publishedNotes={publishedNotes}
          publishedQuizzes={publishedQuizzes}
          contentLoading={contentLoading}
          onOpenPath={onOpenPath}
          onStartQuiz={onStartQuiz}
          onShareQuiz={onShareQuiz}
          onViewLeaderboard={onViewLeaderboard}
          onTrackDownload={onTrackDownload}
          onOpenFile={onOpenFile}
          onHome={onHome}
          user={user}
          onSignIn={onSignIn}
        />
      )
    }
    return (
      <header className="page-head">
        <h1>{t.notFoundTitle}</h1>
        <p className="lede">{t.notFoundText}</p>
        <button type="button" className="text-button" onClick={onHome}>
          {t.notFoundAction}
        </button>
      </header>
    )
  }
  if (view === 'timer' || (view === 'page' && String(routeSlug || '').toLowerCase() === 'timer')) {
    return (
      <Suspense fallback={<div className="panel" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, #64748b)' }}>परीक्षा तिथियाँ लोड हो रही हैं…</div>}>
        <ExamDatesPage />
      </Suspense>
    )
  }
  if (isStudentView(view)) {
    return (
      <StudentView
        t={t}
        view={view}
        user={user}
        profile={profile}
        isAdmin={isAdmin}
        quizResults={quizResults}
        leaderboardList={leaderboardList}
        onOpenPath={onOpenPath}
        onToggleBookmark={onToggleBookmark}
        onSignIn={onSignIn}
        onOpenFile={onOpenFile}
        publishedQuizzes={publishedQuizzes}
        onProfileUpdated={onProfileUpdated}
      />
    )
  }
  if (view === 'home') {
    return (
      <Home
        t={t}
        category={category}
        publishedPosts={publishedPosts}
        publishedPages={publishedPages}
        publishedNotes={publishedNotes}
        publishedQuizzes={publishedQuizzes}
        publishedPracticeSets={publishedPracticeSets}
        publishedNcertQuizzes={publishedNcertQuizzes}
        publishedCurrentAffairsQuizzes={publishedCurrentAffairsQuizzes}
        quizResults={quizResults}
        contentLoading={contentLoading}
        onOpenPath={onOpenPath}
        questionBookmarks={questionBookmarks}
        onStartQuiz={onStartQuiz}
        onStartBookmarkedQuiz={onStartBookmarkedQuiz}
        onShareQuiz={onShareQuiz}
        onViewLeaderboard={onViewLeaderboard}
        onTrackDownload={onTrackDownload}
        onOpenFile={onOpenFile}
        showQuizOneLiner={showQuizOneLiner}
      />
    )
  }
  return (
    <SectionPage
      t={t}
      theme={theme}
      view={view}
      publishedPages={publishedPages}
      pagesLoaded={pagesLoaded}
      publishedPosts={publishedPosts}
      publishedNcert={publishedNcert}
      publishedPyq={publishedPyq}
      publishedNotes={publishedNotes}
      publishedQuizzes={publishedQuizzes}
      publishedPracticeSets={publishedPracticeSets}
      publishedNcertQuizzes={publishedNcertQuizzes}
      publishedCurrentAffairsQuizzes={publishedCurrentAffairsQuizzes}
      siteSettings={siteSettings}
      quizResults={quizResults}
      contentLoading={contentLoading}
      onOpenPath={onOpenPath}
      questionBookmarks={questionBookmarks}
      onStartQuiz={onStartQuiz}
      onStartBookmarkedQuiz={onStartBookmarkedQuiz}
      onShareQuiz={onShareQuiz}
      onViewLeaderboard={onViewLeaderboard}
      onTrackDownload={onTrackDownload}
      onOpenFile={onOpenFile}
      onHome={onHome}
      user={user}
      onSignIn={onSignIn}
      showQuizOneLiner={showQuizOneLiner}
    />
  )
}

export default function MainContent(props) {
  const { user, profile, isAdmin, signInWithGoogle, requireAuth } = useAuth()
  const [activeQuiz, setActiveQuiz] = useState(null)
  const [activeQuizOneLiner, setActiveQuizOneLiner] = useState(false)
  const [leaderboardQuiz, setLeaderboardQuiz] = useState(null)
  const [activeDocument, setActiveDocument] = useState(null)
  const [quizResults, setQuizResults] = useState([])
  const [leaderboardList, setLeaderboardList] = useState([])
  const [activeStudentCode, setActiveStudentCode] = useState(() => getStoredStudentCode())

  useEffect(() => {
    const handleCodeChanged = () => {
      setActiveStudentCode(getStoredStudentCode())
    }
    window.addEventListener('swadhyay_student_code_changed', handleCodeChanged)
    return () => window.removeEventListener('swadhyay_student_code_changed', handleCodeChanged)
  }, [])

  const refreshLeaderboard = useCallback(async (force = false) => {
    if (PAUSE_GLOBAL_LEADERBOARD) return
    if (force) invalidateLeaderboardCache()
    const list = await listLeaderboardEntries(user, profile, force).catch(() => [])
    setLeaderboardList(list)
  }, [user, profile])

  const refreshQuizResults = useCallback(async () => {
    const code = getStoredStudentCode()
    if (!user?.uid && !code) {
      setQuizResults([])
    } else {
      const list = await listUserQuizResults(user?.uid || '', code).catch(() => [])
      setQuizResults(list)
    }
    if (!PAUSE_GLOBAL_LEADERBOARD) {
      refreshLeaderboard(true)
    }
  }, [user, refreshLeaderboard])

  useEffect(() => {
    const handleQuizDone = () => {
      void refreshQuizResults()
    }
    window.addEventListener('swadhyay_quiz_completed', handleQuizDone)
    return () => window.removeEventListener('swadhyay_quiz_completed', handleQuizDone)
  }, [refreshQuizResults])

  useEffect(() => {
    if (PAUSE_GLOBAL_LEADERBOARD) {
      setLeaderboardList([])
      return undefined
    }
    let active = true
    listLeaderboardEntries(user, profile)
      .then((list) => {
        if (active) setLeaderboardList(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [user, profile, quizResults, activeStudentCode])

  const allIndiaRank = useMemo(() => {
    if (PAUSE_GLOBAL_LEADERBOARD) return '—'
    const me = leaderboardList.find((e) => e.isCurrentUser)
    if (me && me.rank) return me.rank
    if (user && quizResults.length > 0) return 1
    return 0
  }, [user, leaderboardList, quizResults])

  useEffect(() => {
    if (!user?.uid && !activeStudentCode) return undefined
    let active = true
    listUserQuizResults(user?.uid || '', activeStudentCode)
      .then((list) => {
        if (active) setQuizResults(list)
      })
      .catch(() => {
        if (active) setQuizResults([])
      })
    if (!user?.uid && activeStudentCode) {
      syncBookmarksForStudentCode(activeStudentCode).catch(() => {})
      syncDownloadsForStudentCode(activeStudentCode).catch(() => {})
    }
    return () => {
      active = false
    }
  }, [user, activeStudentCode])

  const visibleQuizResults = quizResults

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

  const isBookmarked = useCallback(
    (id, type = 'post') => {
      void bookmarkVersion
      const list = getEffectiveBookmarks(user?.uid, profile?.bookmarks)
      return list.some((b) => b.id === id && b.type === type)
    },
    [profile?.bookmarks, user?.uid, bookmarkVersion],
  )

  const questionBookmarks = useMemo(() => {
    void bookmarkVersion
    const list = getEffectiveBookmarks(user?.uid, profile?.bookmarks)
    return list.filter((b) => b && b.type === 'question')
  }, [profile?.bookmarks, user?.uid, bookmarkVersion])

  const handleToggleBookmark = useCallback(
    async (item) => {
      const current = getEffectiveBookmarks(user?.uid, profile?.bookmarks)
      await toggleUserBookmark(user?.uid || '', current, item)
    },
    [user?.uid, profile?.bookmarks],
  )

  const handleTrackDownload = useCallback(
    (item) => {
      trackAnalyticsEvent({
        eventType: 'pdf_download',
        targetId: item.id,
        targetTitle: item.title,
        category: item.category,
        uid: user?.uid || '',
      })
      recordUserDownload(user?.uid || '', profile?.downloads || [], item)
    },
    [user, profile],
  )

  const [toastMsg, setToastMsg] = useState('')
  const toastTimerRef = useRef(null)

  const showToast = useCallback((msg) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToastMsg(msg)
    toastTimerRef.current = setTimeout(() => {
      setToastMsg('')
    }, 2400)
  }, [])

  const handleStartBookmarkedQuiz = useCallback(
    async (quiz, matchedBookmarks = []) => {
      if (!Array.isArray(matchedBookmarks) || matchedBookmarks.length === 0) {
        showToast('इस क्विज़ में अभी कोई बुकमार्क प्रश्न नहीं है।')
        return
      }
      let resolvedList = matchedBookmarks
      const needsResolution = matchedBookmarks.some(
        (b) => !Array.isArray(b.options) || b.options.length === 0,
      )
      if (needsResolution && user?.uid) {
        try {
          const updated = await resolveQuestionBookmarks(user.uid, matchedBookmarks)
          if (Array.isArray(updated) && updated.length > 0) {
            resolvedList = updated
          }
        } catch {}
      }
      dismissedQuizRef.current = ''
      setActiveQuizOneLiner(false)
      setActiveQuiz({
        ...quiz,
        id: `bookmarked_${quiz?.id || 'quiz'}`,
        title: `${quiz?.title ? `${quiz.title} — ` : ''}बुकमार्क्ड प्रश्नों की क्विज़`,
        isCustomInlineQuiz: true,
        questions: resolvedList,
        durationMinutes: Math.max(5, resolvedList.length),
        showOneLiner: false,
      })
    },
    [showToast, user?.uid],
  )

  const handleShareQuiz = useCallback(
    async (quiz) => {
      if (!quiz) return
      const url = getQuizShareUrl(quiz)
      const itemType = String(quiz.itemType || '').toLowerCase()
      const isPractice = itemType === 'practice'
      const isNcert = itemType === 'ncert'
      const shareTitle =
        String(quiz.title || '').trim() ||
        (isPractice ? 'प्रैक्टिस सेट' : isNcert ? 'NCERT क्विज़' : 'क्विज़')
      const shareText = shareTitle
      const fullShareMessage = `${shareText}\n${url}`
      const shareData = {
        title: shareTitle,
        text: fullShareMessage,
      }

      const isMobileDevice = isAndroid() || isIOS()
      if (
        isMobileDevice &&
        typeof navigator !== 'undefined' &&
        navigator.share &&
        (!navigator.canShare || navigator.canShare(shareData))
      ) {
        try {
          await navigator.share(shareData)
          return
        } catch (err) {
          if (err.name === 'AbortError') return
        }
      }

      const copiedMsg = isPractice
        ? '📋 प्रैक्टिस सेट संदेश व लिंक कॉपी हो गया!'
        : isNcert
          ? '📋 NCERT क्विज़ संदेश व लिंक कॉपी हो गया!'
          : '📋 क्विज़ संदेश व लिंक कॉपी हो गया!'

      try {
        await navigator.clipboard.writeText(fullShareMessage)
        showToast(copiedMsg)
      } catch {
        const ta = document.createElement('textarea')
        ta.value = fullShareMessage
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
        showToast(copiedMsg)
      }
    },
    [showToast],
  )

  const dismissedQuizRef = useRef('')
  const [chapterBookmarkModal, setChapterBookmarkModal] = useState(null)
  const [chapterHtmlPopup, setChapterHtmlPopup] = useState(null)

  const isQuizDeepLinkPath = (pathname = '') =>
    /^\/(?:quiz|practice|ncert)\/[^/]+/i.test(String(pathname || '').replace(/\/+$/, ''))

  const readQuizReturnPath = (slug = '') => {
    try {
      const stateReturn = typeof window !== 'undefined' ? window.history.state?.returnPath : ''
      if (stateReturn && !isQuizDeepLinkPath(stateReturn.split('?')[0])) {
        return stateReturn
      }
      const raw = sessionStorage.getItem('swadhyay_quiz_return_map')
      if (raw) {
        const map = JSON.parse(raw)
        const key = String(slug || '').trim().toLowerCase()
        if (key && map[key] && !isQuizDeepLinkPath(map[key].split('?')[0])) {
          return map[key]
        }
        if (map.__last?.returnTo && !isQuizDeepLinkPath(map.__last.returnTo.split('?')[0])) {
          return map.__last.returnTo
        }
      }
    } catch {}
    return ''
  }

  const clearQuizReturnPath = (slug = '') => {
    try {
      const raw = sessionStorage.getItem('swadhyay_quiz_return_map')
      if (!raw) return
      const map = JSON.parse(raw)
      const key = String(slug || '').trim().toLowerCase()
      if (key) delete map[key]
      delete map.__last
      sessionStorage.setItem('swadhyay_quiz_return_map', JSON.stringify(map))
    } catch {}
  }

  const handleStartQuiz = useCallback(
    (quiz, options = {}) => {
      if (!quiz) return
      const isOneLiner = Boolean(options?.oneLiner)
      if (isOneLiner) {
        enterFullscreenHideBars()
      }
      dismissedQuizRef.current = ''
      setActiveQuizOneLiner(isOneLiner)
      setActiveQuiz(quiz)

      try {
        if (typeof window !== 'undefined' && !isQuizDeepLinkPath(window.location.pathname)) {
          const quizRef = String(quiz.slug || quiz.id || '').trim()
          if (quizRef) {
            const params = new URLSearchParams(window.location.search || '')
            params.set('swquiz', quizRef)
            if (isOneLiner) params.set('swol', '1')
            else params.delete('swol')
            const qs = params.toString()
            const nextUrl = `${window.location.pathname || '/'}${qs ? `?${qs}` : ''}${window.location.hash || ''}`
            window.history.replaceState(window.history.state, '', nextUrl)
          }
        }
      } catch {}
    },
    [],
  )

  const findPublishedQuizByRef = useCallback(
    (quizId, url = '') => {
      const targetId = String(quizId || '').trim()
      const slugFromUrl = String(url || '').trim().split('/').filter(Boolean).pop() || ''
      const needle = (targetId || slugFromUrl).toLowerCase()
      if (!needle) return null
      const pools = [
        ...(Array.isArray(props.publishedQuizzes) ? props.publishedQuizzes : []),
        ...(Array.isArray(props.publishedPracticeSets) ? props.publishedPracticeSets : []),
        ...(Array.isArray(props.publishedNcertQuizzes) ? props.publishedNcertQuizzes : []),
        ...(Array.isArray(props.publishedCurrentAffairsQuizzes) ? props.publishedCurrentAffairsQuizzes : []),
      ]
      return (
        pools.find(
          (q) =>
            String(q?.id || '').toLowerCase() === needle ||
            String(q?.slug || '').toLowerCase() === needle,
        ) || null
      )
    },
    [
      props.publishedQuizzes,
      props.publishedPracticeSets,
      props.publishedNcertQuizzes,
      props.publishedCurrentAffairsQuizzes,
    ],
  )

  useEffect(() => {
    const onOpenPdf = (ev) => {
      const { title, url, fileName, name } = ev.detail || {}
      if (!url || url === '#') return
      setActiveDocument({
        title: title || 'PDF दस्तावेज़',
        url,
        fileUrl: url,
        fileName: fileName || name || '',
      })
    }
    const onOpenHtmlPopup = (ev) => {
      const { id, title, html, isOneLiner, sharePath, shareTitleLine } = ev.detail || {}
      setChapterHtmlPopup({
        id: id || '',
        title: title || 'विवरण',
        html: html || '',
        isOneLiner: Boolean(isOneLiner),
        sharePath: sharePath || '',
        shareTitleLine: shareTitleLine || title || '',
      })
    }
    const onToast = (ev) => {
      if (ev.detail) showToast(String(ev.detail))
    }
    const onOpenQuiz = (ev) => {
      const { quizId, url, title, oneLiner } = ev.detail || {}
      const found = findPublishedQuizByRef(quizId, url)
      if (found) {
        handleStartQuiz(found, { oneLiner: Boolean(oneLiner) })
      } else if (quizId) {
        handleStartQuiz(
          { id: quizId, title: title || 'Quiz', collectionId: 'quizzes', active: true },
          { oneLiner: Boolean(oneLiner) },
        )
      } else if (url && url !== '#' && props.onOpenPath) {
        props.onOpenPath(url)
      } else {
        showToast('कृपया अन्य सेक्शन से अध्ययन करें। इस टॉपिक से संबंधित अध्ययन सामग्री अपडेट की जा रही है।')
      }
    }
    const onDownloadQuizPdf = async (ev) => {
      const { quizId, url, title, solved = true } = ev.detail || {}
      const found =
        findPublishedQuizByRef(quizId, url) ||
        (quizId ? { id: quizId, title: title || 'Quiz', collectionId: 'quizzes', active: true } : null)
      if (!found) {
        showToast('कृपया अन्य सेक्शन से अध्ययन करें। इस टॉपिक से संबंधित अध्ययन सामग्री अपडेट की जा रही है।')
        return
      }
      showToast('Solved PDF तैयार हो रही है, कृपया प्रतीक्षा करें…')
      try {
        let questions =
          Array.isArray(found.questions) && found.questions.length > 0 ? found.questions : []
        if (questions.length === 0 && found.id) {
          questions = await listQuizQuestions(
            found.id,
            found.collectionId || found.legacyCollectionName || '',
            'quizzes',
          )
        }
        const { downloadPracticeQuizPdf } = await import('../utils/practicePdfGenerator.js')
        await downloadPracticeQuizPdf({
          quiz: found,
          questions,
          solved: Boolean(solved),
          siteSettings: props.siteSettings,
        })
      } catch (err) {
        console.error('[QuizContainerPDF] Failed:', err)
        showToast(err?.message || 'PDF डाउनलोड करने में त्रुटि हुई। कृपया पुनः प्रयास करें।')
      }
    }
    const onOpenLeaderboard = (ev) => {
      const { quizId, title } = ev.detail || {}
      const found = findPublishedQuizByRef(quizId)
      if (found) {
        setLeaderboardQuiz(found)
      } else if (quizId) {
        setLeaderboardQuiz({ id: quizId, title: title || 'Quiz', collectionId: 'quizzes', active: true })
      } else {
        showToast('कृपया अन्य सेक्शन से अध्ययन करें। इस टॉपिक से संबंधित अध्ययन सामग्री अपडेट की जा रही है।')
      }
    }
    const onOpenBookmarks = (ev) => {
      const { quizId, title } = ev.detail || {}
      if (!quizId) {
        showToast('कृपया अन्य सेक्शन से अध्ययन करें। इस टॉपिक से संबंधित अध्ययन सामग्री अपडेट की जा रही है।')
        return
      }
      const allBm = getEffectiveBookmarks(user?.uid, profile?.bookmarks)
      const filtered = (Array.isArray(allBm) ? allBm : []).filter(
        (b) => String(b?.quizId || '') === String(quizId),
      )
      if (filtered.length === 0) {
        showToast('इस क्विज़ में अभी कोई प्रश्न बुकमार्क नहीं किया गया है।')
        return
      }
      setChapterBookmarkModal({
        title: title || 'बुकमार्क प्रश्न',
        questions: filtered,
      })
    }

    window.addEventListener('swadhyay:open-pdf', onOpenPdf)
    window.addEventListener('swadhyay:open-html-popup', onOpenHtmlPopup)
    window.addEventListener('swadhyay:toast', onToast)
    window.addEventListener('swadhyay:open-quiz', onOpenQuiz)
    window.addEventListener('swadhyay:download-quiz-pdf', onDownloadQuizPdf)
    window.addEventListener('swadhyay:open-quiz-leaderboard', onOpenLeaderboard)
    window.addEventListener('swadhyay:open-quiz-bookmarks', onOpenBookmarks)
    return () => {
      window.removeEventListener('swadhyay:open-pdf', onOpenPdf)
      window.removeEventListener('swadhyay:open-html-popup', onOpenHtmlPopup)
      window.removeEventListener('swadhyay:toast', onToast)
      window.removeEventListener('swadhyay:open-quiz', onOpenQuiz)
      window.removeEventListener('swadhyay:download-quiz-pdf', onDownloadQuizPdf)
      window.removeEventListener('swadhyay:open-quiz-leaderboard', onOpenLeaderboard)
      window.removeEventListener('swadhyay:open-quiz-bookmarks', onOpenBookmarks)
    }
  }, [findPublishedQuizByRef, handleStartQuiz, profile?.bookmarks, props.onOpenPath, props.siteSettings, showToast, user?.uid])

  useEffect(() => {
    return restoreSwDocPopupFromUrl((item) => {
      setChapterHtmlPopup((prev) => prev || item)
    })
  }, [props.view, props.routeSlug, props.publishedPages, props.publishedPosts])

  const handleCloseQuiz = useCallback(() => {
    const closingQuiz = activeQuiz
    const closingRef = String(closingQuiz?.id || closingQuiz?.slug || props.routeSlug || '').toLowerCase()
    if (closingRef) {
      dismissedQuizRef.current = closingRef
    }
    setActiveQuiz(null)
    setActiveQuizOneLiner(false)

    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search || '')
        if (params.has('swquiz') || params.has('swol')) {
          params.delete('swquiz')
          params.delete('swol')
          const qs = params.toString()
          const cleanUrl = `${window.location.pathname || '/'}${qs ? `?${qs}` : ''}${window.location.hash || ''}`
          window.history.replaceState(window.history.state, '', cleanUrl)
        }
      } catch {}
    }

    const isQuizRoute =
      (props.view === 'quiz' || props.view === 'practice' || props.view === 'ncert') &&
      Boolean(props.routeSlug)

    if (isQuizRoute) {
      const slugKey = String(props.routeSlug || closingQuiz?.slug || closingQuiz?.id || '').trim()
      const savedReturnPath = readQuizReturnPath(slugKey)
      if (savedReturnPath) {
        clearQuizReturnPath(slugKey)
        if (props.onOpenPath) {
          props.onOpenPath(savedReturnPath, { replace: true })
        } else {
          navigateToPath(savedReturnPath, { replace: true })
        }
        return
      }
      const closingType = String(closingQuiz?.itemType || '').toLowerCase()
      const isPractice = props.view === 'practice' || closingType === 'practice'
      const isNcert =
        props.view === 'ncert' || closingType === 'ncert' || closingType === 'ncert_books'
      const hasNcertCmsPage =
        Array.isArray(props.publishedPages) &&
        props.publishedPages.some(
          (p) => String(p?.slug || '').trim().toLowerCase() === 'ncert' && p?.status === 'published',
        )
      const fallbackPath = isPractice
        ? '/practice'
        : isNcert
          ? hasNcertCmsPage
            ? '/page/ncert'
            : '/ncert'
          : '/quiz'
      if (props.onOpenPath) {
        props.onOpenPath(fallbackPath, { replace: true })
      } else {
        navigateToPath(fallbackPath, { replace: true })
      }
    }
  }, [activeQuiz, props.routeSlug, props.view, props.onOpenPath, props.publishedPages])

  // Deep-link & refresh auto launcher: supports ?swquiz=:ref (on any page such as NCERT)
  // as well as /quiz/:slug, /practice/:slug, and /ncert/:slug routes.
  useEffect(() => {
    let queryQuizRef = ''
    let queryOneLiner = false
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search || '')
        queryQuizRef = String(params.get('swquiz') || '').trim()
        queryOneLiner = params.get('swol') === '1'
      } catch {}
    }

    const isDeepRoute =
      (props.view === 'quiz' || props.view === 'practice' || props.view === 'ncert') &&
      Boolean(props.routeSlug)
    if (!queryQuizRef && !isDeepRoute) return

    const quizzesList = Array.isArray(props.publishedQuizzes) ? props.publishedQuizzes : []
    const practiceList = Array.isArray(props.publishedPracticeSets) ? props.publishedPracticeSets : []
    const ncertList = Array.isArray(props.publishedNcertQuizzes) ? props.publishedNcertQuizzes : []
    const caList = Array.isArray(props.publishedCurrentAffairsQuizzes)
      ? props.publishedCurrentAffairsQuizzes
      : []

    const targetSlug = queryQuizRef || decodeURIComponent(props.routeSlug || '').trim()
    if (!targetSlug) return
    const targetSlugLower = targetSlug.toLowerCase()

    // If user explicitly closed/dismissed this quiz, do not auto re-launch it
    if (
      dismissedQuizRef.current &&
      (dismissedQuizRef.current === targetSlug || dismissedQuizRef.current === targetSlugLower)
    ) {
      return
    }

    const matchesSlug = (q) =>
      q &&
      (q.id === targetSlug ||
        String(q.id || '').toLowerCase() === targetSlugLower ||
        String(q.slug || '').toLowerCase() === targetSlugLower)

    const primaryList =
      props.view === 'practice'
        ? practiceList
        : props.view === 'ncert'
          ? ncertList
          : quizzesList
    const secondaryList =
      props.view === 'practice'
        ? [...quizzesList, ...ncertList, ...caList]
        : props.view === 'ncert'
          ? [...quizzesList, ...practiceList, ...caList]
          : [...practiceList, ...ncertList, ...caList]
    const foundInPrimary = primaryList.find(matchesSlug)
    const foundInSecondary = foundInPrimary ? null : secondaryList.find(matchesSlug)

    // If a practice/ncert set was opened via an old /quiz/:id link, replace route while preserving returnPath
    if (!queryQuizRef && props.view === 'quiz' && foundInSecondary) {
      const secType = String(foundInSecondary.itemType || '').toLowerCase()
      if (secType !== 'current_affairs') {
        const targetPrefix =
          secType === 'ncert' || secType === 'ncert_books' ? 'ncert' : 'practice'
        const targetPath = `/${targetPrefix}/${encodeURIComponent(targetSlug)}`
        navigateToPath(targetPath, { replace: true, state: window.history.state })
        return
      }
    }

    const foundQuiz = foundInPrimary || foundInSecondary
    if (foundQuiz) {
      if (!activeQuiz || activeQuiz.id !== foundQuiz.id) {
        setActiveQuizOneLiner(queryOneLiner)
        setActiveQuiz(foundQuiz)
      }
      return
    }

    if (
      queryQuizRef &&
      !props.contentLoading &&
      (quizzesList.length > 0 || ncertList.length > 0 || practiceList.length > 0 || caList.length > 0)
    ) {
      if (!activeQuiz || String(activeQuiz.id || '').toLowerCase() !== targetSlugLower) {
        setActiveQuizOneLiner(queryOneLiner)
        setActiveQuiz({ id: targetSlug, title: 'Quiz', collectionId: 'quizzes', active: true })
      }
    }
  }, [
    props.view,
    props.routeSlug,
    props.contentLoading,
    props.publishedQuizzes,
    props.publishedPracticeSets,
    props.publishedNcertQuizzes,
    props.publishedCurrentAffairsQuizzes,
    activeQuiz,
  ])

  const handleOpenFile = useCallback(
    (e, item) => {
      if (!item?.href) return
      if (e && typeof e.preventDefault === 'function') {
        e.preventDefault()
      }
      setActiveDocument(item)
      handleTrackDownload(item)
    },
    [handleTrackDownload],
  )

  const handlePromptSignIn = useCallback(async () => {
    try {
      const current =
        window.location.pathname && window.location.pathname !== '/'
          ? `${window.location.pathname}${window.location.search || ''}`
          : window.location.hash
            ? window.location.hash.replace(/^#/, '')
            : '/home'
      if (current && current !== '/' && current !== '/home') {
        sessionStorage.setItem('swadhyay_return_url', current)
      }
    } catch {}
    if (signInWithGoogle) {
      await signInWithGoogle()
    }
  }, [signInWithGoogle])

  return (
    <main className="main" id="content">
      {renderBody({
        ...props,
        user,
        profile,
        isAdmin,
        quizResults: visibleQuizResults,
        leaderboardList,
        allIndiaRank,
        isBookmarked,
        questionBookmarks,
        onToggleBookmark: handleToggleBookmark,
        onTrackDownload: handleTrackDownload,
        onOpenFile: handleOpenFile,
        onSignIn: handlePromptSignIn,
        onStartQuiz: handleStartQuiz,
        onStartBookmarkedQuiz: handleStartBookmarkedQuiz,
        onShareQuiz: handleShareQuiz,
        onViewLeaderboard: (quiz) => setLeaderboardQuiz(quiz),
        onProfileUpdated: refreshLeaderboard,
      })}
      {activeQuiz ? (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <QuizRunnerModal
              quiz={activeQuiz}
              initialOneLiner={activeQuizOneLiner}
              showOneLinerGlobal={
                String(activeQuiz?.itemType || '').toLowerCase() === 'practice' || props.view === 'practice'
                  ? props.siteSettings?.showPracticeOneLiner !== false
                  : String(activeQuiz?.itemType || '').toLowerCase() === 'ncert' || props.view === 'ncert'
                    ? props.siteSettings?.showNcertOneLiner !== false
                    : props.showQuizOneLiner !== false
              }
              quizCollection="quizzes"
              siteTheme={props.theme}
              siteLang={props.lang}
              onThemeChange={props.onTheme}
              onLangChange={props.onLang}
              onClose={handleCloseQuiz}
              onShare={() => handleShareQuiz(activeQuiz)}
              onAttemptSaved={() => {
                refreshQuizResults()
              }}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      {activeDocument ? (
        <Suspense fallback={null}>
          <DocumentViewerModal
            document={activeDocument}
            theme={props.theme}
            onClose={() => setActiveDocument(null)}
            onTrackDownload={handleTrackDownload}
          />
        </Suspense>
      ) : null}
      {leaderboardQuiz ? (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <QuizLeaderboardModal
              quiz={leaderboardQuiz}
              onClose={() => setLeaderboardQuiz(null)}
              onStartQuiz={handleStartQuiz}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      {chapterBookmarkModal ? (
        <Suspense fallback={null}>
          <BookmarkedQuizModal
            questions={chapterBookmarkModal.questions}
            title={chapterBookmarkModal.title}
            user={user}
            profile={profile}
            onClose={() => setChapterBookmarkModal(null)}
          />
        </Suspense>
      ) : null}
      {chapterHtmlPopup ? (
        <Suspense fallback={null}>
          <SwHtmlViewerModal
            item={chapterHtmlPopup}
            initialLang={props.lang}
            initialTheme={props.theme}
            onLangChange={props.onLang}
            onThemeChange={props.onTheme}
            onShare={
              chapterHtmlPopup.sharePath
                ? () => {
                    void copyPostShareLinkToClipboard({
                      post: {
                        targetPath: chapterHtmlPopup.sharePath,
                        title: chapterHtmlPopup.title,
                      },
                      shareTitleLine: chapterHtmlPopup.shareTitleLine || chapterHtmlPopup.title,
                    })
                  }
                : null
            }
            onClose={() => {
              setChapterHtmlPopup(null)
              clearSwDocParam()
            }}
          />
        </Suspense>
      ) : null}
      {toastMsg ? (
        <div className="share-floating-toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      ) : null}
    </main>
  )
}
