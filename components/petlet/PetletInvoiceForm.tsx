'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { doc, getDoc, serverTimestamp } from 'firebase/firestore'
import { safeId, safeSetUserDoc, safeSetWorkspaceDoc } from '@/lib/safeFirestore'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import { backupRecord } from '@/lib/localBackup'

type Line = {
  date: string
  property: string
  description: string
  qty: string
  rate: string
  receipt: boolean
  approved: boolean
}

type InvoiceStatus = 'Draft' | 'Sent' | 'Part Paid' | 'Paid'

type BusinessSettings = {
  businessName: string
  abn: string
  email: string
  phone: string
  accountName: string
  bsb: string
  accountNumber: string
  petletHourlyRate: number
  petletBillToName?: string
  petletBillToEmail?: string
  petletInvoicePrefix?: string
}

const today = new Date().toISOString().slice(0, 10)
const PETLET_LOCAL_KEY = 'the_accountant_petlet_invoices_v2'
const OLD_PETLET_LOCAL_KEY = 'the_accountant_petlet_invoices_v1'
const SETTINGS_LOCAL_KEY = 'the_accountant_business_settings_v1'
const PETLET_COUNTER_KEY = 'the_accountant_petlet_invoice_counter_v1'

const petletPersonalDetails = {
  contractorName: 'Demo Contractor',
  abn: '00 000 000 000',
  email: 'demo.contractor@example.com',
  phone: '0400 000 000',
  accountName: 'Demo Contractor',
  bsb: '000-000',
  accountNumber: '0000 0000',
}

const defaultSettings: BusinessSettings = {
  businessName: petletPersonalDetails.contractorName,
  abn: petletPersonalDetails.abn,
  email: petletPersonalDetails.email,
  phone: petletPersonalDetails.phone,
  accountName: petletPersonalDetails.accountName,
  bsb: petletPersonalDetails.bsb,
  accountNumber: petletPersonalDetails.accountNumber,
  petletHourlyRate: 60,
  petletBillToName: 'Demo Client Accounts',
  petletBillToEmail: 'accounts@example.com',
  petletInvoicePrefix: 'PL',
}

const blankLine = (rate = 60): Line => ({ date: today, property: '', description: '', qty: '1', rate: String(rate), receipt: false, approved: false })

function money(n: number) { return `$${Number(n || 0).toFixed(2)}` }
function niceDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-')
  return `${Number(day)}/${Number(m)}/${String(y).slice(-2)}`
}
function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try { return JSON.parse(window.localStorage.getItem(key) || '') as T } catch { return fallback }
}
function writeJson(key: string, value: any) {
  if (typeof window !== 'undefined') window.localStorage.setItem(key, JSON.stringify(value))
}
function readLocalInvoices(): any[] {
  const v2 = readJson<any[]>(PETLET_LOCAL_KEY, [])
  const v1 = readJson<any[]>(OLD_PETLET_LOCAL_KEY, [])
  const seen = new Set<string>()
  return [...v2, ...v1].filter(row => {
    const key = row.invoiceNumber || row.localId || row.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
function findLocalInvoice(invoiceId: string) {
  const wanted = safeId(invoiceId)
  return readLocalInvoices().find(row => safeId(row.invoiceNumber || row.localId || row.id) === wanted || row.invoiceNumber === invoiceId)
}
function upsertLocalInvoice(payload: any) {
  const rows = readLocalInvoices()
  const id = payload.localId || payload.id || payload.invoiceNumber || `local-${Date.now()}`
  const key = payload.invoiceNumber || id
  const next = [{ ...payload, localId: id, id, source: 'local', savedLocalAt: new Date().toISOString() }, ...rows.filter((x: any) => (x.invoiceNumber || x.localId || x.id) !== key)]
  writeJson(PETLET_LOCAL_KEY, next)
  return id
}
function normalizePrefix(prefix?: string) {
  return String(prefix || 'PL').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'PL'
}
function formatPetletNumber(n: number, prefix = 'PL') {
  return `${normalizePrefix(prefix)}-${String(Math.max(1, Number(n || 1))).padStart(4, '0')}`
}
function nextLocalPetletNumber(prefix = 'PL') {
  const raw = readJson<number>(PETLET_COUNTER_KEY, 1)
  const current = raw >= 1000 ? 1 : Number(raw || 1)
  writeJson(PETLET_COUNTER_KEY, current + 1)
  return formatPetletNumber(current, prefix)
}
function peekLocalPetletNumber(prefix = 'PL') {
  const raw = readJson<number>(PETLET_COUNTER_KEY, 1)
  const current = raw >= 1000 ? 1 : Number(raw || 1)
  return formatPetletNumber(current, prefix)
}
function readLocalSettings(): Partial<BusinessSettings> | null {
  return readJson<Partial<BusinessSettings> | null>(SETTINGS_LOCAL_KEY, null)
}
function escapeHtml(value: any) {
  return String(value ?? '').replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch] || ch))
}
function normalizeStatus(value: any): InvoiceStatus {
  const text = String(value || 'Draft').toLowerCase()
  if (text.includes('part')) return 'Part Paid'
  if (text.includes('paid')) return 'Paid'
  if (text.includes('sent')) return 'Sent'
  return 'Draft'
}

