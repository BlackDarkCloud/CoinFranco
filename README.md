# LCFG — Le Coin Francophone Ghana

> Le digital au service de la communauté francophone.

Next.js 15 + TypeScript + Tailwind, Supabase (Postgres, Auth, Storage), Paystack, Vercel.
French is the default language, English is available on every page (`/fr/...` ↔ `/en/...`).

## What's in this release (Phases 1–3)

| Area | Status |
| --- | --- |
| Auth: sign-up, email confirmation, login, logout, password reset | Done |
| Profiles (public + private phone), businesses with members/roles | Done |
| FR/EN i18n, language switch keeps the current page and filters | Done |
| Marketplace: free publishing, up to 8 photos, multi-city (one record, many cities), edit / pause / sold / delete | Done |
| Search (full text), filters (category incl. subcategories, city, condition, price), sorting, pagination | Done |
| Checkout: server-side pricing, Paystack initialize, verify on return **and** by webhook (idempotent) | Done (test mode) |
| Orders: seller accept/reject → preparing → ready/out for delivery → delivered; buyer confirms or gives a 6-digit delivery OTP | Done |
| Disputes: buyer can report, proceeds freeze | Opening done; admin resolution = Phase 6 |
| Commission engine: per-category rates (inherits from parent), min/max, effective dates, rate stored per sale, history never changes | Done |
| Double-entry ledger: append-only, balanced at commit, seller balances derived from it | Done |
| Auto-confirm + dispute hold → "eligible for payout" (cron) | Done |
| Admin: overview (finance figures for finance admins), commission management | Done |
| Monday payout batches, refunds via API, boosting, food, directory, community, jobs, events, housing | Next phases |

## 1. Create the Supabase project

1. Create a project at supabase.com (region close to Ghana, e.g. `eu-west`).
2. **SQL Editor** → run, in this order:
   - `supabase/migrations/20261202000001_foundation.sql`
   - `supabase/migrations/20261202000002_marketplace.sql`
   - `supabase/migrations/20261202000003_finance.sql`
   - `supabase/seed.sql`

   Or with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push` and run `seed.sql` once.
3. **Authentication → URL Configuration**
   - Site URL: `https://your-domain` (or `http://localhost:3000` in development)
   - Redirect URLs: add `https://your-domain/auth/callback` and `http://localhost:3000/auth/callback`
4. **Authentication → Providers → Email**: keep "Confirm email" on. Set up custom SMTP (Resend, Brevo...) before launch: Supabase's built-in mailer is heavily rate-limited.
5. Sign up on the site, then make yourself super admin in the SQL editor:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'super_admin' from auth.users where email = 'you@example.com';
   ```

## 2. Paystack (test mode)

1. Paystack Dashboard → Settings → API Keys & Webhooks → copy the **test** secret and public keys.
2. Webhook URL: `https://your-domain/api/webhooks/paystack`
3. Test payments with Paystack's test cards / test mobile money numbers.

**Do not switch to live keys** until the marketplace settlement model (split payments + subaccounts, or balance + Transfers) is confirmed in writing by Paystack and reviewed against Bank of Ghana Act 987 / Notice BG/GOV/SEC/2026/43. See the architecture doc.

## 3. Run locally

```bash
cp .env.example .env.local    # fill in the values
npm install
npm run dev                   # http://localhost:3000 → redirects to /fr
```

## 4. Deploy on Vercel

1. Push this folder to a GitHub repo, import it in Vercel.
2. Add every variable from `.env.example` in Project → Settings → Environment Variables
   (`NEXT_PUBLIC_SITE_URL` = your production URL, `CRON_SECRET` = long random string).
3. Deploy. `vercel.json` schedules `/api/cron/settlement` once a day (05:00 UTC), which is
   what the Hobby plan allows. On Pro, change it to hourly: `"0 * * * *"`.

## Project layout

```
app/[locale]/            pages (French slugs for both languages)
  marche/                marketplace list, [id] detail, publier (publish)
  vendeur/               seller dashboard, commandes (orders), produits/[id] (edit)
  commandes/             buyer orders, [id] (tracking, OTP, confirm, dispute)
  compte/                profile + businesses
  admin/                 overview, commissions
app/api/webhooks/paystack   signed, idempotent webhook
app/api/cron/settlement     auto-confirm + release proceeds
app/auth/callback           email confirmation / password reset
lib/actions/             server actions (all input validated with zod)
lib/payments/            provider interface + Paystack adapter
lib/supabase/            server/browser/service clients
messages/fr.json, en.json   all interface text
supabase/migrations/     schema, RLS, money functions
supabase/tests/          SQL scenario test (see below)
```

