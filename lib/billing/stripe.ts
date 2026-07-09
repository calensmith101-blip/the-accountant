import Stripe from 'stripe'

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_missing')

export function requireStripeEnv() {
  const secret = process.env.STRIPE_SECRET_KEY
  const price = process.env.STRIPE_PRICE_ID
  const baseUrl = process.env.APP_ORIGIN
    || process.env.NEXT_PUBLIC_APP_ORIGIN
    || process.env.NEXT_PUBLIC_APP_URL
  if (!secret || !price || !baseUrl) {
    throw new Error('Stripe is not configured. Add STRIPE_SECRET_KEY, STRIPE_PRICE_ID, and APP_ORIGIN (or NEXT_PUBLIC_APP_ORIGIN / NEXT_PUBLIC_APP_URL) in Vercel.')
  }
  return { secret, price, baseUrl }
}
