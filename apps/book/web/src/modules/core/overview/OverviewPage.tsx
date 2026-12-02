import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, CalendarClock, Check, CircleDashed, ShieldCheck, Users } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { daysUntil, formatDate } from '@/lib/format';
import { MODULES } from '@/app/moduleRegistry';
import { Badge, Card, CardHeader, KpiCard, LinkButton, PageHeader, Skeleton, cn } from '@/components/ui';
import { useMyProfile } from '../settings/api';

export function OverviewPage() {
  const { t } = useTranslation();
  const { org, access, can, hasModule } = useOrg();
  const profile = useMyProfile();
  const firstName = profile.data?.full_name?.split(' ')[0];
  const sub = access.subscription;
  const base = `/${org.slug}`;

  const steps = [
    { done: true, label: t('overview.step_workspace'), to: `${base}/settings` },
    { done: !!(org.address.line1 && org.address.city), label: t('overview.step_address'), to: `${base}/settings` },
    { done: !!org.logo_path, label: t('overview.step_logo'), to: `${base}/settings` },
    { done: access.usage.seats > 1, label: t('overview.step_team'), to: `${base}/team` },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <>
      <PageHeader title={firstName ? t('overview.greeting_name', { name: firstName }) : t('overview.greeting')} description={t('overview.subtitle', { org: org.name })} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={ShieldCheck} label={t('overview.kpi_plan')} value={sub.plan_name} hint={t(`subscription.status_${sub.status}`)} />
        <KpiCard icon={CalendarClock} label={sub.status === 'trialing' ? t('overview.kpi_trial') : t('overview.kpi_renews')}
          value={sub.status === 'trialing' ? t('overview.days', { count: daysUntil(sub.trial_ends_at) }) : formatDate(sub.current_period_end, org.timezone)}
          hint={sub.status === 'trialing' ? formatDate(sub.trial_ends_at, org.timezone) : undefined} />
        <KpiCard icon={Users} label={t('overview.kpi_team')} value={`${access.usage.seats} / ${access.limits.max_users}`} hint={t('overview.kpi_team_hint')} />
        <KpiCard icon={Building2} label={t('overview.kpi_role')} value={t(`roles.${access.role}`)} />
      </div>

      {MODULES.filter((m) => m.OverviewWidget && hasModule(m.key)).map((m) => {
        const W = m.OverviewWidget!;
        return <div key={m.key} className="mt-6"><Suspense fallback={<Skeleton className="h-40" />}><W /></Suspense></div>;
      })}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
        {can('org.settings.manage') && (
          <Card>
            <CardHeader title={t('overview.setup_title')} description={t('overview.setup_progress', { done: doneCount, total: steps.length })} />
            <ul className="divide-y divide-border">
              {steps.map((s) => (
                <li key={s.label} className="flex items-center gap-3 px-5 py-3.5">
                  <span className={cn('grid size-6 place-items-center rounded-full', s.done ? 'bg-accent text-on-accent' : 'text-muted')}>
                    {s.done ? <Check className="size-3.5" aria-hidden /> : <CircleDashed className="size-5" aria-hidden />}
                  </span>
                  <span className={cn('flex-1 text-sm', s.done ? 'text-muted line-through' : 'text-text')}>{s.label}</span>
                  {!s.done && <LinkButton to={s.to} variant="secondary" size="sm">{t('overview.do_it')}</LinkButton>}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <CardHeader title={t('overview.modules_title')} description={t('overview.modules_subtitle')} />
          <ul className="divide-y divide-border">
            {MODULES.filter((m) => hasModule(m.key)).map((m) => (
              <li key={m.key} className="flex items-center gap-3 px-5 py-3.5">
                <span className="grid size-9 place-items-center rounded-md bg-brand-soft text-brand"><m.icon className="size-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-text">{t(m.nameKey)}</div>
                  <div className="truncate text-xs text-muted">{t(m.descriptionKey)}</div>
                </div>
                <Badge tone="success">{t('overview.enabled')}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
