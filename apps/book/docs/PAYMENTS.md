# Taking payments for UXONIC Books

Customers pay per month or per year. A payment adds one paid month or year after the current paid date. When the paid period ends, the workspace becomes read-only until they pay again.

Customers get reminder emails 5 days before the end and again after it. These come from the `subscription-reminders` job; see `scripts/setup-jobs.sh`.

## 1. Today: manual UPI / bank transfer

1. The customer pays you and sends the receipt to info@uxonicdigital.com or on WhatsApp.
2. In **Admin → UXONIC Books → Customers**, open the business and click **Record payment**.
   - The amount fills in from the plan.
   - "Start / extend the paid period" is ticked by default.

## 2. Online: Razorpay (after KYC)

The code is ready. Online payments stay off until the keys are set. Until then, the app shows the "Pay or change your plan" box with WhatsApp and email.

1. In the Razorpay Dashboard, go to **Account & Settings → API keys** and generate a key (Live mode after KYC; Test mode to try it first).
2. In **Webhooks**, add a webhook:
   - URL: `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`
   - Events: **payment.captured**
   - Choose a webhook secret.
3. Put the three keys in the website's `.env.local` (next to the other UXONIC Books keys). Don't paste the values into chat or into this repo.

   ```
   RAZORPAY_KEY_ID=rzp_test_xxx        # rzp_live_… after testing
   RAZORPAY_KEY_SECRET=xxx
   RAZORPAY_WEBHOOK_SECRET=xxx
   ```

   Then send them to UXONIC Books, where payments run (Supabase Edge Function secrets):

   ```bash
   bash scripts/razorpay-keys.sh
   ```

   Run it again whenever the keys change (for example test → live).

Once the secrets are set, **Settings → Subscription** in the app shows **Pay ₹… for 1 month / 1 year** on every plan, with a monthly/yearly switch. The manual box is hidden.

### How a payment flows

```
App  ── create ──▶ billing-checkout ── Razorpay order (price from the plans table) ──▶ checkout_orders
App  ◀── Razorpay Checkout (UPI / card / net banking)
App  ── verify ──▶ billing-checkout ── signature OK ──▶ checkout_complete()  → payment + paid period
Razorpay ── payment.captured ──▶ razorpay-webhook ──▶ checkout_complete()  (same payment is recorded once)
```

- The price never comes from the browser.
- `checkout_complete()` is idempotent. If the customer closes the tab after paying, the webhook still records the payment.
- Online payments appear in **Admin → UXONIC Books → Payments** as "Online (Razorpay)" and count towards revenue.

## Invoices and emails

Every received payment gets an invoice number, for example `UXB/2026-27/0001`. Numbering restarts every Indian financial year (April–March).

- **Online payments:** the customer is emailed a thank-you note with the invoice PDF attached as soon as the payment is confirmed. It is sent once, even if both the browser and the Razorpay webhook report the payment.
- **Manual payments:** in **Admin → UXONIC Books → Customers → Record payment**, "Email the invoice" is ticked by default. Use **Payments → Send / Resend invoice** for any payment.
- **Customers:** can download any invoice from **Settings → Subscription → Billing history**.
- **New users:** get a welcome email the first time they are inside a workspace (once per person). Owners get getting-started steps for their product (Books, CRM, Billing, ERP or HR). People who were invited get a short "you're in" note.

The invoice is a plain invoice with no GST lines, because UXONIC is not GST-registered yet. When you register, update `supabase/functions/_shared/subscription-invoice.ts` (GSTIN and tax lines).

Emails need `RESEND_API_KEY` in UXONIC Books. `bash scripts/setup-jobs.sh` sets it.
