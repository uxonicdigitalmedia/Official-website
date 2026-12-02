import { useTranslation } from 'react-i18next';
import { useOrg } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Card, CardHeader, ErrorState, Skeleton, Table, Td, Th } from '@/components/ui';
import { useStockBatches } from '../api';
import { qty } from '../components/badges';

/** Product page: batches in hand with expiry (earliest first). */
export function BatchesCard({ productId }: { productId: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useStockBatches({ product: productId });
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Card>
      <CardHeader title={t('erp.batch.card')} description={t('erp.batch.card_hint')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('erp.batch.none_product')}</p> : (
        <Table>
          <thead><tr><Th>{t('erp.batch.no')}</Th><Th>{t('erp.batch.expiry')}</Th><Th className="hidden sm:table-cell">{t('erp.godown')}</Th><Th className="text-right">{t('erp.in_hand')}</Th></tr></thead>
          <tbody>{q.data.map((b, i) => (
            <tr key={`${b.warehouse_id}-${b.batch_no}-${i}`}>
              <Td className="font-mono text-xs">{b.batch_no ?? '—'}</Td>
              <Td className={b.expiry_date && b.expiry_date < today ? 'font-semibold text-danger' : ''}>{b.expiry_date ? formatDate(b.expiry_date, org.timezone) : '—'}</Td>
              <Td className="hidden sm:table-cell">{b.warehouse_name}</Td>
              <Td className="text-right tabular-nums">{qty(b.quantity)} {b.unit}</Td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </Card>
  );
}
