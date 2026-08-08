'use client'

import { useEffect, useState } from 'react'
import { collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { CheckCircle2, ImagePlus, Printer, Save, Search, X } from 'lucide-react'
import { safeCreateUserDoc } from '@/lib/safeFirestore'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { nextNumber } from '@/lib/counters'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import { formatCurrency } from '@/lib/finance'
import { findJobByNumber, listJobs, type JobSummary } from '@/lib/jobLookup'
import { wsCollectionPath, type WorkspaceId } from '@/lib/workspaces'
import { backupRecord } from '@/lib/localBackup'
import {
  DEFAULT_QUOTE_ADDITIONAL_NOTES,
  DEFAULT_QUOTE_DISCLAIMER,
  DEFAULT_QUOTE_TERMS,
  loadBusinessSettings,
} from '@/lib/businessSettings'
import { ensureClientRecord } from '@/lib/clientRecords'
function makeClientId(prefix = 'item') {
  const c = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

const disclaimer = 'Please note: this is a quote estimate based on the information provided. Final pricing may vary depending on access, materials, job scope, and anything found on inspection. You will be informed of any changes before work begins or before any additional work is carried out.'


type PhotoPreview = { name: string; size: number; preview: string }

type QuoteLineItem = {
  item?: unknown
  qty?: unknown
  rate?: unknown
  low?: unknown
  high?: unknown
}

function asFiniteNumber(value: unknown, fallback = 0) {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function objectToReadableText(value: Record<string, unknown>) {
  const preferredKeys = ['item', 'name', 'material', 'description', 'label', 'title']
  const primary = preferredKeys
    .map(key => value[key])
    .find(v => typeof v === 'string' && v.trim())

  const extras: string[] = []
  const qty = value.quantity ?? value.qty
  const cost = value.cost ?? value.price ?? value.estimate ?? value.amount

  if (qty !== undefined && qty !== null && String(qty).trim()) extras.push(`Qty: ${String(qty)}`)
  if (cost !== undefined && cost !== null && String(cost).trim()) extras.push(`Cost: ${String(cost)}`)

  if (primary) {
    return [String(primary).trim(), ...extras].join(' — ')
  }

  const fallbackParts = Object.entries(value)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))
    .map(([key, v]) => `${key}: ${String(v)}`)

  return fallbackParts.join(' — ')
}

function toReadableText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    return value
      .map(toReadableText)
      .filter(Boolean)
      .join('\n')
  }
  if (typeof value === 'object') return objectToReadableText(value as Record<string, unknown>)
  return String(value)
}

function normalizeTextList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(toReadableText).filter(Boolean)
  const text = toReadableText(value)
  return text ? [text] : []
}

