export const dynamic = 'force-dynamic'

import AIQuotePage from '@/components/firebase/AIQuotePage'
import { isValidWorkspace } from '@/lib/workspaces'

export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string; wsId?: string }> }) {
  const params = await searchParams
  const wsId = params.wsId && isValidWorkspace(params.wsId) ? params.wsId : 'my-business'
  return <AIQuotePage wsId={wsId} prefillJobId={params.jobId} />
}
