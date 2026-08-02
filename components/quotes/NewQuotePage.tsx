'use client'
import QuoteForm from './QuoteForm'
import { useWorkspace } from '@/lib/WorkspaceContext'
export default function NewQuotePage({ jobId, clientId }: { jobId?: string; clientId?: string }) {
  const { wsId } = useWorkspace()
  return <QuoteForm wsId={wsId} prefillJobId={jobId} prefillClientId={clientId}/>
}
