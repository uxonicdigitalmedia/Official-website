import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogIn, LogOut, MapPin } from 'lucide-react';
import { formatDuration } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import type { HrOverview } from '@/lib/database.types';
import { Button, Card, useToast } from '@/components/ui';
import { useCheck } from '../api';
import { AttendanceBadge } from '../components/badges';
import { clock } from '../time';

/** Best effort: a location helps managers, but check-in never waits more than a few seconds for it. */
function locate(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = setTimeout(() => resolve(null), 9000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(done); resolve({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5, accuracy: Math.round(p.coords.accuracy) }); },
      () => { clearTimeout(done); resolve(null); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  });
}

/** Current time, refreshed every 30 seconds (for the running "worked" counter). */
function useNow() {
  const [now, setNow] = useState(() => new Date().getTime());
  useEffect(() => { const id = setInterval(() => setNow(new Date().getTime()), 30_000); return () => clearInterval(id); }, []);
  return now;
}

export function MyDayCard({ me }: { me: NonNullable<HrOverview['me']> }) {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const toast = useToast();
  const check = useCheck();
  const [locating, setLocating] = useState(false);
  const a = me.open ?? me.attendance;
  const checkedIn = !!a?.check_in;
  const open = !!me.open;
  const now = useNow();
  const worked = a?.worked_minutes ?? (a?.check_in && !a.check_out ? Math.max(0, Math.round((now - new Date(a.check_in).getTime()) / 60000)) : null);

  const run = async (kind: 'in' | 'out') => {
    try {
      let location = null;
      if (kind === 'in') { setLocating(true); location = await locate(); setLocating(false); }
      const r = await check.mutateAsync(kind === 'in' ? { kind, location } : { kind });
      toast.success(kind === 'in' ? t('hr.checked_in_at', { time: clock(r.check_in, org.timezone) }) : t('hr.checked_out_at', { time: clock(r.check_out, org.timezone) }));
    } catch (e) { setLocating(false); toast.error(errorMessage(e, t)); }
  };

  return (
    <Card className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg">{t('hr.my_day')}</h2>
          {a && a.status !== 'present' && <AttendanceBadge status={a.status} />}
          {a && a.late_minutes > 0 && <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning">{t('hr.late_by', { time: formatDuration(a.late_minutes) })}</span>}
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-muted">{t('hr.check_in')}</dt><dd className="font-display text-xl font-semibold text-text tabular-nums">{clock(a?.check_in, org.timezone)}</dd></div>
          <div><dt className="text-xs text-muted">{t('hr.check_out')}</dt><dd className="font-display text-xl font-semibold text-text tabular-nums">{clock(a?.check_out, org.timezone)}</dd></div>
          <div><dt className="text-xs text-muted">{t('hr.worked')}</dt><dd className="font-display text-xl font-semibold text-text tabular-nums">{formatDuration(worked)}</dd></div>
        </dl>
        {a?.check_in_location && <p className="mt-2 flex items-center gap-1 text-xs text-muted"><MapPin className="size-3.5" aria-hidden />{t('hr.location_saved')}</p>}
      </div>
      {writable && (
        open ? <Button size="md" variant="secondary" className="h-14 px-8 text-base" loading={check.isPending} onClick={() => run('out')}><LogOut className="size-5" aria-hidden />{t('hr.check_out')}</Button>
          : !checkedIn ? <Button size="md" variant="accent" className="h-14 px-8 text-base" loading={check.isPending || locating} onClick={() => run('in')}><LogIn className="size-5" aria-hidden />{t('hr.check_in')}</Button>
          : <p className="text-sm font-medium text-success">{t('hr.day_done')}</p>
      )}
    </Card>
  );
}
