'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { Archive, Car, Download, FileCheck2, FileText, Lock, Plus, Receipt, ShieldCheck, Trash2, Unlock, WalletCards } from 'lucide-react'
import { db, storage, userCollectionPath } from '@/lib/firebase/client'
import { useFirebaseUser, useUserCollection } from '@/lib/firebase/hooks'
import { financialYearForDate, financialYearOptions, financialYearRange, TAX_DEDUCTION_CATEGORIES, TAX_EVIDENCE_TYPES, TAX_INCOME_CATEGORIES } from '@/lib/tax'
import { formatCurrency, isInDateRange } from '@/lib/finance'
import { useWorkspace } from '@/lib/WorkspaceContext'

const tabs = ['Overview', 'Income', 'Deductions', 'Evidence', 'Logbook', 'Assets', 'Checklist'] as const
type Tab = typeof tabs[number]

function amount(v: any) { return Number(v || 0) }
function dateOf(r: any) { return String(r.date || r.paymentDate || r.invoiceDate || r.datePurchased || '').slice(0, 10) }
function inFY(r: any, start: string, end: string) { return isInDateRange(dateOf(r), start, end) }
function businessClaim(r: any, field = 'amount') { return amount(r[field]) * Math.min(100, Math.max(0, amount(r.businessUsePercent ?? 100))) / 100 }

