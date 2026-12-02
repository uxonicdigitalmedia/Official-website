import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IndianRupee } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, usePayments } from '../api';

export function PaymentsPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [f, setF] = useUrlState({ from: '', to: '', page: 1 });
  const q = usePayments(f);
  const sum = (q.data?.rows ?? []).reduce((a, p) => a + Number(p.amount), 0);
  return (
    <>
      <PageHeader title={t('billing.payments')} description={t('billing.payments_subtitle')} />
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-border p-4">
          <Input type="date" aria-label={t('crm.created_from')} value={f.from} onChange={(e) => setF({ from: e.target.value })} className="h-10 w-44" />
          <Input type="date" aria-label={t('crm.created_to')} value={f.to} onChange={(e) => setF({ to: e.target.value })} className="h-10 w-44" />
          {q.data && q.data.rows.length > 0 && <span className="ml-auto text-sm text-muted">{t('billing.page_total', { amount: formatINR(sum) })}</span>}
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={IndianRupee} title={t('billing.no_payments')} description={t('billing.no_payments_body')} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('billing.paid_on')}</Th><Th>{t('billing.invoice')}</Th><Th className="hidden sm:table-cell">{t('billing.customer')}</Th><Th className="hidden md:table-cell">{t('billing.method')}</Th><Th className="text-right">{t('billing.amount')}</Th></tr></thead>
                <tbody>
                  {q.data.rows.map((p) => (
                    <tr key={p.id}>
                      <Td className="whitespace-nowrap">{formatDate(p.paid_on, org.timezone)}</Td>
                      <Td>{p.invoice ? <Link className="text-brand hover:underline" to={`/${org.slug}/billing/invoices/${p.invoice.id}`}>{p.invoice.number}</Link> : '—'}</Td>
                      <Td className="hidden max-w-48 truncate sm:table-cell">{p.invoice?.bill_to.name}</Td>
                      <Td className="hidden md:table-cell">{t(`billing.methods.${p.method}`)}{p.reference ? <span className="text-muted"> · {p.reference}</span> : null}</Td>
                      <Td className="text-right font-semibold tabular-nums">{formatINR(Number(p.amount))}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(pg) => setF({ page: pg }, false)} />
            </>
          )}
      </Card>
    </>
  );
}
