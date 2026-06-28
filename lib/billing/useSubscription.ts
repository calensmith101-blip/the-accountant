'use client'

import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from '@/lib/firebase/client'

export type ClientBillingStatus = 'loading' | 'active' | 'grace' | 'locked'

function toMillis(value: any): number | null {
  if (!value) return null
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return null
}

export function useSubscription(user: User | null | undefined) {
  const [billing, setBilling] = useState<Record<string, any> | null | undefined>(undefined)
  const [error, setError] = useState('')

  useEffect(() => {
    if (user === undefined) return
    if (!user) {
      setBilling(null)
      setError('')
      return
    }
    return onSnapshot(doc(db, 'users', user.uid, 'billing', 'subscription'), (snap) => {
      setBilling(snap.exists() ? snap.data() : null)
      setError('')
    }, (err) => {
      console.error('Subscription listener failed', err)
      setError(err.message)
      setBilling(null)
    })
  }, [user])

  return useMemo(() => {
    if (user === undefined || billing === undefined) return { status: 'loading' as ClientBillingStatus, billing, error }
    const subscriptionStatus = String(billing?.status || 'none')
    const now = Date.now()
    const graceUntil = toMillis(billing?.graceUntil)
    const active = billing?.appAccess === true || subscriptionStatus === 'active' || subscriptionStatus === 'trialing'
    const grace = !active && (subscriptionStatus === 'past_due' || subscriptionStatus === 'incomplete') && !!graceUntil && now < graceUntil
    const status: ClientBillingStatus = active ? 'active' : grace ? 'grace' : 'locked'
    return { status, billing, error, graceUntil }
  }, [user, billing, error])
}
