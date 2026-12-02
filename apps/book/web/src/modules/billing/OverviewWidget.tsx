import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AlertCircle, FileText, IndianRupee, Wallet } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR, formatINRShort } from '@/lib/format';
import { Card, CardHeader, ErrorState, KpiCard, Skeleton } from '@/components/ui';
import { WonLostChart } from '@/modules/crm/reports/charts';
import { useBillingOverview } from './api';

export default function BillingOverviewWidget() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useBillingOverview();
  const base = `/${org.slug}/billing`;
  if (q.isPending) return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  return (
    <section aria-label={t('modules.billing.name')} className="grid gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={FileText} label={t('billing.kpi.revenue_month')} value={formatINRShort(Number(o.revenue_month))} hint={t('billing.kpi.quotes_open', { count: o.quotes_open })} />
        <KpiCard icon={IndianRupee} label={t('billing.kpi.collected_month')} value={formatINRShort(Number(o.collected_month))} />
        <Link to={`${base}/invoices?status=sent`}><KpiCard icon={Wallet} label={t('billing.kpi.unpaid')} value={formatINRShort(Number(o.outstanding))} hint={t('billing.kpi.invoices', { count: o.unpaid_count })} /></Link>
        <Link to={`${base}/invoices?status=overdue`}><KpiCard icon={AlertCircle} label={t('billing.kpi.overdue')} value={formatINRShort(Number(o.overdue_amount))} hint={t('billing.kpi.invoices', { count: o.overdue_count })} /></Link>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card><CardHeader title={t('billing.w.monthly')} /><div className="p-4">
          <WonLostChart label={t('billing.w.monthly')} data={o.monthly.map((m) => ({ month: m.month.slice(2), won: Number(m.invoiced), lost: Number(m.collected) }))} wonLabel={t('billing.r.sales')} lostLabel={t('billing.r.collected')} />
        </div></Card>
        <Card>
          <CardHeader title={t('billing.w.overdue')} actions={<Link to={`${base}/invoices?status=overdue`} className="text-sm font-semibold text-brand hover:underline">{t('billing.w.all')}</Link>} />
          {o.overdue.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('billing.w.no_overdue')}</p> : (
            <ul className="divide-y divide-border">
              {o.overdue.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link to={`${base}/invoices/${i.id}`} className="text-sm font-medium text-text hover:text-brand hover:underline">{i.number}</Link>
                    <div className="truncate text-xs text-muted">{i.customer} · {t('billing.w.due', { date: formatDate(i.due_date, org.timezone) })}</div>
                  </div>
                  <span className="text-sm font-semibold text-danger tabular-nums">{formatINR(Number(i.balance), 0)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}
