'use client'

import Link from 'next/link'
import { ReactNode } from 'react'
import type { User } from 'firebase/auth'
import DemoBanner from '@/components/demo/DemoBanner'
import { useSubscription } from '@/lib/billing/useSubscription'
import { ClientAccessProvider } from '@/lib/billing/clientAccess'

export default function SubscriptionGate({ user, children }: { user: User; children: ReactNode }) {
  const { status, error } = useSubscription(user)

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

  if (status === 'locked') {
    return (
      <ClientAccessProvider value={{ status: 'locked', demoMode: true, canUseCloud: false, upgradeRequired: true }}>
        <DemoBanner />
        <div className="border-b border-amber-400/20 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-100">
          This signed-in account is in demo mode because there is no active subscription. Stored business data is locked, not deleted. <Link className="font-black underline decoration-amber-200/50 underline-offset-4" href="/billing">Upgrade or manage billing</Link>.
        </div>
        {children}
      </ClientAccessProvider>
    )
  }

  return (
    <ClientAccessProvider value={{ status, demoMode: false, canUseCloud: true, upgradeRequired: false }}>
      {status === 'grace' && (
        <div className="border-b border-amber-400/20 bg-amber-500/10 px-4 py-2 text-center text-xs font-bold text-amber-100">
          Payment needs attention. Full access remains available during the grace period.
        </div>
      )}
      {children}
    </ClientAccessProvider>
  )
}