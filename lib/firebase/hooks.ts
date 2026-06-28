'use client'

import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore'
import { auth, db, jobSubPath, userCollectionPath } from '@/lib/firebase/client'
import { DEMO_USER, findDemoDoc, getDemoCollection, type DemoUser } from '@/lib/demo/data'

type AppUser = User | DemoUser

export function useDemoUser() {
  return DEMO_USER
}

export function useFirebaseUser() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => onAuthStateChanged(auth, setUser), [])
  return user
}

export function useUserCollection<T = any>(collectionName: string, sortField = 'createdAt') {
  const user = useFirebaseUser()
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const demoData = useMemo(() => getDemoCollection(collectionName) as T[], [collectionName])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setData(demoData)
      setLoading(false)
      setError(null)
      return
    }
    setLoading(true)
    const ref = collection(db, userCollectionPath(user.uid, collectionName))
    const q = query(ref, orderBy(sortField, 'desc'))
    return onSnapshot(q, (snap) => {
      setData(snap.docs.map(d => ({ id: d.id, ...d.data() } as T)))
      setLoading(false)
      setError(null)
    }, (err) => {
      setError(err.message)
      setLoading(false)
    })
  }, [user, collectionName, sortField, demoData])

  return { user: (user || DEMO_USER) as AppUser, data, loading, error, demoMode: !user }
}

/** Listen to a single job document, or return sample data in demo mode. */
export function useJob(jobId: string | undefined) {
  const user = useFirebaseUser()
  const [job, setJob] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const demoJob = useMemo(() => jobId ? findDemoDoc(jobId) : null, [jobId])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setJob(demoJob)
      setLoading(false)
      return
    }
    if (!jobId) {
      setJob(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const ref = doc(db, userCollectionPath(user.uid, 'jobs'), jobId)
    return onSnapshot(ref, (snap) => {
      setJob(snap.exists() ? { id: snap.id, ...snap.data() } : null)
      setLoading(false)
    }, () => {
      setJob(null)
      setLoading(false)
    })
  }, [user, jobId, demoJob])

  return { user: (user || DEMO_USER) as AppUser, job, loading, demoMode: !user }
}

/** Listen to a sub-collection under a job: users/{uid}/jobs/{jobId}/{sub}. */
export function useJobSubCollection<T = any>(
  jobId: string | undefined,
  subCollection: string,
  sortField = 'createdAt'
) {
  const user = useFirebaseUser()
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const demoData = useMemo(() => jobId ? getDemoCollection(`users/${DEMO_USER.uid}/jobs/${jobId}/${subCollection}`) as T[] : [] as T[], [jobId, subCollection])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setData(demoData)
      setLoading(false)
      setError(null)
      return
    }
    if (!jobId) {
      setData([])
      setLoading(false)
      return
    }
    setLoading(true)
    const ref = collection(db, jobSubPath(user.uid, jobId, subCollection))
    const q = query(ref, orderBy(sortField, 'desc'))
    return onSnapshot(q, (snap) => {
      setData(snap.docs.map(d => ({ id: d.id, ...d.data() } as T)))
      setLoading(false)
      setError(null)
    }, (err) => {
      setError(err.message)
      setData([])
      setLoading(false)
    })
  }, [user, jobId, subCollection, sortField, demoData])

  return { user: (user || DEMO_USER) as AppUser, data, loading, error, demoMode: !user }
}

/** Listen to a workspace collection: users/{uid}/workspaces/{wsId}/{collectionName}. */
export function useWorkspaceCollection<T = any>(
  wsId: string,
  collectionName: string,
  sortField = 'createdAt'
) {
  const user = useFirebaseUser()
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const demoData = useMemo(() => getDemoCollection(`users/${DEMO_USER.uid}/workspaces/${wsId}/${collectionName}`) as T[], [wsId, collectionName])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setData(demoData)
      setLoading(false)
      setError(null)
      return
    }
    if (!wsId || !collectionName) {
      setData([])
      setLoading(false)
      return
    }

    setLoading(true)
    const ref = collection(db, `users/${user.uid}/workspaces/${wsId}/${collectionName}`)
    const q = query(ref, orderBy(sortField, 'desc'))

    return onSnapshot(q, (snap) => {
      setData(snap.docs.map(d => ({ id: d.id, ...d.data() } as T)))
      setLoading(false)
      setError(null)
    }, (err) => {
      console.error('useWorkspaceCollection error:', err)
      setError(err.message)
      setData([])
      setLoading(false)
    })
  }, [user, wsId, collectionName, sortField, demoData])

  return { user: (user || DEMO_USER) as AppUser, data, loading, error, demoMode: !user }
}

/** Listen to a single workspace job document. */
export function useWorkspaceJob(wsId: string, jobId: string | undefined) {
  const user = useFirebaseUser()
  const [job, setJob] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const demoJob = useMemo(() => jobId ? findDemoDoc(`users/${DEMO_USER.uid}/workspaces/${wsId}/jobs/${jobId}`, jobId) : null, [wsId, jobId])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setJob(demoJob)
      setLoading(false)
      setError(null)
      return
    }
    if (!wsId || !jobId) {
      setJob(null)
      setLoading(false)
      return
    }

    setLoading(true)
    const ref = doc(db, `users/${user.uid}/workspaces/${wsId}/jobs/${jobId}`)

    return onSnapshot(ref, (snap) => {
      setJob(snap.exists() ? { id: snap.id, ...snap.data() } : null)
      setLoading(false)
      setError(null)
    }, (err) => {
      console.error('useWorkspaceJob error:', err)
      setError(err.message)
      setJob(null)
      setLoading(false)
    })
  }, [user, wsId, jobId, demoJob])

  return { user: (user || DEMO_USER) as AppUser, job, loading, error, demoMode: !user }
}

/** Listen to a sub-collection under a workspace job. */
export function useWorkspaceJobSub<T = any>(
  wsId: string,
  jobId: string | undefined,
  subCollection: string,
  sortField = 'createdAt'
) {
  const user = useFirebaseUser()
  const [data, setData] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const demoData = useMemo(() => jobId ? getDemoCollection(`users/${DEMO_USER.uid}/workspaces/${wsId}/jobs/${jobId}/${subCollection}`) as T[] : [] as T[], [wsId, jobId, subCollection])

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setData(demoData)
      setLoading(false)
      setError(null)
      return
    }
    if (!wsId || !jobId || !subCollection) {
      setData([])
      setLoading(false)
      return
    }

    setLoading(true)
    const ref = collection(db, `users/${user.uid}/workspaces/${wsId}/jobs/${jobId}/${subCollection}`)
    const q = query(ref, orderBy(sortField, 'desc'))

    return onSnapshot(q, (snap) => {
      setData(snap.docs.map(d => ({ id: d.id, ...d.data() } as T)))
      setLoading(false)
      setError(null)
    }, (err) => {
      console.error('useWorkspaceJobSub error:', err)
      setError(err.message)
      setData([])
      setLoading(false)
    })
  }, [user, wsId, jobId, subCollection, sortField, demoData])

  return { user: (user || DEMO_USER) as AppUser, data, loading, error, demoMode: !user }
}
