// POST /functions/v1/billing-checkout — pay for UXONIC Books online (Razorpay).
//   { action: 'status' }                                   → { enabled }
//   { action: 'create', org_id, plan, cycle }               → order details for Razorpay Checkout
//   { action: 'verify', order_id, payment_id, signature }   → { current_period_end }
// Caller: a workspace member with org.billing.manage (their JWT). The price always comes
// from the plans table, never from the browser.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PUBLIC_KEY, SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { corsHeaders, json } from '../_shared/http.ts';
import { createOrder, rzpKeys, validCheckoutSignature } from '../_shared/razorpay.ts';
import { sendPaymentReceipt } from '../_shared/account-emails.ts';

const UUID = /^[0-9a-f-]{36}$/i;

// Send the invoice email after the response, so the customer isn't kept waiting.
function background(task: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const safe = task.catch((e) => console.error('payment receipt failed', e));
  if (rt?.waitUntil) rt.waitUntil(safe); else return safe;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json(req, 401, { error: 'not_authenticated' });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(req, 400, { error: 'invalid_input' }); }

  const keys = rzpKeys();
  if (body.action === 'status') return json(req, 200, { enabled: !!keys });
  if (!keys) return json(req, 503, { error: 'payments_not_enabled' });

  const user = createClient(SUPABASE_URL(), PUBLIC_KEY(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await user.auth.getUser();
  if (!u.user) return json(req, 401, { error: 'not_authenticated' });
  const server = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });

  if (body.action === 'create') {
    const orgId = String(body.org_id ?? '');
    const planCode = String(body.plan ?? '');
    const cycle = body.cycle === 'yearly' ? 'yearly' : body.cycle === 'monthly' ? 'monthly' : '';
    if (!UUID.test(orgId) || !/^[a-z][a-z0-9_]{1,30}$/.test(planCode) || !cycle) return json(req, 400, { error: 'invalid_input' });
    const { data: allowed } = await user.rpc('has_permission', { p_org: orgId, p_perm: 'org.billing.manage' });
    if (!allowed) return json(req, 403, { error: 'forbidden' });
    const [{ data: plan }, { data: org }] = await Promise.all([
      user.from('plans').select('code, name, price_monthly_paise, price_yearly_paise').eq('code', planCode).eq('is_active', true).maybeSingle(),
      user.from('organizations').select('name, email, phone').eq('id', orgId).maybeSingle(),
    ]);
    if (!plan || !org) return json(req, 400, { error: 'invalid_input' });
    const amount = cycle === 'yearly' ? plan.price_yearly_paise : plan.price_monthly_paise;
    if (!amount || amount < 100) return json(req, 400, { error: 'invalid_input' });
    const order = await createOrder(keys, amount, `books-${orgId.slice(0, 8)}-${Date.now()}`, { org_id: orgId, plan: planCode, cycle });
    if (!order) return json(req, 502, { error: 'payment_provider_error' });
    const { error } = await server.rpc('checkout_create', { p_order: order.id, p_org: orgId, p_plan: planCode, p_cycle: cycle, p_amount: amount, p_user: u.user.id });
    if (error) { console.error('checkout_create failed', error); return json(req, 500, { error: 'generic' }); }
    return json(req, 200, {
      key_id: keys.id, order_id: order.id, amount, currency: 'INR',
      description: `${plan.name} — ${cycle === 'yearly' ? '1 year' : '1 month'}`, org_name: org.name,
      prefill: { email: u.user.email ?? org.email ?? '', contact: org.phone ?? '' },
    });
  }

  if (body.action === 'verify') {
    const orderId = String(body.order_id ?? ''), paymentId = String(body.payment_id ?? ''), signature = String(body.signature ?? '');
    if (!/^order_\w+$/.test(orderId) || !/^pay_\w+$/.test(paymentId) || !signature) return json(req, 400, { error: 'invalid_input' });
    if (!(await validCheckoutSignature(keys.secret, orderId, paymentId, signature))) return json(req, 400, { error: 'invalid_signature' });
    const { data, error } = await server.rpc('checkout_complete', { p_order: orderId, p_rzp_payment: paymentId });
    if (error) { console.error('checkout_complete failed', error); return json(req, 500, { error: 'generic' }); }
    if (data?.payment_id) await background(sendPaymentReceipt(server, data.payment_id)); // once, even if the webhook also asks
    return json(req, 200, data);
  }
  return json(req, 400, { error: 'invalid_input' });
});
