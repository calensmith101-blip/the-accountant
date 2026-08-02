'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Briefcase, FileText, Plus, Receipt, Search, Users } from 'lucide-react'
import { useUserCollection, useWorkspaceCollection } from '@/lib/firebase/hooks'
import { clientKey, matchesClient, type ClientSummary } from '@/lib/clientRecords'
import { formatCurrency } from '@/lib/finance'
import { cn, jobStatusLabel, statusColor } from '@/lib/utils'
import { useWorkspace } from '@/lib/WorkspaceContext'
import type { Job } from '@/types/app'

function docBelongsToJob(row: any, job: any) {
  if (Array.isArray(row.linkedJobIds) && row.linkedJobIds.includes(job.id)) return true
  if (Array.isArray(row.linkedJobs) && row.linkedJobs.some((j: any) => j?.id === job.id)) return true
  if (row.linkedJobId && row.linkedJobId === job.id) return true
  if (row.jobId && row.jobId === job.id) return true
  if (row.linkedJobNumber && job.jobNumber && row.linkedJobNumber === job.jobNumber) return true
  if (row.jobNumber && job.jobNumber && row.jobNumber === job.jobNumber) return true
  return false
}

function clientFromJob(job: any): ClientSummary {
  return {
    id: job.clientId || clientKey(job.customerName || 'Unnamed client'),
    name: job.customerName || 'Unnamed client',
    phone: job.customerPhone || '',
    email: job.customerEmail || '',
    address: job.siteAddress || '',
  }
}

