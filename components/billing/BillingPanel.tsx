'use client'

import { useState } from 'react'
import { signOut, type User } from 'firebase/auth'
import { AlertTriangle, CreditCard, ExternalLink, Lock, LogOut, ShieldCheck } from 'lucide-react'
import { auth } from '@/lib/firebase/client'
import { cn } from '@/lib/utils'

type Props = {
  user: User
  billing?: Record<string, any> | null
  status?: 'active' | 'grace' | 'locked' | 'loading'
  embedded?: boolean
}

function dateLabel(value: any) {
  if (!value) return ''
  const date = typeof value.toDate === 'function' ? value.toDate() : typeof value.seconds === 'number' ? new Date(value.seconds * 1000) : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
}

async function redirectPost(url: string, token: string) {
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.url) throw new Error(json.error || 'Billing link could not be created.')
  window.location.href = json.url
}

export default function BillingPanel({ user, billing, status = 'locked', embedded = false }: Props) {
  const [loading, setLoading] = useState<'checkout' | 'portal' | 'signout' | ''>('')
  const [error, setError] = useState('')
  const demoUrl = process.env.NEXT_PUBLIC_DEMO_URL || ''
  const graceUntil = dateLabel(billing?.graceUntil)
  const subscriptionStatus = String(billing?.status || 'none')

  async function startCheckout() {
    setLoading('checkout'); setError('')
    try {
      const token = await user.getIdToken(true)
      await redirectPost('/api/billing/create-checkout', token)
    } catch (err: any) {
      setError(err?.message || 'Could not start checkout.')
      setLoading('')
    }
  }

  async function openPortal() {
    setLoading('portal'); setError('')
    try {
      const token = await user.getIdToken(true)
      await redirectPost('/api/billing/create-portal', token)
    } catch (err: any) {
      setError(err?.message || 'Could not open billing.')
      setLoading('')
    }
  }

  async function logout() {
    setLoading('signout')
    await signOut(auth)
    window.location.href = '/login'
  }

  const active = status === 'active'
  const grace = status === 'grace'

  return (
    <div className={cn('min-h-screen grid place-items-center p-5', embedded && 'min-h-[70vh]')}>
      <section className="wj-panel w-full max-w-2xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className={cn('rounded-2xl p-3', active ? 'bg-green-500/15 text-green-300' : grace ? 'bg-amber-500/15 text-amber-300' : 'bg-red-500/15 text-red-300')}>
            {active ? <ShieldCheck className="h-7 w-7" /> : grace ? <AlertTriangle className="h-7 w-7" /> : <Lock className="h-7 w-7" />}
          </div>
          <div>
            <p className="wj-badge mb-3 border-amber-400/20 bg-amber-400/10 text-amber-200">The Accountant public app</p>
            <h1 className="text-2xl font-black tracking-tight">
              {active ? 'Subscription active' : grace ? 'Payment grace period' : 'Subscription required'}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {active && 'Your account has full access to jobs, customers, quotes, invoices, finance, email and AI tools.'}
              {grace && `Your subscription payment needs attention. Full access remains available until ${graceUntil || 'the grace period ends'}.`}
              {!active && !grace && 'This account is locked to demo/billing mode. Renew or start a subscription to use saved customer and business records.'}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-zinc-300 sm:grid-cols-2">
          <div><span className="text-zinc-500">Signed in as</span><br /><span className="font-bold text-white">{user.email || user.uid}</span></div>
          <div><span className="text-zinc-500">Stripe status</span><br /><span className="font-bold text-white">{subscriptionStatus}</span></div>
          {billing?.currentPeriodEnd && <div><span className="text-zinc-500">Renewal / period end</span><br /><span className="font-bold text-white">{dateLabel(billing.currentPeriodEnd)}</span></div>}
          {billing?.graceUntil && <div><span className="text-zinc-500">Grace ends</span><br /><span className="font-bold text-white">{graceUntil}</span></div>}
        </div>

        {error && <p className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {!active && <button onClick={startCheckout} disabled={!!loading} className="wj-btn-primary flex-1 justify-center"><CreditCard className="h-4 w-4" /> {loading === 'checkout' ? 'Opening checkout...' : 'Start / renew subscription'}</button>}
          <button onClick={openPortal} disabled={!!loading} className="wj-btn-secondary flex-1 justify-center"><CreditCard className="h-4 w-4" /> {loading === 'portal' ? 'Opening billing...' : 'Manage billing'}</button>
          {demoUrl && <a href={demoUrl} className="wj-btn-secondary justify-center" target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /> Open demo</a>}
          <button onClick={logout} disabled={!!loading} className="wj-btn-secondary justify-center text-red-200 hover:border-red-300/30"><LogOut className="h-4 w-4" /> Sign out</button>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-zinc-500">
          Customer data is kept in your own account area. When payment is inactive, saved business features are locked rather than deleted. Access returns after billing is fixed.
        </p>
      </section>
    </div>
  )
}
