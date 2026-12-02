// POST /functions/v1/billing-document  { kind, id, action: 'pdf' | 'email' | 'remind', to?, message? }
// Caller: a signed-in member. Everything is read with the caller's JWT, so RLS decides what they may open.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PUBLIC_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { corsHeaders, json } from '../_shared/http.ts';
import { sendEmail } from '../_shared/email.ts';
import { buildDocumentPdf } from '../_shared/document-pdf.ts';
import { documentEmail } from '../_shared/document-email.ts';
import { fileName, loadDocument, toBase64 } from '../_shared/load-document.ts';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json(req, 401, { error: 'not_authenticated' });

  let body: { kind?: string; id?: string; action?: string; to?: string; message?: string };
  try { body = await req.json(); } catch { return json(req, 400, { error: 'invalid_input' }); }
  const kind = body.kind === 'invoice' || body.kind === 'quotation' ? body.kind : null;
  const action = body.action === 'pdf' || body.action === 'email' || body.action === 'remind' ? body.action : null;
  if (!kind || !action || !/^[0-9a-f-]{36}$/i.test(body.id ?? '')) return json(req, 400, { error: 'invalid_input' });

  const db = createClient(SUPABASE_URL(), PUBLIC_KEY(), {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u } = await db.auth.getUser();
  if (!u.user) return json(req, 401, { error: 'not_authenticated' });

  const doc = await loadDocument(db, kind, body.id!);
  if (!doc) return json(req, 404, { error: 'not_found' });
  const pdf = await buildDocumentPdf(doc);

  if (action === 'pdf') {
    return new Response(pdf.slice(), {
      headers: { ...corsHeaders(req), 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName(doc)}"`, 'Cache-Control': 'no-store' },
    });
  }

  if (!doc.number || doc.status === 'void') return json(req, 409, { error: 'invalid_status' });
  if (action === 'remind' && (kind !== 'invoice' || doc.totals.total - doc.amount_paid <= 0)) return json(req, 409, { error: 'invalid_status' });
  const to = (body.to ?? doc.bill_email ?? '').trim().toLowerCase();
  if (!EMAIL.test(to)) return json(req, 400, { error: 'invalid_email' });

  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  const link = `${appUrl}/d/${doc.share_token}`;
  const mail = documentEmail({
    kind, reminder: action === 'remind', orgName: doc.org.name, customer: doc.bill_to.name ?? 'there', number: doc.number,
    total: doc.totals.total, balance: doc.totals.total - doc.amount_paid, dueDate: doc.due_date, link, message: body.message?.slice(0, 1000) ?? null,
  });
  const ok = await sendEmail({ to, ...mail, replyTo: doc.org.email ?? u.user.email, attachments: [{ filename: fileName(doc), content: toBase64(pdf) }] });
  if (!ok) return json(req, 502, { error: 'email_failed' });

  const table = kind === 'invoice' ? 'invoices' : 'quotations';
  await db.from(table).update(action === 'remind' ? { last_reminded_at: new Date().toISOString() } : { sent_at: new Date().toISOString() }).eq('id', body.id!);
  return json(req, 200, { sent: true, to });
});
