import { FieldValue } from 'firebase-admin/firestore'
import { getAdminDb } from '@/lib/firebase/admin'

export async function enforceMinuteRateLimit(uid: string, name: string, limit: number) {
  const minuteKey = Math.floor(Date.now() / 60000)
  const ref = getAdminDb().doc(`users/${uid}/rateLimits/${name}`)
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const data = snap.exists ? snap.data() || {} : {}
    const currentKey = Number(data.minuteKey || 0)
    const currentCount = currentKey === minuteKey ? Number(data.count || 0) : 0
    if (currentCount >= limit) {
      throw new Error(`Rate limit reached. Try again in a minute.`)
    }
    tx.set(ref, { minuteKey, count: currentCount + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  })
}
