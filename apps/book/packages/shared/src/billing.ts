import { z } from 'zod';
import { GSTIN_PATTERN } from './india.ts';

/**
 * Billing calculations. The database (billing_line_values / billing_recalc) is the source of truth;
 * this mirror powers the live preview in the editor. supabase/tests/billing.test.mjs runs the same
 * cases against both so they can never drift.
 *
 * Rules (per line):
 *   gross    = round2(quantity × rate)
 *   discount = round2(gross × discount_pct / 100)
 *   taxable  = gross − discount
 *   same state  → cgst = sgst = round2(taxable × rate / 200)
 *   other state → igst = round2(taxable × rate / 100)
 * Document: sums of lines; total = round(taxable + taxes) to the nearest rupee; round_off = the difference.
 */

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;
export const UNITS = ['nos', 'hrs', 'days', 'months', 'pcs', 'kg', 'sqft', 'm', 'set', 'job', 'lot'] as const;
export const PAYMENT_METHODS = ['upi', 'bank_transfer', 'cash', 'card', 'cheque', 'other'] as const;
export const INVOICE_STATUSES = ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'] as const;
export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired'] as const;
export const EXPENSE_STATUSES = ['submitted', 'approved', 'rejected'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Round half away from zero to 2 decimals, the same as Postgres round(numeric, 2). */
export function round2(n: number): number {
  const s = Math.sign(n);
  return (s * Math.round(Math.abs(n) * 100 + 1e-9)) / 100;
}

export type LineInput = { quantity: number; rate: number; discount_pct: number; tax_rate: number };
export type LineValues = { gross: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number; amount: number };

export function computeLine(l: LineInput, interState: boolean): LineValues {
  const gross = round2(l.quantity * l.rate);
  const discount = round2((gross * l.discount_pct) / 100);
  const taxable = round2(gross - discount);
  const half = interState ? 0 : round2((taxable * l.tax_rate) / 200);
  const igst = interState ? round2((taxable * l.tax_rate) / 100) : 0;
  return { gross, discount, taxable, cgst: half, sgst: half, igst, amount: round2(taxable + half * 2 + igst) };
}

export type Totals = { subtotal: number; discount_total: number; taxable_total: number; cgst: number; sgst: number; igst: number; round_off: number; total: number };

export function computeTotals(lines: LineInput[], interState: boolean): Totals {
  const v = lines.map((l) => computeLine(l, interState));
  const sum = (k: keyof LineValues) => round2(v.reduce((a, x) => a + x[k], 0));
  const taxable_total = sum('taxable');
  const cgst = sum('cgst'), sgst = sum('sgst'), igst = sum('igst');
  const exact = round2(taxable_total + cgst + sgst + igst);
  const total = Math.round(exact);
  return { subtotal: sum('gross'), discount_total: sum('discount'), taxable_total, cgst, sgst, igst, round_off: round2(total - exact), total };
}

/** Same state ⇒ CGST + SGST. Unknown seller or buyer state is treated as same-state. */
export function isInterState(sellerState: string | null | undefined, placeOfSupply: string | null | undefined): boolean {
  return !!sellerState && !!placeOfSupply && sellerState !== placeOfSupply;
}

/** Indian financial year label for a date: 2026-11-11 → "2026-27", 2027-02-01 → "2026-27". */
export function fyLabel(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(`${date.slice(0, 10)}T00:00:00`) : date;
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

export function documentNumber(prefix: string, fy: string, seq: number): string {
  return `${prefix}/${fy}/${String(seq).padStart(4, '0')}`;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n]!;
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}
function threeDigits(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? twoDigits(r) : ''].filter(Boolean).join(' ');
}

