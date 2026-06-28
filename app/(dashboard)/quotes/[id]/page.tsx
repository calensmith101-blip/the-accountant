export const dynamic = 'force-dynamic'

import QuoteForm from '@/components/quotes/QuoteForm'
import { isValidWorkspace } from '@/lib/workspaces'

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ wsId?: string }> }){
  const { id } = await params
  const query = await searchParams
  const wsId = query.wsId && isValidWorkspace(query.wsId) ? query.wsId : 'my-business'
  return <QuoteForm wsId={wsId} id={id} />
}
