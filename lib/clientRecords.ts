import { collection, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db, userCollectionPath } from '@/lib/firebase/client'

export type ClientSummary = {
  id: string
  name: string
  phone?: string
  email?: string
  address?: string
  suburb?: string
}

export function clientKey(value: string) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'unknown_client'
}

export async function listClients(uid: string): Promise<ClientSummary[]> {
  const snap = await getDocs(collection(db, userCollectionPath(uid, 'customers')))
  return snap.docs.map(d => {
    const data = d.data()
    return {
      id: d.id,
      name: data.name || data.customerName || data.clientName || 'Unnamed client',
      phone: data.phone || data.customerPhone || data.clientPhone || '',
      email: data.email || data.customerEmail || data.clientEmail || '',
      address: data.address || data.siteAddress || '',
      suburb: data.suburb || '',
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

export async function ensureClientRecord(uid: string, values: {
  clientId?: string
  clientName?: string
  clientPhone?: string
  clientEmail?: string
  siteAddress?: string
}) {
  const name = String(values.clientName || '').trim()
  if (!name) return { clientId: '', clientKey: '' }

  if (values.clientId) {
    await setDoc(doc(db, userCollectionPath(uid, 'customers'), values.clientId), {
      name,
      phone: values.clientPhone || '',
      email: values.clientEmail || '',
      address: values.siteAddress || '',
      updatedAt: serverTimestamp(),
    }, { merge: true })
    return { clientId: values.clientId, clientKey: clientKey(name) }
  }

  const ref = collection(db, userCollectionPath(uid, 'customers'))
  const existing = await getDocs(query(ref, where('name', '==', name)))
  if (!existing.empty) {
    const id = existing.docs[0].id
    await setDoc(doc(db, userCollectionPath(uid, 'customers'), id), {
      phone: values.clientPhone || '',
      email: values.clientEmail || '',
      address: values.siteAddress || '',
      updatedAt: serverTimestamp(),
    }, { merge: true })
    return { clientId: id, clientKey: clientKey(name) }
  }

  const id = clientKey(name)
  await setDoc(doc(db, userCollectionPath(uid, 'customers'), id), {
    name,
    phone: values.clientPhone || '',
    email: values.clientEmail || '',
    address: values.siteAddress || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, { merge: true })
  return { clientId: id, clientKey: clientKey(name) }
}

export function matchesClient(row: any, client: ClientSummary) {
  const rowClientId = row.clientId || row.customerId
  if (rowClientId && rowClientId === client.id) return true
  return clientKey(row.clientName || row.customerName || row.name || '') === clientKey(client.name)
}
