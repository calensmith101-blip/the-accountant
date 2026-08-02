'use client'
import InvoiceForm from './InvoiceForm'
import { useWorkspace } from '@/lib/WorkspaceContext'
export default function NewInvoicePage({ jobId, clientId }: { jobId?: string; clientId?: string }) {
  const { wsId } = useWorkspace()
  return <InvoiceForm wsId={wsId} prefillJobId={jobId} prefillClientId={clientId}/>
}
