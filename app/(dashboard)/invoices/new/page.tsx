export const dynamic = 'force-dynamic'

import InvoiceForm from '@/components/invoices/InvoiceForm'
import { isValidWorkspace } from '@/lib/workspaces'

export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string; clientId?: string; quoteId?: string; wsId?: string }> }) {
  const params = await searchParams
  const wsId = params.wsId && isValidWorkspace(params.wsId) ? params.wsId : 'my-business'
  return <InvoiceForm wsId={wsId} prefillJobId={params.jobId} prefillClientId={params.clientId} prefillQuoteId={params.quoteId} />
}