function petletIdentity(invoice: any = {}) {
  const isBusinessName = String(invoice.contractorName || '').toLowerCase().includes('property maintenance')
  return {
    contractorName: isBusinessName ? petletPersonalDetails.contractorName : (invoice.petletContractorName || invoice.contractorName || petletPersonalDetails.contractorName),
    abn: invoice.petletAbn || invoice.abn || petletPersonalDetails.abn,
    email: invoice.petletEmail || invoice.email || petletPersonalDetails.email,
    phone: invoice.petletPhone || invoice.phone || petletPersonalDetails.phone,
    accountName: invoice.petletAccountName || invoice.accountName || petletPersonalDetails.accountName,
    bsb: invoice.petletBsb || invoice.bsb || petletPersonalDetails.bsb,
    accountNumber: invoice.petletAccountNumber || invoice.accountNumber || petletPersonalDetails.accountNumber,
  }
}

export function buildPetletInvoiceHtml(invoice: any) {
  const identity = petletIdentity(invoice)
  const lines: Line[] = Array.isArray(invoice.lines) ? invoice.lines : []
  const subtotal = Number(invoice.subtotal ?? invoice.total ?? 0)
  const amountPaid = Number(invoice.amountPaid || 0)
  const balanceOwing = Math.max(0, Number(invoice.balanceOwing ?? subtotal - amountPaid))
  const billToName = invoice.billTo || invoice.billToName || 'Demo Client Accounts'
  const billToEmail = invoice.billToEmail || 'accounts@example.com'
  const rows = lines.filter(l => l.description || l.property).map(l => {
    const amount = Number(l.qty || 0) * Number(l.rate || 0)
    const flags = [l.receipt ? 'receipt attached' : '', l.approved ? 'pre-approved by Ops' : ''].filter(Boolean).join(' · ')
    return `<tr>
      <td>${escapeHtml(niceDate(l.date))}</td>
      <td class="property">${escapeHtml(l.property)}</td>
      <td>${escapeHtml(l.description)}${flags ? `<br><small>${escapeHtml(flags)}</small>` : ''}</td>
      <td class="num">${Number(l.qty || 0).toFixed(1)}</td>
      <td class="num">${money(Number(l.rate || 0))}</td>
      <td class="num">${money(amount)}</td>
    </tr>`
  }).join('')

  return `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(invoice.invoiceNumber)}</title><style>
    *{box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;color:#111827;background:#fff;margin:0;padding:36px;font-size:13px;line-height:1.42}
    .page{max-width:760px;margin:0 auto;background:#fff}
    .print{position:fixed;right:18px;top:18px;border:0;border-radius:999px;background:#1d4ed8;color:#fff;padding:10px 14px;font-weight:800;box-shadow:0 10px 24px rgba(29,78,216,.25)}
    .top{display:grid;grid-template-columns:1fr 1fr;gap:42px;margin:76px 0 46px}
    h1{font-size:30px;line-height:1;margin:0 0 26px;font-weight:900;letter-spacing:.3px;color:#111827}
    .meta{display:grid;grid-template-columns:150px 1fr;gap:7px 14px;max-width:360px;color:#111827}
    .label{font-weight:800;color:#111827}
    .status{display:inline-block;border:1px solid #c7dff5;border-radius:999px;background:#f8fbff;padding:3px 11px;font-weight:800;color:#2563eb}
    .business{text-align:right;line-height:1.45;color:#111827;padding-top:2px}
    .business strong{display:block;font-size:16px;margin-bottom:3px;font-weight:900}.business div{font-weight:600}
    .section-title{color:#2d65ad;font-size:13px;font-weight:900;letter-spacing:1.7px;text-transform:uppercase;margin-bottom:10px}
    .billto{margin:0 0 46px 18px}.billto strong{display:block;margin-bottom:5px;font-weight:900}.billto div:not(.section-title){line-height:1.6}
    table{width:100%;border-collapse:collapse;margin-top:0}.invoice-table{margin-bottom:26px}
    th{color:#4b5563;text-align:left;padding:0 8px 12px;border-bottom:1px solid #e5e7eb;font-size:12px;text-transform:uppercase;letter-spacing:.45px;font-weight:900}
    td{padding:11px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#111827}.property{font-weight:900;white-space:nowrap}.num{text-align:right;white-space:nowrap}small{color:#374151;font-size:11px;font-weight:600}
    .totals{margin-left:auto;margin-top:22px;width:325px}.total-row{display:flex;justify-content:space-between;gap:16px;padding:7px 0;border-bottom:1px solid #e5e7eb}.total-row strong{font-size:16px}.balance strong{font-size:20px}
    .payment{margin:44px 0 0 18px;line-height:1.65}.payment strong{font-weight:900}.payment-record{margin-top:78px;border-top:2px solid #111827;padding-top:42px;min-height:150px}.notes{margin-top:28px;white-space:pre-wrap}
    @media print{body{padding:0}.page{max-width:none;padding:20mm 18mm}.print{display:none}.top{margin-top:20mm}.payment-record{page-break-inside:avoid}}
  </style></head><body>
    <button class="print" onclick="window.print()">Print / Save PDF</button>
    <div class="page">
      <div class="top">
        <div>
          <h1>TAX INVOICE</h1>
          <div class="meta">
            <div class="label">Invoice number</div><div>${escapeHtml(invoice.invoiceNumber)}</div>
            <div class="label">Invoice date</div><div>${escapeHtml(niceDate(invoice.invoiceDate))}</div>
            <div class="label">Work type</div><div>${escapeHtml(invoice.type)}</div>
            <div class="label">Status</div><div><span class="status">${escapeHtml(invoice.status || 'Draft')}</span></div>
          </div>
        </div>
        <div class="business">
          <strong>${escapeHtml(identity.contractorName)}</strong>
          <div>ABN: ${escapeHtml(identity.abn)}</div>
          <div>${escapeHtml(identity.email)} · ${escapeHtml(identity.phone)}</div>
          <div>BSB: ${escapeHtml(identity.bsb)} · Acc: ${escapeHtml(identity.accountNumber)}</div>
        </div>
      </div>
      <div class="billto"><div class="section-title">Bill To</div><div><strong>${escapeHtml(billToName)}</strong>${escapeHtml(billToEmail)}</div></div>
      <table class="invoice-table"><thead><tr><th>Date</th><th>Property</th><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="totals"><div class="total-row"><span>Subtotal</span><span>${money(subtotal)}</span></div><div class="total-row"><span>GST</span><span>No GST applies</span></div><div class="total-row"><strong>Total due</strong><strong>${money(subtotal)}</strong></div><div class="total-row"><span>Amount paid</span><span>${money(amountPaid)}</span></div><div class="total-row balance"><strong>Balance owing</strong><strong>${money(balanceOwing)}</strong></div></div>
      <div class="payment"><div class="section-title">Payment Details</div><strong>Account name:</strong> ${escapeHtml(identity.accountName)}<br/><strong>BSB:</strong> ${escapeHtml(identity.bsb)} · <strong>Account:</strong> ${escapeHtml(identity.accountNumber)}</div>
      ${invoice.paymentDate || invoice.paymentMethod ? `<div class="payment payment-record"><div class="section-title">Payment Record</div><strong>Date:</strong> ${escapeHtml(niceDate(invoice.paymentDate || ''))}<br/><strong>Method:</strong> ${escapeHtml(invoice.paymentMethod || '')}</div>` : '<div class="payment payment-record"><div class="section-title">Payment Record</div><strong>Date:</strong><br/><strong>Method:</strong></div>'}
      ${invoice.notes ? `<div class="notes"><div class="section-title">Notes</div>${escapeHtml(invoice.notes)}</div>` : ''}
    </div>
  <script>
    window.addEventListener('load', function () {
      window.focus();
      setTimeout(function () { window.print(); }, 450);
    });
  </script>
  </body></html>`
}

