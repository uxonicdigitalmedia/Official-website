// POST /functions/v1/billing-daily — run once a day by the scheduler (x-cron-secret).
// Marks overdue invoices, expires old quotations, and emails automatic payment reminders
// (only for workspaces that switched them on in Billing defaults).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { sendEmail } from '../_shared/email.ts';
import { buildDocumentPdf } from '../_shared/document-pdf.ts';
import { documentEmail } from '../_shared/document-email.ts';
import { fileName, loadDocument, toBase64 } from '../_shared/load-document.ts';

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (req.method !== 'POST' || !secret || !same(req.headers.get('x-cron-secret') ?? '', secret)) return new Response('Unauthorized', { status: 401 });
  const db = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });
  const { data, error } = await db.rpc('billing_daily');
  if (error) { console.error('billing_daily failed', error); return new Response(JSON.stringify({ error: 'failed' }), { status: 500 }); }
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  let sent = 0;
  for (const row of (data ?? []) as { invoice_id: string; email: string }[]) {
    const doc = await loadDocument(db, 'invoice', row.invoice_id);
    if (!doc || !doc.number) continue;
    const pdf = await buildDocumentPdf(doc);
    const mail = documentEmail({
      kind: 'invoice', reminder: true, orgName: doc.org.name, customer: doc.bill_to.name ?? 'there', number: doc.number,
      total: doc.totals.total, balance: doc.totals.total - doc.amount_paid, dueDate: doc.due_date, link: `${appUrl}/d/${doc.share_token}`,
    });
    if (await sendEmail({ to: row.email, ...mail, replyTo: doc.org.email, attachments: [{ filename: fileName(doc), content: toBase64(pdf) }] })) sent++;
  }
  return new Response(JSON.stringify({ reminders: (data ?? []).length, emails: sent }), { headers: { 'Content-Type': 'application/json' } });
});
