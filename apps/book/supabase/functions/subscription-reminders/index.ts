// POST /functions/v1/subscription-reminders — once a day (Supabase Cron, x-cron-secret).
// Emails workspace admins when a trial is ending or has ended, and when a paid month is due
// or overdue. subscription_reminders_due() returns each (workspace, kind, date) only once.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { sendEmail } from '../_shared/email.ts';
import { sameSecret, simpleEmail } from '../_shared/simple-email.ts';

type Row = { org_id: string; kind: 'trial_ending' | 'trial_ended' | 'renewal_due' | 'lapsed'; due_at: string; email: string; name: string | null; org_name: string; slug: string; plan_name: string };
const day = (iso: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !sameSecret(req.headers.get('x-cron-secret') ?? '', Deno.env.get('CRON_SECRET') ?? '')) {
    return new Response('Unauthorized', { status: 401 });
  }
  const db = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });
  const { data, error } = await db.rpc('subscription_reminders_due');
  if (error) { console.error('subscription_reminders_due failed', error); return new Response(JSON.stringify({ error: 'failed' }), { status: 500 }); }
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  let sent = 0;
  for (const r of (data ?? []) as Row[]) {
    const hi = r.name ? `Hi ${r.name.split(' ')[0]},` : 'Hi,';
    const link = { label: 'See plans and pay', url: `${appUrl}/${r.slug}/settings/subscription` };
    const pay = 'Pay by UPI or bank transfer and send the receipt to info@uxonicdigital.com or WhatsApp +91 98430 21717 — we activate it the same working day.';
    const copy = {
      trial_ending: { subject: `Your UXONIC Books trial ends on ${day(r.due_at)}`, heading: 'Your free trial ends soon',
        paragraphs: [hi, `The ${r.plan_name} trial for ${r.org_name} ends on ${day(r.due_at)}. Choose a plan to keep working without a break — your data stays exactly as it is.`, pay] },
      trial_ended: { subject: `Your UXONIC Books trial has ended`, heading: 'Your free trial has ended',
        paragraphs: [hi, `The trial for ${r.org_name} ended on ${day(r.due_at)}. Your data is safe and you can still view and export it. Choose a plan to start working again.`, pay] },
      renewal_due: { subject: `${r.plan_name}: renewal due on ${day(r.due_at)}`, heading: 'Your plan renews soon',
        paragraphs: [hi, `${r.org_name} is paid until ${day(r.due_at)}. Renew before then to keep working without a break.`, pay] },
      lapsed: { subject: `${r.plan_name}: payment overdue`, heading: 'Your plan has ended',
        paragraphs: [hi, `The paid period for ${r.org_name} ended on ${day(r.due_at)}, so the workspace is read-only for now. Your data is safe — renew to start working again.`, pay] },
    }[r.kind];
    const mail = simpleEmail({ heading: copy.heading, paragraphs: copy.paragraphs, button: link });
    if (await sendEmail({ to: r.email, subject: copy.subject, ...mail, replyTo: 'info@uxonicdigital.com' })) sent++;
  }
  return new Response(JSON.stringify({ reminders: (data ?? []).length, emails: sent }), { headers: { 'Content-Type': 'application/json' } });
});
