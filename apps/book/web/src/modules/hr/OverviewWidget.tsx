import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, UserCheck, UserX } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { ErrorState, KpiCard, Skeleton } from '@/components/ui';
import { useHrOverview } from './api';
import { MyDayCard } from './today/MyDayCard';

export default function HrOverviewWidget() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useHrOverview();
  const base = `/${org.slug}/hr`;
  if (q.isPending) return <Skeleton className="h-28" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  if (!o.me && !o.team) return null;
  return (
    <section aria-label={t('modules.hr.name')} className="grid gap-4">
      {o.me && <MyDayCard me={o.me} />}
      {o.team && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Link to={`${base}/today`}><KpiCard icon={UserCheck} label={t('hr.kpi.present')} value={`${o.team.present} / ${o.team.headcount}`} /></Link>
          <Link to={`${base}/today`}><KpiCard icon={UserX} label={t('hr.kpi.not_in')} value={o.team.not_in} /></Link>
          <Link to={`${base}/attendance`}><KpiCard icon={Clock} label={t('hr.kpi.late')} value={o.team.late} /></Link>
          <Link to={`${base}/leave?status=pending`}><KpiCard icon={CalendarDays} label={t('hr.kpi.pending_leaves')} value={o.team.pending_leaves} /></Link>
        </div>
      )}
    </section>
  );
}
