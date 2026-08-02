'use client'

import { useEffect, useMemo, useState } from 'react'
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage'
import { Search, CheckCircle2 } from 'lucide-react'
import { db, storage, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import { useWorkspace } from '@/lib/WorkspaceContext'
import { findJobByNumber, listJobs, type JobSummary } from '@/lib/jobLookup'
import { cn } from '@/lib/utils'
import { backupRecord } from '@/lib/localBackup'
import type { FieldConfig } from '@/types/app'

interface RecordFormProps {
  collection: string
  singular?: string
  fields: FieldConfig[]
  backHref?: string
  id?: string
  defaults?: Record<string, any>
}

const EMPTY_DEFAULTS: Record<string, any> = {}

function groupFields(fields: FieldConfig[]) {
  const groups: Record<string, FieldConfig[]> = { '': [] }
  for (const f of fields) {
    const g = f.group ?? ''
    if (!groups[g]) groups[g] = []
    groups[g].push(f)
  }
  return groups
}

function hasJobLink(fields: FieldConfig[]) {
  return fields.some(f => ['jobTitle', 'linkedJobNumber', 'jobNumber'].includes(f.name))
}

function numberOrZero(value: any) {
  const n = Number(value || 0)
  return Number.isFinite(n) ? n : 0
}


function fileTarget(fieldName: string) {
  if (fieldName.toLowerCase().includes('receipt')) return { url: 'receiptUrl', name: 'receiptFileName', path: 'receiptStoragePath' }
  if (fieldName.toLowerCase().includes('photo') || fieldName.toLowerCase().includes('image')) return { url: 'productPhotoUrl', name: 'productPhotoFileName', path: 'productPhotoStoragePath' }
  return { url: `${fieldName}Url`, name: `${fieldName}Name`, path: `${fieldName}StoragePath` }
}

async function uploadRecordFiles(userId: string, collectionName: string, recordId: string, files: Record<string, File | null>) {
  const uploaded: Record<string, any> = {}
  for (const [fieldName, file] of Object.entries(files)) {
    if (!file) continue
    const target = fileTarget(fieldName)
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `users/${userId}/tax-records/${collectionName}/${recordId}/${Date.now()}-${safeName}`
    const fileRef = storageRef(storage, path)
    await uploadBytes(fileRef, file, { contentType: file.type || undefined })
    uploaded[target.url] = await getDownloadURL(fileRef)
    uploaded[target.name] = file.name
    uploaded[target.path] = path
    if (target.url === 'receiptUrl') uploaded.receiptAttached = true
  }
  return uploaded
}

function autoTotals(collectionName: string, form: Record<string, any>) {
  const next = { ...form }

  if (collectionName === 'labourEntries') {
    const hours = numberOrZero(next.totalHours)
    const rate = numberOrZero(next.hourlyRate)
    if (hours && rate && !numberOrZero(next.totalCost)) next.totalCost = Number((hours * rate).toFixed(2))
  }

  if (collectionName === 'materials') {
    const quantity = numberOrZero(next.quantity) || 1
    const unitCost = numberOrZero(next.unitCost)
    const cost = numberOrZero(next.cost) || numberOrZero(next.totalCost) || Number((quantity * unitCost).toFixed(2))
    const markup = numberOrZero(next.markup || next.markupPercent || 30)
    next.cost = Number(cost.toFixed(2))
    next.totalCost = Number(cost.toFixed(2))
    next.markup = markup
    next.markupPercent = markup
    next.billableAmount = Number((cost * (1 + markup / 100)).toFixed(2))
    if (next.billable === '') next.billable = true
  }

  if (collectionName === 'vehicleEntries') {
    const start = numberOrZero(next.odometerStart)
    const end = numberOrZero(next.odometerEnd)
    if (end > start && !numberOrZero(next.kilometres)) next.kilometres = Number((end - start).toFixed(1))
  }

  return next
}

export default function RecordForm({
  collection: collectionName,
  singular = 'Record',
  fields,
  backHref,
  id,
  defaults,
}: RecordFormProps) {
  const stableDefaults = defaults ?? EMPTY_DEFAULTS
  const user = useFirebaseUser()
  const { wsId, workspace } = useWorkspace()
  const [form, setForm] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(!!id)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [fileInputs, setFileInputs] = useState<Record<string, File | null>>({})
  const [jobLookup, setJobLookup] = useState<'idle' | 'searching' | 'found' | 'notfound'>('idle')
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [jobSearch, setJobSearch] = useState('')
  const showJobLink = hasJobLink(fields)

  const initial = useMemo(() => {
    const base: Record<string, any> = {}
    for (const field of fields) base[field.name] = stableDefaults[field.name] ?? field.defaultValue ?? ''
    if ('workspaceId' in base && !base.workspaceId) base.workspaceId = wsId || 'my-business'
    return base
  }, [stableDefaults, fields, wsId])

  useEffect(() => {
    async function load() {
      if (user === undefined) return
      if (!user) { setForm(initial); setLoading(false); return }

      if (!id) {
        setForm(collectionName === 'materials' ? { ...initial, markup: initial.markup || 30 } : initial)
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const snap = await getDoc(doc(db, userCollectionPath(user.uid, collectionName), id))
        setForm(snap.exists() ? { ...initial, ...(collectionName === 'materials' ? { markup: 30 } : {}), ...snap.data() } : initial)
      } catch (err: any) {
        setError(err.message || `Could not load ${singular.toLowerCase()}.`)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [collectionName, id, initial, singular, user])

  function updateField(name: string, value: any) {
    setForm(prev => {
      const next = { ...prev, [name]: value }
      if (name === 'workspaceId') {
        next.linkedJobId = ''
        next.linkedJobNumber = ''
        setJobLookup('idle')
      }
      return next
    })
  }

  async function lookupJob() {
    if (!user) { setError('Sign in before linking a job.'); return }
    const number = String(form.linkedJobNumber || '').trim()
    if (!number) return
    setJobLookup('searching')
    setError('')
    const job = await findJobByNumber(user.uid, form.workspaceId || wsId || 'my-business', number)
    if (!job) {
      setJobLookup('notfound')
      return
    }
    setForm(prev => ({
      ...prev,
      workspaceId: job.workspaceId || prev.workspaceId || wsId || 'my-business',
      linkedJobId: job.id,
      linkedJobNumber: job.jobNumber || number.toUpperCase(),
      jobTitle: job.jobTitle || job.title || prev.jobTitle || '',
      customerName: job.customerName || prev.customerName || '',
      customerPhone: job.customerPhone || prev.customerPhone || '',
      customerEmail: job.customerEmail || prev.customerEmail || '',
      siteAddress: job.siteAddress || job.address || prev.siteAddress || '',
    }))
    setJobLookup('found')
  }

  useEffect(() => {
    if (!user || !showJobLink) return
    listJobs(user.uid, wsId || 'my-business')
      .then(setJobs)
      .catch(() => setJobs([]))
  }, [user, wsId, showJobLink])

  const filteredJobs = useMemo(() => {
    const needle = jobSearch.trim().toLowerCase()
    const scoped = jobs.filter(job => !form.workspaceId || !job.workspaceId || job.workspaceId === form.workspaceId)
    if (!needle) return scoped.slice(0, 80)
    return scoped.filter(job => [job.jobNumber, job.jobTitle, job.title, job.customerName, job.siteAddress, job.address]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(needle)
    ).slice(0, 80)
  }, [jobs, jobSearch, form.workspaceId])

  function pickJob(jobId: string) {
    const job = jobs.find(j => j.id === jobId)
    if (!job) {
      setForm(prev => ({ ...prev, linkedJobId: '', linkedJobNumber: '', jobTitle: '' }))
      setJobLookup('idle')
      return
    }
    setForm(prev => ({
      ...prev,
      workspaceId: job.workspaceId || prev.workspaceId || wsId || 'my-business',
      linkedJobId: job.id,
      linkedJobNumber: job.jobNumber || '',
      jobTitle: job.jobTitle || job.title || prev.jobTitle || '',
      customerName: job.customerName || prev.customerName || '',
      customerPhone: job.customerPhone || prev.customerPhone || '',
      customerEmail: job.customerEmail || prev.customerEmail || '',
      siteAddress: job.siteAddress || job.address || prev.siteAddress || '',
    }))
    setJobSearch([job.jobNumber, job.jobTitle || job.title, job.customerName].filter(Boolean).join(' - '))
    setJobLookup('found')
  }

  function renderField(field: FieldConfig) {
    const value = form[field.name] ?? ''

    if (field.type === 'file') {
      const target = fileTarget(field.name)
      const existingUrl = form[target.url]
      return <div className="space-y-2">
        <input type="file" accept={field.accept || 'image/*,.pdf'} onChange={e => setFileInputs(prev => ({ ...prev, [field.name]: e.target.files?.[0] || null }))} className="wj-input" />
        {field.helperText && <p className="text-xs text-zinc-400">{field.helperText}</p>}
        {fileInputs[field.name] && <p className="text-xs text-green-300">Ready to upload: {fileInputs[field.name]?.name}</p>}
        {existingUrl && <a href={existingUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-300 underline">Open saved file</a>}
      </div>
    }

    if (field.type === 'textarea') {
      return <textarea value={value} required={field.required} placeholder={field.placeholder ?? field.label} onChange={e => updateField(field.name, e.target.value)} className="wj-input min-h-28" />
    }

    if (field.type === 'select') {
      return <select value={value} required={field.required} onChange={e => updateField(field.name, e.target.value)} className="wj-input">
        <option value="">Select {field.label}</option>
        {(field.options ?? []).map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    }

    if (field.type === 'checkbox') {
      return <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-950/80 px-4 py-3 text-sm text-white"><input type="checkbox" checked={Boolean(value)} onChange={e => updateField(field.name, e.target.checked)} /><span>{field.label}</span></label>
    }

    return <input type={field.type ?? 'text'} value={value} required={field.required} placeholder={field.placeholder ?? field.label} onChange={e => updateField(field.name, e.target.value)} className="wj-input" />
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) { setError('You need to be signed in before saving.'); return }
    setSaving(true)
    setSaved(false)
    setError('')

    try {
      const payload = autoTotals(collectionName, {
        ...form,
        workspaceId: wsId || 'my-business',
        updatedAt: serverTimestamp(),
      })

      let savedId = id || ''
      let payloadWithFiles = payload
      if (id) {
        const uploadedFiles = await uploadRecordFiles(user.uid, collectionName, id, fileInputs)
        payloadWithFiles = { ...payload, ...uploadedFiles }
        await updateDoc(doc(db, userCollectionPath(user.uid, collectionName), id), payloadWithFiles)
        savedId = id
        backupRecord(collectionName, id, payloadWithFiles)
      } else {
        const docRef = await addDoc(collection(db, userCollectionPath(user.uid, collectionName)), { ...payload, createdAt: serverTimestamp() })
        savedId = docRef.id
        const uploadedFiles = await uploadRecordFiles(user.uid, collectionName, savedId, fileInputs)
        payloadWithFiles = { ...payload, ...uploadedFiles }
        if (Object.keys(uploadedFiles).length) await updateDoc(doc(db, userCollectionPath(user.uid, collectionName), savedId), payloadWithFiles)
        backupRecord(collectionName, docRef.id, payloadWithFiles)
      }

      if (collectionName === 'materials') {
        const mirrorPayload = { ...payloadWithFiles, materialId: savedId, updatedAt: serverTimestamp(), ...(id ? {} : { createdAt: serverTimestamp() }) }
        await Promise.all([
          setDoc(doc(db, 'users', user.uid, 'workspaces', payload.workspaceId || wsId || 'my-business', 'materials', savedId), mirrorPayload, { merge: true }).catch(() => undefined),
          payload.linkedJobId
            ? setDoc(doc(db, 'users', user.uid, 'workspaces', payload.workspaceId || wsId || 'my-business', 'jobs', payload.linkedJobId, 'materials', savedId), mirrorPayload, { merge: true }).catch(() => undefined)
            : Promise.resolve(),
        ])
      }

      if (collectionName === 'toolEntries') {
        const mirrorPayload = { ...payloadWithFiles, toolId: savedId, updatedAt: serverTimestamp(), ...(id ? {} : { createdAt: serverTimestamp() }) }
        await setDoc(doc(db, 'users', user.uid, 'workspaces', payloadWithFiles.workspaceId || wsId || 'my-business', 'toolEntries', savedId), mirrorPayload, { merge: true }).catch(() => undefined)
      }

      setSaved(true)
      setTimeout(() => { if (backHref) window.location.href = backHref }, 350)
    } catch (err: any) {
      console.error(err)
      setError(err.message || 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  const groups = groupFields(fields)

  if (user === undefined || loading) return <div className="p-4 text-sm text-zinc-500">Loading…</div>
  if (!user) return <div className="p-4 text-sm text-red-300">Not signed in.</div>

  return <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
    <div>
      <h1 className="text-2xl font-bold">{id ? `Edit ${singular}` : `New ${singular}`}</h1>
      <p className="mb-1 text-xs font-semibold text-violet-300">Business: {workspace.label}</p><p className="text-sm text-slate-400">Saved to Firebase so finance, tax and records stay synced across devices.</p>
    </div>

    {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
    {saved && <div className="rounded-xl border border-green-500/40 bg-green-500/10 p-3 text-sm text-green-300">Saved to Firebase.</div>}

    {showJobLink && <section className="rounded-2xl border border-blue-500/20 bg-blue-500/10 p-4">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-blue-300">Link to job</h2>
      <div className="grid gap-3">
        <input className="wj-input" placeholder="Search job number, client, site or title" value={jobSearch} onChange={e => setJobSearch(e.target.value)} />
        <select className={cn('wj-input', jobLookup === 'found' && 'border-green-400/50')} value={form.linkedJobId || ''} onChange={e => pickJob(e.target.value)}>
          <option value="">Select a job from the list</option>
          {filteredJobs.map(job => <option key={`${job.workspaceId}-${job.id}`} value={job.id}>{job.jobNumber || 'Job'} - {job.jobTitle || job.title || job.customerName || 'Untitled'}{job.customerName ? ` (${job.customerName})` : ''}</option>)}
        </select>
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <input className={cn('wj-input', jobLookup === 'found' && 'border-green-400/50')} placeholder="Or type job number, e.g. J-1001" value={form.linkedJobNumber || ''} onChange={e => updateField('linkedJobNumber', e.target.value.toUpperCase())} onBlur={lookupJob} />
          <button type="button" onClick={lookupJob} className="wj-btn-ghost"><Search className="h-4 w-4" /> Find</button>
        </div>
      </div>
      {jobLookup === 'found' && <p className="mt-2 flex items-center gap-2 text-xs text-green-300"><CheckCircle2 className="h-3.5 w-3.5" /> Job linked. Client/site details copied into this record.</p>}
      {jobLookup === 'notfound' && <p className="mt-2 text-xs text-red-300">No job found with that number in this workspace.</p>}
    </section>}

    {Object.entries(groups).map(([group, groupItems]) => <section key={group || 'main'} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      {group && <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-blue-400">{group}</h2>}
      <div className="grid gap-4 md:grid-cols-2">
        {groupItems.filter(field => field.name !== 'workspaceId').map(field => <div key={field.name} className={cn((field.type === 'textarea' || field.type === 'file') && 'md:col-span-2')}>
          {field.type !== 'checkbox' && <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">{field.label}</label>}
          {renderField(field)}
        </div>)}
      </div>
    </section>)}

    <button type="submit" disabled={saving} className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Saving...' : saved ? 'Saved' : `Save ${singular}`}</button>
  </form>
}
