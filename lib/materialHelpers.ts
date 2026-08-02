import { collection, getDocs, query, where } from 'firebase/firestore'
import { db, userCollectionPath } from '@/lib/firebase/client'
import { wsCollectionPath } from '@/lib/workspaces'

export interface MaterialSummary {
  id: string
  date?: string
  supplier?: string
  description?: string
  name?: string
  cost?: number
  quantity?: number
  unitCost?: number
  totalCost?: number
  markup?: number
  markupPercent?: number
  billableAmount?: number
  billable?: boolean
  linkedJobId?: string
  linkedJobNumber?: string
  linkedInvoiceId?: string
  linkedInvoiceNumber?: string
  workspaceId?: string
  sourcePath?: 'flat' | 'workspace' | 'job'
}

function numberOrZero(value: any) {
  const n = Number(value || 0)
  return Number.isFinite(n) ? n : 0
}

export function materialCustomerAmount(material: Partial<MaterialSummary>, fallbackMarkup = 30) {
  const savedBillable = numberOrZero(material.billableAmount)
  if (savedBillable > 0) return Number(savedBillable.toFixed(2))

  const cost = numberOrZero(material.cost || material.totalCost || (numberOrZero(material.quantity) * numberOrZero(material.unitCost)))
  const markup = numberOrZero(material.markup ?? material.markupPercent ?? fallbackMarkup)
  return Number((cost * (1 + markup / 100)).toFixed(2))
}

function normalizeMaterial(id: string, data: any, sourcePath: MaterialSummary['sourcePath'], wsId: string): MaterialSummary {
  const cost = numberOrZero(data.cost || data.totalCost || (numberOrZero(data.quantity) * numberOrZero(data.unitCost)))
  const markup = numberOrZero(data.markup ?? data.markupPercent ?? 30)
  return {
    id,
    ...data,
    sourcePath,
    workspaceId: data.workspaceId || wsId || 'my-business',
    cost,
    markup,
    billableAmount: materialCustomerAmount({ ...data, cost, markup }),
    description: data.description || data.name || '',
  }
}

export async function listMaterialsForInvoice(uid: string, wsId: string, jobId?: string, jobNumber?: string): Promise<MaterialSummary[]> {
  const rows: MaterialSummary[] = []

  try {
    const snap = await getDocs(collection(db, userCollectionPath(uid, 'materials')))
    rows.push(...snap.docs.map(d => normalizeMaterial(d.id, d.data(), 'flat', wsId)))
  } catch {}

  try {
    const snap = await getDocs(collection(db, wsCollectionPath(uid, wsId, 'materials')))
    rows.push(...snap.docs.map(d => normalizeMaterial(d.id, d.data(), 'workspace', wsId)))
  } catch {}

  if (jobId) {
    try {
      const snap = await getDocs(collection(db, 'users', uid, 'workspaces', wsId, 'jobs', jobId, 'materials'))
      rows.push(...snap.docs.map(d => normalizeMaterial(d.id, d.data(), 'job', wsId)))
    } catch {}
  }

  const wantedJobNumber = String(jobNumber || '').trim().toUpperCase()
  const wantedJobId = String(jobId || '').trim()
  const filtered = rows.filter(row => {
    if (row.billable === false) return false
    if (row.linkedInvoiceId || row.linkedInvoiceNumber) return false
    if (!wantedJobId && !wantedJobNumber) return true
    return String(row.linkedJobId || '') === wantedJobId || String(row.linkedJobNumber || '').trim().toUpperCase() === wantedJobNumber
  })

  const seen = new Set<string>()
  return filtered.filter(row => {
    const key = `${row.id}:${row.sourcePath}`
    const natural = `${String(row.description || '').toLowerCase()}:${row.cost}:${row.linkedJobId || row.linkedJobNumber || ''}`
    if (seen.has(key) || seen.has(natural)) return false
    seen.add(key)
    seen.add(natural)
    return true
  }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}
