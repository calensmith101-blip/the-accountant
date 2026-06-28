'use client'

import { createContext, useContext, ReactNode } from 'react'
import { type WorkspaceId, getWorkspace, type Workspace } from '@/lib/workspaces'

interface WorkspaceContextValue {
  wsId: WorkspaceId
  workspace: Workspace
  setWorkspace: (id: WorkspaceId) => void
}

const defaultValue: WorkspaceContextValue = {
  wsId: 'my-business',
  workspace: getWorkspace('my-business'),
  setWorkspace: () => {},
}

const WorkspaceContext = createContext<WorkspaceContextValue>(defaultValue)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  return <WorkspaceContext.Provider value={defaultValue}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  return useContext(WorkspaceContext)
}
