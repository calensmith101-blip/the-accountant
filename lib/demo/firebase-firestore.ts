import { demoId, findDemoDoc, getDemoCollection } from './data'
type Clause = { kind: 'where' | 'orderBy'; field: string; op?: string; value?: any; direction?: 'asc' | 'desc' }
type Ref = { id: string; path: string; _type?: 'doc' | 'collection' | 'query'; clauses?: Clause[] }
function refPath(args: any[]) { return args.map((part) => typeof part === 'string' ? part : part?.path || part?.id || '').filter(Boolean).join('/') }
function snapDoc(row: any) { return { id: row?.id || demoId('doc'), exists: () => !!row, data: () => row || {} } }
function applyClauses(rows: any[], clauses: Clause[] = []) { let out = [...rows]; for (const clause of clauses) { if (clause.kind === 'where') out = out.filter((row) => clause.op === '==' || clause.op === '===' ? row?.[clause.field] === clause.value : true); if (clause.kind === 'orderBy') { const dir = clause.direction === 'asc' ? 1 : -1; out.sort((a, b) => String(a?.[clause.field] ?? '').localeCompare(String(b?.[clause.field] ?? '')) * dir) } } return out }
export function getFirestore() { return { demo: true } }
export function collection(...args: any[]): Ref { return { _type: 'collection', path: refPath(args), id: String(args[args.length - 1] || '') } }
export function doc(...args: any[]): Ref { if (args.length === 1 && typeof args[0] === 'object') return { ...args[0], _type: 'doc' }; return { _type: 'doc', path: refPath(args), id: String(args[args.length - 1] || demoId('doc')) } }
export function query(ref: Ref, ...clauses: Clause[]): Ref { return { ...ref, _type: 'query', clauses: [...(ref.clauses || []), ...clauses] } }
export function where(field: string, op: string, value: any): Clause { return { kind: 'where', field, op, value } }
export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): Clause { return { kind: 'orderBy', field, direction } }
export function serverTimestamp() { return new Date().toISOString() }
export async function getDoc(ref: Ref) { return snapDoc(findDemoDoc(ref.path, ref.id)) }
export async function getDocs(ref: Ref) { const rows = applyClauses(getDemoCollection(ref.path), ref.clauses); return { docs: rows.map(snapDoc), empty: rows.length === 0, size: rows.length } }
export function onSnapshot(ref: Ref, onNext: (snap: any) => void, _onError?: (err: Error) => void) { const timer = setTimeout(() => { if (ref._type === 'doc') onNext(snapDoc(findDemoDoc(ref.path, ref.id))); else { const rows = applyClauses(getDemoCollection(ref.path), ref.clauses); onNext({ docs: rows.map(snapDoc), empty: rows.length === 0, size: rows.length }) } }, 0); return () => clearTimeout(timer) }
export async function setDoc(ref: Ref, _payload?: any, _options?: any) { return { id: ref.id || demoId('doc'), demo: true } }
export async function updateDoc(ref: Ref, _payload?: any, _options?: any) { return { id: ref.id || demoId('doc'), demo: true } }
export async function deleteDoc(ref: Ref) { return { id: ref.id || demoId('doc'), demo: true } }
export async function addDoc(ref: Ref, _payload?: any) { return { id: demoId(ref.id || 'doc'), path: `${ref.path}/${demoId('doc')}` } }
export async function runTransaction(_db: any, updateFunction: (transaction: any) => any) { const tx = { get: async (ref: Ref) => getDoc(ref), set: () => undefined, update: () => undefined, delete: () => undefined }; return updateFunction(tx) }
export type DocumentReference = Ref
