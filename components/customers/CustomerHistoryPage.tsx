'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Briefcase, Edit, FileText, Plus, Receipt } from 'lucide-react'
import { useUserCollection, useWorkspaceCollection } from '@/lib/firebase/hooks'
import { formatCurrency } from '@/lib/finance'
import { clientKey, matchesClient, type ClientSummary } from '@/lib/clientRecords'
import { cn, statusColor } from '@/lib/utils'

function docBelongsToJob(row: any, job: any) {
  if (Array.isArray(row.linkedJobIds) && row.linkedJobIds.includes(job.id)) return true
  if (Array.isArray(row.linkedJobs) && row.linkedJobs.some((j: any) => j?.id === job.id)) return true
  if (row.linkedJobId && row.linkedJobId === job.id) return true
  if (row.jobId && row.jobId === job.id) return true
  if (row.linkedJobNumber && job.jobNumber && row.linkedJobNumber === job.jobNumber) return true
  if (row.jobNumber && job.jobNumber && row.jobNumber === job.jobNumber) return true
  return false
}

export default function CustomerHistoryPage() {
  const params = useParams<{ id: string }>()
  const customers = useUserCollection<any>('customers')
  const quotes = useUserCollection<any>('quotes', 'quoteDate')
  const invoices = useUserCollection<any>('invoices', 'invoiceDate')
  const jobs = useWorkspaceCollection<any>('my-business', 'jobs', 'createdAt')
  const aiQuotes = useUserCollection<any>('aiRoughQuotes', 'createdAt')

  const id = decodeURIComponent(params.id)
  const customerRow = customers.data.find(c => c.id === id || clientKey(c.name || '') === clientKey(id))
  const client: ClientSummary = {
    id: customerRow?.id || id,
    name: customerRow?.name || id,
    phone: customerRow?.phone || '',
    email: customerRow?.email || '',
    address: customerRow?.address || '',
    suburb: customerRow?.suburb || '',
  }

  const clientJobs = jobs.data.filter(j => (j.workspaceId || 'my-business') !== 'petlet' && matchesClient(j, client))
  const clientQuotes = quotes.data.filter(q => (q.workspaceId || 'my-business') !== 'petlet' && matchesClient(q, client))
  const clientInvoices = invoices.data.filter(inv => (inv.workspaceId || 'my-business') !== 'petlet' && matchesClient(inv, client))
  const clientAiQuotes = aiQuotes.data.filter(q => (q.workspaceId || 'my-business') !== 'petlet' && matchesClient(q, client))
  const unfiledQuotes = clientQuotes.filter(q => !clientJobs.some(job => docBelongsToJob(q, job)))
  const unfiledInvoices = clientInvoices.filter(inv => !clientJobs.some(job => docBelongsToJob(inv, job)))
  const paid = clientInvoices.reduce((sum, inv) => sum + Number(inv.amountPaid || (String(inv.status || '').toUpperCase() === 'PAID' ? inv.total : 0) || 0), 0)
  const owing = clientInvoices.reduce((sum, inv) => sum + Number(inv.balanceOwing ?? Math.max(0, Number(inv.total || 0) - Number(inv.amountPaid || 0))), 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/customers" className="text-xs text-zinc-500 hover:text-zinc-300">Back to clients</Link>
          <h1 className="mt-2 text-3xl font-black tracking-tight">{client.name}</h1>
          <div className="mt-1 space-y-0.5 text-sm text-zinc-400">
            {client.phone && <p>{client.phone}</p>}
            {client.email && <p>{client.email}</p>}
            {(client.address || client.suburb) && <p>{[client.address, client.suburb].filter(Boolean).join(', ')}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {customerRow?.id && <Link href={`/customers/${encodeURIComponent(customerRow.id)}/edit`} className="wj-btn-secondary"><Edit className="h-4 w-4" /> Edit Client</Link>}
          <Link href={`/jobs/new?clientId=${client.id}`} className="wj-btn-primary"><Plus className="h-4 w-4" /> New Job</Link>
          <Link href={`/quotes/new?clientId=${client.id}`} className="wj-btn-secondary"><FileText className="h-4 w-4" /> Quote without job</Link>
          <Link href={`/invoices/new?clientId=${client.id}`} className="wj-btn-secondary"><Receipt className="h-4 w-4" /> Invoice without job</Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-5">
        <Card label="Jobs" value={String(clientJobs.length)} />
        <Card label="Quotes" value={String(clientQuotes.length)} />
        <Card label="Estimate drafts" value={String(clientAiQuotes.length)} />
        <Card label="Invoices paid" value={formatCurrency(paid)} />
        <Card label="Unpaid" value={formatCurrency(owing)} />
      </div>

      <section className="wj-card p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-bold">Job numbers</h2>
          <Link href={`/jobs/new?clientId=${client.id}`} className="text-xs font-bold text-amber-300">New job</Link>
        </div>
        <HistoryList empty="No jobs recorded for this client yet.">
          {clientJobs.map(job => (
            <JobFile key={job.id} job={job} quotes={clientQuotes.filter(q => docBelongsToJob(q, job))} invoices={clientInvoices.filter(inv => docBelongsToJob(inv, job))} clientId={client.id} />
          ))}
        </HistoryList>
      </section>

      {(unfiledQuotes.length > 0 || unfiledInvoices.length > 0) && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="wj-card p-4">
          <h2 className="mb-3 font-bold">Unfiled quotes</h2>
          <HistoryList empty="No quotes for this client yet.">
            {unfiledQuotes.map(q => (
              <Link key={q.id} href={`/quotes/${q.id}?wsId=${q.workspaceId || 'my-business'}`} className="block rounded-xl border border-white/10 p-3 hover:bg-white/5">
                <div className="flex items-center gap-2"><strong className="font-mono text-amber-300">{q.quoteNumber || 'Quote'}</strong><span className={cn('wj-badge', statusColor[q.status] ?? '')}>{q.status || 'DRAFT'}</span><span className="ml-auto font-bold">{formatCurrency(q.total)}</span></div>
                <p className="mt-1 text-xs text-zinc-500">No job number selected</p>
              </Link>
            ))}
          </HistoryList>
        </div>

        <div className="wj-card p-4">
          <h2 className="mb-3 font-bold">Unfiled invoices</h2>
          <HistoryList empty="No invoices for this client yet.">
            {unfiledInvoices.map(inv => (
              <Link key={inv.id} href={`/invoices/${inv.id}?wsId=${inv.workspaceId || 'my-business'}`} className="block rounded-xl border border-white/10 p-3 hover:bg-white/5">
                <div className="flex items-center gap-2"><strong className="font-mono text-amber-300">{inv.invoiceNumber || 'Invoice'}</strong><span className={cn('wj-badge', statusColor[inv.status] ?? '')}>{String(inv.status || 'DRAFT').replace('_', ' ')}</span><span className="ml-auto font-bold">{formatCurrency(inv.total)}</span></div>
                <p className="mt-1 text-xs text-zinc-500">Paid {formatCurrency(inv.amountPaid)} · Owing {formatCurrency(inv.balanceOwing)}</p>
              </Link>
            ))}
          </HistoryList>
        </div>
        </section>
      )}

      <section className="wj-card p-4">
        <h2 className="mb-3 font-bold">Quote Estimates</h2>
        <HistoryList empty="No quote estimates for this client yet.">
          {clientAiQuotes.map(q => (
            <div key={q.id} className="rounded-xl border border-white/10 p-3">
              <div className="flex items-center gap-2">
                <strong className="font-mono text-amber-300">{q.quoteNumber || 'quote estimator'}</strong>
                <span className="ml-auto font-bold">{formatCurrency(q.priceLow)} - {formatCurrency(q.priceHigh)}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">{q.jobType || q.scope || q.description || 'Draft estimate'}</p>
              {q.linkedJobNumber && <p className="mt-1 text-xs text-zinc-500">Job {q.linkedJobNumber}</p>}
            </div>
          ))}
        </HistoryList>
      </section>
    </div>
  )
}

