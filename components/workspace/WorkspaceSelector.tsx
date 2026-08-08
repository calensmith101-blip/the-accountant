import Link from 'next/link'
import { ArrowRight, Briefcase, DollarSign, Wrench } from 'lucide-react'

export default function WorkspaceSelector() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4">
      <div>
        <p className="wj-badge mb-3 border-amber-400/20 bg-amber-400/10 text-amber-200">The Accountant</p>
        <h1 className="text-3xl font-black tracking-tight">Business workspace</h1>
        <p className="mt-2 text-sm text-zinc-400">Your clients, jobs, quotes, invoices, finance and tax records are stored inside your own account.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/jobs" className="wj-card group flex flex-col items-start gap-4 p-6 transition-all hover:-translate-y-0.5">
          <div className="rounded-2xl bg-gradient-to-br from-red-600 to-amber-500 p-3 shadow-lg"><Wrench className="h-6 w-6 text-white" /></div>
          <div><p className="text-lg font-black">Jobs and clients</p><p className="mt-2 text-sm text-zinc-400">Open your main work records and job tracking.</p></div>
          <span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-white/60 group-hover:text-white">Open <ArrowRight className="h-3 w-3" /></span>
        </Link>
        <Link href="/finance" className="wj-card group flex flex-col items-start gap-4 p-6 transition-all hover:-translate-y-0.5">
          <div className="rounded-2xl bg-gradient-to-br from-green-600 to-emerald-500 p-3 shadow-lg"><DollarSign className="h-6 w-6 text-white" /></div>
          <div><p className="text-lg font-black">Finance / Tax</p><p className="mt-2 text-sm text-zinc-400">Income, expenses, tax set-aside and EOFY summary.</p></div>
          <span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-white/60 group-hover:text-white">Open <ArrowRight className="h-3 w-3" /></span>
        </Link>
      </div>
      <Link href="/my-business/jobs" className="wj-card flex items-center justify-between gap-4 p-5 transition-all hover:-translate-y-0.5">
        <div className="flex items-center gap-4"><div className="rounded-2xl bg-white/10 p-3"><Briefcase className="h-6 w-6 text-amber-300" /></div><div><p className="text-lg font-black">Detailed job workspace</p><p className="text-xs text-zinc-400">Advanced job detail screens and linked records.</p></div></div>
        <ArrowRight className="h-5 w-5 text-zinc-500" />
      </Link>
    </div>
  )
}
