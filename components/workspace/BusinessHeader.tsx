'use client'

import Link from 'next/link'
import { Building2, ChevronsUpDown } from 'lucide-react'
import { useWorkspace } from '@/lib/WorkspaceContext'

export default function BusinessHeader() {
  const { workspace } = useWorkspace()
  return (
    <div className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-black/60 px-4 py-3 backdrop-blur-xl lg:hidden">
      <div className="min-w-0">
        <p className="truncate text-sm font-black">{workspace.label}</p>
        <p className="truncate text-xs text-zinc-500">{workspace.sublabel}</p>
      </div>
      <Link href="/my-business" className="ml-3 inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300">
        <Building2 className="h-4 w-4 text-violet-300" />
        Switch
        <ChevronsUpDown className="h-3.5 w-3.5 text-zinc-500" />
      </Link>
    </div>
  )
}
