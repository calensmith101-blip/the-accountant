export const runtime = 'nodejs'

import { NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminDb, verifyBearerToken } from '@/lib/firebase/admin'
import { requireStripeEnv, stripe } from '@/lib/billing/stripe'

export async function POST(request: Request) {
  try {
    const { price, baseUrl } = requireStripeEnv()
    const decoded = await verifyBearerToken(request)
    const uid = decoded.uid
    const email = decoded.email || undefined
    const billingRef = getAdminDb().doc(`users/${uid}/billing/subscription`)
    const billingSnap = await billingRef.get()
    let customerId = billingSnap.exists ? String(billingSnap.data()?.stripeCustomerId || '') : ''

    if (!customerId) {
      const customer = await stripe.customers.create({
        email,
        metadata: { firebaseUid: uid, app: 'the-accountant' },
      })
      customerId = customer.id
      await getAdminDb().doc(`stripeCustomers/${customerId}`).set({ uid, email: email || null, createdAt: FieldValue.serverTimestamp() }, { merge: true })
      await billingRef.set({ stripeCustomerId: customerId, status: 'checkout_started', appAccess: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: uid,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: `${baseUrl.replace(/\/$/, '')}/billing?checkout=success`,
      cancel_url: `${baseUrl.replace(/\/$/, '')}/billing?checkout=cancelled`,
      metadata: { firebaseUid: uid, app: 'the-accountant' },
      subscription_data: { metadata: { firebaseUid: uid, app: 'the-accountant' } },
    })

    return NextResponse.json({ url: session.url })
  } catch (error: any) {
    console.error('create-checkout failed', error)
    return NextResponse.json({ error: error?.message || 'Could not start checkout.' }, { status: 500 })
  }
}
