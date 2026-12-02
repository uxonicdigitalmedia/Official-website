// Invoice for a UXONIC Books subscription payment (A4 PDF). Pure function: data in, bytes out.
// UXONIC is not GST-registered yet, so this is a plain invoice with no GST lines.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { STATES, amountInWords, inr } from './billing-format.ts';

export const SELLER = {
  name: 'UXONIC Digital Solutions',
  lines: ['Karur, Tamil Nadu, India'],
  email: 'info@uxonicdigital.com',
  phone: '+91 98430 21717',
  web: 'www.uxonicdigital.com',
};

export type InvoiceData = {
  invoice_no: string;
  paid_at: string;                 // ISO
  product: string;                 // "UXONIC Books" / "UXONIC CRM"
  plan_name: string;
  cycle: 'monthly' | 'yearly';
  period_start: string | null;     // ISO
  period_end: string | null;
  amount_paise: number;
  method: string;                  // razorpay | upi | bank | cash | cheque | other
  reference: string | null;
  status: 'captured' | 'failed' | 'refunded';
  bill_to: { name: string; email: string | null; phone: string | null; gstin: string | null; state_code: string | null; address: Record<string, string | undefined> };
};

export const METHOD_LABEL: Record<string, string> = {
  razorpay: 'Online (Razorpay)', upi: 'UPI', bank: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', other: 'Other',
};

const INK = rgb(0.067, 0.067, 0.078);
const BODY = rgb(0.31, 0.31, 0.35);
const MUTED = rgb(0.52, 0.52, 0.56);
const LINE = rgb(0.9, 0.9, 0.88);
const SOFT = rgb(0.965, 0.965, 0.95);
const GREEN = rgb(0.12, 0.56, 0.31);
const LIME = rgb(0.894, 1, 0.102);

const W = 595.28, H = 841.89, M = 48;

export const day = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '—';

export function periodLabel(d: Pick<InvoiceData, 'period_start' | 'period_end' | 'cycle'>): string {
  // period_end is exclusive (the moment the next period starts) → show the day before
  if (!d.period_start || !d.period_end) return d.cycle === 'yearly' ? '1 year' : '1 month';
  const last = new Date(new Date(d.period_end).getTime() - 864e5).toISOString();
  return `${day(d.period_start)} – ${day(last)}`;
}

