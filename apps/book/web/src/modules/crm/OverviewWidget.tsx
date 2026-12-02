import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Briefcase, CalendarClock, IndianRupee, UserPlus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINRShort, formatNumber } from '@/lib/format';
import { Card, CardHeader, ErrorState, KpiCard, Skeleton } from '@/components/ui';
import { useCrmOverview, useTasks } from './api';
import { TaskRows } from './components/TaskList';
import { HBarChart } from './reports/charts';

/** CRM block on the workspace overview. */
export default function CrmOverviewWidget() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useCrmOverview();
  const tasks = useTasks({ view: 'mine' });
  const base = `/${org.slug}/crm`;
  if (q.isPending) return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  const funnel = o.funnel.map((f) => ({ name: t(`crm.lead_status.${f.status}`), value: f.count }));
  return (
    <section aria-label={t('modules.crm.name')} className="grid gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to={`${base}/leads`}><KpiCard icon={UserPlus} label={t('crm.kpi.total_leads')} value={formatNumber(o.total_leads)} hint={t('crm.kpi.new_this_month', { count: o.new_leads_month })} /></Link>
        <Link to={`${base}/pipeline`}><KpiCard icon={Briefcase} label={t('crm.kpi.pipeline_value')} value={formatINRShort(Number(o.pipeline_value))} hint={t('crm.kpi.active_deals', { count: o.active_deals })} /></Link>
        <KpiCard icon={IndianRupee} label={t('crm.kpi.won_month')} value={formatINRShort(Number(o.won_value_month))} hint={t('crm.kpi.customers', { count: o.customers })} />
        <Link to={`${base}/tasks`}><KpiCard icon={CalendarClock} label={t('crm.kpi.follow_ups')} value={formatNumber(o.my_open_tasks + o.followups_due)} hint={o.overdue_tasks ? t('crm.kpi.overdue', { count: o.overdue_tasks }) : t('crm.kpi.none_overdue')} /></Link>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card><CardHeader title={t('crm.w.funnel')} /><div className="p-4"><HBarChart label={t('crm.w.funnel')} data={funnel} /></div></Card>
        <Card><CardHeader title={t('crm.w.by_stage')} /><div className="p-4">
          <HBarChart label={t('crm.w.by_stage')} money data={o.by_stage.filter((s) => s.kind === 'open').map((s) => ({ name: s.stage, value: Number(s.value) }))} />
        </div></Card>
        <Card><CardHeader title={t('crm.w.by_source')} /><div className="p-4">
          {o.by_source.length ? <HBarChart label={t('crm.w.by_source')} data={o.by_source.slice(0, 6).map((s) => ({ name: s.source, value: s.count }))} /> : <p className="py-8 text-center text-sm text-muted">{t('crm.r.no_data')}</p>}
        </div></Card>
      </div>
      <Card>
        <CardHeader title={t('crm.w.my_tasks')} actions={<Link to={`${base}/tasks`} className="text-sm font-semibold text-brand hover:underline">{t('crm.w.all_tasks')}</Link>} />
        {tasks.isPending ? <div className="p-4"><Skeleton className="h-10" /></div>
          : tasks.isError ? <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
          : tasks.data.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('crm.task_empty.mine')}</p>
          : <TaskRows tasks={tasks.data.slice(0, 6)} showLink />}
      </Card>
    </section>
  );
}
