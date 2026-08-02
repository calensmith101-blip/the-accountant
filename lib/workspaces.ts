export interface Workspace {
  id: string
  label: string
  sublabel: string
  color: string
  textColor: string
  borderColor: string
  bgColor: string
  invoicePrefix: string
  quotePrefix: string
  gst: boolean
  billTo?: string
  billToEmail?: string
  custom?: boolean
}

export const WORKSPACES: Record<string, Workspace> = {
  'my-business': {
    id: 'my-business', label: 'Demo Property Services', sublabel: 'Primary business workspace',
    color: 'from-red-600 to-amber-500', textColor: 'text-amber-300', borderColor: 'border-amber-400/30', bgColor: 'bg-amber-400/10',
    invoicePrefix: 'INV', quotePrefix: 'Q', gst: true,
  },
  petlet: {
    id: 'petlet', label: 'Subcontracting Demo', sublabel: 'Separate subcontracting records',
    color: 'from-blue-600 to-cyan-500', textColor: 'text-cyan-300', borderColor: 'border-cyan-400/30', bgColor: 'bg-cyan-400/10',
    invoicePrefix: 'PL', quotePrefix: 'PLQ', gst: false, billTo: 'Demo Client Accounts', billToEmail: 'accounts@example.com',
  },
}

export type WorkspaceId = string

export function getWorkspace(id: string, custom?: Partial<Workspace>): Workspace {
  return WORKSPACES[id] ?? {
    id,
    label: custom?.label || 'Business',
    sublabel: custom?.sublabel || 'Separate business records',
    color: custom?.color || 'from-sky-600 to-emerald-500',
    textColor: 'text-sky-300', borderColor: 'border-sky-400/30', bgColor: 'bg-sky-400/10',
    invoicePrefix: custom?.invoicePrefix || 'INV', quotePrefix: custom?.quotePrefix || 'Q', gst: Boolean(custom?.gst), custom: true,
  }
}

export function isValidWorkspace(id: string) { return Boolean(id) }
export function wsJobPath(uid: string, wsId: string, jobId: string) { return `users/${uid}/workspaces/${wsId}/jobs/${jobId}` }
export function wsJobSubPath(uid: string, wsId: string, jobId: string, sub: string) { return `users/${uid}/workspaces/${wsId}/jobs/${jobId}/${sub}` }
export function wsCollectionPath(uid: string, wsId: string, col: string) { return `users/${uid}/workspaces/${wsId}/${col}` }