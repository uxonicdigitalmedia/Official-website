// POST /functions/v1/invite-member  { org_id, email, role }
// Caller: a workspace admin (their JWT). The permission, seat-limit and read-only checks
// all happen inside the create_invitation() database function, called AS the caller —
// this function never uses the service role.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PUBLIC_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { corsHeaders, dbErrorCode, escapeHtml, json } from '../_shared/http.ts';
import { sendEmail } from '../_shared/email.ts';

const ROLES = new Set(['admin', 'manager', 'employee']);
const ROLE_LABEL: Record<string, string> = { admin: 'Admin', manager: 'Manager', employee: 'Employee' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });

  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json(req, 401, { error: 'not_authenticated' });

  let body: { org_id?: unknown; email?: unknown; role?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, 400, { error: 'invalid_input' });
  }
  const orgId = typeof body.org_id === 'string' ? body.org_id : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = typeof body.role === 'string' && ROLES.has(body.role) ? body.role : '';
  if (!/^[0-9a-f-]{36}$/i.test(orgId) || !email || email.length > 254 || !role) {
    return json(req, 400, { error: 'invalid_input' });
  }

  const supabase = createClient(SUPABASE_URL(), PUBLIC_KEY(), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return json(req, 401, { error: 'not_authenticated' });

  const { data, error } = await supabase.rpc('create_invitation', { p_org: orgId, p_email: email, p_role: role });
  if (error || !data) {
    const code = dbErrorCode(error);
    const status = code === 'forbidden' ? 403 : code === 'generic' ? 500 : 409;
    if (code === 'generic') console.error('create_invitation failed', error);
    return json(req, status, { error: code });
  }

  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  const link = `${appUrl}/invite/${data.token}`;
  const { data: inviter } = await supabase.from('profiles').select('full_name, email').eq('id', userData.user.id).single();
  const who = inviter?.full_name || inviter?.email || 'A teammate';
  const org = String(data.org_name);
  const roleLabel = ROLE_LABEL[role]!;

  const emailed = await sendEmail({
    to: email,
    subject: `${who} invited you to ${org} on UXONIC Books`,
    text: `${who} invited you to join ${org} as ${roleLabel}.\n\nAccept the invitation: ${link}\n\nThis link works only for ${email} and expires in 7 days.`,
    html: `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Arial,sans-serif;color:#111114">
      <div style="max-width:520px;margin:0 auto;padding:40px 24px">
        <p style="font-weight:700;letter-spacing:.12em;margin:0 0 32px">UXONIC</p>
        <h1 style="font-size:24px;margin:0 0 12px">Join ${escapeHtml(org)}</h1>
        <p style="color:#4F4F59;line-height:1.6;margin:0 0 28px">${escapeHtml(who)} invited you to join <b>${escapeHtml(org)}</b> on UXONIC Books as <b>${roleLabel}</b>.</p>
        <a href="${escapeHtml(link)}" style="display:inline-block;background:#111114;color:#fff;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:999px">Accept invitation</a>
        <p style="color:#85858F;font-size:13px;line-height:1.6;margin:28px 0 0">This link works only for ${escapeHtml(email)} and expires in 7 days. If you weren't expecting it, you can ignore this email.</p>
      </div></body></html>`,
  });

  return json(req, 200, { invitation_id: data.id, emailed, link });
});
