import PetletInvoiceForm from '@/components/petlet/PetletInvoiceForm'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PetletInvoiceForm invoiceId={decodeURIComponent(id)} />
}
