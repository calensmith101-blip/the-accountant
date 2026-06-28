export const runtime = 'nodejs'

import { NextResponse } from 'next/server'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import Stripe from 'stripe'
import { getAdminDb } from '@/lib/firebase/admin'
import { graceFromPeriodEnd, FULL_ACCESS_STATUSES, GRACE_ACCESS_STATUSES } from '@/lib/billing/access'
import { stripe } from '@/lib/billing/stripe'

export const dynamic = 'force-dynamic'

function customerIdOf(value: any) {
  if (!value) return ''
  return typeof value === 'string' ? value : value.id
}

async function uidForCustomer(customerId: string) {
  if (!customerId) return ''
  const snap = await getAdminDb().doc(`stripeCustomers/${customerId}`).get()
  return snap.exists ? String(snap.data()?.uid || '') : ''
}

async function updateFromSubscription(subscription: Stripe.Subscription, fallbackUid = '') {
  const customerId = customerIdOf(subscription.customer)
  const metadataUid = String(subscription.metadata?.firebaseUid || '')
  const uid = metadataUid || fallbackUid || await uidForCustomer(customerId)
  if (!uid) {
    console.warn('Subscription event ignored because uid could not be resolved', subscription.id, customerId)
    return
  }

  const status = subscription.status
  const periodEndSeconds = Number((subscription as any).current_period_end || 0) || null
  const graceUntilMs = graceFromPeriodEnd(periodEndSeconds)
  const active = FULL_ACCESS_STATUSES.has(status)
  const canGrace = GRACE_ACCESS_STATUSES.has(status) && !!graceUntilMs && Date.now() < graceUntilMs
  const lockAtMs = active ? null : canGrace ? graceUntilMs : Date.now()

  const payload: Record<string, any> = {
    app: 'the-accountant',
    status,
    appAccess: active,
    graceStatus: canGrace ? 'grace' : active ? 'active' : 'locked',
    stripeCustomerId: customerId || null,
    stripeSubscriptionId: subscription.id,
    stripePriceId: subscription.items.data[0]?.price?.id || null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end || false,
    currentPeriodEnd: periodEndSeconds ? Timestamp.fromMillis(periodEndSeconds * 1000) : null,
    graceUntil: graceUntilMs ? Timestamp.fromMillis(graceUntilMs) : null,
    lockAt: lockAtMs ? Timestamp.fromMillis(lockAtMs) : null,
    updatedAt: FieldValue.serverTimestamp(),
  }

  await getAdminDb().doc(`users/${uid}/billing/subscription`).set(payload, { merge: true })
  if (customerId) await getAdminDb().doc(`stripeCustomers/${customerId}`).set({ uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const uid = String(session.client_reference_id || session.metadata?.firebaseUid || '')
  const customerId = customerIdOf(session.customer)
  if (customerId && uid) {
    await getAdminDb().doc(`stripeCustomers/${customerId}`).set({ uid, email: session.customer_details?.email || null, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    await getAdminDb().doc(`users/${uid}/billing/subscription`).set({ stripeCustomerId: customerId, checkoutSessionId: session.id, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  }
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
  if (subscriptionId) {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId)
    await updateFromSubscription(subscription, uid)
  }
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) return NextResponse.json({ error: 'Stripe webhook is not configured.' }, { status: 500 })

  const signature = request.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing Stripe signature.' }, { status: 400 })

  let event: Stripe.Event
  try {
    const rawBody = await request.text()
    event = stripe.webhooks.constructEvent(rawBody, signature, secret)
  } catch (error: any) {
    console.error('Webhook signature check failed', error)
    return NextResponse.json({ error: 'Invalid Stripe webhook signature.' }, { status: 400 })
  }

  try {
    await getAdminDb().doc(`stripeEvents/${event.id}`).set({ type: event.type, created: event.created, receivedAt: FieldValue.serverTimestamp() }, { merge: true })

    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session)
        break
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await updateFromSubscription(event.data.object as Stripe.Subscription)
        break
      default:
        break
    }

    return NextResponse.json({ received: true })
  } catch (error: any) {
    console.error('Stripe webhook handling failed', event.type, error)
    return NextResponse.json({ error: error?.message || 'Webhook handling failed.' }, { status: 500 })
  }
}
