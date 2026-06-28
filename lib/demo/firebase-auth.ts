import { DEMO_USER } from './data'
export type User = typeof DEMO_USER
export type Auth = { currentUser: User }
export function getAuth(): Auth { return { currentUser: DEMO_USER } }
export function onAuthStateChanged(_auth: Auth, callback: (user: User | null) => void) { const timer = setTimeout(() => callback(DEMO_USER), 0); return () => clearTimeout(timer) }
export async function signInWithEmailAndPassword(..._args: any[]) { return { user: DEMO_USER } }
export async function createUserWithEmailAndPassword(..._args: any[]) { return { user: DEMO_USER } }
export async function signOut(..._args: any[]) { return undefined }
