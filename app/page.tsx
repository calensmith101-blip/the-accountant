import Link from 'next/link'
import { Calculator, CreditCard, LockKeyhole, Sparkles } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default function HomePage() {
  return (
    <main className="min-h-screen bg-wj-bg px-5 py-10 text-wj-text">
      <section className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div className="wj-panel overflow-hidden p-6 sm:p-9">
          <p className="wj-badge border-amber-400/20 bg-amber-400/10 text-amber-200">Demo and full app in one place</p>
          <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-6xl">The Accountant</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-zinc-300">
            Quotes, invoices, jobs, customers, expenses, tax notes and business records for small operators who want one simple workspace.
          </p>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">
            You can open the demo without signing in. After creating an account and subscribing, this same app unlocks the full saved-data version for that user.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/dashboard" className="wj-btn-primary justify-center"><Calculator className="h-4 w-4" /> Open free demo</Link>
            <Link href="/signup" className="wj-btn-secondary justify-center"><CreditCard className="h-4 w-4" /> Create account</Link>
            <Link href="/login" className="wj-btn-secondary justify-center"><LockKeyhole className="h-4 w-4" /> Log in</Link>
          </div>
        </div>

        <div className="grid gap-4">
          <div className="wj-card p-5">
            <div className="rounded-2xl bg-gradient-to-br from-amber-500/20 to-red-500/5 p-4 text-amber-200">
              <Sparkles className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-xl font-black">How access works</h2>
            <div className="mt-4 space-y-3 text-sm leading-6 text-zinc-400">
              <p><strong className="text-white">No login:</strong> demo mode with fake sample data.</p>
              <p><strong className="text-white">Logged in but unpaid:</strong> demo mode with upgrade prompts only.</p>
              <p><strong className="text-white">Paid:</strong> full app unlocks and data saves to that user account.</p>
              <p><strong className="text-white">Unpaid after grace:</strong> saved data is locked, not deleted, until billing is fixed.</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}