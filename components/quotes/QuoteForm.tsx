'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  collection, doc, deleteDoc,
  getDoc, serverTimestamp, setDoc,
} from 'firebase/firestore'
import {
  ArrowLeft, Plus, Save, Trash2, CheckCircle2,
  FileDown, Mail, LayoutList, List, Search, ReceiptText,
} from 'lucide-react'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import { wsCollectionPath } from '@/lib/workspaces'
import { nextNumber, peekNextNumber } from '@/lib/counters'
import { listJobs, type JobSummary } from '@/lib/jobLookup'
import { formatCurrency } from '@/lib/finance'
import { buildProfessionalDocumentHtml } from '@/lib/docTemplates'
import { cn } from '@/lib/utils'
import { backupRecord, removeBackupRecord } from '@/lib/localBackup'
import {
  DEFAULT_QUOTE_ADDITIONAL_NOTES,
  DEFAULT_QUOTE_DISCLAIMER,
  DEFAULT_QUOTE_TERMS,
  loadBusinessSettings,
} from '@/lib/businessSettings'
import { ensureClientRecord, listClients, matchesClient, type ClientSummary } from '@/lib/clientRecords'
import { recalcWorkspaceJobTotals } from '@/lib/jobTotals'

type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'DECLINED'

interface LineItem {
  id: string
  description: string
  qty: number
  unitPrice: number
  lineType: 'labour' | 'material' | 'travel' | 'other'
  total: number
  jobId?: string
  jobNumber?: string
  jobTitle?: string
}

function makeLineId() {
  const c = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
function newLine(): LineItem {
  return { id: makeLineId(), description: '', qty: 1, unitPrice: 0, lineType: 'labour', total: 0 }
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('space-y-1', wide && 'sm:col-span-2')}>
      <label className="wj-field-label">{label}</label>
      {children}
    </div>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        data-checked={checked}
        onClick={() => onChange(!checked)}
        className="wj-toggle"
      >
        <span className="wj-toggle-thumb" style={{ transform: checked ? 'translateX(20px)' : 'translateX(0)' }} />
      </button>
      <span className="text-sm text-zinc-200">{label}</span>
    </label>
  )
}

