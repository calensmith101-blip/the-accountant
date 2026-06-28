export const runtime = 'nodejs'

import { NextResponse } from 'next/server'
import { getAdminDb, verifyBearerToken } from '@/lib/firebase/admin'
import { requireStripeEnv, stripe } from '@/lib/billing/stripe'

export async function POST(request: Request) {
  try {
    const { baseUrl } = requireStripeEnv()
    const decoded = await verifyBearerToken(request)
    const uid = decoded.uid
    const snap = await getAdminDb().doc(`users/${uid}/billing/subscription`).get()
    const customerId = snap.exists ? String(snap.data()?.stripeCustomerId || '') : ''
    if (!customerId) return NextResponse.json({ error: 'No billing customer exists yet. Start a subscription first.' }, { status: 400 })

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${baseUrl.replace(/\/$/, '')}/billing`,
    })

    return NextResponse.json({ url: session.url })
  } catch (error: any) {
    console.error('create-portal failed', error)
    return NextResponse.json({ error: error?.message || 'Could not open billing portal.' }, { status: 500 })
  }
}
