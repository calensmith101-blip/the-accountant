export const dynamic = 'force-dynamic'

import QuoteForm from '@/components/quotes/QuoteForm'
import { isValidWorkspace } from '@/lib/workspaces'

export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string; clientId?: string; wsId?: string }> }) {
  const params = await searchParams
  const wsId = params.wsId && isValidWorkspace(params.wsId) ? params.wsId : 'my-business'
  return <QuoteForm wsId={wsId} prefillJobId={params.jobId} prefillClientId={params.clientId} />
}
