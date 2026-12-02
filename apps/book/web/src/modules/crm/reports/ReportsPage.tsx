import { useTranslation } from 'react-i18next';
import { Percent, TrendingUp, Trophy, UserPlus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR, formatINRShort, formatNumber } from '@/lib/format';
import { Card, CardHeader, ErrorState, KpiCard, PageHeader, PageSkeleton, Select, Table, Td, Th } from '@/components/ui';
import { useCrmReport } from '../api';
import { useUrlState } from '../useUrlState';
import { HBarChart, WonLostChart } from './charts';

const PERIODS = ['this_month', 'last_month', 'last_90', 'this_fy', 'last_12m'] as const;
type Period = (typeof PERIODS)[number];

function range(p: Period, now = new Date()): [Date, Date] {
  const y = now.getFullYear(), m = now.getMonth();
  switch (p) {
    case 'this_month': return [new Date(y, m, 1), new Date(y, m + 1, 1)];
    case 'last_month': return [new Date(y, m - 1, 1), new Date(y, m, 1)];
    case 'last_90': return [new Date(now.getTime() - 90 * 86_400_000), new Date(now.getTime() + 86_400_000)];
    case 'this_fy': { const fy = m >= 3 ? y : y - 1; return [new Date(fy, 3, 1), new Date(fy + 1, 3, 1)]; } // Indian FY: 1 Apr – 31 Mar
    default: return [new Date(y, m - 11, 1), new Date(y, m + 1, 1)];
  }
}

export function ReportsPage() {
  const { t } = useTranslation();
  const { can } = useOrg();
  const [f, setF] = useUrlState({ period: 'this_month' });
  const period = (PERIODS.includes(f.period as Period) ? f.period : 'this_month') as Period;
  const [from, to] = range(period);
  const q = useCrmReport(from.toISOString(), to.toISOString());

  const header = (
    <PageHeader title={t('crm.reports')} description={can('reports.view_team') ? t('crm.reports_team') : t('crm.reports_own')}
      actions={<Select aria-label={t('crm.period')} value={period} onChange={(e) => setF({ period: e.target.value })} className="h-11 w-48">
        {PERIODS.map((p) => <option key={p} value={p}>{t(`crm.periods.${p}`)}</option>)}
      </Select>} />
  );
  if (q.isPending) return <>{header}<PageSkeleton /></>;
  if (q.isError) return <>{header}<ErrorState error={q.error} onRetry={() => q.refetch()} /></>;
  const r = q.data;
  const conversion = r.leads ? Math.round((r.converted / r.leads) * 100) : 0;
  const winRate = r.won.count + r.lost.count ? Math.round((r.won.count / (r.won.count + r.lost.count)) * 100) : 0;
  const compliance = r.followups.due ? Math.round((r.followups.on_time / r.followups.due) * 100) : null;

  return (
    <>
      {header}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={UserPlus} label={t('crm.kpi.new_leads')} value={formatNumber(r.leads)} hint={t('crm.kpi.converted', { count: r.converted })} />
        <KpiCard icon={Percent} label={t('crm.kpi.conversion')} value={`${conversion}%`} />
        <KpiCard icon={Trophy} label={t('crm.kpi.won')} value={formatINRShort(r.won.value)} hint={t('crm.kpi.deals', { count: r.won.count })} />
        <KpiCard icon={TrendingUp} label={t('crm.kpi.win_rate')} value={`${winRate}%`} hint={t('crm.kpi.lost_value', { value: formatINRShort(r.lost.value) })} />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card><CardHeader title={t('crm.r.by_source')} /><div className="p-4">
          {r.by_source.length ? <HBarChart label={t('crm.r.by_source')} data={r.by_source.map((x) => ({ name: x.name, value: x.count }))} /> : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
        <Card><CardHeader title={t('crm.r.by_status')} /><div className="p-4">
          {r.by_status.length ? <HBarChart label={t('crm.r.by_status')} data={r.by_status.map((x) => ({ name: t(`crm.lead_status.${x.name}`), value: x.count }))} /> : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
        <Card className="lg:col-span-2"><CardHeader title={t('crm.r.won_lost')} /><div className="p-4">
          {r.won_by_month.length ? <WonLostChart label={t('crm.r.won_lost')} data={r.won_by_month} wonLabel={t('crm.r.won')} lostLabel={t('crm.r.lost')} /> : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
        <Card><CardHeader title={t('crm.r.followups')} description={t('crm.r.followups_hint')} />
          <div className="grid grid-cols-2 gap-4 p-5 text-sm">
            <div><div className="text-muted">{t('crm.r.compliance')}</div><div className="font-display text-2xl font-semibold text-text">{compliance === null ? '—' : `${compliance}%`}</div></div>
            <div><div className="text-muted">{t('crm.r.on_time')}</div><div className="font-display text-2xl font-semibold text-text">{r.followups.on_time} / {r.followups.due}</div></div>
            <div><div className="text-muted">{t('crm.r.late')}</div><div className="font-display text-2xl font-semibold text-text">{r.followups.late}</div></div>
            <div><div className="text-muted">{t('crm.r.open_overdue')}</div><div className="font-display text-2xl font-semibold text-danger">{r.followups.open_overdue}</div></div>
          </div>
        </Card>
        <Card><CardHeader title={can('reports.view_team') ? t('crm.r.team') : t('crm.r.my_stats')} />
          <Table>
            <thead><tr><Th>{t('crm.r.member')}</Th><Th className="text-right">{t('crm.r.leads')}</Th><Th className="text-right">{t('crm.r.deals_won')}</Th><Th className="text-right">{t('crm.r.value_won')}</Th><Th className="hidden text-right sm:table-cell">{t('crm.r.tasks_done')}</Th></tr></thead>
            <tbody>
              {r.team.map((m) => (
                <tr key={m.user_id}>
                  <Td className="font-medium">{m.name ?? '—'}</Td>
                  <Td className="text-right tabular-nums">{m.leads}</Td>
                  <Td className="text-right tabular-nums">{m.deals_won}</Td>
                  <Td className="text-right tabular-nums">{formatINR(Number(m.value_won), 0)}</Td>
                  <Td className="hidden text-right tabular-nums sm:table-cell">{m.tasks_done}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
