'use client'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { getWorkspace, type Workspace } from '@/lib/workspaces'

const STORAGE_KEY = 'wj_active_workspace'
interface WorkspaceContextValue { wsId: string; workspace: Workspace; setWorkspace: (id: string, definition?: Partial<Workspace>) => void }
const WorkspaceContext = createContext<WorkspaceContextValue>({ wsId:'my-business', workspace:getWorkspace('my-business'), setWorkspace:()=>{} })

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [wsId,setWsId]=useState('my-business')
  const [custom,setCustom]=useState<Record<string,Partial<Workspace>>>({})
  useEffect(()=>{ const stored=localStorage.getItem(STORAGE_KEY); if(stored) setWsId(stored); try { setCustom(JSON.parse(localStorage.getItem('wj_custom_workspaces')||'{}')) } catch {} },[])
  function setWorkspace(id:string, definition?:Partial<Workspace>){ setWsId(id); localStorage.setItem(STORAGE_KEY,id); if(definition){ const next={...custom,[id]:definition}; setCustom(next); localStorage.setItem('wj_custom_workspaces',JSON.stringify(next)) } }
  return <WorkspaceContext.Provider value={{wsId,workspace:getWorkspace(wsId,custom[wsId]),setWorkspace}}>{children}</WorkspaceContext.Provider>
}
export function useWorkspace(){ return useContext(WorkspaceContext) }