export function invoiceFileName(no: string): string {
  return `UXONIC-Invoice-${no.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
}

async function font(name: string) {
  return await Deno.readFile(new URL(`./fonts/${name}.ttf`, import.meta.url));
}

export async function buildSubscriptionInvoicePdf(d: InvoiceData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`Invoice ${d.invoice_no}`);
  pdf.setAuthor(SELLER.name);
  pdf.setCreator('UXONIC Books');
  const regular = await pdf.embedFont(await font('Hind-Regular'), { subset: true });
  const bold = await pdf.embedFont(await font('Hind-SemiBold'), { subset: true });
  const page: PDFPage = pdf.addPage([W, H]);
  const amount = d.amount_paise / 100;

  const text = (s: string, x: number, y: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; right?: number } = {}) => {
    const size = o.size ?? 10, f = o.f ?? regular;
    const tx = o.right !== undefined ? o.right - f.widthOfTextAtSize(s, size) : x;
    page.drawText(s, { x: tx, y, size, font: f, color: o.color ?? BODY });
  };
  const hr = (y: number) => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });

  // ---------- header: seller (left), INVOICE + number (right)
  let y = H - M;
  page.drawRectangle({ x: M, y: y - 34, width: 34, height: 34, color: INK });
  text('UX', M + 7, y - 23, { size: 13, f: bold, color: LIME });
  text('UXONIC', M + 46, y - 14, { size: 15, f: bold, color: INK });
  text('Digital Solutions', M + 46, y - 29, { size: 9.5, color: MUTED });
  text('INVOICE', 0, y - 16, { size: 20, f: bold, color: INK, right: W - M });
  text(d.invoice_no, 0, y - 32, { size: 10.5, f: bold, color: BODY, right: W - M });

  y -= 58;
  [...SELLER.lines, `${SELLER.email} · ${SELLER.phone}`, SELLER.web].forEach((l, i) => text(l, M, y - i * 13, { size: 9, color: MUTED }));
  const meta: [string, string][] = [['Invoice date', day(d.paid_at)], ['Payment', METHOD_LABEL[d.method] ?? d.method]];
  meta.forEach(([k, v], i) => {
    text(k, 0, y - i * 13, { size: 9, color: MUTED, right: W - M - 120 });
    text(v, 0, y - i * 13, { size: 9, f: bold, color: INK, right: W - M });
  });

  // PAID stamp
  if (d.status === 'captured') {
    const label = 'PAID';
    const w = bold.widthOfTextAtSize(label, 11) + 22;
    page.drawRectangle({ x: W - M - w, y: y - 46, width: w, height: 20, color: rgb(0.89, 0.96, 0.91), borderColor: GREEN, borderWidth: 0.8 });
    text(label, W - M - w + 11, y - 40, { size: 11, f: bold, color: GREEN });
  }

  // ---------- bill to
  y -= 76;
  hr(y + 12);
  text('BILLED TO', M, y - 6, { size: 8.5, f: bold, color: MUTED });
  const a = d.bill_to.address ?? {};
  const billLines = [
    d.bill_to.name,
    [a.line1, a.line2].filter(Boolean).join(', '),
    [a.city, a.pincode, d.bill_to.state_code ? STATES[d.bill_to.state_code] : ''].filter(Boolean).join(' · '),
    [d.bill_to.email, d.bill_to.phone].filter(Boolean).join(' · '),
    d.bill_to.gstin ? `GSTIN ${d.bill_to.gstin}` : '',
  ].filter(Boolean);
  billLines.forEach((l, i) => text(l, M, y - 22 - i * 14, { size: i === 0 ? 11.5 : 9.5, f: i === 0 ? bold : regular, color: i === 0 ? INK : BODY }));
  y -= 22 + billLines.length * 14 + 18;

  // ---------- line item table
  page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 24, color: SOFT });
  text('DESCRIPTION', M + 12, y + 2, { size: 8.5, f: bold, color: MUTED });
  text('PERIOD', M + 280, y + 2, { size: 8.5, f: bold, color: MUTED });
  text('AMOUNT', 0, y + 2, { size: 8.5, f: bold, color: MUTED, right: W - M - 12 });
  y -= 32;
  text(`${d.product} — ${d.plan_name} plan`, M + 12, y, { size: 10.5, f: bold, color: INK });
  text(`${d.cycle === 'yearly' ? 'Yearly' : 'Monthly'} subscription`, M + 12, y - 14, { size: 9, color: MUTED });
  text(periodLabel(d), M + 280, y, { size: 9.5, color: BODY });
  text(inr(amount), 0, y, { size: 10.5, f: bold, color: INK, right: W - M - 12 });
  y -= 34;
  hr(y);

  // ---------- totals
  const totals: [string, string, boolean][] = [
    ['Subtotal', inr(amount), false],
    ['GST', 'Not applicable', false],
    ['Total', inr(amount), true],
    [d.status === 'refunded' ? 'Refunded' : 'Amount paid', inr(amount), false],
    ['Balance due', inr(0), false],
  ];
  y -= 18;
  totals.forEach(([k, v, strong], i) => {
    const yy = y - i * 18;
    if (strong) page.drawRectangle({ x: W - M - 230, y: yy - 6, width: 230, height: 22, color: SOFT });
    text(k, W - M - 220, yy, { size: strong ? 11 : 9.5, f: strong ? bold : regular, color: strong ? INK : BODY });
    text(v, 0, yy, { size: strong ? 11 : 9.5, f: strong ? bold : regular, color: strong ? INK : BODY, right: W - M - 10 });
  });
  y -= totals.length * 18 + 8;
  text(`Amount in words: ${amountInWords(amount)}`, M, y, { size: 9, color: BODY });

  // ---------- payment reference + notes
  y -= 34;
  hr(y + 14);
  text('PAYMENT DETAILS', M, y, { size: 8.5, f: bold, color: MUTED });
  const pay = [
    `Paid on ${day(d.paid_at)} by ${METHOD_LABEL[d.method] ?? d.method}`,
    d.reference ? `Reference: ${d.reference}` : '',
  ].filter(Boolean);
  pay.forEach((l, i) => text(l, M, y - 16 - i * 13, { size: 9.5 }));
  y -= 16 + pay.length * 13 + 22;
  text('NOTES', M, y, { size: 8.5, f: bold, color: MUTED });
  [
    'The supplier is not registered under GST, so no GST is charged on this invoice.',
    'This is a computer-generated invoice and does not need a signature.',
    `Questions about this invoice? Write to ${SELLER.email} or WhatsApp ${SELLER.phone}.`,
  ].forEach((l, i) => text(l, M, y - 16 - i * 13, { size: 9, color: BODY }));

  // ---------- footer
  hr(M + 22);
  text('Thank you for choosing UXONIC.', M, M + 6, { size: 9, f: bold, color: INK });
  text(SELLER.web, 0, M + 6, { size: 9, color: MUTED, right: W - M });

  return await pdf.save();
}
