// Transactional email via Resend (https://resend.com). Returns false instead of throwing,
// so callers can fall back (e.g. show a copyable invite link).
export async function sendEmail(opts: {
  to: string; subject: string; html: string; text: string; replyTo?: string | null;
  attachments?: { filename: string; content: string }[];
}): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM') ?? 'UXONIC Books <no-reply@uxonicdigital.com>';
  if (!key) {
    console.warn('RESEND_API_KEY is not set; email not sent');
    return false;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: [opts.to], subject: opts.subject, html: opts.html, text: opts.text,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
      }),
    });
    if (!res.ok) console.error('Resend error', res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error('Resend request failed', e);
    return false;
  }
}
