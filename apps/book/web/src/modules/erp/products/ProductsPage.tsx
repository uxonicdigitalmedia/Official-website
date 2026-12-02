import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowDownUp, Package, Plus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, useCategories, useProducts, type ProductWithStock } from '../api';
import { StockBadge, qty } from '../components/badges';
import { StockDialog } from '../components/StockDialog';
import { SearchBox } from '../components/SearchBox';
import { ProductDialog } from './ProductDialog';

export function ProductsPage() {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const [f, setF] = useUrlState({ q: '', category: '', filter: '', page: 1 });
  const q = useProducts({ ...f, filter: f.filter as '' | 'low' | 'out' | 'inactive' });
  const cats = useCategories();
  const [create, setCreate] = useState(false);
  const [stock, setStock] = useState<ProductWithStock | null>(null);
  const catName = (id: string | null) => (id ? cats.data?.find((c) => c.id === id)?.name : null) ?? '—';
  const base = `/${org.slug}/erp`;

  return (
    <>
      <PageHeader title={t('erp.products')} description={t('erp.products_subtitle')}
        actions={writable && can('erp.products.manage') && <Button onClick={() => setCreate(true)}><Plus className="size-4" aria-hidden />{t('erp.new_product')}</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <SearchBox value={f.q} onSearch={(v) => setF({ q: v })} label={t('erp.search_products')} />
          <Select aria-label={t('erp.f.category')} value={f.category} onChange={(e) => setF({ category: e.target.value })} className="h-10 w-44">
            <option value="">{t('erp.all_categories')}</option>
            {(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label={t('erp.stock_filter')} value={f.filter} onChange={(e) => setF({ filter: e.target.value })} className="h-10 w-44">
            <option value="">{t('erp.all_active')}</option>
            <option value="low">{t('erp.low_stock')}</option>
            <option value="out">{t('erp.out_of_stock')}</option>
            <option value="inactive">{t('erp.inactive')}</option>
          </Select>
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={Package} title={t('erp.no_products')} description={t('erp.no_products_body')}
              action={writable && can('erp.products.manage') && !f.q && <Button onClick={() => setCreate(true)}><Plus className="size-4" aria-hidden />{t('erp.new_product')}</Button>} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr>
                  <Th>{t('erp.f.name')}</Th><Th className="hidden md:table-cell">{t('erp.f.category')}</Th>
                  <Th className="text-right">{t('erp.f.sale_price')}</Th><Th className="text-right">{t('erp.in_hand')}</Th>
                  <Th className="hidden sm:table-cell">{t('crm.f.status')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th>
                </tr></thead>
                <tbody>
                  {q.data.rows.map((p) => (
                    <tr key={p.id}>
                      <Td>
                        <Link to={`${base}/products/${p.id}`} className="font-medium text-text hover:text-brand hover:underline">{p.name}</Link>
                        <div className="text-xs text-muted">{[p.has_variants && t('erp.v.count', { count: p.variant_count ?? 0 }), p.sku, p.hsn_sac && `HSN ${p.hsn_sac}`].filter(Boolean).join(' · ') || t(`erp.types.${p.type}`)}</div>
                      </Td>
                      <Td className="hidden md:table-cell">{catName(p.category_id)}</Td>
                      <Td className="text-right tabular-nums">{formatINR(Number(p.sale_price))}</Td>
                      <Td className="text-right tabular-nums whitespace-nowrap">{p.track_stock || p.has_variants ? `${qty(p.stock)} ${p.unit}` : '—'}</Td>
                      <Td className="hidden sm:table-cell"><StockBadge qty={p.stock} reorder={p.has_variants ? 0 : Number(p.reorder_level)} track={p.track_stock || p.has_variants} /></Td>
                      <Td className="text-right">
                        {writable && can('erp.stock.adjust') && p.track_stock && (
                          <Button variant="ghost" size="sm" onClick={() => setStock(p)}><ArrowDownUp className="size-4" aria-hidden /><span className="hidden lg:inline">{t('erp.update_stock')}</span></Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
      {create && <ProductDialog product={null} onClose={() => setCreate(false)} />}
      {stock && <StockDialog product={{ id: stock.id, name: stock.name, unit: stock.unit, purchase_price: Number(stock.purchase_price) }} onClose={() => setStock(null)} />}
    </>
  );
}
