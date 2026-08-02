'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { Building2, Wrench, ArrowRight, CheckCircle2, Plus, Laptop, X } from 'lucide-react'
import { useWorkspace } from '@/lib/WorkspaceContext'
import { WORKSPACES, getWorkspace } from '@/lib/workspaces'
import { useFirebaseUser, useUserCollection } from '@/lib/firebase/hooks'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { cn } from '@/lib/utils'

const builtIns = [
  { id:'my-business', icon:Wrench, description:'Clients, jobs, quotes, invoices and tax records for Demo Property Services.', href:'/dashboard', gradient:'from-red-600/20 to-amber-500/10', border:'border-amber-400/20', activeBorder:'border-amber-400/60', iconBg:'from-red-600 to-amber-500' },
  { id:'petlet', icon:Building2, description:'PetLet work orders, invoices, income, expenses and evidence kept fully separate.', href:'/dashboard', gradient:'from-blue-600/20 to-cyan-500/10', border:'border-cyan-400/20', activeBorder:'border-cyan-400/60', iconBg:'from-blue-600 to-cyan-500' },
]

export default function WorkspaceSelector(){
  const {wsId,setWorkspace}=useWorkspace(); const router=useRouter(); const user=useFirebaseUser();
  const businesses=useUserCollection<any>('businessProfiles'); const [adding,setAdding]=useState(false); const [saving,setSaving]=useState(false)
  function open(id:string,href:string,definition?:any){ setWorkspace(id,definition); router.push(href) }
  async function addBusiness(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault(); if(!user) return; setSaving(true)
    try { const f=new FormData(e.currentTarget); const name=String(f.get('name')).trim(); const slug=(name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||`business-${Date.now()}`)
      const payload={name, tradingName:String(f.get('tradingName')||''), abn:String(f.get('abn')||''), gstRegistered:f.get('gstRegistered')==='on', businessType:String(f.get('businessType')||'Other'), workspaceId:slug, createdAt:serverTimestamp(), updatedAt:serverTimestamp()}
      await addDoc(collection(db,userCollectionPath(user.uid,'businessProfiles')),payload); setAdding(false); open(slug,'/dashboard',{label:name,sublabel:payload.tradingName||payload.businessType,gst:payload.gstRegistered})
    } finally { setSaving(false) }
  }
  const custom=businesses.data.filter((b:any)=>b.workspaceId&&!WORKSPACES[b.workspaceId])
  return <div className="mx-auto max-w-4xl space-y-6 py-4">
    <div><p className="wj-badge mb-3 border-amber-400/20 bg-amber-400/10 text-amber-200">Choose business</p><h1 className="text-3xl font-black tracking-tight">Which business are you working on?</h1><p className="mt-2 text-sm text-zinc-400">Every business has its own tax year, receipts, vehicles, assets, income and deductions. Nothing is mixed unless you export a combined accountant summary.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {builtIns.map(ws=>{const d=WORKSPACES[ws.id];const active=wsId===ws.id;return <button key={ws.id} onClick={()=>open(ws.id,ws.href)} className={cn('wj-card group relative flex min-h-60 flex-col items-start gap-4 p-6 text-left transition-all hover:-translate-y-0.5',`bg-gradient-to-br ${ws.gradient}`,active?ws.activeBorder:ws.border)}>{active&&<CheckCircle2 className="absolute right-4 top-4 h-5 w-5 text-white/60"/>}<div className={cn('rounded-2xl bg-gradient-to-br p-3 shadow-lg',ws.iconBg)}><ws.icon className="h-6 w-6 text-white"/></div><div><p className="text-lg font-black">{d.label}</p><p className="mt-0.5 text-xs font-semibold text-zinc-400">{d.sublabel}</p><p className="mt-2 text-sm text-zinc-400">{ws.description}</p></div><span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-white/60 group-hover:text-white">Open business <ArrowRight className="h-3 w-3"/></span></button>})}
      {custom.map((b:any)=>{const d=getWorkspace(b.workspaceId,{label:b.name,sublabel:b.tradingName||b.businessType,gst:b.gstRegistered});return <button key={b.id} onClick={()=>open(b.workspaceId,'/dashboard',d)} className="wj-card group relative flex min-h-60 flex-col items-start gap-4 border-violet-400/20 bg-gradient-to-br from-violet-600/20 to-fuchsia-500/10 p-6 text-left transition-all hover:-translate-y-0.5"><div className="rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-500 p-3"><Laptop className="h-6 w-6"/></div><div><p className="text-lg font-black">{b.name}</p><p className="mt-0.5 text-xs font-semibold text-zinc-400">{b.tradingName||b.businessType}</p><p className="mt-2 text-sm text-zinc-400">Separate tax records, receipts, vehicles and assets.</p></div><span className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-white/60 group-hover:text-white">Open business <ArrowRight className="h-3 w-3"/></span></button>})}
      <button onClick={()=>setAdding(true)} className="wj-card flex min-h-60 flex-col items-center justify-center gap-4 border-dashed border-white/20 p-6 text-center hover:border-white/40"><div className="rounded-2xl bg-white/10 p-3"><Plus className="h-7 w-7"/></div><div><p className="font-black">Add another business</p><p className="mt-1 text-sm text-zinc-400">For CJS App Labs or any future business.</p></div></button>
    </div>
    {adding&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><form onSubmit={addBusiness} className="wj-panel w-full max-w-xl space-y-4 p-6"><div className="flex items-center justify-between"><div><h2 className="text-xl font-black">Add business</h2><p className="text-sm text-zinc-400">This creates a completely separate record set.</p></div><button type="button" onClick={()=>setAdding(false)}><X/></button></div><input className="wj-input w-full" name="name" placeholder="Business name, e.g. CJS App Labs" required/><input className="wj-input w-full" name="tradingName" placeholder="Trading name (optional)"/><input className="wj-input w-full" name="abn" placeholder="ABN (optional)"/><select className="wj-input w-full" name="businessType"><option>Online app production</option><option>Property maintenance</option><option>Subcontracting</option><option>Other</option></select><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="gstRegistered"/> Registered for GST</label><button disabled={saving} className="wj-btn-primary w-full">{saving?'Creating…':'Create separate business'}</button></form></div>}
  </div>
}
