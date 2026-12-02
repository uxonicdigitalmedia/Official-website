// POST /functions/v1/account-email
//   { action: 'welcome' }                        signed-in user → welcome email, once per user
//   { action: 'invoice_pdf', payment_id }         signed-in user with org.billing.manage → invoice PDF
//   { action: 'receipt', payment_id, resend? }    UXONIC's own server (x-platform-key) → email the invoice
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PUBLIC_KEY, SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { corsHeaders, json } from '../_shared/http.ts';
import { sendEmail } from '../_shared/email.ts';
import { loadPayment, productOf, sendPaymentReceipt, welcomeEmail } from '../_shared/account-emails.ts';
import { buildSubscriptionInvoicePdf, invoiceFileName } from '../_shared/subscription-invoice.ts';

const UUID = /^[0-9a-f-]{36}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  let body: { action?: string; payment_id?: string; resend?: boolean };
  try { body = await req.json(); } catch { return json(req, 400, { error: 'invalid_input' }); }
  const server = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });

  // ---------- UXONIC's server (owner's panel): email an invoice ----------
  if (body.action === 'receipt') {
    const key = req.headers.get('x-platform-key') ?? '';
    if (!key || !UUID.test(body.payment_id ?? '')) return json(req, 400, { error: 'invalid_input' });
    const probe = createClient(SUPABASE_URL(), PUBLIC_KEY(), { global: { headers: { 'x-platform-key': key } }, auth: { persistSession: false } });
    const { data: ok } = await probe.rpc('platform_check');
    if (ok !== true) return json(req, 403, { error: 'forbidden' });
    const status = await sendPaymentReceipt(server, body.payment_id!, { resend: !!body.resend });
    return json(req, 200, { status });
  }

  // ---------- signed-in users ----------
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json(req, 401, { error: 'not_authenticated' });
  const user = createClient(SUPABASE_URL(), PUBLIC_KEY(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await user.auth.getUser();
  if (!u.user) return json(req, 401, { error: 'not_authenticated' });

  if (body.action === 'invoice_pdf') {
    if (!UUID.test(body.payment_id ?? '')) return json(req, 400, { error: 'invalid_input' });
    const { data: pay } = await server.from('subscription_payments').select('org_id').eq('id', body.payment_id!).maybeSingle();
    if (!pay) return json(req, 404, { error: 'not_found' });
    const { data: allowed } = await user.rpc('has_permission', { p_org: pay.org_id, p_perm: 'org.billing.manage' });
    if (!allowed) return json(req, 403, { error: 'forbidden' });
    const p = await loadPayment(server, body.payment_id!);
    if (!p) return json(req, 404, { error: 'not_found' });
    const pdf = await buildSubscriptionInvoicePdf(p);
    return new Response(pdf.slice(), {
      headers: { ...corsHeaders(req), 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${invoiceFileName(p.invoice_no)}"`, 'Cache-Control': 'no-store' },
    });
  }

  if (body.action === 'welcome') {
    const email = u.user.email;
    if (!email) return json(req, 200, { status: 'no_email' });
    // Their first (oldest) active workspace
    const { data: ms } = await server.from('memberships')
      .select('org_id, role, invited_by, created_at, organizations(name, slug, created_by)')
      .eq('user_id', u.user.id).eq('status', 'active').order('created_at').limit(1);
    type Row = { org_id: string; role: string; invited_by: string | null; organizations: { name: string; slug: string; created_by: string | null } | null };
    const m = (ms?.[0] ?? null) as unknown as Row | null;
    if (!m?.organizations) return json(req, 200, { status: 'no_workspace' }); // they'll get it once they create / join one

    const { data: claimed } = await server.from('email_log').insert({ user_id: u.user.id, kind: 'welcome' }).select('user_id');
    if (!claimed?.length) return json(req, 200, { status: 'already' });

    const [{ data: profile }, { data: sub }, { data: inviter }] = await Promise.all([
      server.from('profiles').select('full_name').eq('id', u.user.id).maybeSingle(),
      server.from('subscriptions').select('status, trial_ends_at, plan_code, plans(name, kind)').eq('org_id', m.org_id).maybeSingle(),
      m.invited_by ? server.from('profiles').select('full_name, email').eq('id', m.invited_by).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const plan = (sub?.plans ?? { name: 'Starter', kind: 'suite' }) as unknown as { name: string; kind: string };
    const name = (profile?.full_name ?? u.user.user_metadata?.full_name ?? u.user.user_metadata?.name ?? '') as string;
    const mail = welcomeEmail({
      firstName: name ? name.split(' ')[0] : null,
      orgName: m.organizations.name, slug: m.organizations.slug, product: productOf(plan), planName: plan.name,
      trialEndsAt: sub?.status === 'trialing' ? sub.trial_ends_at : null,
      owner: m.organizations.created_by === u.user.id,
      invitedBy: (inviter as { full_name?: string | null; email?: string | null } | null)?.full_name ?? (inviter as { email?: string | null } | null)?.email ?? null,
    });
    const sent = await sendEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text, replyTo: 'info@uxonicdigital.com' });
    if (!sent) {
      await server.from('email_log').delete().eq('user_id', u.user.id).eq('kind', 'welcome').eq('ref', '');
      return json(req, 200, { status: 'failed' });
    }
    return json(req, 200, { status: 'sent' });
  }
  return json(req, 400, { error: 'invalid_input' });
});
