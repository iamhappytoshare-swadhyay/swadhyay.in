import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db, googleProvider, isFirebaseConfigured } from '../firebase.js'
import {
  hasAdminAccess,
  isSuperAdminRole,
  SUPER_ADMIN_EMAIL,
} from '../config/constants.js'
import { isInAppBrowser, mapAuthErrorMessage } from '../utils/browserDetection.js'
import { setAnalyticsAdminSuppressed } from '../services/analyticsService.js'

const AuthContext = createContext(null)

function safeSessionStorageGet(key) {
  try {
    return typeof window !== 'undefined' ? sessionStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSessionStorageSet(key, value) {
  try {
    if (typeof window !== 'undefined') sessionStorage.setItem(key, value)
  } catch {
    // Storage access denied in restricted incognito mode
  }
}

function safeSessionStorageRemove(key) {
  try {
    if (typeof window !== 'undefined') sessionStorage.removeItem(key)
  } catch {
    // Storage access denied
  }
}

function clearStaleSiteCaches() {
  try {
    if (typeof localStorage === 'undefined') return
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k && (k.startsWith('swadhyay_cached_') || k === 'swadhyay_site_settings')) {
        keysToRemove.push(k)
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k))
  } catch {}
}

function resolveRole(user, profileData) {
  if (!user) return null
  const isBootstrapSuper =
    user.email?.toLowerCase() === SUPER_ADMIN_EMAIL && user.emailVerified !== false
  if (isBootstrapSuper) return 'super_admin'
  return typeof profileData?.role === 'string' ? profileData.role : 'student'
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authLoading, setAuthLoading] = useState(() => Boolean(auth))
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [loginModalState, setLoginModalState] = useState({
    isOpen: false,
    isWelcome: false,
    title: '',
    message: '',
    itemName: '',
    itemType: 'general',
    pendingAction: null,
  })

  const openLoginModal = useCallback((options = {}) => {
    setLoginModalState({
      isOpen: true,
      isWelcome: Boolean(options.isWelcome),
      title: options.title || '',
      message: options.message || '',
      itemName: options.itemName || '',
      itemType: options.itemType || 'general',
      pendingAction: typeof options.pendingAction === 'function' ? options.pendingAction : null,
    })
  }, [])

  const closeLoginModal = useCallback(() => {
    setLoginModalState((prev) => ({
      ...prev,
      isOpen: false,
      pendingAction: null,
    }))
  }, [])

  const requireAuth = useCallback(
    (actionCallback, options = {}) => {
      if (user) {
        if (typeof actionCallback === 'function') {
          actionCallback()
        }
        return true
      }
      openLoginModal({
        ...options,
        isWelcome: false,
        pendingAction: actionCallback,
      })
      return false
    },
    [user, openLoginModal],
  )

  useEffect(() => {
    if (!auth) return undefined

    // Track whether a redirect was in progress in this browser session
    const hadRedirect = safeSessionStorageGet('swadhyay_auth_redirecting') === 'true'

    getRedirectResult(auth)
      .then((result) => {
        safeSessionStorageRemove('swadhyay_auth_redirecting')
        if (result?.user) {
          setUser(result.user)
          setAuthLoading(false)
          setLoginModalState((prev) => ({
            ...prev,
            isOpen: false,
            pendingAction: null,
          }))
        } else if (hadRedirect) {
          // If redirect completed but result was null, the browser (e.g. Safari / Chrome partitioned storage)
          // blocked cross-domain auth state from bhugol-quiz.firebaseapp.com to swadhyay.in
          setAuthLoading(false)
          setAuthError(
            'रीडायरेक्ट के बाद सत्र प्राप्त नहीं हो सका (ब्राउज़र प्राइवेसी/कुकी प्रतिबंध)। कृपया पॉपअप (Pop-up) की अनुमति दें या Chrome/Safari के सामान्य मोड में लॉगिन करें।'
          )
        }
      })
      .catch((err) => {
        safeSessionStorageRemove('swadhyay_auth_redirecting')
        setAuthLoading(false)
        if (
          err?.code !== 'auth/popup-closed-by-user' &&
          err?.code !== 'auth/cancelled-popup-request'
        ) {
          console.warn('[AuthContext] getRedirectResult notice:', err)
          setAuthError(mapAuthErrorMessage(err?.code, err?.message))
        }
      })

    // Fallback safety timeout if getRedirectResult hangs in some in-app webviews
    const redirectTimeout = hadRedirect
      ? setTimeout(() => {
          safeSessionStorageRemove('swadhyay_auth_redirecting')
          setAuthLoading(false)
        }, 6000)
      : null

    let unsubscribeProfile = null

    const unsubscribeAuth = onAuthStateChanged(auth, async (nextUser) => {
      if (unsubscribeProfile) {
        unsubscribeProfile()
        unsubscribeProfile = null
      }

      if (!nextUser) {
        const isRedirecting = safeSessionStorageGet('swadhyay_auth_redirecting') === 'true'
        setUser(null)
        setProfile(null)
        if (!isRedirecting) {
          setAuthLoading(false)
        }
        return
      }

      safeSessionStorageRemove('swadhyay_auth_redirecting')
      setUser(nextUser)
      setAuthLoading(false)
      setLoginModalState((prev) => ({
        ...prev,
        isOpen: false,
        pendingAction: null,
      }))

      if (!db) {
        setProfile(null)
        setAuthLoading(false)
        return
      }

      const userRef = doc(db, 'users', nextUser.uid)
      const isBootstrapSuper =
        nextUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL && nextUser.emailVerified !== false

      // Auth creation time from Firebase metadata (permanent account creation timestamp)
      const rawCreationTime = nextUser.metadata?.creationTime
      const parsedDate = rawCreationTime ? new Date(rawCreationTime) : null
      const authCreationTime = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate : null

      // Sync non-privileged profile fields without overriding an existing user's role.
      const baseProfile = {
        uid: nextUser.uid,
        email: nextUser.email || '',
        displayName: nextUser.displayName || '',
        photoURL: nextUser.photoURL || '',
        lastLoginAt: serverTimestamp(),
      }
      if (isBootstrapSuper) {
        baseProfile.role = 'super_admin'
      }

      // Check whether user profile document already exists in Firestore
      try {
        const snap = await getDoc(userRef)
        const existingData = snap.exists() ? snap.data() || {} : null
        const effectiveRole = isBootstrapSuper
          ? 'super_admin'
          : resolveRole(nextUser, existingData)

        // Log out all non-admin users so they visit freshly via Unique ID
        if (!hasAdminAccess(effectiveRole)) {
          clearStaleSiteCaches()
          setUser(null)
          setProfile(null)
          setAuthLoading(false)
          await signOut(auth).catch(() => {})
          return
        }

        const initialTimestamp = authCreationTime || serverTimestamp()
        if (!snap.exists()) {
          // Brand new admin registration in Firestore
          const initialProfile = {
            ...baseProfile,
            role: 'super_admin',
            accountStatus: 'active',
            createdAt: initialTimestamp,
            firstLoginAt: initialTimestamp,
          }
          setProfile(initialProfile)
          await setDoc(userRef, initialProfile, { merge: true })
        } else {
          // Existing admin user - update login time and fill in creation timestamps if missing
          setProfile(existingData)
          const updates = { ...baseProfile }
          // Preserve user-edited display name so it isn't overwritten by Google Auth
          if (existingData.displayName) {
            updates.displayName = existingData.displayName
          }
          if (!existingData.createdAt || !existingData.firstLoginAt) {
            updates.createdAt = existingData.createdAt || initialTimestamp
            updates.firstLoginAt = existingData.firstLoginAt || initialTimestamp
          }
          await setDoc(userRef, updates, { merge: true })
        }
      } catch (err) {
        console.warn('[AuthContext] User profile sync warning:', err)
        if (!isBootstrapSuper) {
          clearStaleSiteCaches()
          setUser(null)
          setProfile(null)
          setAuthLoading(false)
          await signOut(auth).catch(() => {})
          return
        }
        setProfile((prev) => prev || {
          ...baseProfile,
          role: 'super_admin',
          accountStatus: 'active',
        })
      }

      unsubscribeProfile = onSnapshot(
        userRef,
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data()
            if (!hasAdminAccess(resolveRole(nextUser, data))) {
              clearStaleSiteCaches()
              setUser(null)
              setProfile(null)
              signOut(auth).catch(() => {})
              setAuthLoading(false)
              return
            }
            setProfile(data)
          }
          setAuthLoading(false)
        },
        (err) => {
          console.warn('[AuthContext] Profile snapshot listener warning:', err)
          setAuthLoading(false)
        },
      )
    })

    return () => {
      if (redirectTimeout) clearTimeout(redirectTimeout)
      if (unsubscribeProfile) unsubscribeProfile()
      unsubscribeAuth()
    }
  }, [])

  const isSigningInRef = useRef(false)

  const signInWithGoogle = useCallback(async (messages = {}) => {
    if (isSigningInRef.current) return false
    isSigningInRef.current = true
    setAuthError('')

    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setAuthError(
        messages.authNotConfigured ||
          'Add VITE_FIREBASE_* variables to .env to enable Google Sign-In.',
      )
      isSigningInRef.current = false
      return false
    }

    try {
      if (googleProvider) {
        googleProvider.setCustomParameters({
          prompt: 'select_account',
        })
      }

      // Do NOT setAuthBusy(true) / disable the button before window.open!
      // In mobile Chrome, disabling the button during the click event drops the
      // transient user activation token, causing the browser to block the popup.
      let userCredential = null
      try {
        userCredential = await signInWithPopup(auth, googleProvider)
      } catch (popupError) {
        console.warn('[AuthContext] Popup sign-in notice:', popupError?.code, popupError?.message)
        // If user explicitly dismissed or cancelled the popup, do not show error banner
        if (
          popupError?.code === 'auth/popup-closed-by-user' ||
          popupError?.code === 'auth/cancelled-popup-request'
        ) {
          return false
        }

        // If popup was blocked or unsupported in this environment
        if (
          popupError?.code === 'auth/popup-blocked' ||
          popupError?.code === 'auth/operation-not-supported-in-this-environment'
        ) {
          // In in-app browsers (Telegram, WhatsApp, Instagram), Google strictly rejects OAuth with 403 disallowed_useragent
          if (isInAppBrowser()) {
            setAuthError(
              'आप Telegram/WhatsApp/Instagram इन-ऐप ब्राउज़र में हैं। Google सुरक्षा नीतियों के कारण इसमें Google लॉगिन संभव नहीं है। कृपया इस पेज को सामान्य Chrome या Safari ब्राउज़र में खोलें।'
            )
            return false
          }

          console.info('[AuthContext] Popup blocked or unsupported, falling back to redirect...')
          setAuthBusy(true)
          safeSessionStorageSet('swadhyay_auth_redirecting', 'true')
          try {
            await signInWithRedirect(auth, googleProvider)
            return true
          } catch (redirectError) {
            safeSessionStorageRemove('swadhyay_auth_redirecting')
            throw redirectError
          }
        }

        // Rethrow other errors (e.g., unauthorized domain, network failure)
        throw popupError
      }

      setAuthBusy(true)
      if (userCredential?.user) {
        setUser(userCredential.user)
        setAuthLoading(false)
        setLoginModalState((prev) => ({
          ...prev,
          isOpen: false,
          pendingAction: null,
        }))
        return true
      }
      return true
    } catch (error) {
      console.warn('[AuthContext] Google sign-in warning:', error?.code, error?.message)
      if (
        error?.code !== 'auth/popup-closed-by-user' &&
        error?.code !== 'auth/cancelled-popup-request'
      ) {
        const msg = mapAuthErrorMessage(error?.code, error?.message, messages)
        setAuthError(msg)
      }
      return false
    } finally {
      isSigningInRef.current = false
      setAuthBusy(false)
    }
  }, [])

  const signOutUser = useCallback(async (messages = {}) => {
    if (!auth) return
    setAuthError('')
    setAuthBusy(true)
    try {
      await signOut(auth)
    } catch {
      setAuthError(messages.authError || 'Could not sign out. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }, [])

  const clearAuthError = useCallback(() => setAuthError(''), [])

  const getIdToken = useCallback(async () => {
    if (!user) return null
    return user.getIdToken()
  }, [user])

  const role = useMemo(() => resolveRole(user, profile), [user, profile])
  const isAdmin = useMemo(() => hasAdminAccess(role), [role])
  const isSuperAdmin = useMemo(() => isSuperAdminRole(role), [role])

  useEffect(() => {
    setAnalyticsAdminSuppressed(isAdmin)
  }, [isAdmin])

  const value = useMemo(
    () => ({
      user,
      profile,
      role,
      isAdmin,
      isSuperAdmin,
      authLoading,
      authBusy,
      authError,
      clearAuthError,
      signInWithGoogle,
      signOutUser,
      getIdToken,
      loginModalState,
      openLoginModal,
      closeLoginModal,
      requireAuth,
    }),
    [
      user,
      profile,
      role,
      isAdmin,
      isSuperAdmin,
      authLoading,
      authBusy,
      authError,
      clearAuthError,
      signInWithGoogle,
      signOutUser,
      getIdToken,
      loginModalState,
      openLoginModal,
      closeLoginModal,
      requireAuth,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
