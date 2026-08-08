'use client'

import { ReactNode } from 'react'
import type { User } from 'firebase/auth'
import BillingPanel from '@/components/billing/BillingPanel'
import { useSubscription } from '@/lib/billing/useSubscription'

export default function SubscriptionGate({ user, children }: { user: User; children: ReactNode }) {
  const { status, billing, error } = useSubscription(user)

  if (status === 'loading') {
    return <div className="min-h-screen grid place-items-center text-wj-muted">Checking subscription...</div>
  }

  if (error) {
    return (
      <div className="min-h-screen grid place-items-center p-5">
        <div className="wj-panel max-w-lg p-6 text-sm text-red-200">Could not check subscription: {error}</div>
      </div>
    )
  }

  if (status === 'locked') return <BillingPanel user={user} billing={billing} status={status} />

  return (
    <>
      {status === 'grace' && (
        <div className="border-b border-amber-400/20 bg-amber-500/10 px-4 py-2 text-center text-xs font-bold text-amber-100">
          Payment needs attention. You are in the 5-day grace period before the app locks.
        </div>
      )}
      {children}
    </>
  )
}
