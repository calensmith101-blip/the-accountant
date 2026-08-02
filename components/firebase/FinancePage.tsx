'use client'

import Link from 'next/link'
import { ATO_KM_RATE } from '@/lib/appConfig'
import { currentFYRange, formatCurrency, isInDateRange, thisMonthRange } from '@/lib/finance'
import { useUserCollection, useWorkspaceCollection } from '@/lib/firebase/hooks'
import { useWorkspace } from '@/lib/WorkspaceContext'
import { useState } from 'react'

type WorkspaceId = string
type FinanceRow = {
  type: string
  workspaceId: WorkspaceId
  date: string
  desc: string
  amount: number
  source: string
}

function workspaceOf(row: any): WorkspaceId {
  return String(row.workspaceId || row.workspace || 'my-business')
}


function rowDate(row: any, fallback = '') {
  return String(row.paymentDate || row.invoiceDate || row.date || row.datePurchased || row.updatedAtText || fallback || '').slice(0, 10)
}

function sum(rows: any[], field: string, range?: { start: string; end: string }, dateField = 'date') {
  return rows.filter(r => !range || isInDateRange(r[dateField], range.start, range.end)).reduce((a, r) => a + Number(r[field] || 0), 0)
}

function dedupeRows<T extends Record<string, any>>(...groups: T[][]): T[] {
  const seen = new Set<string>()
  const rows: T[] = []
  for (const row of groups.flat()) {
    const key = String(row.id || row.invoiceNumber || row.quoteNumber || row.localId || JSON.stringify(row))
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(row)
  }
  return rows
}

function paidAmount(inv: any) {
  const status = String(inv.status || '').toUpperCase()
  const total = Number(inv.total || inv.subtotal || 0)
  const paid = Number(inv.amountPaid || 0)
  return status === 'PAID' && paid <= 0 ? total : paid
}

function balanceAmount(inv: any) {
  const total = Number(inv.total || inv.subtotal || 0)
  return Number(inv.balanceOwing ?? Math.max(0, total - paidAmount(inv)))
}

function businessUseFactor(row: any) {
  const pct = Number(row.businessUsePercent ?? 100)
  if (!Number.isFinite(pct) || pct <= 0) return 1
  return Math.min(100, pct) / 100
}

function gstPortion(amount: number, gstIncluded?: boolean) {
  return gstIncluded === false ? 0 : amount / 11
}

function printTaxSummary() {
  if (typeof window !== 'undefined') window.print()
}