## Money rules enforced in the database

- Amounts are integer **pesewas** (GH₵1 = 100). No floats anywhere.
- Clients cannot insert/update orders, payments or ledger rows. Every change goes through a
  `SECURITY DEFINER` function that checks who is calling and whether the transition is allowed.
- `create_product_order` reads the price from the database, never from the browser.
- `confirm_payment` is callable only with the service role, after the server has re-verified the
  transaction with Paystack. Amount/currency mismatches are flagged, never confirmed.
- A seller can never complete or settle their own order: completion needs the buyer (button or OTP)
  or the auto-confirm job.
- Commission = line total × rate (bps) / 10 000, rounded to the nearest pesewa, then min/max.
  The rate used is stored in `commission_transactions`; changing a rate never changes past sales.
- Ledger entries are unique per `(source, event)` (no double commission), must balance, and can't be
  updated or deleted (corrections are reversing entries).
- Merchant funds are a liability account (`merchant_funds_awaiting`), never revenue.
- The delivery OTP column is hidden from sellers (column-level grant); only the buyer reads it.

Important when writing new queries: select order columns explicitly (`ORDER_COLS` in
`lib/data/orders.ts`). `select('*')` on `orders` fails because `delivery_otp` is not readable.

## Testing the database

`supabase/tests/scenario.sql` runs the spec's GH₵300 / 5% example end to end (publish → order →
payment → replayed webhook → seller flow → OTP → commission GH₵15, seller GH₵285 → rate change →
release), plus permission checks. Against a plain local Postgres 15+:

```bash
createdb lcfg_test
psql -d lcfg_test -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql supabase/seed.sql; do psql -d lcfg_test -f $f; done
psql -d lcfg_test -f supabase/tests/scenario.sql
```

Lines marked "must fail" are expected permission errors.

## Known limits of this release

- Refunds are queued in `refunds` (seller rejection, paid-after-cancel) but not yet sent to Paystack's
  refund API. Phase 6 adds the admin refund/dispute screens and Monday payout batches.
- One product per checkout (no multi-seller cart yet).
- Notifications (email/in-app) come with Phase 6; sellers see new orders in their dashboard.
- Phone OTP verification needs an SMS provider (Hubtel, Arkesel...) and is not wired yet.


---

## Update 2 — Sellers, approvals, services (run migration 4)

**Already deployed? Do only this:**
1. Supabase → SQL editor → run `supabase/migrations/20261203000004_sellers_moderation.sql` (safe on your live DB).
2. Deploy the new code.
3. Optional demo data: edit the e-mail at the top of `supabase/seed_demo.sql`, run it (this replaces the SQL that failed: it looks up your real user id, real category ids and cities).
4. Optional e-mails: add `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL` in Vercel.

**Flow**
- Visitors are asked *buy or sell* on first visit. Buyers: quick sign-up, confirm e-mail, shop.
- Sellers: sign up → confirm e-mail → application (identity, selfie, phone, location, profession, origin) → admin reviews at `/admin/candidatures` (approve / request changes / reject) → seller is notified in-app and by e-mail → seller sets shop name + payout account → posts.
- Until a seller has **100 completed sales**, every new or edited listing waits in `/admin/produits`. Admins can reject, remove or delete any listing at any time. Threshold: `platform_settings.auto_approve_after_sales`.
- Sellers can post **products and services**. Food is blocked in the database (category domains), not only in the form. Services have no checkout: buyers send a quote request that the seller sees under *Demandes de devis*.
- Identity documents sit in a private bucket; admins see them through 10-minute signed links.

**Needs your setup**
- *Phone SMS codes*: Supabase → Auth → Providers → Phone, with an SMS provider (e.g. Twilio). Then run `update platform_settings set value='1' where key='require_phone_otp';`. Until then the phone is collected and checked by the admin.
- *Make yourself a test seller* (super admin only): `select public.admin_grant_seller('<your user id>');`
- Admin roles: `business_verifier` (applications), `marketplace_moderator` (listings), `finance_admin`, `super_admin` (everything).
- Not built yet: admin-triggered payouts and refunds (Phase 6).
