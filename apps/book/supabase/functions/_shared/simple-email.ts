// A plain branded email (heading, paragraphs, one button) for notices that are not documents.
import { escapeHtml } from './http.ts';

export function simpleEmail(o: { heading: string; paragraphs: string[]; button?: { label: string; url: string }; footer?: string }) {
  const p = o.paragraphs.map((t) => `<p style="margin:0 0 14px;line-height:1.6">${escapeHtml(t).replace(/\n/g, '<br>')}</p>`).join('');
  const btn = o.button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(o.button.url)}" style="display:inline-block;background:#111114;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${escapeHtml(o.button.label)}</a></p>`
    : '';
  const footer = o.footer ?? 'UXONIC Books · info@uxonicdigital.com · +91 98430 21717';
  return {
    html: `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Arial,sans-serif;color:#111114"><div style="max-width:540px;margin:0 auto;padding:36px 24px"><p style="font-weight:700;letter-spacing:.12em;margin:0 0 24px">UXONIC</p><h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(o.heading)}</h1>${p}${btn}<p style="margin:28px 0 0;color:#85858F;font-size:12px">${escapeHtml(footer)}</p></div></body></html>`,
    text: [o.heading, '', ...o.paragraphs, ...(o.button ? ['', `${o.button.label}: ${o.button.url}`] : []), '', footer].join('\n'),
  };
}

export function sameSecret(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
