// POST /functions/v1/razorpay-webhook — Razorpay calls this for payment.captured / order.paid.
// Makes sure a payment is recorded even if the customer closed the browser before
// billing-checkout could verify it. Signed with RAZORPAY_WEBHOOK_SECRET; idempotent.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { validWebhookSignature } from '../_shared/razorpay.ts';
import { sendPaymentReceipt } from '../_shared/account-emails.ts';

// Send the invoice email after the response, so the customer isn't kept waiting.
function background(task: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const safe = task.catch((e) => console.error('payment receipt failed', e));
  if (rt?.waitUntil) rt.waitUntil(safe); else return safe;
}


Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';
  const raw = await req.text();
  if (!secret || !(await validWebhookSignature(secret, raw, req.headers.get('x-razorpay-signature') ?? ''))) {
    return new Response('Invalid signature', { status: 401 });
  }
  const event = JSON.parse(raw) as { event: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; status: string } } } };
  const eventId = req.headers.get('x-razorpay-event-id') ?? '';
  const db = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });

  if (eventId) {
    const { error: dup } = await db.from('webhook_events').insert({ id: eventId, provider: 'razorpay', event: event.event, payload: event });
    if (dup) {
      // Seen before: done, unless the earlier attempt failed and Razorpay is retrying it.
      const { data: seen } = await db.from('webhook_events').select('processed_at').eq('id', eventId).maybeSingle();
      if (seen?.processed_at) return new Response('ok (duplicate)', { status: 200 });
    }
  }
  const p = event.payload?.payment?.entity;
  if ((event.event === 'payment.captured' || event.event === 'order.paid') && p?.order_id && p.id) {
    const { data: done, error } = await db.rpc('checkout_complete', { p_order: p.order_id, p_rzp_payment: p.id, p_amount: p.amount });
    if (!error && done?.payment_id) await background(sendPaymentReceipt(db, done.payment_id)); // no-op if already emailed
    if (error && !/order/.test(error.hint ?? '')) {
      console.error('checkout_complete failed', error);
      if (eventId) await db.from('webhook_events').update({ error: error.message }).eq('id', eventId);
      return new Response('error', { status: 500 }); // Razorpay retries
    }
  }
  if (eventId) await db.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', eventId);
  return new Response('ok', { status: 200 });
});
