import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ROLES, inviteSchema, type Role } from '@uxonic/shared';
import { errorMessage } from '@/lib/errors';
import { Button, ErrorState, Field, Input, Select } from '@/components/ui';
import { FullPageSpinner } from '@/app/guards';
import { WorkspaceNotFound } from '../home/WorkspaceNotFound';
import { useInvite } from '../team/api';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingOrg } from './useOnboardingOrg';

type Row = { email: string; role: Role; error?: string | undefined; done?: boolean };

export function TeamStepPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { q } = useOnboardingOrg();
  const [rows, setRows] = useState<Row[]>([{ email: '', role: 'employee' }, { email: '', role: 'employee' }]);
  const [busy, setBusy] = useState(false);
  const org = q.data?.org;
  const invite = useInvite(org?.id ?? '', org?.slug ?? '');

  if (q.isPending) return <FullPageSpinner />;
  if (q.isError) return <div className="p-8"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  if (!q.data || !org) return <WorkspaceNotFound />;
  const seatsLeft = Math.max(0, q.data.access.limits.max_users - q.data.access.usage.seats);
  const finish = () => nav(`/${org.slug}`, { replace: true });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const next = [...rows];
    let failed = false;
    for (let i = 0; i < next.length; i++) {
      const r = next[i]!;
      if (r.done || !r.email.trim()) continue;
      const parsed = inviteSchema.safeParse({ email: r.email, role: r.role });
      if (!parsed.success) { next[i] = { ...r, error: t(parsed.error.issues[0]?.message ?? 'validation.email') }; failed = true; continue; }
      try {
        await invite.mutateAsync(parsed.data);
        next[i] = { ...r, done: true, error: undefined };
      } catch (err) {
        next[i] = { ...r, error: errorMessage(err, t) };
        failed = true;
      }
    }
    setRows(next);
    setBusy(false);
    if (!failed) finish();
  };

  return (
    <OnboardingFrame step={3} title={t('onboarding.team_title')} subtitle={t('onboarding.team_subtitle', { count: seatsLeft })}>
      <form onSubmit={submit} noValidate className="grid gap-3">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
            <Field label={t('fields.email')} error={r.error} hint={r.done ? t('onboarding.invited') : undefined}>
              <Input type="email" inputMode="email" value={r.email} disabled={r.done}
                onChange={(e) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, email: e.target.value, error: undefined } : x)))} />
            </Field>
            <Field label={t('fields.role')}>
              <Select value={r.role} disabled={r.done}
                onChange={(e) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, role: e.target.value as Role } : x)))}>
                {ROLES.map((role) => <option key={role} value={role}>{t(`roles.${role}`)}</option>)}
              </Select>
            </Field>
          </div>
        ))}
        {rows.length < Math.min(5, seatsLeft) && (
          <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setRows((xs) => [...xs, { email: '', role: 'employee' }])}>
            {t('onboarding.add_another')}
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <Button variant="ghost" onClick={finish}>{t('onboarding.skip_finish')}</Button>
          <Button type="submit" variant="accent" loading={busy}>{t('onboarding.send_finish')}</Button>
        </div>
      </form>
    </OnboardingFrame>
  );
}
