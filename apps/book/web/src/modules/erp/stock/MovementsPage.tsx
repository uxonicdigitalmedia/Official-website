import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { History } from 'lucide-react';
import { MOVEMENT_TYPES, INBOUND } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { Card, EmptyState, ErrorState, PageHeader, Pagination, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { usePersonName } from '@/modules/crm/api';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, useMovements, useWarehouses } from '../api';
import { MovementBadge, qty } from '../components/badges';

export function MovementsPage() {
  const { t } = useTranslation();
  const wh = useWarehouses();
  const [f, setF] = useUrlState({ warehouse: '', type: '', page: 1 });
  return (
    <>
      <PageHeader title={t('erp.movements')} description={t('erp.movements_subtitle')} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <Select aria-label={t('erp.godown')} value={f.warehouse} onChange={(e) => setF({ warehouse: e.target.value })} className="h-10 w-48">
            <option value="">{t('erp.all_godowns')}</option>
            {(wh.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Select aria-label={t('erp.movement_type')} value={f.type} onChange={(e) => setF({ type: e.target.value })} className="h-10 w-48">
            <option value="">{t('erp.all_types')}</option>
            {MOVEMENT_TYPES.map((m) => <option key={m} value={m}>{t(`erp.movement.${m}`)}</option>)}
          </Select>
        </div>
        <MovementsTable warehouse={f.warehouse} type={f.type} page={f.page} onPage={(p) => setF({ page: p }, false)} showProduct />
      </Card>
    </>
  );
}

/** The stock ledger — also embedded on the product page. */
export function MovementsTable({ product, warehouse, type, page: pageProp, onPage, showProduct = false }: {
  product?: string; warehouse?: string; type?: string; page?: number; onPage?: (p: number) => void; showProduct?: boolean;
}) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [localPage, setLocalPage] = useState(1);
  const page = pageProp ?? localPage;
  const q = useMovements({ ...(product ? { product } : {}), ...(warehouse ? { warehouse } : {}), ...(type ? { type } : {}), page });
  const wh = useWarehouses();
  const name = usePersonName();
  const whName = (id: string) => wh.data?.find((w) => w.id === id)?.name ?? '—';
  const base = `/${org.slug}`;
  const source = (m: { source_type: string | null; source_id: string | null }) =>
    m.source_type === 'invoice' && m.source_id ? <Link className="text-brand hover:underline" to={`${base}/billing/invoices/${m.source_id}`}>{t('erp.src.invoice')}</Link>
      : m.source_type === 'purchase_order' && m.source_id ? <Link className="text-brand hover:underline" to={`${base}/erp/purchases/${m.source_id}`}>{t('erp.src.purchase_order')}</Link>
      : null;

  if (q.isPending) return <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data.rows.length === 0) return <EmptyState icon={History} title={t('erp.no_movements')} description={t('erp.no_movements_body')} />;
  return (
    <>
      <Table className={cn(q.isFetching && 'opacity-70')}>
        <thead><tr>
          <Th>{t('erp.when')}</Th>{showProduct && <Th>{t('erp.product')}</Th>}<Th>{t('erp.movement_type')}</Th>
          <Th className="hidden md:table-cell">{t('erp.godown')}</Th><Th className="text-right">{t('erp.quantity')}</Th>
          <Th className="hidden lg:table-cell">{t('erp.reason')}</Th><Th className="hidden lg:table-cell">{t('erp.by')}</Th>
        </tr></thead>
        <tbody>
          {q.data.rows.map((m) => {
            const inbound = INBOUND.has(m.type);
            return (
              <tr key={m.id}>
                <Td className="whitespace-nowrap">{formatDateTime(m.created_at, org.timezone)}</Td>
                {showProduct && <Td>{m.product ? <Link to={`${base}/erp/products/${m.product.id}`} className="font-medium text-text hover:text-brand hover:underline">{m.product.name}</Link> : '—'}</Td>}
                <Td><MovementBadge type={m.type} /></Td>
                <Td className="hidden md:table-cell">{whName(m.warehouse_id)}</Td>
                <Td className={cn('text-right font-medium tabular-nums whitespace-nowrap', inbound ? 'text-success' : 'text-warning')}>{inbound ? '+' : '−'}{qty(m.quantity)}{m.product ? ` ${m.product.unit}` : ''}</Td>
                <Td className="hidden max-w-60 lg:table-cell"><span className="line-clamp-2 text-body">{source(m) ?? m.note ?? '—'}</span></Td>
                <Td className="hidden lg:table-cell">{m.created_by ? name(m.created_by) : t('erp.system')}</Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={onPage ?? setLocalPage} />
    </>
  );
}
