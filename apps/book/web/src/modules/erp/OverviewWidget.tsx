import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ClipboardList, Package, Wallet } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINRShort } from '@/lib/format';
import { Card, CardHeader, ErrorState, KpiCard, Skeleton } from '@/components/ui';
import { HBarChart } from '@/modules/crm/reports/charts';
import { useErpOverview } from './api';
import { qty } from './components/badges';

export default function ErpOverviewWidget() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useErpOverview();
  const base = `/${org.slug}/erp`;
  if (q.isPending) return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  return (
    <section aria-label={t('modules.erp.name')} className="grid gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to={`${base}/stock`}><KpiCard icon={Wallet} label={t('erp.kpi.stock_value')} value={formatINRShort(Number(o.stock_value))} hint={t('erp.at_purchase_price')} /></Link>
        <Link to={`${base}/products`}><KpiCard icon={Package} label={t('erp.kpi.products')} value={o.products} /></Link>
        <Link to={`${base}/products?filter=low`}><KpiCard icon={AlertTriangle} label={t('erp.kpi.low_stock')} value={o.low_stock_count} hint={t('erp.kpi.out', { count: o.out_of_stock_count })} /></Link>
        <Link to={`${base}/purchases?status=ordered`}><KpiCard icon={ClipboardList} label={t('erp.kpi.open_pos')} value={o.open_pos} /></Link>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('erp.w.reorder')} actions={<Link to={`${base}/products?filter=low`} className="text-sm font-semibold text-brand hover:underline">{t('billing.w.all')}</Link>} />
          {o.low_stock.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('erp.w.all_good')}</p> : (
            <ul className="divide-y divide-border">
              {o.low_stock.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <Link to={`${base}/products/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-text hover:text-brand hover:underline">{p.name}</Link>
                  <span className={`text-sm font-semibold tabular-nums ${Number(p.qty) <= 0 ? 'text-danger' : 'text-warning'}`}>{qty(p.qty)} {p.unit}</span>
                  <span className="text-xs text-muted">/ {qty(p.reorder)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={t('erp.w.by_godown')} />
          <div className="p-4">
            {o.by_warehouse.length === 0 ? <p className="text-sm text-muted">{t('erp.no_stock_yet')}</p>
              : <HBarChart money label={t('erp.w.by_godown')} data={o.by_warehouse.map((w) => ({ name: w.name, value: Number(w.value) }))} />}
          </div>
        </Card>
      </div>
    </section>
  );
}
