'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { collection, deleteDoc, doc, getDocs, orderBy, query } from 'firebase/firestore'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import { buildPetletInvoiceHtml } from '@/components/petlet/PetletInvoiceForm'

function money(n: number) { return `$${Number(n || 0).toFixed(2)}` }
const PETLET_LOCAL_KEY = 'the_accountant_petlet_invoices_v2'
const OLD_PETLET_LOCAL_KEY = 'the_accountant_petlet_invoices_v1'
function safePetletId(value: any) { return String(value || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_') }
function writeLocalInvoices(rows: any[]) { if (typeof window !== 'undefined') window.localStorage.setItem(PETLET_LOCAL_KEY, JSON.stringify(rows)) }
function readLocalInvoices(): any[] {
  if (typeof window === 'undefined') return []
  function read(key: string) { try { return JSON.parse(window.localStorage.getItem(key) || '[]') } catch { return [] } }
  const seen = new Set<string>()
  return [...read(PETLET_LOCAL_KEY), ...read(OLD_PETLET_LOCAL_KEY)].filter((row: any) => {
    const key = row.invoiceNumber || row.localId || row.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export default function PetletPage(){
  const user = useFirebaseUser()
  const [invoices, setInvoices] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true); setError('')
    const localRows = readLocalInvoices().map((x:any) => ({ id: x.localId || x.invoiceNumber, ...x, source: x.source || 'local' }))
    setInvoices(localRows)
    if (!user) { setLoading(false); return }
    try {
      let cloudRows: any[] = []
      // New proper folder: users/{uid}/workspaces/petlet/invoices
      try {
        const ref = collection(db, 'users', user.uid, 'workspaces', 'petlet', 'invoices')
        const snap = await getDocs(query(ref, orderBy('updatedAt', 'desc')))
        cloudRows = snap.docs.map(d => ({ id: d.id, ...d.data(), source: 'firebase' }))
      } catch (err) {
        console.warn('New PetLet folder failed, trying legacy flat folder', err)
      }
      // Legacy flat folder compatibility.
      try {
        const ref = collection(db, userCollectionPath(user.uid, 'petletInvoices'))
        const snap = await getDocs(ref)
        cloudRows = [...cloudRows, ...snap.docs.map(d => ({ id: d.id, ...d.data(), source: 'firebase' }))]
      } catch (err) {
        console.warn('Legacy PetLet folder failed', err)
      }
      const seen = new Set<string>()
      const merged = [...cloudRows, ...localRows].filter((x:any) => {
        const key = x.invoiceNumber || x.localId || x.id
        if (seen.has(key)) return false
        seen.add(key)
        return x.recordType === 'invoice' || x.invoiceNumber
      })
      setInvoices(merged)
    } catch (err: any) {
      console.error('PetLet invoice list failed', err)
      setError('Showing local invoices only. Firebase could not load: ' + (err.message || 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [user])

  function printInvoice(inv: any) {
    const win = window.open('', '_blank')
    if (!win) return
    win.document.open()
    win.document.write(buildPetletInvoiceHtml(inv))
    win.document.close()
  }

  async function deletePetletInvoice(inv: any) {
    const invoiceKey = inv.invoiceNumber || inv.localId || inv.id
    if (!invoiceKey || !confirm(`Delete PetLet invoice ${invoiceKey}? This cannot be undone.`)) return
    const key = String(invoiceKey)
    writeLocalInvoices(readLocalInvoices().filter((row: any) => String(row.invoiceNumber || row.localId || row.id) !== key))
    setInvoices(prev => prev.filter((row: any) => String(row.invoiceNumber || row.localId || row.id) !== key))
    if (!user) return
    await Promise.all([
      deleteDoc(doc(db, 'users', user.uid, 'workspaces', 'petlet', 'invoices', safePetletId(key))).catch(() => undefined),
      deleteDoc(doc(db, userCollectionPath(user.uid, 'petletInvoices'), safePetletId(key))).catch(() => undefined),
      deleteDoc(doc(db, userCollectionPath(user.uid, 'petletInvoices'), key)).catch(() => undefined),
    ])
  }

  const total = invoices.reduce((sum, inv) => sum + Number(inv.total || 0), 0)
  const outstanding = invoices.reduce((sum, inv) => sum + Number(inv.balanceOwing ?? Math.max(0, Number(inv.total || 0) - Number(inv.amountPaid || 0))), 0)

  return <div className="mx-auto max-w-4xl space-y-5">
    <div>
      <h1 className="text-3xl font-black">PetLet Folder</h1>
      <p className="mt-1 text-zinc-400">PetLet invoices, job records and contractor work in one folder.</p>
    </div>

    <div className="grid gap-3 md:grid-cols-3">
      <Link href="/petlet/invoice/new" className="block rounded-3xl bg-blue-600 p-6 text-white shadow-xl shadow-blue-950/30 md:col-span-2">
        <p className="text-sm font-black uppercase tracking-widest text-blue-100">Get paid ASAP</p>
        <h2 className="mt-2 text-2xl font-black">New PetLet Invoice</h2>
        <p className="mt-2 text-blue-100">Date / property / description / qty / rate / amount.</p>
      </Link>
      <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
        <p className="text-sm font-black uppercase tracking-widest text-zinc-400">PetLet Total</p>
        <p className="mt-2 text-3xl font-black text-blue-300">{money(total)}</p>
        <p className="mt-1 text-sm text-zinc-500">{invoices.length} invoice(s)</p>
        <p className="mt-2 text-sm font-bold text-amber-200">Outstanding: {money(outstanding)}</p>
      </div>
    </div>

    <div className="grid gap-3 md:grid-cols-3">
      <Link href="/petlet/jobs" className="block rounded-3xl border border-white/10 bg-white/5 p-5">
        <p className="text-sm font-black uppercase tracking-widest text-zinc-400">Jobs</p>
        <h2 className="mt-1 text-xl font-black">PetLet Jobs</h2>
        <p className="mt-2 text-sm text-zinc-400">Track property visits, maintenance work and job notes separately from main business jobs.</p>
      </Link>
      <Link href="/settings" className="block rounded-3xl border border-white/10 bg-white/5 p-5">
        <p className="text-sm font-black uppercase tracking-widest text-zinc-400">Setup</p>
        <h2 className="mt-1 text-xl font-black">Business & Bank Details</h2>
        <p className="mt-2 text-sm text-zinc-400">Edit business name, ABN, phone, email, BSB and account number.</p>
      </Link>
      <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
        <p className="text-sm font-black uppercase tracking-widest text-zinc-400">Private Notes</p>
        <p className="mt-2 text-sm text-zinc-400">Use the notes box inside each invoice for approval notes, property reminders or receipt details.</p>
      </div>
    </div>

    {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

    <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">Saved PetLet Invoices</h2>
          <p className="text-sm text-zinc-400">Saved locally first, then Firebase when available.</p>
        </div>
        <button onClick={load} className="rounded-xl border border-white/10 px-3 py-2 text-sm font-bold">Refresh</button>
      </div>
      {loading && <p className="mt-4 text-sm text-zinc-400">Loading…</p>}
      {!loading && invoices.length === 0 && <p className="mt-4 rounded-2xl bg-black/20 p-4 text-sm text-zinc-400">No saved PetLet invoices yet.</p>}
      <div className="mt-4 space-y-3">
        {invoices.map((inv:any) => <div key={inv.id || inv.invoiceNumber} className="rounded-2xl bg-black/20 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-black">{inv.invoiceNumber || 'PetLet Invoice'}</p>
              <p className="text-sm text-zinc-400">{inv.invoiceDate || ''} · {inv.type || 'Maintenance'}</p>
              <p className="text-xs text-zinc-500">{inv.lines?.length || 0} line item(s) · {inv.source === 'local' ? 'local backup' : 'firebase'}</p>
              <p className="mt-1 text-xs font-bold text-blue-200">Status: {inv.status || 'Draft'} · Paid: {money(inv.amountPaid || 0)} · Owing: {money(inv.balanceOwing ?? Math.max(0, Number(inv.total || 0) - Number(inv.amountPaid || 0)))}</p>
            </div>
            <div className="text-right">
              <p className="text-xl font-black text-blue-300">{money(inv.total)}</p>
              <p className="text-xs text-zinc-500">No GST applies</p>
              <div className="mt-2 flex flex-wrap justify-end gap-2"><Link href={`/petlet/invoice/${encodeURIComponent(inv.invoiceNumber || inv.id)}`} className="rounded-lg border border-white/10 px-3 py-1 text-xs font-bold text-white">Edit</Link><button onClick={() => printInvoice(inv)} className="rounded-lg border border-blue-400/40 px-3 py-1 text-xs font-bold text-blue-200">Print PDF</button><button onClick={() => deletePetletInvoice(inv)} className="rounded-lg border border-red-400/40 px-3 py-1 text-xs font-bold text-red-200">Delete</button></div>
            </div>
          </div>
        </div>)}
      </div>
    </section>
  </div>
}
