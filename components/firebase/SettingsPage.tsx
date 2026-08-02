'use client'

import { useEffect, useState } from 'react'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser } from '@/lib/firebase/hooks'
import {
  defaultBusinessSettings as defaults,
  normalizeBusinessSettings,
  readLocalBusinessSettings,
  writeLocalBusinessSettings,
} from '@/lib/businessSettings'

function timeout<T>(promise: Promise<T>, ms = 3500) {
  return Promise.race([promise, new Promise(resolve => window.setTimeout(() => resolve('timeout'), ms))])
}

export default function SettingsPage() {
  const user = useFirebaseUser()
  const [values, setValues] = useState<any>(defaults)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const local = readLocalBusinessSettings()
      if (local) setValues((v: any) => normalizeBusinessSettings({ ...v, ...local }))
      if (!user) return
      try {
        const snap = await getDoc(doc(db, userCollectionPath(user.uid, 'settings'), 'business'))
        if (snap.exists()) setValues((v: any) => normalizeBusinessSettings({ ...v, ...snap.data() }))
      } catch (err) {
        console.error('Settings load failed', err)
      }
    }
    load()
  }, [user])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setSaved(''); setError('')
    try {
      const normalized = normalizeBusinessSettings(values)
      setValues(normalized)
      writeLocalBusinessSettings(normalized)
      setSaved('Settings saved locally. New quotes and invoices will use these defaults.')
      setSaving(false)
      if (user) {
        ;(async () => {
          try {
            const result = await timeout(setDoc(doc(db, userCollectionPath(user.uid, 'settings'), 'business'), { ...normalized, updatedAt: serverTimestamp() }, { merge: true }), 2500)
            setSaved(result === 'timeout' ? 'Settings saved locally. cloud sync timed out, but local settings are ready.' : 'Settings saved locally and to Firebase.')
          } catch (cloudErr: any) {
            console.error('Settings Firebase save failed, local copy kept', cloudErr)
            setSaved('Settings saved locally. cloud sync failed, but local settings are ready.')
          }
        })()
      }
    } catch (err: any) {
      console.error('Settings save failed', err)
      setError(err.message || 'Could not save settings.')
      setSaving(false)
    }
  }

  const field = (name: string, label: string, type = 'text', placeholder = '') => (
    <label>
      <span className="wj-label">{label}</span>
      <input className="wj-input" type={type} placeholder={placeholder} value={values[name] ?? ''} onChange={e => setValues((v:any)=>({...v,[name]: type==='number' ? Number(e.target.value) : e.target.value}))} />
    </label>
  )

  const textField = (name: string, label: string, help?: string) => (
    <label className="block">
      <span className="wj-label">{label}</span>
      <textarea className="wj-input min-h-28" value={values[name] ?? ''} onChange={e=>setValues((v:any)=>({...v,[name]:e.target.value}))} />
      {help && <span className="mt-1 block text-xs text-zinc-500">{help}</span>}
    </label>
  )

  return <form onSubmit={save} className="mx-auto max-w-4xl space-y-5">
    <div>
      <h1 className="text-3xl font-black">Settings</h1>
      <p className="text-wj-muted">Business details, bank details, rates, tax defaults and separate quote/invoice wording.</p>
    </div>

    {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
    {saved && <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-300">{saved}</div>}

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Business Details</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {field('businessName','Business name shown on quotes/invoices','text','Leave blank to show no business name')}
        {field('abn','ABN')}
        {field('licenceNumber','Licence / contractor number','text','Optional')}
        {field('phone','Phone')}
        {field('email','Email','email')}
        <label className="md:col-span-2"><span className="wj-label">Business address</span><input className="wj-input" value={values.address ?? ''} onChange={e=>setValues((v:any)=>({...v,address:e.target.value}))} /></label>
      </div>
      <p className="mt-3 text-xs text-zinc-500">When the business name is blank, printed quotes and invoices do not show the The Accountant name. ABN, licence, phone, email and address print underneath the business name when entered.</p>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Bank Details for Invoices</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {field('accountName','Account name')}
        {field('bsb','BSB','text','062-000')}
        {field('accountNumber','Account number','text','1234 5678')}
      </div>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">PetLet Settings</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {field('petletBillToName','Bill to name')}
        {field('petletBillToEmail','Bill to email','email')}
        {field('petletInvoicePrefix','Invoice prefix')}
        {field('petletHourlyRate','PetLet hourly rate','number')}
      </div>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Rates & Tax</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {field('hourlyRate','Default hourly rate','number')}
        {field('taxSetAsidePercent','Tax set-aside %','number')}
        {field('atoKmRate','ATO KM rate','number')}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!values.gstRegistered} onChange={e=>setValues((v:any)=>({...v,gstRegistered:e.target.checked}))}/> GST registered</label>
      </div>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Invoice Wording</h2>
      <div className="space-y-4">
        {textField('invoiceDefaultPaymentDetails', 'Invoice payment details / terms', 'Example text shows until the user edits it. This is copied into new invoices only.')}
        {textField('invoiceDefaultNotes', 'Invoice notes', 'Copied into new invoices only. Users can still change it per invoice.')}
      </div>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Quote Wording</h2>
      <div className="space-y-4">
        {textField('quoteDefaultTerms', 'Quote terms & conditions', 'Copied into new quotes only.')}
        {textField('quoteDefaultDisclaimer', 'Quote disclaimer', 'Copied into new quotes only.')}
        {textField('quoteDefaultAdditionalNotes', 'Quote additional notes', 'Copied into new quotes only.')}
      </div>
      <p className="mt-3 text-xs text-zinc-500">Quotes and invoices now use separate saved wording. Existing older settings are migrated automatically when loaded.</p>
    </section>

    <section className="wj-card p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-blue-400">Email PDF Setup</h2>
      <p className="text-sm text-zinc-400">The Email PDF buttons use a secure server-side SMTP connection. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in Vercel environment variables before expecting the app to send emails automatically. Until then the button will tell you email is not configured.</p>
    </section>

    <button disabled={saving} className="wj-btn-primary disabled:opacity-50">{saving ? 'Saving…' : 'Save settings'}</button>
  </form>
}