export default function QuoteForm({
  wsId,
  id,
  prefillJobId,
  prefillClientId,
}: {
  wsId: string
  id?: string
  prefillJobId?: string
  prefillClientId?: string
}) {
  const router = useRouter()
  const user = useFirebaseUser()
  const today = new Date().toISOString().slice(0, 10)
  const privateBusinessFallbacks = { abn: '', phone: '', email: '', address: '', licenceNumber: '' }

  const [quoteNumber, setQuoteNumber] = useState('')
  const [numberPreview, setNumberPreview] = useState('')
  const [numLoading, setNumLoading] = useState(!id)
  const [status, setStatus] = useState<QuoteStatus>('DRAFT')
  const [linkedJobNumber, setLinkedJobNumber] = useState('')
  const [linkedJobId, setLinkedJobId] = useState('')
  const [selectedQuoteJobIds, setSelectedQuoteJobIds] = useState<string[]>([])
  const [jobPickerId, setJobPickerId] = useState('')
  const [linkedJobLookup, setLinkedJobLookup] = useState<'idle' | 'searching' | 'found' | 'notfound'>('idle')
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [clients, setClients] = useState<ClientSummary[]>([])
  const [clientId, setClientId] = useState('')
  const [clientSearch, setClientSearch] = useState('')
  const [jobSearch, setJobSearch] = useState('')
  const [finderStatus, setFinderStatus] = useState('')

  // Client details
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [siteAddress, setSiteAddress] = useState('')

  // Quote content
  const [scopeOfWorks, setScopeOfWorks] = useState('')
  const [lines, setLines] = useState<LineItem[]>([newLine()])
  const [gstEnabled, setGstEnabled] = useState(true)
  const [terms, setTerms] = useState(DEFAULT_QUOTE_TERMS)
  const [disclaimer, setDisclaimer] = useState(DEFAULT_QUOTE_DISCLAIMER)
  const [additionalNotes, setAdditionalNotes] = useState(DEFAULT_QUOTE_ADDITIONAL_NOTES)
  const [businessName, setBusinessName] = useState('')
  const [businessAbn, setBusinessAbn] = useState('')
  const [businessLicence, setBusinessLicence] = useState('')
  const [businessPhone, setBusinessPhone] = useState('')
  const [businessEmail, setBusinessEmail] = useState('')
  const [businessAddress, setBusinessAddress] = useState('')
  const [emailing, setEmailing] = useState(false)
  const [emailStatus, setEmailStatus] = useState('')
  const [quoteDate, setQuoteDate] = useState(today)
  const [clientView, setClientView] = useState(true)
  const [validUntil, setValidUntil] = useState('')

  const [docLoading, setDocLoading] = useState(!!id)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  // Totals
  const subtotal = lines.reduce((a, l) => a + l.total, 0)
  const gstAmount = gstEnabled ? subtotal * 0.1 : 0
  const total = subtotal + gstAmount

  // Load number + existing doc
  useEffect(() => {
    if (user === undefined) return
    if (!user) { setDocLoading(false); setNumLoading(false); return }

    // Load selector lists
    listJobs(user.uid, wsId).then(setJobs)
    listClients(user.uid).then(setClients)
    loadBusinessSettings(user.uid).then(settings => {
      const hasBusinessName = Boolean(String(settings.businessName || '').trim())
      setBusinessName(settings.businessName || '')
      setBusinessAbn(settings.abn || (hasBusinessName ? privateBusinessFallbacks.abn : ''))
      setBusinessLicence(settings.licenceNumber || (hasBusinessName ? privateBusinessFallbacks.licenceNumber : ''))
      setBusinessPhone(settings.phone || (hasBusinessName ? privateBusinessFallbacks.phone : ''))
      setBusinessEmail(settings.email || (hasBusinessName ? privateBusinessFallbacks.email : ''))
      setBusinessAddress(settings.address || (hasBusinessName ? privateBusinessFallbacks.address : ''))
      if (!id) {
        setTerms(String(settings.quoteDefaultTerms || DEFAULT_QUOTE_TERMS).replace(/\n?Min 2 hour callout fee\.?/gi, ''))
        setDisclaimer(settings.quoteDefaultDisclaimer || DEFAULT_QUOTE_DISCLAIMER)
        setAdditionalNotes(settings.quoteDefaultAdditionalNotes || DEFAULT_QUOTE_ADDITIONAL_NOTES)
      }
    }).catch(err => console.warn('Quote settings load failed', err))

    if (id) {
      setDocLoading(true)
      getDoc(doc(db, userCollectionPath(user.uid, 'quotes'), id))
        .then(snap => {
          if (!snap.exists()) return
          const d = snap.data()
          setQuoteNumber(d.quoteNumber || '')
          setStatus(d.status || 'DRAFT')
          setLinkedJobId(d.linkedJobId || '')
          setLinkedJobNumber(d.linkedJobNumber || '')
          const savedJobIds = Array.isArray(d.linkedJobIds)
            ? d.linkedJobIds.filter(Boolean)
            : Array.isArray(d.linkedJobs)
              ? d.linkedJobs.map((j: any) => j.id).filter(Boolean)
              : d.linkedJobId ? [d.linkedJobId] : []
          setSelectedQuoteJobIds(Array.from(new Set(savedJobIds)))
          setClientId(d.clientId || d.customerId || '')
          setClientName(d.clientName || d.customerName || '')
          setClientPhone(d.clientPhone || d.customerPhone || '')
          setClientEmail(d.clientEmail || d.customerEmail || '')
          setSiteAddress(d.siteAddress || '')
          setScopeOfWorks(d.scopeOfWorks || '')
          setLines(d.lines?.length ? d.lines : [newLine()])
          setGstEnabled(d.gstEnabled ?? true)
          setTerms(String(d.terms || DEFAULT_QUOTE_TERMS).replace(/\n?Min 2 hour callout fee\.?/gi, ''))
          setDisclaimer(d.disclaimer || DEFAULT_QUOTE_DISCLAIMER)
          setAdditionalNotes(d.additionalNotes || DEFAULT_QUOTE_ADDITIONAL_NOTES)
          setQuoteDate(d.quoteDate || today)
          setValidUntil(d.validUntil || '')
        })
        .finally(() => setDocLoading(false))
    } else {
      peekNextNumber(user.uid, wsId, 'quote')
        .then(n => { setQuoteNumber(n); setNumberPreview(n) })
        .finally(() => setNumLoading(false))
    }
  }, [user, id, wsId, today])

  useEffect(() => {
    if (!user || !prefillClientId || id) return
    getDoc(doc(db, userCollectionPath(user.uid, 'customers'), prefillClientId)).then(snap => {
      if (!snap.exists()) return
      const d = snap.data()
      setClientId(snap.id)
      setClientName(d.name || '')
      setClientPhone(d.phone || '')
      setClientEmail(d.email || '')
      setSiteAddress(d.address || '')
    })
  }, [user, prefillClientId, id])

  // Prefill from job if provided
  useEffect(() => {
    if (!user || !prefillJobId || id) return
    getDoc(doc(db, wsCollectionPath(user.uid, wsId, 'jobs'), prefillJobId)).then(snap => {
      if (!snap.exists()) return
      const d = snap.data()
      setLinkedJobId(snap.id)
      setLinkedJobNumber(d.jobNumber || '')
      setSelectedQuoteJobIds([snap.id])
      setClientId(d.clientId || d.customerId || '')
      setClientName(d.customerName || '')
      setClientPhone(d.customerPhone || '')
      setClientEmail(d.customerEmail || '')
      setSiteAddress(d.siteAddress || '')
      setScopeOfWorks(d.jobDescription || '')
      setLinkedJobLookup('found')
    })
  }, [user, prefillJobId, wsId, id])

  const selectedClient = clients.find(c => c.id === clientId)
  const clientJobs = selectedClient
    ? jobs.filter(job => matchesClient(job, selectedClient))
    : jobs.filter(job => !clientName || String(job.customerName || '').toLowerCase() === clientName.toLowerCase())
  const selectedQuoteJobs = selectedQuoteJobIds
    .map(jobId => jobs.find(job => job.id === jobId))
    .filter(Boolean) as JobSummary[]
  const linkedJobNumbers = selectedQuoteJobs.map(job => job.jobNumber || job.id).filter(Boolean)

  function jobLabel(job: JobSummary | any) {
    return [job.jobNumber || 'Job', job.jobTitle || job.title || job.customerName || 'Untitled'].filter(Boolean).join(' - ')
  }

  function syncPrimaryJob(nextIds: string[]) {
    const firstId = nextIds[0] || ''
    const firstJob = jobs.find(job => job.id === firstId)
    setLinkedJobId(firstId)
    setLinkedJobNumber(firstJob?.jobNumber || '')
    setLinkedJobLookup(nextIds.length ? 'found' : 'idle')
  }

  function addQuoteJob(jobId: string) {
    if (!jobId) return
    const job = jobs.find(j => j.id === jobId)
    if (!job) return
    setSelectedQuoteJobIds(prev => {
      const next = Array.from(new Set([...prev, jobId]))
      syncPrimaryJob(next)
      return next
    })
    setJobPickerId('')
    setJobSearch(job.jobNumber || '')
    if (!clientId) setClientId((job as any).clientId || (job as any).customerId || '')
    if (!clientName) setClientName(job.customerName || '')
    if (!clientPhone) setClientPhone(job.customerPhone || '')
    if (!clientEmail) setClientEmail(job.customerEmail || '')
    if (!siteAddress) setSiteAddress(job.siteAddress || '')
    if (!scopeOfWorks) setScopeOfWorks(job.jobDescription || '')
    setLines(prev => prev.map(line => line.jobId ? line : { ...line, jobId, jobNumber: job.jobNumber || '', jobTitle: job.jobTitle || job.title || '' }))
  }

  function removeQuoteJob(jobId: string) {
    setSelectedQuoteJobIds(prev => {
      const next = prev.filter(id => id !== jobId)
      syncPrimaryJob(next)
      return next
    })
    setLines(prev => prev.map(line => line.jobId === jobId ? { ...line, jobId: '', jobNumber: '', jobTitle: '' } : line))
  }

  function assignLineToJob(lineId: string, jobId: string) {
    const job = jobs.find(j => j.id === jobId)
    setLines(prev => prev.map(line => line.id !== lineId ? line : {
      ...line,
      jobId,
      jobNumber: job?.jobNumber || '',
      jobTitle: job?.jobTitle || job?.title || '',
    }))
  }

  function jobSubtotal(jobId: string) {
    return lines.filter(line => line.jobId === jobId).reduce((sum, line) => sum + Number(line.total || 0), 0)
  }

  function norm(value: unknown) {
    return String(value || '').trim().toLowerCase()
  }

  function findClient() {
    const needle = norm(clientSearch)
    if (!needle) { setFinderStatus('Type a client name, phone or email first.'); return }
    const match = clients.find(c => [c.name, c.phone, c.email].some(v => norm(v) === needle))
      || clients.find(c => [c.name, c.phone, c.email].some(v => norm(v).includes(needle)))
    if (!match) { setFinderStatus(`No client found for “${clientSearch}”.`); return }
    pickClient(match.id)
    setClientSearch(match.name || clientSearch)
    setFinderStatus(`Client loaded: ${match.name || 'selected client'}.`)
  }

  function findJob() {
    const needle = norm(jobSearch)
    if (!needle) { setFinderStatus('Type a job number or job name first.'); return }
    const pool = clientJobs.length ? clientJobs : jobs
    const match = pool.find(j => norm(j.jobNumber) === needle || norm(j.id) === needle)
      || pool.find(j => [j.jobNumber, j.jobTitle, j.title, j.customerName].some(v => norm(v).includes(needle)))
    if (!match) { setFinderStatus(`No job found for “${jobSearch}”.`); return }
    addQuoteJob(match.id)
    setJobSearch(match.jobNumber || jobSearch)
    setFinderStatus(`Job added: ${match.jobNumber || match.id}.`)
  }

  function pickClient(id: string) {
    setClientId(id)
    const client = clients.find(c => c.id === id)
    if (!client) return
    setClientName(client.name || '')
    setClientSearch(client.name || '')
    setClientPhone(client.phone || '')
    setClientEmail(client.email || '')
    setSiteAddress(client.address || '')
    setLinkedJobId('')
    setLinkedJobNumber('')
    setSelectedQuoteJobIds([])
    setLinkedJobLookup('idle')
  }

  function pickJobById(jobId: string) {
    if (!jobId) return
    addQuoteJob(jobId)
  }

  function quoteJobSummaries(ids = selectedQuoteJobIds) {
    return ids.map(jobId => {
      const job = jobs.find(j => j.id === jobId)
      return {
        id: jobId,
        jobNumber: job?.jobNumber || '',
        jobTitle: job?.jobTitle || job?.title || '',
        siteAddress: job?.siteAddress || '',
      }
    })
  }

  // Line item helpers
  function updateLine(id: string, field: keyof LineItem, value: any) {
    setLines(prev => prev.map(l => {
      if (l.id !== id) return l
      const next = { ...l, [field]: value }
      next.total = Number(next.qty || 0) * Number(next.unitPrice || 0)
      return next
    }))
  }

  function removeLine(id: string) {
    setLines(prev => prev.filter(l => l.id !== id))
  }

  async function save() {
    if (!user) { setError('Not signed in.'); return }
    setSaving(true); setSaved(false); setError('')
    try {
      const docRef = id
        ? doc(db, userCollectionPath(user.uid, 'quotes'), id)
        : doc(collection(db, userCollectionPath(user.uid, 'quotes')))
      const typedNumber = quoteNumber.trim()
      const finalNumber = id
        ? typedNumber
        : (!typedNumber || typedNumber.toLowerCase().includes('generating') || typedNumber === numberPreview)
          ? await nextNumber(user.uid, wsId, 'quote')
          : typedNumber
      setQuoteNumber(finalNumber)
      const selectedJobIdsForSave = Array.from(new Set(selectedQuoteJobIds.filter(Boolean)))
      const cleanLines = lines.map(l => {
        const assignedJobId = l.jobId || (selectedJobIdsForSave.length ? selectedJobIdsForSave[0] : '')
        const assignedJob = jobs.find(j => j.id === assignedJobId)
        return {
          ...l,
          jobId: assignedJobId,
          jobNumber: assignedJob?.jobNumber || l.jobNumber || '',
          jobTitle: assignedJob?.jobTitle || assignedJob?.title || l.jobTitle || '',
          qty: Number(l.qty || 0),
          unitPrice: Number(l.unitPrice || 0),
          total: Number(l.qty || 0) * Number(l.unitPrice || 0),
        }
      })
      const finalSubtotal = cleanLines.reduce((a, l) => a + Number(l.total || 0), 0)
      const finalGst = gstEnabled ? finalSubtotal * 0.1 : 0
      const client = wsId === 'my-business'
        ? await ensureClientRecord(user.uid, { clientId, clientName, clientPhone, clientEmail, siteAddress })
        : { clientId: '', clientKey: '' }
      const linkedJobs = quoteJobSummaries(selectedJobIdsForSave)
      const primaryLinkedJob = linkedJobs[0]
      const payload = {
        quoteNumber: finalNumber,
        workspaceId: wsId,
        status,
        clientId: client.clientId,
        clientKey: client.clientKey,
        jobId: primaryLinkedJob?.id || '',
        linkedJobId: primaryLinkedJob?.id || '',
        linkedJobIds: selectedJobIdsForSave,
        linkedJobs,
        linkedJobNumber: primaryLinkedJob?.jobNumber || '',
        linkedJobNumbers: linkedJobs.map(job => job.jobNumber || job.id).filter(Boolean),
        jobTitle: primaryLinkedJob?.jobTitle || '',
        clientName, clientPhone, clientEmail, siteAddress,
        customerName: clientName, customerPhone: clientPhone, customerEmail: clientEmail,
        scopeOfWorks, lines: cleanLines,
        gstEnabled, subtotal: finalSubtotal, gstAmount: finalGst, total: finalSubtotal + finalGst,
        terms: terms.replace(/\n?Min 2 hour callout fee\.?/gi, ''), disclaimer, additionalNotes,
        quoteDate, validUntil,
        updatedAt: serverTimestamp(),
        ...(id ? {} : { createdAt: serverTimestamp() }),
      }

      await setDoc(docRef, payload, { merge: true })
      backupRecord('quotes', docRef.id, payload)
      await Promise.all([
        setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'quotes', docRef.id), payload, { merge: true }),
        ...selectedJobIdsForSave.map(jobId => {
          const job = jobs.find(j => j.id === jobId)
          const jobLines = cleanLines.filter(line => line.jobId === jobId)
          const jobSubtotal = jobLines.reduce((sum, line) => sum + Number(line.total || 0), 0)
          const jobGst = gstEnabled ? jobSubtotal * 0.1 : 0
          return setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', jobId, 'quotes', docRef.id), {
            ...payload,
            quoteId: docRef.id,
            jobId,
            linkedJobId: jobId,
            linkedJobNumber: job?.jobNumber || '',
            jobTitle: job?.jobTitle || job?.title || '',
            lines: jobLines,
            subtotal: jobSubtotal,
            gstAmount: jobGst,
            total: jobSubtotal + jobGst,
          }, { merge: true })
        }),
        client.clientId
          ? setDoc(doc(db, 'users', user.uid, 'customers', client.clientId, 'quotes', docRef.id), { ...payload, quoteId: docRef.id }, { merge: true })
          : Promise.resolve(),
      ])
      await Promise.all(selectedJobIdsForSave.map(jobId => recalcWorkspaceJobTotals(user.uid, wsId, jobId)))
      const check = await getDoc(docRef)
      if (!check.exists()) throw new Error('Quote did not save online. Please check your internet connection.')
      setSaved(true)
      router.replace('/quotes')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'Could not save quote online.'); setSaving(false)
    }
  }

  async function deleteQuote() {
    if (!user || !id) return
    if (!confirm(`Delete quote ${quoteNumber || id}? This cannot be undone.`)) return
    setSaving(true); setError('')
    try {
      await Promise.all([
        deleteDoc(doc(db, userCollectionPath(user.uid, 'quotes'), id)),
        deleteDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'quotes', id)).catch(() => undefined),
        ...selectedQuoteJobIds.map(jobId => deleteDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', jobId, 'quotes', id)).catch(() => undefined)),
        clientId ? deleteDoc(doc(db, 'users', user.uid, 'customers', clientId, 'quotes', id)).catch(() => undefined) : Promise.resolve(),
      ])
      removeBackupRecord('quotes', id)
      await Promise.all(selectedQuoteJobIds.map(jobId => recalcWorkspaceJobTotals(user.uid, wsId, jobId).catch(() => undefined)))
      router.replace('/quotes')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'Could not delete quote.'); setSaving(false)
    }
  }

  function getQuoteDocumentArgs() {
    return {
      kind: 'Quote' as const, number: quoteNumber || numberPreview, status, date: quoteDate, validUntil,
      linkedJobNumber: linkedJobNumbers.join(', ') || linkedJobNumber, linkedJobs: quoteJobSummaries(), clientName, clientPhone, clientEmail, siteAddress,
      scopeOfWorks, lines, gstEnabled, subtotal, gstAmount, total,
      terms, disclaimer, notes: additionalNotes, workspaceId: wsId, clientView, businessName,
      businessAbn, businessLicence, businessPhone, businessEmail, businessAddress,
    }
  }

  function exportPrint() {
    const html = buildProfessionalDocumentHtml(getQuoteDocumentArgs())
    const w = window.open('', '_blank')
    if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400) }
  }

  async function emailPdf() {
    if (!clientEmail.trim()) { setError('Add the client email before sending.'); return }
    setEmailing(true); setEmailStatus(''); setError('')
    try {
      if (!user) throw new Error('Please log in first.')
      const token = await user.getIdToken()
      const docArgs = getQuoteDocumentArgs()
      const subject = businessName ? `${businessName} Quote ${quoteNumber || numberPreview}` : `Quote ${quoteNumber || numberPreview}`
      const res = await fetch('/api/email-document', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to: clientEmail, subject, message: `Please find attached quote ${quoteNumber || numberPreview}.`, filename: `${subject.replace(/[^a-z0-9-_]+/gi, '_')}.pdf`, document: docArgs }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send quote email.')
      setEmailStatus(`Quote PDF sent to ${clientEmail}.`)
    } catch (err: any) {
      const subject = businessName ? `${businessName} Quote ${quoteNumber || numberPreview}` : `Quote ${quoteNumber || numberPreview}`
      const body = encodeURIComponent(`Hi ${clientName || ''},

Please find attached quote ${quoteNumber || numberPreview}.

Regards,
${businessName || 'Your Business'}`)
      window.location.href = `mailto:${encodeURIComponent(clientEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${body}`
      setEmailStatus('Email sending is not configured, so an email draft was opened instead. Use Print PDF to save/attach the PDF.')
    } finally { setEmailing(false) }
  }



  const summaryGroups = ['labour', 'material', 'travel', 'other'].map(group => {
    const groupLines = lines.filter(line => (line.lineType || 'labour') === group)
    const amount = groupLines.reduce((sum, line) => sum + Number(line.total || 0), 0)
    return { group, label: group === 'material' ? 'Materials / Parts' : group === 'labour' ? 'Labour' : group === 'travel' ? 'Travel' : 'Other', amount, count: groupLines.length }
  }).filter(row => row.count > 0)
  const detailedLines = lines.filter(line => String(line.description || '').trim() || Number(line.total || 0) > 0)
  function chargeTypeLabel(type: string) {
    if (type === 'material') return 'Materials / Parts'
    if (type === 'labour') return 'Labour'
    if (type === 'travel') return 'Travel'
    return 'Other'
  }

  if (user === undefined || docLoading) return <div className="p-6 text-sm text-zinc-500">Loading…</div>
  if (!user) return <div className="p-6 text-sm text-red-300">Not signed in.</div>

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950">
      {/* App bar */}
      <div className="wj-appbar">
        <button onClick={() => router.back()} className="wj-appbar-btn p-1.5"><ArrowLeft className="h-5 w-5" /></button>
        <span className="wj-appbar-title">{id ? 'Edit Quote' : 'New Quote'}</span>
        <button onClick={save} disabled={saving} className="wj-appbar-btn bg-white/15 font-bold">
          <Save className="h-4 w-4" />{saving ? 'Saving…' : saved ? '✓' : 'Save'}
        </button>
      </div>

      <div className="flex-1 space-y-4 p-4 pb-36">
        {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
        {emailStatus && <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-300">{emailStatus}</div>}

        {/* Reference */}
        <div className="wj-section">
          <p className="wj-section-title">Quote Reference</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quote Number">
              <input className="wj-field font-mono" value={numLoading ? 'Generating…' : quoteNumber} onChange={e => setQuoteNumber(e.target.value)} disabled={numLoading} />
            </Field>
            <Field label="Status">
              <select className="wj-field" value={status} onChange={e => setStatus(e.target.value as QuoteStatus)}>
                {['DRAFT','SENT','ACCEPTED','DECLINED'].map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Quote Date">
              <input className="wj-field" type="date" value={quoteDate} onChange={e => setQuoteDate(e.target.value)} />
            </Field>
            <Field label="Valid Until">
              <input className="wj-field" type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Client and optional linked job */}
        <div className="wj-section">
          <p className="wj-section-title">Client / Job Filing</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client">
              <select className="wj-field" value={clientId} onChange={e => pickClient(e.target.value)}>
                <option value="">Select client or find below</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="mt-2 flex gap-2">
                <input list="quote-client-search" className="wj-field min-w-0 flex-1" placeholder="Find client name / phone / email" value={clientSearch} onChange={e => setClientSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findClient() } }} />
                <datalist id="quote-client-search">{clients.map(c => <option key={c.id} value={c.name}>{[c.phone, c.email].filter(Boolean).join(' · ')}</option>)}</datalist>
                <button type="button" onClick={findClient} className="wj-btn-secondary shrink-0 px-3"><Search className="h-4 w-4" /> Find</button>
              </div>
            </Field>
            <Field label="Add job to this quote (optional)">
              <select className={cn('wj-field', linkedJobLookup === 'found' && 'border-green-400/40')} value={jobPickerId} onChange={e => { setJobPickerId(e.target.value); pickJobById(e.target.value) }}>
                <option value="">Select a job to add</option>
                {clientJobs.filter(j => !selectedQuoteJobIds.includes(j.id)).map(j => <option key={j.id} value={j.id}>{j.jobNumber || 'Job'} - {j.jobTitle || j.customerName || 'Untitled'}</option>)}
              </select>
              <div className="mt-2 flex gap-2">
                <input list="quote-job-search" className="wj-field min-w-0 flex-1 font-mono" placeholder="Find job # or job name" value={jobSearch} onChange={e => setJobSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findJob() } }} />
                <datalist id="quote-job-search">{(clientJobs.length ? clientJobs : jobs).filter(j => !selectedQuoteJobIds.includes(j.id)).map(j => <option key={j.id} value={j.jobNumber || j.id}>{j.jobTitle || j.customerName || ''}</option>)}</datalist>
                <button type="button" onClick={findJob} className="wj-btn-secondary shrink-0 px-3"><Search className="h-4 w-4" /> Find</button>
              </div>
            </Field>
          </div>
          {finderStatus && <p className="mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300">{finderStatus}</p>}
          {selectedQuoteJobs.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {selectedQuoteJobs.map(job => (
                <span key={job.id} className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">
                  {jobLabel(job)}
                  <button type="button" onClick={() => removeQuoteJob(job.id)} className="text-amber-100/70 hover:text-red-200">×</button>
                </span>
              ))}
            </div>
          )}
          {linkedJobLookup === 'found' && (
            <p className="mt-2 flex items-center gap-1 text-xs text-green-400"><CheckCircle2 className="h-3 w-3" /> This quote will save under {clientName || 'the client'} and {selectedQuoteJobs.length} job{selectedQuoteJobs.length === 1 ? '' : 's'}.</p>
          )}
        </div>

        {/* Client Details */}
        <div className="wj-section">
          <p className="wj-section-title">Client / Bill To</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client Name" wide>
              <input className="wj-field" placeholder="Full name or company" value={clientName} onChange={e => setClientName(e.target.value)} />
            </Field>
            <Field label="Phone">
              <input className="wj-field" type="tel" placeholder="04xx xxx xxx" value={clientPhone} onChange={e => setClientPhone(e.target.value)} />
            </Field>
            <Field label="Email">
              <input className="wj-field" type="email" placeholder="client@email.com" value={clientEmail} onChange={e => setClientEmail(e.target.value)} />
            </Field>
            <Field label="Site Address" wide>
              <input className="wj-field" placeholder="Property or site address" value={siteAddress} onChange={e => setSiteAddress(e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Scope */}
        <div className="wj-section">
          <p className="wj-section-title">Scope of Works</p>
          <textarea
            className="wj-field min-h-[80px]"
            placeholder="Describe the work to be carried out…"
            value={scopeOfWorks}
            onChange={e => setScopeOfWorks(e.target.value)}
          />
        </div>

        <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-2">
          <div className="flex gap-2">
            <button type="button" onClick={() => setClientView(true)} className={cn('flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition', clientView ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white')}><List className="h-3.5 w-3.5" /> Customer Summary</button>
            <button type="button" onClick={() => setClientView(false)} className={cn('flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition', !clientView ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white')}><LayoutList className="h-3.5 w-3.5" /> Detailed View</button>
          </div>
          <p className="px-1 text-[11px] leading-relaxed text-zinc-500">
            Customer Summary shows only the grouped client-facing totals. Detailed View is the editable line-item screen used to enter every labour/material/travel charge.
          </p>
          {clientView && (
            <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-300">Customer Summary Preview</p>
                <span className="text-[11px] text-zinc-500">First PDF page only</span>
              </div>
              <div className="space-y-2 text-sm">
                {summaryGroups.length ? summaryGroups.map(row => (
                  <div key={row.group} className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
                    <span>{row.label}</span>
                    <strong>{formatCurrency(row.amount)}</strong>
                  </div>
                )) : <p className="text-xs text-zinc-500">Switch to Detailed View to add line items. The customer summary will show grouped charges only.</p>}
                <div className="flex justify-between border-t border-white/10 pt-2 text-base font-black">
                  <span>Final price</span>
                  <span className="text-amber-300">{formatCurrency(total)}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Line Items - detailed/editing view only */}
        {!clientView && (
          <div className="wj-section">
            <p className="wj-section-title">Line Items</p>
            <div className="space-y-3">
              {lines.map((line, i) => (
                <div key={line.id} className="wj-line-item space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-zinc-500">#{i + 1}</span>
                    <select
                      className="rounded-lg border border-white/10 bg-zinc-800 px-2 py-1 text-xs text-zinc-300"
                      value={line.lineType}
                      onChange={e => updateLine(line.id, 'lineType', e.target.value)}
                    >
                      <option value="labour">Labour</option>
                      <option value="material">Material</option>
                      <option value="travel">Travel</option>
                      <option value="other">Other</option>
                    </select>
                    {selectedQuoteJobs.length > 0 && (
                      <select
                        className="rounded-lg border border-white/10 bg-zinc-800 px-2 py-1 text-xs text-zinc-300"
                        value={line.jobId || ''}
                        onChange={e => assignLineToJob(line.id, e.target.value)}
                        title="Quote job section"
                      >
                        <option value="">General</option>
                        {selectedQuoteJobs.map(job => <option key={job.id} value={job.id}>{job.jobNumber || 'Job'}</option>)}
                      </select>
                    )}
                    <button onClick={() => removeLine(line.id)} className="ml-auto text-zinc-600 hover:text-red-400">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    className="wj-field"
                    placeholder="Description"
                    value={line.description}
                    onChange={e => updateLine(line.id, 'description', e.target.value)}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="wj-field-label">Qty</label>
                      <input className="wj-field text-center" type="number" step="0.25" min="0" value={line.qty}
                        onChange={e => updateLine(line.id, 'qty', Number(e.target.value))} />
                    </div>
                    <div className="space-y-1">
                      <label className="wj-field-label">Unit ($)</label>
                      <input className="wj-field text-right" type="number" step="0.01" min="0" value={line.unitPrice}
                        onChange={e => updateLine(line.id, 'unitPrice', Number(e.target.value))} />
                    </div>
                    <div className="space-y-1">
                      <label className="wj-field-label">Total</label>
                      <div className="wj-field bg-zinc-800/50 text-right font-bold text-amber-300">
                        {formatCurrency(line.total)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => setLines(prev => [...prev, { ...newLine(), lineType: 'labour', description: 'Labour' }])} className="wj-btn-secondary justify-center text-xs">+ Labour</button>
                <button type="button" onClick={() => setLines(prev => [...prev, { ...newLine(), lineType: 'material', description: 'Materials / parts' }])} className="wj-btn-secondary justify-center text-xs">+ Materials</button>
                <button type="button" onClick={() => setLines(prev => [...prev, { ...newLine(), lineType: 'other', description: 'Other' }])} className="wj-btn-secondary justify-center text-xs">+ Other</button>
              </div>
              <button
                type="button"
                onClick={() => setLines(prev => [...prev, { ...newLine(), jobId: selectedQuoteJobIds[0] || '', jobNumber: selectedQuoteJobs[0]?.jobNumber || '', jobTitle: selectedQuoteJobs[0]?.jobTitle || selectedQuoteJobs[0]?.title || '' }])}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-3 text-sm text-zinc-400 hover:border-blue-400/40 hover:text-blue-300 transition"
              >
                <Plus className="h-4 w-4" /> Add Line Item
              </button>
            </div>
            {selectedQuoteJobs.length > 1 && (
              <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Job subtotals on this quote</p>
                {selectedQuoteJobs.map(job => (
                  <div key={job.id} className="flex justify-between gap-3 text-sm">
                    <span>{jobLabel(job)}</span>
                    <strong>{formatCurrency(jobSubtotal(job.id))}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* GST Toggle */}
        <div className="wj-gst-section">
          <p className="wj-gst-title">GST</p>
          <div className="flex items-center justify-between">
            <Toggle checked={gstEnabled} onChange={setGstEnabled} label={gstEnabled ? 'GST applies (10%)' : 'No GST'} />
          </div>
        </div>

        {/* Totals */}
        <div className="wj-total-card space-y-2">
          <p className="wj-section-title text-zinc-400">Totals</p>
          <div className="flex justify-between text-sm text-zinc-300">
            <span>Subtotal</span><span className="font-semibold">{formatCurrency(subtotal)}</span>
          </div>
          {gstEnabled && (
            <div className="flex justify-between text-sm text-zinc-400">
              <span>GST (10%)</span><span>{formatCurrency(gstAmount)}</span>
            </div>
          )}
          {!gstEnabled && (
            <div className="flex justify-between text-sm text-zinc-500">
              <span>GST</span><span>No GST applies</span>
            </div>
          )}
          <div className="flex justify-between border-t border-white/10 pt-2 text-lg font-black">
            <span>TOTAL</span><span className="text-amber-300">{formatCurrency(total)}</span>
          </div>
        </div>

        {/* Terms */}
        <div className="wj-section">
          <p className="wj-section-title">Terms & Conditions</p>
          <textarea className="wj-field min-h-[60px]" value={terms} onChange={e => setTerms(e.target.value)} />
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Disclaimer</p>
          <textarea className="wj-field min-h-[60px]" placeholder="Optional disclaimer…" value={disclaimer} onChange={e => setDisclaimer(e.target.value)} />
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Additional Notes</p>
          <textarea className="wj-field min-h-[60px]" placeholder="Any other notes for the client…" value={additionalNotes} onChange={e => setAdditionalNotes(e.target.value)} />
        </div>
      </div>

      {/* Bottom action bar */}
      <div className="wj-action-bar flex-col gap-2 sm:flex-row">
        <button onClick={save} disabled={saving} className="wj-btn-primary flex-1">
          <Save className="h-4 w-4" />{saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save Quote'}
        </button>
        {id && (
          <button type="button" onClick={() => router.push(`/invoices/new?quoteId=${id}&wsId=${wsId}`)} className="wj-btn-secondary flex-1 border-green-500/30 text-green-200 hover:bg-green-500/10">
            <ReceiptText className="h-4 w-4" /> Create Invoice from Quote
          </button>
        )}
        {id && (
          <button onClick={deleteQuote} disabled={saving} className="wj-btn-secondary flex-1 border-red-500/40 text-red-200 hover:bg-red-500/10">
            <Trash2 className="h-4 w-4" /> Delete Quote
          </button>
        )}
        <button onClick={exportPrint} className="wj-btn-secondary flex-1">
          <FileDown className="h-4 w-4" /> Print {clientView ? 'Customer Summary PDF' : 'Customer + Detailed PDF'}
        </button>
        <button type="button" onClick={emailPdf} disabled={emailing} className="wj-btn-secondary flex flex-1 items-center justify-center gap-2 disabled:opacity-50"><Mail className="h-4 w-4" /> {emailing ? 'Sending…' : 'Email Quote PDF'}</button>
      </div>
    </div>
  )
}
