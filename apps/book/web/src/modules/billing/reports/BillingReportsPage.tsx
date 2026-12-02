import { useTranslation } from 'react-i18next';
import { IndianRupee, Landmark, ReceiptIndianRupee, TrendingUp } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR, formatINRShort } from '@/lib/format';
import { Card, CardHeader, ErrorState, KpiCard, PageHeader, PageSkeleton, Select, Table, Td, Th } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { HBarChart, WonLostChart } from '@/modules/crm/reports/charts';
import { useBillingReport } from '../api';

const PERIODS = ['this_month', 'last_month', 'this_fy', 'last_fy', 'last_12m'] as const;
type Period = (typeof PERIODS)[number];
const iso = (d: Date) => d.toLocaleDateString('en-CA');

function range(p: Period, now = new Date()): [string, string] {
  const y = now.getFullYear(), m = now.getMonth();
  const fy = m >= 3 ? y : y - 1;
  switch (p) {
    case 'this_month': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 1))];
    case 'last_month': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 1))];
    case 'this_fy': return [iso(new Date(fy, 3, 1)), iso(new Date(fy + 1, 3, 1))];
    case 'last_fy': return [iso(new Date(fy - 1, 3, 1)), iso(new Date(fy, 3, 1))];
    default: return [iso(new Date(y, m - 11, 1)), iso(new Date(y, m + 1, 1))];
  }
}

export function BillingReportsPage() {
  const { t } = useTranslation();
  const { can } = useOrg();
  const [f, setF] = useUrlState({ period: 'this_fy' });
  const period = (PERIODS.includes(f.period as Period) ? f.period : 'this_fy') as Period;
  const [from, to] = range(period);
  const q = useBillingReport(from, to);
  const header = (
    <PageHeader title={t('billing.reports')} description={can('billing.documents.manage') ? t('billing.reports_subtitle') : t('billing.reports_own')}
      actions={<Select aria-label={t('crm.period')} value={period} onChange={(e) => setF({ period: e.target.value })} className="h-11 w-52">
        {PERIODS.map((p) => <option key={p} value={p}>{t(`billing.periods.${p}`)}</option>)}
      </Select>} />
  );
  if (q.isPending) return <>{header}<PageSkeleton /></>;
  if (q.isError) return <>{header}<ErrorState error={q.error} onRetry={() => q.refetch()} /></>;
  const r = q.data;
  const ageing: [string, number][] = [
    [t('billing.age.current'), r.ageing.current], ['1–30', r.ageing.d1_30], ['31–60', r.ageing.d31_60], ['61–90', r.ageing.d61_90], ['90+', r.ageing.d90_plus],
  ];
  return (
    <>
      {header}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={ReceiptIndianRupee} label={t('billing.kpi.sales')} value={formatINRShort(Number(r.sales.total))} hint={t('billing.kpi.invoices', { count: r.sales.count })} />
        <KpiCard icon={IndianRupee} label={t('billing.kpi.collected')} value={formatINRShort(Number(r.collections))} />
        <KpiCard icon={Landmark} label={t('billing.kpi.gst')} value={formatINRShort(Number(r.tax.cgst) + Number(r.tax.sgst) + Number(r.tax.igst))} />
        <KpiCard icon={TrendingUp} label={t('billing.kpi.profit')} value={formatINRShort(Number(r.profit))} hint={t('billing.kpi.profit_hint')} />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2"><CardHeader title={t('billing.r.sales_collections')} /><div className="p-4">
          {r.by_month.length ? <WonLostChart label={t('billing.r.sales_collections')} data={r.by_month.map((m) => ({ month: m.month, won: Number(m.sales), lost: Number(m.collected) }))} wonLabel={t('billing.r.sales')} lostLabel={t('billing.r.collected')} />
            : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
        <Card><CardHeader title={t('billing.r.ageing')} description={t('billing.r.ageing_hint')} /><div className="p-4"><HBarChart money label={t('billing.r.ageing')} data={ageing.map(([name, value]) => ({ name, value: Number(value) }))} /></div></Card>
        <Card><CardHeader title={t('billing.r.tax')} description={t('billing.r.tax_hint')} />
          <Table><tbody>
            <tr><Td>{t('billing.taxable')}</Td><Td className="text-right tabular-nums">{formatINR(Number(r.sales.taxable))}</Td></tr>
            <tr><Td>CGST</Td><Td className="text-right tabular-nums">{formatINR(Number(r.tax.cgst))}</Td></tr>
            <tr><Td>SGST</Td><Td className="text-right tabular-nums">{formatINR(Number(r.tax.sgst))}</Td></tr>
            <tr><Td>IGST</Td><Td className="text-right tabular-nums">{formatINR(Number(r.tax.igst))}</Td></tr>
            <tr><Td>{t('billing.r.input_gst')}</Td><Td className="text-right tabular-nums">{formatINR(Number(r.expenses.tax))}</Td></tr>
          </tbody></Table>
        </Card>
        <Card><CardHeader title={t('billing.r.expenses')} /><div className="p-4">
          {r.expenses.by_category.length ? <HBarChart money label={t('billing.r.expenses')} data={r.expenses.by_category.map((c) => ({ name: c.name, value: Number(c.amount) }))} /> : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
        <Card><CardHeader title={t('billing.r.profit')} />
          <Table><tbody>
            <tr><Td>{t('billing.r.sales_taxable')}</Td><Td className="text-right tabular-nums">{formatINR(Number(r.sales.taxable))}</Td></tr>
            <tr><Td>{t('billing.r.expenses_pre_tax')}</Td><Td className="text-right tabular-nums">− {formatINR(Number(r.expenses.amount))}</Td></tr>
            <tr><Th className="text-left text-sm text-text">{t('billing.kpi.profit')}</Th><Th className="text-right text-sm text-text tabular-nums">{formatINR(Number(r.profit))}</Th></tr>
          </tbody></Table>
          <p className="px-4 pb-4 text-xs text-muted">{t('billing.r.profit_note')}</p>
        </Card>
      </div>
    </>
  );
}
