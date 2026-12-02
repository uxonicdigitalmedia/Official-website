// POST /functions/v1/task-reminders — run every 5 minutes by a scheduler (Supabase Cron).
// Auth: header `x-cron-secret: <CRON_SECRET>` (not a user JWT). Uses the service role to call
// crm_process_reminders(), which creates in-app notifications and marks items as reminded
// (so each reminder is sent once), then emails each person.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { escapeHtml } from '../_shared/http.ts';
import { sendEmail } from '../_shared/email.ts';

type Item = { user_id: string; email: string | null; kind: string; title: string; due_at: string | null; link: string; org_name: string };

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const fmt = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (req.method !== 'POST' || !secret || !timingSafeEqual(req.headers.get('x-cron-secret') ?? '', secret)) {
    return new Response('Unauthorized', { status: 401 });
  }
  const supabase = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc('crm_process_reminders');
  if (error) {
    console.error('crm_process_reminders failed', error);
    return new Response(JSON.stringify({ error: 'failed' }), { status: 500 });
  }
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  const items = (data ?? []) as Item[];

  // One email per person per run.
  const byUser = new Map<string, Item[]>();
  for (const it of items) if (it.email) byUser.set(it.email, [...(byUser.get(it.email) ?? []), it]);

  let sent = 0;
  for (const [email, list] of byUser) {
    const lines = list.map((it) => ({
      text: `${it.kind === 'task.reminder' ? 'Task' : 'Follow up'}: ${it.title}${it.due_at ? ` — ${fmt(it.due_at)}` : ''} (${it.org_name})\n${appUrl}${it.link}`,
      html: `<li style="margin:0 0 12px"><a href="${escapeHtml(appUrl + it.link)}" style="color:#6B4EFF;font-weight:600;text-decoration:none">${escapeHtml(it.title)}</a><br><span style="color:#85858F;font-size:13px">${it.kind === 'task.reminder' ? 'Task' : 'Follow-up'}${it.due_at ? ` · ${escapeHtml(fmt(it.due_at))}` : ''} · ${escapeHtml(it.org_name)}</span></li>`,
    }));
    const ok = await sendEmail({
      to: email,
      subject: list.length === 1 ? `Reminder: ${list[0]!.title}` : `${list.length} reminders from UXONIC`,
      text: lines.map((l) => l.text).join('\n\n'),
      html: `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Arial,sans-serif;color:#111114"><div style="max-width:520px;margin:0 auto;padding:36px 24px"><p style="font-weight:700;letter-spacing:.12em;margin:0 0 24px">UXONIC</p><h1 style="font-size:20px;margin:0 0 16px">Coming up</h1><ul style="padding:0;list-style:none;margin:0">${lines.map((l) => l.html).join('')}</ul></div></body></html>`,
    });
    if (ok) sent++;
  }
  return new Response(JSON.stringify({ reminders: items.length, emails: sent }), { headers: { 'Content-Type': 'application/json' } });
});
