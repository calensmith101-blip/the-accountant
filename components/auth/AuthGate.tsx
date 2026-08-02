'use client'

import Link from 'next/link'
import { ReactNode, useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { auth } from '@/lib/firebase/client'
import SubscriptionGate from '@/components/billing/SubscriptionGate'
import DemoBanner from '@/components/demo/DemoBanner'
import { ClientAccessProvider } from '@/lib/billing/clientAccess'

export default function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => onAuthStateChanged(auth, setUser), [])

  if (user === undefined) {
    return <div className="min-h-screen grid place-items-center text-wj-muted">Loading The Accountant...</div>
  }

  if (!user) {
    return (
      <ClientAccessProvider value={{ status: 'demo', demoMode: true, canUseCloud: false }}>
        <DemoBanner />
        <div className="border-b border-white/10 bg-black/35 px-4 py-3 text-center text-xs text-zinc-400 backdrop-blur-xl">
          Demo mode is open to everyone. To save real customers, jobs, quotes and invoices, <Link className="font-bold text-amber-200" href="/signup">create an account</Link> or <Link className="font-bold text-amber-200" href="/login">log in</Link>.
        </div>
        {children}
      </ClientAccessProvider>
    )
  }

  return <SubscriptionGate user={user}>{children}</SubscriptionGate>
}