// Builds the quotation / tax invoice PDF (A4). Pure function: data in, bytes out.
import { PDFDocument, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import QRCode from 'npm:qrcode@1.5.4';
import { STATES, amountInWords, dateIN, inr, inrPlain, upiUri } from './billing-format.ts';

export type PdfLine = {
  description: string; hsn_sac: string | null; quantity: number; unit: string | null; rate: number;
  discount_pct: number; tax_rate: number; taxable: number; amount: number;
};
export type PdfData = {
  kind: 'invoice' | 'quotation';
  number: string | null;
  status: string;
  issue_date: string;
  due_date: string; // valid_until for quotations
  place_of_supply: string;
  org: { name: string; gstin: string | null; state_code: string | null; phone: string | null; email: string | null; address: Record<string, string | undefined> };
  logo?: { bytes: Uint8Array; type: 'png' | 'jpg' } | null;
  bill_to: { name?: string; gstin?: string; email?: string; phone?: string; line1?: string; line2?: string; city?: string; pincode?: string };
  items: PdfLine[];
  totals: { subtotal: number; discount_total: number; taxable_total: number; cgst: number; sgst: number; igst: number; round_off: number; total: number };
  amount_paid: number;
  notes: string | null;
  terms: string | null;
  upi_id: string | null;
};

const INK = rgb(0.067, 0.067, 0.078);
const BODY = rgb(0.31, 0.31, 0.35);
const MUTED = rgb(0.52, 0.52, 0.56);
const LINE = rgb(0.9, 0.9, 0.88);
const BRAND = rgb(0.42, 0.31, 1);
const SOFT = rgb(0.96, 0.96, 0.95);

const W = 595.28, H = 841.89, M = 40;

async function loadFont(name: string): Promise<Uint8Array> {
  return await Deno.readFile(new URL(`./fonts/${name}.ttf`, import.meta.url));
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
      if (line) out.push(line);
      // Very long single words are hard-split.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let cut = w.length;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

export async function buildDocumentPdf(d: PdfData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${d.kind === 'invoice' ? 'Invoice' : 'Quotation'} ${d.number ?? 'draft'}`);
  pdf.setAuthor(d.org.name);
  pdf.setCreator('UXONIC Books');
  const regular = await pdf.embedFont(await loadFont('Hind-Regular'), { subset: true });
  const bold = await pdf.embedFont(await loadFont('Hind-SemiBold'), { subset: true });
  let logo: PDFImage | null = null;
  if (d.logo) {
    try { logo = d.logo.type === 'png' ? await pdf.embedPng(d.logo.bytes) : await pdf.embedJpg(d.logo.bytes); } catch { logo = null; }
  }

  const inter = !!d.org.state_code && d.org.state_code !== d.place_of_supply;
  const title = d.kind === 'invoice' ? 'TAX INVOICE' : 'QUOTATION';
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; align?: 'left' | 'right'; width?: number } = {}) => {
    const size = o.size ?? 9, font = o.font ?? regular;
    const tx = o.align === 'right' ? x + (o.width ?? 0) - font.widthOfTextAtSize(s, size) : x;
    page.drawText(s, { x: tx, y: yy, size, font, color: o.color ?? BODY });
  };

  // ---------------- header
  let left = M;
  if (logo) {
    const s = Math.min(56 / logo.height, 120 / logo.width);
    page.drawImage(logo, { x: M, y: y - logo.height * s, width: logo.width * s, height: logo.height * s });
    left = M + logo.width * s + 14;
  }
  text(d.org.name, left, y - 14, { size: 15, font: bold, color: INK });
  const a = d.org.address ?? {};
  const orgLines = [
    [a.line1, a.line2].filter(Boolean).join(', '),
    [a.city, a.pincode, d.org.state_code ? STATES[d.org.state_code] : ''].filter(Boolean).join(' · '),
    [d.org.phone, d.org.email].filter(Boolean).join(' · '),
    d.org.gstin ? `GSTIN ${d.org.gstin}` : '',
  ].filter(Boolean);
  orgLines.forEach((l, i) => text(l, left, y - 30 - i * 12, { size: 8.5 }));

  text(title, W - M - 200, y - 14, { size: 15, font: bold, color: BRAND, align: 'right', width: 200 });
  const meta: [string, string][] = [
    [d.kind === 'invoice' ? 'Invoice no.' : 'Quotation no.', d.number ?? 'DRAFT'],
    ['Date', dateIN(d.issue_date)],
    [d.kind === 'invoice' ? 'Due date' : 'Valid until', dateIN(d.due_date)],
  ];
  meta.forEach(([k, v], i) => {
    text(k, W - M - 200, y - 32 - i * 13, { size: 8.5, color: MUTED });
    text(v, W - M - 120, y - 32 - i * 13, { size: 8.5, font: bold, color: INK, align: 'right', width: 120 });
  });
  y -= Math.max(30 + orgLines.length * 12, 72) + 18;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
  y -= 18;

  // ---------------- bill to / supply
  const b = d.bill_to ?? {};
  text('BILL TO', M, y, { size: 7.5, font: bold, color: MUTED });
  text('PLACE OF SUPPLY', W / 2 + 20, y, { size: 7.5, font: bold, color: MUTED });
  y -= 14;
  text(b.name ?? '—', M, y, { size: 11, font: bold, color: INK });
  text(`${STATES[d.place_of_supply] ?? d.place_of_supply} (${d.place_of_supply})`, W / 2 + 20, y, { size: 10, font: bold, color: INK });
  const billLines = [
    [b.line1, b.line2].filter(Boolean).join(', '),
    [b.city, b.pincode].filter(Boolean).join(' '),
    [b.phone, b.email].filter(Boolean).join(' · '),
    b.gstin ? `GSTIN ${b.gstin}` : '',
  ].filter(Boolean);
  billLines.forEach((l, i) => text(l, M, y - 13 - i * 11.5, { size: 8.5 }));
  text(inter ? 'Inter-state supply · IGST' : 'Intra-state supply · CGST + SGST', W / 2 + 20, y - 13, { size: 8.5 });
  y -= 13 + billLines.length * 11.5 + 18;

  // ---------------- items table
  const cols = [
    { k: '#', w: 20, right: false }, { k: 'Description', w: 0, right: false }, { k: 'Qty', w: 46, right: true },
    { k: 'Rate', w: 66, right: true }, { k: 'Disc %', w: 38, right: true }, { k: 'Taxable', w: 70, right: true },
    { k: 'GST %', w: 36, right: true }, { k: 'Amount', w: 72, right: true },
  ];
  cols[1]!.w = W - 2 * M - cols.reduce((s, c) => s + c.w, 0) - 6 * 2;
  const xs: number[] = [];
  { let x = M + 6; for (const c of cols) { xs.push(x); x += c.w; } }

  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: SOFT });
    cols.forEach((c, i) => text(c.k, xs[i]!, y, { size: 7.5, font: bold, color: MUTED, align: c.right ? 'right' : 'left', width: c.w }));
    y -= 22;
  };
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
    text(`${title} ${d.number ?? 'DRAFT'} (continued)`, M, y, { size: 9, font: bold, color: MUTED });
    y -= 22;
    tableHeader();
  };
  tableHeader();

  d.items.forEach((it, i) => {
    const descLines = wrap(it.description, regular, 9, cols[1]!.w - 6);
    const extra = it.hsn_sac ? 1 : 0;
    const h = (descLines.length + extra) * 11 + 8;
    if (y - h < 140) newPage();
    const qty = `${Number(it.quantity).toLocaleString('en-IN', { maximumFractionDigits: 3 })}${it.unit ? ` ${it.unit}` : ''}`;
    const vals = [String(i + 1), '', qty, inrPlain(it.rate), it.discount_pct ? String(Number(it.discount_pct)) : '—', inrPlain(it.taxable), String(Number(it.tax_rate)), inrPlain(it.amount)];
    vals.forEach((v, ci) => { if (ci !== 1) text(v, xs[ci]!, y, { size: 9, color: ci === 7 ? INK : BODY, font: ci === 7 ? bold : regular, align: cols[ci]!.right ? 'right' : 'left', width: cols[ci]!.w }); });
    descLines.forEach((l, li) => text(l, xs[1]!, y - li * 11, { size: 9, color: INK }));
    if (it.hsn_sac) text(`HSN/SAC ${it.hsn_sac}`, xs[1]!, y - descLines.length * 11, { size: 7.5, color: MUTED });
    y -= h;
    // Divider sits in the gap between this row's last line and the next row's cap height.
    page.drawLine({ start: { x: M, y: y + 12 }, end: { x: W - M, y: y + 12 }, thickness: 0.5, color: LINE });
  });

  // ---------------- totals
  const t = d.totals;
  const rows: [string, string, boolean?][] = [['Subtotal', inr(t.subtotal)]];
  if (t.discount_total) rows.push(['Discount', `− ${inr(t.discount_total)}`]);
  rows.push(['Taxable value', inr(t.taxable_total)]);
  if (inter) rows.push(['IGST', inr(t.igst)]);
  else { rows.push(['CGST', inr(t.cgst)]); rows.push(['SGST', inr(t.sgst)]); }
  if (t.round_off) rows.push(['Round off', inr(t.round_off)]);
  rows.push(['Total', inr(t.total, 0), true]);
  if (d.kind === 'invoice' && d.amount_paid > 0) {
    rows.push(['Paid', `− ${inr(d.amount_paid)}`]);
    rows.push(['Balance due', inr(t.total - d.amount_paid), true]);
  }
  const blockH = rows.length * 16 + 60;
  if (y - blockH < 60) { page = pdf.addPage([W, H]); y = H - M; }
  y -= 8;
  const tx = W - M - 220;
  const totalsTop = y;
  rows.forEach(([k, v, strong]) => {
    if (strong) page.drawLine({ start: { x: tx, y: y + 11 }, end: { x: W - M, y: y + 11 }, thickness: 0.8, color: INK });
    text(k, tx, y, { size: strong ? 10.5 : 9, font: strong ? bold : regular, color: strong ? INK : BODY });
    text(v, tx, y, { size: strong ? 10.5 : 9, font: strong ? bold : regular, color: INK, align: 'right', width: 220 });
    y -= strong ? 18 : 15;
  });

  // Amount in words + UPI QR on the left of the totals.
  let ly = totalsTop;
  text('Amount in words', M, ly, { size: 7.5, font: bold, color: MUTED });
  wrap(amountInWords(t.total), regular, 9, 250).forEach((l, i) => text(l, M, ly - 13 - i * 11, { size: 9, color: INK }));
  ly -= 50;
  const due = t.total - d.amount_paid;
  if (d.kind === 'invoice' && d.upi_id && due > 0 && d.status !== 'void') {
    const qr = QRCode.create(upiUri({ upiId: d.upi_id, payeeName: d.org.name, amount: due, note: d.number ?? 'Invoice' }), { errorCorrectionLevel: 'M' });
    const n = qr.modules.size, cell = 76 / n, top = ly;
    page.drawRectangle({ x: M - 4, y: top - 80, width: 84, height: 84, color: rgb(1, 1, 1), borderColor: LINE, borderWidth: 0.8 });
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) page.drawRectangle({ x: M + c * cell, y: top - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
    }
    text('Scan to pay with any UPI app', M + 92, top - 14, { size: 9, font: bold, color: INK });
    text(`UPI: ${d.upi_id}`, M + 92, top - 28, { size: 8.5 });
    text(`Amount: ${inr(due)}`, M + 92, top - 41, { size: 8.5 });
    ly = top - 92;
  }
  y = Math.min(y, ly) - 10;

  // ---------------- notes & terms
  for (const [label, body] of [['Notes', d.notes], ['Terms & conditions', d.terms]] as const) {
    if (!body) continue;
    const lines = wrap(body, regular, 8.5, W - 2 * M);
    if (y - (lines.length * 11 + 20) < 50) { page = pdf.addPage([W, H]); y = H - M; }
    text(label, M, y, { size: 7.5, font: bold, color: MUTED });
    lines.forEach((l, i) => text(l, M, y - 13 - i * 11, { size: 8.5 }));
    y -= 13 + lines.length * 11 + 12;
  }

  // ---------------- footer on every page
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    if (d.status === 'void') {
      p.drawText('VOID', { x: W / 2 - 90, y: H / 2, size: 96, font: bold, color: rgb(0.85, 0.2, 0.25), opacity: 0.12, rotate: degrees(30) });
    }
    if (!d.number) p.drawText('DRAFT', { x: W / 2 - 110, y: H / 2, size: 96, font: bold, color: MUTED, opacity: 0.12 });
    text('This is a computer-generated document.', M, 24, { size: 7.5, color: MUTED });
    text(`Page ${i + 1} of ${pages.length}`, W - M - 100, 24, { size: 7.5, color: MUTED, align: 'right', width: 100 });
  });

  return await pdf.save();
}
