# Slotly

Mobile-first appointment booking for salons, clinics and tutors in Nagpur. React, TypeScript, Tailwind CSS and Vite serve the UI. Supabase Auth and PostgreSQL handle accounts and bookings. Supabase Edge Functions handle **Razorpay test mode only**.

- **Customers** browse and filter listings, save favourites, request a time, reschedule, cancel, and rate completed visits.
- **Business owners** publish one listing, manage services, prices, hours and holidays, approve or reject requests, complete visits, and see their own customers and earnings.
- **Free:** 30 appointments per business per calendar month. **Pro:** ₹299/month for unlimited appointments, in-app reminders, online test payments and private customer notes.

## 1. Install and check the app

Use Node.js 22 (at least 22.12.0) and npm. If you use nvm, run `nvm install` and `nvm use` in the repository root. Both nvm and CI read [`.nvmrc`](.nvmrc). Run the commands below from the same directory.

```sh
npm ci
npm test
```

For a design preview without accounts, run `npm run sample`. This is a separate, **read-only** development mode. It uses [samples/catalog.ts](samples/catalog.ts), does not connect to Supabase, and cannot sign in, reserve appointments or take payments. Stop it before starting the connected app. Production builds exclude the sample catalogue. No sample accounts or appointments are seeded, and old browser demo records are not imported.

## 2. Create and migrate a Supabase project

1. Create a new Supabase project. Use a dedicated project: the migrations create tables in `public` and a signup trigger on `auth.users`. Any existing Auth users are assigned customer profiles. Review and back up an existing database before applying migrations.
2. In the project settings, leave the **Data API** enabled with `public` exposed. Do not expose `slotly_private`. Note the project reference (the ID in the dashboard URL).
3. Sign in to the Supabase CLI on your own computer, link the project, review the four pending migrations, and apply them. Replace `YOUR_PROJECT_REF` with the actual reference. Enter the database password only in the CLI prompt if requested.

```sh
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push --dry-run
npx supabase@latest db push
```

The [migrations](supabase/migrations) install `btree_gist`, the data model, row-level security (RLS), account and booking functions, and the private billing ledger. No separate SQL seed or manual Pro flag is required.

## 3. Configure login and start the connected app

1. Under **Authentication → Providers**, enable email/password signup and sign-in. Keep email confirmation enabled. Set a minimum password length of at least 8. Configure SMTP for users outside your Supabase team if required by your project's email settings.
2. Under **Authentication → URL Configuration**, set the Site URL to your app's root URL. Add the exact development URL to the redirect allowlist, for example `http://localhost:5173/` when running on your own machine. For a hosted preview, use its actual HTTPS origin with a trailing slash. Confirmation and password reset links return to `/`, not a `#/…` route.
3. Copy the browser template:

```sh
cp .env.example .env.local
```

4. From the project's **Connect** or **API Keys** screen, copy the project URL and **publishable** key into `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

5. Run `npm run dev` and open the URL Vite prints. Restart Vite after changing the file. A new project should show **No businesses listed yet**. Sign up as **Business owner**, confirm your email, sign in and publish your first service. Use a different email for a **Customer** account. There is no role switcher.

**Only these two public values belong in the web app.** Never put a Supabase privileged key, database password, Razorpay key secret or webhook secret in a `VITE_` variable, `public/`, client code, screenshots or Git. Git ignores `.env.local` and `supabase/functions/.env`. Do not upload the repository root as a website.

## 4. Configure Razorpay test billing

1. In the Razorpay dashboard, select **Test Mode**. Enable Subscriptions for the account and automatic payment capture. Generate **test** API keys. The key ID must start with `rzp_test_`; live keys are rejected.
2. Create a subscription **plan**, not an individual subscription. Set **INR ₹299.00** (29,900 paise in the API), billing period **monthly**, interval **1**, with no extra fee or tax. Note its `plan_…` ID. The server checks these settings and creates each owner's recurring subscription at checkout.
3. Generate a separate random webhook secret in a password manager. Copy the server template and fill it locally with these four values. Do not reuse the API secret for the webhook.

```sh
cp supabase/functions/.env.example supabase/functions/.env
```

| Server-only variable | Value |
| --- | --- |
| `RAZORPAY_KEY_ID` | Test API key ID |
| `RAZORPAY_KEY_SECRET` | Matching test API secret |
| `RAZORPAY_PLAN_ID` | Monthly ₹299 test plan ID |
| `RAZORPAY_WEBHOOK_SECRET` | The separate secret from step 3 |

4. Store the values in the linked project's Edge Function secrets and deploy both functions:

```sh
npx supabase@latest secrets set --env-file supabase/functions/.env
npx supabase@latest functions deploy payments
npx supabase@latest functions deploy razorpay-webhook
```

Hosted Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the functions. The browser does not need either server variable. Deploy from this repository so [supabase/config.toml](supabase/config.toml) is used: gateway JWT checks are off for these two functions because `payments` verifies the bearer token with Supabase Auth itself, and `razorpay-webhook` verifies Razorpay's signature over the raw request body.

