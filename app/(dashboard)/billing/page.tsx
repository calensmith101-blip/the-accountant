'use client'

import Link from 'next/link'
import { useRawFirebaseUser } from '@/lib/firebase/hooks'
import { useSubscription } from '@/lib/billing/useSubscription'
import BillingPanel from '@/components/billing/BillingPanel'

export default function BillingPage() {
  const user = useRawFirebaseUser()
  const { status, billing } = useSubscription(user)

  if (user === undefined || status === 'loading') return <div className="text-wj-muted">Loading billing...</div>

  if (!user) {
    return (
      <div className="wj-panel mx-auto max-w-xl p-6 text-center">
        <h1 className="text-2xl font-black">Create an account to unlock The Accountant</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-400">The demo is open without login. Full saved business records, PDF/email actions and subscription billing require an account.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/signup" className="wj-btn-primary justify-center">Create account</Link>
          <Link href="/login" className="wj-btn-secondary justify-center">Log in</Link>
        </div>
      </div>
    )
  }

  return <BillingPanel user={user} billing={billing} status={status} embedded />
}