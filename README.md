# Astra Fresh Scan
Independent photo-based produce comparison web app by Samer Tallauze. Inspired by Ryve's smart-glasses concept; not affiliated with OpenAI, Google or FreshPick AI. The visual design is original.

## Run
Node 22+, npm install, npm run dev, open http://localhost:3000. npm test tests the input and result validation. Vercel serves public/ and api/app.js. The reference clip is the user-provided silent concept, credited to Ryve.

## Production checklist
- Hobby Vercel is only for personal/non-commercial use; move to an eligible commercial plan before enabling real paid plans.
- Create dedicated Supabase project, enable email/password sign-up and email confirmation, configure production Site URL/SMTP and execute database.sql. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY as sensitive server variables. Never expose service-role key publicly. The db functions reserve one credit atomically and prevent duplicate Stripe session fulfillment. Set rate limits/CAPTCHA and production abuse monitoring before opening public trials; review stuck reservations after unexpected function timeouts, failed payments, refunds and disputes.
- Choose a supported vision model; Vercel AI Gateway OIDC can authenticate deployed functions without an API key. Direct OpenAI API is also supported, with an OpenAI API key and unprefixed VISION_MODEL. Confirm available vision models, set project-specific inference budget, test with clear photos, then set ENABLE_LIVE_SCANS=true. First free scan is per verified email account; failed model requests restore the reserved credit.
- Stripe: configure a sandbox restricted key that can create Checkout Sessions and a webhook signing secret for https://astra-fresh-scan.samertall.com/api/app?action=webhook. Subscribe to checkout.session.completed and checkout.session.async_payment_succeeded (also monitor async_payment_failed, refunds and disputes). Set PUBLIC_APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Test completion and duplicate events before setting ENABLE_STRIPE_CHECKOUT=true in production. Prices are proposed one-time USD scan packs (20 for $2.99, 75 for $6.99); confirm actual pricing, refunds, tax treatment and legal terms first. No payment credentials are committed. PayPal is not implemented.
- Update privacy/terms, business contact, and provider disclosures before launch. No app store downloads yet.
- Visual recommendations are estimates, never measurements or safety guarantees. Real-time AR is not implemented. No photos intentionally persisted by this app.
- Video is included from the user's attachment with attribution; confirm reuse permission before commercial promotion.
