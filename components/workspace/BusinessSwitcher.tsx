'use client'

import Link from 'next/link'
import { Building2, ChevronsUpDown } from 'lucide-react'
import { useWorkspace } from '@/lib/WorkspaceContext'

export default function BusinessSwitcher({ compact=false }: { compact?: boolean }) {
  const { workspace } = useWorkspace()
  return <Link href="/my-business" className={compact
    ? "flex items-center justify-center rounded-2xl px-2 py-2 text-[10px] font-bold text-zinc-400 hover:bg-white/10 hover:text-white"
    : "flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 hover:bg-white/[0.07]"}>
    <Building2 className={compact ? "h-5 w-5 text-violet-300" : "h-5 w-5 shrink-0 text-violet-300"}/>
    {compact ? <span>Switch</span> : <><div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{workspace.label}</p><p className="truncate text-[11px] text-zinc-500">{workspace.sublabel}</p></div><ChevronsUpDown className="h-4 w-4 text-zinc-500"/></>}
  </Link>
}
