'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  collection, doc, deleteDoc, getDoc, getDocs, serverTimestamp, setDoc,
} from 'firebase/firestore'
import { ArrowLeft, Save, Plus, Trash2, CheckCircle2, FileDown, Mail, LayoutList, List, Search } from 'lucide-react'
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
  DEFAULT_INVOICE_PAYMENT_DETAILS,
  DEFAULT_INVOICE_NOTES,
  loadBusinessSettings,
} from '@/lib/businessSettings'
import { ensureClientRecord, listClients, matchesClient, type ClientSummary } from '@/lib/clientRecords'
import { recalcWorkspaceJobTotals } from '@/lib/jobTotals'

interface LineItem { id: string; description: string; qty: number; unitPrice: number; lineType: 'labour'|'material'|'travel'|'other'; total: number }
interface QuoteSummary {
  id: string
  quoteNumber?: string
  workspaceId?: string
  status?: string
  linkedJobId?: string
  linkedJobNumber?: string
  linkedJobIds?: string[]
  clientId?: string
  customerId?: string
  clientName?: string
  customerName?: string
  clientPhone?: string
  customerPhone?: string
  clientEmail?: string
  customerEmail?: string
  siteAddress?: string
  lines?: any[]
  gstEnabled?: boolean
  total?: number
}

function makeLineId() {
  const c = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
function newLine(): LineItem { return { id: makeLineId(), description: '', qty: 1, unitPrice: 0, lineType: 'labour', total: 0 } }
function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <div className={cn('space-y-1', wide && 'sm:col-span-2')}><label className="wj-field-label">{label}</label>{children}</div>
}
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <label className="flex cursor-pointer items-center gap-3">
    <button type="button" onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-6 w-11 rounded-full border-2 border-transparent transition-colors', checked ? 'bg-blue-500' : 'bg-zinc-700')}>
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition duration-200', checked ? 'translate-x-5' : 'translate-x-0')} />
    </button>
    <span className="text-sm text-zinc-200">{label}</span>
  </label>
}

