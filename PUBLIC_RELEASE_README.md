# The Accountant public paid release

This build is the subscribable public version and includes public demo mode in the same app.

## Access model

- Visitors can open demo mode without signing in. Users must sign in with Firebase Authentication for full saved-data access.
- Stripe controls paid access.
- Active/trialing subscriptions get full app access.
- Past-due/incomplete subscriptions receive a 5-day grace period after the Stripe period end.
- After grace ends, the app locks to billing/demo mode. Customer data is not deleted.
- AI and email routes require a verified Firebase token and active/grace subscription.

## Required Vercel environment variables

Copy `.env.example` into Vercel settings. Do not commit real values.

## Stripe webhook

Create a Stripe webhook pointing at:

`/api/stripe/webhook`

Subscribe to at least:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

## Firebase rules

Deploy `firebase/firestore.rules` and `firebase/storage.rules` before allowing public users in.

## Demo and full version

This package is now the combined demo/full customer app. Do not send customers to a hidden full-version subdomain. Use this one app URL and let login + subscription status decide what unlocks.
