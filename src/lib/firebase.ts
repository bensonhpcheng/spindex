import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import {
  CACHE_SIZE_UNLIMITED,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'
import { startAppCheck } from './appCheck'

const required = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const

const missing = required.filter((key) => !import.meta.env[key])
if (missing.length > 0) {
  throw new Error(
    `Missing Firebase config: ${missing.join(', ')}. ` +
      'Copy .env.example to .env and fill in the values from the Firebase console ' +
      '(docs/SETUP.md §2.4).',
  )
}

// These values are public by design — they ship in the client bundle.
// Authorization lives in firestore.rules, not here.
export const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
})

// Before anything that talks to Firebase, or the first requests go without it.
startAppCheck(app)

export const auth = getAuth(app)

// SPEC §4.2: persistentLocalCache with multi-tab support. The legacy
// enableIndexedDbPersistence is deprecated and fails on a second tab — do not
// reintroduce it. T-05 builds the offline indicator and duplicate check on top
// of this cache; enabling it here means auth-gated reads are already warm.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
    // The default trims old entries past 40 MB, which a shelf of photos can reach. In a
    // shop with no signal, a trimmed record would read as "you don't own this" (ADR-067).
    cacheSizeBytes: CACHE_SIZE_UNLIMITED,
  }),
})

/** The offline copy needs IndexedDB. Ask for that, not for a browser by name: Edge has it too. */
export function persistenceSupported(): boolean {
  return typeof indexedDB !== 'undefined'
}
