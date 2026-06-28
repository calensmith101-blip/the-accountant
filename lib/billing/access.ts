import { getAdminDb } from '@/lib/firebase/admin'

const configuredGraceDays = Number(process.env.SUBSCRIPTION_GRACE_DAYS || 5)
export const GRACE_DAYS = Number.isFinite(configuredGraceDays) && configuredGraceDays >= 0 ? configuredGraceDays : 5
export const FULL_ACCESS_STATUSES = new Set(['active', 'trialing'])
export const GRACE_ACCESS_STATUSES = new Set(['past_due', 'incomplete'])

export type BillingAccess = {
  uid: string
  hasFullAccess: boolean
  isGrace: boolean
  locked: boolean
  status: string
  graceUntil: number | null
  lockAt: number | null
  reason?: string
}

function toMillis(value: any): number | null {
  if (!value) return null
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return null
}

export function graceFromPeriodEnd(currentPeriodEndSeconds?: number | null) {
  if (!currentPeriodEndSeconds) return null
  return (currentPeriodEndSeconds + GRACE_DAYS * 24 * 60 * 60) * 1000
}

export async function getBillingAccess(uid: string): Promise<BillingAccess> {
  const snap = await getAdminDb().doc(`users/${uid}/billing/subscription`).get()
  const data = snap.exists ? snap.data() || {} : {}
  const status = String(data.status || 'none')
  const now = Date.now()
  const graceUntil = toMillis(data.graceUntil)
  const lockAt = toMillis(data.lockAt)
  const hasFullAccess = data.appAccess === true || FULL_ACCESS_STATUSES.has(status)
  const isGrace = !hasFullAccess && GRACE_ACCESS_STATUSES.has(status) && !!graceUntil && now < graceUntil
  const locked = !(hasFullAccess || isGrace)

  return { uid, hasFullAccess, isGrace, locked, status, graceUntil, lockAt, reason: data.reason || undefined }
}

export async function requirePaidAccess(uid: string) {
  const access = await getBillingAccess(uid)
  if (access.locked) {
    const error = new Error('Subscription inactive. Please renew to use this feature.') as Error & { status?: number; access?: BillingAccess }
    error.status = 402
    error.access = access
    throw error
  }
  return access
}
