import { useTranslation } from 'react-i18next';
import { Card, CardHeader, ErrorState, Skeleton } from '@/components/ui';
import { useLeaveBalances } from '../api';

const n = (v: number | string | null) => (v == null ? '∞' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 1 }));

export function Balances({ employeeId, title }: { employeeId: string; title?: string }) {
  const { t } = useTranslation();
  const q = useLeaveBalances(employeeId);
  return (
    <Card>
      <CardHeader title={title ?? t('hr.leave_balance')} description={t('hr.this_year')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ul className="grid grid-cols-1 divide-y divide-border">
          {q.data.map((b) => (
            <li key={b.leave_type_id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0"><span className="font-medium text-text">{b.name}</span>{!b.paid && <span className="ml-2 text-xs text-muted">{t('hr.unpaid')}</span>}
                <span className="block text-xs text-muted">{t('hr.used_pending', { used: n(b.used), pending: n(b.pending) })}</span></span>
              <span className="text-right"><span className="font-display text-xl font-semibold text-text tabular-nums">{n(b.balance)}</span><span className="block text-xs text-muted">{t('hr.left')}</span></span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
