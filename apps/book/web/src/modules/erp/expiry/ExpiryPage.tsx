import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Select, Skeleton, Table, Td, Th } from '@/components/ui';
import { useStockBatches } from '../api';
import { qty } from '../components/badges';

const daysLeft = (d: string) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5);

/** Batches in hand by expiry: already expired, and expiring within 30 / 60 / 90 days. */
export function ExpiryPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [days, setDays] = useState<number | null>(60);
  const q = useStockBatches({ days });
  return (
    <>
      <PageHeader title={t('erp.batch.title')} description={t('erp.batch.subtitle')}
        actions={<Select aria-label={t('erp.batch.window')} value={days ?? ''} onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)} className="h-10 w-48">
          <option value={0}>{t('erp.batch.expired')}</option><option value={30}>{t('erp.batch.within', { n: 30 })}</option>
          <option value={60}>{t('erp.batch.within', { n: 60 })}</option><option value={90}>{t('erp.batch.within', { n: 90 })}</option><option value="">{t('erp.batch.all')}</option>
        </Select>} />
      <Card>
        {q.isPending ? <div className="p-5"><Skeleton className="h-40" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.length === 0 ? <EmptyState icon={CalendarClock} title={t('erp.batch.none')} description={t('erp.batch.none_body')} /> : (
          <Table>
            <thead><tr><Th>{t('erp.product')}</Th><Th>{t('erp.batch.no')}</Th><Th>{t('erp.batch.expiry')}</Th><Th className="hidden sm:table-cell">{t('erp.godown')}</Th><Th className="text-right">{t('erp.in_hand')}</Th></tr></thead>
            <tbody>{q.data.map((b, i) => {
              const left = b.expiry_date ? daysLeft(b.expiry_date) : null;
              return (
                <tr key={`${b.product_id}-${b.warehouse_id}-${b.batch_no}-${i}`}>
                  <Td><Link to={`/${org.slug}/erp/products/${b.product_id}`} className="font-medium text-text hover:text-brand hover:underline">{b.product_name}</Link></Td>
                  <Td className="font-mono text-xs">{b.batch_no ?? '—'}</Td>
                  <Td>{b.expiry_date ? <span className="flex flex-wrap items-center gap-2">{formatDate(b.expiry_date, org.timezone)}
                    <Badge tone={left! < 0 ? 'danger' : left! <= 30 ? 'warning' : 'neutral'}>{left! < 0 ? t('erp.batch.expired_ago', { count: -left! }) : t('erp.batch.days_left', { count: left! })}</Badge></span> : '—'}</Td>
                  <Td className="hidden sm:table-cell">{b.warehouse_name}</Td>
                  <Td className="text-right tabular-nums">{qty(b.quantity)} {b.unit}</Td>
                </tr>
              );
            })}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
