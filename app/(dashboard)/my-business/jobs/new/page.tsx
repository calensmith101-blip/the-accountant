export const dynamic = 'force-dynamic'

import WsJobForm from '@/components/workspace/WsJobForm'
export default async function Page({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const params = await searchParams
  return <WsJobForm wsId="my-business" prefillClientId={params.clientId} />
}
