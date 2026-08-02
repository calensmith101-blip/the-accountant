import NewInvoicePage from '@/components/invoices/NewInvoicePage'
export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string; clientId?: string }> }) {
  const params = await searchParams
  return <NewInvoicePage jobId={params.jobId} clientId={params.clientId}/>
}
