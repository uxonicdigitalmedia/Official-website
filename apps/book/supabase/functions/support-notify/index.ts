// POST /functions/v1/support-notify  { ticket_id }
// Caller: the customer who just wrote (their JWT). Reads the ticket AS the caller (RLS: only
// its author or a workspace admin can see it) and emails the latest message to UXONIC support.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PUBLIC_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { corsHeaders, json } from '../_shared/http.ts';
import { sendEmail } from '../_shared/email.ts';
import { simpleEmail } from '../_shared/simple-email.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json(req, 401, { error: 'not_authenticated' });
  let ticketId = '';
  try { ticketId = String((await req.json()).ticket_id ?? ''); } catch { /* invalid */ }
  if (!/^[0-9a-f-]{36}$/i.test(ticketId)) return json(req, 400, { error: 'invalid_input' });

  const db = createClient(SUPABASE_URL(), PUBLIC_KEY(), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser();
  if (!u.user) return json(req, 401, { error: 'not_authenticated' });

  const { data: t } = await db.from('support_tickets').select('id, subject, body, org_id, created_at').eq('id', ticketId).maybeSingle();
  if (!t) return json(req, 404, { error: 'not_found' });
  const [{ data: org }, { data: last }] = await Promise.all([
    db.from('organizations').select('name, phone').eq('id', t.org_id).single(),
    db.from('support_messages').select('body, author_kind, created_at').eq('ticket_id', t.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const isFollowUp = !!last && last.author_kind === 'customer';
  const message = isFollowUp ? last!.body : t.body;
  const to = Deno.env.get('SUPPORT_EMAIL') ?? 'info@uxonicdigital.com';
  const mail = simpleEmail({
    heading: `${isFollowUp ? 'New reply' : 'New support request'}: ${t.subject}`,
    paragraphs: [
      `From ${u.user.email ?? 'a customer'} · ${org?.name ?? ''}${org?.phone ? ` · ${org.phone}` : ''}`,
      message,
      'Answer it in Admin → UXONIC Books → Support (the reply reaches the customer in the app and by email).',
    ],
    footer: 'UXONIC Books support inbox',
  });
  const ok = await sendEmail({ to, subject: `[Support] ${t.subject} — ${org?.name ?? ''}`, ...mail, replyTo: u.user.email ?? null });
  return json(req, 200, { emailed: ok });
});
