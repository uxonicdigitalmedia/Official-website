import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus, Tag } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { useOrgBusiness } from '@/lib/business';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import type { ProductRow } from '@/lib/database.types';
import { Button, Card, CardHeader, Dialog, ErrorState, LinkButton, Skeleton, Table, Td, Th, useToast } from '@/components/ui';
import { useAddVariants, useVariants, type NewVariant } from '../api';
import { StockBadge, qty } from '../components/badges';
import { VariantBuilder } from './VariantBuilder';

/** On a product with sizes/colours: every variant with its price, barcode and stock. */
export function VariantsCard({ parent }: { parent: ProductRow }) {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const features = useOrgBusiness(org.id).data?.features ?? {};
  const q = useVariants(parent.id);
  const add = useAddVariants();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<NewVariant[]>([]);
  const base = `/${org.slug}/erp`;
  const showMrp = features.mrp === true || parent.mrp != null || (q.data ?? []).some((v) => v.mrp != null);
  const total = (q.data ?? []).reduce((a, v) => a + v.stock, 0);
  const ids = (q.data ?? []).filter((v) => v.is_active).map((v) => v.id);

  const save = async () => {
    if (!rows.length) { toast.error(t('erp.v.none_chosen')); return; }
    try { await add.mutateAsync({ parentId: parent.id, variants: rows }); toast.success(t('erp.v.added', { count: rows.length })); setOpen(false); }
    catch (e) { toast.error(errorMessage(e, t)); }
  };

  return (
    <Card>
      <CardHeader title={t('erp.v.title')} description={t('erp.total_qty', { qty: qty(total), unit: parent.unit })}
        actions={<div className="flex flex-wrap gap-2">
          {ids.length > 0 && <LinkButton size="sm" variant="secondary" to={`${base}/labels?ids=${ids.join(',')}`}><Tag className="size-4" aria-hidden />{t('erp.v.labels_all')}</LinkButton>}
          {writable && can('erp.products.manage') && <Button size="sm" onClick={() => { setRows([]); setOpen(true); }}><Plus className="size-4" aria-hidden />{t('erp.v.add_more')}</Button>}
        </div>} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <Table>
          <thead><tr><Th>{t('erp.v.variant')}</Th><Th className="hidden sm:table-cell">{t('erp.f.barcode')}</Th><Th className="text-right">{t('erp.f.sale_price')}</Th>{showMrp && <Th className="text-right">MRP</Th>}<Th className="text-right">{t('erp.in_hand')}</Th><Th className="hidden sm:table-cell" /></tr></thead>
          <tbody>{q.data.map((v) => (
            <tr key={v.id} className={v.is_active ? '' : 'opacity-50'}>
              <Td><Link to={`${base}/products/${v.id}`} className="font-medium text-text hover:text-brand hover:underline">{[v.variant_attrs?.size, v.variant_attrs?.colour].filter(Boolean).join(' / ')}</Link>{v.sku && <div className="text-xs text-muted">{v.sku}</div>}</Td>
              <Td className="hidden font-mono text-xs sm:table-cell">{v.barcode ?? '—'}</Td>
              <Td className="text-right tabular-nums">{formatINR(Number(v.sale_price))}</Td>
              {showMrp && <Td className="text-right tabular-nums">{v.mrp != null ? formatINR(Number(v.mrp)) : '—'}</Td>}
              <Td className="text-right tabular-nums">{qty(v.stock)}</Td>
              <Td className="hidden sm:table-cell"><StockBadge qty={v.stock} reorder={Number(v.reorder_level)} track={v.track_stock} /></Td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {open && (
        <Dialog open onClose={() => setOpen(false)} size="lg" title={t('erp.v.add_more')}
          footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</Button><Button onClick={save} loading={add.isPending}>{t('erp.v.add_n', { count: rows.length })}</Button></>}>
          <VariantBuilder price={Number(parent.sale_price)} mrp={parent.mrp != null ? Number(parent.mrp) : null} showMrp={showMrp}
            existing={(q.data ?? []).map((v) => v.variant_attrs ?? {})} onChange={setRows} />
        </Dialog>
      )}
    </Card>
  );
}
