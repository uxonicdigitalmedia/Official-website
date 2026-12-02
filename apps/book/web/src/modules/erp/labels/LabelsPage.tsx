import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Printer, Tag } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, Field, Input, PageSkeleton, Select, Switch, cn } from '@/components/ui';
import { useProductsByIds } from '../api';
import { code128Path } from './code128';

/** Printable barcode stickers: an A4 sheet (3 per row) or a label printer (50 × 25 mm, one per label).
 *  Code 128 of the barcode, else the SKU. With MRP, the label shows MRP and the selling price. */
export function LabelsPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [params] = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, 100);
  const q = useProductsByIds(ids);
  const [copies, setCopies] = useState(1);
  const [price, setPrice] = useState(true);
  const [size, setSize] = useState<'a4' | 'roll'>(() => { try { return localStorage.getItem('uxonic.label-size') === 'roll' ? 'roll' : 'a4'; } catch { return 'a4'; } });
  const pickSize = (v: 'a4' | 'roll') => { setSize(v); try { localStorage.setItem('uxonic.label-size', v); } catch { /* ignore */ } };
  const roll = size === 'roll';
  if (ids.length === 0) return <EmptyState icon={Tag} title={t('erp.no_labels')} description={t('erp.no_labels_body')} />;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const labels = q.data.flatMap((p) => Array.from({ length: Math.max(1, Math.min(copies, 100)) }, () => p));
  return (
    <>
      <div className="print:hidden">
        <Link to={`/${org.slug}/erp/products`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('erp.products')}</Link>
        <Card className="mb-6 flex flex-wrap items-end gap-4 p-5">
          <Field label={t('erp.copies')} className="w-32"><Input type="number" min={1} max={100} value={copies} onChange={(e) => setCopies(Number(e.target.value) || 1)} /></Field>
          <Field label={t('erp.label_size')} className="w-60">
            <Select value={size} onChange={(e) => pickSize(e.target.value as 'a4' | 'roll')}>
              <option value="a4">{t('erp.label_a4')}</option><option value="roll">{t('erp.label_roll')}</option>
            </Select>
          </Field>
          <Switch label={t('erp.show_price')} checked={price} onChange={(e) => setPrice(e.target.checked)} />
          <Button onClick={() => window.print()} className="ml-auto"><Printer className="size-4" aria-hidden />{t('erp.print')}</Button>
        </Card>
      </div>
      {roll && <style>{'@media print { @page { size: 50mm 25mm; margin: 0; } }'}</style>}
      <div className={roll ? 'flex flex-wrap gap-3 print:block' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2'}>
        {labels.map((p, i) => {
          const code = p.barcode ?? p.sku ?? '';
          const bars = code128Path(code);
          return (
            <div key={`${p.id}-${i}`} className={cn('break-inside-avoid bg-white text-center text-black',
              roll ? 'flex h-[25mm] w-[50mm] flex-col justify-center overflow-hidden border border-border px-[2mm] print:border-0 print:break-after-page' : 'rounded-md border border-border p-2')}>
              <div className={cn('truncate font-semibold', roll ? 'text-[8px] leading-tight' : 'text-xs')}>{p.name}</div>
              {bars ? (
                <svg viewBox={`0 0 ${bars.width} 40`} preserveAspectRatio="none" className={cn('w-full', roll ? 'h-[9mm]' : 'mt-1 h-12')} role="img" aria-label={code}><path d={bars.d} fill="#000" /></svg>
              ) : <div className="my-3 text-xs">{t('erp.no_code')}</div>}
              <div className={cn('font-mono tracking-wider', roll ? 'text-[7px] leading-none' : 'text-[11px]')}>{code}</div>
              {price && <PriceLine sale={Number(p.sale_price) * (1 + Number(p.tax_rate) / 100)} mrp={p.mrp != null ? Number(p.mrp) : null} small={roll} per={LOOSE.has(p.unit.toLowerCase()) ? p.unit : null} />}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Units sold loose: the label shows the price per unit. */
const LOOSE = new Set(['kg', 'g', 'gm', 'ltr', 'l', 'ml', 'm', 'mtr']);

/** MRP (inclusive of all taxes) with the selling price when it's lower; else the price incl. GST. */
function PriceLine({ sale, mrp, small, per }: { sale: number; mrp: number | null; small: boolean; per: string | null }) {
  const { t } = useTranslation();
  const round = (n: number) => formatINR(Math.round(n * 100) / 100);
  if (mrp != null && mrp > 0) {
    return (
      <div className={cn('leading-tight', small ? 'text-[8px]' : 'text-xs')}>
        <span className={sale < mrp - 0.005 ? 'line-through' : 'font-bold'}>MRP {round(mrp)}</span>
        {sale < mrp - 0.005 && <b className={cn('ml-1', small ? 'text-[9px]' : 'text-sm')}>{round(sale)}</b>}
        {!small && <div className="text-[9px]">{t('erp.incl_taxes')}</div>}
      </div>
    );
  }
  return <div className={cn('font-bold', small ? 'text-[9px]' : 'text-sm')}>{round(sale)}{per ? ` / ${per}` : ''} <span className={cn('font-normal', small ? 'text-[6px]' : 'text-[10px]')}>{t('erp.incl_gst')}</span></div>;
}