5. In Razorpay **Test Mode → Webhooks**, add this public HTTPS endpoint, replacing the reference:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay-webhook
```

Use the exact `RAZORPAY_WEBHOOK_SECRET` from step 3. Enable `subscription.charged`, `subscription.cancelled`, `subscription.completed`, `payment.captured`, and `refund.processed`. Also enable `subscription.expired` if offered. Save and enable the webhook. The webhook is needed for later renewals and payments that finish after the browser closes.

## 5. Deploy the frontend

1. Choose an HTTPS static host and point it at this repository, or build locally and upload **only `dist/`**. Serve the app at the root of its domain. Hash routes do not require a rewrite rule.
2. Set **only** the two `VITE_SUPABASE_…` values from step 3 in the host's **build environment**. Select Node **22.x** (at least 22.12.0) to match `.nvmrc` and CI, install with `npm ci`, build with `npm run build`, and publish `dist/`. Vite embeds public settings at build time, so rebuild after changing them. `npm run preview` can check a local production build.
3. Set the Supabase Auth Site URL to the deployed HTTPS URL and add its exact root URL to the redirect allowlist. Remove unneeded preview redirects. If your host sets a content security policy, allow the project API and Razorpay Checkout's script, frames and network requests.
4. Open the deployed site and run the checks below. This deploys a real multi-user app with **test payments**, not live billing or merchant payouts.

## 6. Verify the deployment

Use test emails you control, fictitious booking details and separate browser profiles so sessions do not replace each other.

1. Create owners A and B. Publish different listings. Confirm each owner sees only their own dashboard, services, customers and plan. A signed-out visitor should see both public listings but no customer details.
2. Create two customer accounts. Select overlapping visits at the same business before submitting either. Only one request should succeed. Check that cancelling or rejecting it releases the time. Confirm a different visit as owner A and check the customer sees the update after refresh.
3. On a Free listing, the 31st active or completed appointment for a month is blocked. `npm test` exercises this boundary, including reschedules, without requiring 30 manual bookings.
4. As A, go to **Pricing → Upgrade to Pro**. First dismiss Checkout and confirm it does not grant Pro. Resume and use a Razorpay-supported test payment method. Check the captured ₹299 payment, webhook delivery and paid-through date. A pending mandate alone does not grant Pro. B should remain Free. Cancelling the subscription stops future renewals without removing the paid period.
5. Book a Pro visit, enable the reminder and choose **Pay online**. The slot is reserved first. If Checkout closes, the customer can retry from **My bookings** or pay at the venue. After a verified test payment, cancel or reject the visit and check the refund status in History. Pending refunds can be retried.

## Booking, privacy and billing rules

- All dates and times use **Asia/Kolkata (IST)**. One business has one calendar. Starts are spaced 30 minutes from opening; the full service must fit before closing. Pending and confirmed visits hold their time. PostgreSQL exclusion constraints prevent partial as well as exact overlaps for the business and for each customer across businesses. Adjacent visits are allowed.
- A database trigger locks the business row before checking hours, holidays, future time and the **appointment month's** Free limit. Pending, confirmed and completed visits count. Rejection and cancellation release capacity. Rescheduling rechecks availability and requests fresh approval; the original service, price, duration and payment are kept. Only completed visits count toward earnings.
- Signup creates a fixed customer or owner profile. User-editable metadata cannot change that role later. RLS and scoped database functions enforce access. Public discovery returns only listing details and free times. Private notes are keyed by customer account, not phone number, and are only readable by that business's owner with active Pro.
- The UI refreshes on changes, focus and every 30 seconds while visible. Reminders are **in-app** for confirmed, enabled visits in the next 24 hours; there is no email, SMS or background notification service.
- The server binds checkouts to the authenticated payer and stored business or appointment. It verifies HMAC signatures, fetches the captured payment from Razorpay and checks amount, currency and order or subscription. A unique payment ledger and the provider's absolute cycle end prevent duplicate callbacks from extending access. Subscriptions renew monthly for up to 120 cycles unless cancelled. Access expires without a new verified charge. All test orders use the configured merchant account.

## Local tests and troubleshooting

- `npm test` runs the SQL migrations in PGlite with stub Auth identities, checks RLS, scheduling and billing, and tests the Edge Function handlers with mock provider responses. It does not contact a hosted project or charge a card. `npm run build` type-checks and builds the UI. With Deno installed, run `deno check supabase/functions/payments/index.ts supabase/functions/razorpay-webhook/index.ts`.
- **Connect your Supabase project** means the browser settings are missing or invalid. **Unable to load Slotly** usually means the project URL/key, Data API or migrations need attention. A failed connection never falls back to sample data.
- **Email not received:** check Auth logs, redirect URLs, SMTP delivery and email rate limits. **Payment still pending:** check the Razorpay test payment's capture status, subscription cycle, webhook delivery and Supabase function logs before retrying. Never grant Pro based on a browser callback or edit the payment ledger manually.

## Maintenance

[CI](.github/workflows/ci.yml) runs on every push and pull request. To reproduce the checks locally:

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npm audit --audit-level=high
```

[Dependabot](.github/dependabot.yml) checks npm and GitHub Actions weekly once the configuration is on the default branch. Version updates have a seven-day cooldown. Keep Vite and its React plugin together; upgrade other dependencies one major at a time. After each upgrade, check customer booking and owner management on mobile and desktop.

**Node 24 migration target: March 2027**, before Node 22 reaches end of life in April 2027. Keep `@types/node` on 22 until then. In the migration, update `.nvmrc`, `engines.node`, the hosting runtime and `@types/node` to 24 together, regenerate the lockfile, then repeat the checks above and the deployment smoke tests.

---

## Architecture & Repository Map

```mermaid
flowchart TD
    root["time-slot-booking-"]
    root --> n0["src/ (26 files): Core source"]
    root --> n1["public/ (11 files): Project file"]
    root --> n2["supabase/ (11 files): Supabase schema"]
    root --> n3["tests/ (3 files): Automated tests"]
    root --> n4[".github/ (2 files): GitHub Actions workflows"]
    root --> n5["samples/ (1 files): Project file"]
    root --> ci[".github Workflows (CI)"]
```
