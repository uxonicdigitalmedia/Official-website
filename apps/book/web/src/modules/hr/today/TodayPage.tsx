import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, Phone, UserCheck, UserX, Users } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Card, CardHeader, EmptyState, ErrorState, KpiCard, PageHeader, Skeleton } from '@/components/ui';
import { useHrOverview } from '../api';
import { MyDayCard } from './MyDayCard';
import { MyPayslips } from './MyPayslips';

export function TodayPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useHrOverview();
  const base = `/${org.slug}/hr`;
  if (q.isPending) return <><PageHeader title={t('hr.today')} /><div className="grid gap-4">{[0, 1].map((i) => <Skeleton key={i} className="h-28" />)}</div></>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  return (
    <>
      <PageHeader title={t('hr.today')} description={formatDate(o.today, org.timezone)} />
      <div className="grid gap-6">
        {o.me && <MyDayCard me={o.me} />}
        {o.me && <MyPayslips employeeId={o.me.employee_id} />}
        {!o.me && !o.team && <Card><EmptyState icon={Users} title={t('hr.not_an_employee_title')} description={t('hr.not_an_employee_body')} /></Card>}
        {o.team && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <KpiCard icon={Users} label={t('hr.kpi.headcount')} value={o.team.headcount} />
              <KpiCard icon={UserCheck} label={t('hr.kpi.present')} value={o.team.present} />
              <KpiCard icon={Clock} label={t('hr.kpi.late')} value={o.team.late} />
              <KpiCard icon={CalendarDays} label={t('hr.kpi.on_leave')} value={o.team.on_leave} />
              <Link to={`${base}/leave?status=pending`} className="col-span-2 lg:col-span-1"><KpiCard icon={CalendarDays} label={t('hr.kpi.pending_leaves')} value={o.team.pending_leaves} /></Link>
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
              <Card>
                <CardHeader title={t('hr.not_in_yet', { count: o.team.not_in })} description={t('hr.not_in_hint')}
                  actions={<Link to={`${base}/attendance`} className="text-sm font-semibold text-brand hover:underline">{t('hr.register')}</Link>} />
                {o.team.not_in_list.length === 0 ? <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted"><UserX className="size-4" aria-hidden />{t('hr.everyone_in')}</p> : (
                  <ul className="divide-y divide-border">
                    {o.team.not_in_list.map((e) => (
                      <li key={e.id} className="flex items-center gap-3 px-5 py-3">
                        <Link to={`${base}/employees/${e.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-text hover:text-brand hover:underline">{e.name}</Link>
                        {e.phone && <a href={`tel:${e.phone}`} className="inline-flex items-center gap-1.5 text-sm text-brand hover:underline"><Phone className="size-3.5" aria-hidden />{e.phone}</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Holidays list={o.holidays} />
            </div>
          </>
        )}
        {!o.team && o.holidays.length > 0 && <Holidays list={o.holidays} />}
      </div>
    </>
  );
}

function Holidays({ list }: { list: { date: string; name: string }[] }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  return (
    <Card>
      <CardHeader title={t('hr.upcoming_holidays')} />
      {list.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('hr.no_upcoming_holidays')}</p> : (
        <ul className="divide-y divide-border">
          {list.map((h) => <li key={h.date} className="flex justify-between gap-3 px-5 py-3 text-sm"><span className="text-text">{h.name}</span><span className="text-muted">{formatDate(h.date, org.timezone)}</span></li>)}
        </ul>
      )}
    </Card>
  );
}
