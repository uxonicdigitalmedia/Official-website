// Loads everything the PDF needs. Pass a user client (RLS applies) or the service client (share link / cron).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import type { PdfData } from './document-pdf.ts';

export async function loadDocument(db: SupabaseClient, kind: 'invoice' | 'quotation', id: string): Promise<PdfData & { org_id: string; share_token: string; bill_email: string | null } | null> {
  const table = kind === 'invoice' ? 'invoices' : 'quotations';
  const items = kind === 'invoice' ? 'invoice_items' : 'quotation_items';
  const { data: doc } = await db.from(table).select('*').eq('id', id).maybeSingle();
  if (!doc) return null;
  const [{ data: lines }, { data: org }, { data: settings }] = await Promise.all([
    db.from(items).select('*').eq('document_id', id).order('position'),
    db.from('organizations').select('name, gstin, state_code, phone, email, address, logo_path').eq('id', doc.org_id).single(),
    db.from('org_settings').select('upi_id').eq('org_id', doc.org_id).single(),
  ]);
  if (!org) return null;

  let logo: PdfData['logo'] = null;
  if (org.logo_path && /\.(png|jpe?g)$/i.test(org.logo_path)) {
    const { data: blob } = await db.storage.from('org-assets').download(org.logo_path);
    if (blob) logo = { bytes: new Uint8Array(await blob.arrayBuffer()), type: /\.png$/i.test(org.logo_path) ? 'png' : 'jpg' };
  }
  const n = (v: unknown) => Number(v ?? 0);
  return {
    kind,
    org_id: doc.org_id,
    share_token: doc.share_token,
    bill_email: doc.bill_to?.email ?? null,
    number: doc.number,
    status: doc.status,
    issue_date: doc.issue_date,
    due_date: kind === 'invoice' ? doc.due_date : doc.valid_until,
    place_of_supply: doc.place_of_supply,
    org: { name: org.name, gstin: org.gstin, state_code: org.state_code, phone: org.phone, email: org.email, address: org.address ?? {} },
    logo,
    bill_to: doc.bill_to ?? {},
    items: (lines ?? []).map((l: Record<string, unknown>) => ({
      description: String(l.description), hsn_sac: (l.hsn_sac as string) ?? null, quantity: n(l.quantity), unit: (l.unit as string) ?? null,
      rate: n(l.rate), discount_pct: n(l.discount_pct), tax_rate: n(l.tax_rate), taxable: n(l.taxable), amount: n(l.amount),
    })),
    totals: {
      subtotal: n(doc.subtotal), discount_total: n(doc.discount_total), taxable_total: n(doc.taxable_total),
      cgst: n(doc.cgst), sgst: n(doc.sgst), igst: n(doc.igst), round_off: n(doc.round_off), total: n(doc.total),
    },
    amount_paid: kind === 'invoice' ? n(doc.amount_paid) : 0,
    notes: doc.notes,
    terms: doc.terms,
    upi_id: settings?.upi_id ?? null,
  };
}

export function fileName(d: { kind: string; number: string | null }): string {
  return `${d.kind === 'invoice' ? 'Invoice' : 'Quotation'}-${(d.number ?? 'draft').replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
