import { escapeHtml } from './http.ts';
import { dateIN, inr } from './billing-format.ts';

export function documentEmail(o: {
  kind: 'invoice' | 'quotation'; reminder: boolean; orgName: string; customer: string; number: string;
  total: number; balance: number; dueDate: string; link: string; message?: string | null;
}) {
  const what = o.kind === 'invoice' ? 'invoice' : 'quotation';
  const subject = o.reminder
    ? `Payment reminder: ${o.number} from ${o.orgName}`
    : `${o.kind === 'invoice' ? 'Invoice' : 'Quotation'} ${o.number} from ${o.orgName}`;
  const lead = o.reminder
    ? `This is a friendly reminder that ${inr(o.balance)} is due on invoice ${o.number} (due ${dateIN(o.dueDate)}).`
    : o.kind === 'invoice'
      ? `Please find invoice ${o.number} for ${inr(o.total, 0)}, due on ${dateIN(o.dueDate)}.`
      : `Please find quotation ${o.number} for ${inr(o.total, 0)}, valid until ${dateIN(o.dueDate)}.`;
  const text = [`Hi ${o.customer},`, '', lead, o.message ?? '', '', `View or download: ${o.link}`, '', `— ${o.orgName}`].filter((l) => l !== null).join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Arial,sans-serif;color:#111114">
<div style="max-width:540px;margin:0 auto;padding:36px 24px">
  <p style="font-weight:700;font-size:16px;margin:0 0 28px">${escapeHtml(o.orgName)}</p>
  <p style="margin:0 0 14px">Hi ${escapeHtml(o.customer)},</p>
  <p style="color:#4F4F59;line-height:1.6;margin:0 0 14px">${escapeHtml(lead)}</p>
  ${o.message ? `<p style="color:#4F4F59;line-height:1.6;margin:0 0 14px;white-space:pre-wrap">${escapeHtml(o.message)}</p>` : ''}
  <p style="margin:26px 0"><a href="${escapeHtml(o.link)}" style="display:inline-block;background:#111114;color:#fff;text-decoration:none;font-weight:600;padding:13px 24px;border-radius:999px">View ${what}</a></p>
  <p style="color:#85858F;font-size:12px;line-height:1.6;margin:28px 0 0">The PDF is attached. Sent with UXONIC Books.</p>
</div></body></html>`;
  return { subject, text, html };
}