export default function ClientJobIndex() {
  const { wsId, workspace } = useWorkspace()
  const customers = useUserCollection<any>('customers')
  const quotes = useUserCollection<any>('quotes', 'quoteDate')
  const invoices = useUserCollection<any>('invoices', 'invoiceDate')
  const jobs = useWorkspaceCollection<Job>(wsId, 'jobs', 'createdAt')
  const [search, setSearch] = useState('')

  const clients = useMemo(() => {
    const byId = new Map<string, ClientSummary>()

    customers.data.forEach(c => {
      const client: ClientSummary = {
        id: c.id,
        name: c.name || c.customerName || c.clientName || 'Unnamed client',
        phone: c.phone || c.customerPhone || c.clientPhone || '',
        email: c.email || c.customerEmail || c.clientEmail || '',
        address: c.address || c.siteAddress || '',
        suburb: c.suburb || '',
      }
      byId.set(client.id, client)
    })

    jobs.data.forEach(job => {
      const row = job as any
      const id = row.clientId || clientKey(job.customerName || '')
      if (id && !byId.has(id)) byId.set(id, clientFromJob(job))
    })

    const needle = search.trim().toLowerCase()
    return Array.from(byId.values())
      .map(client => {
        const clientJobs = jobs.data
          .filter(job => matchesClient(job, client))
          .sort((a, b) => String(b.jobNumber || '').localeCompare(String(a.jobNumber || '')))
        const clientQuotes = quotes.data.filter(q => (q.workspaceId || 'my-business') === wsId && matchesClient(q, client))
        const clientInvoices = invoices.data.filter(i => (i.workspaceId || 'my-business') === wsId && matchesClient(i, client))
        return { client, jobs: clientJobs, quotes: clientQuotes, invoices: clientInvoices }
      })
      .filter(row => {
        if (!needle) return true
        return JSON.stringify(row).toLowerCase().includes(needle)
      })
      .sort((a, b) => a.client.name.localeCompare(b.client.name))
  }, [customers.data, jobs.data, quotes.data, invoices.data, search])

  const loading = customers.loading || jobs.loading || quotes.loading || invoices.loading
  const error = customers.error || jobs.error || quotes.error || invoices.error
  const totalJobs = clients.reduce((sum, row) => sum + row.jobs.length, 0)
  const outstanding = invoices.data
    .filter(i => (i.workspaceId || 'my-business') === wsId)
    .reduce((sum, i) => sum + Number(i.balanceOwing || 0), 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="wj-badge mb-3">client files</p>
          <h1 className="text-3xl font-black tracking-tight">{workspace.label} — Clients & Jobs</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Open a client first, then choose the job number. Quotes and invoices stay filed under that job.
          </p>
        </div>
        <Link href="/customers/new" className="wj-btn-primary sm:self-center">
          <Plus className="h-4 w-4" /> New Client
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Summary label="Clients" value={String(clients.length)} />
        <Summary label="Job numbers" value={String(totalJobs)} />
        <Summary label="Outstanding" value={formatCurrency(outstanding)} tone="text-amber-300" />
      </div>

      <div className="wj-card-soft flex items-center gap-3 p-3">
        <Search className="h-4 w-4 shrink-0 text-zinc-500" />
        <input
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
          placeholder="Search clients, job numbers, quotes or invoices..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {error && <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
      {loading && <div className="wj-card p-6 text-center text-sm text-zinc-500">Loading client files...</div>}
      {!loading && clients.length === 0 && (
        <div className="wj-card p-8 text-center">
          <Users className="mx-auto mb-3 h-10 w-10 text-zinc-600" />
          <p className="font-semibold text-zinc-400">No clients yet</p>
          <Link href="/customers/new" className="wj-btn-primary mt-4 inline-flex"><Plus className="h-4 w-4" /> New Client</Link>
        </div>
      )}

      <div className="space-y-3">
        {clients.map(({ client, jobs, quotes: clientQuotes, invoices: clientInvoices }) => (
          <section key={client.id} className="wj-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <Link href={`/customers/${encodeURIComponent(client.id)}`} className="text-lg font-black text-white hover:text-amber-200">
                  {client.name}
                </Link>
                <div className="mt-1 flex flex-wrap gap-3 text-xs text-zinc-500">
                  {client.phone && <span>{client.phone}</span>}
                  {client.email && <span>{client.email}</span>}
                  {client.address && <span>{client.address}</span>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/jobs/new?clientId=${encodeURIComponent(client.id)}`} className="wj-btn-secondary">
                  <Plus className="h-4 w-4" /> New Job
                </Link>
                <Link href={`/customers/${encodeURIComponent(client.id)}`} className="wj-btn-ghost">
                  Open Client
                </Link>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {jobs.length === 0 && (
                <div className="p-4 text-sm text-zinc-500">No job numbers yet. Create a job for this client first, then file quotes and invoices inside it.</div>
              )}
              {jobs.map(job => {
                const jobQuotes = clientQuotes.filter(q => docBelongsToJob(q, job))
                const jobInvoices = clientInvoices.filter(i => docBelongsToJob(i, job))
                const owing = jobInvoices.reduce((sum, inv) => sum + Number(inv.balanceOwing || 0), 0)
                return (
                  <div key={job.id} className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <Link href={`/jobs/${job.id}`} className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-black text-amber-300">{job.jobNumber || 'Job'}</span>
                          <span className={cn('wj-badge', statusColor[job.status] ?? '')}>{jobStatusLabel[job.status] ?? job.status}</span>
                          {owing > 0 && <span className="text-xs font-bold text-red-300">Owing {formatCurrency(owing)}</span>}
                        </div>
                        <p className="mt-1 font-bold text-white">{job.jobTitle || 'Untitled job'}</p>
                        {job.siteAddress && <p className="text-xs text-zinc-500">{job.siteAddress}</p>}
                      </Link>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/quotes/new?jobId=${job.id}&clientId=${client.id}&wsId=my-business`} className="wj-btn-ghost">
                          <FileText className="h-4 w-4" /> Quote
                        </Link>
                        <Link href={`/invoices/new?jobId=${job.id}&clientId=${client.id}&wsId=my-business`} className="wj-btn-ghost">
                          <Receipt className="h-4 w-4" /> Invoice
                        </Link>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <MiniList label="Quotes" empty="No quote filed" rows={jobQuotes} numberKey="quoteNumber" base="quotes" />
                      <MiniList label="Invoices" empty="No invoice filed" rows={jobInvoices} numberKey="invoiceNumber" base="invoices" />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function Summary({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</p>
      <p className={cn('mt-1 text-xl font-black', tone)}>{value}</p>
    </div>
  )
}

function MiniList({ label, empty, rows, numberKey, base }: {
  label: string
  empty: string
  rows: any[]
  numberKey: 'quoteNumber' | 'invoiceNumber'
  base: 'quotes' | 'invoices'
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</p>
      {rows.length === 0 && <p className="text-xs text-zinc-600">{empty}</p>}
      <div className="space-y-1.5">
        {rows.map(row => (
          <Link key={row.id} href={`/${base}/${row.id}?wsId=${row.workspaceId || 'my-business'}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
            <span className="font-mono font-bold text-amber-300">{row[numberKey] || label.slice(0, -1)}</span>
            <span className="truncate text-zinc-400">{row.status || ''}</span>
            <span className="ml-auto font-bold text-white">{formatCurrency(row.total)}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