export default function FinancePage({ taxMode = false }: { taxMode?: boolean }) {
  const { wsId, workspace } = useWorkspace()
  const [combined, setCombined] = useState(false)
  const payments = useUserCollection<any>('invoicePayments')
  const expenses = useUserCollection<any>('expenses')
  const materials = useUserCollection<any>('materials')
  const tools = useUserCollection<any>('toolEntries')
  const travel = useUserCollection<any>('travelLogs')
  const vehicleEntries = useUserCollection<any>('vehicleEntries')
  const invoices = useUserCollection<any>('invoices')
  const petletInvoices = useUserCollection<any>('petletInvoices')
  const myWorkspaceInvoices = useWorkspaceCollection<any>('my-business', 'invoices', 'invoiceDate')
  const petletWorkspaceInvoices = useWorkspaceCollection<any>('petlet', 'invoices', 'invoiceDate')
  const myWorkspaceMaterials = useWorkspaceCollection<any>('my-business', 'materials')
  const petletWorkspaceMaterials = useWorkspaceCollection<any>('petlet', 'materials')
  const myWorkspaceTools = useWorkspaceCollection<any>('my-business', 'toolEntries')
  const petletWorkspaceTools = useWorkspaceCollection<any>('petlet', 'toolEntries')
  const range = taxMode ? currentFYRange() : thisMonthRange()

  const allInvoices = dedupeRows(invoices.data, myWorkspaceInvoices.data, petletWorkspaceInvoices.data)
  const allPetletInvoices = dedupeRows(
    petletInvoices.data.map(inv => ({ ...inv, workspaceId: 'petlet' })),
    petletWorkspaceInvoices.data.map(inv => ({ ...inv, workspaceId: 'petlet' }))
  )
  const allMaterials = dedupeRows(materials.data, myWorkspaceMaterials.data, petletWorkspaceMaterials.data)
  const allTools = dedupeRows(tools.data, myWorkspaceTools.data, petletWorkspaceTools.data)

  const paidInvoiceIds = new Set(payments.data.map(p => p.invoiceId).filter(Boolean))

  const paymentIncomeRows: FinanceRow[] = payments.data.map(p => ({
    type: 'Income',
    workspaceId: workspaceOf(p),
    date: rowDate(p),
    desc: `Invoice payment ${p.invoiceNumber || ''} ${p.customerName || ''}`,
    amount: Number(p.amount || 0),
    source: 'payment',
  }))

  const invoiceIncomeRows: FinanceRow[] = allInvoices
    .filter(inv => workspaceOf(inv) !== 'petlet' && paidAmount(inv) > 0 && !paidInvoiceIds.has(inv.id))
    .map(inv => ({
      type: 'Income',
      workspaceId: workspaceOf(inv),
      date: rowDate(inv),
      desc: `Invoice paid ${inv.invoiceNumber || ''} ${inv.clientName || inv.customerName || ''}`,
      amount: paidAmount(inv),
      source: 'invoice',
    }))

  const petletIncomeRows: FinanceRow[] = allPetletInvoices
    .filter(inv => paidAmount(inv) > 0)
    .map(inv => ({
      type: 'Income',
      workspaceId: 'petlet',
      date: rowDate(inv),
      desc: `PetLet invoice paid ${inv.invoiceNumber || ''}`,
      amount: paidAmount(inv),
      source: 'petletInvoice',
    }))

  const unpaidRows: FinanceRow[] = dedupeRows(...[
    allInvoices.filter(inv => balanceAmount(inv) > 0),
    allPetletInvoices.filter(inv => balanceAmount(inv) > 0),
  ]).map(inv => ({
    type: 'Unpaid invoice',
    workspaceId: workspaceOf(inv),
    date: rowDate(inv),
    desc: `Unpaid ${inv.invoiceNumber || ''} ${inv.clientName || inv.customerName || inv.billTo || ''}`,
    amount: balanceAmount(inv),
    source: 'unpaidInvoice',
  }))

  const expenseRows: FinanceRow[] = expenses.data.map(e => ({ type: 'Expense', workspaceId: workspaceOf(e), date: rowDate(e), desc: e.description, amount: -Number(e.amount || 0), source: 'expense' }))
  const materialRows: FinanceRow[] = allMaterials.map(m => ({ type: 'Material', workspaceId: workspaceOf(m), date: rowDate(m), desc: m.description || m.name, amount: -Number(m.totalCost ?? m.cost ?? 0), source: 'material' }))
  const toolRows: FinanceRow[] = allTools.map(t => ({ type: 'Tool', workspaceId: workspaceOf(t), date: rowDate(t), desc: t.name || t.description || 'Tool / equipment', amount: -Number(t.cost || 0), source: 'tool' }))
  const travelRows: FinanceRow[] = travel.data.map(t => ({ type: 'Travel', workspaceId: workspaceOf(t), date: rowDate(t), desc: `${t.fromLocation || ''} to ${t.toLocation || ''}`, amount: -((Number(t.distanceKm || 0) * ATO_KM_RATE) + Number(t.parkingCost || 0) + Number(t.tollsCost || 0)), source: 'travel' }))
  const vehicleRows: FinanceRow[] = vehicleEntries.data.map(v => ({ type: 'Vehicle', workspaceId: workspaceOf(v), date: rowDate(v), desc: v.tripPurpose || v.vehicleName || 'Vehicle entry', amount: -(Number(v.fuelCost || 0) + Number(v.parking || 0) + Number(v.tolls || 0) + Number(v.repairs || 0) + Number(v.tyres || 0) + Number(v.servicing || 0) + Number(v.rego || 0) + Number(v.insurance || 0) + Number(v.cleaning || 0) + Number(v.accessories || 0)), source: 'vehicle' }))

  const baseRows = [...paymentIncomeRows, ...invoiceIncomeRows, ...petletIncomeRows, ...unpaidRows, ...expenseRows, ...materialRows, ...toolRows, ...travelRows, ...vehicleRows]
    .filter(r => isInDateRange(r.date, range.start, range.end))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))

  const rows = combined ? baseRows : baseRows.filter(r => r.workspaceId === wsId)
  const receivedRows = rows.filter(r => r.amount > 0 && r.source !== 'unpaidInvoice')
  const income = receivedRows.reduce((a, r) => a + r.amount, 0)
  const myBusinessIncome = receivedRows.filter(r => r.workspaceId === 'my-business').reduce((a, r) => a + r.amount, 0)
  const petletIncome = receivedRows.filter(r => r.workspaceId === 'petlet').reduce((a, r) => a + r.amount, 0)

  const manualExpenses = rows.filter(r => r.source === 'expense').reduce((a, r) => a + Math.abs(r.amount), 0)
  const materialExpenses = rows.filter(r => r.source === 'material').reduce((a, r) => a + Math.abs(r.amount), 0)
  const toolExpenses = rows.filter(r => r.source === 'tool').reduce((a, r) => a + Math.abs(r.amount), 0)
  const vehicle = rows.filter(r => r.source === 'travel' || r.source === 'vehicle').reduce((a, r) => a + Math.abs(r.amount), 0)
  const totalExpenses = manualExpenses + materialExpenses + toolExpenses + vehicle
  const myBusinessExpenses = rows.filter(r => r.amount < 0 && r.workspaceId === 'my-business').reduce((a, r) => a + Math.abs(r.amount), 0)
  const petletExpenses = rows.filter(r => r.amount < 0 && r.workspaceId === 'petlet').reduce((a, r) => a + Math.abs(r.amount), 0)

  const net = income - totalExpenses
  const gstEstimate = income / 11
  const taxSetAside = Math.max(0, net * 0.25)
  const superSetAside = Math.max(0, income * 0.12)
  const outstanding = dedupeRows(allInvoices, allPetletInvoices).reduce((a, inv) => a + balanceAmount(inv), 0)
  const km = sum(travel.data, 'distanceKm', range, 'date') + sum(vehicleEntries.data, 'kilometres', range, 'date')

  const taxRecordRows = [
    ...allTools
      .filter(t => t.taxDeductible !== false && workspaceOf(t) === 'my-business')
      .map(t => {
        const amount = Number(t.cost || 0)
        const claim = amount * businessUseFactor(t)
        return {
          date: rowDate(t),
          category: t.atoCategory || 'Tools & equipment',
          item: t.name || t.description || 'Tool / equipment',
          supplier: t.supplier || '',
          amount,
          businessUse: Number(t.businessUsePercent ?? 100),
          claim,
          gst: gstPortion(amount, t.gstIncluded),
          receipt: Boolean(t.receiptAttached || t.receiptUrl),
          proofUrl: t.receiptUrl || t.productPhotoUrl || '',
          method: t.claimMethod || 'Immediate deduction',
          notes: t.notes || '',
        }
      }),
    ...expenses.data
      .filter(e => e.taxDeductible !== false && workspaceOf(e) === 'my-business')
      .map(e => {
        const amount = Number(e.amount || 0)
        const claim = amount * businessUseFactor(e)
        return {
          date: rowDate(e),
          category: e.category || 'Other deductible',
          item: e.description || 'Expense',
          supplier: e.supplier || '',
          amount,
          businessUse: Number(e.businessUsePercent ?? 100),
          claim,
          gst: gstPortion(amount, e.gstIncluded),
          receipt: Boolean(e.receiptAttached || e.receiptUrl),
          proofUrl: e.receiptUrl || '',
          method: e.claimMethod || 'Expense',
          notes: e.notes || '',
        }
      }),
  ]
    .filter(r => isInDateRange(r.date, range.start, range.end))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))

  const groupedTax = taxRecordRows.reduce((acc, row) => {
    acc[row.category] = (acc[row.category] || 0) + row.claim
    return acc
  }, {} as Record<string, number>)
  const taxReadyTotal = taxRecordRows.reduce((a, r) => a + r.claim, 0)
  const missingReceipts = taxRecordRows.filter(r => !r.receipt).length

  const rangeLabel = 'label' in range ? String(range.label || '') : ''

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
      <div>
        <h1 className="text-2xl font-bold">{taxMode ? `Tax Summary FY ${rangeLabel}` : `${combined ? 'Combined finances' : workspace.label + ' finances'}`}</h1>
        <p className="text-wj-muted">Income, unpaid invoices, expenses and tax-deductible tool records are kept together for EOFY.</p>
      </div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setCombined(v=>!v)} className="wj-btn-secondary">{combined?'Show selected business':'Show combined finances'}</button>
        <Link href="/tools/new" className="wj-btn-secondary">Add tool / receipt</Link>
        <Link href="/finance/new-expense" className="wj-btn-primary">Add expense</Link>
        {taxMode && <button type="button" onClick={printTaxSummary} className="wj-btn-secondary">Print / Save PDF</button>}
      </div>
    </div>

    {taxMode && <div className="hidden print:block"><h1 className="text-2xl font-bold text-black">The Accountant Tax Records {rangeLabel}</h1><p className="text-sm text-black">Tools, equipment and deductible expenses entered for tax return preparation.</p></div>}

    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card title="Received income" value={formatCurrency(income)} />
      <Card title="Unpaid invoices" value={formatCurrency(outstanding)} />
      <Card title="Expenses" value={formatCurrency(totalExpenses)} />
      <Card title="Net profit estimate" value={formatCurrency(net)} />
      <Card title="My Business income" value={formatCurrency(myBusinessIncome)} sub={`Expenses: ${formatCurrency(myBusinessExpenses)}`} />
      <Card title="PetLet income" value={formatCurrency(petletIncome)} sub={`Expenses: ${formatCurrency(petletExpenses)}`} />
      <Card title="Materials" value={formatCurrency(materialExpenses)} />
      <Card title="Tools / equipment" value={formatCurrency(toolExpenses)} />
      <Card title="Vehicle/KM deduction" value={formatCurrency(vehicle)} sub={`${km.toFixed(1)} km tracked`} />
      <Card title="Manual expenses" value={formatCurrency(manualExpenses)} />
      <Card title="GST estimate" value={formatCurrency(gstEstimate)} />
      <Card title="Tax set-aside" value={formatCurrency(taxSetAside)} />
      <Card title="Super set-aside" value={formatCurrency(superSetAside)} sub="12% of received income" />
    </div>

    {taxMode && <section className="wj-card p-4 print:border print:border-black print:bg-white print:text-black">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Tax return ready records</h2>
          <p className="text-sm text-zinc-400 print:text-black">This is the simplified EOFY list: date, supplier, item, full cost, business-use percentage, claim amount, GST and proof.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl border border-white/10 p-3 print:border-black"><b>{formatCurrency(taxReadyTotal)}</b><br />estimated deductible claim</div>
          <div className="rounded-xl border border-white/10 p-3 print:border-black"><b>{missingReceipts}</b><br />missing proof</div>
        </div>
      </div>

      <div className="mb-4 grid gap-2 md:grid-cols-3">
        {Object.entries(groupedTax).map(([category, total]) => <div key={category} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm print:border-black print:bg-white"><span className="text-zinc-400 print:text-black">{category}</span><br /><b>{formatCurrency(total)}</b></div>)}
      </div>

      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-wj-elevated text-wj-muted uppercase print:bg-white print:text-black"><tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Category</th><th className="p-2 text-left">Supplier</th><th className="p-2 text-left">Item / description</th><th className="p-2 text-right">Cost</th><th className="p-2 text-right">Business %</th><th className="p-2 text-right">Claim</th><th className="p-2 text-right">GST</th><th className="p-2 text-left">Proof</th><th className="p-2 text-left">Notes</th></tr></thead><tbody>{taxRecordRows.length === 0 && <tr><td colSpan={10} className="p-4 text-zinc-400 print:text-black">No tax records yet. Add tools/equipment or deductible expenses and attach receipts.</td></tr>}{taxRecordRows.map((r, i) => <tr key={i} className="border-t border-white/10 print:border-black"><td className="p-2">{r.date || '—'}</td><td className="p-2">{r.category}</td><td className="p-2">{r.supplier || '—'}</td><td className="p-2">{r.item}</td><td className="p-2 text-right">{formatCurrency(r.amount)}</td><td className="p-2 text-right">{r.businessUse || 100}%</td><td className="p-2 text-right font-bold">{formatCurrency(r.claim)}</td><td className="p-2 text-right">{formatCurrency(r.gst)}</td><td className="p-2">{r.proofUrl ? <a href={r.proofUrl} target="_blank" rel="noreferrer" className="text-blue-300 underline print:text-black">Attached</a> : r.receipt ? 'Marked attached' : 'Missing'}</td><td className="p-2">{r.notes || r.method || '—'}</td></tr>)}</tbody></table></div>
    </section>}

    <div className="wj-card overflow-hidden print:hidden"><table className="w-full text-sm"><thead className="bg-wj-elevated text-wj-muted uppercase text-xs"><tr><th className="p-3 text-left">Date</th><th className="p-3 text-left">Workspace</th><th className="p-3 text-left">Type</th><th className="p-3 text-left">Description</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{rows.length === 0 && <tr><td colSpan={5} className="p-4 text-wj-muted">No finance records for this period.</td></tr>}{rows.map((r, i) => <tr key={i} className="border-t border-wj-border"><td className="p-3">{r.date || '—'}</td><td className="p-3">{r.workspaceId === 'petlet' ? 'PetLet' : r.workspaceId === 'my-business' ? 'Property Maintenance' : r.workspaceId}</td><td className="p-3">{r.type}</td><td className="p-3">{r.desc}</td><td className={`p-3 text-right ${r.source === 'unpaidInvoice' ? 'text-amber-300' : r.amount >= 0 ? 'text-green-300' : 'text-red-300'}`}>{formatCurrency(r.amount)}</td></tr>)}</tbody></table></div>
  </div>
}

function Card({ title, value, sub }: { title: string, value: string, sub?: string }) {
  return <div className="wj-card p-4"><p className="text-wj-muted text-sm">{title}</p><p className="text-2xl font-bold mt-1">{value}</p>{sub && <p className="text-xs text-wj-subtle mt-1">{sub}</p>}</div>
}
