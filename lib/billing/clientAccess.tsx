'use client'

import { createContext, useContext, type ReactNode } from 'react'

export type ClientAccessStatus = 'demo' | 'loading' | 'active' | 'grace' | 'locked'

export type ClientAccessState = {
  status: ClientAccessStatus
  demoMode: boolean
  canUseCloud: boolean
  upgradeRequired: boolean
}

const demoAccess: ClientAccessState = {
  status: 'demo',
  demoMode: true,
  canUseCloud: false,
  upgradeRequired: false,
}

const ClientAccessContext = createContext<ClientAccessState>(demoAccess)

export function ClientAccessProvider({ value, children }: { value: Partial<ClientAccessState>; children: ReactNode }) {
  const status = value.status || 'demo'
  const demoMode = value.demoMode ?? (status === 'demo' || status === 'locked')
  const canUseCloud = value.canUseCloud ?? (status === 'active' || status === 'grace')
  const upgradeRequired = value.upgradeRequired ?? status === 'locked'

  return (
    <ClientAccessContext.Provider value={{ status, demoMode, canUseCloud, upgradeRequired }}>
      {children}
    </ClientAccessContext.Provider>
  )
}

export function useClientAccess() {
  return useContext(ClientAccessContext)
}