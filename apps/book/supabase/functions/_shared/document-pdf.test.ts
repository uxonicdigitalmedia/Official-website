import { assert } from 'jsr:@std/assert@1';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { buildDocumentPdf, type PdfData } from './document-pdf.ts';

export const SAMPLE: PdfData = {
  kind: 'invoice', number: 'INV/2026-27/0118', status: 'partially_paid', issue_date: '2026-11-11', due_date: '2026-11-26', place_of_supply: '33',
  org: { name: 'ABC Digital', gstin: '33ABCDE1234F1Z5', state_code: '33', phone: '+91 98430 21717', email: 'accounts@abcdigital.in', address: { line1: '12 Main Road, Thillai Nagar', city: 'Trichy', pincode: '620018' } },
  bill_to: { name: 'Nila Studios', gstin: '33AAACN1234M1Z2', email: 'accounts@nila.in', phone: '+91 94430 11223', line1: '45 Kovai Road', city: 'Karur', pincode: '639002' },
  items: [
    { description: 'Website design & development — 8 pages, responsive, CMS, contact forms and WhatsApp chat integration', hsn_sac: '998314', quantity: 1, unit: 'job', rate: 35000, discount_pct: 0, tax_rate: 18, taxable: 35000, amount: 41300 },
    { description: 'Instagram ads management (December)', hsn_sac: '998361', quantity: 1, unit: 'months', rate: 10000, discount_pct: 10, tax_rate: 18, taxable: 9000, amount: 10620 },
  ],
  totals: { subtotal: 45000, discount_total: 1000, taxable_total: 44000, cgst: 3960, sgst: 3960, igst: 0, round_off: 0, total: 51920 },
  amount_paid: 20000, notes: 'Thank you for your business!', terms: 'Payment due within 15 days. Please quote the invoice number with your payment.',
  upi_id: 'abcdigital@okicici',
};

Deno.test('builds a valid multi-section invoice PDF', async () => {
  const bytes = await buildDocumentPdf(SAMPLE);
  assert(new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-');
  assert(bytes.length > 5000);
  const out = Deno.env.get('PDF_OUT');
  if (out) await Deno.writeFile(out, bytes);
});

Deno.test('long documents flow onto more pages', async () => {
  const many = { ...SAMPLE, items: Array.from({ length: 60 }, (_, i) => ({ ...SAMPLE.items[0]!, description: `Item ${i + 1} — ${SAMPLE.items[0]!.description}` })) };
  const bytes = await buildDocumentPdf(many);
  const pages = (await PDFDocument.load(bytes)).getPageCount();
  assert(pages >= 3, `expected ≥3 pages, got ${pages}`);
});
