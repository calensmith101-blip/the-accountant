# The Accountant launch setup

This package is one app that works as both demo and full version.

## How it behaves

- Not logged in: opens demo mode with fake sample data.
- Logged in but unpaid: shows the subscription / renew screen.
- Paid and active: unlocks the full saved-data app.
- Payment failed: Stripe webhook can keep access during the configured grace period.
- Past grace period: full access locks; the user data is not deleted.

## Important

This uploaded codebase is currently Firebase-based, not Supabase-based. It already uses Firebase Auth, Firestore, Firebase Admin and Stripe. Converting the whole saved-data layer to Supabase is a separate migration and should not be done right before launch unless you are ready to retest the whole app.

## Vercel environment variables

Put these in Vercel. Do not put secret values in GitHub.

### Public Firebase web config

NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

### Public app URL

NEXT_PUBLIC_APP_URL=https://accountant.cjsapplabs.xyz
NEXT_PUBLIC_DEMO_URL=https://accountant.cjsapplabs.xyz

### Firebase Admin server credentials

Use either:

FIREBASE_SERVICE_ACCOUNT_JSON=

or:

FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=

### Stripe

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_ID=
SUBSCRIPTION_GRACE_DAYS=5

### Optional AI and email features

OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
AI_RATE_LIMIT_PER_MINUTE=10

SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
EMAIL_RATE_LIMIT_PER_MINUTE=20

## Stripe webhook endpoint

Use this endpoint in Stripe:

https://accountant.cjsapplabs.xyz/api/stripe/webhook

Events handled by the app:

- checkout.session.completed
- customer.subscription.created
- customer.subscription.updated
- customer.subscription.deleted

## Firebase rules

Deploy these rules from the `firebase` folder or paste them into Firebase Console:

- firebase/firestore.rules
- firebase/storage.rules

They are important because they keep each user's data under their own user ID and lock saved data access when the subscription is not active or in grace.
