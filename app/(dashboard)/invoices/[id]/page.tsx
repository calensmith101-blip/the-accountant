export const dynamic = 'force-dynamic'

import InvoiceForm from '@/components/invoices/InvoiceForm'
import { isValidWorkspace } from '@/lib/workspaces'

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ wsId?: string }> }){
  const { id } = await params
  const query = await searchParams
  const wsId = query.wsId && isValidWorkspace(query.wsId) ? query.wsId : 'my-business'
  return <InvoiceForm wsId={wsId} id={id} />
}
