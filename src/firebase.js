import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  inMemoryPersistence,
  setPersistence,
} from 'firebase/auth'
import { getDatabase } from 'firebase/database'
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'bhugol-quiz.firebaseapp.com',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

/**
 * True when the minimum required Firebase Web SDK env variables are defined.
 */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId,
)

/**
 * Reuse an existing Firebase App instance across Vite HMR updates.
 */
export const app = isFirebaseConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null

export const auth = app ? getAuth(app) : null
if (auth) {
  // Gracefully fallback persistence for restrictive environments (Safari Private Browsing, incognito, webviews)
  setPersistence(auth, indexedDBLocalPersistence).catch(() => {
    setPersistence(auth, browserLocalPersistence).catch(() => {
      setPersistence(auth, browserSessionPersistence).catch(() => {
        setPersistence(auth, inMemoryPersistence).catch(() => {})
      })
    })
  })
}
export const googleProvider = auth ? new GoogleAuthProvider() : null

if (googleProvider) {
  googleProvider.setCustomParameters({
    prompt: 'select_account',
  })
}

function initFirestore(firebaseApp) {
  if (!firebaseApp) return null
  try {
    return initializeFirestore(firebaseApp, {
      localCache: memoryLocalCache(),
    })
  } catch {
    return getFirestore(firebaseApp)
  }
}

function initRtdb(firebaseApp) {
  if (!firebaseApp || !firebaseConfig.databaseURL) return null
  try {
    return getDatabase(firebaseApp)
  } catch (err) {
    console.warn('Realtime Database init failed:', err)
    return null
  }
}

export const db = initFirestore(app)
export const rtdb = initRtdb(app)
export const storage = app ? getStorage(app) : null