export default function PetletInvoiceForm({ invoiceId }: { invoiceId?: string }) {
  const user = useFirebaseUser()
  const isEditing = Boolean(invoiceId)
  const [saving, setSaving] = useState(false)
  const [loadingInvoice, setLoadingInvoice] = useState(Boolean(invoiceId))
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<BusinessSettings>(defaultSettings)
  const [invoiceNumber, setInvoiceNumber] = useState(peekLocalPetletNumber(defaultSettings.petletInvoicePrefix))
  const [invoiceDate, setInvoiceDate] = useState(today)
  const [type, setType] = useState<'Maintenance' | 'Garden Maintenance'>('Maintenance')
  const [status, setStatus] = useState<InvoiceStatus>('Draft')
  const [amountPaid, setAmountPaid] = useState('0')
  const [paymentDate, setPaymentDate] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([blankLine(defaultSettings.petletHourlyRate)])
  const [loadedLocalId, setLoadedLocalId] = useState('')

  useEffect(() => {
    function applySettings(raw: any) {
      if (!raw) return
      const merged = { ...defaultSettings, ...raw }
      setSettings(merged)
      if (!isEditing) setInvoiceNumber(peekLocalPetletNumber(merged.petletInvoicePrefix))
      setLines(prev => prev.length ? prev.map(line => ({ ...line, rate: line.rate || String(merged.petletHourlyRate) })) : [blankLine(merged.petletHourlyRate)])
    }
    async function loadSettings() {
      applySettings(readLocalSettings())
      if (!user) return
      try {
        const snap = await getDoc(doc(db, userCollectionPath(user.uid, 'settings'), 'business'))
        if (snap.exists()) applySettings(snap.data() as any)
      } catch (err) {
        console.error('Could not load business settings', err)
      }
    }
    loadSettings()
  }, [user, isEditing])

  useEffect(() => {
    async function loadInvoice() {
      if (!invoiceId) { setLoadingInvoice(false); return }
      setLoadingInvoice(true); setError('')
      let found = findLocalInvoice(invoiceId)
      if (!found && user) {
        try {
          const snap = await getDoc(doc(db, 'users', user.uid, 'workspaces', 'petlet', 'invoices', safeId(invoiceId)))
          if (snap.exists()) found = { id: snap.id, ...snap.data(), source: 'firebase' }
        } catch (err) {
          console.warn('Could not load PetLet invoice from workspace folder', err)
        }
        if (!found) {
          try {
            const snap = await getDoc(doc(db, userCollectionPath(user.uid, 'petletInvoices'), safeId(invoiceId)))
            if (snap.exists()) found = { id: snap.id, ...snap.data(), source: 'firebase' }
          } catch (err) {
            console.warn('Could not load PetLet invoice from legacy folder', err)
          }
        }
      }
      if (found) {
        setInvoiceNumber(found.invoiceNumber || invoiceId)
        setInvoiceDate(found.invoiceDate || today)
        setType((found.type || 'Maintenance') as any)
        setStatus(normalizeStatus(found.status))
        setAmountPaid(String(Number(found.amountPaid || 0)))
        setPaymentDate(found.paymentDate || '')
        setPaymentMethod(found.paymentMethod || '')
        setNotes(found.notes || '')
        setLines(Array.isArray(found.lines) && found.lines.length ? found.lines : [blankLine(Number(found.petletHourlyRate || settings.petletHourlyRate || 60))])
        setLoadedLocalId(found.localId || found.id || found.invoiceNumber || '')
      } else {
        setError('Could not find that saved invoice yet. You can still save this as a new PetLet invoice.')
      }
      setLoadingInvoice(false)
    }
    loadInvoice()
  }, [invoiceId, user])

  const subtotal = useMemo(() => lines.reduce((sum, l) => sum + (Number(l.qty || 0) * Number(l.rate || 0)), 0), [lines])
  const paid = Number(amountPaid || 0)
  const balanceOwing = Math.max(0, subtotal - paid)

  function setLine(i: number, patch: Partial<Line>) {
    setLines(prev => prev.map((line, idx) => idx === i ? { ...line, ...patch } : line))
  }
  function addLine() { setLines(prev => [...prev, blankLine(settings.petletHourlyRate)]) }
  function removeLine(i: number) { setLines(prev => prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i)) }

  function payloadWithNumber(finalNumber: string) {
    return {
      recordType: 'invoice',
      workspaceId: 'petlet',
      workspace: 'petlet',
      contractorName: petletPersonalDetails.contractorName,
      petletContractorName: petletPersonalDetails.contractorName,
      abn: petletPersonalDetails.abn,
      petletAbn: petletPersonalDetails.abn,
      email: petletPersonalDetails.email,
      petletEmail: petletPersonalDetails.email,
      phone: petletPersonalDetails.phone,
      petletPhone: petletPersonalDetails.phone,
      accountName: petletPersonalDetails.accountName,
      petletAccountName: petletPersonalDetails.accountName,
      bsb: petletPersonalDetails.bsb,
      petletBsb: petletPersonalDetails.bsb,
      accountNumber: petletPersonalDetails.accountNumber,
      petletAccountNumber: petletPersonalDetails.accountNumber,
      invoiceNumber: finalNumber,
      invoiceDate,
      type,
      billTo: settings.petletBillToName || 'Demo Client Accounts',
      billToEmail: settings.petletBillToEmail || 'accounts@example.com',
      lines,
      subtotal,
      total: subtotal,
      gst: 0,
      gstText: 'No GST applies',
      status,
      amountPaid: paid,
      balanceOwing,
      paymentDate,
      paymentMethod,
      notes,
      updatedAtText: new Date().toISOString(),
      localId: loadedLocalId || finalNumber,
    }
  }

  function printInvoice() {
    const win = window.open('', '_blank')
    if (!win) return
    win.document.open()
    win.document.write(buildPetletInvoiceHtml(payloadWithNumber(invoiceNumber)))
    win.document.close()
  }

  async function save() {
    setSaving(true); setSaved(''); setError('')
    try {
      const prefix = normalizePrefix(settings.petletInvoicePrefix)
      const currentPeek = peekLocalPetletNumber(prefix)
      const hasManualNumber = invoiceNumber.trim() && invoiceNumber.trim() !== currentPeek
      const finalNumber = isEditing || hasManualNumber ? invoiceNumber.trim().toUpperCase() : nextLocalPetletNumber(prefix)
      setInvoiceNumber(finalNumber)
      const payload = payloadWithNumber(finalNumber)
      const localId = upsertLocalInvoice(payload)
      backupRecord('petletInvoices', finalNumber, payload)
      setLoadedLocalId(localId)

      setSaved(`${isEditing ? 'Updated' : 'Saved'} locally as ${finalNumber}. You can print/save PDF now.`)
      setSaving(false)

      if (user) {
        ;(async () => {
          try {
            const cloudPayload = { ...payload, localId, updatedAt: serverTimestamp(), ...(isEditing ? {} : { createdAt: serverTimestamp() }) }
            const result = await safeSetWorkspaceDoc(user.uid, 'petlet', 'invoices', finalNumber, cloudPayload, 2500)
            await safeSetUserDoc(user.uid, 'petletInvoices', finalNumber, { ...payload, localId, workspacePath: `users/${user.uid}/workspaces/petlet/invoices/${safeId(finalNumber)}` }, 2000)
            setSaved(result.timedOut ? `${isEditing ? 'Updated' : 'Saved'} locally as ${finalNumber}. cloud sync timed out, but your invoice is safe in this browser.` : `${isEditing ? 'Updated' : 'Saved'} locally and to Firebase as ${finalNumber}.`)
          } catch (cloudErr: any) {
            console.error('PetLet Firebase save failed, local copy kept', cloudErr)
            setSaved(`${isEditing ? 'Updated' : 'Saved'} locally as ${finalNumber}. cloud sync failed, but your invoice is safe in this browser.`)
          }
        })()
      }
    } catch (err: any) {
      console.error('PetLet invoice save failed', err)
      setError(err.message || 'Could not save. Use Print / Save PDF so you can still send the invoice.')
      setSaving(false)
    }
  }

  if (loadingInvoice) return <div className="mx-auto max-w-4xl"><div className="wj-card p-5 text-sm text-zinc-400">Loading PetLet invoice…</div></div>

  return <div className="mx-auto max-w-4xl space-y-5 pb-28">
    <div className="-mx-4 -mt-4 flex items-center justify-between bg-blue-600 px-4 py-4 text-white lg:rounded-2xl">
      <Link href="/petlet" className="text-3xl leading-none">‹</Link>
      <h1 className="text-2xl font-bold">{isEditing ? 'Edit PetLet Invoice' : 'PetLet Invoice'}</h1>
      <button type="button" onClick={save} disabled={saving} className="font-bold disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
    </div>

    {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
    {saved && <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-300">{saved}</div>}

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Invoice Details</h2>
      <div className="grid gap-4 md:grid-cols-4">
        <label><span className="wj-label">Invoice number</span><input className="wj-input" value={invoiceNumber} onChange={e=>setInvoiceNumber(e.target.value.toUpperCase())}/></label>
        <label><span className="wj-label">Invoice date</span><input className="wj-input" type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></label>
        <label><span className="wj-label">Type</span><select className="wj-input" value={type} onChange={e=>setType(e.target.value as any)}><option>Maintenance</option><option>Garden Maintenance</option></select></label>
        <label><span className="wj-label">Status</span><select className="wj-input" value={status} onChange={e=>setStatus(e.target.value as InvoiceStatus)}><option>Draft</option><option>Sent</option><option>Part Paid</option><option>Paid</option></select></label>
      </div>
    </section>

    <section className="wj-card bg-blue-500/10 p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Bill To</h2>
      <div className="rounded-2xl bg-black/20 p-4"><p className="font-bold">{settings.petletBillToName || 'Demo Client Accounts'}</p><p className="text-sm text-zinc-400">{settings.petletBillToEmail || 'accounts@example.com'}</p></div>
    </section>

    <section className="wj-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-black uppercase tracking-widest text-blue-400">Line Items</h2><button type="button" onClick={addLine} className="rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white">+ Add Line</button></div>
      <div className="space-y-4">
        {lines.map((l, i) => <div key={i} className="rounded-3xl bg-blue-500/10 p-4">
          <div className="grid gap-3 md:grid-cols-10">
            <label className="md:col-span-2"><span className="wj-label">Date</span><input className="wj-input" type="date" value={l.date} onChange={e=>setLine(i,{date:e.target.value})}/></label>
            <label className="md:col-span-1"><span className="wj-label">Property</span><input className="wj-input" value={l.property} onChange={e=>setLine(i,{property:e.target.value.toUpperCase()})} placeholder="36H"/></label>
            <label className="md:col-span-4"><span className="wj-label">Description</span><input className="wj-input" value={l.description} onChange={e=>setLine(i,{description:e.target.value})} placeholder="Labour — repair leaking bathroom tap"/></label>
            <label><span className="wj-label">Qty</span><input className="wj-input" type="number" step="0.1" value={l.qty} onChange={e=>setLine(i,{qty:e.target.value})}/></label>
            <label><span className="wj-label">Rate</span><input className="wj-input" type="number" step="0.01" value={l.rate} onChange={e=>setLine(i,{rate:e.target.value})}/></label>
            <div className="flex flex-col justify-end text-right"><span className="text-xs text-zinc-400">Amount</span><strong>{money(Number(l.qty||0)*Number(l.rate||0))}</strong></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap gap-4"><label className="flex items-center gap-2"><input type="checkbox" checked={l.receipt} onChange={e=>setLine(i,{receipt:e.target.checked})}/> Receipt attached</label><label className="flex items-center gap-2"><input type="checkbox" checked={l.approved} onChange={e=>setLine(i,{approved:e.target.checked})}/> Pre-approved</label></div>
            <button type="button" onClick={()=>removeLine(i)} className="text-red-300 disabled:opacity-40" disabled={lines.length <= 1}>Remove</button>
          </div>
        </div>)}
      </div>
    </section>

    <section className="wj-card border-blue-400/40 bg-blue-500/10 p-5">
      <div className="space-y-2 text-lg"><div className="flex justify-between"><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div className="flex justify-between"><span>GST</span><strong>No GST applies</strong></div><div className="flex justify-between"><span>Amount paid</span><strong>{money(paid)}</strong></div><div className="mt-3 flex justify-between border-t border-white/10 pt-3 text-2xl font-black text-blue-300"><span>Balance owing</span><span>{money(balanceOwing)}</span></div></div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <label><span className="wj-label">Amount paid</span><input className="wj-input" type="number" step="0.01" value={amountPaid} onChange={e=>setAmountPaid(e.target.value)}/></label>
        <label><span className="wj-label">Payment date</span><input className="wj-input" type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label>
        <label><span className="wj-label">Payment method</span><input className="wj-input" value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} placeholder="Bank transfer"/></label>
      </div>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Payment Details</h2>
      <div className="grid gap-3 md:grid-cols-3 text-sm"><p><span className="text-zinc-400">Account</span><br/><strong>{petletPersonalDetails.accountName}</strong></p><p><span className="text-zinc-400">BSB</span><br/><strong>{petletPersonalDetails.bsb}</strong></p><p><span className="text-zinc-400">Account #</span><br/><strong>{petletPersonalDetails.accountNumber}</strong></p></div>
      <Link href="/settings" className="mt-3 inline-block text-sm font-bold text-blue-300">PetLet invoices use your personal payment details</Link>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Private Notes</h2>
      <textarea className="wj-input min-h-28" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Approval notes, property reminders, receipt notes…" />
    </section>

    <div className="fixed inset-x-3 bottom-24 z-30 grid gap-2 rounded-3xl border border-white/10 bg-black/80 p-3 backdrop-blur-xl md:static md:grid-cols-2 md:bg-transparent md:p-0 md:border-0">
      <button type="button" onClick={save} disabled={saving} className="wj-btn-primary justify-center disabled:opacity-50">{saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Save Invoice'}</button>
      <button type="button" onClick={printInvoice} className="rounded-xl border border-blue-400/50 px-4 py-3 font-bold text-blue-200">Print / Save PDF</button>
    </div>
  </div>
}
