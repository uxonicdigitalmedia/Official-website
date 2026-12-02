import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowDownUp, Download, Warehouse } from 'lucide-react';
import Papa from 'papaparse';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, KpiCard, PageHeader, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { useStockLevels, useWarehouses, type LevelWithProduct } from '../api';
import { StockBadge, qty } from '../components/badges';
import { SearchBox } from '../components/SearchBox';
import { StockDialog } from '../components/StockDialog';

/** Current stock per product (one godown or all godowns summed) with valuation at purchase price. */
export function StockPage() {
  const { t } = useTranslation();
  const { org, can, writable, hasFeature } = useOrg();
  const [f, setF] = useUrlState({ warehouse: '', q: '' });
  const wh = useWarehouses();
  const q = useStockLevels(f);
  const [adjust, setAdjust] = useState<LevelWithProduct | null>(null);
  const rows = useMemo(() => {
    const by = new Map<string, LevelWithProduct & { quantity: number }>();
    for (const l of q.data ?? []) {
      const cur = by.get(l.product_id);
      if (cur) cur.quantity += Number(l.quantity);
      else by.set(l.product_id, { ...l, quantity: Number(l.quantity) });
    }
    return [...by.values()].sort((a, b) => a.product.name.localeCompare(b.product.name));
  }, [q.data]);
  const value = rows.reduce((a, r) => a + r.quantity * Number(r.product.purchase_price), 0);
  const low = rows.filter((r) => Number(r.product.reorder_level) > 0 && r.quantity <= Number(r.product.reorder_level)).length;

  const exportCsv = () => {
    const csv = Papa.unparse(rows.map((r) => ({ product: r.product.name, sku: r.product.sku ?? '', quantity: r.quantity, unit: r.product.unit, cost: Number(r.product.purchase_price), value: r.quantity * Number(r.product.purchase_price) })));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `stock-${new Date().toLocaleDateString('en-CA')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHeader title={t('erp.stock')} description={t('erp.stock_subtitle')}
        actions={can('data.export') && hasFeature('export') && rows.length > 0 && <Button variant="secondary" onClick={exportCsv}><Download className="size-4" aria-hidden />{t('crm.export')}</Button>} />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label={t('erp.kpi.stock_value')} value={formatINR(value, 0)} hint={t('erp.at_purchase_price')} />
        <KpiCard label={t('erp.kpi.items_in_stock')} value={rows.filter((r) => r.quantity > 0).length} />
        <KpiCard label={t('erp.kpi.low_stock')} value={low} />
      </div>
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <SearchBox value={f.q} onSearch={(v) => setF({ q: v })} label={t('erp.search_products')} />
          <Select aria-label={t('erp.godown')} value={f.warehouse} onChange={(e) => setF({ warehouse: e.target.value })} className="h-10 w-48">
            <option value="">{t('erp.all_godowns')}</option>
            {(wh.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : rows.length === 0 ? <EmptyState icon={Warehouse} title={t('erp.no_stock')} description={t('erp.no_stock_body')} />
          : (
            <Table className={cn(q.isFetching && 'opacity-70')}>
              <thead><tr><Th>{t('erp.product')}</Th><Th className="text-right">{t('erp.in_hand')}</Th><Th className="hidden sm:table-cell">{t('crm.f.status')}</Th><Th className="hidden md:table-cell text-right">{t('erp.value')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.product_id}>
                    <Td><Link to={`/${org.slug}/erp/products/${r.product_id}`} className="font-medium text-text hover:text-brand hover:underline">{r.product.name}</Link>{r.product.sku && <div className="text-xs text-muted">{r.product.sku}</div>}</Td>
                    <Td className="text-right tabular-nums whitespace-nowrap">{qty(r.quantity)} {r.product.unit}</Td>
                    <Td className="hidden sm:table-cell"><StockBadge qty={r.quantity} reorder={Number(r.product.reorder_level)} track /></Td>
                    <Td className="hidden text-right tabular-nums md:table-cell">{formatINR(r.quantity * Number(r.product.purchase_price))}</Td>
                    <Td className="text-right">{writable && can('erp.stock.adjust') && <Button variant="ghost" size="icon" className="size-8" aria-label={t('erp.update_stock')} onClick={() => setAdjust(r)}><ArrowDownUp className="size-4" aria-hidden /></Button>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
      </Card>
      {adjust && <StockDialog product={{ id: adjust.product_id, name: adjust.product.name, unit: adjust.product.unit, purchase_price: Number(adjust.product.purchase_price) }}
        levels={(q.data ?? []).filter((l) => l.product_id === adjust.product_id)} warehouseId={f.warehouse || undefined} onClose={() => setAdjust(null)} />}
    </>
  );
}
