// Account emails: welcome (first time in a workspace) and payment received (invoice attached).
// Same light UXONIC look as the website's sign-in emails; works on phones.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { escapeHtml as esc } from './http.ts';
import { sendEmail } from './email.ts';
import { toBase64 } from './load-document.ts';
import { inr } from './billing-format.ts';
import { METHOD_LABEL, SELLER, buildSubscriptionInvoicePdf, day, invoiceFileName, periodLabel, type InvoiceData } from './subscription-invoice.ts';

const SITE = 'https://www.uxonicdigital.com';
export const appUrl = () => (Deno.env.get('APP_URL') ?? 'https://books.uxonicdigital.com').replace(/\/$/, '');

/** The product a plan sells: suite plans are "UXONIC Books"; app plans carry their own name. */
export const productOf = (plan: { kind?: string | null; name: string }) => (plan.kind === 'app' ? plan.name : 'UXONIC Books');

export function brandEmail(o: {
  preheader: string; badge: string; heading: string; paragraphs: string[]; html?: string;
  button?: { label: string; url: string }; after?: string[];
}) {
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4E4E58;">${esc(t).replace(/\n/g, '<br>')}</p>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(o.heading)}</title>
<style>
  body{margin:0;padding:0;background:#F6F6F2;-webkit-text-size-adjust:100%;}
  @media (max-width:520px){ .wrap{padding:20px 12px !important;} .card{padding:28px 20px !important;border-radius:18px !important;}
    h1{font-size:22px !important;} .btn a{display:block !important;} .kv td{display:block !important;width:auto !important;text-align:left !important;padding:2px 0 !important;} .kv tr td:last-child{padding-bottom:10px !important;} }
</style></head>
<body style="margin:0;padding:0;background:#F6F6F2;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F6F6F2;"><tr><td class="wrap" align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
  <tr><td style="padding:0 4px 18px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="width:40px;height:40px;"><img src="${SITE}/images/nav-logo-sm.png" width="40" height="40" alt="UX" style="display:block;width:40px;height:40px;border:0;border-radius:12px;background:#111114;"></td>
    <td style="padding-left:12px;font-family:'Inter Tight',Inter,Arial,sans-serif;"><div style="font-size:15px;font-weight:700;letter-spacing:.14em;color:#111114;">UXONIC</div><div style="font-size:12px;color:#8C8C95;">Books</div></td>
  </tr></table></td></tr>
  <tr><td class="card" style="background:#FFFFFF;border:1px solid #E8E7E1;border-radius:22px;padding:36px 32px;font-family:Inter,Arial,sans-serif;">
    <div style="display:inline-block;background:#E4FF1A;color:#111114;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:18px;">${esc(o.badge)}</div>
    <h1 style="margin:0 0 14px;font-family:'Inter Tight',Inter,Arial,sans-serif;font-size:25px;line-height:1.25;color:#111114;font-weight:700;letter-spacing:-.02em;">${esc(o.heading)}</h1>
    ${o.paragraphs.map(p).join('')}
    ${o.html ?? ''}
    ${o.button ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px;"><tr><td class="btn" align="left">
      <a href="${esc(o.button.url)}" target="_blank" style="display:inline-block;background:#111114;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:14px 26px;border-radius:999px;text-align:center;">${esc(o.button.label)}</a></td></tr></table>` : ''}
    ${(o.after ?? []).length ? `<div style="margin-top:22px;padding-top:18px;border-top:1px solid #E8E7E1;">${(o.after ?? []).map((t) => `<p style="margin:0 0 8px;font-size:13px;line-height:1.55;color:#8C8C95;">${esc(t)}</p>`).join('')}</div>` : ''}
  </td></tr>
  <tr><td align="center" style="padding:20px 8px 0;font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.6;color:#8C8C95;">
    ${esc(SELLER.name)} · Karur, Tamil Nadu<br>
    <a href="mailto:${SELLER.email}" style="color:#8C8C95;">${SELLER.email}</a> · WhatsApp ${esc(SELLER.phone)}
  </td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.heading, '', ...o.paragraphs, ...(o.button ? ['', `${o.button.label}: ${o.button.url}`] : []), ...(o.after?.length ? ['', ...o.after] : []),
    '', `${SELLER.name} · ${SELLER.email} · ${SELLER.phone}`].join('\n');
  return { html, text };
}

const steps = (items: [string, string][]) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px;">
    ${items.map(([t, d], i) => `<tr><td style="width:34px;vertical-align:top;padding:8px 0;"><div style="width:26px;height:26px;border-radius:50%;background:#F6F6F2;border:1px solid #E8E7E1;text-align:center;line-height:26px;font-size:12px;font-weight:700;color:#111114;">${i + 1}</div></td>
      <td style="padding:8px 0;font-size:14px;line-height:1.5;color:#4E4E58;"><b style="color:#111114;">${esc(t)}</b><br>${esc(d)}</td></tr>`).join('')}
  </table>`;

const START: Record<string, [string, string][]> = {
  'UXONIC Books': [
    ['Add your business details', 'Settings → Business: logo, address, GSTIN and bank / UPI for invoices.'],
    ['Bring in your customers', 'Add contacts or import a list, then track leads in CRM.'],
    ['Send your first invoice', 'Billing → New invoice. Share it on WhatsApp or email as a PDF.'],
    ['Invite your team', 'Settings → Team. Everyone gets their own login and permissions.'],
  ],
  'UXONIC CRM': [
    ['Add your first leads', 'CRM → Leads. Add from a call, WhatsApp or walk-in.'],
    ['Set follow-ups', 'Never miss a call back — reminders show on your dashboard.'],
    ['Move deals through your pipeline', 'Drag deals from New to Won and see what is coming in.'],
    ['Invite your sales team', 'Settings → Team.'],
  ],
  'UXONIC Billing': [
    ['Add your business details', 'Settings → Business: logo, GSTIN and bank / UPI.'],
    ['Add customers and items', 'Save them once, reuse on every invoice.'],
    ['Send your first GST invoice', 'Share as a PDF on WhatsApp or email and record payments.'],
  ],
  'UXONIC ERP': [
    ['Add your products', 'ERP → Products with stock and price.'],
    ['Record purchases and sales', 'Stock updates by itself.'],
    ['Watch low stock', 'Get alerted before you run out.'],
  ],
  'UXONIC HR': [
    ['Add your employees', 'HR → Employees with salary and joining date.'],
    ['Turn on check-in', 'Staff check in from their phone; set your office location.'],
    ['Run payroll', 'HR → Payroll creates payslips from attendance.'],
  ],
};

type WelcomeInput = { firstName: string | null; orgName: string; slug: string; product: string; planName: string; trialEndsAt: string | null; owner: boolean; invitedBy: string | null };

export function welcomeEmail(w: WelcomeInput) {
  const hi = w.firstName ? `Hi ${w.firstName},` : 'Hi,';
  const url = `${appUrl()}/${w.slug}`;
  if (!w.owner) {
    return {
      subject: `Welcome to ${w.orgName} on ${w.product}`,
      ...brandEmail({
        preheader: `You're in. Open ${w.orgName} any time at books.uxonicdigital.com`,
        badge: 'Welcome', heading: `You're in, welcome to ${w.orgName}`,
        paragraphs: [hi, `${w.invitedBy ? `${w.invitedBy} added you` : 'You have been added'} to ${w.orgName} on ${w.product}. Sign in with this email address any time, on your phone or computer.`],
        button: { label: `Open ${w.orgName}`, url },
        after: ['Tip: add books.uxonicdigital.com to your phone home screen for one-tap access.', `Need help? Reply to this email or WhatsApp ${SELLER.phone}.`],
      }),
    };
  }
  const planText = w.planName === w.product ? '' : ` of the ${w.planName} plan`;
  const trial = w.trialEndsAt ? `Your free trial${planText} runs until ${day(w.trialEndsAt)} — no card needed.` : planText ? `You're on the ${w.planName} plan.` : '';
  return {
    subject: `Welcome to ${w.product}, ${w.orgName} is ready`,
    ...brandEmail({
      preheader: `${w.orgName} is set up. Here's how to get started in 10 minutes.`,
      badge: 'Welcome', heading: `Welcome to ${w.product} 🎉`,
      paragraphs: [hi, `Thank you for choosing ${w.product}. Your workspace ${w.orgName} is ready. ${trial}`, 'Here is how to get started:'],
      html: steps(START[w.product] ?? START['UXONIC Books']),
      button: { label: 'Open my workspace', url },
      after: [
        `Your workspace link: ${url}`,
        `Need a hand setting up? Reply to this email or WhatsApp ${SELLER.phone} — we help you set it up for free.`,
      ],
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Payment received
// ---------------------------------------------------------------------------------------------
export type LoadedPayment = InvoiceData & { id: string; org_id: string; slug: string; receipt_sent_at: string | null; recipients: { email: string; name: string | null }[] };

export async function loadPayment(db: SupabaseClient, paymentId: string): Promise<LoadedPayment | null> {
  const { data: p } = await db.from('subscription_payments')
    .select('id, org_id, invoice_no, plan_code, amount_paise, status, paid_at, created_at, method, cycle, reference, rzp_payment_id, period_start, period_end, recorded_by, receipt_sent_at')
    .eq('id', paymentId).maybeSingle();
  if (!p || !p.invoice_no) return null;
  const [{ data: org }, { data: plan }, { data: admins }] = await Promise.all([
    db.from('organizations').select('name, slug, email, phone, gstin, state_code, address, created_by').eq('id', p.org_id).maybeSingle(),
    db.from('plans').select('name, kind').eq('code', p.plan_code).maybeSingle(),
    db.from('memberships').select('user_id, role, profiles(email, full_name)').eq('org_id', p.org_id).eq('status', 'active').eq('role', 'admin'),
  ]);
  if (!org || !plan) return null;
  // The person who paid first, then the workspace owner, then other admins (max 4).
  type M = { user_id: string; profiles: { email: string | null; full_name: string | null } | null };
  const list = ((admins ?? []) as unknown as M[]).filter((m) => m.profiles?.email);
  const rank = (m: M) => (m.user_id === p.recorded_by ? 0 : m.user_id === org.created_by ? 1 : 2);
  const recipients = list.sort((a, b) => rank(a) - rank(b)).slice(0, 4).map((m) => ({ email: String(m.profiles!.email), name: m.profiles!.full_name }));
  if (!recipients.length && org.email) recipients.push({ email: String(org.email), name: null });
  return {
    id: p.id, org_id: p.org_id, slug: org.slug, receipt_sent_at: p.receipt_sent_at, recipients,
    invoice_no: p.invoice_no, paid_at: p.paid_at ?? p.created_at, product: productOf(plan), plan_name: plan.name,
    cycle: p.cycle === 'yearly' ? 'yearly' : 'monthly', period_start: p.period_start, period_end: p.period_end,
    amount_paise: p.amount_paise, method: p.method ?? 'other', reference: p.rzp_payment_id ?? p.reference, status: p.status,
    bill_to: { name: org.name, email: org.email, phone: org.phone, gstin: org.gstin, state_code: org.state_code, address: (org.address ?? {}) as Record<string, string> },
  };
}

export function paymentEmail(p: LoadedPayment, firstName: string | null) {
  const hi = firstName ? `Congratulations ${firstName}!` : 'Congratulations!';
  const until = p.period_end ? day(new Date(new Date(p.period_end).getTime() - 864e5).toISOString()) : null;
  const rows: [string, string][] = [
    ['Invoice', p.invoice_no],
    ['Plan', `${p.product} — ${p.plan_name} (${p.cycle === 'yearly' ? 'yearly' : 'monthly'})`],
    ['Period', periodLabel(p)],
    ['Paid on', day(p.paid_at)],
    ['Payment', `${METHOD_LABEL[p.method] ?? p.method}${p.reference ? ` · ${p.reference}` : ''}`],
  ];
  const table = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px;background:#F6F6F2;border-radius:16px;">
      <tr><td style="padding:18px 20px 6px;font-size:12px;color:#8C8C95;">Amount paid</td></tr>
      <tr><td style="padding:0 20px 14px;font-family:'Inter Tight',Inter,Arial,sans-serif;font-size:30px;font-weight:700;color:#111114;letter-spacing:-.02em;">${esc(inr(p.amount_paise / 100))} <span style="display:inline-block;vertical-align:middle;font-family:Inter,Arial,sans-serif;font-size:12px;font-weight:600;color:#1E8E4F;background:#E3F5E8;border-radius:999px;padding:3px 10px;">PAID</span></td></tr>
      <tr><td style="padding:0 20px 16px;">
        <table class="kv" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E8E7E1;">
          ${rows.map(([k, v]) => `<tr><td style="padding:9px 0;font-size:13px;color:#8C8C95;width:90px;vertical-align:top;">${esc(k)}</td><td style="padding:9px 0;font-size:13.5px;color:#111114;font-weight:500;text-align:right;">${esc(v)}</td></tr>`).join('')}
        </table>
      </td></tr>
    </table>`;
  return {
    subject: `Payment received — ${p.product} ${p.plan_name} · Invoice ${p.invoice_no}`,
    ...brandEmail({
      preheader: `We received ${inr(p.amount_paise / 100)}. ${until ? `You're all set until ${until}.` : ''} Invoice attached.`,
      badge: 'Payment received', heading: 'Thank you, your plan is active 🎉',
      paragraphs: [hi, `We've received your payment for ${p.bill_to.name}. ${until ? `Your ${p.plan_name} plan is active until ${until}.` : `Your ${p.plan_name} plan is active.`} Your invoice is attached as a PDF.`],
      html: table,
      button: { label: 'Open my workspace', url: `${appUrl()}/${p.slug}` },
      after: [
        'You can download this invoice any time from Settings → Subscription.',
        `Questions about billing? Reply to this email or WhatsApp ${SELLER.phone}.`,
      ],
    }),
  };
}

/**
 * Emails the invoice for a payment once (the browser and the Razorpay webhook may both ask).
 * resend = true sends again (owner's panel "Resend invoice").
 */
export async function sendPaymentReceipt(db: SupabaseClient, paymentId: string, { resend = false } = {}): Promise<'sent' | 'already' | 'not_found' | 'no_recipient' | 'failed'> {
  if (!resend) {
    const { data: claimed } = await db.from('subscription_payments').update({ receipt_sent_at: new Date().toISOString() })
      .eq('id', paymentId).eq('status', 'captured').is('receipt_sent_at', null).select('id');
    if (!claimed?.length) return 'already';
  }
  const release = () => db.from('subscription_payments').update({ receipt_sent_at: null }).eq('id', paymentId);
  const p = await loadPayment(db, paymentId);
  if (!p) { await release(); return 'not_found'; }
  if (!p.recipients.length) { await release(); return 'no_recipient'; }
  const pdf = await buildSubscriptionInvoicePdf(p);
  const attachments = [{ filename: invoiceFileName(p.invoice_no), content: toBase64(pdf) }];
  let ok = false;
  for (const r of p.recipients) {
    const mail = paymentEmail(p, r.name?.split(' ')[0] ?? null);
    if (await sendEmail({ to: r.email, subject: mail.subject, html: mail.html, text: mail.text, replyTo: SELLER.email, attachments })) ok = true;
  }
  if (!ok) { await release(); return 'failed'; }
  if (resend) await db.from('subscription_payments').update({ receipt_sent_at: new Date().toISOString() }).eq('id', paymentId);
  return 'sent';
}