function JobFile({ job, quotes, invoices, clientId }: { job: any; quotes: any[]; invoices: any[]; clientId: string }) {
  const owing = invoices.reduce((sum, inv) => sum + Number(inv.balanceOwing || 0), 0)
  return (
    <div className="rounded-xl border border-white/10 p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <Link href={`/jobs/${job.id}`} className="min-w-0 flex-1 hover:text-amber-200">
          <div className="flex flex-wrap items-center gap-2">
            <Briefcase className="h-4 w-4 text-zinc-500" />
            <strong className="font-mono text-amber-300">{job.jobNumber || 'Job'}</strong>
            <span>{job.jobTitle || job.title || 'Untitled job'}</span>
            {owing > 0 && <span className="text-xs font-bold text-red-300">Owing {formatCurrency(owing)}</span>}
          </div>
          <p className="mt-1 text-xs text-zinc-500">{job.siteAddress || job.address || ''}</p>
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/quotes/new?jobId=${job.id}&clientId=${clientId}&wsId=my-business`} className="wj-btn-ghost"><FileText className="h-4 w-4" /> Quote</Link>
          <Link href={`/invoices/new?jobId=${job.id}&clientId=${clientId}&wsId=my-business`} className="wj-btn-ghost"><Receipt className="h-4 w-4" /> Invoice</Link>
        </div>
      </div>
      <div className="mt-3 grid gap-2 lg:grid-cols-2">
        <DocumentList label="Quotes" empty="No quote filed under this job." rows={quotes} numberKey="quoteNumber" base="quotes" />
        <DocumentList label="Invoices" empty="No invoice filed under this job." rows={invoices} numberKey="invoiceNumber" base="invoices" />
      </div>
    </div>
  )
}

function DocumentList({ label, empty, rows, numberKey, base }: { label: string; empty: string; rows: any[]; numberKey: string; base: 'quotes' | 'invoices' }) {
  return (
    <div className="rounded-lg border border-white/[0.08] bg-black/20 p-3">
      <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</p>
      {rows.length === 0 && <p className="text-xs text-zinc-600">{empty}</p>}
      <div className="space-y-1.5">
        {rows.map(row => (
          <Link key={row.id} href={`/${base}/${row.id}?wsId=${row.workspaceId || 'my-business'}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
            <span className="font-mono font-bold text-amber-300">{row[numberKey] || label.slice(0, -1)}</span>
            <span className={cn('wj-badge', statusColor[row.status] ?? '')}>{String(row.status || '').replace('_', ' ') || 'Draft'}</span>
            <span className="ml-auto font-bold">{formatCurrency(row.total)}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}

function Card({ label, value }: { label: string; value: string }) {
  return <div className="wj-card p-4"><p className="text-sm text-zinc-500">{label}</p><p className="mt-1 text-2xl font-black">{value}</p></div>
}

function HistoryList({ children, empty }: { children: React.ReactNode; empty: string }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children
  if (Array.isArray(items) && items.length === 0) return <p className="text-sm text-zinc-500">{empty}</p>
  return <div className="space-y-2">{items}</div>
}