/** Indian system (lakh / crore): 53100 → "Rupees Fifty Three Thousand One Hundred Only". */
export function amountInWords(amount: number): string {
  const rupees = Math.floor(Math.abs(amount) + 1e-9);
  const paise = Math.round((Math.abs(amount) - rupees) * 100);
  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  let n = rupees;
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${crore >= 100 ? threeDigits(crore) : twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  let out = rupees ? `Rupees ${parts.join(' ')}` : 'Rupees Zero';
  if (paise) out += ` and ${twoDigits(paise)} Paise`;
  return `${out} Only`;
}

/** UPI deep link encoded into the invoice QR (NPCI format). */
export function upiUri(o: { upiId: string; payeeName: string; amount: number; note: string }): string {
  const p = new URLSearchParams({ pa: o.upiId, pn: o.payeeName.slice(0, 50), am: o.amount.toFixed(2), cu: 'INR', tn: o.note.slice(0, 80) });
  return `upi://pay?${p.toString().replace(/\+/g, '%20')}`;
}

// ---------------------------------------------------------------- form schemas
const optText = (max: number) => z.string().trim().max(max, 'validation.too_long').optional().transform((v) => (v ? v : undefined));

export const lineSchema = z.object({
  /** ERP product this line sells (optional — free-text lines stay allowed). */
  product_id: z.string().optional().transform((v) => (v ? v : undefined)),
  description: z.string().trim().min(1, 'validation.required').max(500, 'validation.too_long'),
  hsn_sac: z.string().trim().regex(/^$|^[0-9]{4,8}$/, 'validation.hsn').optional().transform((v) => (v ? v : undefined)),
  quantity: z.coerce.number('validation.number').positive('validation.positive').max(9999999, 'validation.range'),
  unit: z.string().trim().max(12, 'validation.too_long').optional().transform((v) => (v ? v : undefined)),
  rate: z.coerce.number('validation.number').min(0, 'validation.range').max(999999999, 'validation.range'),
  discount_pct: z.coerce.number('validation.number').min(0, 'validation.range').max(100, 'validation.range'),
  tax_rate: z.coerce.number().refine((v) => (GST_RATES as readonly number[]).includes(v), 'validation.gst_rate'),
});

export const billToSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  gstin: z.string().trim().toUpperCase().optional().transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || GSTIN_PATTERN.test(v), 'validation.gstin'),
  email: z.string().trim().toLowerCase().optional().transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.string().email().safeParse(v).success, 'validation.email'),
  phone: optText(20),
  line1: optText(200),
  line2: optText(200),
  city: optText(80),
  pincode: z.string().trim().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^[1-9][0-9]{5}$/.test(v), 'validation.pincode'),
});

export const documentSchema = z
  .object({
    contactId: z.string().optional().transform((v) => (v ? v : undefined)),
    companyId: z.string().optional().transform((v) => (v ? v : undefined)),
    billTo: billToSchema,
    placeOfSupply: z.string().regex(/^[0-9]{2}$/, 'validation.required'),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date'),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date'),
    notes: optText(2000),
    terms: optText(4000),
    /** Godown the stock leaves from when the invoice is issued (ERP). */
    warehouseId: z.string().optional().transform((v) => (v ? v : undefined)),
    items: z.array(lineSchema).min(1, 'validation.one_line').max(200, 'validation.too_long'),
  })
  .refine((v) => v.dueDate >= v.issueDate, { path: ['dueDate'], message: 'validation.due_after_issue' })
  .refine((v) => !v.billTo.gstin || v.billTo.gstin.startsWith(v.placeOfSupply), { path: ['billTo', 'gstin'], message: 'validation.gstin_state' });

export const paymentSchema = z.object({
  amount: z.coerce.number('validation.number').positive('validation.positive').max(999999999999, 'validation.range'),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date'),
  method: z.enum(PAYMENT_METHODS),
  reference: optText(100),
  notes: optText(500),
});

export const expenseSchema = z.object({
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date'),
  categoryId: z.string().min(1, 'validation.required'),
  vendor: optText(160),
  amount: z.coerce.number('validation.number').positive('validation.positive').max(999999999, 'validation.range'),
  taxAmount: z.coerce.number('validation.number').min(0, 'validation.range').max(999999999, 'validation.range'),
  paymentMethod: z.enum(PAYMENT_METHODS),
  reference: optText(100),
  notes: optText(1000),
});

export type DocumentInput = z.infer<typeof documentSchema>;
export type LineFormInput = z.input<typeof lineSchema>;