export default function TaxCentrePage() {
  const user = useFirebaseUser()
  const { wsId, workspace } = useWorkspace()
  const businessId = wsId
  const [fy, setFy] = useState(financialYearForDate())
  const [tab, setTab] = useState<Tab>('Overview')
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const range = financialYearRange(fy)

  const taxYears = useUserCollection<any>('taxYears')
  const taxIncome = useUserCollection<any>('taxIncome')
  const taxDeductions = useUserCollection<any>('taxDeductions')
  const taxEvidence = useUserCollection<any>('taxEvidence')
  const logbook = useUserCollection<any>('taxLogbook')
  const assets = useUserCollection<any>('taxAssets')
  const invoices = useUserCollection<any>('invoices')
  const petletInvoices = useUserCollection<any>('petletInvoices')
  const payments = useUserCollection<any>('invoicePayments')
  const expenses = useUserCollection<any>('expenses')
  const materials = useUserCollection<any>('materials')
  const tools = useUserCollection<any>('toolEntries')
  const travel = useUserCollection<any>('travelLogs')
  const vehicle = useUserCollection<any>('vehicleEntries')
  const taxVehicles = useUserCollection<any>('taxVehicles')
  const vehicleCosts = useUserCollection<any>('taxVehicleExpenses')

  const yearRecord = taxYears.data.find(y => y.id === `${businessId}-${fy}` || (y.id === fy && businessId === 'my-business'))
  const locked = Boolean(yearRecord?.locked)

  const belongs = (r:any) => !r.deletedAt && ((r.businessId || r.workspaceId || 'my-business') === businessId)
  const manualIncome = taxIncome.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end)))
  const paidInvoiceIds = new Set(payments.data.map(p => p.invoiceId).filter(Boolean))
  const invoiceIncome = [...invoices.data, ...petletInvoices.data]
    .filter(r => belongs(r) && inFY(r, range.start, range.end))
    .filter(r => !paidInvoiceIds.has(r.id) && (String(r.status || '').toUpperCase() === 'PAID' || amount(r.amountPaid) > 0))
    .map(r => ({ id: `invoice-${r.id}`, date: dateOf(r), category: r.workspaceId === 'petlet' ? 'PetLet / subcontracting' : 'Business invoices', payer: r.customerName || r.clientName || 'Customer', description: r.invoiceNumber || 'Paid invoice', amount: amount(r.amountPaid || r.total), source: 'Linked invoice' }))
  const paymentIncome = payments.data.filter(r => belongs(r) && inFY(r, range.start, range.end)).map(r => ({ id: `payment-${r.id}`, date: dateOf(r), category: r.workspaceId === 'petlet' ? 'PetLet / subcontracting' : 'Business invoices', payer: r.customerName || 'Customer', description: r.invoiceNumber || 'Invoice payment', amount: amount(r.amount), source: 'Linked payment' }))
  const incomeRows = [...manualIncome, ...paymentIncome, ...invoiceIncome].sort((a,b) => dateOf(b).localeCompare(dateOf(a)))

  const manualDeductions = taxDeductions.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end)))
  const linkedDeductions = [
    ...expenses.data.filter(r => belongs(r) && inFY(r, range.start, range.end)).map(r => ({ id:`expense-${r.id}`, date:dateOf(r), category:r.category || 'Other deduction', supplier:r.supplier || '', description:r.description || 'Expense', amount:amount(r.amount), businessUsePercent:r.businessUsePercent ?? 100, receiptUrl:r.receiptUrl, source:'Existing expense' })),
    ...materials.data.filter(r => belongs(r) && inFY(r, range.start, range.end)).map(r => ({ id:`material-${r.id}`, date:dateOf(r), category:'Materials used on jobs', supplier:r.supplier || '', description:r.description || r.name || 'Materials', amount:amount(r.totalCost ?? r.cost), businessUsePercent:100, receiptUrl:r.receiptUrl, source:'Existing material' })),
    ...tools.data.filter(r => belongs(r) && inFY(r, range.start, range.end)).map(r => ({ id:`tool-${r.id}`, date:dateOf(r), category:r.atoCategory || 'Tools & equipment', supplier:r.supplier || '', description:r.name || 'Tool / equipment', amount:amount(r.cost), businessUsePercent:r.businessUsePercent ?? 100, receiptUrl:r.receiptUrl, claimMethod:r.claimMethod, source:'Existing tool' })),
    ...vehicleCosts.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end))).map(r => ({ id:`vehiclecost-${r.id}`, date:dateOf(r), category:'Vehicle / fuel / rego / servicing', supplier:r.supplier || '', description:`${r.category || 'Vehicle cost'} — ${r.vehicle || ''}`, amount:amount(r.amount), businessUsePercent:r.businessUsePercent ?? 100, receiptUrl:r.receiptUrl, source:'Vehicle expense register' })),
  ]
  const deductionRows = [...manualDeductions, ...linkedDeductions].sort((a,b) => dateOf(b).localeCompare(dateOf(a)))

  const tripRows = [...logbook.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end))), ...travel.data.filter(r => belongs(r) && inFY(r, range.start, range.end)), ...vehicle.data.filter(r => belongs(r) && inFY(r, range.start, range.end))]
  const vehicleExpenseRows = vehicleCosts.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end)))
  const vehicleRows = taxVehicles.data.filter(r => belongs(r))
  const totalIncome = incomeRows.filter(r => r.category !== 'Owner contribution (not income)').reduce((a,r) => a + amount(r.amount), 0)
  const totalDeductions = deductionRows.filter(r => r.category !== 'Private / non-deductible').reduce((a,r) => a + businessClaim(r), 0)
  const missingProof = deductionRows.filter(r => !r.receiptUrl && !r.receiptAttached).length
  const businessKm = tripRows.filter(r => String(r.tripType || r.type || 'Business').toLowerCase() === 'business').reduce((a,r) => a + Math.max(0, amount(r.distanceKm ?? r.kilometres)), 0)
  const evidenceRows = taxEvidence.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end)))
  const assetRows = assets.data.filter(r => belongs(r) && (r.financialYear === fy || inFY(r, range.start, range.end)))

  const categoryTotals = useMemo(() => deductionRows.reduce((acc:any,r:any) => { const k=r.category || 'Other deduction'; acc[k]=(acc[k]||0)+businessClaim(r); return acc }, {}), [deductionRows])

  async function addRecord(collectionName: string, payload: any) {
    if (!user || locked) return
    await addDoc(collection(db, userCollectionPath(user.uid, collectionName)), { ...payload, businessId, financialYear: fy, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    setNotice('Saved safely to Firebase.')
  }

  async function removeRecord(collectionName: string, id: string) {
    if (!user || locked || id.includes('-')) return
    if (!window.confirm('Move this record out of the Tax Centre?')) return
    await updateDoc(doc(db, userCollectionPath(user.uid, collectionName), id), { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() })
    setNotice('Moved to recovery archive. It has not been permanently deleted.')
  }

  async function toggleLock() {
    if (!user) return
    await setDoc(doc(db, userCollectionPath(user.uid, 'taxYears'), `${businessId}-${fy}`), { businessId, financialYear: fy, locked: !locked, lockedAt: !locked ? serverTimestamp() : null, updatedAt: serverTimestamp() }, { merge: true })
  }

  function exportBackup() {
    const payload = { version:2, business:{id:businessId,name:workspace.label}, exportedAt:new Date().toISOString(), financialYear:fy, summary:{ totalIncome,totalDeductions,estimatedProfit:totalIncome-totalDeductions,businessKm,missingProof }, income:incomeRows, deductions:deductionRows, evidence:evidenceRows, logbook:tripRows, assets:assetRows, vehicles:vehicleRows, vehicleExpenses:vehicleExpenseRows, categoryTotals }
    const blob = new Blob([JSON.stringify(payload,null,2)], { type:'application/json' })
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`tax-centre-${fy}-backup.json`; a.click(); URL.revokeObjectURL(a.href)
  }

  async function uploadEvidence(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!user || locked) return
    const fd=new FormData(e.currentTarget); const file=fd.get('file') as File
    setUploading(true)
    try {
      let fileUrl=''; let fileName=''
      if (file?.size) { fileName=file.name; const path=`users/${user.uid}/tax/${fy}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`; const snap=await uploadBytes(ref(storage,path),file); fileUrl=await getDownloadURL(snap.ref) }
      await addRecord('taxEvidence',{ date:String(fd.get('date')), type:String(fd.get('type')), title:String(fd.get('title')), notes:String(fd.get('notes')), relatedRecordId:String(fd.get('relatedRecordId')||''), relatedRecordType:String(fd.get('relatedRecordType')||''), fileUrl,fileName })
      e.currentTarget.reset()
    } finally { setUploading(false) }
  }

  return <div className="space-y-6">
    <header className="wj-panel p-5 sm:p-7 print:hidden">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="wj-badge border-emerald-400/20 bg-emerald-400/10 text-emerald-200">Protected July–June records</p><h1 className="mt-3 text-3xl font-black">{workspace.label} — Tax Year Centre</h1><p className="mt-1 text-sm font-semibold text-amber-200">Records are isolated to this business: {businessId}</p><p className="mt-2 max-w-3xl text-sm text-zinc-400">Invoices, expenses, receipts, assets and vehicle records stay linked to their financial year. Existing app records are included automatically.</p></div>
        <div className="flex flex-wrap gap-2"><select className="wj-input w-auto" value={fy} onChange={e=>setFy(e.target.value)}>{financialYearOptions(10).map(y=><option key={y}>{y}</option>)}</select><button className="wj-btn-secondary" onClick={exportBackup}><Download className="h-4 w-4"/> Backup</button><button className={locked?'wj-btn-secondary':'wj-btn-primary'} onClick={toggleLock}>{locked?<><Unlock className="h-4 w-4"/>Unlock year</>:<><Lock className="h-4 w-4"/>Finalise & lock</>}</button></div>
      </div>
      {locked && <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">FY {fy} is locked. Records can be viewed and exported, but not changed until you unlock it.</div>}
      {notice && <div className="mt-4 rounded-xl border border-green-400/30 bg-green-400/10 p-3 text-sm text-green-200">{notice}</div>}
    </header>

    <nav className="flex gap-2 overflow-x-auto pb-1 print:hidden">{tabs.map(t=><button key={t} onClick={()=>setTab(t)} className={tab===t?'wj-btn-primary whitespace-nowrap':'wj-btn-secondary whitespace-nowrap'}>{t}</button>)}</nav>

    {tab==='Overview' && <Overview totalIncome={totalIncome} totalDeductions={totalDeductions} missingProof={missingProof} businessKm={businessKm} evidenceCount={evidenceRows.length} assetCount={assetRows.length} categoryTotals={categoryTotals} fy={fy}/>} 
    {tab==='Income' && <IncomeTab rows={incomeRows} locked={locked} addRecord={addRecord} removeRecord={removeRecord}/>} 
    {tab==='Deductions' && <DeductionsTab rows={deductionRows} locked={locked} addRecord={addRecord} removeRecord={removeRecord}/>} 
    {tab==='Evidence' && <EvidenceTab rows={evidenceRows} locked={locked} uploadEvidence={uploadEvidence} uploading={uploading} removeRecord={removeRecord}/>} 
    {tab==='Logbook' && <LogbookTab rows={tripRows} vehicles={vehicleRows} costs={vehicleExpenseRows} locked={locked} addRecord={addRecord} removeRecord={removeRecord}/>} 
    {tab==='Assets' && <AssetsTab rows={assetRows} locked={locked} addRecord={addRecord} removeRecord={removeRecord}/>} 
    {tab==='Checklist' && <Checklist fy={fy} income={totalIncome} deductions={totalDeductions} missingProof={missingProof} km={businessKm} evidence={evidenceRows.length}/>} 
  </div>
}

function Overview(p:any){return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat title="Income recorded" value={formatCurrency(p.totalIncome)} icon={WalletCards}/><Stat title="Possible deductions" value={formatCurrency(p.totalDeductions)} icon={Receipt}/><Stat title="Estimated profit" value={formatCurrency(p.totalIncome-p.totalDeductions)} icon={FileText}/><Stat title="Missing evidence" value={String(p.missingProof)} icon={ShieldCheck}/><Stat title="Business kilometres" value={`${p.businessKm.toFixed(1)} km`} icon={Car}/><Stat title="Evidence files" value={String(p.evidenceCount)} icon={FileCheck2}/><Stat title="Assets recorded" value={String(p.assetCount)} icon={Archive}/></div><section className="wj-card p-5"><h2 className="text-lg font-bold">Deduction categories</h2><div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">{Object.keys(p.categoryTotals).length===0&&<p className="text-sm text-zinc-500">No deductions recorded yet.</p>}{Object.entries(p.categoryTotals).sort((a:any,b:any)=>b[1]-a[1]).map(([k,v]:any)=><div key={k} className="rounded-xl border border-white/10 p-3"><span className="text-sm text-zinc-400">{k}</span><p className="font-bold">{formatCurrency(v)}</p></div>)}</div></section></div>}
function Stat({title,value,icon:Icon}:any){return <div className="wj-card p-4"><div className="flex justify-between"><div><p className="text-sm text-zinc-400">{title}</p><p className="mt-2 text-2xl font-black">{value}</p></div><Icon className="h-5 w-5 text-amber-300"/></div></div>}

function FormBox({title,children}:any){return <details className="wj-card p-4 print:hidden"><summary className="cursor-pointer list-none font-bold"><span className="inline-flex items-center gap-2"><Plus className="h-4 w-4"/>{title}</span></summary><div className="mt-4">{children}</div></details>}
const input='wj-input'
function IncomeTab({rows,locked,addRecord,removeRecord}:any){return <div className="space-y-4">{!locked&&<FormBox title="Add income record"><form className="grid gap-3 md:grid-cols-2" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addRecord('taxIncome',Object.fromEntries(f));e.currentTarget.reset()}}><input className={input} name="date" type="date" required/><select className={input} name="category" required>{TAX_INCOME_CATEGORIES.map(x=><option key={x}>{x}</option>)}</select><input className={input} name="payer" placeholder="Customer, employer or payer"/><input className={input} name="amount" type="number" step="0.01" placeholder="Amount" required/><input className={input} name="paymentMethod" placeholder="Bank transfer, cash, card..."/><input className={input} name="reference" placeholder="Invoice / statement reference"/><textarea className={`${input} md:col-span-2`} name="description" placeholder="Description and notes"/><button className="wj-btn-primary md:col-span-2">Save income</button></form></FormBox>}<Table headers={['Date','Category','Payer','Description','Amount','Source','']} rows={rows.map((r:any)=>[dateOf(r),r.category,r.payer||'—',r.description||r.reference||'—',formatCurrency(r.amount),r.source||'Manual',!locked&&!String(r.id).includes('-')?<button onClick={()=>removeRecord('taxIncome',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>}
function DeductionsTab({rows,locked,addRecord,removeRecord}:any){return <div className="space-y-4">{!locked&&<FormBox title="Add deduction or expense"><form className="grid gap-3 md:grid-cols-2" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addRecord('taxDeductions',Object.fromEntries(f));e.currentTarget.reset()}}><input className={input} name="date" type="date" required/><select className={input} name="category" required>{TAX_DEDUCTION_CATEGORIES.map(x=><option key={x}>{x}</option>)}</select><input className={input} name="supplier" placeholder="Supplier"/><input className={input} name="amount" type="number" step="0.01" placeholder="Full amount" required/><input className={input} name="businessUsePercent" type="number" min="0" max="100" defaultValue="100" placeholder="Business use %"/><select className={input} name="claimStatus"><option>Likely business deduction</option><option>Partly business use</option><option>Needs review</option><option>Asset — depreciation may apply</option><option>Private / non-deductible</option></select><textarea className={`${input} md:col-span-2`} name="description" placeholder="What was it and how was it used for work?" required/><label className="flex items-center gap-2"><input type="checkbox" name="receiptAttached" value="true"/> Receipt/evidence is attached elsewhere</label><button className="wj-btn-primary md:col-span-2">Save deduction</button></form></FormBox>}<Table headers={['Date','Category','Supplier / item','Cost','Business use','Possible claim','Proof','']} rows={rows.map((r:any)=>[dateOf(r),r.category,<div key="d"><b>{r.supplier||'—'}</b><br/><span className="text-xs text-zinc-500">{r.description}</span></div>,formatCurrency(r.amount),`${r.businessUsePercent??100}%`,formatCurrency(businessClaim(r)),r.receiptUrl?<a className="text-blue-300 underline" href={r.receiptUrl} target="_blank">Open</a>:r.receiptAttached?'Marked':'Missing',!locked&&!String(r.id).includes('-')?<button onClick={()=>removeRecord('taxDeductions',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>}
function EvidenceTab({rows,locked,uploadEvidence,uploading,removeRecord}:any){return <div className="space-y-4">{!locked&&<FormBox title="Photograph or upload receipt / evidence"><form className="grid gap-3 md:grid-cols-2" onSubmit={uploadEvidence}><input className={input} name="date" type="date" required/><select className={input} name="type">{TAX_EVIDENCE_TYPES.map(x=><option key={x}>{x}</option>)}</select><input className={input} name="title" placeholder="Supplier or document title" required/><input className={input} name="file" type="file" accept="image/*,.pdf" capture="environment" required/><select className={input} name="relatedRecordType"><option value="">General evidence</option><option>Deduction</option><option>Income</option><option>Vehicle expense</option><option>Vehicle logbook</option><option>Asset</option></select><input className={input} name="relatedRecordId" placeholder="Related record ID or invoice number (optional)"/><textarea className={`${input} md:col-span-2`} name="notes" placeholder="What this proves and why it relates to the business"/><button disabled={uploading} className="wj-btn-primary md:col-span-2">{uploading?'Uploading safely…':'Save evidence'}</button></form></FormBox>}<Table headers={['Date','Type','Title','Linked to','File','Notes','']} rows={rows.map((r:any)=>[dateOf(r),r.type,r.title,r.relatedRecordType?`${r.relatedRecordType}: ${r.relatedRecordId||'not specified'}`:'General',r.fileUrl?<a className="text-blue-300 underline" href={r.fileUrl} target="_blank">{r.fileName||'Open'}</a>:'No file',r.notes||'—',!locked?<button onClick={()=>removeRecord('taxEvidence',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>}

function LogbookTab({rows,vehicles,costs,locked,addRecord,removeRecord}:any){return <div className="space-y-5">
{!locked&&<div className="grid gap-4 lg:grid-cols-2"><FormBox title="Register a vehicle"><form className="grid gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addRecord('taxVehicles',Object.fromEntries(f));e.currentTarget.reset()}}><input className={input} name="vehicleName" placeholder="Vehicle name" required/><input className={input} name="registration" placeholder="Registration" required/><input className={input} name="purchaseDate" type="date"/><input className={input} name="purchaseCost" type="number" step="0.01" placeholder="Purchase cost"/><input className={input} name="openingOdometer" type="number" step="0.1" placeholder="Opening odometer"/><select className={input} name="claimMethod"><option>Logbook method</option><option>Cents per kilometre</option><option>Needs accountant review</option></select><button className="wj-btn-primary">Save vehicle</button></form></FormBox>
<FormBox title="Add vehicle running cost"><form className="grid gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addRecord('taxVehicleExpenses',Object.fromEntries(f));e.currentTarget.reset()}}><input className={input} name="date" type="date" required/><select className={input} name="vehicle"><option value="">Select vehicle</option>{vehicles.map((v:any)=><option key={v.id}>{v.vehicleName} — {v.registration}</option>)}</select><select className={input} name="category"><option>Fuel</option><option>Registration</option><option>Insurance</option><option>Servicing</option><option>Repairs</option><option>Tyres</option><option>Lease / finance interest</option><option>Parking</option><option>Tolls</option><option>Cleaning</option><option>Other vehicle cost</option></select><input className={input} name="supplier" placeholder="Supplier"/><input className={input} name="amount" type="number" step="0.01" placeholder="Amount" required/><input className={input} name="businessUsePercent" type="number" min="0" max="100" defaultValue="100"/><input className={input} name="receiptUrl" placeholder="Receipt URL (or upload in Evidence)"/><textarea className={input} name="notes" placeholder="Notes"/><button className="wj-btn-primary">Save vehicle cost</button></form></FormBox></div>}
{!locked&&<FormBox title="Add logbook trip"><form className="grid gap-3 md:grid-cols-2" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const o:any=Object.fromEntries(f);const start=amount(o.odometerStart),end=amount(o.odometerEnd);if(end<start){alert('End odometer cannot be lower than start odometer.');return}await addRecord('taxLogbook',{...o,distanceKm:end-start});e.currentTarget.reset()}}><input className={input} name="date" type="date" required/><select className={input} name="vehicle" required><option value="">Select vehicle</option>{vehicles.map((v:any)=><option key={v.id}>{v.vehicleName} — {v.registration}</option>)}</select><input className={input} name="fromLocation" placeholder="From"/><input className={input} name="toLocation" placeholder="To"/><input className={input} name="odometerStart" type="number" step="0.1" placeholder="Start odometer" required/><input className={input} name="odometerEnd" type="number" step="0.1" placeholder="End odometer" required/><input className={input} name="purpose" placeholder="Customer, job and business purpose" required/><select className={input} name="tripType"><option>Business</option><option>Private</option></select><button className="wj-btn-primary md:col-span-2">Save trip</button></form></FormBox>}
<div><h3 className="mb-2 font-bold">Trips</h3><Table headers={['Date','Vehicle','Trip','Purpose','KM','Type','']} rows={rows.map((r:any)=>[dateOf(r),r.vehicle||r.vehicleName||'Vehicle',`${r.fromLocation||''} → ${r.toLocation||''}`,r.purpose||r.tripPurpose||'—',Math.max(0,amount(r.distanceKm??r.kilometres)).toFixed(1),r.tripType||'Business',!locked&&r.financialYear?<button onClick={()=>removeRecord('taxLogbook',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>
<div><h3 className="mb-2 font-bold">Vehicle running costs</h3><Table headers={['Date','Vehicle','Type','Supplier','Amount','Business use','Receipt','']} rows={costs.map((r:any)=>[dateOf(r),r.vehicle||'—',r.category,r.supplier||'—',formatCurrency(r.amount),`${r.businessUsePercent??100}%`,r.receiptUrl?<a className="text-blue-300 underline" href={r.receiptUrl} target="_blank">Open</a>:'Upload in Evidence',!locked?<button onClick={()=>removeRecord('taxVehicleExpenses',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>
</div>}

function AssetsTab({rows,locked,addRecord,removeRecord}:any){return <div className="space-y-4">{!locked&&<FormBox title="Add tool or depreciating asset"><form className="grid gap-3 md:grid-cols-2" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addRecord('taxAssets',Object.fromEntries(f));e.currentTarget.reset()}}><input className={input} name="date" type="date" required/><input className={input} name="name" placeholder="Asset / tool name" required/><input className={input} name="supplier" placeholder="Supplier"/><input className={input} name="cost" type="number" step="0.01" placeholder="Purchase cost" required/><input className={input} name="businessUsePercent" type="number" defaultValue="100"/><input className={input} name="serialNumber" placeholder="Serial number"/><select className={input} name="taxTreatment"><option>Needs review</option><option>Immediate deduction</option><option>Depreciating asset</option></select><input className={input} name="disposalDate" type="date"/><textarea className={`${input} md:col-span-2`} name="notes" placeholder="Use, warranty, disposal or accountant notes"/><button className="wj-btn-primary md:col-span-2">Save asset</button></form></FormBox>}<Table headers={['Purchased','Asset','Supplier','Cost','Business use','Treatment','Serial','']} rows={rows.map((r:any)=>[dateOf(r),r.name,r.supplier||'—',formatCurrency(r.cost),`${r.businessUsePercent??100}%`,r.taxTreatment||'Needs review',r.serialNumber||'—',!locked?<button onClick={()=>removeRecord('taxAssets',r.id)}><Trash2 className="h-4 w-4 text-red-300"/></button>:''])}/></div>}
function Checklist({fy,income,deductions,missingProof,km,evidence}:any){const checks=[['Income reviewed',income>0,`${formatCurrency(income)} recorded`],['Deductions reviewed',deductions>0,`${formatCurrency(deductions)} possible claims`],['Receipts and evidence checked',missingProof===0,missingProof?`${missingProof} records still missing proof`:'No missing proof flagged'],['Vehicle records checked',km>0,`${km.toFixed(1)} business km recorded`],['Supporting files stored',evidence>0,`${evidence} files in evidence vault`],['Backup downloaded',false,'Use the Backup button before lodging'],['Tax agent / final eligibility review',false,'Have uncertain and depreciating items checked']];return <section className="wj-card p-5"><h2 className="text-xl font-bold">FY {fy} tax-time checklist</h2><div className="mt-4 space-y-2">{checks.map(([name,done,note]:any)=><div key={name} className="flex gap-3 rounded-xl border border-white/10 p-4"><div className={`mt-0.5 h-5 w-5 rounded-full border ${done?'border-green-400 bg-green-400/30':'border-zinc-600'}`}/><div><p className="font-semibold">{name}</p><p className="text-sm text-zinc-400">{note}</p></div></div>)}</div><p className="mt-4 text-xs text-zinc-500">The app organises records and possible claims. Final deductibility and tax treatment should be confirmed when lodging your return.</p></section>}
function Table({headers,rows}:any){return <div className="wj-card overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-white/[0.04] text-xs uppercase text-zinc-400"><tr>{headers.map((h:string,i:number)=><th key={i} className="p-3 text-left">{h}</th>)}</tr></thead><tbody>{rows.length===0&&<tr><td colSpan={headers.length} className="p-6 text-center text-zinc-500">No records for this financial year.</td></tr>}{rows.map((r:any[],i:number)=><tr key={i} className="border-t border-white/10">{r.map((c:any,j:number)=><td key={j} className="p-3 align-top">{c}</td>)}</tr>)}</tbody></table></div>}
