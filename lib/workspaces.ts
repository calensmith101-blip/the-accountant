// Public paid The Accountant version: one customer-owned business workspace.

export const WORKSPACES = {
  'my-business': {
    id: 'my-business',
    label: 'My Business',
    sublabel: 'Customer account workspace',
    color: 'from-red-600 to-amber-500',
    textColor: 'text-amber-300',
    borderColor: 'border-amber-400/30',
    bgColor: 'bg-amber-400/10',
    invoicePrefix: 'INV',
    quotePrefix: 'Q',
    gst: true,
  },
} as const

export type WorkspaceId = 'my-business'
export type Workspace = (typeof WORKSPACES)['my-business']

export function getWorkspace(_id: string): Workspace {
  return WORKSPACES['my-business']
}

export function isValidWorkspace(id: string): id is WorkspaceId {
  return id === 'my-business'
}

/** users/{uid}/workspaces/{wsId}/jobs/{jobId} */
export function wsJobPath(uid: string, wsId: string, jobId: string) {
  return `users/${uid}/workspaces/${isValidWorkspace(wsId) ? wsId : 'my-business'}/jobs/${jobId}`
}

/** users/{uid}/workspaces/{wsId}/jobs/{jobId}/{sub} */
export function wsJobSubPath(uid: string, wsId: string, jobId: string, sub: string) {
  return `users/${uid}/workspaces/${isValidWorkspace(wsId) ? wsId : 'my-business'}/jobs/${jobId}/${sub}`
}

/** users/{uid}/workspaces/{wsId}/{collection} */
export function wsCollectionPath(uid: string, wsId: string, col: string) {
  return `users/${uid}/workspaces/${isValidWorkspace(wsId) ? wsId : 'my-business'}/${col}`
}
