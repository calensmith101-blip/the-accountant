import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

let cachedApp: App | null = null

function serviceAccountFromEnv(): ServiceAccount {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (json) return JSON.parse(json) as ServiceAccount

  const projectId = process.env.FIREBASE_PROJECT_ID
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Firebase Admin is not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.')
  }

  return { projectId, clientEmail, privateKey }
}

function adminApp() {
  if (cachedApp) return cachedApp
  cachedApp = getApps().length ? getApps()[0] : initializeApp({ credential: cert(serviceAccountFromEnv()) })
  return cachedApp
}

export function getAdminAuth() {
  return getAuth(adminApp())
}

export function getAdminDb() {
  return getFirestore(adminApp())
}

export async function verifyBearerToken(request: Request) {
  const header = request.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : ''
  if (!token) throw new Error('Missing login token.')
  return getAdminAuth().verifyIdToken(token, true)
}