function safeLocalArray(key: string): any[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function normalizeDraftShape(value: any) {
  if (!value || typeof value !== 'object') return value

  return {
    ...value,
    scope: toReadableText(value.scope),
    materials: normalizeTextList(value.materials),
    questions: normalizeTextList(value.questions),
    risks: normalizeTextList(value.risks),
    labourSteps: normalizeTextList(value.labourSteps),
    clientMessage: toReadableText(value.clientMessage),
    lineItems: Array.isArray(value.lineItems)
      ? value.lineItems.map((row: QuoteLineItem) => ({
          ...row,
          item: toReadableText(row?.item) || 'Quote item',
          qty: toReadableText(row?.qty) || '1',
          rate: asFiniteNumber(row?.rate, 0),
          low: asFiniteNumber(row?.low, 0),
          high: asFiniteNumber(row?.high ?? row?.low, 0),
        }))
      : [],
  }
}

export default function AIQuotePage({ wsId = 'my-business', prefillJobId }: { wsId?: WorkspaceId; prefillJobId?: string }) {
  const user = useFirebaseUser()
  const [businessName, setBusinessName] = useState('')
  const estimatorTitle = businessName.trim() ? `${businessName.trim()} Quote Estimator` : 'Quote Estimator'
  const [form, setForm] = useState({ customerName: '', phone: '', address: '', jobType: '', photoNote: '', description: '', hourlyRate: 70, travelCharge: 35, materialMarkup: 20 })
  const [linkedJobId, setLinkedJobId] = useState('')
  const [linkedJobNumber, setLinkedJobNumber] = useState('')
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [showJobPicker, setShowJobPicker] = useState(false)
  const [jobLookup, setJobLookup] = useState<'idle' | 'searching' | 'found' | 'notfound'>('idle')
  const [photos, setPhotos] = useState<PhotoPreview[]>([])
  const [draft, setDraft] = useState<any>(null)
  const [quoteNumber, setQuoteNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')

  function set(name: string, value: any) { setForm(prev => ({ ...prev, [name]: value })) }

  useEffect(() => {
    if (!user) return
    listJobs(user.uid, wsId)
      .then(setJobs)
      .catch(err => {
        console.warn('Quote estimator job list load failed', err)
        setJobs([])
      })
    loadBusinessSettings(user.uid)
      .then(settings => setBusinessName(settings.businessName || ''))
      .catch(err => console.warn('Quote estimator settings load failed', err))
  }, [user, wsId])

  useEffect(() => {
    if (!user || !prefillJobId) return
    getDoc(doc(db, wsCollectionPath(user.uid, wsId, 'jobs'), prefillJobId))
      .then(snap => {
        if (!snap.exists()) return
        const job = snap.data()
        setLinkedJobId(snap.id)
        setLinkedJobNumber(job.jobNumber || '')
        setForm(prev => ({
          ...prev,
          customerName: job.customerName || prev.customerName,
          phone: job.customerPhone || prev.phone,
          address: job.siteAddress || prev.address,
          jobType: job.jobTitle || prev.jobType,
          description: job.jobDescription || prev.description,
        }))
        setJobLookup('found')
      })
      .catch(err => {
        console.warn('Quote estimator prefill job load failed', err)
        setJobLookup('notfound')
      })
  }, [user, wsId, prefillJobId])

  async function lookupJob() {
    if (!user || !linkedJobNumber.trim()) return
    setJobLookup('searching')
    try {
      const job = await findJobByNumber(user.uid, wsId, linkedJobNumber)
      if (!job) {
        setJobLookup('notfound')
        return
      }
      pickJob(job)
    } catch (err) {
      console.warn('Quote estimator job lookup failed', err)
      setJobLookup('notfound')
    }
  }

  function pickJob(job: JobSummary) {
    setLinkedJobId(job.id)
    setLinkedJobNumber(job.jobNumber || '')
    setForm(prev => ({
      ...prev,
      customerName: job.customerName || prev.customerName,
      phone: job.customerPhone || prev.phone,
      address: job.siteAddress || prev.address,
      jobType: job.jobTitle || prev.jobType,
      description: job.jobDescription || prev.description,
    }))
    setJobLookup('found')
    setShowJobPicker(false)
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    setError('')

    const remaining = Math.max(0, 8 - photos.length)
    const selected = Array.from(files).slice(0, remaining)
    const oversized = selected.filter(file => file.size > 10 * 1024 * 1024)

    if (oversized.length) {
      setError('Each photo must be 10 MB or smaller.')
      return
    }

    try {
      const next = await Promise.all(selected.map(file => new Promise<PhotoPreview>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve({ name: file.name, size: file.size, preview: String(reader.result || '') })
        reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}`))
        reader.readAsDataURL(file)
      })))
      setPhotos(prev => [...prev, ...next].slice(0, 8))
    } catch (err: any) {
      console.error('Quote estimator photo load failed', err)
      setError(err?.message || 'One or more photos could not be loaded.')
    }
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setSaved(''); setError('')
    const photoSummary = photos.map((p, i) => `Photo ${i + 1}: ${p.name}`).join('\n')
    const payload = { ...form, photoCount: photos.length, photoNames: photos.map(p => p.name), photoNote: [form.photoNote, photoSummary].filter(Boolean).join('\n') }
    try {
      if (!user) throw new Error('Please log in first.')
      const token = await user.getIdToken()
      const res = await fetch('/api/ai-rough-quote', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) })
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error || 'Estimator is unavailable.') }
      const json = await res.json()
      setDraft(recalculateDraft(normalizeDraftShape(json), form))
      setQuoteNumber(prev => prev || nextQuoteNumber())
    } catch (err: any) {
      console.warn('AI quote estimator request failed; using local estimator', err)
      setDraft(recalculateDraft(normalizeDraftShape(fallbackDraft(payload)), form))
      setQuoteNumber(prev => prev || nextQuoteNumber())
      setError(`${err?.message || 'AI estimator unavailable.'} A local estimate was generated instead.`)
    } finally { setLoading(false) }
  }

  async function saveDraft() {
    if (!draft) return
    setSaved(''); setError('')
    const photoSummary = photos.map(p => ({ name: p.name, size: p.size }))
    try {
      const client = user && wsId === 'my-business'
        ? await ensureClientRecord(user.uid, {
            clientName: form.customerName,
            clientPhone: form.phone,
            clientEmail: '',
            siteAddress: form.address,
          })
        : { clientId: '', clientKey: '' }
      const payload = { quoteNumber: quoteNumber || nextQuoteNumber(), workspaceId: wsId, linkedJobId, linkedJobNumber, clientId: client.clientId, clientKey: client.clientKey, ...form, photoCount: photos.length, photoSummary, ...draft, disclaimer, status: 'draft', createdAt: new Date().toISOString(), updatedAtText: new Date().toISOString() }
      if (typeof window !== 'undefined') {
        const rows = safeLocalArray('the_accountant_ai_rough_quotes_v1')
        window.localStorage.setItem('the_accountant_ai_rough_quotes_v1', JSON.stringify([{ ...payload, localId: `ai-${Date.now()}` }, ...rows]))
      }
      setSaved(user ? 'Saved locally. Syncing to your account…' : 'Saved locally. Sign in to sync to your account.')
      if (user) {
        ;(async () => {
          try {
            const result = await safeCreateUserDoc(user.uid, 'aiRoughQuotes', { ...payload, updatedAt: serverTimestamp() }, 2500)
            backupRecord('aiRoughQuotes', result.id, payload)
            if (linkedJobId) {
              await setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', linkedJobId, 'aiRoughQuotes', result.id), { ...payload, aiRoughQuoteId: result.id, updatedAt: serverTimestamp() }, { merge: true })
            }
            if (client.clientId) {
              await setDoc(doc(db, 'users', user.uid, 'customers', client.clientId, 'aiRoughQuotes', result.id), { ...payload, aiRoughQuoteId: result.id, updatedAt: serverTimestamp() }, { merge: true })
            }
            setSaved(result.timedOut ? 'Saved locally. Cloud sync timed out but your draft is safe here.' : 'Saved locally and to your account.')
          } catch (cloudErr) {
            console.error('Quote estimator cloud sync failed, local copy kept', cloudErr)
            setSaved('Saved locally. Cloud sync failed, but your draft is safe here.')
          }
        })()
      }
    } catch (err: any) {
      console.error('Quote estimator save failed', err)
      setError(err.message || 'Could not save quote estimate.')
    }
  }

  function updateDraftField(name: string, value: any) {
    setDraft((current: any) => recalculateDraft({ ...current, [name]: value }, form))
  }

  function updateLineItem(index: number, field: string, value: any) {
    setDraft((current: any) => {
      const rows = Array.isArray(current?.lineItems) ? [...current.lineItems] : []
      rows[index] = { ...rows[index], [field]: value }
      return recalculateDraft({ ...current, lineItems: rows }, form)
    })
  }

  function addLineItem() {
    setDraft((current: any) => recalculateDraft({
      ...current,
      lineItems: [...(Array.isArray(current?.lineItems) ? current.lineItems : []), { item: 'Additional allowance', qty: '1', rate: 0, low: 0, high: 0 }]
    }, form))
  }

  function removeLineItem(index: number) {
    setDraft((current: any) => recalculateDraft({ ...current, lineItems: (current?.lineItems || []).filter((_: any, i: number) => i !== index) }, form))
  }



  async function createFormalQuote() {
    if (!draft) return
    if (!user) { setError('Sign in first so the quote can be saved online.'); return }
    setSaved(''); setError('')
    try {
      const formalQuoteNumber = await nextNumber(user.uid, wsId, 'quote')
      const quoteRef = doc(collection(db, userCollectionPath(user.uid, 'quotes')))
      const lineItems = (Array.isArray(draft.lineItems) ? draft.lineItems : []).map((row: any) => {
        const label = String(row.item || '').toLowerCase()
        const isLabour = label.includes('labour')
        const isMaterial = label.includes('material') || label.includes('part') || label.includes('allowance')
        const isTravel = label.includes('travel') || label.includes('call-out') || label.includes('callout')
        const high = Number(row.high ?? row.low ?? 0)
        const qty = isLabour ? Number(draft.labourHoursHigh || draft.labourHoursLow || 1) : 1
        const unitPrice = isLabour ? Number(form.hourlyRate || row.rate || 70) : high
        return {
          id: makeClientId('line'),
          description: row.item || 'Quote item',
          qty,
          unitPrice,
          lineType: isLabour ? 'labour' : isMaterial ? 'material' : isTravel ? 'travel' : 'other',
          total: qty * unitPrice,
        }
      })
      const subtotal = lineItems.reduce((sum: number, line: any) => sum + Number(line.total || 0), 0)
      const gstEnabled = true
      const gstAmount = gstEnabled ? subtotal * 0.1 : 0
      const settings = await loadBusinessSettings(user.uid)
      const client = wsId === 'my-business'
        ? await ensureClientRecord(user.uid, {
            clientName: form.customerName,
            clientPhone: form.phone,
            clientEmail: '',
            siteAddress: form.address,
          })
        : { clientId: '', clientKey: '' }
      const payload = {
        quoteNumber: formalQuoteNumber,
        workspaceId: wsId,
        status: 'DRAFT',
        clientId: client.clientId,
        clientKey: client.clientKey,
        linkedJobId,
        linkedJobNumber,
        clientName: form.customerName,
        clientPhone: form.phone,
        clientEmail: '',
        siteAddress: form.address,
        customerName: form.customerName,
        customerPhone: form.phone,
        customerEmail: '',
        scopeOfWorks: draft.scope || form.description,
        lines: lineItems,
        gstEnabled,
        subtotal,
        gstAmount,
        total: subtotal + gstAmount,
        terms: settings.quoteDefaultTerms || DEFAULT_QUOTE_TERMS,
        disclaimer: settings.quoteDefaultDisclaimer || DEFAULT_QUOTE_DISCLAIMER,
        additionalNotes: draft.clientMessage || settings.quoteDefaultAdditionalNotes || DEFAULT_QUOTE_ADDITIONAL_NOTES,
        quoteDate: new Date().toISOString().slice(0,10),
        source: 'ai-rough-quote',
        aiRoughQuoteNumber: quoteNumber,
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      }
      await Promise.all([
        setDoc(quoteRef, payload, { merge: true }),
        setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'quotes', quoteRef.id), payload, { merge: true }),
        linkedJobId
          ? setDoc(doc(db, 'users', user.uid, 'workspaces', wsId, 'jobs', linkedJobId, 'quotes', quoteRef.id), { ...payload, quoteId: quoteRef.id }, { merge: true })
          : Promise.resolve(),
        client.clientId
          ? setDoc(doc(db, 'users', user.uid, 'customers', client.clientId, 'quotes', quoteRef.id), { ...payload, quoteId: quoteRef.id }, { merge: true })
          : Promise.resolve(),
      ])
      backupRecord('quotes', quoteRef.id, payload)
      setSaved(`Created formal quote ${formalQuoteNumber}. Opening it now…`)
      window.location.href = `/quotes/${quoteRef.id}`
    } catch (err: any) {
      console.error('Create formal quote from quote estimator failed', err)
      setError(err.message || 'Could not create the formal quote online.')
    }
  }

  function printDraft() {
    if (!draft || typeof window === 'undefined') return
    const safe = (value: any) => String(value ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' } as any)[ch])
    const rows = (Array.isArray(draft.lineItems) ? draft.lineItems : []).map((row: any) => `<tr><td>${safe(toReadableText(row.item))}</td><td>${safe(toReadableText(row.qty))}</td><td>${formatCurrency(asFiniteNumber(row.rate, 0))}</td><td>${formatCurrency(asFiniteNumber(row.low, 0))} - ${formatCurrency(asFiniteNumber(row.high ?? row.low, 0))}</td></tr>`).join('')
    const win = window.open('', '_blank', 'width=900,height=1000')
    if (!win) return
    win.document.write(`<!doctype html><html><head><title>${safe(quoteNumber || estimatorTitle)}</title><style>body{font-family:Arial,sans-serif;color:#111;margin:32px}h1{margin:0}.muted{color:#555}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0}.box{border:1px solid #ddd;border-radius:10px;padding:12px}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #ddd;padding:9px;text-align:left}th{background:#f3f3f3}.total{font-size:22px;font-weight:700}.small{font-size:12px;color:#555;white-space:pre-line}</style></head><body><h1>${safe(estimatorTitle)}</h1><p class="muted">${safe(quoteNumber || '')}</p><div class="grid"><div class="box"><b>Client</b><br>${safe(form.customerName)}<br>${safe(form.phone)}<br>${safe(form.address)}</div><div class="box"><b>Job</b><br>${safe(form.jobType)}<br>${safe(draft.complexity || '')}<br>${safe(draft.labourHoursLow)}-${safe(draft.labourHoursHigh)} hrs estimated</div></div><p><b>Scope:</b><br>${safe(draft.scope)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Estimate</th></tr></thead><tbody>${rows}</tbody></table><p class="total">Estimate: ${formatCurrency(draft.priceLow)} - ${formatCurrency(draft.priceHigh)}</p><p><b>Client message</b></p><p>${safe(draft.clientMessage)}</p><p class="small">${safe(disclaimer)}</p></body></html>`)
    win.document.close()
    win.focus()
    setTimeout(() => win.print(), 250)
  }

  return <div className="grid lg:grid-cols-[420px_1fr] gap-6">
    <form onSubmit={generate} className="wj-card p-5 space-y-4"><div><h1 className="text-2xl font-bold">{estimatorTitle}</h1><p className="text-wj-muted">Generate an estimate draft only. Review and edit before sending.</p></div>
      <div className="rounded-2xl border border-blue-500/20 bg-blue-500/10 p-3">
        <span className="wj-label">Link to job optional</span>
        <div className="mt-2 flex gap-2">
          <input className="wj-input" placeholder="Job number, e.g. J-1001" value={linkedJobNumber} onChange={e => { setLinkedJobNumber(e.target.value.toUpperCase()); setJobLookup('idle') }} onBlur={lookupJob} />
          <button type="button" onClick={lookupJob} className="wj-btn-secondary px-3"><Search className="h-4 w-4" /></button>
          <button type="button" onClick={() => setShowJobPicker(!showJobPicker)} className="wj-btn-secondary px-3 text-xs">Pick</button>
        </div>
        {jobLookup === 'found' && <p className="mt-2 flex items-center gap-1 text-xs text-green-300"><CheckCircle2 className="h-3 w-3" /> Linked to job. Client details filled.</p>}
        {jobLookup === 'notfound' && <p className="mt-2 text-xs text-red-300">No job found in this workspace.</p>}
        {showJobPicker && (
          <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-white/10 bg-zinc-950">
            {jobs.length === 0 && <p className="p-3 text-xs text-zinc-500">No jobs yet.</p>}
            {jobs.map(job => (
              <button key={job.id} type="button" onClick={() => pickJob(job)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left text-sm hover:bg-white/5">
                <span className="font-mono text-xs text-amber-300">{job.jobNumber || '—'}</span>
                <span>{job.jobTitle || job.customerName || 'Untitled job'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {['customerName','phone','address','jobType'].map(k => <label key={k}><span className="wj-label">{k.replace(/([A-Z])/g, ' $1')}</span><input className="wj-input" value={(form as any)[k]} onChange={e => set(k, e.target.value)} /></label>)}

      <div className="rounded-2xl border border-dashed border-zinc-700 bg-black/20 p-4">
        <div className="flex items-center justify-between gap-3">
          <div><span className="wj-label">Insert job photos</span><p className="text-xs text-wj-muted">Add up to 8 photos so the quote estimate can account for size, access and damage.</p></div>
          <label className="wj-btn-secondary cursor-pointer whitespace-nowrap"><ImagePlus className="h-4 w-4" /> Add pics<input className="hidden" type="file" accept="image/*" capture="environment" multiple onChange={e => addPhotos(e.target.files)} /></label>
        </div>
        {photos.length > 0 && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => <div key={`${photo.name}-${index}`} className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
            <img src={photo.preview} alt={photo.name} className="h-24 w-full object-cover" />
            <button type="button" aria-label="Remove photo" onClick={() => setPhotos(prev => prev.filter((_, i) => i !== index))} className="absolute right-1 top-1 rounded-full bg-black/80 p-1 text-white"><X className="h-3 w-3" /></button>
            <p className="truncate px-2 py-1 text-[11px] text-zinc-400">{photo.name}</p>
          </div>)}
        </div>}
      </div>

      <label><span className="wj-label">Photo note</span><input className="wj-input" placeholder="Example: broken hinge, weeds around side path, hard access…" value={form.photoNote} onChange={e => set('photoNote', e.target.value)} /></label>
      <label><span className="wj-label">Job description / problem</span><textarea className="wj-input min-h-32" value={form.description} onChange={e => set('description', e.target.value)} required /></label>
      <div className="grid grid-cols-3 gap-3"><label><span className="wj-label">Hourly</span><input className="wj-input" type="number" value={form.hourlyRate} onChange={e => set('hourlyRate', Number(e.target.value))} /></label><label><span className="wj-label">Travel / call-out</span><input className="wj-input" type="number" value={form.travelCharge} onChange={e => set('travelCharge', Number(e.target.value))} /></label><label><span className="wj-label">Markup %</span><input className="wj-input" type="number" value={form.materialMarkup} onChange={e => set('materialMarkup', Number(e.target.value))} /></label></div>
      <button className="wj-btn-primary w-full justify-center" disabled={loading}>{loading ? 'Generating...' : 'Generate estimate'}</button>
    </form>
    <section className="wj-card p-5 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Draft result</h2>{draft && <span className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300">{quoteNumber}</span>}</div>{!draft && <p className="text-wj-muted">Enter the job details, add photos if you have them, then generate an estimate draft.</p>}{draft && <>
      <div className="grid sm:grid-cols-4 gap-3"><Info label="Low" value={formatCurrency(draft.priceLow)} /><Info label="High" value={formatCurrency(draft.priceHigh)} /><Info label="Labour" value={`${draft.labourHoursLow ?? 0}-${draft.labourHoursHigh ?? 0} hrs`} /><Info label="Complexity" value={draft.complexity || '—'} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><label><span className="wj-label">Low hrs</span><input className="wj-input" type="number" step="0.25" value={draft.labourHoursLow ?? 0} onChange={e => updateDraftField('labourHoursLow', Number(e.target.value))} /></label><label><span className="wj-label">High hrs</span><input className="wj-input" type="number" step="0.25" value={draft.labourHoursHigh ?? 0} onChange={e => updateDraftField('labourHoursHigh', Number(e.target.value))} /></label><label><span className="wj-label">Low total</span><input className="wj-input" type="number" step="0.01" value={draft.priceLow ?? 0} onChange={e => setDraft((d:any) => ({ ...d, priceLow: Number(e.target.value) }))} /></label><label><span className="wj-label">High total</span><input className="wj-input" type="number" step="0.01" value={draft.priceHigh ?? 0} onChange={e => setDraft((d:any) => ({ ...d, priceHigh: Number(e.target.value) }))} /></label></div>
      {Array.isArray(draft.lineItems) && <div><div className="mb-2 flex items-center justify-between gap-3"><h3 className="font-semibold">Editable estimate breakdown</h3><button type="button" className="wj-btn-secondary text-xs" onClick={addLineItem}>Add item</button></div><div className="space-y-3">{draft.lineItems.map((row: any, index: number) => <div key={`${row.item}-${index}`} className="rounded-xl border border-zinc-800 p-3"><div className="grid gap-2 sm:grid-cols-[1.4fr_.7fr_.7fr_.7fr_.7fr_auto]"><input className="wj-input" value={row.item || ''} onChange={e => updateLineItem(index, 'item', e.target.value)} /><input className="wj-input" value={row.qty || ''} onChange={e => updateLineItem(index, 'qty', e.target.value)} /><input className="wj-input" type="number" step="0.01" value={row.rate ?? 0} onChange={e => updateLineItem(index, 'rate', Number(e.target.value))} /><input className="wj-input" type="number" step="0.01" value={row.low ?? 0} onChange={e => updateLineItem(index, 'low', Number(e.target.value))} /><input className="wj-input" type="number" step="0.01" value={row.high ?? 0} onChange={e => updateLineItem(index, 'high', Number(e.target.value))} /><button type="button" className="wj-btn-secondary" onClick={() => removeLineItem(index)}>Remove</button></div><p className="mt-1 text-xs text-zinc-500">Item / qty / rate / low / high</p></div>)}</div></div>}
      <Box title="Scope" text={draft.scope} /><Box title="Materials" text={draft.materials} /><Box title="Questions to ask" text={draft.questions} /><Box title="Risks / unknowns" text={draft.risks} />
      <label><span className="wj-label">Client message — editable</span><textarea className="wj-input min-h-40" value={draft.clientMessage || ''} onChange={e => setDraft((d:any) => ({ ...d, clientMessage: e.target.value }))} /></label>
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">{disclaimer}</div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={saveDraft} className="wj-btn-primary"><Save className="h-4 w-4" /> Save draft</button><button type="button" onClick={printDraft} className="wj-btn-secondary"><Printer className="h-4 w-4" /> Print / Save PDF</button><button type="button" onClick={createFormalQuote} className="wj-btn-secondary">Import to Quote</button></div>{saved && <span className="text-green-300 ml-3 text-sm">{saved}</span>}{error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </>}</section>
  </div>
}
function Info({ label, value }: { label: string, value: string }) { return <div className="bg-wj-elevated rounded-lg p-3"><p className="text-xs text-wj-muted">{label}</p><p className="font-semibold">{value}</p></div> }
function Box({ title, text }: { title: string, text: unknown }) {
  const display = toReadableText(text)
  return <div><h3 className="font-semibold mb-1">{title}</h3><p className="whitespace-pre-line text-sm text-wj-subtle">{display || '—'}</p></div>
}
function nextQuoteNumber() {
  if (typeof window === 'undefined') return `QE-${Date.now()}`
  const key = 'the_accountant_quote_estimator_counter_v1'
  const next = Number(window.localStorage.getItem(key) || '1000') + 1
  window.localStorage.setItem(key, String(next))
  return `QE-${next}`
}

function recalculateDraft(draft: any, form: any) {
  if (!draft) return draft

  const normalized = normalizeDraftShape(draft)
  const hourly = Math.max(0, asFiniteNumber(form.hourlyRate, 0))
  const lowHours = Math.max(0, asFiniteNumber(normalized.labourHoursLow, 0))
  const highHours = Math.max(lowHours, asFiniteNumber(normalized.labourHoursHigh, lowHours))

  const lineItems = (Array.isArray(normalized.lineItems) ? normalized.lineItems : []).map((row: any) => {
    const label = toReadableText(row.item)
    if (label.toLowerCase().includes('labour')) {
      return {
        ...row,
        item: label || 'Labour',
        qty: `${lowHours}-${highHours} hrs`,
        rate: hourly,
        low: Math.round(lowHours * hourly),
        high: Math.round(highHours * hourly),
      }
    }

    const low = Math.max(0, asFiniteNumber(row.low, 0))
    const high = Math.max(low, asFiniteNumber(row.high ?? row.low, low))
    return {
      ...row,
      item: label || 'Quote item',
      qty: toReadableText(row.qty) || '1',
      low,
      high,
      rate: Math.max(0, asFiniteNumber(row.rate, 0)),
    }
  })

  const priceLow = Math.round(lineItems.reduce((sum: number, row: any) => sum + asFiniteNumber(row.low, 0), 0))
  const priceHigh = Math.round(lineItems.reduce((sum: number, row: any) => sum + asFiniteNumber(row.high ?? row.low, 0), 0))

  return {
    ...normalized,
    labourHoursLow: lowHours,
    labourHoursHigh: highHours,
    lineItems,
    priceLow,
    priceHigh,
  }
}

function fallbackDraft(form: any) {
  const hourly = Number(form.hourlyRate || 70)
  const travel = Number(form.travelCharge || 0)
  const markup = 1 + Number(form.materialMarkup || 0) / 100
  const rawText = `${form.jobType || ''} ${form.description || ''} ${form.photoNote || ''}`
  const text = rawText.toLowerCase()
  const jobName = String(form.jobType || form.description || 'property maintenance job').trim()

  const patterns: Array<{ category: string; match: RegExp; lowH: number; highH: number; matLow: number; matHigh: number; complexity: string; scope: string; materials: string[]; questions: string[]; risks: string[] }> = [
    { category: 'Window / glass / screen repair', match: /window|glass|glazing|flyscreen|fly screen|security screen|sliding window|sash/, lowH: 2, highH: 7, matLow: 80, matHigh: 650, complexity: 'Specialist', scope: 'Measure and inspect the window/screen area, remove damaged sections where practical, fit or source suitable replacement material, seal/tidy and test operation.', materials: ['Glass/screen mesh or replacement panel allowance', 'Spline/beading/sealant/fixings', 'Disposal/consumables if required'], questions: ['What are the exact width and height?', 'Is it glass, flyscreen, frame or sliding mechanism?', 'Is the window ground floor and easy to access?'], risks: ['Custom glass may require supplier pricing', 'Damaged/rotten frames can add labour', 'Safety glass may require a glazier'] },
    { category: 'Door / lock / hinge repair', match: /door|lock|handle|hinge|latch|strike plate|privacy set|entry set|sliding door/, lowH: 1, highH: 4, matLow: 25, matHigh: 250, complexity: 'Small', scope: 'Inspect door alignment and hardware, adjust or replace hinges/handles/latches where required, then test smooth opening, closing and locking.', materials: ['Hinges/handle/latch/strike allowance', 'Screws/packers/fixings', 'Lubricant and consumables'], questions: ['Is it internal, external or sliding?', 'Is it sticking, sagging, not closing or not locking?', 'Do you want matching hardware supplied?'], risks: ['Frame movement can add labour', 'Special locks may need ordering', 'Security hardware may need specialist parts'] },
    { category: 'Irrigation', match: /irrigation|sprinkler|solenoid|controller|retic|drip|poly pipe|popup|pop up|watering system/, lowH: 3, highH: 8, matLow: 80, matHigh: 450, complexity: 'Specialist', scope: 'Diagnose the irrigation issue, repair or install confirmed components, test pressure/coverage, adjust heads and confirm controller/zone operation.', materials: ['Poly pipe/fittings/risers/nozzles', 'Sprinkler heads or drip components', 'Solenoid/controller parts only if confirmed faulty'], questions: ['How many zones are affected?', 'Is it leaking, blocked, low pressure or controller related?', 'Do you know where the valves are?'], risks: ['Hidden pipe damage/roots may increase labour', 'Buried valves can take time to find', 'Controller faults may need parts'] },
    { category: 'CCTV / security', match: /cctv|camera|alarm|security|sensor|pir|reed|keypad|siren|dvr|nvr/, lowH: 2.5, highH: 7, matLow: 50, matHigh: 350, complexity: 'Specialist', scope: 'Confirm device positions/cable routes, install or troubleshoot requested security equipment, test recording/app/network operation and basic handover.', materials: ['Cable/connectors/fixings allowance', 'Mounting hardware', 'Patch leads/power/network accessories'], questions: ['How many devices are involved?', 'Do you already have equipment?', 'Is roof access available?', 'Do you need app setup?'], risks: ['Cable paths and roof access affect labour', 'Network/password issues can slow setup', 'Faulty supplied equipment may need replacement'] },
    { category: 'AV / data / TV', match: /tv mount|television|projector|speaker|home theatre|antenna|data point|ethernet|cat6|av rack|hdmi/, lowH: 1.5, highH: 5, matLow: 30, matHigh: 250, complexity: 'Specialist', scope: 'Install, mount, connect or troubleshoot the AV/data equipment, tidy cabling where practical, configure basic settings and test operation.', materials: ['Cable/connectors/fixings', 'Wall plates/brackets if required', 'HDMI/data/speaker leads if not supplied'], questions: ['Do you have the bracket/equipment?', 'What wall type is it?', 'Do you want cables hidden?', 'Are power/data points nearby?'], risks: ['Wall type changes method', 'Cable concealment can add time', 'Extra brackets/cables may be required'] },
    { category: 'Gardening / yard clean-up', match: /garden|gardening|weeding|weed|mowing|lawn|hedge|prun|green waste|yard|clean ?up|cleanup|mulch|tree|shrub/, lowH: 1.5, highH: 7, matLow: 15, matHigh: 180, complexity: 'Medium', scope: 'Complete the garden/property tidy-up within agreed areas, cut back/weed/mow/prune as described, tidy paths/edges and handle green waste as agreed.', materials: ['Green waste disposal allowance if required', 'Consumables/fuel allowance', 'Weed treatment only if requested'], questions: ['Can you send photos of the whole area?', 'Do you need green waste removed?', 'Is there side/rear access?'], risks: ['Heavy overgrowth adds time', 'Green waste volume affects disposal cost', 'Weather can affect timing'] },
    { category: 'Fence / gate / deck / outdoor structure', match: /fence|gate|deck|retaining|concrete|paving|screen|pergola|post|rail/, lowH: 4, highH: 14, matLow: 120, matHigh: 900, complexity: 'Large', scope: 'Inspect/measure the outdoor repair or replacement, remove failed sections where required, supply/fit suitable materials and leave the area safe.', materials: ['Timber/posts/rails/hardware allowance', 'Concrete/fixings/brackets if required', 'Disposal/consumables'], questions: ['Can you send measurements and photos?', 'Repair only or replacement?', 'What material/style do you want?'], risks: ['Material pricing varies strongly', 'Hidden rot/damage may increase scope', 'Structural work may need approval/licensed trade'] },
    { category: 'Painting / patching / plaster', match: /paint|painting|plaster|gyprock|patch|hole|crack|cornice|skirting|wall repair/, lowH: 2, highH: 8, matLow: 40, matHigh: 300, complexity: 'Medium', scope: 'Prepare and repair affected surfaces, patch/fill/sand where required, prime/paint where included and leave the area neat.', materials: ['Filler/plaster/compound/sandpaper', 'Primer/paint allowance if required', 'Drop sheets/tape/consumables'], questions: ['How large is the damaged area?', 'Do you have matching paint?', 'Touch-up or full wall?'], risks: ['Paint match may not be exact', 'Drying time can require a return visit', 'Water damage may need extra repair'] },
  ]
  let p = patterns.find(x => x.match.test(text)) || { category: jobName, lowH: 1.5, highH: 5, matLow: 35, matHigh: 260, complexity: 'Medium', scope: `Inspect and complete ${jobName}. Confirm access, measurements and scope before work starts, complete the agreed maintenance/repair/install work and leave the area tidy.`, materials: [`Materials/parts specifically required for ${jobName}`, 'Fixings/fasteners/sealants or consumables as needed', 'Replacement parts only once confirmed'], questions: ['Can you send clear photos from a few angles?', 'Do you have measurements or part details?', 'Is access easy and parking available?'], risks: ['Hidden damage, poor access or extra parts may change the final price', 'Licensed electrical/plumbing/gas/structural work may need a licensed trade'] }
  let lowH = p.lowH
  let highH = p.highH
  let matLow = Math.round(p.matLow * markup)
  let matHigh = Math.round(p.matHigh * markup)
  if (/urgent|asap|same day|after hours|weekend|unsafe|leaking|broken|not working|failed|stuck/.test(text)) { highH += 1.5; matHigh += 90 }
  if (/multiple|several|whole|full|large|big|entire|all|four|five|six|7|8|9|10/.test(text)) { lowH += 0.75; highH += 4; matHigh += 220 }
  if (/just|small|quick|minor|single|one |tighten|adjust/.test(text)) { highH = Math.max(lowH + 1, highH - 1); matHigh = Math.max(matLow + 40, matHigh - 90) }
  const contingencyLow = Math.round((lowH * hourly + matLow) * 0.05)
  const contingencyHigh = Math.round((highH * hourly + matHigh) * 0.12)
  const priceLow = Math.round(lowH * hourly + matLow + travel + contingencyLow)
  const priceHigh = Math.round(highH * hourly + matHigh + travel + contingencyHigh)
  return {
    scope: p.scope,
    complexity: p.complexity,
    category: p.category,
    labourHoursLow: lowH,
    labourHoursHigh: highH,
    materials: p.materials,
    lineItems: [
      { item: `Labour - ${p.category}`, qty: `${lowH}-${highH} hrs`, rate: hourly, low: Math.round(lowH * hourly), high: Math.round(highH * hourly) },
      { item: `Materials / parts allowance - ${jobName}`, qty: '1', rate: matLow, low: matLow, high: matHigh },
      { item: 'Travel / call-out allowance', qty: '1', rate: travel, low: travel, high: travel },
      { item: 'Contingency / unknowns', qty: '1', rate: contingencyLow, low: contingencyLow, high: contingencyHigh },
    ],
    questions: p.questions,
    risks: p.risks,
    priceLow,
    priceHigh,
    clientMessage: `Thanks for the details. For ${jobName.toLowerCase()}, I would allow roughly ${lowH}-${highH} hours plus materials/parts as required. A rough estimate is around ${formatCurrency(priceLow)} to ${formatCurrency(priceHigh)}. I can firm this up once access, measurements and photos are confirmed. ${disclaimer}`,
  }
}
