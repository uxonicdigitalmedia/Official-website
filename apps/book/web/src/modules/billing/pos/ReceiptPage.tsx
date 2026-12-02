import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Printer, ReceiptText } from 'lucide-react';
import { amountInWords } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Button, EmptyState, ErrorState, LinkButton, PageSkeleton, Select, cn } from '@/components/ui';
import { useOrgSettings } from '@/modules/core/settings/api';
import { useDocument, usePayments } from '../api';

type Size = '80' | '58' | 'a5';
const SIZES: Record<Size, { page: string; width: string; text: string }> = {
  '80': { page: '80mm auto', width: '80mm', text: 'text-[11px]' },
  '58': { page: '58mm auto', width: '58mm', text: 'text-[9.5px]' },
  a5: { page: 'A5', width: '148mm', text: 'text-[12.5px]' },
};
// Pothys-style: a coloured strip down both sides, pink and green on alternate bills.
const STRIPES = ['#E8458B', '#1FA463'];
const money = (n: number) => formatINR(Number(n), 2).replace('₹', '₹ ');
const METHOD: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank_transfer: 'Bank', cheque: 'Cheque', other: 'Other' };

/** Shop receipt for a counter bill: 80 mm / 58 mm thermal roll or A5, with alternating colour strips. */
export function ReceiptPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { org } = useOrg();
  const [params] = useSearchParams();
  const q = useDocument('invoice', id);
  const pays = usePayments({ invoiceId: id });
  const settings = useOrgSettings(org.id);
  const [size, setSize] = useState<Size>(() => { try { const v = localStorage.getItem('uxonic.receipt-size'); return v === '58' || v === 'a5' ? v : '80'; } catch { return '80'; } });
  const pick = (v: Size) => { setSize(v); try { localStorage.setItem('uxonic.receipt-size', v); } catch { /* ignore */ } };
  const printed = useRef(false);
  const ready = q.isSuccess && !!q.data && pays.isSuccess;
  useEffect(() => {
    if (ready && params.get('print') === '1' && !printed.current) { printed.current = true; setTimeout(() => window.print(), 300); }
  }, [ready, params]);

  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={ReceiptText} title={t('billing.pos.not_found')} />;
  const { doc, items } = q.data;
  const s = SIZES[size];
  const stripe = STRIPES[(doc.seq ?? 0) % 2]!;
  const a = org.address;
  const when = new Date(doc.issued_at ?? doc.created_at);
  const paid = (pays.data?.rows ?? []).reduce((x, p) => x + Number(p.amount), 0);
  const method = pays.data?.rows?.[0]?.method;
  const change = Number(params.get('change') ?? 0);
  const qtyTotal = items.reduce((x, i) => x + Number(i.quantity), 0);
  const upi = settings.data?.upi_id;

  return (
    <>
      <style>{`@media print { @page { size: ${s.page}; margin: ${size === 'a5' ? '8mm' : '0'}; } body { background: #fff !important; } }`}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/${org.slug}/billing/invoices/${doc.id}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{doc.number}</Link>
        <div className="flex flex-wrap gap-2">
          <Select aria-label={t('billing.pos.size')} value={size} onChange={(e) => pick(e.target.value as Size)} className="h-10 w-52">
            <option value="80">{t('billing.pos.size_80')}</option><option value="58">{t('billing.pos.size_58')}</option><option value="a5">{t('billing.pos.size_a5')}</option>
          </Select>
          <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('billing.pos.print')}</Button>
          <LinkButton variant="accent" to={`/${org.slug}/billing/instant`}><Plus className="size-4" aria-hidden />{t('billing.pos.new_bill')}</LinkButton>
        </div>
      </div>

      <div className="flex justify-center print:block">
        <article className={cn('bg-white font-mono text-black shadow-sm print:shadow-none', s.text)}
          style={{ width: s.width, borderLeft: `6px solid ${stripe}`, borderRight: `6px solid ${stripe}`, padding: size === 'a5' ? '10mm 9mm' : '4mm 3mm', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
          <header className="text-center">
            <div className={cn('font-sans font-bold uppercase', size === 'a5' ? 'text-lg' : 'text-[13px]')}>{org.name}</div>
            {(a.line1 || a.city) && <div>{[a.line1, a.line2].filter(Boolean).join(', ')}</div>}
            {(a.city || a.pincode) && <div>{[a.city, a.pincode].filter(Boolean).join(' - ')}</div>}
            {org.phone && <div>Ph: {org.phone}</div>}
            {org.gstin && <div>GSTIN: {org.gstin}</div>}
            <div className="mt-1 border-y border-dashed border-black py-0.5 font-sans font-semibold tracking-widest">{org.gstin ? 'TAX INVOICE' : 'BILL'}</div>
          </header>
          <div className="mt-1">Bill No: <b>{doc.number}</b></div>
          <div>Date: {when.toLocaleDateString('en-IN')} {when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
          {(doc.bill_to.name || doc.bill_to.phone) && <div>To: {[doc.bill_to.name, doc.bill_to.phone].filter(Boolean).join(' · ')}</div>}
          {doc.bill_to.gstin && <div>Cust GSTIN: {doc.bill_to.gstin}</div>}

          <table className="mt-1 w-full border-collapse">
            <thead><tr className="border-y border-dashed border-black text-left"><th className="py-0.5 font-semibold">Item</th><th className="pl-1.5 text-right font-semibold">Qty</th><th className="pl-1.5 text-right font-semibold">Rate</th><th className="pl-1.5 text-right font-semibold">Amt</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="py-0.5 pr-1 whitespace-pre-line">{i.description}{Number(i.discount_pct) > 0 ? ` (-${Number(i.discount_pct)}%)` : ''}</td>
                <td className="pl-1.5 text-right whitespace-nowrap">{Number(i.quantity)}</td>
                <td className="pl-1.5 text-right whitespace-nowrap">{Number(i.rate).toFixed(2)}</td>
                <td className="pl-1.5 text-right whitespace-nowrap">{Number(i.amount).toFixed(2)}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="mt-1 border-t border-dashed border-black pt-1">
            <Row l={`Items: ${items.length}  Qty: ${qtyTotal}`} r="" />
            <Row l="Taxable" r={money(doc.taxable_total)} />
            {Number(doc.igst) > 0 ? <Row l="IGST" r={money(doc.igst)} /> : <>{Number(doc.cgst) > 0 && <Row l="CGST" r={money(doc.cgst)} />}{Number(doc.sgst) > 0 && <Row l="SGST" r={money(doc.sgst)} />}</>}
            {Number(doc.round_off) !== 0 && <Row l="Round off" r={money(doc.round_off)} />}
          </div>
          <div className={cn('mt-1 flex justify-between border-y-2 border-black py-1 font-sans font-bold', size === 'a5' ? 'text-xl' : 'text-[15px]')}><span>TOTAL</span><span>{money(doc.total)}</span></div>
          <div className="mt-0.5 italic">{amountInWords(Number(doc.total))}</div>
          {paid > 0 && <Row l={`Paid${method ? ` (${METHOD[method] ?? method})` : ''}`} r={money(paid)} />}
          {change > 0 && <Row l="Change" r={money(change)} />}
          {Number(doc.total) - paid > 0.005 && <Row l="Balance due" r={money(Number(doc.total) - paid)} />}
          <footer className="mt-2 border-t border-dashed border-black pt-1 text-center">
            {upi && Number(doc.total) - paid > 0.005 && <div>UPI: {upi}</div>}
            <div className="font-sans font-semibold">Thank you! Visit again</div>
            <div>Goods once sold can be exchanged within 7 days with this bill.</div>
          </footer>
        </article>
      </div>
    </>
  );
}

function Row({ l, r }: { l: string; r: string }) {
  return <div className="flex justify-between gap-2"><span>{l}</span><span className="tabular-nums">{r}</span></div>;
}
