import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? 'build-placeholder',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? 'build-placeholder',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'build-placeholder',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? 'build-placeholder',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? 'build-placeholder',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? 'build-placeholder',
}

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig)
export const auth = getAuth(firebaseApp)
export const db = getFirestore(firebaseApp)
export const storage = getStorage(firebaseApp)

/** users/{uid}/{collection} */
export function userCollectionPath(uid: string, collectionName: string) {
  return `users/${uid}/${collectionName}`
}

/** users/{uid}/jobs/{jobId}/{subCollection} */
export function jobSubPath(uid: string, jobId: string, subCollection: string) {
  return `users/${uid}/jobs/${jobId}/${subCollection}`
}
