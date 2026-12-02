import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowDownUp, ArrowLeft, Archive, ArchiveRestore, Pencil, Tag } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { Button, Card, CardHeader, EmptyState, ErrorState, LinkButton, PageSkeleton, Table, Td, Th, useToast } from '@/components/ui';
import { useProduct, useSaveProduct, useWarehouses } from '../api';
import { VariantsCard } from '../variants/VariantsCard';
import { BatchesCard } from '../expiry/BatchesCard';
import { useOrgBusiness } from '@/lib/business';
import { StockBadge, qty } from '../components/badges';
import { StockDialog } from '../components/StockDialog';
import { MovementsTable } from '../stock/MovementsPage';
import { ProductDialog } from './ProductDialog';

export function ProductDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const toast = useToast();
  const q = useProduct(id);
  const wh = useWarehouses();
  const save = useSaveProduct();
  const batchFeature = useOrgBusiness(org.id).data?.features?.batch_expiry === true;
  const [edit, setEdit] = useState(false);
  const [stock, setStock] = useState(false);
  const base = `/${org.slug}/erp`;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={Tag} title={t('erp.product_not_found')} action={<LinkButton to={`${base}/products`} variant="secondary">{t('erp.products')}</LinkButton>} />;
  const { product: p, levels } = q.data;
  const total = levels.reduce((a, l) => a + Number(l.quantity), 0);
  const whName = (wid: string) => wh.data?.find((w) => w.id === wid)?.name ?? '—';
  const manage = writable && can('erp.products.manage');

  const toggleActive = async () => {
    try { await save.mutateAsync({ id: p.id, values: { is_active: !p.is_active } }); toast.success(p.is_active ? t('erp.archived') : t('erp.restored')); }
    catch (e) { toast.error(errorMessage(e, t)); }
  };

  return (
    <>
      <Link to={`${base}/products`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('erp.products')}</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {p.parent_id && <Link to={`${base}/products/${p.parent_id}`} className="text-sm text-brand hover:underline">{t('erp.v.variant_of')}</Link>}
          <h1 className="text-2xl sm:text-[28px]">{p.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {[t(`erp.types.${p.type}`), p.sku, p.hsn_sac && `HSN ${p.hsn_sac}`].filter(Boolean).join(' · ')}
            <StockBadge qty={total} reorder={Number(p.reorder_level)} track={p.track_stock} />
            {!p.is_active && <span className="font-semibold">{t('erp.inactive')}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {writable && can('erp.stock.adjust') && p.track_stock && p.is_active && <Button onClick={() => setStock(true)}><ArrowDownUp className="size-4" aria-hidden />{t('erp.update_stock')}</Button>}
          {(p.barcode || p.sku) && !p.has_variants && <LinkButton variant="secondary" to={`${base}/labels?ids=${p.id}`}><Tag className="size-4" aria-hidden />{t('erp.print_labels')}</LinkButton>}
          {manage && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>}
          {manage && <Button variant="ghost" onClick={toggleActive} loading={save.isPending}>{p.is_active ? <><Archive className="size-4" aria-hidden />{t('erp.archive')}</> : <><ArchiveRestore className="size-4" aria-hidden />{t('erp.restore')}</>}</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid min-w-0 content-start gap-6">
          {p.has_variants && <VariantsCard parent={p} />}
          {p.track_stock && batchFeature && <BatchesCard productId={p.id} />}
          {p.track_stock && (
            <Card>
              <CardHeader title={t('erp.stock_by_godown')} description={t('erp.total_qty', { qty: qty(total), unit: p.unit })} />
              {levels.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('erp.no_stock_yet')}</p> : (
                <Table>
                  <thead><tr><Th>{t('erp.godown')}</Th><Th className="text-right">{t('erp.in_hand')}</Th><Th className="text-right">{t('erp.value')}</Th></tr></thead>
                  <tbody>{levels.map((l) => (
                    <tr key={l.warehouse_id}><Td>{whName(l.warehouse_id)}</Td><Td className="text-right tabular-nums">{qty(l.quantity)} {p.unit}</Td><Td className="text-right tabular-nums">{formatINR(Number(l.quantity) * Number(p.purchase_price))}</Td></tr>
                  ))}</tbody>
                </Table>
              )}
            </Card>
          )}
          {p.track_stock && <Card><CardHeader title={t('erp.movements')} /><MovementsTable product={p.id} /></Card>}
        </div>
        <Card className="grid content-start gap-3 p-5 text-sm">
          <Row label={t('erp.f.sale_price')} value={formatINR(Number(p.sale_price))} />
          <Row label={t('erp.f.purchase_price')} value={formatINR(Number(p.purchase_price))} />
          {p.mrp != null && <Row label="MRP" value={formatINR(Number(p.mrp))} />}
          <Row label={t('billing.gst')} value={`${Number(p.tax_rate)}%`} />
          <Row label={t('billing.unit')} value={p.unit} />
          {p.barcode && <Row label={t('erp.f.barcode')} value={p.barcode} />}
          {p.track_stock && <Row label={t('erp.f.reorder_level')} value={`${qty(p.reorder_level)} ${p.unit}`} />}
          {p.description && <p className="border-t border-border pt-3 whitespace-pre-line text-body">{p.description}</p>}
        </Card>
      </div>
      {edit && <ProductDialog product={p} onClose={() => setEdit(false)} />}
      {stock && <StockDialog product={{ id: p.id, name: p.name, unit: p.unit, purchase_price: Number(p.purchase_price) }} levels={levels} onClose={() => setStock(false)} />}
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><span className="text-muted">{label}</span><span className="text-right font-medium text-text tabular-nums">{value}</span></div>;
}