export default function InvoiceForm({ wsId, id, prefillJobId, prefillClientId, prefillQuoteId }: { wsId: string; id?: string; prefillJobId?: string; prefillClientId?: string; prefillQuoteId?: string }) {
  const router = useRouter()
  const user = useFirebaseUser()
  const today = new Date().toISOString().slice(0, 10)
  const privateBusinessFallbacks = { abn: '', phone: '', email: '', address: '', licenceNumber: '' }
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [numberPreview, setNumberPreview] = useState('')
  const [numLoading, setNumLoading] = useState(!id)
  const [status, setStatus] = useState<'DRAFT'|'SENT'|'PART_PAID'|'PAID'|'VOID'>('DRAFT')
  const [invoiceDate, setInvoiceDate] = useState(today)
  const [dueDate, setDueDate] = useState('')
  const [linkedJobNumber, setLinkedJobNumber] = useState('')
  const [linkedJobId, setLinkedJobId] = useState('')
  const [linkedQuoteNumber, setLinkedQuoteNumber] = useState('')
  const [linkedQuoteId, setLinkedQuoteId] = useState('')
  const [quotes, setQuotes] = useState<QuoteSummary[]>([])
  const [clientSearch, setClientSearch] = useState('')
  const [jobSearch, setJobSearch] = useState('')
  const [quoteSearch, setQuoteSearch] = useState('')
  const [finderStatus, setFinderStatus] = useState('')
  const [jobLookup, setJobLookup] = useState<'idle'|'searching'|'found'|'notfound'>('idle')
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [clients, setClients] = useState<ClientSummary[]>([])
  const [clientId, setClientId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [siteAddress, setSiteAddress] = useState('')
  const [lines, setLines] = useState<LineItem[]>([newLine()])
  const [clientView, setClientView] = useState(true)
  const [gstEnabled, setGstEnabled] = useState(true)
  const [discountLabel, setDiscountLabel] = useState('Discount')
  const [discountAmount, setDiscountAmount] = useState(0)
  const [amountPaid, setAmountPaid] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer')
  const [paymentRef, setPaymentRef] = useState('')
  const [paymentDetails, setPaymentDetails] = useState(DEFAULT_INVOICE_PAYMENT_DETAILS)
  const [notes, setNotes] = useState(DEFAULT_INVOICE_NOTES)
  const [businessName, setBusinessName] = useState('')
  const [businessAbn, setBusinessAbn] = useState('')
  const [businessLicence, setBusinessLicence] = useState('')
  const [businessPhone, setBusinessPhone] = useState('')
  const [businessEmail, setBusinessEmail] = useState('')
  const [businessAddress, setBusinessAddress] = useState('')
  const [emailing, setEmailing] = useState(false)
  const [emailStatus, setEmailStatus] = useState('')
  const [docLoading, setDocLoading] = useState(!!id)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const subtotal = lines.reduce((a, l) => a + l.total, 0)
  const discount = Math.min(Math.max(Number(discountAmount || 0), 0), subtotal)
  const taxableSubtotal = Math.max(0, subtotal - discount)
  const gstAmount = gstEnabled ? taxableSubtotal * 0.1 : 0
  const total = taxableSubtotal + gstAmount
  const balance = Math.max(0, total - amountPaid)

  useEffect(() => {
    if (user === undefined) return
    if (!user) { setDocLoading(false); setNumLoading(false); return }
    listJobs(user.uid, wsId).then(setJobs)
    listClients(user.uid).then(setClients)
    getDocs(collection(db, userCollectionPath(user.uid, 'quotes'))).then(snap => {
      setQuotes(snap.docs.map(d => ({ id: d.id, ...d.data() } as QuoteSummary)))
    }).catch(err => console.warn('Invoice quote list load failed', err))
    loadBusinessSettings(user.uid).then(settings => {
      const hasBusinessName = Boolean(String(settings.businessName || '').trim())
      setBusinessName(settings.businessName || '')
      setBusinessAbn(settings.abn || (hasBusinessName ? privateBusinessFallbacks.abn : ''))
      setBusinessLicence(settings.licenceNumber || (hasBusinessName ? privateBusinessFallbacks.licenceNumber : ''))
      setBusinessPhone(settings.phone || (hasBusinessName ? privateBusinessFallbacks.phone : ''))
      setBusinessEmail(settings.email || (hasBusinessName ? privateBusinessFallbacks.email : ''))
      setBusinessAddress(settings.address || (hasBusinessName ? privateBusinessFallbacks.address : ''))
      if (!id) {
        setPaymentDetails(String(settings.invoiceDefaultPaymentDetails || DEFAULT_INVOICE_PAYMENT_DETAILS).replace(/\n?Min 2 hour callout fee\.?/gi, ''))
        setNotes(settings.invoiceDefaultNotes || DEFAULT_INVOICE_NOTES)
      }
    }).catch(err => console.warn('Invoice settings load failed', err))
    if (id) {
      setDocLoading(true)
      getDoc(doc(db, userCollectionPath(user.uid, 'invoices'), id)).then(snap => {
        if (!snap.exists()) return
        const d = snap.data()
        setInvoiceNumber(d.invoiceNumber || ''); setStatus(d.status || 'DRAFT')
        setInvoiceDate(d.invoiceDate || today); setDueDate(d.dueDate || '')
        setLinkedJobId(d.linkedJobId || ''); setLinkedJobNumber(d.linkedJobNumber || ''); setJobSearch(d.linkedJobNumber || '')
        setClientId(d.clientId || d.customerId || '')
        setLinkedQuoteNumber(d.linkedQuoteNumber || ''); setQuoteSearch(d.linkedQuoteNumber || '')
        setLinkedQuoteId(d.linkedQuoteId || d.convertedFromQuote || '')
        setClientName(d.clientName || d.customerName || ''); setClientSearch(d.clientName || d.customerName || ''); setClientPhone(d.clientPhone || d.customerPhone || '')
        setClientEmail(d.clientEmail || d.customerEmail || ''); setSiteAddress(d.siteAddress || '')
        setLines(d.lines?.length ? d.lines : [newLine()])
        setGstEnabled(d.gstEnabled ?? true)
        setDiscountLabel(d.discountLabel || 'Discount'); setDiscountAmount(Number(d.discountAmount || 0)); setAmountPaid(d.amountPaid || 0)
        setPaymentMethod(d.paymentMethod || 'Bank Transfer'); setPaymentRef(d.paymentRef || '')
        setPaymentDetails(String(d.paymentDetails || DEFAULT_INVOICE_PAYMENT_DETAILS).replace(/\n?Min 2 hour callout fee\.?/gi, ''))
        setNotes(d.notes || d.invoiceNotes || DEFAULT_INVOICE_NOTES)
      }).finally(() => setDocLoading(false))
    } else {
      peekNextNumber(user.uid, wsId, 'invoice').then(n => { setInvoiceNumber(n); setNumberPreview(n) }).finally(() => setNumLoading(false))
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

  useEffect(() => {
    if (!user || !prefillJobId || id) return
    getDoc(doc(db, wsCollectionPath(user.uid, wsId, 'jobs'), prefillJobId)).then(snap => {
      if (!snap.exists()) return
      const d = snap.data()
      setLinkedJobId(snap.id); setLinkedJobNumber(d.jobNumber || ''); setJobSearch(d.jobNumber || '')
      setClientId(d.clientId || d.customerId || '')
      setClientName(d.customerName || ''); setClientPhone(d.customerPhone || '')
      setClientEmail(d.customerEmail || ''); setSiteAddress(d.siteAddress || '')
      setJobLookup('found')
    })
  }, [user, prefillJobId, wsId, id])

  useEffect(() => {
    if (!user || !prefillQuoteId || id) return
    getDoc(doc(db, userCollectionPath(user.uid, 'quotes'), prefillQuoteId)).then(snap => {
      if (!snap.exists()) return
      applyQuote({ id: snap.id, ...snap.data() } as QuoteSummary)
    }).catch(err => {
      console.warn('Invoice quote prefill failed', err)
      setFinderStatus('Could not load that quote.')
    })
  }, [user, prefillQuoteId, id, wsId])

  const selectedClient = clients.find(c => c.id === clientId)
  const clientJobs = selectedClient
    ? jobs.filter(job => matchesClient(job, selectedClient))
    : jobs.filter(job => !clientName || String(job.customerName || '').toLowerCase() === clientName.toLowerCase())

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
    pickJobById(match.id)
    setJobSearch(match.jobNumber || jobSearch)
    setFinderStatus(`Job loaded: ${match.jobNumber || match.id}.`)
  }

  function applyQuote(quote: QuoteSummary) {
    setLinkedQuoteId(quote.id)
    setLinkedQuoteNumber(quote.quoteNumber || '')
    setQuoteSearch(quote.quoteNumber || '')
    setClientId(quote.clientId || quote.customerId || '')
    setClientName(quote.clientName || quote.customerName || '')
    setClientPhone(quote.clientPhone || quote.customerPhone || '')
    setClientEmail(quote.clientEmail || quote.customerEmail || '')
    setSiteAddress(quote.siteAddress || '')

    const quoteJobId = quote.linkedJobId || quote.linkedJobIds?.[0] || ''
    const quoteJob = jobs.find(j => j.id === quoteJobId)
    setLinkedJobId(quoteJobId)
    setLinkedJobNumber(quote.linkedJobNumber || quoteJob?.jobNumber || '')
    setJobSearch(quote.linkedJobNumber || quoteJob?.jobNumber || '')
    setJobLookup(quoteJobId || quote.linkedJobNumber ? 'found' : 'idle')

    if (Array.isArray(quote.lines) && quote.lines.length) {
      setLines(quote.lines.map((line: any) => ({
        id: makeLineId(),
        description: String(line?.description || ''),
        qty: Number(line?.qty ?? line?.quantity ?? 1) || 0,
        unitPrice: Number(line?.unitPrice ?? line?.unit_cost ?? line?.unitCost ?? 0) || 0,
        lineType: ['labour','material','travel','other'].includes(line?.lineType) ? line.lineType : 'other',
        total: (Number(line?.qty ?? line?.quantity ?? 1) || 0) * (Number(line?.unitPrice ?? line?.unit_cost ?? line?.unitCost ?? 0) || 0),
      })))
    }
    if (typeof quote.gstEnabled === 'boolean') setGstEnabled(quote.gstEnabled)
    setClientView(false)
    setFinderStatus(`Quote ${quote.quoteNumber || quote.id} loaded. Client, job and line items have been copied into this invoice for adjustment.`)
  }

  function findQuote() {
    const needle = norm(quoteSearch || linkedQuoteNumber)
    if (!needle) { setFinderStatus('Type a quote number first.'); return }
    const sameWorkspace = quotes.filter(q => !q.workspaceId || q.workspaceId === wsId)
    const pool = sameWorkspace.length ? sameWorkspace : quotes
    const match = pool.find(q => norm(q.quoteNumber) === needle || norm(q.id) === needle)
      || pool.find(q => [q.quoteNumber, q.clientName, q.customerName, q.linkedJobNumber].some(v => norm(v).includes(needle)))
    if (!match) { setFinderStatus(`No quote found for “${quoteSearch || linkedQuoteNumber}”.`); return }
    applyQuote(match)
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
    setJobLookup('idle')
  }

  function pickJobById(jobId: string) {
    const job = jobs.find(j => j.id === jobId)
    if (!job) {
      setLinkedJobId('')
      setLinkedJobNumber('')
      setJobLookup('idle')
      return
    }
    setLinkedJobId(job.id)
    setLinkedJobNumber(job.jobNumber || '')
    setJobSearch(job.jobNumber || '')
    if (!clientId) setClientId((job as any).clientId || (job as any).customerId || '')
    if (!clientName) setClientName(job.customerName || '')
    if (!clientPhone) setClientPhone(job.customerPhone || '')
    if (!clientEmail) setClientEmail(job.customerEmail || '')
    if (!siteAddress) setSiteAddress(job.siteAddress || '')
    setJobLookup('found')
  }

  function updateLine(lid: string, field: keyof LineItem, value: any) {
    setLines(prev => prev.map(l => {
      if (l.id !== lid) return l
      const next = { ...l, [field]: value }
      next.total = Number(next.qty || 0) * Number(next.unitPrice || 0)
      return next
    }))
  }

  async function save() {
    if (!user) { setError('Not signed in.'); return }
    setSaving(true); setSaved(false); setError('')
    try {
      const docRef = id
        ? doc(db, userCollectionPath(user.uid, 'invoices'), id)
        : doc(collection(db, userCollectionPath(user.uid, 'invoices')))
      const typedNumber = invoiceNumber.trim()
      const finalNumber = id
        ? typedNumber
        : (!typedNumber || typedNumber.toLowerCase().includes('generating') || typedNumber === numberPreview)
          ? await nextNumber(user.uid, wsId, 'invoice')
          : typedNumber
      setInvoiceNumber(finalNumber)
      const cleanLines = lines.map(l => ({ ...l, qty: Number(l.qty || 0), unitPrice: Number(l.unitPrice || 0), total: Number(l.qty || 0) * Number(l.unitPrice || 0) }))
      const finalSubtotal = cleanLines.reduce((a, l) => a + Number(l.total || 0), 0)
      const finalDiscount = Math.min(Math.max(Number(discountAmount || 0), 0), finalSubtotal)
      const finalTaxableSubtotal = Math.max(0, finalSubtotal - finalDiscount)
      const finalGst = gstEnabled ? finalTaxableSubtotal * 0.1 : 0
      const finalTotal = finalTaxableSubtotal + finalGst
      const finalAmountPaid = status === 'PAID' && amountPaid <= 0 ? finalTotal : amountPaid
      const paidStatus = finalAmountPaid <= 0 ? (status === 'DRAFT' ? 'DRAFT' : 'SENT') : finalAmountPaid >= finalTotal ? 'PAID' : 'PART_PAID'
      const client = wsId === 'my-business'
        ? await ensureClientRecord(user.uid, { clientId, clientName, clientPhone, clientEmail, siteAddress })
        : { clientId: '', clientKey: '' }
      const linkedJob = linkedJobId ? jobs.find(j => j.id === linkedJobId) : null
      const payload = {
        invoiceNumber: finalNumber, workspaceId: wsId, status: paidStatus,
        clientId: client.clientId,
        clientKey: client.clientKey,
        invoiceDate, dueDate, jobId: linkedJobId, linkedJobId, linkedJobNumber, linkedQuoteNumber, linkedQuoteId, convertedFromQuote: linkedQuoteId || null,
        jobTitle: linkedJob?.jobTitle || linkedJob?.title || '',
        clientName, clientPhone, clientEmail, siteAddress,
        customerName: clientName, customerPhone: clientPhone, customerEmail: clientEmail,
        lines: cleanLines, gstEnabled, subtotal: finalSubtotal, discountLabel, discountAmount: finalDiscount, taxableSubtotal: finalTaxableSubtotal, gstAmount: finalGst, total: finalTotal,
        amountPaid: finalAmountPaid, balanceOwing: Math.max(0, finalTotal - finalAmountPaid), paymentMethod, paymentRef,
        paymentDetails: paymentDetails.replace(/\n?Min 2 hour callout fee\.?/gi, ''), notes,
        updatedAt: serverTimestamp(),
        ...(id ? {} : { createdAt: serverTimestamp() }),
      }
      await setDoc(docRef, payload, { merge: true })
      backupRecord('invoices', docRef.id, payload)
      await Promise.all([
        setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'invoices', docRef.id), payload, { merge: true }),
        linkedJobId
          ? setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', linkedJobId, 'invoices', docRef.id), { ...payload, invoiceId: docRef.id }, { merge: true })
          : Promise.resolve(),
        client.clientId
          ? setDoc(doc(db, 'users', user.uid, 'customers', client.clientId, 'invoices', docRef.id), { ...payload, invoiceId: docRef.id }, { merge: true })
          : Promise.resolve(),
      ])
      if (linkedJobId) await recalcWorkspaceJobTotals(user.uid, wsId, linkedJobId)
      const check = await getDoc(docRef)
      if (!check.exists()) throw new Error('Invoice did not save online. Please check your internet connection.')
      setSaved(true)
      router.replace('/invoices')
      router.refresh()
    } catch (err: any) { setError(err.message || 'Could not save invoice online.'); setSaving(false) }
  }

  async function deleteInvoice() {
    if (!user || !id) return
    if (!confirm(`Delete invoice ${invoiceNumber || id}? This cannot be undone.`)) return
    setSaving(true); setError('')
    try {
      await Promise.all([
        deleteDoc(doc(db, userCollectionPath(user.uid, 'invoices'), id)),
        deleteDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'invoices', id)).catch(() => undefined),
        linkedJobId ? deleteDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', linkedJobId, 'invoices', id)).catch(() => undefined) : Promise.resolve(),
        clientId ? deleteDoc(doc(db, 'users', user.uid, 'customers', clientId, 'invoices', id)).catch(() => undefined) : Promise.resolve(),
      ])
      removeBackupRecord('invoices', id)
      if (linkedJobId) await recalcWorkspaceJobTotals(user.uid, wsId, linkedJobId).catch(() => undefined)
      router.replace('/invoices')
      router.refresh()
    } catch (err: any) { setError(err.message || 'Could not delete invoice.'); setSaving(false) }
  }

  function getInvoiceDocumentArgs() {
    return {
      kind: 'Tax Invoice' as const, number: invoiceNumber || numberPreview, status, date: invoiceDate, dueDate,
      linkedJobNumber, clientName, clientPhone, clientEmail, siteAddress,
      lines, gstEnabled, subtotal, discountLabel, discountAmount: discount, gstAmount, total, amountPaid, balanceOwing: balance,
      paymentDetails, notes, workspaceId: wsId, clientView, businessName,
      businessAbn, businessLicence, businessPhone, businessEmail, businessAddress,
    }
  }

  function exportPrint() {
    const html = buildProfessionalDocumentHtml(getInvoiceDocumentArgs())
    const w = window.open('', '_blank')
    if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400) }
  }

  async function emailPdf() {
    if (!clientEmail.trim()) { setError('Add the client email before sending.'); return }
    setEmailing(true); setEmailStatus(''); setError('')
    try {
      if (!user) throw new Error('Please log in first.')
      const token = await user.getIdToken()
      const docArgs = getInvoiceDocumentArgs()
      const subject = businessName ? `${businessName} Invoice ${invoiceNumber || numberPreview}` : `Invoice ${invoiceNumber || numberPreview}`
      const res = await fetch('/api/email-document', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to: clientEmail, subject, message: `Please find attached invoice ${invoiceNumber || numberPreview}.`, filename: `${subject.replace(/[^a-z0-9-_]+/gi, '_')}.pdf`, document: docArgs }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send invoice email.')
      setEmailStatus(`Invoice PDF sent to ${clientEmail}.`)
    } catch (err: any) {
      const subject = businessName ? `${businessName} Invoice ${invoiceNumber || numberPreview}` : `Invoice ${invoiceNumber || numberPreview}`
      const body = encodeURIComponent(`Hi ${clientName || ''},

Please find attached invoice ${invoiceNumber || numberPreview}.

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
      <div className="wj-appbar">
        <button onClick={() => router.back()} className="wj-appbar-btn p-1.5"><ArrowLeft className="h-5 w-5" /></button>
        <span className="wj-appbar-title">{id ? 'Edit Invoice' : 'New Invoice'}</span>
        <button onClick={save} disabled={saving} className="wj-appbar-btn bg-white/15 font-bold">
          <Save className="h-4 w-4" />{saving ? 'Saving…' : saved ? '✓' : 'Save'}
        </button>
      </div>

      <div className="flex-1 space-y-4 p-4 pb-36">
        {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
        {emailStatus && <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-300">{emailStatus}</div>}

        <div className="wj-section">
          <p className="wj-section-title">Invoice Reference</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Invoice Number"><input className="wj-field font-mono" value={numLoading ? 'Generating…' : invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} disabled={numLoading} /></Field>
            <Field label="Status"><select className="wj-field" value={status} onChange={e => setStatus(e.target.value as any)}>{['DRAFT','SENT','PART_PAID','PAID','VOID'].map(s => <option key={s}>{s}</option>)}</select></Field>
            <Field label="Invoice Date"><input className="wj-field" type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} /></Field>
            <Field label="Due Date"><input className="wj-field" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></Field>
          </div>
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Client / Job Filing</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client">
              <select className="wj-field" value={clientId} onChange={e => pickClient(e.target.value)}>
                <option value="">Select client or find below</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="mt-2 flex gap-2">
                <input list="invoice-client-search" className="wj-field min-w-0 flex-1" placeholder="Find client name / phone / email" value={clientSearch} onChange={e => setClientSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findClient() } }} />
                <datalist id="invoice-client-search">{clients.map(c => <option key={c.id} value={c.name}>{[c.phone, c.email].filter(Boolean).join(' · ')}</option>)}</datalist>
                <button type="button" onClick={findClient} className="wj-btn-secondary shrink-0 px-3"><Search className="h-4 w-4" /> Find</button>
              </div>
            </Field>
            <Field label="Job for this client (optional)">
              <select className={cn('wj-field', jobLookup === 'found' && 'border-green-400/40')} value={linkedJobId} onChange={e => pickJobById(e.target.value)}>
                <option value="">No job selected</option>
                {clientJobs.map(j => <option key={j.id} value={j.id}>{j.jobNumber || 'Job'} - {j.jobTitle || j.customerName || 'Untitled'}</option>)}
              </select>
              <div className="mt-2 flex gap-2">
                <input list="invoice-job-search" className="wj-field min-w-0 flex-1 font-mono" placeholder="Find job # or job name" value={jobSearch} onChange={e => setJobSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findJob() } }} />
                <datalist id="invoice-job-search">{(clientJobs.length ? clientJobs : jobs).map(j => <option key={j.id} value={j.jobNumber || j.id}>{j.jobTitle || j.customerName || ''}</option>)}</datalist>
                <button type="button" onClick={findJob} className="wj-btn-secondary shrink-0 px-3"><Search className="h-4 w-4" /> Find</button>
              </div>
            </Field>
            <Field label="Quote Number (optional)" wide>
              <div className="flex gap-2">
                <input list="invoice-quote-search" className="wj-field min-w-0 flex-1 font-mono" placeholder="Find quote # — selecting one prefills this invoice" value={quoteSearch || linkedQuoteNumber} onChange={e => { setQuoteSearch(e.target.value); setLinkedQuoteNumber(e.target.value) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findQuote() } }} />
                <datalist id="invoice-quote-search">{quotes.filter(q => !q.workspaceId || q.workspaceId === wsId).map(q => <option key={q.id} value={q.quoteNumber || q.id}>{q.clientName || q.customerName || ''}</option>)}</datalist>
                <button type="button" onClick={findQuote} className="wj-btn-primary shrink-0 px-3"><Search className="h-4 w-4" /> Find & Prefill</button>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">Loading a quote copies its client, linked job, GST setting and every line item into the invoice. You can then adjust anything before saving.</p>
            </Field>
          </div>
          {finderStatus && <p className="mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300">{finderStatus}</p>}
          {jobLookup === 'found' && <p className="mt-2 flex items-center gap-1 text-xs text-green-400"><CheckCircle2 className="h-3 w-3" /> This invoice will save under {clientName || 'the client'} and job {linkedJobNumber || linkedJobId}.</p>}
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Bill To</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client Name" wide><input className="wj-field" value={clientName} onChange={e => setClientName(e.target.value)} /></Field>
            <Field label="Phone"><input className="wj-field" type="tel" value={clientPhone} onChange={e => setClientPhone(e.target.value)} /></Field>
            <Field label="Email"><input className="wj-field" type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} /></Field>
            <Field label="Site Address" wide><input className="wj-field" value={siteAddress} onChange={e => setSiteAddress(e.target.value)} /></Field>
          </div>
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
                    <span className="text-[10px] font-bold text-zinc-500">#{i+1}</span>
                    <select className="rounded-lg border border-white/10 bg-zinc-800 px-2 py-1 text-xs" value={line.lineType} onChange={e => updateLine(line.id, 'lineType', e.target.value)}><option value="labour">Labour</option><option value="material">Material</option><option value="travel">Travel</option><option value="other">Other</option></select>
                    <button onClick={() => setLines(prev => prev.filter(l => l.id !== line.id))} className="ml-auto text-zinc-600 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <input className="wj-field" placeholder="Description" value={line.description} onChange={e => updateLine(line.id, 'description', e.target.value)} />
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1"><label className="wj-field-label">Qty</label><input className="wj-field text-center" type="number" step="0.25" value={line.qty} onChange={e => updateLine(line.id, 'qty', Number(e.target.value))} /></div>
                    <div className="space-y-1"><label className="wj-field-label">Unit ($)</label><input className="wj-field text-right" type="number" step="0.01" value={line.unitPrice} onChange={e => updateLine(line.id, 'unitPrice', Number(e.target.value))} /></div>
                    <div className="space-y-1"><label className="wj-field-label">Total</label><div className="wj-field bg-zinc-800/50 text-right font-bold text-amber-300">{formatCurrency(line.total)}</div></div>
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => setLines(prev => [...prev, newLine()])} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-3 text-sm text-zinc-400 hover:border-blue-400/40 hover:text-blue-300 transition"><Plus className="h-4 w-4" /> Add Line Item</button>
            </div>
          </div>
        )}

        <div className="wj-gst-section">
          <p className="wj-gst-title">GST</p>
          <Toggle checked={gstEnabled} onChange={setGstEnabled} label={gstEnabled ? 'GST applies (10%)' : 'No GST applies'} />
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Discount</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Discount label"><input className="wj-field" value={discountLabel} onChange={e => setDiscountLabel(e.target.value)} placeholder="Discount / goodwill / deposit credit" /></Field>
            <Field label="Discount amount ($)"><input className="wj-field text-right font-bold" type="number" step="0.01" min="0" value={discountAmount} onChange={e => setDiscountAmount(Number(e.target.value))} /></Field>
          </div>
        </div>

        <div className="wj-total-card space-y-2">
          <p className="wj-section-title text-zinc-400">Totals</p>
          <div className="flex justify-between text-sm text-zinc-300"><span>Subtotal</span><span className="font-semibold">{formatCurrency(subtotal)}</span></div>
          {discount > 0 && <div className="flex justify-between text-sm text-emerald-300"><span>{discountLabel || 'Discount'}</span><span>-{formatCurrency(discount)}</span></div>}
          <div className="flex justify-between text-sm text-zinc-400"><span>GST</span><span>{gstEnabled ? formatCurrency(gstAmount) : 'No GST'}</span></div>
          <div className="flex justify-between border-t border-white/10 pt-2 text-lg font-black"><span>TOTAL</span><span className="text-amber-300">{formatCurrency(total)}</span></div>
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Payment Received</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount Paid ($)"><input className="wj-field text-right text-lg font-bold" type="number" step="0.01" value={amountPaid} onChange={e => setAmountPaid(Number(e.target.value))} /></Field>
            <Field label="Payment Method"><select className="wj-field" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>{['Bank Transfer','Cash','Card','Cheque','Other'].map(m => <option key={m}>{m}</option>)}</select></Field>
            <Field label="Reference" wide><input className="wj-field" placeholder="Receipt or reference number" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} /></Field>
          </div>
          <div className={cn('mt-4 rounded-xl p-4 text-center', balance === 0 ? 'border border-green-400/30 bg-green-950/40' : 'border border-amber-400/30 bg-amber-950/30')}>
            {balance === 0 ? <p className="text-lg font-black text-green-300">✓ Paid in Full</p> : <div><p className="text-xs text-zinc-400">Balance Due</p><p className="text-3xl font-black text-amber-300">{formatCurrency(balance)}</p></div>}
          </div>
        </div>

        <div className="wj-section">
          <p className="wj-section-title">Payment Details (shown on invoice)</p>
          <textarea className="wj-field min-h-[80px] font-mono text-xs" value={paymentDetails} onChange={e => setPaymentDetails(e.target.value)} />
        </div>


        <div className="wj-section">
          <p className="wj-section-title">Invoice Notes</p>
          <textarea className="wj-field min-h-[60px]" placeholder="Any notes for this invoice…" value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
      </div>

      <div className="wj-action-bar flex-col gap-2 sm:flex-row">
        <button onClick={save} disabled={saving} className="wj-btn-primary flex-1"><Save className="h-4 w-4" />{saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save Invoice'}</button>
        {id && (
          <button onClick={deleteInvoice} disabled={saving} className="wj-btn-secondary flex-1 border-red-500/40 text-red-200 hover:bg-red-500/10">
            <Trash2 className="h-4 w-4" /> Delete Invoice
          </button>
        )}
        <button onClick={exportPrint} className="wj-btn-secondary flex-1"><FileDown className="h-4 w-4" /> Print {clientView ? 'Customer Summary PDF' : 'Customer + Detailed PDF'}</button>
        <button type="button" onClick={emailPdf} disabled={emailing} className="wj-btn-secondary flex flex-1 items-center justify-center gap-2 disabled:opacity-50"><Mail className="h-4 w-4" /> {emailing ? 'Sending…' : 'Email Invoice PDF'}</button>
      </div>
    </div>
  )
}
