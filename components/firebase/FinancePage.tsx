'use client'

import Link from 'next/link'
import { ATO_KM_RATE } from '@/lib/appConfig'
import { currentFYRange, formatCurrency, isInDateRange, thisMonthRange } from '@/lib/finance'
import { useUserCollection, useWorkspaceCollection } from '@/lib/firebase/hooks'

type FinanceRow = {
  type: string
  workspaceId: 'my-business'
  date: string
  desc: string
  amount: number
  source: string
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

function Card({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return <div className="wj-card p-4"><p className="text-sm text-wj-muted">{title}</p><p className="mt-2 text-2xl font-bold">{value}</p>{sub && <p className="mt-1 text-xs text-wj-muted">{sub}</p>}</div>
}

export default function FinancePage({ taxMode = false }: { taxMode?: boolean }) {
  const payments = useUserCollection<any>('invoicePayments')
  const expenses = useUserCollection<any>('expenses')
  const materials = useUserCollection<any>('materials')
  const tools = useUserCollection<any>('toolEntries')
  const travel = useUserCollection<any>('travelLogs')
  const vehicleEntries = useUserCollection<any>('vehicleEntries')
  const invoices = useUserCollection<any>('invoices')
  const myWorkspaceInvoices = useWorkspaceCollection<any>('my-business', 'invoices', 'invoiceDate')
  const myWorkspaceMaterials = useWorkspaceCollection<any>('my-business', 'materials')
  const myWorkspaceTools = useWorkspaceCollection<any>('my-business', 'toolEntries')
  const range = taxMode ? currentFYRange() : thisMonthRange()

  const allInvoices = dedupeRows(invoices.data, myWorkspaceInvoices.data)
  const allMaterials = dedupeRows(materials.data, myWorkspaceMaterials.data)
  const allTools = dedupeRows(tools.data, myWorkspaceTools.data)
  const paidInvoiceIds = new Set(payments.data.map(p => p.invoiceId).filter(Boolean))

  const paymentIncomeRows: FinanceRow[] = payments.data.map(p => ({
    type: 'Income', workspaceId: 'my-business', date: rowDate(p), desc: `Invoice payment ${p.invoiceNumber || ''} ${p.customerName || ''}`, amount: Number(p.amount || 0), source: 'payment',
  }))

  const invoiceIncomeRows: FinanceRow[] = allInvoices
    .filter(inv => paidAmount(inv) > 0 && !paidInvoiceIds.has(inv.id))
    .map(inv => ({ type: 'Income', workspaceId: 'my-business', date: rowDate(inv), desc: `Invoice paid ${inv.invoiceNumber || ''} ${inv.clientName || inv.customerName || ''}`, amount: paidAmount(inv), source: 'invoice' }))

  const unpaidRows: FinanceRow[] = allInvoices.filter(inv => balanceAmount(inv) > 0).map(inv => ({
    type: 'Unpaid invoice', workspaceId: 'my-business', date: rowDate(inv), desc: `Unpaid ${inv.invoiceNumber || ''} ${inv.clientName || inv.customerName || ''}`, amount: balanceAmount(inv), source: 'unpaidInvoice',
  }))

  const expenseRows: FinanceRow[] = expenses.data.map(e => ({ type: 'Expense', workspaceId: 'my-business', date: rowDate(e), desc: e.description, amount: -Number(e.amount || 0), source: 'expense' }))
  const materialRows: FinanceRow[] = allMaterials.map(m => ({ type: 'Material', workspaceId: 'my-business', date: rowDate(m), desc: m.description || m.name, amount: -Number(m.totalCost ?? m.cost ?? 0), source: 'material' }))
  const toolRows: FinanceRow[] = allTools.map(t => ({ type: 'Tool', workspaceId: 'my-business', date: rowDate(t), desc: t.name || t.description || 'Tool / equipment', amount: -Number(t.cost || 0), source: 'tool' }))
  const travelRows: FinanceRow[] = travel.data.map(t => ({ type: 'Travel', workspaceId: 'my-business', date: rowDate(t), desc: `${t.fromLocation || ''} to ${t.toLocation || ''}`, amount: -((Number(t.distanceKm || 0) * ATO_KM_RATE) + Number(t.parkingCost || 0) + Number(t.tollsCost || 0)), source: 'travel' }))
  const vehicleRows: FinanceRow[] = vehicleEntries.data.map(v => ({ type: 'Vehicle', workspaceId: 'my-business', date: rowDate(v), desc: v.tripPurpose || v.vehicleName || 'Vehicle entry', amount: -(Number(v.fuelCost || 0) + Number(v.parking || 0) + Number(v.tolls || 0) + Number(v.repairs || 0) + Number(v.tyres || 0) + Number(v.servicing || 0) + Number(v.rego || 0) + Number(v.insurance || 0) + Number(v.cleaning || 0) + Number(v.accessories || 0)), source: 'vehicle' }))

  const rows = [...paymentIncomeRows, ...invoiceIncomeRows, ...unpaidRows, ...expenseRows, ...materialRows, ...toolRows, ...travelRows, ...vehicleRows]
    .filter(r => isInDateRange(r.date, range.start, range.end))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))

  const receivedRows = rows.filter(r => r.amount > 0 && r.source !== 'unpaidInvoice')
  const income = receivedRows.reduce((a, r) => a + r.amount, 0)
  const manualExpenses = rows.filter(r => r.source === 'expense').reduce((a, r) => a + Math.abs(r.amount), 0)
  const materialExpenses = rows.filter(r => r.source === 'material').reduce((a, r) => a + Math.abs(r.amount), 0)
  const toolExpenses = rows.filter(r => r.source === 'tool').reduce((a, r) => a + Math.abs(r.amount), 0)
  const vehicle = rows.filter(r => r.source === 'travel' || r.source === 'vehicle').reduce((a, r) => a + Math.abs(r.amount), 0)
  const totalExpenses = manualExpenses + materialExpenses + toolExpenses + vehicle
  const net = income - totalExpenses
  const gstEstimate = income / 11
  const taxSetAside = Math.max(0, net * 0.25)
  const superSetAside = Math.max(0, income * 0.12)
  const outstanding = allInvoices.reduce((a, inv) => a + balanceAmount(inv), 0)
  const km = sum(travel.data, 'distanceKm', range, 'date') + sum(vehicleEntries.data, 'kilometres', range, 'date')

  return <div className="space-y-6">
    <div className="flex justify-between gap-3"><div><h1 className="text-2xl font-bold">{taxMode ? `Tax Summary FY ${'label' in range ? range.label : ''}` : 'Finance'}</h1><p className="text-wj-muted">Income, unpaid invoices, materials, tools, expenses and vehicle records for this account.</p></div><Link href="/finance/new-expense" className="wj-btn-primary">Add expense</Link></div>

    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card title="Received income" value={formatCurrency(income)} sub={`Outstanding: ${formatCurrency(outstanding)}`} />
      <Card title="Expenses" value={formatCurrency(totalExpenses)} sub={`Materials: ${formatCurrency(materialExpenses)} · Tools: ${formatCurrency(toolExpenses)}`} />
      <Card title="Net before tax" value={formatCurrency(net)} sub={`Tax set-aside est: ${formatCurrency(taxSetAside)}`} />
      <Card title="Vehicle / KM" value={`${km.toFixed(0)} km`} sub={`Claim est: ${formatCurrency(km * ATO_KM_RATE)}`} />
      <Card title="GST included estimate" value={formatCurrency(gstEstimate)} sub="Only if registered for GST" />
      <Card title="Super set-aside" value={formatCurrency(superSetAside)} sub="12% of income estimate" />
      <Card title="Manual expenses" value={formatCurrency(manualExpenses)} />
      <Card title="Vehicle costs" value={formatCurrency(vehicle)} />
    </div>

    <div className="wj-card overflow-hidden"><table className="w-full text-sm"><thead className="bg-wj-elevated text-wj-muted uppercase text-xs"><tr><th className="p-3 text-left">Date</th><th className="p-3 text-left">Type</th><th className="p-3 text-left">Description</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{rows.length === 0 && <tr><td colSpan={4} className="p-4 text-wj-muted">No finance records for this period.</td></tr>}{rows.map((r, i) => <tr key={i} className="border-t border-wj-border"><td className="p-3">{r.date || '—'}</td><td className="p-3">{r.type}</td><td className="p-3">{r.desc}</td><td className={`p-3 text-right ${r.source === 'unpaidInvoice' ? 'text-amber-300' : r.amount >= 0 ? 'text-green-300' : 'text-red-300'}`}>{formatCurrency(r.amount)}</td></tr>)}</tbody></table></div>
  </div>
}
