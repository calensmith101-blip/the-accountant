import { collection, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase/client'

export async function recalcWorkspaceJobTotals(uid: string, wsId: string, jobId: string) {
  const base = `users/${uid}/workspaces/${wsId}/jobs/${jobId}`
  const [quoteSnap, invoiceSnap, materialSnap, labourSnap] = await Promise.all([
    getDocs(collection(db, `${base}/quotes`)),
    getDocs(collection(db, `${base}/invoices`)),
    getDocs(collection(db, `${base}/materials`)).catch(() => ({ docs: [] })),
    getDocs(collection(db, `${base}/labour`)).catch(() => ({ docs: [] })),
  ])

  const quotes = quoteSnap.docs.map(d => d.data())
  const invoices = invoiceSnap.docs.map(d => d.data())
  const materials = materialSnap.docs.map(d => d.data())
  const labour = labourSnap.docs.map(d => d.data())

  const totalQuoted = quotes
    .filter(q => String(q.status || '').toUpperCase() !== 'DECLINED')
    .reduce((sum, q) => sum + Number(q.total || 0), 0)
  const totalInvoiced = invoices
    .filter(i => String(i.status || '').toUpperCase() !== 'VOID')
    .reduce((sum, i) => sum + Number(i.total || 0), 0)
  const totalPaid = invoices.reduce((sum, i) => sum + Number(i.amountPaid || 0), 0)
  const totalMaterials = materials.reduce((sum, m) => sum + Number(m.totalCost || 0), 0)
  const totalLabour = labour.reduce((sum, l) => sum + Number(l.totalCost || l.amount || 0), 0)
  const balanceDue = Math.max(0, totalInvoiced - totalPaid)

  const latestInvoiceStatus = invoices[0]?.status
  const latestQuoteStatus = quotes[0]?.status
  const status = balanceDue === 0 && totalInvoiced > 0
    ? 'paid'
    : totalInvoiced > 0
      ? 'invoiced'
      : latestQuoteStatus === 'ACCEPTED'
        ? 'approved'
        : totalQuoted > 0
          ? 'quoted'
          : undefined

  await setDoc(doc(db, `users/${uid}/workspaces/${wsId}/jobs`, jobId), {
    totalQuoted,
    totalInvoiced,
    totalPaid,
    totalMaterials,
    totalLabour,
    balanceDue,
    ...(status ? { status } : {}),
    latestInvoiceStatus: latestInvoiceStatus || '',
    updatedAt: serverTimestamp(),
  }, { merge: true })
}
