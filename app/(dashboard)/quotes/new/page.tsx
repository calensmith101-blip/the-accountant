import NewQuotePage from '@/components/quotes/NewQuotePage'
export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string; clientId?: string }> }) {
  const params = await searchParams
  return <NewQuotePage jobId={params.jobId} clientId={params.clientId}/>
}
