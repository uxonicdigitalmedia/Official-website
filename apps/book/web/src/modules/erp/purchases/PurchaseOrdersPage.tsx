import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Plus } from 'lucide-react';
import { PO_STATUSES } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Card, EmptyState, ErrorState, LinkButton, PageHeader, Pagination, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, usePurchaseOrders } from '../api';
import { PoStatusBadge } from '../components/badges';

export function PurchaseOrdersPage() {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const [f, setF] = useUrlState({ status: '', page: 1 });
  const q = usePurchaseOrders(f);
  const base = `/${org.slug}/erp/purchases`;
  const manage = writable && can('erp.purchases.manage');
  return (
    <>
      <PageHeader title={t('erp.purchase_orders')} description={t('erp.po_subtitle')}
        actions={manage && <LinkButton to={`${base}/new`}><Plus className="size-4" aria-hidden />{t('erp.new_po')}</LinkButton>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-10 w-52">
            <option value="">{t('billing.all_statuses')}</option>
            {PO_STATUSES.map((s) => <option key={s} value={s}>{t(`erp.po_status.${s}`)}</option>)}
          </Select>
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={ClipboardList} title={t('erp.no_pos')} description={t('erp.no_pos_body')}
              action={manage && <LinkButton to={`${base}/new`}><Plus className="size-4" aria-hidden />{t('erp.new_po')}</LinkButton>} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('erp.po_number')}</Th><Th>{t('erp.supplier')}</Th><Th className="hidden md:table-cell">{t('billing.date')}</Th><Th className="hidden lg:table-cell">{t('erp.expected')}</Th><Th className="text-right">{t('billing.total')}</Th><Th>{t('crm.f.status')}</Th></tr></thead>
                <tbody>
                  {q.data.rows.map((po) => (
                    <tr key={po.id}>
                      <Td><Link to={`${base}/${po.id}`} className="font-medium text-text hover:text-brand hover:underline">{po.number ?? t('erp.draft_po')}</Link></Td>
                      <Td className="max-w-48 truncate">{po.supplier?.name ?? '—'}</Td>
                      <Td className="hidden whitespace-nowrap md:table-cell">{formatDate(po.order_date, org.timezone)}</Td>
                      <Td className="hidden whitespace-nowrap lg:table-cell">{po.expected_date ? formatDate(po.expected_date, org.timezone) : '—'}</Td>
                      <Td className="text-right tabular-nums">{formatINR(Number(po.total))}</Td>
                      <Td><PoStatusBadge status={po.status} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
    </>
  );
}
