# Astra Fresh Scan
Independent photo-based produce comparison web app by Samer Tallauze. Inspired by Ryve's smart-glasses concept; not affiliated with OpenAI, Google or FreshPick AI. The visual design is original.

## Run
Node 22+, npm install, npm run dev, open http://localhost:3000. npm test tests the input and result validation. Vercel serves public/ and api/app.js. The reference clip is the user-provided silent concept, credited to Ryve.

## Production checklist
- Hobby Vercel is only for personal/non-commercial use; move to an eligible commercial plan before enabling real paid plans.
- Create dedicated Supabase project, enable email/password sign-up and email confirmation, configure production Site URL/SMTP and execute database.sql. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY; use SUPABASE_SERVICE_ROLE_KEY as a sensitive server variable, or the deployed astra-credit-service Edge Function with ASTRA_CREDIT_SECRET. The latter holds the service role on Supabase rather than Vercel. Never expose service-role key publicly. The db functions reserve one credit atomically and prevent duplicate Stripe session fulfillment. Set rate limits/CAPTCHA and production abuse monitoring before opening public trials; review stuck reservations after unexpected function timeouts, failed payments, refunds and disputes.
- Choose a supported vision model; Vercel AI Gateway OIDC can authenticate deployed functions without an API key. Direct OpenAI API is also supported, with an OpenAI API key and unprefixed VISION_MODEL. Confirm available vision models, set project-specific inference budget, test with clear photos, then set ENABLE_LIVE_SCANS=true. First free scan is per verified email account; failed model requests restore the reserved credit.
- Stripe: configure a sandbox restricted key that can create Checkout Sessions and a webhook signing secret for https://astra-fresh-scan.samertall.com/api/app?action=webhook. Subscribe to checkout.session.completed and checkout.session.async_payment_succeeded (also monitor async_payment_failed, refunds and disputes). Set PUBLIC_APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Test completion and duplicate events before setting ENABLE_STRIPE_CHECKOUT=true in production. Prices are proposed one-time USD scan packs (20 for $2.99, 75 for $6.99); confirm actual pricing, refunds, tax treatment and legal terms first. No payment credentials are committed. PayPal is not implemented.
- Update privacy/terms, business contact, and provider disclosures before launch. No app store downloads yet.
- Visual recommendations are estimates, never measurements or safety guarantees. Real-time AR is not implemented. No photos intentionally persisted by this app.
- Video is included from the user's attachment with attribution; confirm reuse permission before commercial promotion.

### Checkout activation (Stripe and PayPal)

Production payments are intentionally disabled until the payment accounts are verified, the hosting plan permits commercial use, and separate sandbox tests (with a separate non-production database) are complete. Never put secret keys in source code or chat.

In Vercel project environment settings, set sensitive variables only on the intended environment. For Stripe, use `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PUBLIC_APP_URL`, then `ENABLE_STRIPE_CHECKOUT=true` after verification. Configure the Stripe endpoint `https://astra-fresh-scan.samertall.com/api/app?action=webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.

For PayPal, create a dedicated REST application and use `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_MERCHANT_ID`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_ENV=live`, and `ENABLE_PAYPAL_CHECKOUT=true` only after the separate PayPal tax flow has been implemented and tested. This version explicitly permits PayPal sandbox only. Register `https://astra-fresh-scan.samertall.com/api/app?action=paypal-webhook` for `PAYMENT.CAPTURE.COMPLETED`. The server re-fetches the order, validates merchant, authenticated buyer's Astra account binding, currency, amount and completed capture, and uses an idempotent credit ledger. The same capture never grants credits twice. Sandbox requires `ALLOW_SANDBOX_PAYMENTS=true` outside production only and a separate test database. Refund/reversal reconciliation and support operations need a manual review process before launch.

### Email verification

Set the Supabase Auth Site URL and allowed redirect to `https://astra-fresh-scan.samertall.com`. Configure custom SMTP with verified sending domain for general public users. Supabase's default SMTP is not intended for public signups. Test signup, confirmation, and login with a new email before launch.

### Video

`node scripts/build-media.js` combines the committed media parts and verifies SHA-256, producing the 1080×1350 H.264/AAC promo video from the user's source with an original soundtrack. The player starts muted and provides explicit sound control.

#### Stripe Tax launch requirements

The merchant confirmed that it collects tax. Stripe checkout now requires two verified Stripe Price IDs (`STRIPE_PRICE_MARKET`, `STRIPE_PRICE_FAMILY`), `STRIPE_AUTOMATIC_TAX=true`, and the owner-selected `STRIPE_TAX_BEHAVIOR=inclusive` or `exclusive`. Set up the account's head-office address, tax code, and existing tax registrations first. Both Price objects must use the selected behavior, USD, the agreed pack prices, and a confirmed product tax category. Test tax calculation in a sandbox. Stripe Tax may incur separate charges; public checkout remains off until readiness is confirmed. PayPal is explicitly sandbox-only until a validated tax collection/reconciliation flow is implemented. The Stripe webhook re-fetches the checkout session (including line items) and checks exact price, tax, identity, and payment status before granting credits. The client sends a unique checkout attempt ID and the server uses Stripe idempotency keys for repeats. Full provider integration tests and durable checkout-attempt/refund reconciliation remain launch requirements.
